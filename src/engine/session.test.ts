import { describe, expect, it } from 'vitest';
import { Rating, createEmptyCard, type Card } from "ts-fsrs";
import { PACKS } from '../content/index';
import { buildSession, insertRetry, mutateForRetry, reviewLevel, STICKY_OFFSET } from './session';
import { commitSession } from './scheduler';
import { emptyProgress } from './store';
import { assumedKnown } from './curriculum';
import type { Pack } from '../content/schema';
/** A learner who has done everything taught before this unit. */
const ready = (pack: Pack, unitId: string) => ({ ...emptyProgress(), introduced: assumedKnown(pack, unitId) });

const sv = PACKS[0];
const FIKA = sv.units.find((u) => u.id === 'sv04_fika')!;
// deterministic rng
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('buildSession', () => {
  it('follows the loop: priming first, dialogue last, no text-free gaps', () => {
    const steps = buildSession(sv, 'fika', ready(sv, 'fika'), { rng: seeded() });
    expect(steps[0].kind).toBe('prime');
    expect(steps.at(-1)!.kind).toBe('dialogue');
    const kinds = steps.map((s) => s.kind);
    // receptive before productive
    // (building: letter tiles, or a whole sentence once the learner knows enough words)
    const build = kinds.findIndex((k) => k === 'tiles' || k === 'combo_build');
    expect(build).toBeGreaterThan(-1);
    expect(kinds.indexOf('listen_pick')).toBeLessThan(build);
    expect(build).toBeLessThan(kinds.indexOf('speak'));
    // micro-rule only after structured input
    expect(kinds.indexOf('structured')).toBeLessThan(kinds.indexOf('rule'));
  });

  it('does not repeat the rule once seen, and skips priming when nothing is new', () => {
    const p = { ...ready(sv, 'sv04_fika'), introduced: [...ready(sv, 'sv04_fika').introduced, ...FIKA.lexicon_ids], rulesSeen: ['sv04_fika'] };
    const kinds = buildSession(sv, 'sv04_fika', p, { rng: seeded() }).map((s) => s.kind);
    expect(kinds).not.toContain('prime');
    expect(kinds).not.toContain('rule');
    expect(kinds.length).toBeGreaterThan(3); // free practice still available
  });

  it('builds a valid session for the Punjabi demo pack', () => {
    const pa = PACKS[1];
    // (a lesson after the first: the first one shows the grammar tip instead of a sound pair)
    const steps = buildSession(pa, 'pa_jaanvar', { ...ready(pa, 'pa_jaanvar'), rulesSeen: ['pa_jaanvar'] }, { rng: seeded() });
    // ਘੋੜਾ / ਕੋੜਾ are spelled differently, so text-to-speech can voice the tone pair
    expect(steps.some((s) => s.kind === 'minimal_pair')).toBe(true);
    expect(steps.at(-1)!.kind).toBe('dialogue');
  });
});

describe('sticky buffer', () => {
  const steps = buildSession(sv, 'fika', ready(sv, 'fika'), { rng: seeded(7) });

  it(`re-inserts a failed item ${STICKY_OFFSET} steps later, in a different format`, () => {
    const i = steps.findIndex((s) => s.kind === 'listen_pick');
    const retry = mutateForRetry(sv, steps[i], seeded());
    const q = insertRetry(steps, i, retry);
    expect(q.length).toBe(steps.length + 1);
    // OFFSET steps later, or just before the final conversation if the lesson is shorter
    const at = Math.min(i + 1 + STICKY_OFFSET, steps.length - 1);
    expect(q[at].retry).toBe(true);
    expect(q[at].kind).not.toBe('listen_pick');
  });

  it('never pushes a retry past the capstone dialogue', () => {
    const last = steps.length - 2; // step right before dialogue
    const q = insertRetry(steps, last, mutateForRetry(sv, steps[last], seeded()));
    expect(q.at(-1)!.kind).toBe('dialogue');
    expect(q.at(-2)!.retry).toBe(true);
  });
});

