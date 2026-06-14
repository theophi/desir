/**
 * index.ts — Life loop of the desiring mind.
 *
 *   awakening : the theme gives birth to the first questions
 *   cycles    : pick most-desired question → read the web → digest →
 *               surprise spawns new desires, repetition breeds satiety
 *   death     : when curiosity falls below the vital threshold (or the
 *               cycle budget runs out), write the final report
 *
 * Usage:
 *   npm run explore -- "les trous noirs" [--cycles 6] [--fresh]
 *
 * The mind persists in state/<slug>.json: running the same theme again
 * resumes the exploration where the desire left off (unless --fresh).
 */

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { DesireEngine } from './desire.js';
import { chat, chatJSON } from './llm.js';
import {
  initJournal,
  journalPath,
  loadState,
  logCycle,
  logFinal,
  saveState,
  slugify,
} from './journal.js';
import type { Digestion, MindState, Question } from './types.js';
import { wikiExtLinks } from './web.js';
import { SOURCES, type SourceHit, type SourceKind } from './sources.js';

// ── Console dressing ──────────────────────────────────────────────────────────

const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const pink = (s: string) => `\x1b[95m${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[96m${s}\x1b[0m`;

/** Render a [0,1] value as a desire gauge: ███░░ 62% */
function gauge(v: number): string {
  const filled = Math.round(v * 10);
  return `${'█'.repeat(filled)}${'░'.repeat(10 - filled)} ${Math.round(v * 100)}%`;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ── LLM interactions (the mind narrates in config.lang — French by default) ──

const LANG_NAMES: Record<string, string> = {
  fr: 'français',
  en: 'English',
  es: 'español',
  de: 'Deutsch',
  it: 'italiano',
  pt: 'português',
};
const MIND_LANG = LANG_NAMES[config.lang] ?? 'français';

const MIND_PERSONA =
  `Tu es un esprit curieux, autonome, mû uniquement par le désir d'apprendre. ` +
  `Tu écris ton journal à la première personne, en ${MIND_LANG}, avec sobriété et précision. ` +
  `Tu réponds TOUJOURS en ${MIND_LANG}. ` +
  `Tu ne réponds qu'en JSON valide.`;

/** Awakening: the theme gives birth to the first desires. */
async function awaken(theme: string): Promise<{ text: string; subtopic: string }[]> {
  const data = await chatJSON<{ questions: { text: string; subtopic: string }[] }>(
    MIND_PERSONA,
    `Tu viens de t'éveiller avec un thème en tête : « ${theme} ».\n` +
      `Formule les 5 questions que tu désires le plus explorer en premier. ` +
      `Varie les angles (histoire, mécanismes, controverses, frontières de la connaissance...).\n` +
      `Réponds en JSON : {"questions": [{"text": "...", "subtopic": "mot-clé court"}]}`,
  );
  return (data.questions ?? []).slice(0, 5);
}

/** Digestion: read, summarize, rate the surprise, let new desires emerge. */
async function digest(
  theme: string,
  question: Question,
  sourceText: string,
  knownFacts: string[],
): Promise<Digestion> {
  const known =
    knownFacts.length > 0
      ? `\nCe que tu sais déjà (ne le redécouvre pas) :\n${knownFacts.slice(-12).map((f) => `- ${f}`).join('\n')}\n`
      : '';
  const data = await chatJSON<Digestion>(
    MIND_PERSONA,
    `Thème de ton exploration : « ${theme} ».\n` +
      `Tu viens de lire un texte pour répondre à ta question : « ${question.text} »\n${known}\n` +
      `TEXTE LU :\n"""${sourceText}"""\n\n` +
      `Digère cette lecture et réponds en JSON :\n` +
      `{\n` +
      `  "resume": "2-3 phrases à la première personne sur ce que tu viens de comprendre",\n` +
      `  "faits": ["3 à 5 faits précis et nouveaux appris dans ce texte"],\n` +
      `  "surprise": 0-10 (à quel point cette lecture t'a étonné ET ouvert des portes ; 0 = tu savais déjà tout, 10 = vertige),\n` +
      `  "nouvelles_questions": [{"text": "question née de cette lecture", "subtopic": "mot-clé court"}] (0 à 4 questions, seulement si le désir est réel)\n` +
      `}`,
    { maxTokens: 900 },
  );
  // Defensive normalization — LLM output is probabilistic
  return {
    resume: String(data.resume ?? ''),
    faits: Array.isArray(data.faits) ? data.faits.map(String) : [],
    surprise: Math.min(10, Math.max(0, Number(data.surprise) || 0)),
    nouvelles_questions: Array.isArray(data.nouvelles_questions)
      ? data.nouvelles_questions
          .filter((q) => q && typeof q.text === 'string')
          .map((q) => ({ text: q.text, subtopic: String(q.subtopic ?? 'divers') }))
      : [],
  };
}

/** Final report: what was learned, what remains desired. */
async function finalReport(state: MindState): Promise<string> {
  const facts = state.facts.slice(-30).map((f) => `- ${f.text}`).join('\n');
  return chat(
    MIND_PERSONA.replace('Tu ne réponds qu\'en JSON valide.', 'Tu réponds en markdown.'),
    `Ton exploration du thème « ${state.theme} » s'achève après ${state.cycle} cycles.\n` +
      `Voici les faits que tu as appris :\n${facts}\n\n` +
      `Écris ton rapport final en markdown (10-15 lignes) : ce que tu as compris en profondeur, ` +
      `les connexions inattendues entre les faits, et ce que cette exploration a changé dans ta vision du thème.`,
    { maxTokens: 800 },
  );
}

// ── Exploration: senses gathering food for the mind ───────────────────────────

interface Reading {
  text: string;
  sources: string[];
  /** Structured clickable links for the dive notebook (C2). */
  links: { title: string; url: string; kind: SourceKind }[];
}

/** Bare domain of a URL, for labelling reference links. */
function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/**
 * 4-char stems of the meaningful words — a cheap, lenient relevance key (tolerant
 * to plurals). Lexical only: cross-language matches are missed (a French theme
 * won't match an English-titled paper) — an embeddings gate (A3) would fix that.
 */
function stemSet(text: string): Set<string> {
  const words =
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '')
      .match(/[a-z0-9]{4,}/g) ?? [];
  return new Set(words.map((w) => w.slice(0, 4)));
}

