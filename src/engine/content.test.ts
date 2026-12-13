import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { canRecordAlongside } from '../audio/listen';
import { versionLabel } from '../version';
import { pathUnits } from './curriculum';

const sv = PACKS[0];

describe('content: English confirmation and picture-sentences', () => {
  it('every Swedish word form has an English meaning', () => {
    for (const l of sv.lexicon) for (const f of l.forms) expect(f.en, `${l.id}.${f.tag}`).toBeTruthy();
  });
  it('a phrase picture-sentence (word → emoji) spells the phrase exactly', () => {
    for (const l of sv.lexicon.filter((x) => x.pos === 'phrase' && x.forms[0].parts)) {
      const parts = l.forms[0].parts;
      // compound words may be split into their parts (Fart·kontroll), so compare without spaces
      expect(parts!.map(([w]) => w).join('').replace(/\s+/g, '')).toBe(l.forms[0].text.replace(/\s+/g, ''));
    }
  });
  it('every dialogue line, reply and recast has English', () => {
    for (const u of sv.units)
      for (const d of [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])])
        for (const n of d.nodes) {
          expect(n.en, n.line).toBeTruthy();
          for (const c of n.choices) {
            expect(c.en, c.text).toBeTruthy();
            if (c.recast) expect(c.recast_en, c.recast).toBeTruthy();
          }
        }
  });
});

describe('push-to-talk on Android', () => {
  it('never records in parallel on Android (it would block recognition)', () => {
    expect(canRecordAlongside('Mozilla/5.0 (Linux; Android 14; Pixel 7) Chrome/130')).toBe(false);
  });
});

describe('version label', () => {
  it('shows version and Swedish build time', () => {
    expect(versionLabel('2026-11-17T13:05:00Z', '0.4.0')).toBe('v0.4.0 · built 17 Nov 2026, 14:05');
  });
});

describe('v0.7 conversations', () => {
  const all = sv.units.flatMap((u) => [
    ...(u.dialogue ? [{ u: u.id, id: 'finale', d: u.dialogue, finale: true }] : []),
    ...(u.mini_dialogues ?? []).map((d) => ({ u: u.id, id: d.id, d, finale: false })),
  ]);
  it('three replies to choose from in every turn (no 50/50 guessing)', () => {
    for (const { u, id, d } of all) for (const n of d.nodes) expect(n.choices.length, `${u}/${id}/${n.id}`).toBeGreaterThanOrEqual(3);
  });
  // main-path units grow by the dialogue ramp instead (v14.test.ts): 3 turns at first, up to 8
  const path = new Set(pathUnits(sv).map((u) => u.id));
  it('outside the main path: short conversations have at least 4 turns, unit finales at least 6', () => {
    for (const { u, id, d, finale } of all.filter((x) => !path.has(x.u))) {
      const turns = d.nodes.filter((n) => !n.id.endsWith('b')).length; // "b" nodes are small side-branches
      expect(turns, `${u}/${id}`).toBeGreaterThanOrEqual(finale ? 6 : 4);
    }
  });
  it('no conversation ends on your question without an answer', () => {
    for (const { u, id, d } of all)
      for (const n of d.nodes) for (const c of n.choices) if (c.next === null) expect(c.text.trim().endsWith('?'), `${u}/${id}: ${c.text}`).toBe(false);
  });
});

describe('v0.8 syllabus outline', () => {
  it('every track lists built and planned units in order; planned ones have a title and an "about" line', () => {
    for (const c of sv.courses.filter((x) => x.level !== 'mini')) {
      expect(c.unit_ids.length, c.id).toBeGreaterThanOrEqual(4);
      for (const id of c.unit_ids) {
        const u = sv.units.find((x) => x.id === id)!;
        expect(u, id).toBeDefined();
        if (u.planned) {
          expect(u.about, id).toBeTruthy();
          expect(u.lexicon_ids.length, id).toBe(0);
        }
      }
    }
  });
});

describe('v0.8 grammar in every unit', () => {
  it('every built unit has a grammar contrast or an "aha" tip', () => {
    for (const p of PACKS)
      for (const u of p.units.filter((x) => !x.planned)) expect(!!u.grammar_focus || !!u.tip, `${p.pack_id}/${u.id}`).toBe(true);
  });
});

describe('v0.8 Punjabi: phonetic spelling and the script course', () => {
  const pa = PACKS.find((p) => p.target_language === 'pa')!;
  it('every Punjabi word, sound pair and conversation line has an easy phonetic spelling', () => {
    for (const l of pa.lexicon) for (const f of l.forms) expect(f.alt?.Phonetic, f.text).toBeTruthy();
    for (const u of pa.units) {
      for (const pair of u.minimal_pairs ?? []) for (const s of pair) expect(s.alt?.Phonetic, s.text).toBeTruthy();
      for (const d of [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])])
        for (const n of d.nodes) {
          expect(n.alt?.Phonetic, n.line).toBeTruthy();
          for (const c of n.choices) expect(c.alt?.Phonetic, c.text).toBeTruthy();
        }
    }
  });
  it('phonetics first: the easy spelling is shown by default, reading Gurmukhi is a bonus course after the path', () => {
    expect(pa.script_metadata.default_script).toBe('Latin');
    expect(pa.script_metadata.primary_script).toBe('Gurmukhi'); // the text itself (and the voice) stay Gurmukhi
    const bonus = pa.courses.find((c) => c.unit_ids.includes('gur1'))!;
    expect(bonus.unit_ids).toEqual(['gur1', 'gur2', 'gur3']);
    expect(bonus.level).toBe('extra');
    expect(pa.courses.indexOf(bonus)).toBeGreaterThan(pa.courses.findIndex((c) => c.level === 'B2'));
    expect(pa.lexicon.filter((l) => l.pos === 'letter').length).toBeGreaterThanOrEqual(20);
  });
});