describe('scheduler', () => {
  it('commits one review per item; a lapse rates Again', () => {
    const now = new Date('2026-01-01T10:00:00Z');
    const cards = commitSession({}, { a: { lapsed: false, ratings: [Rating.Good] }, b: { lapsed: true, ratings: [Rating.Easy] } }, now);
    expect(cards.a.reps).toBe(1);
    expect(cards.b.reps).toBe(1);
    expect(cards.b.lapses + cards.b.reps).toBeGreaterThan(0);
    expect(cards.a.due.getTime()).toBeGreaterThan(cards.b.due.getTime());
  });

  it('a stable card is scheduled further out than a new one', () => {
    const now = new Date('2026-01-01T10:00:00Z');
    let c: Record<string, Card> = { x: createEmptyCard(now) };
    for (let d = 0; d < 4; d++) c = commitSession(c, { x: { lapsed: false, ratings: [Rating.Good] } }, c.x.due);
    expect(c.x.stability).toBeGreaterThan(2);
  });
});

describe('difficulty targeting (~85% success)', () => {
  it('steps up when everything is right, down when struggling', () => {
    expect(reviewLevel(3, Array(10).fill(true))).toBeGreaterThan(reviewLevel(3, []));
    expect(reviewLevel(3, Array(10).fill(false))).toBeLessThan(reviewLevel(3, []));
  });
});

describe('v2: shorter sessions and more conversations', () => {
  it('a first session is about half the old length (≤ 15 steps)', () => {
    for (const id of sv.courses.find((c) => c.id === 'p1')!.unit_ids.filter((id) => id !== 'ordfoljd' && !id.startsWith('p_'))) {
      const steps = buildSession(sv, id, ready(sv, id), { rng: seeded(3) });
      expect(steps.length).toBeLessThanOrEqual(15);
      expect(steps.filter((s) => s.kind === 'prime')[0]).toMatchObject({ lexIds: expect.any(Array) });
    }
  });

  it('ends the first session with a short conversation that only uses known words', () => {
    const steps = buildSession(sv, 'sv04_fika', ready(sv, 'sv04_fika'), { rng: seeded(3) });
    const last = steps.at(-1)!;
    expect(last.kind).toBe('dialogue');
    const id = (last as { dialogueId?: string }).dialogueId;
    expect(id).toBeDefined(); // not the capstone: not all words known yet
    const known = new Set((steps[0] as { lexIds: string[] }).lexIds);
    const mini = FIKA.mini_dialogues!.find((d) => d.id === id)!;
    expect(mini.requires.every((r) => known.has(r))).toBe(true);
  });

  it('once all words are known: a short conversation mid-session and the capstone at the end', () => {
    const p = { ...ready(sv, 'sv04_fika'), introduced: [...ready(sv, 'sv04_fika').introduced, ...FIKA.lexicon_ids] };
    const steps = buildSession(sv, 'sv04_fika', p, { rng: seeded(3) });
    const dialogues = steps.filter((s) => s.kind === 'dialogue') as { dialogueId?: string }[];
    expect(dialogues.length).toBeGreaterThanOrEqual(2);
    expect(dialogues[0].dialogueId).toBeDefined();
    expect(dialogues.at(-1)!.dialogueId).toBeUndefined();
    expect(steps.at(-1)!.kind).toBe('dialogue');
  });

  it('skips word-melody drills when only device voices are available', () => {
    const steps = buildSession(sv, 'djur', ready(sv, 'djur'), { rng: seeded(3), accentAudio: false });
    expect(steps.some((s) => s.kind === 'minimal_pair')).toBe(false);
  });

  it('a missed speaking drill comes back as an easier format', () => {
    const r = mutateForRetry(sv, { kind: 'speak', lexId: 'sv_hund', tag: 'indef_sg' });
    expect(r.kind).toBe('tiles');
  });
});

