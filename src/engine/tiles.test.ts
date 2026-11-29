import { describe, expect, it } from 'vitest';
import { buildTiles, spells } from './tiles';

describe('letter tiles', () => {
  it('each distinct letter appears once, extras included', () => {
    const tiles = buildTiles([...'glass'], ['k', 'a'], false);
    expect(tiles.map((t) => t.g).sort()).toEqual(['a', 'g', 'k', 'l', 's']);
  });
  it('tapping the same tile twice spells a double letter', () => {
    const tiles = buildTiles([...'glass'], [], false);
    const id = (g: string) => tiles.find((t) => t.g === g)!.i;
    expect(spells(tiles, ['g', 'l', 'a', 's', 's'].map(id), [...'glass'], false)).toBe(true);
    expect(spells(tiles, ['g', 'l', 'a', 's', 'a'].map(id), [...'glass'], false)).toBe(false);
  });
  it('sentence builder keeps one tile per word', () => {
    const tiles = buildTiles(['Jag', 'ser', 'en', 'hund', 'och', 'en', 'katt.'], ['bil'], true);
    expect(tiles.filter((t) => t.g === 'en').length).toBe(2);
  });
});
