/**
 * garden.ts — Le Jardin des Mots: a semantic game of life.
 *
 * The user sows a word; it becomes a living cell. Each tick, the most
 * energetic unexplored cell "blooms": its Wikipedia article's links become
 * its children. Life rules, in the spirit of Conway:
 *
 *   birth        : a bloom spawns up to 3 novel neighbour words; children
 *                  inherit their parent's energy (dampened) — desire flows.
 *   satiety      : blooming costs the parent half its energy.
 *   decay        : every cell slowly loses energy; explored ones faster.
 *   overcrowding : above MAX_POPULATION, the weakest cells die.
 *   death        : energy below the threshold → the cell fades away.
 *
 * No API key needed: Wikipedia's link graph is the world's physics.
 * The browser page (public/garden.html) renders the organism via SSE.
 *
 * Run: npm run garden  →  http://localhost:5180
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { exploreTheme } from './index.js';
import { loadState, slugify } from './journal.js';
import type { MindState } from './types.js';
import { wikiLinks, wikiSearch } from './web.js';

const PORT = Number(process.env.GARDEN_PORT ?? 5180);
// Wikipedia throttles anonymous clients around ~10 requests per burst:
// one bloom ≈ 1 request at a 4 s cadence stays well under the radar.
const TICK_MS = 4000;
const COOLDOWN_TICKS = 4; // pause when Wikipedia answers 429

// ── Life rules ────────────────────────────────────────────────────────────────
const MAX_POPULATION = 70;
const DECAY = 0.006; // passive energy loss per tick
const EXPLORED_DECAY = 0.018; // explored cells age faster
const SATIETY_FACTOR = 0.5; // blooming halves the parent's energy
const CHILD_INHERIT = 0.75; // children inherit this share of parent energy
const CHILD_BONUS = 0.15; // ...plus a small spark of fresh desire
const DEATH_THRESHOLD = 0.05;
const CHILDREN_PER_BLOOM = 3;
const WILDCARD_CHANCE = 0.2; // sometimes a random cell blooms (serendipity)

interface Cell {
  id: number;
  word: string;
  parentId: number | null;
  energy: number; // 0..1 life force / desire
  generation: number;
  explored: boolean;
  alive: boolean;
  bornAtTick: number;
}

const cells = new Map<number, Cell>();
const seen = new Set<string>(); // normalized words ever planted (no resurrection)
let nextId = 1;
let tick = 0;
let blooming = false; // reentrancy guard (a bloom awaits network fetches)
let cooldown = 0; // ticks left to wait after Wikipedia rate-limited us
let divesInFlight = 0; // deep dives in progress: the garden holds its breath so it
// doesn't hammer Wikipedia concurrently and throttle the dive's own reads.

// ── The herbarium: a markdown diary of every association ─────────────────────
// Cells get pruned when they die, but the lineage is never forgotten, so the
// herbarium can always print the full ancestry chain of any bloom.

const lineage = new Map<number, { word: string; parentId: number | null }>();

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const startedAt = new Date();
const stamp =
  startedAt.toISOString().slice(0, 10) +
  '-' +
  String(startedAt.getHours()).padStart(2, '0') +
  'h' +
  String(startedAt.getMinutes()).padStart(2, '0');
const HERBARIUM_PATH = join(ROOT, 'journal', `jardin-${stamp}.md`);
let herbariumReady = false;

function herbarium(line: string): void {
  if (!herbariumReady) {
    mkdirSync(join(ROOT, 'journal'), { recursive: true });
    appendFileSync(
      HERBARIUM_PATH,
      `# 🌸 Herbier du Jardin des Mots — ${startedAt.toLocaleString('fr-FR')}\n\n` +
        `> Chaque floraison est consignée avec sa lignée complète,\n` +
        `> pour retrouver les chemins d'association après coup.\n\n`,
    );
    herbariumReady = true;
  }
  appendFileSync(HERBARIUM_PATH, line + '\n');
}

/** Full ancestry chain of a cell: "trou noir → Convection → Pompe". */
function ancestry(id: number): string {
  const chain: string[] = [];
  let current: number | null = id;
  while (current !== null && chain.length < 20) {
    const entry = lineage.get(current);
    if (!entry) break;
    chain.unshift(entry.word);
    current = entry.parentId;
  }
  return chain.join(' → ');
}

