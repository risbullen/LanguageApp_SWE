export interface Tile {
  g: string; // the letter or word on the tile
  i: number; // tile id
}

/**
 * Tiles for the "build it" exercise.
 * - Letters: each distinct letter appears once (tap it twice for a double letter), and tiles
 *   never run out, so the board doesn't give away how often a letter is used.
 * - Words (sentence builder): one tile per word, used once.
 */
export function buildTiles(target: string[], extras: string[], wordMode: boolean, rng: () => number = Math.random): Tile[] {
  const pieces = wordMode ? [...target, ...extras] : [...new Set([...target, ...extras])];
  return pieces
    .map((g, i) => ({ g, i }))
    .map((t) => ({ t, r: rng() }))
    .sort((a, b) => a.r - b.r)
    .map(({ t }) => t);
}

/** Does the sequence of tapped tile ids spell the target? */
export function spells(tiles: Tile[], tapped: number[], target: string[], wordMode: boolean): boolean {
  const sep = wordMode ? ' ' : '';
  return tapped.map((k) => tiles.find((x) => x.i === k)!.g).join(sep) === target.join(sep);
}

/** The tile ids that spell the target in order (used when the learner says the answer instead of tapping). */
export function tilesInOrder(tiles: Tile[], target: string[], wordMode: boolean): number[] {
  const used = new Set<number>();
  return target.map((g) => {
    const t = tiles.find((x) => x.g === g && (!wordMode || !used.has(x.i)))!;
    used.add(t.i);
    return t.i;
  });
}
