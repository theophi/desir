/**
 * desire.test.ts — Unit tests for the desire engine.
 *
 * Tests are purely behavioral: they probe observable outputs rather than
 * checking private constants, so the engine can be refactored freely as
 * long as the contracts below hold.
 *
 * No network calls; no file I/O.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DesireEngine } from '../src/desire.js';
import type { MindState, Question } from '../src/types.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Build a minimal valid MindState, overridable with partials. */
function makeState(partial: Partial<MindState> = {}): MindState {
  return {
    theme: 'test-theme',
    createdAt: new Date().toISOString(),
    cycle: 0,
    frontier: [],
    satiety: {},
    recentSurprises: [],
    facts: [],
    visitedUrls: [],
    ...partial,
  };
}

/** Shorthand to create an open question. */
function makeQuestion(overrides: Partial<Question> = {}): Question {
  return {
    id: 'q1',
    text: 'Pourquoi les trous noirs absorbent-ils la lumière ?',
    subtopic: 'gravitation',
    score: 0.8,
    bornAtCycle: 0,
    status: 'open',
    ...overrides,
  };
}

// ── boredom() ─────────────────────────────────────────────────────────────────

describe('boredom()', () => {
  it('returns 0 when fewer than 3 recent surprises', () => {
    const e = new DesireEngine(makeState({ recentSurprises: [1, 2] }));
    expect(e.boredom()).toBe(0);
  });

  it('returns 0 when the frontier is empty (no surprises yet)', () => {
    const e = new DesireEngine(makeState({ recentSurprises: [] }));
    expect(e.boredom()).toBe(0);
  });

  it('returns 0 when average surprise equals the floor', () => {
    // floor = 4; avg [4,4,4] = 4 → boredom = 0
    const e = new DesireEngine(makeState({ recentSurprises: [4, 4, 4] }));
    expect(e.boredom()).toBe(0);
  });

  it('returns positive boredom when average surprise is below the floor', () => {
    // avg [1,1,1] = 1 → boredom = (4-1)/4 = 0.75
    const e = new DesireEngine(makeState({ recentSurprises: [1, 1, 1] }));
    expect(e.boredom()).toBeCloseTo(0.75);
  });

  it('only considers the 3 most recent surprises', () => {
    // First two are terrible, last three are great → no boredom
    const e = new DesireEngine(makeState({ recentSurprises: [1, 1, 9, 8, 10] }));
    expect(e.boredom()).toBe(0);
  });
});

// ── curiosity() ───────────────────────────────────────────────────────────────

describe('curiosity()', () => {
  it('returns 0 with no open questions', () => {
    const e = new DesireEngine(makeState());
    expect(e.curiosity()).toBe(0);
  });

  it('returns positive value when open questions exist', () => {
    const state = makeState({ frontier: [makeQuestion()] });
    const e = new DesireEngine(state);
    expect(e.curiosity()).toBeGreaterThan(0);
  });

  it('decreases when boredom is high', () => {
    const fresh = new DesireEngine(makeState({
      frontier: [makeQuestion({ score: 0.8 })],
      recentSurprises: [], // no history → no boredom
    }));
    const bored = new DesireEngine(makeState({
      frontier: [makeQuestion({ score: 0.8 })],
      recentSurprises: [1, 1, 1], // avg 1 → high boredom
    }));
    expect(bored.curiosity()).toBeLessThan(fresh.curiosity());
  });
});

// ── effectiveScore() ─────────────────────────────────────────────────────────

describe('effectiveScore()', () => {
  it('equals question score when satiety is zero', () => {
    const q = makeQuestion({ score: 0.7, subtopic: 'test' });
    const e = new DesireEngine(makeState({ frontier: [q] }));
    expect(e.effectiveScore(q)).toBeCloseTo(0.7);
  });

  it('is zero when satiety is full (1)', () => {
    const q = makeQuestion({ score: 0.9, subtopic: 'blackhole' });
    const e = new DesireEngine(makeState({
      frontier: [q],
      satiety: { blackhole: 1 },
    }));
    expect(e.effectiveScore(q)).toBeCloseTo(0);
  });

  it('is proportionally dampened by partial satiety', () => {
    const q = makeQuestion({ score: 1.0, subtopic: 'cosmos' });
    const e = new DesireEngine(makeState({
      frontier: [q],
      satiety: { cosmos: 0.5 },
    }));
    expect(e.effectiveScore(q)).toBeCloseTo(0.5);
  });
});

// ── novelty() ────────────────────────────────────────────────────────────────

