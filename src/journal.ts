/**
 * journal.ts — Persistence: the mind's memory.
 *
 * Two artifacts per theme:
 *   - journal/<slug>.md   : human-readable learning diary (append-only)
 *   - state/<slug>.json   : full MindState, reloaded on the next run so the
 *                           desire persists across sessions.
 */

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CycleLog, MindState, Question } from './types.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const JOURNAL_DIR = join(ROOT, 'journal');
const STATE_DIR = join(ROOT, 'state');

/** "Les trous noirs supermassifs" → "les-trous-noirs-supermassifs" */
export function slugify(theme: string): string {
  return theme
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

export function loadState(slug: string): MindState | null {
  const path = join(STATE_DIR, `${slug}.json`);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, 'utf-8')) as MindState;
  } catch {
    return null;
  }
}

export function saveState(slug: string, state: MindState): void {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(join(STATE_DIR, `${slug}.json`), JSON.stringify(state, null, 2));
}

function journalPath(slug: string): string {
  return join(JOURNAL_DIR, `${slug}.md`);
}

/** Create the diary with its header if it does not exist yet. */
export function initJournal(slug: string, theme: string): string {
  mkdirSync(JOURNAL_DIR, { recursive: true });
  const path = journalPath(slug);
  if (!existsSync(path)) {
    writeFileSync(
      path,
      `# 🌱 Journal d'apprentissage — ${theme}\n\n` +
        `> Né le ${new Date().toLocaleString('fr-FR')} du désir de comprendre : **${theme}**\n\n`,
    );
  }
  return path;
}

/** Append one exploration cycle to the diary. */
export function logCycle(slug: string, log: CycleLog): void {
  const d = log.digestion;
  const lines = [
    `---`,
    ``,
    `## Cycle ${log.cycle} — ${log.question.text}`,
    ``,
    `*Sous-thème : ${log.question.subtopic} · Surprise : ${d.surprise}/10 · Curiosité globale : ${Math.round(log.curiosity * 100)}%*`,
    ``,
    d.resume,
    ``,
    `**Ce que j'ai retenu :**`,
    ...d.faits.map((f) => `- ${f}`),
    ``,
    `**Sources lues :**`,
    ...log.sources.map((s) => `- ${s}`),
    ``,
  ];
  if (d.nouvelles_questions.length > 0) {
    lines.push(
      `**Nouveaux désirs nés de cette lecture :**`,
      ...d.nouvelles_questions.map((q) => `- ${q.text} *(${q.subtopic})*`),
      ``,
    );
  }
  appendFileSync(journalPath(slug), lines.join('\n') + '\n');
}

/** Append the final report and the desires left unsatisfied. */
export function logFinal(
  slug: string,
  report: string,
  remaining: Question[],
): void {
  const lines = [
    `---`,
    ``,
    `# 🌙 Rapport final — ${new Date().toLocaleString('fr-FR')}`,
    ``,
    report,
    ``,
  ];
  if (remaining.length > 0) {
    lines.push(
      `## Ce que je désire encore savoir`,
      ...remaining.map((q) => `- ${q.text}`),
      ``,
    );
  }
  appendFileSync(journalPath(slug), lines.join('\n') + '\n');
}

export { journalPath };
