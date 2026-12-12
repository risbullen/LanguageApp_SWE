import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { emptyProgress } from './store';
import { courseProgress } from './progress';

const sv = PACKS[0];

describe('journey progress (Beginner → Intermediate → Advanced)', () => {
  it('starts at zero', () => {
    const p = courseProgress(sv, emptyProgress(), 'p1');
    expect(p.seen).toBe(0);
    expect(p.words).toBe(39); // phase 1: 5 units, 7 + 4×8 chunks
  });
  it('fills by share of words met in that course only', () => {
    const fika = sv.units.find((u) => u.id === 'sv04_fika')!.lexicon_ids;
    const p = { ...emptyProgress(), introduced: fika };
    expect(courseProgress(sv, p, 'p1').seen).toBeCloseTo(8 / 39);
    expect(courseProgress(sv, p, 'p1').wordsSeen).toBe(8);
    expect(courseProgress(sv, p, 'p2').seen).toBe(0);
  });
  it('unknown course is empty', () => {
    expect(courseProgress(sv, emptyProgress(), 'nope').words).toBe(0);
  });
});