describe('novelty()', () => {
  it('returns 1 when the frontier is empty (everything is new)', () => {
    const e = new DesireEngine(makeState());
    expect(e.novelty('pourquoi les étoiles brillent dans le ciel')).toBe(1);
  });

  it('returns a low value for a text nearly identical to an existing question', () => {
    const q = makeQuestion({ text: 'comment se forment les trous noirs stellaires massifs' });
    const e = new DesireEngine(makeState({ frontier: [q] }));
    const n = e.novelty('comment se forment les trous noirs stellaires massifs');
    expect(n).toBeLessThan(0.2);
  });

  it('returns a high value for a genuinely different question', () => {
    const q = makeQuestion({ text: 'histoire de la cuisine française traditionnelle' });
    const e = new DesireEngine(makeState({ frontier: [q] }));
    const n = e.novelty('pourquoi les planètes sont sphériques dans cosmos');
    expect(n).toBeGreaterThan(0.7);
  });
});

// ── feed() ────────────────────────────────────────────────────────────────────

describe('feed()', () => {
  it('marks the answered question as answered', () => {
    const q = makeQuestion();
    const e = new DesireEngine(makeState({ frontier: [q] }));
    e.feed(q, 7, [], 1);
    expect(q.status).toBe('answered');
  });

  it('records the surprise in recentSurprises', () => {
    const q = makeQuestion();
    const state = makeState({ frontier: [q] });
    const e = new DesireEngine(state);
    e.feed(q, 6, [], 1);
    expect(state.recentSurprises).toContain(6);
  });

  it('raises satiety on the answered subtopic', () => {
    const q = makeQuestion({ subtopic: 'gravitation' });
    const state = makeState({ frontier: [q] });
    const e = new DesireEngine(state);
    const before = state.satiety['gravitation'] ?? 0;
    e.feed(q, 5, [], 1);
    expect(state.satiety['gravitation']).toBeGreaterThan(before);
  });

  it('raises satiety MORE when the reading is dull (low surprise)', () => {
    const q1 = makeQuestion({ subtopic: 'topic-dull', id: 'q1' });
    const q2 = makeQuestion({ subtopic: 'topic-vivid', id: 'q2' });
    const state1 = makeState({ frontier: [q1] });
    const state2 = makeState({ frontier: [q2] });

    new DesireEngine(state1).feed(q1, 0, [], 1);   // dull → more satiety
    new DesireEngine(state2).feed(q2, 10, [], 1);  // vivid → less satiety

    expect(state1.satiety['topic-dull']).toBeGreaterThan(state2.satiety['topic-vivid']);
  });

  it('rejects new questions whose novelty is too low', () => {
    // An existing question is nearly identical to the proposed new one
    const existing = makeQuestion({
      id: 'q1',
      text: 'pourquoi les trous noirs absorbent la lumiere dans espace',
    });
    const state = makeState({ frontier: [existing] });
    const e = new DesireEngine(state);

    const added = e.feed(existing, 8, [
      { text: 'pourquoi les trous noirs absorbent la lumiere dans espace', subtopic: 'gravitation' },
    ], 1);
    expect(added).toHaveLength(0);
  });

  it('accepts genuinely novel questions', () => {
    const q = makeQuestion();
    const e = new DesireEngine(makeState({ frontier: [q] }));

    const added = e.feed(q, 8, [
      { text: 'origine de la lune formation crateres impact asteroïdes', subtopic: 'lune' },
    ], 1);
    expect(added.length).toBeGreaterThan(0);
    expect(added[0].status).toBe('open');
  });

  it('caps new questions at 4 per call', () => {
    const q = makeQuestion({ id: 'q1' });
    const e = new DesireEngine(makeState({ frontier: [q] }));

    const candidates = [
      { text: 'origine de la lune formation crateres asteroïdes impact', subtopic: 'lune' },
      { text: 'galaxie andromede collision voie lactee etoiles formation', subtopic: 'galaxie' },
      { text: 'matiere noire detection particules expériences cern accelerateur', subtopic: 'matiere' },
      { text: 'thermonucleaire fusion etoiles geantes supernovae explosion', subtopic: 'fusion' },
      { text: 'exoplanetes atmosphere habitabilite eau liquide vie', subtopic: 'exo' }, // 5th
    ];
    const added = e.feed(q, 8, candidates, 1);
    expect(added.length).toBeLessThanOrEqual(4);
  });

  it('assigns sequential q-ids to new questions', () => {
    const q = makeQuestion({ id: 'q1' });
    const state = makeState({ frontier: [q] });
    const e = new DesireEngine(state);
    const added = e.feed(q, 9, [
      { text: 'formation étoiles neutrons pulsars magnétars nébuleuses cosmos', subtopic: 'neutron' },
    ], 1);
    expect(added[0]?.id).toMatch(/^q\d+$/);
  });
});

