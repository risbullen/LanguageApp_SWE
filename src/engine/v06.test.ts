import { describe, expect, it } from 'vitest';
import { PACKS } from '../content/index';
import { buildSession, type Step } from './session';
import { emptyProgress } from './store';
import { matchSpeech, passes } from './match';
import { assumedKnown } from './curriculum';
import type { Pack } from '../content/schema';
/** A learner who has done everything taught before this unit. */
const ready = (pack: Pack, unitId: string) => ({ ...emptyProgress(), introduced: assumedKnown(pack, unitId) });

const sv = PACKS[0];
const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/** Rough seconds per exercise, to check the Four Strands balance from the research. */
const SECONDS: Record<string, number> = {
  prime: 15, listen_pick: 10, structured: 10, rule: 20, minimal_pair: 12, tiles: 25, cloze: 15, article: 10,
  speak: 20, dialogue: 60, fluency: 180, song_line: 20, song_full: 40, read: 10, combo_listen: 12, combo_build: 25,
  transform: 20, story_q: 20, free_talk: 60, match_pairs: 30, word_order: 20,
};
const NOT_AUDIO = new Set(['tiles', 'cloze', 'article', 'combo_build']); // reading/spelling tasks
const LANGUAGE_FOCUS = new Set(['rule', 'word_order', 'structured', 'minimal_pair', 'tiles', 'cloze', 'article', 'transform']);
/** ~20 s per conversation turn (listen, think, answer, hear the reply) */
function dialogueSeconds(s: Extract<Step, { kind: 'dialogue' }>) {
  const u = sv.units.find((x) => x.id === s.unitId)!;
  const d = s.dialogueId ? u.mini_dialogues!.find((m) => m.id === s.dialogueId)! : u.dialogue!;
  return d.nodes.filter((n) => !n.id.endsWith('b')).length * 20;
}
/** ~8 s per story sentence (heard, picture, maybe replayed) */
const storySeconds = (unitId: string) => sv.units.find((x) => x.id === unitId)!.story!.sentences.length * 8;
const seconds = (s: Step) =>
  s.kind === 'prime' ? SECONDS.prime * s.lexIds.length : s.kind === 'dialogue' ? dialogueSeconds(s) : s.kind === 'story' ? storySeconds(s.unitId) : SECONDS[s.kind];
function budget(steps: Step[]) {
  const total = steps.reduce((a, s) => a + seconds(s), 0);
  const audio = steps.filter((s) => !NOT_AUDIO.has(s.kind)).reduce((a, s) => a + seconds(s), 0);
  const lfl = steps.filter((s) => LANGUAGE_FOCUS.has(s.kind)).reduce((a, s) => a + seconds(s), 0);
  return { audio: audio / total, lfl: lfl / total };
}

describe('Four Strands budget (research: ≥70% listening/speaking, ≤25% explicit language focus)', () => {
  for (const u of sv.units.filter((x) => !x.song && !x.planned)) {
    it(`${u.id}: first session and a later session`, () => {
      for (const p of [ready(sv, u.id), { ...ready(sv, u.id), introduced: [...ready(sv, u.id).introduced, ...u.lexicon_ids], rulesSeen: [u.id] }]) {
        const b = budget(buildSession(sv, u.id, p, { rng: seeded(11) }));
        expect(b.audio, 'audio-oral share').toBeGreaterThanOrEqual(0.7);
        expect(b.lfl, 'language-focus share').toBeLessThanOrEqual(0.25);
      }
    });
  }
});

describe('speaking sprint (4-3-2)', () => {
  it('only once all words of the unit are known, right before the final conversation', () => {
    expect(buildSession(sv, 'fika', ready(sv, 'fika'), { rng: seeded(2) }).some((s) => s.kind === 'fluency')).toBe(false);
    const known = { ...ready(sv, 'fika'), introduced: [...ready(sv, 'fika').introduced, ...sv.units.find((u) => u.id === 'fika')!.lexicon_ids] };
    const steps = buildSession(sv, 'fika', known, { rng: seeded(2) });
    const at = steps.findIndex((s) => s.kind === 'fluency');
    expect(at).toBeGreaterThan(0);
    expect(steps[at + 1].kind).toBe('dialogue');
  });
});

