import { describe, expect, it } from 'vitest';
import { PACKS, lexMap, singlePicture } from '../content/index';
import { PIC_NAMES } from '../ui/pics';
import { picName, sameUnitDuplicates } from './visuals';
import { buildSession, matchPairs, type Step } from './session';
import { emptyProgress, type Progress } from './store';
import { pathUnits } from './curriculum';
import { knownTokens, tokens, unknownWords } from './vocab';
import { dialogueTexts, unitTexts } from './curriculum';
import { stepContent, walkUnits } from './taught';
import { buildPractice, dueWords, finishedTalks, mistakeWords, PRACTICE_MAX, rushPool, rushRound, soundPairSteps, talkStep, updateLapses } from './practice';
import { createEmptyCard } from 'ts-fsrs';
import { hookFor } from '../ui/common';
import { lessonInfo } from './progress';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Play the path and collect every step the app builds (progress saved as the app does). */
function playPath(pack: (typeof PACKS)[number], seed: number, lessons = 3): Step[] {
  const rng = seeded(seed);
  let p: Progress = emptyProgress();
  const out: Step[] = [];
  for (const u of pathUnits(pack)) {
    if (u.song) continue;
    for (let l = 0; l < lessons; l++) {
      const steps = buildSession(pack, u.id, p, { rng, now: new Date('2026-12-14T12:00:00Z') });
      out.push(...steps);
      const met = new Set([...p.introduced, ...steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []))]);
      p = { ...p, introduced: [...met], rulesSeen: [...p.rulesSeen, ...steps.filter((s) => s.kind === 'rule').map((s) => s.unitId)] };
    }
  }
  return out;
}

describe('v0.17 games', () => {
  for (const pack of PACKS) {
    it(`${pack.target_language}: word-order pictures line up with their sentences`, () => {
      for (const u of pack.units)
        u.combos.forEach((c, i) => {
          if (!c.gloss) return;
          const where = `${u.id} combo ${i}`;
          expect(tokens(c.gloss.pairs.map((p) => p[0]).join(' ')), where).toEqual(tokens(c.text));
          expect([...c.gloss.en_order].sort((a, b) => a - b), where).toEqual(c.gloss.pairs.map((_, k) => k));
        });
    });

    it(`${pack.target_language}: lessons play match pairs and show word order after the tip`, () => {
      const steps = playPath(pack, 3);
      const matches = steps.filter((s) => s.kind === 'match_pairs');
      expect(matches.length).toBeGreaterThan(5);
      const orders = steps.filter((s) => s.kind === 'word_order');
      expect(orders.length).toBeGreaterThan(2);
      // every word-order step sits right after the grammar tip of its unit
      for (const o of orders) {
        const at = steps.indexOf(o);
        expect(steps[at - 1].kind).toBe('rule');
      }
    });
  }

  it('match pairs: 4–5 met words, each with its own picture and spelling', () => {
    const pa = PACKS.find((p) => p.target_language !== 'sv') ?? PACKS[1];
    const lex = lexMap(pa);
    const [u1, u2] = pathUnits(pa);
    const known = new Set([...u1.lexicon_ids, ...u2.lexicon_ids.slice(0, 2)]);
    for (let s = 1; s < 30; s++) {
      const m = matchPairs(pa, u2, known, seeded(s));
      expect(m?.kind).toBe('match_pairs');
      if (m?.kind !== 'match_pairs') continue;
      expect(m.lexIds.length).toBeGreaterThanOrEqual(4);
      expect(m.lexIds.length).toBeLessThanOrEqual(5);
      expect(m.lexIds.every((id) => known.has(id))).toBe(true);
      expect(new Set(m.lexIds.map((id) => lex.get(id)!.visual)).size).toBe(m.lexIds.length);
      expect(new Set(m.lexIds.map((id) => lex.get(id)!.forms[0].text)).size).toBe(m.lexIds.length);
    }
    // too few met words → no game
    expect(matchPairs(pa, u1, new Set(u1.lexicon_ids.slice(0, 2)), seeded(1))).toBeNull();
  });
});

