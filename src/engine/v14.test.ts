import { describe, expect, it } from 'vitest';
import { PACKS, lexMap } from '../content/index';
import { pathUnits, rampBreaches, storyWords, untaught } from './curriculum';
import { buildSession, familyOf, type Family, type Step } from './session';
import { emptyProgress, type Progress } from './store';

const sv = PACKS.find((p) => p.target_language === 'sv')!;
const path = pathUnits(sv);
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Every lesson of a unit for a learner who already finished the units before it. */
function unitLessons(index: number, seed: number): Step[][] {
  const before = path.slice(0, index).flatMap((u) => u.lexicon_ids);
  const u = path[index];
  let p: Progress = { ...emptyProgress(), introduced: [...before] };
  const out: Step[][] = [];
  for (let k = 0; k < 6; k++) {
    const steps = buildSession(sv, u.id, p, { rng: seeded(seed + k) });
    out.push(steps);
    const fresh = steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []));
    const done = u.lexicon_ids.every((id) => p.introduced.includes(id));
    p = { ...p, introduced: [...new Set([...p.introduced, ...fresh])], rulesSeen: [...p.rulesSeen, u.id] };
    if (done) break; // one lesson with everything known (the capstone) is enough
  }
  return out;
}

describe('v0.14 Swedish path: closed loop', () => {
  it('20 units in 4 phases, 5–8 new chunks each', () => {
    expect(path.length).toBe(20);
    expect(new Set(path.map((u) => u.phase))).toEqual(new Set([1, 2, 3, 4]));
    for (const u of path) {
      expect(u.lexicon_ids.length, u.id).toBeGreaterThanOrEqual(5);
      expect(u.lexicon_ids.length, u.id).toBeLessThanOrEqual(8);
      expect(u.can_do, u.id).toBeTruthy();
    }
  });
  it('starts at zero: Hej, Hej då, God morgon, Tack, Varsågod, Ja, Nej', () => {
    const lex = lexMap(sv);
    const first = path[0].lexicon_ids.map((id) => lex.get(id)!.forms[0].text.replace(/[!.]/g, ''));
    expect(first).toEqual(expect.arrayContaining(['Hej', 'Hej då', 'God morgon', 'Tack', 'Varsågod', 'Ja', 'Nej']));
  });
  it('0 untaught words in any conversation, reply, recast, combination, story, question or prompt', () => {
    const bad = untaught(sv);
    expect(bad.map((b) => `${b.unit} ${b.where}: ${b.words.join(',')} in “${b.text}”`)).toEqual([]);
  });
  it('conversations grow by the dialogue ramp (3 turns of ≤5 words → 8 turns of ≤12)', () => {
    expect(rampBreaches(sv)).toEqual([]);
    expect(path[0].dialogue!.nodes.length).toBeLessThanOrEqual(3);
    expect(Math.max(...path.slice(16).map((u) => u.dialogue!.nodes.length))).toBeGreaterThanOrEqual(6);
  });
  it('stories have 100–150 words, news 60–100, each with 4+ spoken questions', () => {
    const stories = path.filter((u) => u.story);
    expect(stories.length).toBeGreaterThanOrEqual(4);
    for (const u of stories) {
      const [lo, hi] = u.story!.kind === 'story' ? [100, 150] : [60, 100];
      expect(storyWords(u), u.id).toBeGreaterThanOrEqual(lo);
      expect(storyWords(u), u.id).toBeLessThanOrEqual(hi);
      expect(u.story!.questions.length, u.id).toBeGreaterThanOrEqual(4);
    }
  });
  it('the last unit ends in open talk (prompts with model answers)', () => {
    expect(path.at(-1)!.prompts!.length).toBeGreaterThanOrEqual(3);
  });
  it('words kept from the old course keep their ids (so progress carries over)', () => {
    const ids = new Set(path.flatMap((u) => u.lexicon_ids));
    for (const id of ['sv_kaffe', 'sv_bulle', 'sv_hund', 'sv_katt', 'sv_hus', 'sv_barn', 'sv_r_gift', 'sv_r_fart', 'sv_c_lagom'])
      expect(ids.has(id), id).toBe(true);
    expect(sv.pack_id).toBe('en-sv-0.1.0');
  });
  it('old units live on as "Extra practice", and nothing is orphaned', () => {
    const extra = sv.courses.find((c) => c.level === 'extra')!;
    expect(extra.unit_ids).toEqual(expect.arrayContaining(['djur', 'hemma', 'familj', 'idiom']));
    const listed = new Set(sv.courses.flatMap((c) => c.unit_ids));
    for (const u of sv.units) expect(listed.has(u.id), u.id).toBe(true);
  });
});

describe('v0.14 lessons', () => {
  it('the listening grid never shows the same picture twice (cards are pictures only)', () => {
    const lex = lexMap(sv);
    path.forEach((_, i) => {
      for (const lesson of unitLessons(i, 7))
        for (const s of lesson)
          if (s.kind === 'listen_pick') {
            const pics = s.options.map((id) => lex.get(id)!.visual);
            // 3–4 cards: other pictures are words already met (v0.16), all different
            expect(new Set(pics).size, `${s.unitId}: ${pics.join(' ')}`).toBe(pics.length);
            expect(pics.length).toBeGreaterThanOrEqual(3);
          }
    });
  });
  it('each unit’s lessons follow the mix: ~40% listen, 30% speak, 20% build, 10% talk (±8 points)', () => {
    const mix = sv.exercise_mix;
    path.forEach((u, i) => {
      const count: Record<Family, number> = { listen: 0, speak: 0, build: 0, talk: 0 };
      for (const lesson of unitLessons(i, 11)) for (const s of lesson) {
        const f = familyOf(s);
        if (f) count[f]++;
      }
      const n = Object.values(count).reduce((a, b) => a + b, 0);
      for (const f of Object.keys(count) as Family[])
        expect(Math.abs(count[f] / n - mix[f]), `${u.id} ${f}: ${count[f]}/${n}`).toBeLessThanOrEqual(0.08);
    });
  });
  it('lessons stay short (≤ 15 steps)', () => {
    path.forEach((_, i) => {
      for (const lesson of unitLessons(i, 3)) expect(lesson.length, lesson[0].unitId).toBeLessThanOrEqual(15);
    });
  });
  it('the grammar workshop has you SAY bent forms (transform), and story units open with the story', () => {
    const forms = path.findIndex((u) => u.id === 'sv11_former');
    expect(unitLessons(forms, 5).flat().some((s) => s.kind === 'transform')).toBe(true);
    const anna = path.findIndex((u) => u.id === 'sv13_anna');
    const last = unitLessons(anna, 5).at(-1)!;
    expect(last.some((s) => s.kind === 'story')).toBe(true);
    expect(last.filter((s) => s.kind === 'story_q').length).toBeGreaterThanOrEqual(2);
    const talk = unitLessons(path.length - 1, 5).at(-1)!;
    expect(talk.some((s) => s.kind === 'free_talk')).toBe(true);
  });
});
