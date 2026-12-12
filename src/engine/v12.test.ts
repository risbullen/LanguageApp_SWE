import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { pickSpeaker } from '../audio/tts';
import { pathUnits, rampFor } from '../engine/curriculum';

const words = (t: string) => t.match(/[\p{L}\p{M}'’]+/gu)?.length ?? 0;

describe('v0.12 fuller conversation replies', () => {
  for (const pack of PACKS)
    it(`${pack.target_language}: every good reply is a full sentence (3+ words) and not a stock phrase repeated across the unit`, () => {
      const path = pathUnits(pack);
      for (const u of pack.units) {
        // the very first units (lines of ≤5 words) may answer "Hej då!" or "Tack, tack!"
        const i = path.indexOf(u);
        const firstSteps = i >= 0 && (rampFor(pack, i)?.words ?? 99) <= 5;
        if (firstSteps) continue;
        const ds = [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])];
        const count = new Map<string, number>();
        for (const d of ds)
          for (const n of d.nodes)
            for (const c of n.choices)
              if (c.fit === 'ok') {
                expect(words(c.text), `${u.id}: ${c.text}`).toBeGreaterThanOrEqual(3);
                count.set(c.text, (count.get(c.text) ?? 0) + 1);
              }
        for (const [t, k] of count) expect(k, `${u.id}: "${t}" used ${k}×`).toBeLessThanOrEqual(2);
      }
    });
});

describe('v0.12 random speakers', () => {
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  it('never the same speaker twice in a row, and only speakers that are switched on', () => {
    let last: number | undefined;
    const off = new Set(['B', 'C']);
    for (let i = 0; i < 300; i++) {
      const s = pickSpeaker(names, 8, last, off);
      expect(s).not.toBe(last);
      expect(off.has(names[s])).toBe(false);
      last = s;
    }
  });
  it('a line made with only some voices so far plays one of those', () => {
    for (let i = 0; i < 50; i++) expect(pickSpeaker(names, 4, undefined, new Set())).toBeLessThan(4);
  });
  it('all switched off: still plays something', () => {
    expect(pickSpeaker(names, 8, undefined, new Set(names))).toBeGreaterThanOrEqual(0);
  });
});
