import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { reviewRows } from './export';
import { matchSpeech, passes, textbookPunjabi } from './match';

const pa = PACKS.find((p) => p.target_language === 'pa')!;
const rows = reviewRows(pa);
const GURMUKHI = /[\u0A00-\u0A7F]/;
/** every Punjabi string in the pack (targets, notes, tips), without the script course and the songs */
const strings = (x: unknown): string[] =>
  typeof x === 'string' ? [x] : Array.isArray(x) ? x.flatMap(strings) : x && typeof x === 'object' ? Object.values(x).flatMap(strings) : [];
const spoken = pa.units.filter((u) => !u.song && !u.id.startsWith('pa_gur'));
const spokenText = strings(spoken);
const spokenLex = strings(pa.lexicon.filter((l) => spoken.some((u) => u.lexicon_ids.includes(l.id))));

describe('v0.18 spoken Doabi', () => {
  it('every Punjabi row with a target has a phonetic spelling (recasts and story titles too)', () => {
    const missing = rows.filter((r) => r.item_type !== 'unit' && GURMUKHI.test(r.target) && !r.phonetic).map((r) => r.id);
    expect(missing).toEqual([]);
  });

  it('no Malwai markers anywhere', () => {
    const malwai = /(^|[\s,.!?])(ਥੋਡਾ|ਥੋਡੀ|ਥੋਡੇ|ਥੋਨੂੰ|ਬਾਲਾ|ਬਾਲੀ|ਬਾਈ|ਤੀ)(?=$|[\s,.!?।])/;
    expect([...spokenText, ...spokenLex].filter((s) => malwai.test(s))).toEqual([]);
  });

  it('one spelling for each word the review flagged', () => {
    const bad = /ਪੈਨਾ|\bthandh|\bdhupp|\brahindaa|\btusin\b|\bped\b|ਮੋਤੀ|\bMoti\b/;
    expect([...strings(pa.units), ...strings(pa.lexicon)].filter((s) => bad.test(s))).toEqual([]);
  });

  it('the Hindi ਕਮ is gone from the script course', () => {
    expect(strings(pa.units).filter((s) => s === 'ਕਮ')).toEqual([]);
  });

  it('textbook copulas stay only in the unit 16 news', () => {
    const textbook = /(^|\s)(ਹੈ|ਹਨ|ਕਿਵੇਂ|ਹੋਵੇਗਾ|ਹੋਵੇਗੀ)(?=$|[\s,.!?।])/;
    const offenders = rows
      .filter((r) => GURMUKHI.test(r.target) && textbook.test(r.target))
      .filter((r) => !r.id.includes('pa16') && !r.id.includes('pa_gur') && r.item_type !== 'song line' && r.item_type !== 'sound pair');
    expect(offenders.map((r) => `${r.id} ${r.target}`)).toEqual([]);
  });

  it('unit 6 talks to the partner with ਤੂੰ / ਤੈਨੂੰ, never ਤੁਸੀਂ', () => {
    const u6 = pa.units.find((u) => u.id.startsWith('pa06'))!;
    const lines = [u6.dialogue, ...(u6.mini_dialogues ?? [])].flatMap((d) =>
      (d?.nodes ?? []).flatMap((n) => [n.line, ...n.choices.filter((c) => c.fit !== 'no').flatMap((c) => [c.text, c.recast ?? ''])]),
    );
    expect(lines.filter((l) => /ਤੁਸੀਂ|ਤੁਹਾ/.test(l))).toEqual([]);
  });

  it('the stories happen in Doaba, not Amritsar (the news may mention it)', () => {
    const off = rows.filter((r) => r.target.includes('ਅੰਮ੍ਰਿਤਸਰ') && !r.id.includes('pa16'));
    expect(off.map((r) => r.id)).toEqual([]);
  });
});

describe('v0.18 speech: Doabi and textbook both pass', () => {
  it('maps the spoken forms back to the textbook ones', () => {
    expect(textbookPunjabi('ਤੁਸੀਂ ਕਿੱਦਾਂ?')).toBe('ਤੁਸੀਂ ਕਿਵੇਂ ਹੋ?');
    expect(textbookPunjabi('ਕੀ ਹਾਲ ਆ?')).toBe('ਕੀ ਹਾਲ ਹੈ?');
    expect(textbookPunjabi('ਇਹਦਾ ਕੀ ਮਤਲਬ ਆ?')).toBe('ਇਸ ਦਾ ਕੀ ਮਤਲਬ ਹੈ?');
  });
  it('accepts ਆ and ਹੈ for the same line', () => {
    expect(passes(matchSpeech('ਕੀ ਹਾਲ ਆ?', ['ਕੀ ਹਾਲ ਆ']))).toBe(true);
    expect(passes(matchSpeech('ਕੀ ਹਾਲ ਆ?', ['ਕੀ ਹਾਲ ਹੈ']))).toBe(true);
    expect(passes(matchSpeech('ਮੈਂ ਠੀਕ ਆਂ।', ['ਮੈਂ ਠੀਕ ਹਾਂ']))).toBe(true);
    expect(passes(matchSpeech('ਕੀ ਹਾਲ ਆ?', ['ਮੈਂ ਠੀਕ ਹਾਂ']))).toBe(false);
  });
});
