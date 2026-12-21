import { useEffect, useMemo, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { buildSession, insertRetry, lexOf, mutateForRetry, SCORED, stepTexts, type Step } from '../engine/session';
import { commitSession, ratingFromLatency, type ItemOutcome } from '../engine/scheduler';
import { COINS, DAILY_GOAL, dayKey, levelOf, saveProgress, todayXp, XP, type Progress } from '../engine/store';
import { lessonInfo, type LessonInfo } from '../engine/progress';
import { updateLapses } from '../engine/practice';
import { getVoiceSource, prefetchTexts } from '../audio/audioService';
import { sfx } from '../audio/sfx';
import { Badge } from './common';
import { Ctx, useApp } from '../ctx';
import { Article, Cloze, ComboBuild, ComboListen, ListenPick, MinimalPair, Prime, ReadIt, Rule, Structured, Tiles, type Done } from './exercises';
import { Speak } from './Speak';
import { MatchPairs, WordOrder } from './Games';
import { Dialogue } from './Dialogue';
import { SongFull, SongLine } from './Song';
import { Fluency } from './Fluency';
import { FreeTalk, Story, StoryQuestion } from './Story';
import { isScriptUnit, lexMap } from '../content/index';
import { useBack } from './back';

const buzz = (ms: number) => {
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* not supported */
  }
};

export function celebrate() {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  confetti({ particleCount: 90, spread: 75, origin: { y: 0.7 }, colors: ['#ffd23f', '#ffde66', '#e0ae00', '#fff8db', '#161616'] });
}

