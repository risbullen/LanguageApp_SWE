import { afterEach, describe, expect, it, vi } from 'vitest';
import { PACKS } from '../content/index';
import { walkPath, stepContent } from './taught';
import { buildSession } from './session';
import { emptyProgress, type Progress } from './store';
import { pathUnits } from './curriculum';
import { lessonInfo } from './progress';
import { devanagariToGurmukhi, matchSpeech, passes, soundKey } from './match';
import { listen, LISTEN_PAUSE_MS, LISTEN_WAIT_MS } from '../audio/listen';

const seeded = (seed = 1) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

describe('v0.16 a word is always introduced before the app tests you on it', () => {
  for (const pack of PACKS)
    it(`${pack.target_language}: 20 learners walk the whole path, lesson by lesson: no step uses a word not met yet`, () => {
      const breaches = [];
      for (let seed = 1; seed <= 20; seed++) breaches.push(...walkPath(pack, seeded(seed)));
      expect(breaches.map((b) => `${b.unit} lesson ${b.lesson} ${b.step}: ${b.words.join(', ')}`)).toEqual([]);
    });

  for (const pack of PACKS)
    it(`${pack.target_language}: a learner who skips ahead to any unit is never tested on the skipped words either`, () => {
      const n = pathUnits(pack).length;
      const breaches = [];
      for (let start = 1; start < n; start++) breaches.push(...walkPath(pack, seeded(start), 4, start).filter((b) => b.unit === pathUnits(pack)[start].id));
      expect(breaches.map((b) => `${b.unit} lesson ${b.lesson} ${b.step}: ${b.words.join(', ')}`)).toEqual([]);
    });
  it('the walk really checks (a combination sentence lists its words)', () => {
    const sv = PACKS[0];
    const u = pathUnits(sv)[3];
    expect(stepContent(sv, { kind: 'combo_listen', combo: 0, options: [0, 1, 2], key: 'x', unitId: u.id }).texts[0]).toBe(u.combos[0].text);
  });

  for (const pack of PACKS)
    it(`${pack.target_language}: every unit still shows its grammar tip, once its example words are known`, () => {
      const rng = seeded(4);
      let p: Progress = emptyProgress();
      for (const u of pathUnits(pack)) {
        if (u.song) continue;
        let ruled = false;
        for (let k = 1; k <= 8 && !lessonInfo(u, p).complete; k++) {
          const steps = buildSession(pack, u.id, p, { rng });
          if (steps.some((s) => s.kind === 'rule')) ruled = true;
          const talked = steps.filter((s) => s.kind === 'dialogue').map((s) => s.dialogueId ?? `${u.id}:capstone`);
          p = {
            ...p,
            rulesSeen: ruled ? [...new Set([...p.rulesSeen, u.id])] : p.rulesSeen,
            introduced: [...new Set([...p.introduced, ...steps.flatMap((s) => (s.kind === 'prime' ? s.lexIds : []))])],
            sessions: { ...p.sessions, [u.id]: k },
            dialogues: { ...p.dialogues, ...Object.fromEntries(talked.map((d) => [d, 1])) },
          };
        }
        if (u.tip) expect(ruled, u.id).toBe(true);
      }
    });
});

describe('v0.16 conversations are real conversations', () => {
  const plain = (s: string) => s.replace(/[!.?,।]/g, '').trim().toLowerCase();
  for (const pack of PACKS)
    it(`${pack.target_language}: at most one turn per conversation answers with the same words (a greeting back)`, () => {
      for (const u of pack.units)
        for (const d of [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])]) {
          const echoes = d.nodes.filter((n) => n.choices.some((c) => c.fit === 'ok' && plain(c.text) === plain(n.line)));
          expect(echoes.length, `${u.id} ${'id' in d ? d.id : 'capstone'}`).toBeLessThanOrEqual(1);
        }
    });
});

describe('v0.16 Punjabi speech matching by sound, in any script', () => {
  it('ਹਾਂ ਜੀ is understood from Gurmukhi, Hindi script or Latin transcripts', () => {
    for (const heard of ['ਹਾਂ ਜੀ', 'हां जी', 'हाँ जी', 'haan ji', 'Han ji']) expect(passes(matchSpeech('ਹਾਂ ਜੀ।', [heard])), heard).toBe(true);
    expect(passes(matchSpeech('ਹਾਂ ਜੀ।', ['नहीं जी']))).toBe(false);
    expect(passes(matchSpeech('ਧੰਨਵਾਦ ਜੀ!', ['dhanvaad ji']))).toBe(true);
    expect(soundKey('ਘਰ')).toBe(soundKey('ghar'));
    expect(devanagariToGurmukhi('जी')).toBe('ਜੀ');
  });
  it('Swedish matching is unchanged (no sound folding)', () => {
    expect(passes(matchSpeech('Hej!', ['hej']))).toBe(true);
    expect(passes(matchSpeech('Jag är trött.', ['jag är glad']))).toBe(false);
  });
});

describe('v0.16 the microphone waits for the learner', () => {
  type Handler = ((e?: unknown) => void) | null;
  class FakeRec {
    static all: FakeRec[] = [];
    lang = '';
    interimResults = false;
    maxAlternatives = 1;
    continuous = false;
    onresult: Handler = null;
    onstart: Handler = null;
    onerror: Handler = null;
    onend: Handler = null;
    constructor() {
      FakeRec.all.push(this);
    }
    start() {
      setTimeout(() => this.onstart?.(), 10);
    }
    stop() {
      setTimeout(() => this.onend?.(), 10);
    }
    abort() {}
    say(text: string, isFinal: boolean) {
      const r = Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal });
      this.onresult?.({ results: [r] });
    }
  }
  const setup = () => {
    FakeRec.all = [];
    vi.useFakeTimers();
    (globalThis as unknown as { window: unknown }).window = { SpeechRecognition: FakeRec };
  };
  afterEach(() => {
    vi.useRealTimers();
    delete (globalThis as unknown as { window?: unknown }).window;
  });

  it('the phone ending recognition early (silence before speaking) does not end the answer', async () => {
    setup();
    const l = listen('sv-SE');
    await vi.advanceTimersByTimeAsync(1500);
    FakeRec.all[0].onend?.(); // Android gives up after a short silence
    await vi.advanceTimersByTimeAsync(300);
    expect(FakeRec.all.length).toBe(2); // listening again
    FakeRec.all[1].say('jag mår bra', true);
    await vi.advanceTimersByTimeAsync(LISTEN_PAUSE_MS + 50);
    const r = await l.result;
    expect(r.transcripts[0]).toBe('jag mår bra');
  });
  it('a pause ends the answer; nothing at all ends it after the wait', async () => {
    setup();
    const l = listen('sv-SE');
    await vi.advanceTimersByTimeAsync(LISTEN_WAIT_MS + 100);
    const r = await l.result;
    expect(r.error).toBe('no-speech');
  });
  it('two stretches of speech with a short break become one answer', async () => {
    setup();
    const l = listen('pa-IN');
    await vi.advanceTimersByTimeAsync(500);
    FakeRec.all[0].say('ਹਾਂ', true);
    await vi.advanceTimersByTimeAsync(LISTEN_PAUSE_MS - 400);
    FakeRec.all[0].onresult?.({ results: [Object.assign([{ transcript: 'ਹਾਂ', confidence: 1 }], { isFinal: true }), Object.assign([{ transcript: 'ਜੀ', confidence: 1 }], { isFinal: true })] });
    await vi.advanceTimersByTimeAsync(LISTEN_PAUSE_MS + 50);
    expect((await l.result).transcripts[0]).toBe('ਹਾਂ ਜੀ');
  });
});
