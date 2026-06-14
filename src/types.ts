/**
 * types.ts — Shared types for the desire-driven learning system.
 *
 * The mental model: the agent's "mind" (MindState) holds a frontier of open
 * questions. Each question carries a desire score. Reading the web produces
 * surprise, which spawns new questions; repetition produces satiety, which
 * dampens desire for a subtopic. The whole state is persisted between runs.
 */

export interface Question {
  id: string;
  text: string;
  /** Short subtopic label, used to track satiety per area of the theme. */
  subtopic: string;
  /** Desire intensity in [0, 1] at birth (before satiety dampening). */
  score: number;
  bornAtCycle: number;
  status: 'open' | 'answered' | 'abandoned';
}

export interface Fact {
  text: string;
  source: string;
  cycle: number;
}

export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
}

/** What the LLM returns after digesting a reading. */
export interface Digestion {
  resume: string;
  faits: string[];
  /** 0–10: how much the reading surprised the mind and opened new doors. */
  surprise: number;
  nouvelles_questions: { text: string; subtopic: string }[];
}

export interface CycleLog {
  cycle: number;
  question: Question;
  sources: string[];
  digestion: Digestion;
  curiosity: number;
}

/** The persistent "mind" of the agent — saved to state/<slug>.json. */
export interface MindState {
  theme: string;
  createdAt: string;
  cycle: number;
  frontier: Question[];
  /** Satiety per subtopic in [0, 1] — 1 means completely bored of it. */
  satiety: Record<string, number>;
  /** Surprise history (0–10), used to compute boredom. */
  recentSurprises: number[];
  facts: Fact[];
  visitedUrls: string[];
  /** Structured, clickable sources read across runs (deduped by url) — dive notebook. */
  sources?: { title: string; url: string; kind: string; cycle: number }[];
  /** Most recent final report (markdown), surfaced by the dive notebook. */
  lastReport?: string;
}