export function Session({
  unitId,
  onExit,
  onNextLesson,
  onNextUnit,
  practice,
}: {
  unitId: string;
  onExit: () => void;
  onNextLesson: () => void;
  onNextUnit?: () => void;
  /** A Practice-hub run: these steps instead of a lesson (no lesson counted, no unit progress). */
  practice?: { title: string; steps: Step[] };
}) {
  const app = useApp();
  const { pack, progress, setProgress, settings } = app;
  const course = pack.courses.find((c) => c.unit_ids.includes(unitId));
  const hard = course?.level === 'C1';
  // Hard (C1) courses: text hidden until asked for, natural speed. The phase-4 path stays in easy Swedish.
  // the bonus script course is about reading the script itself: shown in Gurmukhi, with the spelling under it
  const scriptUnit = isScriptUnit(pack, unitId);
  const ctx = useMemo(() => {
    let c = hard ? { ...app, settings: { ...settings, mode: 'associative' as const, rate: Math.max(settings.rate, 1) } } : app;
    if (scriptUnit) c = { ...c, script: pack.script_metadata.primary_script };
    return c;
  }, [app, hard, settings, scriptUnit, pack]);

  const initial = useMemo(() => practice?.steps ?? buildSession(pack, unitId, progress, { accentAudio: getVoiceSource() !== 'device' }), [pack, unitId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [queue, setQueue] = useState<Step[]>(initial);
  const [i, setI] = useState(0);
  const [combo, setCombo] = useState(0);
  const [summary, setSummary] = useState<{
    lesson: LessonInfo;
    lessonDone: number;
    words: number;
    retried: number;
    firstTry: number;
    scored: number;
    xp: number;
    xpBefore: number;
    coins: number;
    bestCombo: number;
    dailyBefore: number;
  } | null>(null);
  const outcomes = useRef<Record<string, ItemOutcome>>({});
  const recent = useRef<boolean[]>([]);
  const shownAt = useRef(Date.now());
  const stats = useRef({ firstTry: 0, scored: 0 });
  const xp = useRef(0);
  const coins = useRef(0);
  const bestCombo = useRef(0);
  const dialoguesDone = useRef<string[]>([]);
  const sprintBest = useRef<number | null>(null);

  // Go back: a snapshot of everything a step changes, taken just before its result is applied.
  // Coins and XP are only saved when the lesson ends, so restoring a snapshot fully undoes a step.
  interface Snapshot {
    queue: Step[];
    i: number;
    combo: number;
    outcomes: Record<string, ItemOutcome>;
    recent: boolean[];
    stats: { firstTry: number; scored: number };
    xp: number;
    coins: number;
    bestCombo: number;
    dialoguesDone: string[];
    sprintBest: number | null;
  }
  const history = useRef<Snapshot[]>([]);
  const [canGoBack, setCanGoBack] = useState(false);
  const snapshot = (): Snapshot => ({
    queue,
    i,
    combo,
    outcomes: JSON.parse(JSON.stringify(outcomes.current)) as Record<string, ItemOutcome>,
    recent: [...recent.current],
    stats: { ...stats.current },
    xp: xp.current,
    coins: coins.current,
    bestCombo: bestCombo.current,
    dialoguesDone: [...dialoguesDone.current],
    sprintBest: sprintBest.current,
  });
  const goBack = () => {
    const s = history.current.pop();
    if (!s) return;
    outcomes.current = s.outcomes;
    recent.current = s.recent;
    stats.current = s.stats;
    xp.current = s.xp;
    coins.current = s.coins;
    bestCombo.current = s.bestCombo;
    dialoguesDone.current = s.dialoguesDone;
    sprintBest.current = s.sprintBest;
    setQueue(s.queue);
    setCombo(s.combo);
    setI(s.i);
    shownAt.current = Date.now();
    setCanGoBack(history.current.length > 0);
  };

  useEffect(() => {
    if (summary) celebrate();
  }, [summary]);

  // fetch this lesson's audio up front (in the voices it will use), so it survives a bad connection
  useEffect(() => {
    void prefetchTexts(stepTexts(pack, initial), pack.tts_lang);
  }, [pack, initial]);

  const step = queue[i];
  const unit = pack.units.find((u) => u.id === unitId)!;
  const lesson = useMemo(() => lessonInfo(unit, progress), [unit]); // eslint-disable-line react-hooks/exhaustive-deps

  // progress as last saved: a lesson left half-way is saved, so finishing later only adds the rest
  const base = useRef<Progress>(progress);

  /**
   * Save what the learner did in steps `done`. A finished lesson also counts the session, its
   * bonus and the sprint; a partial one (✕ or the app closed) keeps the words met, the reviews,
   * XP and coins earned so far — so leaving never loses work.
   */
  const commit = (done: Step[], partial: boolean): Progress => {
    const p0 = base.current;
    const now = new Date();
    const introduced = new Set(p0.introduced);
    for (const s of done) if (s.kind === 'prime') s.lexIds.forEach((id) => introduced.add(id));
    const rulesSeen = new Set(p0.rulesSeen);
    if (done.some((s) => s.kind === 'rule')) rulesSeen.add(unit.id);
    const gained = xp.current + (partial ? 0 : XP.session);
    const earned = coins.current + (partial || practice ? 0 : COINS.session);
    const dailyBefore = todayXp(p0, now);
    const next: Progress = {
      ...p0,
      cards: commitSession(p0.cards, outcomes.current, now),
      introduced: [...introduced],
      rulesSeen: [...rulesSeen],
      activeDays: [...new Set([...p0.activeDays, dayKey(now)])].slice(-120),
      recent: [...p0.recent, ...recent.current].slice(-30),
      sessions: partial || practice ? p0.sessions : { ...p0.sessions, [unitId]: (p0.sessions[unitId] ?? 0) + 1 },
      lapsedAt: updateLapses(p0.lapsedAt, outcomes.current, now),
      dialogues: { ...p0.dialogues },
      xp: p0.xp + gained,
      coins: p0.coins + earned,
      daily: { day: dayKey(now), xp: dailyBefore + gained },
    };
    for (const d of dialoguesDone.current) next.dialogues[d] = (next.dialogues[d] ?? 0) + 1;
    if (!partial && sprintBest.current !== null)
      next.sprintBest = { ...(p0.sprintBest ?? {}), [unitId]: Math.max(p0.sprintBest?.[unitId] ?? 0, sprintBest.current) };
    saveProgress(pack.pack_id, next);
    setProgress(next);
    base.current = next;
    return next;
  };

  // a partial save: afterwards the counters start from zero again (so nothing is counted twice),
  // and going back past the save isn't possible
  const savedUpTo = useRef(0);
  const savePartial = () => {
    if (summary || i <= savedUpTo.current) return;
    commit(queue.slice(savedUpTo.current, i), true);
    savedUpTo.current = i;
    outcomes.current = {};
    recent.current = [];
    xp.current = 0;
    coins.current = 0;
    dialoguesDone.current = [];
    history.current = [];
    setCanGoBack(false);
  };
  const saveRef = useRef(savePartial);
  saveRef.current = savePartial;
  // closing the app or switching away mid-lesson saves too
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveRef.current();
    };
    const onPageHide = () => saveRef.current();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);
  const leave = () => {
    savePartial();
    onExit();
  };
  // the phone's back button: leave the lesson (saved), or close the summary
  useBack(true, () => (summary ? onExit() : leave()));

  const finish = (q: Step[]) => {
    const now = new Date();
    const dailyBefore = todayXp(base.current, now);
    const xpBefore = base.current.xp;
    const gained = xp.current + XP.session;
    const earned = coins.current + (practice ? 0 : COINS.session);
    const next = commit(q.slice(savedUpTo.current), false);
    const after = lessonInfo(unit, next);
    setSummary({
      lesson: after,
      lessonDone: lesson.current,
      words: Object.keys(outcomes.current).length,
      retried: Object.values(outcomes.current).filter((o) => o.lapsed).length,
      ...stats.current,
      xp: gained,
      xpBefore,
      coins: earned,
      bestCombo: bestCombo.current,
      dailyBefore,
    });
    sfx.done();
  };

  const onDone: Done = (correct, extra) => {
    history.current.push(snapshot());
    setCanGoBack(true);
    let q = queue;
    const lexId = lexOf(step);
    if (correct !== null) {
      // XP and combo for every right answer (songs too); a miss just resets the combo
      if (correct) {
        xp.current += step.retry ? XP.retry : XP.firstTry;
        buzz(15);
        setCombo((c) => {
          const n = c + 1;
          bestCombo.current = Math.max(bestCombo.current, n);
          return n;
        });
      } else setCombo(0);
    }
    if (correct !== null && SCORED.has(step.kind)) {
      // (combination sentences have no single word to schedule, but are scored and retried)
      const o = lexId ? (outcomes.current[lexId] ??= { lapsed: false, ratings: [] }) : null;
      if (!step.retry) {
        recent.current.push(correct);
        stats.current.scored++;
        if (correct) stats.current.firstTry++;
      }
      if (o && correct && !step.retry) o.ratings.push(ratingFromLatency(step.kind, Date.now() - shownAt.current));
      if (!correct) {
        if (o) o.lapsed = true;
        // sticky buffer: comes back a few items later, in a different format, at most once
        // per session (a second miss is left to the long-term scheduler, no endless loops)
        if (!step.retry) {
          q = insertRetry(queue, i, mutateForRetry(pack, step, Math.random, unitId, new Set([...base.current.introduced, ...queue.flatMap((x) => (x.kind === 'prime' ? x.lexIds : []))])));
          setQueue(q);
        }
      }
    }
    if (step.kind === 'fluency') {
      const pts = extra?.sprintPoints ?? 0;
      xp.current += pts * 3;
      coins.current += pts;
      sprintBest.current = Math.max(sprintBest.current ?? 0, pts);
    }
    if (step.kind === 'dialogue') {
      dialoguesDone.current.push(step.dialogueId ?? `${step.unitId}:capstone`);
      xp.current += XP.dialogue;
      coins.current += COINS.dialogue;
    }
    if (i + 1 >= q.length) return finish(q);
    shownAt.current = Date.now();
    setI(i + 1);
  };

  if (summary) {
    const pct = summary.scored ? Math.round((summary.firstTry / summary.scored) * 100) : null;
    const isSong = !!pack.units.find((u) => u.id === unitId)?.song;
    return (
      <div className="screen summary">
        <div className="summary-card">
          <div className="big-emoji" aria-hidden="true">
            {isSong ? '🎵' : '🌱'}
          </div>
          <h2>{isSong ? 'You learnt a song!' : 'Session done'}</h2>
          {!isSong && summary.words > 0 && (
            <p>
              You practised <strong>{summary.words}</strong> {summary.words === 1 ? 'word' : 'words'}.
              {pct !== null && <> {pct}% right on the first try.</>}
            </p>
          )}
          {summary.retried > 0 && (
            <p className="muted">
              {summary.retried} word{summary.retried > 1 ? 's' : ''} needed a second look. They'll come back sooner. That's how they stick.
            </p>
          )}
          {pct !== null && pct > 95 && <p className="muted">That was easy. Next time the exercises get a bit harder.</p>}
          <div className="rewards">
            <span className="reward">⭐ +<CountUp to={summary.xp} /> XP</span>
            <span className="reward">🪙 +<CountUp to={summary.coins} /></span>
            {summary.bestCombo >= 3 && <span className="reward">🔥 {summary.bestCombo} in a row</span>}
          </div>
          <XpGain before={summary.xpBefore} gained={summary.xp} />
          <DailyGoalLine before={summary.dailyBefore} gained={summary.xp} />
          {practice ? (
            <button type="button" className="primary" onClick={onExit}>
              Back to practice
            </button>
          ) : summary.lesson.complete ? (
            <div className="unit-complete">
              <h3>🎉 Unit complete: {unit.title}</h3>
              {unit.can_do && <p>Now you can: {unit.can_do}</p>}
              {onNextUnit && (
                <button type="button" className="primary" onClick={onNextUnit}>
                  Next unit →
                </button>
              )}
            </div>
          ) : (
            <div className="unit-next">
              <p className="muted">
                Lesson {summary.lessonDone} of {summary.lesson.total} done. Lesson {summary.lesson.current} brings the next words
                {summary.lesson.current === summary.lesson.total && unit.dialogue ? ' and the conversation' : ''}.
              </p>
              <button type="button" className="primary" onClick={onNextLesson}>
                Next lesson →
              </button>
            </div>
          )}
          {!practice && (
            <button type="button" className={summary.lesson.complete && onNextUnit ? '' : 'secondary'} onClick={onExit}>
              Back home
            </button>
          )}
        </div>
      </div>
    );
  }

  const progressPct = Math.round((i / queue.length) * 100);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const props = { step, onDone } as any;
  const sentence = step.kind === 'tiles' && (lexMap(pack).get(step.lexId)?.pos === 'phrase' || false);
  return (
    <Ctx.Provider value={ctx}>
      <div className="screen session">
        <header className="session-head">
          <button type="button" className="icon-btn" onClick={goBack} disabled={!canGoBack} aria-label="Go back one step" title="Go back one step">
            ↶
          </button>
          <button type="button" className="icon-btn" onClick={leave} aria-label="Leave session (your progress is saved)" title="Leave (progress is saved)">
            ✕
          </button>
          <div className="session-bar">
            <span className="lesson-of">
              {practice ? practice.title : <>Lesson {lesson.current} of {lesson.total} · {unit.title}</>}
            </span>
            <div className="bar" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
              <div style={{ width: `${progressPct}%` }} />
            </div>
          </div>
          {combo >= 3 && (
            <span className="combo" key={combo} aria-label={`${combo} in a row`}>
              🔥 {combo}
            </span>
          )}
        </header>
        <main key={step.key}>
          <Badge kind={sentence ? 'sentence' : step.kind} retry={step.retry} hard={hard} />
          {step.kind === 'prime' && <Prime {...props} />}
          {step.kind === 'listen_pick' && <ListenPick {...props} />}
          {step.kind === 'structured' && <Structured {...props} />}
          {step.kind === 'rule' && <Rule {...props} />}
          {step.kind === 'minimal_pair' && <MinimalPair {...props} />}
          {step.kind === 'tiles' && <Tiles {...props} />}
          {step.kind === 'cloze' && <Cloze {...props} />}
          {step.kind === 'article' && <Article {...props} />}
          {(step.kind === 'speak' || step.kind === 'transform') && <Speak {...props} />}
          {step.kind === 'story' && <Story {...props} />}
          {step.kind === 'story_q' && <StoryQuestion {...props} />}
          {step.kind === 'free_talk' && <FreeTalk {...props} />}
          {step.kind === 'dialogue' && <Dialogue {...props} />}
          {step.kind === 'song_line' && <SongLine {...props} />}
          {step.kind === 'song_full' && <SongFull {...props} />}
          {step.kind === 'fluency' && <Fluency {...props} />}
          {step.kind === 'read' && <ReadIt {...props} />}
          {step.kind === 'combo_listen' && <ComboListen {...props} />}
          {step.kind === 'combo_build' && <ComboBuild {...props} />}
          {step.kind === 'match_pairs' && <MatchPairs {...props} />}
          {step.kind === 'word_order' && <WordOrder {...props} />}
        </main>
      </div>
    </Ctx.Provider>
  );
}

