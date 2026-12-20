import { useEffect, useMemo, useRef, useState } from 'react';
import type { Step } from '../engine/session';
import { sprintSentences, type SprintSentence } from '../engine/sprint';
import { matchSpeech } from '../engine/match';
import { recognitionSupported, type ListenResult } from '../audio/listen';
import { stopSpeaking } from '../audio/audioService';
import { sfx } from '../audio/sfx';
import { useApp } from '../ctx';
import { Continue, English, FaintText, PushToTalk, ScriptText, useHeardText, Visual } from './common';
import type { Done } from './exercises';

/** Length of a sprint, in seconds. */
export const SPRINT_SECONDS = 60;
/** Share of a sentence's words that must be heard. Lenient: fast speech is harder to recognise. */
const SPRINT_PASS = 0.6;

function shuffle<T>(a: T[]): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
}

/**
 * Speaking sprint: say short sentences built from the unit's words, as many as you can in
 * 60 seconds. Each recognised sentence is a point. The mic opens by itself for every sentence.
 */
export function Fluency({ step, onDone }: { step: Extract<Step, { kind: 'fluency' }>; onDone: Done }) {
  const { pack, progress, settings, script } = useApp();
  const shown = useHeardText();
  const pool = useMemo(() => shuffle(sprintSentences(pack, step.unitId)), [pack, step.unitId]);
  const best = progress.sprintBest?.[step.unitId] ?? 0;
  const canListen = recognitionSupported();

  const [phase, setPhaseState] = useState<'intro' | 'play' | 'done'>('intro');
  const phaseRef = useRef(phase); // a late recognition result must not score after time is up
  const setPhase = (p: typeof phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  };
  const [idx, setIdx] = useState(0);
  const [attempt, setAttempt] = useState(0); // remounts the mic for a new try
  const [points, setPoints] = useState(0);
  const [said, setSaid] = useState<SprintSentence[]>([]);
  const [flash, setFlash] = useState<'hit' | 'miss' | null>(null);
  const [heard, setHeard] = useState('');
  const [left, setLeft] = useState(SPRINT_SECONDS);
  const timer = useRef<number | null>(null);
  const misses = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearInterval(timer.current);
    },
    [],
  );

  const sentence = pool[idx % Math.max(1, pool.length)];

  const start = () => {
    stopSpeaking();
    setPhase('play');
    const t0 = Date.now();
    timer.current = window.setInterval(() => {
      const remaining = SPRINT_SECONDS - Math.floor((Date.now() - t0) / 1000);
      setLeft(Math.max(0, remaining));
      if (remaining <= 0) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setPhase('done');
        sfx.done();
      }
    }, 250);
  };

  const next = () => {
    misses.current = 0;
    setHeard('');
    setIdx((i) => i + 1);
    setAttempt((a) => a + 1);
  };

  const hit = (s: SprintSentence) => {
    sfx.correct();
    setPoints((p) => p + 1);
    setSaid((x) => [...x, s]);
    setFlash('hit');
    setTimeout(() => setFlash(null), 400);
    next();
  };
  const endNow = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
    stopSpeaking();
    setPhase('done');
    sfx.done();
  };

  const onResult = (r: ListenResult) => {
    if (phaseRef.current !== 'play') return;
    if (!r.transcripts.length) {
      // heard nothing: listen again automatically, but not forever
      misses.current++;
      if (misses.current < 3) setAttempt((a) => a + 1);
      return;
    }
    const m = matchSpeech(sentence.text, r.transcripts);
    setHeard(m.heard);
    if (m.score >= SPRINT_PASS) hit(sentence);
    else {
      setFlash('miss');
      setTimeout(() => setFlash(null), 400);
      misses.current++;
      if (misses.current < 3) setAttempt((a) => a + 1);
    }
  };

  if (!pool.length) {
    return (
      <div className="exercise">
        <p className="instruction">No sprint for this lesson.</p>
        <Continue onClick={() => onDone(null)} />
      </div>
    );
  }

  if (phase === 'intro')
    return (
      <div className="exercise">
        <p className="instruction">Speaking sprint: {SPRINT_SECONDS} seconds!</p>
        <p className="muted">
          Say each short sentence out loud. Every sentence you get right is a point, then the next one comes. The mic opens by itself.
          {pool.length > 0 && ' Stuck? Skip it.'}
        </p>
        <div className="sprint-best">
          🏆 Your best here: <strong>{best}</strong>
        </div>
        {!canListen && <p className="hint">This browser can't hear you, so the sprint can't count points. Use Chrome.</p>}
        <Continue onClick={canListen ? start : () => onDone(null)} label={canListen ? 'Start!' : 'Skip the sprint'} />
      </div>
    );

  if (phase === 'play')
    return (
      <div className={`exercise sprint ${flash ?? ''}`}>
        <div className="sprint-head">
          <span className={`sprint-timer ${left <= 10 ? 'low' : ''}`} role="timer">
            {left}s
          </span>
          <span className="sprint-points" aria-live="polite">
            ⭐ {points}
          </span>
        </div>
        <div className="card sprint-card" key={idx}>
          {settings.english !== false && sentence.en ? (
            <div className="cue cue-lg">
              {sentence.pic && (
                <span className="cue-pic" aria-hidden="true">
                  {sentence.pic}
                </span>
              )}
              <span className="cue-en" lang="en">
                {sentence.en}
              </span>
            </div>
          ) : (
            <Visual size="lg">{sentence.visual}</Visual>
          )}
          <FaintText text={sentence.text} form={{ alt: { Phonetic: sentence.phonetic } }} />
        </div>
        <PushToTalk key={`${idx}-${attempt}`} onResult={onResult} label="Say the sentence" autoStart="always" />
        {heard && flash !== 'hit' && <p className="muted center-text">Heard: “{shown(heard)}”</p>}
        {/* the phone doesn't always catch a learner's accent: after two tries, trust them */}
        {misses.current >= 2 && (
          <button type="button" className="secondary" onClick={() => hit(sentence)}>
            ✓ I said it
          </button>
        )}
        <div className="skip-row">
          <button type="button" className="link" onClick={next}>
            Skip →
          </button>
          <button type="button" className="link" onClick={endNow}>
            Finish now
          </button>
        </div>
      </div>
    );

  const newBest = points > best;
  return (
    <div className="exercise">
      <p className="instruction">Time! 🏁</p>
      <div className="sprint-result">
        <span className="sprint-score">⭐ {points}</span>
        <span>{points === 1 ? 'sentence' : 'sentences'} in {SPRINT_SECONDS} seconds</span>
        {newBest ? <span className="goal-hit">🏆 New personal best!</span> : <span className="muted">Your best: {best}</span>}
      </div>
      {said.length > 0 && (
        <ul className="sprint-said">
          {said.map((s, i) => (
            <li key={i}>
              {s.pic && <span aria-hidden="true">{s.pic}</span>} <ScriptText script={script}>{s.text}</ScriptText>
              <English text={s.en} />
            </li>
          ))}
        </ul>
      )}
      <Continue onClick={() => onDone(null, { sprintPoints: points })} />
    </div>
  );
}