// ── pickQuestion() ────────────────────────────────────────────────────────────

describe('pickQuestion()', () => {
  it('returns null when frontier is empty', () => {
    const e = new DesireEngine(makeState());
    expect(e.pickQuestion()).toBeNull();
  });

  it('returns null when all questions are answered', () => {
    const q = makeQuestion({ status: 'answered' });
    const e = new DesireEngine(makeState({ frontier: [q] }));
    expect(e.pickQuestion()).toBeNull();
  });

  it('returns the best-scored question when Math.random >= 0.2', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const high = makeQuestion({ id: 'q1', score: 0.9, subtopic: 'cosmos' });
    const low  = makeQuestion({ id: 'q2', score: 0.3, subtopic: 'autre',
      text: 'question sans rapport aucun avec le cosmos ou les etoiles' });
    const e = new DesireEngine(makeState({ frontier: [high, low] }));
    const picked = e.pickQuestion();
    vi.restoreAllMocks();
    expect(picked?.id).toBe('q1');
  });

  it('returns a wildcard (not the top) when random < 0.2 and > 3 open questions', () => {
    // First call returns 0.05 (wildcard trigger), subsequent for index selection may vary
    vi.spyOn(Math, 'random').mockReturnValue(0.05);
    const questions: Question[] = [
      makeQuestion({ id: 'q1', score: 0.9, subtopic: 'top',
        text: 'question principale cosmos gravitation etoiles noires' }),
      makeQuestion({ id: 'q2', score: 0.4, subtopic: 'b',
        text: 'lune formation crateres asteroïdes impact surface' }),
      makeQuestion({ id: 'q3', score: 0.3, subtopic: 'c',
        text: 'galaxie andromede collision voie lactee nebuleuse' }),
      makeQuestion({ id: 'q4', score: 0.2, subtopic: 'd',
        text: 'matiere noire detection particules expériences physique' }),
    ];
    const e = new DesireEngine(makeState({ frontier: questions }));
    const picked = e.pickQuestion();
    vi.restoreAllMocks();
    // With > 3 questions and random < 0.2, the wildcard path avoids the best (q1)
    expect(picked?.id).not.toBe('q1');
  });
});

// ── abandon() ────────────────────────────────────────────────────────────────

describe('abandon()', () => {
  it('marks the question as abandoned', () => {
    const q = makeQuestion();
    const e = new DesireEngine(makeState({ frontier: [q] }));
    e.abandon(q);
    expect(q.status).toBe('abandoned');
  });
});

// ── isSatiated() ─────────────────────────────────────────────────────────────

describe('isSatiated()', () => {
  it('returns false when there are open high-scoring questions', () => {
    const q = makeQuestion({ score: 0.9 });
    const e = new DesireEngine(makeState({ frontier: [q] }));
    expect(e.isSatiated()).toBe(false);
  });

  it('returns true when frontier is empty (curiosity = 0 < threshold)', () => {
    const e = new DesireEngine(makeState());
    expect(e.isSatiated()).toBe(true);
  });

  it('returns true when all questions are answered', () => {
    const q = makeQuestion({ status: 'answered' });
    const e = new DesireEngine(makeState({ frontier: [q] }));
    expect(e.isSatiated()).toBe(true);
  });
});

// ── openQuestions() ───────────────────────────────────────────────────────────

describe('openQuestions()', () => {
  it('returns only open questions', () => {
    const state = makeState({
      frontier: [
        makeQuestion({ id: 'q1', status: 'open' }),
        makeQuestion({ id: 'q2', status: 'answered' }),
        makeQuestion({ id: 'q3', status: 'abandoned' }),
      ],
    });
    const e = new DesireEngine(state);
    const open = e.openQuestions();
    expect(open).toHaveLength(1);
    expect(open[0].id).toBe('q1');
  });

  it('returns empty array when all questions are closed', () => {
    const state = makeState({
      frontier: [
        makeQuestion({ id: 'q1', status: 'answered' }),
        makeQuestion({ id: 'q2', status: 'abandoned' }),
      ],
    });
    const e = new DesireEngine(state);
    expect(e.openQuestions()).toHaveLength(0);
  });
});