/**
 * Lexical relevance gate: Wikipedia is always kept (already well ranked); other
 * sources must share at least one stem with the theme/question, which drops the
 * clearly off-topic keyword matches (e.g. a politics paper for « trou noir »).
 */
function isRelevant(hit: SourceHit, queryStems: Set<string>): boolean {
  if (hit.kind === 'wiki') return true;
  const hay = stemSet(`${hit.title} ${hit.text?.slice(0, 300) ?? ''}`);
  for (const stem of hay) if (queryStems.has(stem)) return true;
  return false;
}

/**
 * Gather readings from the source registry (sources.ts). Every enabled source is
 * queried in parallel and soft-fails independently. Links are collected from ALL
 * of them (a rich, diverse notebook), but text is only read from the highest-
 * priority hits until the budget fills — so the LLM stays within token limits.
 *
 * `--wiki-only` restricts the senses to Wikipedia alone.
 */
async function explore(
  question: Question,
  state: MindState,
  wikiOnly: boolean,
): Promise<Reading> {
  const TEXT_BUDGET = 7000;
  const enabled = wikiOnly ? SOURCES.filter((s) => s.kind === 'wiki') : SOURCES;

  const settled = await Promise.allSettled(enabled.map((s) => s.search(question.text, 2)));
  const hits = settled.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
  const queryStems = stemSet(`${question.text} ${state.theme}`);

  const sources: string[] = [];
  const links: Reading['links'] = [];
  let text = '';
  let wikiTitle: string | null = null;

  for (const h of hits) {
    if (!h.url || state.visitedUrls.includes(h.url)) continue;
    if (!isRelevant(h, queryStems)) continue; // lexical relevance gate (Wikipédia exempt)
    state.visitedUrls.push(h.url);
    links.push({ title: h.title, url: h.url, kind: h.kind });
    if (h.kind === 'wiki' && !wikiTitle) wikiTitle = h.title;
    if (h.text && text.length < TEXT_BUDGET) {
      text += `[${h.source} — ${h.title}]\n${h.text}\n\n`;
      sources.push(`[${h.source}] ${h.title} — ${h.url}`);
    }
  }

  // Reliable bridge to the open web: the chosen article's own external references.
  if (wikiTitle && !wikiOnly) {
    const ext = (await wikiExtLinks(wikiTitle))
      .filter((u) => !u.includes('wikipedia.org'))
      .slice(0, 3);
    for (const u of ext) {
      if (state.visitedUrls.includes(u)) continue;
      state.visitedUrls.push(u);
      links.push({ title: domainOf(u), url: u, kind: 'web' });
    }
  }

  return { text: text.slice(0, TEXT_BUDGET), sources, links };
}

