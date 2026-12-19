import { describe, expect, it } from 'vitest';
import { PACKS, graphemes, singlePicture, sayOf } from '../content/index';
import { reviewRows, toCsv } from './export';
import { buildSession, mutateForRetry } from './session';
import { emptyProgress } from './store';

const sv = PACKS.find((p) => p.target_language === 'sv')!;
const pa = PACKS.find((p) => p.target_language === 'pa')!;

describe('English-first cues', () => {
  it('a word gets at most one picture, never an emoji combination or its own script', () => {
    for (const pack of PACKS)
      for (const l of pack.lexicon) {
        const pic = singlePicture(l);
        if (pic && !pic.startsWith('pic:')) expect(graphemes(pic).length, l.id).toBe(1);
        if (l.pos === 'letter') expect(pic).toBeNull();
      }
    const kopp = sv.lexicon.find((l) => l.id === 'sv_kopp')!;
    expect(singlePicture(kopp)).toBe('pic:cup'); // a drawing counts as one picture
    const combo = sv.lexicon.find((l) => l.id === 'sv_p_gillarinte')!;
    expect(singlePicture(combo)).toBeNull();
  });
  it('every word form has English to show as the prompt', () => {
    for (const pack of PACKS) for (const l of pack.lexicon) for (const f of l.forms) expect(f.en, `${l.id} ${f.tag}`).toBeTruthy();
  });
});

describe('Punjabi letters', () => {
  const letters = pa.lexicon.filter((l) => l.pos === 'letter' && Array.from(l.forms[0].text).length === 1); // lone letters (ਕਾ etc. are syllables)
  it('a lone letter is read out by its name, so the voice has something to say', () => {
    for (const l of letters) expect(sayOf(l.forms[0]), l.id).not.toBe(l.forms[0].text);
  });
  it('letters are never built from tiles or said alone, even in reviews and retries', () => {
    const p = emptyProgress();
    const due = new Date(Date.now() - 86400000);
    for (const l of letters) p.cards[l.id] = { due, stability: 30, difficulty: 5, elapsed_days: 0, scheduled_days: 0, reps: 5, lapses: 0, state: 2, learning_steps: 0 } as never;
    p.introduced = letters.map((l) => l.id);
    p.recent = Array(20).fill(true);
    for (let i = 0; i < 20; i++) {
      const steps = buildSession(pa, 'gur1', p, { rng: Math.random });
      for (const s of steps) {
        const isLetter = 'lexId' in s && letters.some((l) => l.id === s.lexId);
        if (isLetter) expect(['listen_pick', 'read'], s.kind).toContain(s.kind);
        if (isLetter) expect(['listen_pick', 'read']).toContain(mutateForRetry(pa, s).kind);
      }
    }
  });
});

describe('review export', () => {
  for (const pack of PACKS)
    it(`${pack.target_language}: covers every word form and conversation reply, with stable unique ids`, () => {
      const rows = reviewRows(pack);
      const ids = rows.map((r) => r.id);
      expect(new Set(ids).size).toBe(ids.length);
      const inUnits = new Set(pack.units.flatMap((u) => u.lexicon_ids));
      for (const l of pack.lexicon.filter((x) => inUnits.has(x.id))) for (const f of l.forms) expect(ids).toContain(`lex:${l.id}:${f.tag}`);
      let replies = 0;
      for (const u of pack.units) for (const d of [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])]) for (const n of d.nodes) replies += n.choices.length;
      expect(rows.filter((r) => r.item_type === 'reply').length).toBe(replies);
      // deliberate mistakes are marked so reviewers don't "fix" them
      expect(rows.filter((r) => r.item_type === 'reply' && r.intended_error === 'yes').length).toBeGreaterThan(replies > 0 ? 0 : -1);
    });
  it('CSV quotes commas and quotes, and starts with a BOM for Excel', () => {
    const csv = toCsv(reviewRows(sv));
    expect(csv.startsWith('﻿id,language')).toBe(true);
    expect(csv).toContain('"');
  });
  it('flags from lessons land on their row', () => {
    const rows = reviewRows(sv, [{ id: 'lex:sv_kopp:indef_sg', text: 'kopp', note: 'ok?', by: 'Justine', at: '' }]);
    const r = rows.find((x) => x.id === 'lex:sv_kopp:indef_sg')!;
    expect(r.flagged_by).toBe('Justine');
    expect(r.flag_note).toBe('ok?');
  });
});
