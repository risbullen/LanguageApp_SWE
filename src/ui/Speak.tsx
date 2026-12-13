import { useState } from 'react';
import { audioId, formVisual, lexMap, sayOf } from '../content/index';
import { canRecord, isIosStandalone, playBlob, recordClip, recognitionSupported, type ListenResult } from '../audio/listen';
import { matchSpeech, passes, type MatchResult } from '../engine/match';
import { sfx } from '../audio/sfx';
import type { Step } from '../engine/session';
import { useApp } from '../ctx';
import { Continue, Cue, Details, DontKnow, English, FaintText, Phonetic, PushToTalk, ScriptText, SpeakerButton, tenseChip, useHeardText, usePlayer, useText, Visual } from './common';
import type { Done } from './exercises';

/** What was heard, word by word: green = understood, amber = not caught. */
export function HeardLine({ m }: { m: MatchResult }) {
  const shown = useHeardText();
  return (
    <div className="heard">
      <span className="heard-label">Heard:</span> “{shown(m.heard) || '…'}”
      <div className="word-chips">
        {m.words.map((w, i) => (
          <span key={i} className={`chip ${w.ok ? 'ok' : 'miss'}`}>
            {shown(w.word)}
          </span>
        ))}
      </div>
    </div>
  );
}

/**
 * When the phone can't check speech (no recognition, or it failed twice): say it, record
 * yourself if the phone can, compare with the voice and judge it yourself.
 */
export function SelfCheck({
  audio,
  text,
  reason,
  answer,
  onDone,
}: {
  audio: string;
  text: string;
  reason: string;
  /** shown only once the native voice has been played (so it doesn't give the answer away) */
  answer?: React.ReactNode;
  onDone: (ok: boolean) => void;
}) {
  const { play } = usePlayer();
  const [recording, setRecording] = useState<{ stop: () => Promise<Blob | null> } | null>(null);
  const [mine, setMine] = useState<Blob | null>(null);
  const [heardNative, setHeardNative] = useState(false);
  const native = () => {
    setHeardNative(true);
    return play(audio, text);
  };
  const start = async () => {
    const r = await recordClip();
    setRecording(r);
  };
  const stop = async () => {
    const blob = (await recording?.stop()) ?? null;
    setRecording(null);
    setMine(blob);
    await native();
    if (blob) await playBlob(blob);
  };
  return (
    <div className="selfcheck" data-testid="selfcheck">
      <p className="hint">{reason} Say it out loud first, then compare with the voice and judge it yourself.</p>
      {isIosStandalone() && <p className="hint small">On iPhone, open the app in Safari (not from the home-screen icon) and it can listen to you.</p>}
      <div className="compare">
        <button type="button" className="secondary" onClick={native}>
          ▶ Native
        </button>
        {canRecord() &&
          (recording ? (
            <button type="button" className="primary" onClick={stop}>
              ■ Stop
            </button>
          ) : (
            <button type="button" className="secondary" onClick={start}>
              🎙 Record me
            </button>
          ))}
        {mine && (
          <button type="button" className="secondary" onClick={() => playBlob(mine)}>
            ▶ You
          </button>
        )}
      </div>
      {answer && heardNative && <div className="selfcheck-answer">{answer}</div>}
      <div className="selfcheck-row">
        <button type="button" className="primary" onClick={() => onDone(true)}>
          ✓ I said it right
        </button>
        <button type="button" className="secondary" onClick={() => onDone(false)}>
          Not yet
        </button>
      </div>
    </div>
  );
}

