import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { buildSession, type Step } from './session';
import { emptyProgress } from './store';
import { sprintSentences } from './sprint';
import { pathUnits } from './curriculum';
import { assumedKnown } from './curriculum';
import type { Pack } from '../content/schema';
/** A learner who has done everything taught before this unit. */
const ready = (pack: Pack, unitId: string) => ({ ...emptyProgress(), introduced: assumedKnown(pack, unitId) });

const sv = PACKS.find((p) => p.target_language === 'sv')!;
const pa = PACKS.find((p) => p.target_language === 'pa')!;
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const dialoguesOf = (u: (typeof pa.units)[number]) => [
  ...(u.dialogue ? [{ id: 'final', d: u.dialogue, finale: true }] : []),
  ...(u.mini_dialogues ?? []).map((d) => ({ id: d.id, d, finale: false })),
];

describe('v0.11 Punjabi prototype mirrors the Swedish one', () => {
  // v0.15: Punjabi is rebuilt on the same 20-unit skeleton as Swedish (docs/curriculum-skeleton.md),
  // phonetics first; reading Gurmukhi is a bonus course.
  it('Punjabi has the same 20-unit path as Swedish, plus the bonus script course and the songs', () => {
    expect(pathUnits(pa).length).toBe(20);
    for (const level of ['A1', 'A2', 'B1', 'B2'] as const)
      expect(pa.courses.find((c) => c.level === level)!.unit_ids.length, level).toBe(sv.courses.find((c) => c.level === level)!.unit_ids.length);
    expect(pa.courses.find((c) => c.unit_ids.includes('gur1'))!.level).toBe('extra');
    expect(pa.courses.find((c) => c.level === 'mini')!.unit_ids).toEqual(['pa_makkri', 'pa_bhed']);
  });

  for (const pack of [sv, pa])
    it(`${pack.target_language}: every built unit with words has a final and two short conversations, three replies a turn`, () => {
      for (const u of pack.units.filter((x) => !x.planned && !x.song && x.lexicon_ids.length && !x.id.startsWith('gur'))) {
        const ds = dialoguesOf(u);
        expect(ds.filter((d) => d.finale).length, u.id).toBe(1);
        expect(ds.filter((d) => !d.finale).length, u.id).toBeGreaterThanOrEqual(2);
        const onPath = pathUnits(pack).includes(u); // main path: lengths follow the dialogue ramp instead
        for (const { id, d, finale } of ds) {
          const turns = d.nodes.filter((n) => !n.id.endsWith('b')).length;
          expect(turns, `${u.id}/${id}`).toBeGreaterThanOrEqual(onPath ? (finale ? 3 : 2) : finale ? 6 : 4);
          for (const n of d.nodes) {
            expect(n.choices.length, `${u.id}/${id}/${n.id}`).toBeGreaterThanOrEqual(3);
            expect(n.en, n.line).toBeTruthy();
            for (const c of n.choices) {
              expect(c.en, c.text).toBeTruthy();
              if (c.next === null) expect(c.text.trim().endsWith('?'), `${u.id}/${id}: ${c.text}`).toBe(false);
              if (c.fit === 'meh') expect(c.feedback && c.recast && c.recast_en, `${u.id}/${id}: ${c.text}`).toBeTruthy();
              if (c.fit === 'no') expect(c.feedback, c.text).toBeTruthy();
            }
            // at least one good answer per turn
            expect(n.choices.some((c) => c.fit === 'ok'), `${u.id}/${id}/${n.id}`).toBe(true);
          }
        }
      }
    });

  it('every Punjabi text has a phonetic spelling: words, lines, replies, song lines and tip examples', () => {
    for (const l of pa.lexicon) for (const f of l.forms) expect(f.alt?.Phonetic, f.text).toBeTruthy();
    for (const u of pa.units) {
      for (const line of u.song?.lines ?? []) expect(line.alt?.Phonetic, line.text).toBeTruthy();
      for (const ex of u.tip_examples ?? []) expect(ex[2], ex[0]).toBeTruthy();
      for (const { d } of dialoguesOf(u))
        for (const n of d.nodes) {
          expect(n.alt?.Phonetic, n.line).toBeTruthy();
          for (const c of n.choices) expect(c.alt?.Phonetic, c.text).toBeTruthy();
        }
    }
  });

  it('every Punjabi unit has its grammar "aha", and the whole course is in Gurmukhi (no stray Latin)', () => {
    for (const u of pa.units.filter((x) => !x.planned)) expect(!!u.grammar_focus || !!u.tip, u.id).toBe(true);
    const names = /Simran|Alex|Sweden|England|Reena|Pinki|Jasleen|Arjun/;
    for (const u of pa.units)
      for (const { d } of dialoguesOf(u))
        for (const n of d.nodes) for (const t of [n.line, ...n.choices.map((c) => c.text)]) expect(t.replace(names, ''), t).not.toMatch(/[A-Za-z]/);
  });

  it('every Punjabi unit builds a session that ends in a conversation (or the song), within 15 steps', () => {
    for (const u of pa.units.filter((x) => !x.planned)) {
      const steps = buildSession(pa, u.id, ready(pa, u.id), { rng: seeded(9) });
      expect(steps.length, u.id).toBeLessThanOrEqual(15);
      const last = steps.at(-1)!.kind;
      expect(last, u.id).toBe(u.song ? 'song_full' : u.id.startsWith('gur') ? last : 'dialogue');
    }
  });

  it('speaking sprint: at least 5 short Punjabi sentences per unit, each with a phonetic spelling', () => {
    for (const u of pa.units.filter((x) => !x.planned && x.lexicon_ids.length && !x.id.startsWith('gur'))) {
      const s = sprintSentences(pa, u.id);
      expect(s.length, u.id).toBeGreaterThanOrEqual(5);
      for (const x of s) {
        expect(x.text.split(/\s+/).length, x.text).toBeLessThanOrEqual(8);
        expect(x.text).not.toMatch(/[{}]/);
        expect(x.phonetic, x.text).toBeTruthy();
        expect(x.phonetic).not.toMatch(/[{}·]/);
      }
    }
    expect(sprintSentences(pa, 'pa12_kall').map((x) => x.text)).toContain('ਕੱਲ੍ਹ ਮੈਂ ਦੋ ਸਮੋਸੇ ਖਾਧੇ।');
  });

  it('Four Strands budget holds for Punjabi too (≥70% listening/speaking)', () => {
    const NOT_AUDIO = new Set(['tiles', 'cloze', 'article', 'read']);
    const sec = (s: Step) => (s.kind === 'dialogue' ? 100 : s.kind === 'prime' ? 15 * s.lexIds.length : s.kind === 'fluency' ? 180 : 15);
    for (const u of pa.units.filter((x) => !x.planned && !x.song && !x.id.startsWith('gur'))) {
      const steps = buildSession(pa, u.id, ready(pa, u.id), { rng: seeded(11) });
      const total = steps.reduce((a, s) => a + sec(s), 0);
      const audio = steps.filter((s) => !NOT_AUDIO.has(s.kind)).reduce((a, s) => a + sec(s), 0);
      expect(audio / total, u.id).toBeGreaterThanOrEqual(0.7);
    }
  });
});
