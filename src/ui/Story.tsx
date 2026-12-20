import { useMemo, useState } from 'react';
import { recognitionSupported, type ListenResult } from '../audio/listen';
import { matchSpeech, passes, type MatchResult } from '../engine/match';
import { knownTokensUpTo, pathUnits } from '../engine/curriculum';
import { tokens } from '../engine/vocab';
import { sfx } from '../audio/sfx';
import type { Step } from '../engine/session';
import { useApp } from '../ctx';
import { Continue, DontKnow, English, FlagButton, PushToTalk, ScriptText, SpeakerButton, TapWords, useHeardText, usePlayer, useText, Visual } from './common';
import { HeardLine } from './Speak';
import type { Done } from './exercises';

type P<K extends Step['kind']> = { step: Extract<Step, { kind: K }>; onDone: Done };

/* ───────────── Story / easy news: sentence by sentence, picture + voice, text on request ───────────── */
export function Story({ step, onDone }: P<'story'>) {
  const { pack, script, settings } = useApp();
  const t = useText();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const story = unit.story!;
  const [i, setI] = useState(0);
  const [showText, setShowText] = useState(settings.mode === 'analytical');
  const [showEn, setShowEn] = useState(false);
  const s = story.sentences[i];
  const last = i === story.sentences.length - 1;
  return (
    <div className="exercise story">
      <p className="instruction">
        {story.kind === 'news' ? '📰 ' : '📖 '}
        {t({ text: story.title, alt: story.title_alt })} · {i + 1}/{story.sentences.length}
      </p>
      <p className="hint small">Just listen. You don’t need every word.</p>
      <div className="card prime" key={i}>
        <Visual size="xl">{s.visual}</Visual>
        <SpeakerButton audioId={`story.${unit.id}.${i}`} text={s.text} auto />
        {showText ? (
          <ScriptText script={script} big>
            <TapWords text={s.text} />
          </ScriptText>
        ) : (
          <button type="button" className="link" onClick={() => setShowText(true)}>
            Show the text
          </button>
        )}
        {showEn ? (
          <English text={s.en} />
        ) : (
          <button type="button" className="link" onClick={() => setShowEn(true)}>
            What does it mean?
          </button>
        )}
        <FlagButton id={`story:${unit.id}:${i}`} text={s.text} />
      </div>
      <div className="row">
        {i > 0 && (
          <button type="button" className="secondary" onClick={() => (setI(i - 1), setShowEn(false))}>
            ← Back
          </button>
        )}
        <Continue
          label={last ? 'Now the questions' : 'Next'}
          onClick={() => {
            if (last) return onDone(null);
            setI(i + 1);
            setShowEn(false);
          }}
        />
      </div>
    </div>
  );
}

