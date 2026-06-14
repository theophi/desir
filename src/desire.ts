/**
 * desire.ts — The desire engine: intrinsic motivation as a dynamical system.
 *
 * Inspired by the "learning progress" hypothesis (Oudeyer & Kaplan):
 * an agent stays curious about what surprises it, and grows bored of what
 * stops teaching it anything new.
 *
 * Four interacting quantities:
 *   - desire (per question): how much the mind wants to answer it.
 *   - satiety (per subtopic): rises with each visit, dampens desire there.
 *   - surprise (per reading, 0–10): rated by the LLM; feeds new desires.
 *   - boredom (global): rises when recent readings stopped surprising.
 *
 * The mind "dies of satisfaction" when global curiosity falls below a
 * vital threshold — that is the natural end of an exploration.
 */

import type { MindState, Question } from './types.js';

const WILDCARD_CHANCE = 0.2; // exploration vs exploitation
const SATIETY_PER_VISIT = 0.08; // every visit satisfies a little...
const SATIETY_WHEN_DULL = 0.25; // ...and dull readings satisfy a lot
const BOREDOM_SURPRISE_FLOOR = 4; // avg surprise below this → boredom grows
const MIN_NOVELTY = 0.3; // questions too close to known ones are rejected
const VITAL_THRESHOLD = 0.15; // below this curiosity, the desire dies out

export class DesireEngine {
  constructor(private state: MindState) {}

  /** Global curiosity in [0, 1]: how alive the desire to learn still is. */
  curiosity(): number {
    const open = this.openQuestions();
    if (open.length === 0) return 0;
    const top = open
      .map((q) => this.effectiveScore(q))
      .sort((a, b) => b - a)
      .slice(0, 5);
    const base = top.reduce((sum, v) => sum + v, 0) / top.length;
    return base * (1 - this.boredom() * 0.5);
  }

  /** Boredom in [0, 1]: rises when the last readings stopped surprising. */
  boredom(): number {
    const recent = this.state.recentSurprises.slice(-3);
    if (recent.length < 3) return 0;
    const avg = recent.reduce((sum, v) => sum + v, 0) / recent.length;
    return Math.max(0, (BOREDOM_SURPRISE_FLOOR - avg) / BOREDOM_SURPRISE_FLOOR);
  }

  /** Desire for one question = its score, dampened by subtopic satiety. */
  effectiveScore(q: Question): number {
    const satiety = this.state.satiety[q.subtopic] ?? 0;
    return q.score * (1 - satiety);
  }

  /**
   * Pick the next question to pursue: usually the most desired one, but
   * sometimes a wildcard — desire is not an optimizer, it wanders.
   */
  pickQuestion(): Question | null {
    const open = this.openQuestions();
    if (open.length === 0) return null;
    const sorted = [...open].sort(
      (a, b) => this.effectiveScore(b) - this.effectiveScore(a),
    );
    if (sorted.length > 3 && Math.random() < WILDCARD_CHANCE) {
      const rest = sorted.slice(1);
      return rest[Math.floor(Math.random() * rest.length)];
    }
    return sorted[0];
  }

  /**
   * Digest a learning episode: the answered question closes, satiety on its
   * subtopic rises (more if the reading was dull), and the surprise it
   * produced gives birth to new desires.
   * Returns the questions that were actually added to the frontier.
   */
  feed(
    answered: Question,
    surprise: number,
    newQuestions: { text: string; subtopic: string }[],
    cycle: number,
  ): Question[] {
    answered.status = 'answered';
    this.state.recentSurprises.push(surprise);

    const dullness = 1 - clamp(surprise / 10, 0, 1);
    const previous = this.state.satiety[answered.subtopic] ?? 0;
    this.state.satiety[answered.subtopic] = clamp(
      previous + SATIETY_PER_VISIT + SATIETY_WHEN_DULL * dullness,
      0,
      1,
    );

    const added: Question[] = [];
    for (const nq of newQuestions.slice(0, 4)) {
      const novelty = this.novelty(nq.text);
      if (novelty < MIN_NOVELTY) continue; // already desired something too close
      const score = clamp(0.3 + (surprise / 10) * 0.5 + novelty * 0.2, 0, 1);
      const question: Question = {
        id: `q${this.state.frontier.length + 1}`,
        text: nq.text,
        subtopic: nq.subtopic.toLowerCase().trim(),
        score,
        bornAtCycle: cycle,
        status: 'open',
      };
      this.state.frontier.push(question);
      added.push(question);
    }
    return added;
  }

  /** Mark a question as abandoned (no readable source found). */
  abandon(q: Question): void {
    q.status = 'abandoned';
  }

  /**
   * Novelty in [0, 1] = 1 − max word-overlap (Jaccard) with the existing
   * frontier. Cheap proxy for "is this a genuinely new direction?" —
   * a future upgrade is to use embeddings (VoyageAI) instead.
   */
  novelty(text: string): number {
    const a = significantWords(text);
    let maxSimilarity = 0;
    for (const q of this.state.frontier) {
      const b = significantWords(q.text);
      const intersection = [...a].filter((w) => b.has(w)).length;
      const union = new Set([...a, ...b]).size || 1;
      maxSimilarity = Math.max(maxSimilarity, intersection / union);
    }
    return 1 - maxSimilarity;
  }

  /** The desire dies out when curiosity falls below the vital threshold. */
  isSatiated(): boolean {
    return this.curiosity() < VITAL_THRESHOLD;
  }

  openQuestions(): Question[] {
    return this.state.frontier.filter((q) => q.status === 'open');
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** Lowercased, accent-stripped words of 4+ chars — the "meaning carriers". */
function significantWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .match(/[a-z0-9]{4,}/g) ?? [],
  );
}
