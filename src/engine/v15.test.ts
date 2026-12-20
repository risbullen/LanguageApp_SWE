import { describe, expect, it } from 'vitest';
import { PACKS, phoneticOf } from '../content/index';
import { toPhonetic } from '../content/translit';
import { buildSession, spellsInScript } from './session';
import { emptyProgress, type Progress } from './store';
import { assumedKnown, dialogueTexts, dialogueUnknown, extraUnits, miniUnits, pathUnits, untaught, untaughtOffPath } from './curriculum';
import { lessonInfo, nextUnit } from './progress';

const sv = PACKS[0];
const ready = (pack: (typeof PACKS)[number], unitId: string): Progress => ({ ...emptyProgress(), introduced: assumedKnown(pack, unitId) });
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const allText = (pack = sv) =>
  pack.units.flatMap((u) => [
    ...u.combos.map((c) => ({ u: u.id, t: c.text })),
    ...(u.tip_examples ?? []).map((e) => ({ u: u.id, t: e[0] })),
    ...[...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])].flatMap((d) => dialogueTexts(d).map((t) => ({ u: u.id, t }))),
  ]);

describe('v0.15 Swedish: everyday phrases only', () => {
  it('no "ko på isen", "fara på taket", bare "Orka!" or "Hej! Tack!"', () => {
    const lex = sv.lexicon.flatMap((l) => l.forms.map((f) => ({ u: l.id, t: f.text })));
    for (const { u, t } of [...allText(), ...lex]) {
      expect(t, u).not.toMatch(/ko på isen|fara på taket|^Orka|Hej! Tack!/i);
    }
  });
  it('"Små grodorna" only in the Midsommar special', () => {
    for (const { u, t } of allText()) if (/grodorna/i.test(t)) expect(u).toBe('midsommar');
    const owners = sv.units.filter((u) => u.lexicon_ids.includes('sv_m_grodorna')).map((u) => u.id);
    expect(owners).toEqual(['midsommar']);
    expect(sv.courses.find((c) => c.unit_ids.includes('midsommar'))!.level).toBe('mini');
  });
});

describe('v0.15 conversations never introduce vocabulary', () => {
  for (const pack of PACKS)
    it(`${pack.target_language}: 0 untaught words in Extra practice and mini-courses`, () => {
      expect(untaughtOffPath(pack).map((b) => `${b.unit} ${b.where}: ${b.words.join(',')} in “${b.text}”`)).toEqual([]);
    });
  it('runtime guard: a conversation with a word the learner has not met is held back', () => {
    const u = sv.units.find((x) => x.id === 'sv04_fika')!;
    const d = u.dialogue!;
    expect(dialogueUnknown(sv, d, [...assumedKnown(sv, u.id), ...u.lexicon_ids])).toEqual([]);
    expect(dialogueUnknown(sv, d, []).length).toBeGreaterThan(0);
    // a learner who skipped the earlier units gets no conversation that would use words they don't know
    const skipped = { ...emptyProgress(), introduced: u.lexicon_ids };
    const steps = buildSession(sv, u.id, skipped, { rng: seeded(3) });
    for (const s of steps.filter((x) => x.kind === 'dialogue')) {
      const dd = s.dialogueId ? u.mini_dialogues!.find((m) => m.id === s.dialogueId)! : d;
      expect(dialogueUnknown(sv, dd, u.lexicon_ids)).toEqual([]);
    }
  });
  it('every Extra and mini unit opens with a short conversation in its first lesson', () => {
    for (const u of [...extraUnits(sv), ...miniUnits(sv)]) {
      const steps = buildSession(sv, u.id, { ...emptyProgress(), introduced: assumedKnown(sv, u.id) }, { rng: seeded(5) });
      expect(steps.at(-1)!.kind, u.id).toBe('dialogue');
    }
  });
});