describe('v0.17 family track (Ghar di gall-baat)', () => {
  const pa = PACKS.find((p) => p.courses.some((c) => c.id === 'fam'))!;
  const fam = pa.courses.find((c) => c.id === 'fam')!;
  const units = fam.unit_ids.map((id) => pa.units.find((u) => u.id === id)!);
  const phase1 = pa.courses.find((c) => c.id === 'p1')!.unit_ids.flatMap((id) => pa.units.find((u) => u.id === id)!.lexicon_ids);

  it('sits right after Phase 1 on Home, with six units', () => {
    const ids = pa.courses.map((c) => c.id);
    expect(ids.indexOf('fam')).toBe(ids.indexOf('p1') + 1);
    expect(units).toHaveLength(6);
  });

  it('a learner who has only done Phase 1 is never shown a word they have not met (20 learners)', () => {
    const breaches = [];
    for (let seed = 1; seed <= 20; seed++) breaches.push(...walkUnits(pa, units, seeded(seed), 8, phase1));
    expect(breaches.map((b) => `${b.unit} lesson ${b.lesson} ${b.step}: ${b.words.join(', ')}`)).toEqual([]);
  });

  it('every unit ends in its capstone conversation and has its short ones, after Phase 1 only', () => {
    let p: Progress = { ...emptyProgress(), introduced: [...phase1] };
    const rng = seeded(7);
    for (const u of units) {
      const talked = new Set<string>();
      for (let l = 0; l < 8 && !lessonInfo(u, p).complete; l++) {
        const steps = buildSession(pa, u.id, p, { rng });
        steps.filter((s) => s.kind === 'dialogue').forEach((s) => talked.add(s.dialogueId ?? 'capstone'));
        const met = new Set([...p.introduced, ...steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []))]);
        p = { ...p, introduced: [...met], sessions: { ...p.sessions, [u.id]: (p.sessions[u.id] ?? 0) + 1 } };
      }
      // one more lesson once every word is known: the capstone must be on offer
      const last = buildSession(pa, u.id, p, { rng });
      last.filter((s) => s.kind === 'dialogue').forEach((s) => talked.add(s.dialogueId ?? 'capstone'));
      expect(talked.has('capstone'), `${u.id} capstone`).toBe(true);
      expect([...talked].filter((d) => d !== 'capstone').length, `${u.id} short conversations`).toBeGreaterThan(0);
    }
  });

  it('every sentence (combos, tips, talk, conversations) uses only Phase 1 words and the track so far', () => {
    const bad: string[] = [];
    const before = [...phase1];
    for (const u of units) {
      const k = knownTokens(pa, [...before, ...u.lexicon_ids]);
      for (const { where, text } of unitTexts(u)) for (const w of unknownWords(text, k)) bad.push(`${u.id} ${where}: ${w} (${text})`);
      for (const m of u.mini_dialogues ?? []) {
        const km = knownTokens(pa, [...before, ...m.requires]);
        for (const t of dialogueTexts(m)) for (const w of unknownWords(t, km)) bad.push(`${m.id}: ${w} (${t})`);
      }
      before.push(...u.lexicon_ids);
    }
    expect(bad).toEqual([]);
  });
});


describe('v0.17 drawn pictures', () => {
  const drawn = new Set(PIC_NAMES);

  it('every pic: visual names a drawing that exists', () => {
    for (const p of PACKS) {
      const visuals = [...p.lexicon.map((l) => [l.id, l.visual]), ...p.units.map((u) => [u.id, u.visual])];
      for (const [id, v] of visuals) {
        const name = picName(v);
        if (name) expect(drawn.has(name), `${id}: ${v}`).toBe(true);
      }
    }
  });

  it('the weak emoji words for family talk are drawn', () => {
    const pa = PACKS.find((p) => p.target_language === 'pa')!;
    const lex = lexMap(pa);
    for (const id of ['pa30_pairi', 'pa30_jeonde', 'pa34_awaaz', 'pa35_gurdwara', 'pa20_shayad']) expect(picName(lex.get(id)!.visual)).toBeTruthy();
    expect(pa.lexicon.filter((l) => picName(l.visual)).length).toBeGreaterThan(30);
  });

  it('no two words in a unit share a picture', () => {
    for (const p of PACKS) expect(sameUnitDuplicates(p)).toEqual([]);
  });

  it('a pic: visual is one picture (not split into emoji graphemes)', () => {
    const l = lexMap(PACKS.find((p) => p.target_language === 'pa')!).get('pa30_pairi')!;
    expect(singlePicture(l)).toBe('pic:greet-elder');
  });
});

