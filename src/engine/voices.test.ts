import { describe, expect, it } from 'vitest';
import { engineName, shortVoiceName } from '../audio/tts';
import { PACKS } from '../content/index';

describe('built-in voices', () => {
  it('names the engine and speaker from a voice id', () => {
    expect(engineName('sv-SE-Chirp3-HD-Aoede')).toBe('Google Chirp 3 HD');
    expect(engineName('pa-IN-Wavenet-A')).toBe('Google WaveNet');
    expect(engineName('sv_SE-nst-medium')).toBe('Piper');
    expect(shortVoiceName('pa-IN-Chirp3-HD-Charon')).toBe('Charon');
    expect(shortVoiceName('sv_SE-alma-medium')).toBe('alma');
  });
  it('the voice only ever reads Punjabi script, never the English-style phonetic spelling', () => {
    const pa = PACKS.find((p) => p.target_language === 'pa')!;
    const spoken: string[] = [];
    for (const l of pa.lexicon) for (const f of l.forms) spoken.push(f.text);
    for (const u of pa.units)
      for (const d of [...(u.dialogue ? [u.dialogue] : []), ...(u.mini_dialogues ?? [])])
        for (const n of d.nodes) spoken.push(n.line, ...n.choices.map((c) => c.text));
    for (const t of spoken) expect(t, t).not.toMatch(/[A-Za-z]/);
  });
});