describe('v3: courses, mini-courses, songs', () => {
  it('every course and unit builds a first session of at most 15 steps', () => {
    for (const c of sv.courses)
      for (const uid of c.unit_ids.filter((id) => !sv.units.find((u) => u.id === id)?.planned)) {
        const steps = buildSession(sv, uid, ready(sv, uid), { rng: seeded(5) });
        expect(steps.length, uid).toBeGreaterThan(2);
        expect(steps.length, uid).toBeLessThanOrEqual(15);
      }
  });

  it('has basic, intermediate, hard and at least 4 buyable mini-courses', () => {
    const levels = sv.courses.map((c) => c.level);
    expect(levels).toEqual(expect.arrayContaining(['A1', 'A2', 'B1', 'B2', 'extra']));
    const minis = sv.courses.filter((c) => c.level === 'mini');
    expect(minis.length).toBeGreaterThanOrEqual(4);
    for (const m of minis) expect(m.price).toBeGreaterThan(0);
  });

  it('a song session is: each line with a gap to fill, then the whole song', () => {
    const steps = buildSession(sv, 'imse', ready(sv, 'imse'), { rng: seeded(5) });
    const unit = sv.units.find((u) => u.id === 'imse')!;
    expect(steps.filter((s) => s.kind === 'song_line').length).toBe(unit.song!.lines.length);
    expect(steps.at(-1)!.kind).toBe('song_full');
    for (const s of steps)
      if (s.kind === 'song_line') expect(s.options).toContain(unit.song!.lines[s.line].gap);
  });

  it('shows a word-order tip once for units without a two-form contrast', () => {
    const first = buildSession(sv, 'ordfoljd', ready(sv, 'ordfoljd'), { rng: seeded(5) });
    expect(first.some((s) => s.kind === 'rule')).toBe(true);
    const later = buildSession(sv, 'ordfoljd', { ...ready(sv, 'ordfoljd'), rulesSeen: ['ordfoljd'] }, { rng: seeded(5) });
    expect(later.some((s) => s.kind === 'rule')).toBe(false);
  });

  it('never runs a pitch-accent drill from text-to-speech alone', () => {
    const steps = buildSession(sv, 'djur', ready(sv, 'djur'), { rng: seeded(5), accentAudio: true });
    expect(steps.some((s) => s.kind === 'minimal_pair')).toBe(false);
  });

  it('verbs: structured input contrasts present and past', () => {
    const steps = buildSession(sv, 'verb1', ready(sv, 'verb1'), { rng: seeded(5) });
    const si = steps.filter((s) => s.kind === 'structured') as { tags: string[] }[];
    expect(si.length).toBeGreaterThan(0);
    expect(si[0].tags).toEqual(['present', 'past']);
  });
});

describe('every lesson ends in a conversation', () => {
  it('the first session of every non-song unit ends with a dialogue', () => {
    for (const u of sv.units) {
      if (u.song || u.planned) continue;
      const steps = buildSession(sv, u.id, ready(sv, u.id), { rng: seeded(9) });
      expect(steps.at(-1)!.kind, u.id).toBe('dialogue');
    }
  });
});

describe('v4: more talking, less tapping', () => {
  it('every new word is spoken; at most one tile exercise', () => {
    const steps = buildSession(sv, 'djur', ready(sv, 'djur'), { rng: seeded(4) });
    const fresh = (steps[0] as { lexIds: string[] }).lexIds;
    const spoken = steps.filter((s) => s.kind === 'speak').map((s) => (s as { lexId: string }).lexId);
    expect(new Set(spoken)).toEqual(new Set(fresh));
    expect(steps.filter((s) => s.kind === 'tiles').length).toBeLessThanOrEqual(1);
  });

  it('two different conversations once all words are known', () => {
    const steps = buildSession(sv, 'sv04_fika', { ...ready(sv, 'sv04_fika'), introduced: [...ready(sv, 'sv04_fika').introduced, ...FIKA.lexicon_ids] }, { rng: seeded(4) });
    const ids = steps.filter((s) => s.kind === 'dialogue').map((s) => (s as { dialogueId?: string }).dialogueId ?? 'capstone');
    expect(ids.length).toBeGreaterThanOrEqual(2);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