describe('v0.17 Practice hub', () => {
  const now = new Date('2026-12-14T12:00:00Z');
  /** A learner who has met every word of the first `n` path units, with cards due on some. */
  function learner(pack: (typeof PACKS)[number], n: number): Progress {
    const units = pathUnits(pack).filter((u) => !u.song).slice(0, n);
    const introduced = units.flatMap((u) => u.lexicon_ids);
    const cards = Object.fromEntries(
      introduced.map((id, i) => [id, { ...createEmptyCard(now), reps: 2, stability: i % 3 ? 10 : 1, due: new Date(now.getTime() + (i % 2 ? -864e5 : 864e5)) }]),
    );
    return { ...emptyProgress(), introduced, cards, sessions: Object.fromEntries(units.map((u) => [u.id, 3])) };
  }

  for (const pack of PACKS)
    it(`${pack.target_language}: review and mistakes only use met words, at most ${PRACTICE_MAX}`, () => {
      const p = learner(pack, 4);
      const due = dueWords(pack, p, now);
      expect(due.length).toBeGreaterThan(0);
      expect(due.every((id) => p.introduced.includes(id))).toBe(true);
      const known = knownTokens(pack, p.introduced);
      for (let seed = 1; seed <= 10; seed++) {
        const steps = buildPractice(pack, p, due, seeded(seed));
        expect(steps.filter((s) => s.kind !== 'match_pairs').length).toBeLessThanOrEqual(PRACTICE_MAX);
        for (const s of steps) {
          const c = stepContent(pack, s);
          expect(c.lexIds.filter((id) => !p.introduced.includes(id)), s.kind).toEqual([]);
          for (const t of c.texts) expect(unknownWords(t, known), `${s.kind}: ${t}`).toEqual([]);
        }
      }
    });

  it('a missed word is listed for 30 days, and leaves once answered right', () => {
    const pack = PACKS[0];
    const p = learner(pack, 2);
    const [a, b] = p.introduced;
    let lapsedAt = updateLapses(undefined, { [a]: { lapsed: true, ratings: [] }, [b]: { lapsed: true, ratings: [] } }, now);
    expect(mistakeWords(pack, { ...p, lapsedAt }, now).sort()).toEqual([a, b].sort());
    expect(mistakeWords(pack, { ...p, lapsedAt }, new Date(now.getTime() + 31 * 864e5))).toEqual([]);
    lapsedAt = updateLapses(lapsedAt, { [a]: { lapsed: false, ratings: [3] } }, now);
    expect(mistakeWords(pack, { ...p, lapsedAt }, now)).toEqual([b]);
  });

  it('sound pairs come only from units played; talks only once finished', () => {
    for (const pack of PACKS) {
      const p = learner(pack, 3);
      for (const s of soundPairSteps(pack, p)) expect(p.sessions[s.unitId]).toBeGreaterThan(0);
      expect(finishedTalks(pack, p)).toEqual([]);
      const u = pathUnits(pack).find((x) => x.dialogue)!;
      const talks = finishedTalks(pack, { ...p, dialogues: { [`${u.id}:capstone`]: 1 } });
      expect(talks).toHaveLength(1);
      expect(talkStep(talks[0])).toMatchObject({ kind: 'dialogue', unitId: u.id });
    }
  });

  it('word rush: four different pictures, the answer among them', () => {
    const pack = PACKS[1];
    const pool = rushPool(pack, learner(pack, 3));
    const lex = lexMap(pack);
    expect(pool.length).toBeGreaterThanOrEqual(4);
    const rng = seeded(3);
    for (let i = 0; i < 50; i++) {
      const r = rushRound(pool, rng)!;
      expect(r.options).toContain(r.answer);
      expect(new Set(r.options.map((id) => lex.get(id)!.visual)).size).toBe(4);
    }
    expect(rushRound(pool.slice(0, 3), rng)).toBeNull();
  });
});

describe('v0.17 memory hooks', () => {
  it('hooks are off unless chosen, and fall back to English', () => {
    const pa = PACKS.find((p) => p.target_language === 'pa')!;
    const chah = lexMap(pa).get('pa_chah')!;
    expect(hookFor(chah, undefined)).toBeNull();
    expect(hookFor(chah, 'en')).toMatch(/chai/);
    expect(hookFor(chah, 'sv')).toMatch(/svenskan/);
    const dawai = lexMap(pa).get('pa32_dawai')!;
    expect(hookFor(dawai, 'sv')).toBe(dawai.hooks!.en);
  });
  it('Punjabi has 25+ hooks, Swedish 12+, each short', () => {
    const count = (lang: string) => PACKS.find((p) => p.target_language === lang)!.lexicon.filter((l) => l.hooks).length;
    expect(count('pa')).toBeGreaterThanOrEqual(25);
    expect(count('sv')).toBeGreaterThanOrEqual(12);
    for (const p of PACKS) for (const l of p.lexicon) for (const h of Object.values(l.hooks ?? {})) expect(h!.length, l.id).toBeLessThan(110);
  });
});