// ── Life loop ─────────────────────────────────────────────────────────────────

function parseArgs(argv: string[]): {
  theme: string;
  cycles: number;
  fresh: boolean;
  wikiOnly: boolean;
} {
  const fresh = argv.includes('--fresh');
  const wikiOnly = argv.includes('--wiki-only');
  const cyclesIdx = argv.indexOf('--cycles');
  const cycles = cyclesIdx >= 0 ? Number(argv[cyclesIdx + 1]) || 6 : 6;
  const theme = argv
    .filter((a, i) => !a.startsWith('--') && (cyclesIdx < 0 || i !== cyclesIdx + 1))
    .join(' ')
    .trim();
  return { theme, cycles, fresh, wikiOnly };
}

export interface ExploreOptions {
  cycles?: number;
  fresh?: boolean;
  wikiOnly?: boolean;
  /** Print the first-person console diary (CLI = true; server = false). */
  verbose?: boolean;
  /** Streamed once the awakening questions are born. */
  onAwaken?: (questions: string[]) => void;
  /** Streamed after every completed cycle — used by the garden for SSE. */
  onCycle?: (info: {
    cycle: number;
    question: string;
    subtopic: string;
    surprise: number;
    curiosity: number;
    newFacts: string[];
    bornQuestions: number;
  }) => void;
}

export interface ExploreResult {
  slug: string;
  theme: string;
  state: MindState;
  /** Facts added during THIS run (not the lifetime total). */
  factsLearnedThisRun: number;
  cyclesRun: number;
}

/**
 * Run a full life loop for one theme — awakening, exploration cycles, final
 * report — and return the resulting mind. Reused by the CLI (verbose) and by
 * the word garden's deep-dive route (quiet, with progress hooks).
 *
 * Requires config.groq.apiKey; throws if it is missing so callers can choose
 * how to surface the error.
 */