// ── SSE plumbing ──────────────────────────────────────────────────────────────

const clients = new Set<ServerResponse>();

function broadcast(event: object): void {
  const payload = `data: ${JSON.stringify(event)}\n\n`;
  for (const client of clients) client.write(payload);
}

function snapshot(): object {
  return {
    type: 'snapshot',
    tick,
    lang: config.wikiLang,
    cells: [...cells.values()].map((c) => ({
      id: c.id,
      word: c.word,
      parentId: c.parentId,
      energy: c.energy,
      generation: c.generation,
      alive: c.alive,
      explored: c.explored,
      lineage: ancestry(c.id),
    })),
  };
}

// ── Life ──────────────────────────────────────────────────────────────────────

function norm(word: string): string {
  return word.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

/** Wikipedia link titles worth becoming cells (no dates, lists, meta pages). */
function isInteresting(title: string): boolean {
  if (title.length < 3 || title.length > 28) return false;
  if (/\d/.test(title)) return false; // years, dates, ISBNs
  if (/^(liste|catégorie|aide|portail|modèle|wikipédia|fichier)/i.test(title)) return false;
  if (title.includes('(')) return false; // disambiguation suffixes
  return true;
}

function plant(word: string, parent: Cell | null, energy: number): Cell {
  const cell: Cell = {
    id: nextId++,
    word,
    parentId: parent?.id ?? null,
    energy: Math.min(1, energy),
    generation: parent ? parent.generation + 1 : 0,
    explored: false,
    alive: true,
    bornAtTick: tick,
  };
  cells.set(cell.id, cell);
  seen.add(norm(word));
  lineage.set(cell.id, { word: cell.word, parentId: cell.parentId });
  if (parent === null) {
    herbarium(`\n## 🌰 « ${word} » — semé (tick ${tick})\n`);
  }
  broadcast({
    type: 'born',
    id: cell.id,
    word: cell.word,
    parentId: cell.parentId,
    energy: cell.energy,
    generation: cell.generation,
    lineage: ancestry(cell.id),
  });
  return cell;
}

function kill(cell: Cell): void {
  cell.alive = false;
  broadcast({ type: 'died', id: cell.id });
  // The word stays in `seen` (no rebirth through links), but the cell
  // itself is pruned so snapshots stay small on long-running gardens.
  cells.delete(cell.id);
}

/**
 * The chosen cell reads its Wikipedia article and spawns neighbour words.
 * Returns false when the world refused to answer (rate limit) — the cell
 * then keeps its desire intact and will try again after the cooldown.
 */
async function bloom(cell: Cell): Promise<boolean> {
  // Children are already exact article titles (they were links); only a
  // hand-sown seed needs search resolution. Halves our API request rate.
  let title = cell.word;
  if (cell.generation === 0) {
    const results = await wikiSearch(cell.word, 1);
    title = results[0]?.title ?? cell.word;
  }

  const raw = await wikiLinks(title);
  if (raw === null) return false;

  const links = raw
    .filter(isInteresting)
    .filter((t) => !seen.has(norm(t)));

  // Shuffle to escape Wikipedia's alphabetical ordering bias
  for (let i = links.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [links[i], links[j]] = [links[j], links[i]];
  }

  const childEnergy = Math.min(1, cell.energy * CHILD_INHERIT + CHILD_BONUS);
  cell.explored = true;
  cell.energy *= SATIETY_FACTOR;
  broadcast({ type: 'bloomed', id: cell.id, title });

  const chosen = links.slice(0, CHILDREN_PER_BLOOM);
  for (const word of chosen) {
    plant(word, cell, childEnergy);
  }
  console.log(
    `  🌸 tick ${tick} · « ${cell.word} » fleurit → ${chosen.length} enfant(s)` +
      (chosen.length ? ` : ${chosen.join(', ')}` : ' (sol stérile)'),
  );
  herbarium(
    chosen.length
      ? `- tick ${tick} · **${cell.word}** ✿ → ${chosen.join(' · ')}\n` +
          `  <sub>lignée : ${ancestry(cell.id)}</sub>`
      : `- tick ${tick} · **${cell.word}** ○ floraison stérile (plus rien d'inédit autour)`,
  );
  return true;
}

async function gardenTick(): Promise<void> {
  if (blooming) return;
  // Pause blooming (and decay) while a deep dive runs, so the garden's Wikipedia
  // polling doesn't compete with — and throttle — the dive's own reads.
  if (divesInFlight > 0) return;
  blooming = true;
  try {
    tick++;

    // Density-dependent decay (game-of-life flavour): a sparse garden
    // declines slowly, a crowded one ages fast. Prevents total extinction
    // while keeping overpopulation in check.
    const density = [...cells.values()].filter((c) => c.alive).length / MAX_POPULATION;
    const pressure = 0.3 + 0.7 * Math.min(1, density);
    for (const cell of cells.values()) {
      if (!cell.alive) continue;
      cell.energy -= (cell.explored ? EXPLORED_DECAY : DECAY) * pressure;
      if (cell.energy <= DEATH_THRESHOLD) kill(cell);
    }

    // Overcrowding: the weakest make room for the living
    const alive = [...cells.values()].filter((c) => c.alive);
    if (alive.length > MAX_POPULATION) {
      const doomed = [...alive]
        .sort((a, b) => a.energy - b.energy)
        .slice(0, alive.length - MAX_POPULATION);
      for (const cell of doomed) kill(cell);
    }

    // One bloom per tick: usually the most desired cell, sometimes a wildcard
    const candidates = alive.filter((c) => c.alive && !c.explored);
    if (cooldown > 0) {
      cooldown--;
    } else if (candidates.length > 0) {
      const sorted = [...candidates].sort((a, b) => b.energy - a.energy);
      const pick =
        sorted.length > 3 && Math.random() < WILDCARD_CHANCE
          ? sorted[1 + Math.floor(Math.random() * (sorted.length - 1))]
          : sorted[0];
      const answered = await bloom(pick);
      if (!answered) {
        cooldown = COOLDOWN_TICKS;
        console.log(`  ⏸ tick ${tick} · Wikipédia demande une pause (429) — le jardin patiente`);
      }
    }

    const living = [...cells.values()].filter((c) => c.alive);
    broadcast({
      type: 'tick',
      tick,
      population: living.length,
      explored: living.filter((c) => c.explored).length,
      energies: living.map((c) => ({ id: c.id, energy: c.energy })),
    });
  } finally {
    blooming = false;
  }
}

// ── HTTP server ───────────────────────────────────────────────────────────────

const HTML_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'garden.html');