/* ───────────── 4–5 · Say it (push-to-talk), then native vs. you ───────────── */
/* Also "transform": see one form (en hund) and a picture cue (🐕🐕), say the other (hundar). */
export function Speak({ step, onDone }: { step: Extract<Step, { kind: 'speak' | 'transform' }>; onDone: Done }) {
  const { pack, script, settings } = useApp();
  const t = useText();
  const l = lexMap(pack).get(step.lexId)!;
  const isTransform = step.kind === 'transform';
  const targetTag = step.kind === 'transform' ? step.to : step.tag;
  const f = l.forms.find((x) => x.tag === targetTag) ?? l.forms[0];
  const from = step.kind === 'transform' ? (l.forms.find((x) => x.tag === step.from) ?? l.forms[0]) : null;
  const id = audioId(l.id, f.tag);
  const { play } = usePlayer();
  const [first, setFirst] = useState<boolean | null>(null); // first attempt decides the score
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [mine, setMine] = useState<Blob | null>(null); // in memory only, gone after this screen
  const [problem, setProblem] = useState<string | null>(null);
  const [showWord, setShowWord] = useState(settings.mode === 'analytical' && !isTransform);
  const [fails, setFails] = useState(0); // after 2 failed listens, offer "I said it"
  const [idk, setIdk] = useState(false); // "I don't know": show and play it, no points, comes back later

  const supported = recognitionSupported();

  const onResult = async (r: ListenResult) => {
    const code = r.rawError ? ` (${r.rawError})` : '';
    if (r.error) setFails((n) => n + 1);
    if (r.error === 'no-speech') return setProblem(`Didn’t hear anything${code}. Wait for “Speak now…”, then talk.`);
    if (r.error === 'not-allowed') return setProblem(`The microphone is blocked${code}. Allow it in the browser’s site settings.`);
    if (r.error === 'network') return setProblem(`Speech recognition needs an internet connection${code}.`);
    if (r.error) return setProblem(`That didn’t work${code}. Try again.`);
    setProblem(null);
    const m = matchSpeech(f.spoken ? [f.text, f.spoken] : f.text, r.transcripts);
    const ok = passes(m);
    setMatch(m);
    setMine(r.recording);
    setShowWord(true);
    if (first === null) setFirst(ok);
    if (ok) sfx.correct();
    // contrast while it's fresh: native model, then the learner's own attempt
    await play(id, sayOf(f));
    if (r.recording) await playBlob(r.recording);
  };

  const ok = match ? passes(match) : null;

  return (
    <div className="exercise">
      <p className="instruction">{isTransform ? 'Say the other form out loud.' : 'Say it out loud.'}</p>
      <div className="center">
        {from ? (
          <div className="transform">
            <div className="transform-from">
              <Visual size="md">{formVisual(pack, l, from.tag)}</Visual>
              <ScriptText script={script}>{t(from)}</ScriptText>
              <SpeakerButton audioId={audioId(l.id, from.tag)} text={sayOf(from)} auto />
            </div>
            <span className="transform-arrow" aria-hidden="true">
              ↓
            </span>
            <div className="transform-to">
              <Visual size="lg">{formVisual(pack, l, f.tag)}</Visual>
              <span className="cue-en" lang="en">
                {tenseChip(f.tag) && <span className="cue-tense">{tenseChip(f.tag)}</span>}
                {f.en}
              </span>
            </div>
          </div>
        ) : (
          <>
            <Cue lex={l} tag={f.tag} />
            <SpeakerButton audioId={id} text={sayOf(f)} auto />
          </>
        )}
        {isTransform && !showWord ? null : showWord ? (
          <>
            <ScriptText script={script} big>
              {t(f)}
            </ScriptText>
            <Phonetic form={f} />
          </>
        ) : (
          <FaintText text={t(f)} onReveal={() => setShowWord(true)} form={f} />
        )}
        {(!isTransform || showWord) && <Details lex={l} form={f} />}
      </div>

      {idk ? (
        <>
          <div className="reveal fix" role="status">
            <div className="reveal-head">Listen, then say it with the voice:</div>
            <English text={f.en} />
          </div>
          <Continue onClick={() => onDone(false)} tone="fix" />
        </>
      ) : !supported ? (
        <SelfCheck
          audio={id}
          text={sayOf(f)}
          reason="This browser can’t check speech (Chrome on Android can)."
          answer={isTransform ? <ScriptText script={script} big>{t(f)}</ScriptText> : undefined}
          onDone={(ok) => onDone(ok)}
        />
      ) : (
        <>
          {ok === null && <PushToTalk onResult={onResult} autoStart />}
          {problem && <p className="banner">{problem}</p>}
          {match && (
            <div className={`reveal ${ok ? 'good' : 'fix'}`} role="status">
              <div className="reveal-head">{ok ? 'Yes, understood!' : 'Not quite. Listen and try again.'}</div>
              <div className="reveal-word">
                <ScriptText script={script} big>
                  {t(f)}
                </ScriptText>
                <Phonetic form={f} />
              </div>
              <HeardLine m={match} />
              {f.spoken && <p className="spoken-form">🗣️ Casual: {f.spoken}</p>}
              <English text={f.en} />
              <div className="compare">
                <button type="button" className="secondary" onClick={() => play(id, sayOf(f))}>
                  ▶ Native
                </button>
                {mine && (
                  <button type="button" className="secondary" onClick={() => playBlob(mine)}>
                    ▶ You
                  </button>
                )}
              </div>
              {!ok && <PushToTalk onResult={onResult} label="Try again" compact />}
            </div>
          )}
          {match ? (
            <Continue onClick={() => onDone(first)} tone={ok ? 'good' : 'fix'} />
          ) : fails >= 2 ? (
            <SelfCheck
              audio={id}
              text={sayOf(f)}
              reason="The microphone isn’t catching you right now."
              answer={isTransform ? <ScriptText script={script} big>{t(f)}</ScriptText> : undefined}
              onDone={(ok) => onDone(ok)}
            />
          ) : (
            <div className="skip-row">
              <DontKnow
                onClick={() => {
                  setIdk(true);
                  setShowWord(true);
                  play(id, sayOf(f));
                }}
              />
              <button type="button" className="link" onClick={() => onDone(null)}>
                Can’t talk right now
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