/* ───────────── Story question: hear it, answer out loud; pick from three after a miss ───────────── */
export function StoryQuestion({ step, onDone }: P<'story_q'>) {
  const { pack, script } = useApp();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const q = unit.story!.questions[step.q];
  const right = q.answers[0];
  const audio = `storyq.${unit.id}.${step.q}`;
  const { play } = usePlayer();
  const [first, setFirst] = useState<boolean | null>(null);
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [fails, setFails] = useState(0);
  const [picking, setPicking] = useState(!recognitionSupported());
  const [picked, setPicked] = useState<string | null>(null);
  const [showQ, setShowQ] = useState(false);

  const onResult = async (r: ListenResult) => {
    if (r.error) {
      const n = fails + 1;
      setFails(n);
      if (n >= 2) setPicking(true);
      return;
    }
    // any of the model answers counts (short "En bulle." or full "Hon åt en bulle.")
    const best = q.answers.map((a) => matchSpeech(a, r.transcripts)).sort((a, b) => Number(passes(b)) - Number(passes(a)))[0];
    setMatch(best);
    const ok = passes(best);
    if (first === null) setFirst(ok);
    if (ok) sfx.correct();
    else setPicking(true);
    await play(`storya.${unit.id}.${step.q}`, right);
  };
  const done = match ? passes(match) || picked !== null : picked !== null;
  const correct = first ?? (picked !== null ? picked === right : false);

  return (
    <div className="exercise">
      <p className="instruction">Answer out loud. A short answer is fine.</p>
      <div className="center">
        <span className="big-emoji" aria-hidden="true">
          ❓
        </span>
        <SpeakerButton audioId={audio} text={q.text} auto />
        {showQ ? (
          <>
            <ScriptText script={script} big>
              {q.text}
            </ScriptText>
            <English text={q.en} />
          </>
        ) : (
          <button type="button" className="link" onClick={() => setShowQ(true)}>
            Show the question
          </button>
        )}
      </div>
      {!done && !picking && recognitionSupported() && first === null && <PushToTalk onResult={onResult} autoStart />}
      {match && <HeardLine m={match} />}
      {picking && !done && (
        <>
          <p className="hint">{match ? 'Not quite. Which answer fits?' : 'Which answer fits?'}</p>
          <div className="choices">
            {step.options.map((o) => (
              <button type="button" key={o} className="option choice" onClick={() => (setPicked(o), o === right && sfx.correct())}>
                {o}
              </button>
            ))}
          </div>
        </>
      )}
      {!done && !picking && first === null && (
        <div className="skip-row">
          <DontKnow onClick={() => setPicking(true)} />
        </div>
      )}
      {done && (
        <>
          <div className={`reveal ${correct ? 'good' : 'fix'}`} role="status">
            <div className="reveal-head">{correct ? 'Yes!' : 'The answer:'}</div>
            <ScriptText script={script} big>
              {right}
            </ScriptText>
            <SpeakerButton audioId={`storya.${unit.id}.${step.q}`} text={right} auto={picked !== null} />
            <FlagButton id={`storyq:${unit.id}:${step.q}`} text={q.text} />
          </div>
          <Continue onClick={() => onDone(correct)} tone={correct ? 'good' : 'fix'} />
        </>
      )}
    </div>
  );
}

/* ───────────── Open talk: answer freely with what you know; model answers afterwards ───────────── */
export function FreeTalk({ step, onDone }: P<'free_talk'>) {
  const shown = useHeardText();
  const { pack, script } = useApp();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const p = unit.prompts![step.prompt];
  const known = useMemo(() => {
    const path = pathUnits(pack);
    return knownTokensUpTo(pack, Math.max(0, path.findIndex((u) => u.id === unit.id)));
  }, [pack, unit.id]);
  const [heard, setHeard] = useState<string | null>(null);
  const [fails, setFails] = useState(0);
  const supported = recognitionSupported();
  const used = heard ? [...new Set(tokens(heard).filter((w) => known.has(w) && w.length > 2))] : [];
  const good = used.length >= 2;

  const onResult = (r: ListenResult) => {
    if (r.error) return setFails((n) => n + 1);
    setHeard(r.transcripts[0] ?? '');
    sfx.correct();
  };
  const finished = heard !== null || fails >= 2 || !supported;

  return (
    <div className="exercise">
      <p className="instruction">Open talk: answer in your own words. Anything goes!</p>
      <div className="center">
        <span className="big-emoji" aria-hidden="true">
          💬
        </span>
        <SpeakerButton audioId={`prompt.${unit.id}.${step.prompt}`} text={p.text} auto />
        <ScriptText script={script} big>
          {p.text}
        </ScriptText>
        <English text={p.en} />
      </div>
      {!finished && <PushToTalk onResult={onResult} autoStart label="Hold and answer" />}
      {fails >= 2 && heard === null && supported && <p className="hint">The microphone isn’t catching you. Say it out loud anyway, then look at the examples.</p>}
      {!supported && <p className="hint">This browser can’t listen. Say your answer out loud anyway, then compare with the examples.</p>}
      {heard !== null && heard !== '' && (
        <div className={`reveal ${good ? 'good' : 'fix'}`} role="status">
          <div className="reveal-head">{good ? 'Well said!' : 'Good try! Use a few more words you know.'}</div>
          <p>“{shown(heard)}”</p>
          {used.length > 0 && (
            <div className="word-chips">
              {used.map((w) => (
                <span key={w} className="chip ok">
                  {w}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
      {finished && (
        <>
          <div className="models">
            <p className="hint">Some ways to say it:</p>
            {p.models.map((m, i) => (
              <div key={i} className="model-line">
                <SpeakerButton audioId={`model.${unit.id}.${step.prompt}.${i}`} text={m} />
                <ScriptText script={script}>{m}</ScriptText>
              </div>
            ))}
          </div>
          <Continue onClick={() => onDone(null)} />
        </>
      )}
    </div>
  );
}