describe('v0.15 a unit is a series of lessons', () => {
  const u = sv.units.find((x) => x.id === 'sv04_fika')!;
  const base = { ...emptyProgress(), introduced: assumedKnown(sv, u.id) };
  it('Lesson x of y, counted in 3 new words a lesson; complete after the conversation', () => {
    const total = Math.ceil(u.lexicon_ids.length / 3);
    expect(lessonInfo(u, base)).toEqual({ current: 1, total, complete: false });
    // simulate lessons: each introduces the next 3 words
    let p: Progress = base;
    for (let k = 1; k <= total; k++) {
      const steps = buildSession(sv, u.id, p, { rng: seeded(k) });
      const fresh = steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []));
      const talked = steps.some((s) => s.kind === 'dialogue' && !s.dialogueId);
      p = {
        ...p,
        introduced: [...new Set([...p.introduced, ...fresh])],
        sessions: { ...p.sessions, [u.id]: k },
        dialogues: talked ? { ...p.dialogues, [`${u.id}:capstone`]: 1 } : p.dialogues,
      };
      const info = lessonInfo(u, p);
      expect(info.total).toBe(total);
      if (k < total) expect(info).toMatchObject({ current: k + 1, complete: false });
    }
    expect(lessonInfo(u, p).complete).toBe(true);
  });
  it('a lesson left half-way still counts the words met (resume where you left off)', () => {
    const half = { ...base, introduced: [...base.introduced, ...u.lexicon_ids.slice(0, 2)] };
    expect(lessonInfo(u, half).current).toBe(1);
    const steps = buildSession(sv, u.id, half, { rng: seeded(2) });
    const fresh = steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []));
    expect(fresh).not.toContain(u.lexicon_ids[0]);
    expect(fresh).toContain(u.lexicon_ids[2]);
  });
  it('Next unit follows the path, across phases', () => {
    const path = sv.courses.filter((c) => c.level !== 'extra' && c.level !== 'mini').flatMap((c) => c.unit_ids);
    expect(nextUnit(sv, path[0])).toBe(path[1]);
    const p1 = sv.courses[0];
    const last = p1.unit_ids.at(-1)!;
    expect(nextUnit(sv, last)).toBe(sv.courses[1].unit_ids[0]);
    expect(nextUnit(sv, 'midsommar')).toBeNull();
  });
});

describe('v0.15 Punjabi: phonetics first, on the same path as Swedish', () => {
  const pa = PACKS.find((p) => p.target_language === 'pa')!;
  it('the path is closed-loop: 0 untaught words, on the path and off it', () => {
    expect(untaught(pa)).toEqual([]);
    expect(untaughtOffPath(pa)).toEqual([]);
  });
  it('no letter-by-letter spelling or script reading on the path; the bonus script course keeps them', () => {
    const lessonKinds = (id: string) => {
      let p = ready(pa, id);
      const kinds: string[] = [];
      for (let k = 0; k < 4; k++) {
        const steps = buildSession(pa, id, p, { rng: () => 0.3 });
        kinds.push(...steps.map((s) => s.kind));
        p = { ...p, introduced: [...new Set([...p.introduced, ...steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []))])] };
      }
      return kinds;
    };
    for (const u of pathUnits(pa)) for (const k of ['tiles', 'cloze', 'read']) expect(lessonKinds(u.id), u.id).not.toContain(k);
    expect(spellsInScript(pa, 'gur1')).toBe(true);
    expect(spellsInScript(pa, 'pa01_salaam')).toBe(false);
  });
  it('every Punjabi text on the path has an easy spelling, and the rules spell names with a capital', () => {
    for (const u of pathUnits(pa)) for (const c of u.combos) expect(c.alt?.Phonetic, c.text).toBeTruthy();
    expect(toPhonetic('ਸਿਮਰਨ ਅੰਮ੍ਰਿਤਸਰ ਵਿੱਚ ਰਹਿੰਦੀ ਹੈ।')).toBe('Simran Amritsar vich rehndi hai.');
    // v0.18: one spelling per word (tusi, not tusin), and the textbook greeting still spells by rule
    expect(phoneticOf(pa, 'ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?')).toBe('tusi kiven ho?');
    expect(toPhonetic('ਤੁਸੀਂ ਕਿੱਦਾਂ?')).toBe('tusi kiddaan?');
  });
});