describe('sound pairs', () => {
  it('pairs spelled differently (väg/vägg) run with text-to-speech; identical ones (anden) do not', () => {
    const hemma = buildSession(sv, 'hemma', { ...ready(sv, 'hemma'), rulesSeen: ['hemma'] }, { rng: seeded(3) });
    expect(hemma.some((s) => s.kind === 'minimal_pair')).toBe(true);
    const djur = buildSession(sv, 'djur', ready(sv, 'djur'), { rng: seeded(3) });
    expect(djur.some((s) => s.kind === 'minimal_pair')).toBe(false);
  });
});

describe('spoken Swedish', () => {
  it('casual speech matches the line it belongs to', () => {
    expect(passes(matchSpeech(['Jag är trött.', 'Ja e trött.'], ['ja e trött']))).toBe(true);
    expect(passes(matchSpeech(['Hur mår du?', 'Humårru?'], ['humårru']))).toBe(true);
  });
  it('the content has casual forms for common lines', () => {
    const n = sv.lexicon.flatMap((l) => l.forms).filter((f) => f.spoken).length;
    expect(n).toBeGreaterThanOrEqual(10);
  });
});

describe('v0.7 lesson order', () => {
  it('every word is said on its own before a conversation uses it', () => {
    for (const u of sv.units.filter((x) => !x.song && x.lexicon_ids.length)) {
      for (const p of [ready(sv, u.id), { ...ready(sv, u.id), introduced: [...ready(sv, u.id).introduced, ...u.lexicon_ids] }]) {
        const steps = buildSession(sv, u.id, p, { rng: seeded(5) });
        const lastSpeak = steps.map((s) => s.kind).lastIndexOf('speak');
        const firstDialogue = steps.findIndex((s) => s.kind === 'dialogue');
        if (lastSpeak >= 0 && firstDialogue >= 0) expect(lastSpeak, u.id).toBeLessThan(firstDialogue);
      }
    }
  });
});

describe('v0.7 sentence sprint', () => {
  it('every unit with words yields at least 5 short sentences', async () => {
    const { sprintSentences } = await import('./sprint');
    for (const u of sv.units.filter((x) => x.lexicon_ids.length)) {
      const s = sprintSentences(sv, u.id);
      expect(s.length, u.id).toBeGreaterThanOrEqual(5);
      for (const x of s) {
        expect(x.text.split(/\s+/).length, x.text).toBeLessThanOrEqual(8);
        expect(x.text).not.toMatch(/[{}]/);
      }
    }
  });
  it('uses the hand-written combinations (real sentences), no generic frames', async () => {
    const { sprintSentences } = await import('./sprint');
    const s = sprintSentences(sv, 'fika').map((x) => x.text);
    expect(s).toContain('Kaffet är varmt och gott.');
    expect(s).not.toContain('Jag vill ha en kopp.');
    expect(sprintSentences(sv, 'verb1').map((x) => x.en)).toContain('Yesterday I ate two buns.');
  });
});

describe('v0.8 "Read it" (script → phonetic)', () => {
  it('letter lessons read each new letter, with the right spelling among the options, and skip tiles/speaking', async () => {
    const pa = PACKS.find((p) => p.target_language === 'pa')!;
    const steps = buildSession(pa, 'gur1', ready(pa, 'gur1'), { rng: seeded(2) });
    const reads = steps.filter((s) => s.kind === 'read') as { lexId: string; options: string[] }[];
    expect(reads.length).toBe(3);
    for (const r of reads) {
      const right = pa.lexicon.find((l) => l.id === r.lexId)!.forms[0].alt!.Phonetic!;
      expect(r.options).toContain(right);
      expect(new Set(r.options).size).toBe(3);
    }
    expect(steps.some((s) => s.kind === 'tiles' || s.kind === 'speak')).toBe(false);
  });
  it('Swedish lessons have no "Read it" (Latin script)', () => {
    expect(buildSession(sv, 'fika', ready(sv, 'fika'), { rng: seeded(2) }).some((s) => s.kind === 'read')).toBe(false);
  });
});