/** A number that counts up to its value (about ¾ s); shown at once with reduced motion. */
function CountUp({ to }: { to: number }) {
  const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [n, setN] = useState(reduce ? to : 0);
  useEffect(() => {
    if (reduce) return setN(to);
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 750);
      setN(Math.round(to * (1 - (1 - k) ** 3)));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, reduce]);
  return <>{n}</>;
}

function XpGain({ before, gained }: { before: number; gained: number }) {
  const after = levelOf(before + gained);
  const leveledUp = after.level > levelOf(before).level;
  return (
    <div className="xp-gain">
      <div className="xp-head">
        <strong>Level {after.level}</strong>
        <span className="muted">{leveledUp ? '🎉 level up!' : `${after.into} / ${after.per} XP`}</span>
      </div>
      <div className="xp-bar" aria-hidden="true">
        <div style={{ width: `${(after.into / after.per) * 100}%` }} />
      </div>
    </div>
  );
}

function DailyGoalLine({ before, gained }: { before: number; gained: number }) {
  const GOAL = DAILY_GOAL;
  const now = before + gained;
  if (before >= GOAL) return <p className="muted small">Daily goal already reached today. Everything extra is a bonus.</p>;
  if (now >= GOAL) return <p className="goal-hit">🎯 Daily goal reached!</p>;
  return <p className="muted small">Daily goal: {now} / {GOAL} XP</p>;
}