function readBody(req: import('node:http').IncomingMessage): Promise<string> {
  return new Promise((resolve) => {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => resolve(body));
  });
}

// ── Dive notebook (C2): a readable results page for one explored word ────────
// Echoes the double-click → Wikipedia gesture, but for the LLM deep dive: the
// synthesis, the facts, and — above all — clickable links to every source the
// curious mind actually read (Wikipedia AND the wider web).

function escapeHtml(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );
}

function inlineMd(s: string): string {
  return s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
}

/** Very light markdown → HTML for the final report (escaped first, so it is safe). */
function renderReport(md: string): string {
  return md
    .split(/\n{2,}/)
    .map((block) => {
      const esc = escapeHtml(block.trim());
      const heading = esc.match(/^#{1,3}\s+(.*)$/);
      if (heading) return `<h3>${inlineMd(heading[1])}</h3>`;
      return `<p>${inlineMd(esc).replace(/\n/g, '<br>')}</p>`;
    })
    .join('\n');
}

function notebookShell(title: string, body: string): string {
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>🔭 ${title} — carnet de plongée</title>
<style>
  :root { --bg:#0a0612; --pink:#ff5fa2; --text:#e8e0f0; --link:#8fd0ff; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font-family: Georgia, serif;
    line-height:1.6; padding: 44px 20px; }
  main { max-width: 720px; margin: 0 auto; }
  h1 { font-size: 26px; font-weight: 600; color: var(--pink); margin: 0 0 4px; }
  .sub { opacity:.5; font-size:13px; font-family: system-ui, sans-serif; margin-bottom: 28px; }
  h2 { font-size: 16px; font-weight: 600; margin: 30px 0 10px; }
  h3 { font-size: 15px; margin: 16px 0 6px; color: var(--pink); opacity:.85; }
  p { margin: 8px 0; }
  ul { padding-left: 0; list-style: none; }
  .facts li, .desires li { margin: 6px 0; padding-left: 20px; position: relative; }
  .facts li::before { content:'·'; position:absolute; left:6px; color:var(--pink); }
  .desires li::before { content:'🌱'; position:absolute; left:0; font-size:11px; }
  .hint { opacity:.5; font-size:12px; font-family: system-ui, sans-serif; margin: 2px 0 12px; }
  .desire-go { background: rgba(255,95,162,.15); color: var(--pink); border: 1px solid rgba(255,95,162,.35);
    border-radius: 12px; padding: 1px 9px; margin-left: 8px; font-size: 12px; cursor: pointer;
    font-family: system-ui, sans-serif; }
  .desire-go:hover { background: rgba(255,95,162,.28); }
  .desire-go:disabled { opacity:.5; cursor: default; }
  .dive-status { font-size: 12px; font-family: system-ui, sans-serif; opacity:.85; margin-left: 6px; }
  .dive-status a, .hint a { color: var(--link); }
  .sources li { margin: 9px 0; font-family: system-ui, sans-serif; font-size: 14px; }
  .badge { font-size: 11px; padding: 1px 7px; border-radius: 10px; margin-right: 8px;
    font-family: system-ui, sans-serif; }
  .badge.wiki { background: rgba(255,95,162,.2); color:#ffaecf; }
  .badge.web { background: rgba(120,180,255,.2); color: var(--link); }
  .badge.paper { background: rgba(150,230,180,.2); color:#9fe6c0; }
  .badge.book { background: rgba(255,210,140,.2); color:#ffd98c; }
  .badge.heritage { background: rgba(210,170,255,.2); color:#d9b8ff; }
  .badge.data { background: rgba(180,180,200,.2); color:#cfcfe0; }
  a { color: var(--link); text-decoration: none; border-bottom: 1px solid rgba(143,208,255,.3); }
  a:hover { border-bottom-color: var(--link); }
  .meta { margin-top: 34px; opacity:.4; font-size:12px; font-family: system-ui, sans-serif; }
  .empty { opacity:.6; }
</style></head>
<body><main>
  <h1>🔭 ${title}</h1>
  <div class="sub">carnet de plongée — ce que l'esprit explorateur a lu et compris</div>
  ${body}
</main>
<script>
function launchDesire(btn) {
  var q = btn.dataset.q;
  var status = btn.parentNode.querySelector(".dive-status");
  btn.disabled = true;
  status.textContent = " 🔭 réveil de l'esprit…";
  fetch("/explore", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ word: q }) })
    .then(function (r) { return r.json().catch(function () { return {}; }); })
    .then(function (data) {
      if (data && data.ok === false) {
        status.textContent = data.error === "no-groq-key" ? " 🔑 aucune clé Groq dans .env" : " ⚠ indisponible";
        btn.disabled = false;
        return;
      }
      var link = "<a href='/explored?word=" + encodeURIComponent(q) + "' target='_blank' rel='noopener'>voir le carnet 🌸</a>";
      var es = new EventSource("/events");
      var finish = function (html) { status.innerHTML = html; try { es.close(); } catch (e) {} };
      var timer = setTimeout(function () { finish(" ⏱ en cours… " + link); }, 180000);
      es.onmessage = function (e) {
        var ev; try { ev = JSON.parse(e.data); } catch (err) { return; }
        if (!ev || ev.word !== q) return;
        if (ev.type === "explore-progress") status.textContent = " 🔭 cycle " + ev.cycle + " · surprise " + ev.surprise + "/10";
        else if (ev.type === "explored") { clearTimeout(timer); finish(" 🌸 " + ev.facts + " faits · " + link); }
        else if (ev.type === "explore-error") { clearTimeout(timer); finish(" ⚠ interrompue"); }
      };
    })
    .catch(function () { status.textContent = " ⚠ le serveur n'a pas répondu"; btn.disabled = false; });
}
</script>
</body></html>`;
}

function renderNotebook(word: string, state: MindState | null): string {
  const title = escapeHtml(word || 'Carnet de plongée');

  // Case 1: no state file yet — exploration may be in progress (race condition:
  // the user opened the notebook before the first saveState call completed).
  // Subscribe to SSE and reload as soon as the explored event fires.
  if (!state) {
    const wordJson = JSON.stringify(word);
    return notebookShell(
      title,
      `<p class="empty" id="empty-msg">Ce carnet n'existe pas encore.<br>` +
      `<span style="opacity:.6;font-size:13px;font-family:system-ui">` +
      `Si une exploration est en cours il s'actualisera automatiquement.</span></p>` +
      `<script>` +
      `(function(){` +
      `var q=${wordJson};` +
      `var es=new EventSource('/events');` +
      `es.onmessage=function(e){` +
      `try{var ev=JSON.parse(e.data);` +
      `if(ev&&(ev.type==='explored'||ev.type==='explore-error')&&ev.word===q){es.close();location.reload();}}` +
      `catch(err){}};` +
      `var t=setInterval(function(){` +
      `fetch(location.href,{cache:'no-store'}).then(function(r){return r.text();})` +
      `.then(function(html){if(!html.includes('id=\"empty-msg\"'))location.reload();})` +
      `.catch(function(){});},30000);` +
      `window.addEventListener('beforeunload',function(){clearInterval(t);es.close();});` +
      `})();</script>`,
    );
  }

  // Case 2: state exists but the exploration found nothing (all cycles abandoned).
  if (state.facts.length === 0 && !state.sources?.length) {
    return notebookShell(
      title,
      `<p class="empty">L'exploration de « ${title} » n'a rien rapporté — aucune source lisible n'a été trouvée.</p>`,
    );
  }

  const report = state.lastReport
    ? `<section><h2>🌙 Ce que j'ai compris</h2>${renderReport(state.lastReport)}</section>`
    : '';

  const facts = state.facts.length
    ? `<section><h2>💡 Ce que j'ai retenu</h2><ul class="facts">${state.facts
        .map((f) => `<li>${escapeHtml(f.text)}</li>`)
        .join('')}</ul></section>`
    : '';

  const srcList = state.sources?.length
    ? state.sources
    : state.visitedUrls.map((u) => ({ title: u, url: u, kind: 'web', cycle: 0 }));
  const sources = srcList.length
    ? `<section><h2>📖 Sources lues (${srcList.length})</h2><ul class="sources">${srcList
        .map((s) => {
          const meta = (
            {
              wiki: ['Wikipédia', 'wiki'],
              paper: ['Science', 'paper'],
              book: ['Livre', 'book'],
              heritage: ['Patrimoine', 'heritage'],
              data: ['Données', 'data'],
            } as Record<string, [string, string]>
          )[s.kind] ?? ['Web', 'web'];
          return `<li><span class="badge ${meta[1]}">${meta[0]}</span> <a href="${escapeHtml(
            s.url,
          )}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a></li>`;
        })
        .join('')}</ul></section>`
    : '';

  const open = state.frontier.filter((q) => q.status === 'open').slice(0, 10);
  const desires = open.length
    ? `<section><h2>🌱 Ce que je désire encore savoir</h2>` +
      `<p class="hint">Clique « explorer » : l'esprit plongera sur cette question.</p>` +
      `<ul class="desires">${open
        .map((q) => {
          const t = escapeHtml(q.text);
          return (
            `<li><span class="dtext">${t}</span>` +
            `<button class="desire-go" data-q="${t}" onclick="launchDesire(this)">🔭 explorer</button>` +
            `<span class="dive-status"></span></li>`
          );
        })
        .join('')}</ul></section>`
    : '';

  const meta = `<p class="meta">${state.facts.length} faits · ${state.cycle} cycles · ${srcList.length} sources</p>`;
  return notebookShell(title, report + facts + sources + desires + meta);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', `http://localhost:${PORT}`);

  if (req.method === 'GET' && url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(readFileSync(HTML_PATH, 'utf-8'));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    });
    res.write(`data: ${JSON.stringify(snapshot())}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  if (req.method === 'POST' && url.pathname === '/seed') {
    const { word } = JSON.parse((await readBody(req)) || '{}') as { word?: string };
    const clean = (word ?? '').trim().slice(0, 60);
    if (clean) {
      // If the word already lives in the garden, sowing it again rekindles
      // it; if it died (or was only ever a link), it can be reborn by hand.
      const living = [...cells.values()].find(
        (c) => c.alive && norm(c.word) === norm(clean),
      );
      if (living) {
        living.energy = 1.0;
        living.explored = false; // a resown word desires to bloom again
      } else {
        plant(clean, null, 1.0); // a sown seed is pure desire
      }
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }

  if (req.method === 'GET' && url.pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && url.pathname === '/boost') {
    const { id } = JSON.parse((await readBody(req)) || '{}') as { id?: number };
    const cell = id !== undefined ? cells.get(id) : undefined;
    if (cell) {
      // A click is a caress: it rekindles the cell's desire
      cell.energy = Math.min(1, cell.energy + 0.5);
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end('{"ok":true}');
    return;
  }

  // ── Deep dive: fuse the two systems ──────────────────────────────────────
  // A garden cell can launch a real LLM exploration of its word; the facts it
  // learns flow back as fresh energy. Optional by design: only when a Groq key
  // is present, so the keyless garden experience stays untouched.
  if (req.method === 'POST' && url.pathname === '/explore') {
    const body = JSON.parse((await readBody(req)) || '{}') as {
      word?: string;
      cycles?: number;
      wikiOnly?: boolean;
    };
    const word = (body.word ?? '').trim();
    if (!config.groq.apiKey) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end('{"ok":false,"error":"no-groq-key"}');
      return;
    }
    if (!word) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end('{"ok":false,"error":"no-word"}');
      return;
    }

    const cell = [...cells.values()].find((c) => c.alive && norm(c.word) === norm(word));
    const cycles = Math.max(1, Math.min(8, Number(body.cycles) || 4));
    // Deep dives read the wider web by default (Wikipedia + DuckDuckGo); the
    // caller may opt into Wikipedia-only by passing wikiOnly: true.
    const wikiOnly = body.wikiOnly === true;

    // The dive takes a while; answer at once and stream progress over SSE.
    res.writeHead(202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, word, cycles }));

    broadcast({ type: 'explore-start', id: cell?.id ?? null, word, cycles });
    divesInFlight++;
    void exploreTheme(word, {
      cycles,
      wikiOnly,
      verbose: false,
      onCycle: (info) =>
        broadcast({
          type: 'explore-progress',
          id: cell?.id ?? null,
          word,
          cycle: info.cycle,
          surprise: info.surprise,
          curiosity: info.curiosity,
          newFacts: info.newFacts.length,
        }),
    })
      .then((result) => {
        // Knowledge feeds desire: each fact learned rekindles the cell, and a
        // freshly-fed mind wants to bloom anew.
        if (cell && cells.has(cell.id)) {
          cell.energy = Math.min(1, cell.energy + 0.08 * result.factsLearnedThisRun);
          cell.explored = false;
        }
        broadcast({
          type: 'explored',
          id: cell?.id ?? null,
          word,
          facts: result.factsLearnedThisRun,
          cycles: result.cyclesRun,
        });
        console.log(
          `  🔭 « ${word} » exploré en profondeur → ${result.factsLearnedThisRun} faits appris en ${result.cyclesRun} cycle(s)`,
        );
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : String(err);
        broadcast({ type: 'explore-error', id: cell?.id ?? null, word, error: message });
        console.log(`  ⚠ exploration profonde de « ${word} » échouée : ${message}`);
      })
      .finally(() => {
        divesInFlight = Math.max(0, divesInFlight - 1);
      });
    return;
  }

  // The dive notebook for one word: report + facts + clickable sources + desires.
  if (req.method === 'GET' && url.pathname === '/explored') {
    const word = (url.searchParams.get('word') ?? '').trim();
    const state = word ? loadState(slugify(word)) : null;
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(renderNotebook(word, state));
    return;
  }

  // Static assets from public/ (e.g. vad-fr.json)
  if (req.method === 'GET' && url.pathname.startsWith('/')) {
    const safeName = url.pathname.slice(1).replace(/\.\./g, '');
    if (safeName && !safeName.includes('/')) {
      const staticPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', safeName);
      if (existsSync(staticPath)) {
        const ext = safeName.split('.').pop() ?? '';
        const mimeTypes: Record<string, string> = {
          html: 'text/html; charset=utf-8',
          json: 'application/json; charset=utf-8',
          js: 'text/javascript',
          css: 'text/css',
        };
        res.writeHead(200, { 'Content-Type': mimeTypes[ext] ?? 'application/octet-stream' });
        res.end(readFileSync(staticPath));
        return;
      }
    }
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(PORT, () => {
  console.log('');
  console.log(`🌱 Le Jardin des Mots est ouvert : \x1b[1mhttp://localhost:${PORT}\x1b[0m`);
  console.log('   Semez un mot, regardez-le vivre.');
  console.log(`   📖 herbier des associations : ${HERBARIUM_PATH}`);
  console.log('');
  setInterval(gardenTick, TICK_MS);
});