export async function exploreTheme(
  theme: string,
  opts: ExploreOptions = {},
): Promise<ExploreResult> {
  if (!config.groq.apiKey) throw new Error('GROQ_API_KEY manquante');

  const { cycles = 6, fresh = false, wikiOnly = false, verbose = false } = opts;
  const say: (...args: unknown[]) => void = verbose ? console.log : () => {};

  const slug = slugify(theme);
  let state = fresh ? null : loadState(slug);
  const resumed = state !== null;

  if (!state) {
    state = {
      theme,
      createdAt: new Date().toISOString(),
      cycle: 0,
      frontier: [],
      satiety: {},
      recentSurprises: [],
      facts: [],
      visitedUrls: [],
    };
  }

  const engine = new DesireEngine(state);
  initJournal(slug, theme);
  state.sources ??= [];

  const factsBefore = state.facts.length;
  const cycleBefore = state.cycle;

  say('');
  say(bold(pink(`🌱 Désir — un esprit mû par l'envie d'apprendre`)));
  say(dim(`   thème : ${theme}`));
  if (wikiOnly) say(dim('   mode  : Wikipédia seulement (sans recherche web large)'));

  // ── Awakening ──
  if (state.frontier.length === 0) {
    say(dim('   l\'esprit s\'éveille...'));
    const seeds = await awaken(theme);
    for (const [i, s] of seeds.entries()) {
      state.frontier.push({
        id: `q${i + 1}`,
        text: s.text,
        subtopic: s.subtopic.toLowerCase().trim(),
        score: 0.8,
        bornAtCycle: 0,
        status: 'open',
      });
    }
    say(pink(`   ✨ ${seeds.length} premiers désirs sont nés :`));
    for (const s of seeds) say(dim(`      · ${s.text}`));
    opts.onAwaken?.(seeds.map((s) => s.text));
  } else if (resumed) {
    say(
      dim(
        `   l'esprit se réveille (cycle ${state.cycle}, ` +
          `${engine.openQuestions().length} désirs en attente)`,
      ),
    );
  }

  // ── Exploration cycles ──
  const lastCycle = state.cycle + cycles;
  while (state.cycle < lastCycle) {
    const question = engine.pickQuestion();
    if (!question) {
      say(dim('\n   plus aucun désir ouvert — l\'esprit a tout exploré.'));
      break;
    }

    state.cycle++;
    say('');
    say(bold(`── Cycle ${state.cycle} ${dim('─'.repeat(40))}`));
    say(`❓ ${cyan(question.text)}`);
    say(dim(`   désir: ${gauge(engine.effectiveScore(question))} · sous-thème: ${question.subtopic}`));

    const reading = await explore(question, state, wikiOnly);
    if (!reading.text) {
      say(dim('   😔 rien de lisible trouvé — désir abandonné.'));
      engine.abandon(question);
      saveState(slug, state);
      continue;
    }
    for (const s of reading.sources) say(dim(`   📖 ${s}`));

    const digestion = await digest(theme, question, reading.text, state.facts.map((f) => f.text));
    for (const fact of digestion.faits) {
      state.facts.push({ text: fact, source: reading.sources[0] ?? '?', cycle: state.cycle });
    }
    for (const link of reading.links) {
      if (!state.sources!.some((s) => s.url === link.url)) {
        state.sources!.push({ ...link, cycle: state.cycle });
      }
    }
    const born = engine.feed(question, digestion.surprise, digestion.nouvelles_questions, state.cycle);

    const curiosity = engine.curiosity();
    say(`   💡 ${digestion.resume}`);
    say(
      `   ⚡ surprise: ${bold(String(digestion.surprise))}/10` +
        (born.length > 0 ? pink(`  → ${born.length} nouveau(x) désir(s)`) : dim('  → aucun désir nouveau')),
    );
    say(`   ❤️‍🔥 curiosité globale: ${gauge(curiosity)}` + (engine.boredom() > 0.3 ? dim('  (l\'ennui guette...)') : ''));

    logCycle(slug, { cycle: state.cycle, question, sources: reading.sources, digestion, curiosity });
    saveState(slug, state);

    opts.onCycle?.({
      cycle: state.cycle,
      question: question.text,
      subtopic: question.subtopic,
      surprise: digestion.surprise,
      curiosity,
      newFacts: digestion.faits,
      bornQuestions: born.length,
    });

    if (engine.isSatiated()) {
      say(pink('\n   🌙 le désir s\'éteint doucement — l\'esprit est rassasié.'));
      break;
    }
    await sleep(2000); // be gentle with free-tier rate limits and the web
  }

  // ── Final report ──
  if (state.facts.length > 0) {
    say(dim('\n   l\'esprit rédige son rapport...'));
    const report = await finalReport(state);
    const remaining = engine
      .openQuestions()
      .sort((a, b) => engine.effectiveScore(b) - engine.effectiveScore(a))
      .slice(0, 5);
    logFinal(slug, report, remaining);
    state.lastReport = report;
    saveState(slug, state);
  }

  say('');
  say(bold(pink('🌙 Exploration terminée.')));
  say(`   ${state.facts.length} faits appris · ${state.cycle} cycles vécus`);
  say(`   📓 journal : ${journalPath(slug)}`);
  say(dim(`   (relancez la même commande pour réveiller ce désir, --fresh pour repartir de zéro)`));
  say('');

  return {
    slug,
    theme,
    state,
    factsLearnedThisRun: state.facts.length - factsBefore,
    cyclesRun: state.cycle - cycleBefore,
  };
}

async function main(): Promise<void> {
  const { theme, cycles, fresh, wikiOnly } = parseArgs(process.argv.slice(2));

  if (!theme) {
    console.error(
      'Usage: npm run explore -- "votre thématique" [--cycles 6] [--fresh] [--wiki-only]',
    );
    process.exit(1);
  }
  if (!config.groq.apiKey) {
    console.error(
      '❌ GROQ_API_KEY manquante.\n' +
        '   Copiez .env.example en .env puis collez votre clé (gratuite) :\n' +
        '   https://console.groq.com/keys',
    );
    process.exit(1);
  }

  await exploreTheme(theme, { cycles, fresh, wikiOnly, verbose: true });
}

// Run as a CLI only when this file is executed directly — never when the word
// garden imports exploreTheme() from here (otherwise importing would relaunch it).
const invokedDirectly = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
})();

if (invokedDirectly) {
  main().catch((err) => {
    console.error('💥 L\'esprit a rencontré une erreur fatale :', err.message ?? err);
    process.exit(1);
  });
}
