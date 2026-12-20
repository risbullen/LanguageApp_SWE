import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { audioId, lexMap, phoneticFirst, sayOf } from '../content/index';
import type { Pack } from '../content/schema';
import type { Step } from '../engine/session';
import { useApp } from '../ctx';
import { sfx } from '../audio/sfx';
import { Continue, Cue, English, Phonetic, ScriptText, SpeakerButton, usePlayer, useText } from './common';
import type { Done } from './exercises';
import { rushRound } from '../engine/practice';

type P<K extends Step['kind']> = { step: Extract<Step, { kind: K }>; onDone: Done };

function shuffled<T>(a: T[]): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* ───────────── Match pairs: tap a word, then its meaning ───────────── */

/**
 * The board on its own (used in lessons and in the Practice hub).
 * `onFinish(mistakes)` runs once every pair is matched.
 */
export function MatchBoard({ lexIds, onFinish }: { lexIds: string[]; onFinish: (mistakes: number) => void }) {
  const { pack, script } = useApp();
  const lex = useMemo(() => lexMap(pack), [pack]);
  const t = useText();
  const { play } = usePlayer();
  const words = useMemo(() => shuffled(lexIds), [lexIds]);
  const meanings = useMemo(() => shuffled(lexIds), [lexIds]);
  const [word, setWord] = useState<string | null>(null);
  const [meaning, setMeaning] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [miss, setMiss] = useState<[string, string] | null>(null);
  const mistakes = useRef(0);

  // a word and a meaning are both chosen: check them
  useEffect(() => {
    if (!word || !meaning) return;
    if (word === meaning) {
      sfx.correct();
      const next = [...matched, word];
      setMatched(next);
      setWord(null);
      setMeaning(null);
      if (next.length === lexIds.length) setTimeout(() => onFinish(mistakes.current), 350);
    } else {
      mistakes.current++;
      setMiss([word, meaning]);
      const tm = setTimeout(() => {
        setMiss(null);
        setWord(null);
        setMeaning(null);
      }, 550);
      return () => clearTimeout(tm);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word, meaning]);

  // drag and drop: press an item, drag it onto its partner in the other column (tapping still works)
  const drag = useRef<{ id: string; side: 'w' | 'm'; x0: number; y0: number; moved: boolean } | null>(null);
  const [ghost, setGhost] = useState<{ label: ReactNode; x: number; y: number } | null>(null);
  const justDragged = useRef(false);
  const dragProps = (id: string, side: 'w' | 'm', label: () => ReactNode) => ({
    'data-match-id': id,
    'data-match-side': side,
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (matched.includes(id) || miss) return;
      drag.current = { id, side, x0: e.clientX, y0: e.clientY, moved: false };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = drag.current;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return;
      if (!d.moved) {
        d.moved = true;
        if (side === 'w') {
          setWord(id);
          const f = lex.get(id)!.forms[0];
          play(audioId(id, f.tag), sayOf(f));
        } else setMeaning(id);
      }
      setGhost({ label: label(), x: e.clientX, y: e.clientY });
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      const d = drag.current;
      drag.current = null;
      setGhost(null);
      if (!d?.moved) return; // a plain tap: onClick handles it
      justDragged.current = true;
      const hit = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-match-id]');
      const other = hit?.dataset.matchSide && hit.dataset.matchSide !== d.side ? hit.dataset.matchId! : null;
      if (!other || matched.includes(other)) {
        // dropped nowhere: put it back
        if (d.side === 'w') setWord(null);
        else setMeaning(null);
        return;
      }
      if (d.side === 'w') setMeaning(other);
      else setWord(other);
    },
    onPointerCancel: () => {
      drag.current = null;
      setGhost(null);
    },
  });
  // the click that follows a drag is not a tap
  const tapOk = () => {
    if (!justDragged.current) return true;
    justDragged.current = false;
    return false;
  };

  const cls = (id: string, side: 'w' | 'm') => {
    const chosen = side === 'w' ? word === id : meaning === id;
    const missed = miss && (side === 'w' ? miss[0] === id : miss[1] === id);
    return `match-item ${matched.includes(id) ? 'matched' : ''} ${chosen ? 'chosen' : ''} ${missed ? 'miss' : ''}`;
  };

  return (
    <div className="match-board" role="group" aria-label="Match the pairs">
      <div className="match-col">
        {words.map((id) => {
          const f = lex.get(id)!.forms[0];
          return (
            <button
              type="button"
              key={id}
              className={cls(id, 'w')}
              disabled={matched.includes(id) || !!miss}
              {...dragProps(id, 'w', () => <ScriptText script={script}>{t(f)}</ScriptText>)}
              onClick={() => {
                if (!tapOk()) return;
                setWord(id);
                play(audioId(id, f.tag), sayOf(f));
              }}
            >
              <ScriptText script={script}>{t(f)}</ScriptText>
            </button>
          );
        })}
      </div>
      <div className="match-col">
        {meanings.map((id) => (
          <button
            type="button"
            key={id}
            className={cls(id, 'm')}
            disabled={matched.includes(id) || !!miss}
            {...dragProps(id, 'm', () => <Cue lex={lex.get(id)!} size="md" />)}
            onClick={() => tapOk() && setMeaning(id)}
          >
            <Cue lex={lex.get(id)!} size="md" />
          </button>
        ))}
      </div>
      {ghost &&
        createPortal(
          <div className="match-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">
            {ghost.label}
          </div>,
          document.body,
        )}
    </div>
  );
}

export function MatchPairs({ step, onDone }: P<'match_pairs'>) {
  const [mistakes, setMistakes] = useState<number | null>(null);
  useEffect(() => {
    if (mistakes === 0) sfx.correct();
  }, [mistakes]);
  return (
    <div className="exercise">
      <p className="instruction">Match the pairs: tap a word, then what it means, or drag one onto the other.</p>
      <MatchBoard lexIds={step.lexIds} onFinish={setMistakes} />
      {mistakes !== null && (
        <>
          <div className="reveal good" role="status">
            <div className="reveal-head">{mistakes === 0 ? 'All pairs, no slips!' : `All matched (${mistakes} ${mistakes === 1 ? 'slip' : 'slips'})`}</div>
          </div>
          {/* a clean board counts toward the combo; slips are fine, just not a streak */}
          <Continue onClick={() => onDone(mistakes === 0 ? true : null)} tone="good" />
        </>
      )}
    </div>
  );
}

/* ───────────── Word order: how the words move ───────────── */

const strip = (s: string) => s.replace(/[!?.,…¡¿;:"“”«»।॥]/g, '').trim();

/**
 * The hand-checked phonetic spelling of each chunk, cut from the sentence's own spelling when its
 * word count matches the chunks' (otherwise each chunk is spelled by rule in ScriptText).
 */
function chunkPhonetics(pairs: [string, string][], phonetic?: string): (string | undefined)[] {
  if (!phonetic) return pairs.map(() => undefined);
  const ph = strip(phonetic).split(/\s+/).filter(Boolean);
  const counts = pairs.map(([t]) => strip(t).split(/\s+/).filter(Boolean).length);
  if (counts.reduce((a, b) => a + b, 0) !== ph.length) return pairs.map(() => undefined);
  let at = 0;
  return counts.map((n) => ph.slice(at, (at += n)).join(' '));
}

export function OrderPicture({ pack, unitId, combo }: { pack: Pack; unitId: string; combo: number }) {
  const { script, settings } = useApp();
  const c = pack.units.find((u) => u.id === unitId)!.combos[combo];
  const g = c.gloss!;
  const ph = phoneticFirst(pack, script) ? chunkPhonetics(g.pairs, c.alt?.Phonetic) : g.pairs.map(() => undefined);
  const box = useRef<HTMLDivElement>(null);
  const top = useRef<(HTMLButtonElement | null)[]>([]);
  const bottom = useRef<(HTMLButtonElement | null)[]>([]);
  const [lines, setLines] = useState<{ x1: number; y1: number; x2: number; y2: number; moved: boolean }[]>([]);
  const [focus, setFocus] = useState<number | null>(null);

  useLayoutEffect(() => {
    const measure = () => {
      const b = box.current?.getBoundingClientRect();
      if (!b) return;
      setLines(
        g.pairs.map((_, k) => {
          const e = top.current[g.en_order.indexOf(k)]?.getBoundingClientRect();
          const t = bottom.current[k]?.getBoundingClientRect();
          if (!e || !t) return { x1: 0, y1: 0, x2: 0, y2: 0, moved: false };
          return { x1: e.left + e.width / 2 - b.left, y1: e.bottom - b.top, x2: t.left + t.width / 2 - b.left, y2: t.top - b.top, moved: g.en_order.indexOf(k) !== k };
        }),
      );
    };
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (ro && box.current) ro.observe(box.current);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [g, script]);

  return (
    <div className="word-order" ref={box}>
      <div className="wo-row wo-en" lang="en">
        {g.en_order.map((k, pos) => (
          <button type="button" key={k} ref={(el) => (top.current[pos] = el)} className={`wo-chip ${focus === k ? 'on' : ''}`} onClick={() => setFocus(focus === k ? null : k)}>
            {g.pairs[k][1]}
          </button>
        ))}
      </div>
      <svg className="wo-lines" aria-hidden="true">
        {lines.map((l, k) => (
          <path
            key={k}
            d={`M${l.x1},${l.y1 + 2} C${l.x1},${(l.y1 + l.y2) / 2} ${l.x2},${(l.y1 + l.y2) / 2} ${l.x2},${l.y2 - 2}`}
            className={`${l.moved ? 'moved' : ''} ${focus === k ? 'on' : ''}`}
            style={{ animationDelay: `${k * 0.18}s` }}
            pathLength={1}
          />
        ))}
      </svg>
      <div className="wo-row wo-target">
        {g.pairs.map(([text], k) => (
          <button type="button" key={k} ref={(el) => (bottom.current[k] = el)} className={`wo-chip target ${focus === k ? 'on' : ''}`} onClick={() => setFocus(focus === k ? null : k)}>
            {ph[k] ? (
              <span className="script-text ph-first" data-script="Latin" lang="en">
                <span className="ph-main">{ph[k]}</span>
                {settings.gurmukhi !== false && (
                  <small className="script-under" lang="pa-Guru" data-script={pack.script_metadata.primary_script}>
                    {text}
                  </small>
                )}
              </span>
            ) : (
              <ScriptText script={script}>{text}</ScriptText>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

export function WordOrder({ step, onDone }: P<'word_order'>) {
  const { pack, script } = useApp();
  const t = useText();
  const c = pack.units.find((u) => u.id === step.unitId)!.combos[step.combo];
  return (
    <div className="exercise">
      <p className="instruction">See how the words move. Tap a word to find its partner.</p>
      <OrderPicture pack={pack} unitId={step.unitId} combo={step.combo} />
      <div className="center wo-sentence">
        <ScriptText script={script}>{t(c)}</ScriptText>
        <SpeakerButton audioId={`combo.${step.unitId}.${step.combo}`} text={c.text} auto />
      </div>
      <Phonetic form={c} />
      <English text={c.en} />
      <Continue onClick={() => onDone(null)} />
    </div>
  );
}

/* ───────────── Word rush (Practice hub): hear a word, tap its picture, 45 seconds ───────────── */

export const RUSH_SECONDS = 45;

export function WordRush({ pool, best, onEnd }: { pool: string[]; best: number; onEnd: (score: number) => void }) {
  const { pack, script } = useApp();
  const lex = useMemo(() => lexMap(pack), [pack]);
  const t = useText();
  const { play } = usePlayer();
  const [round, setRound] = useState(() => rushRound(pool, Math.random));
  const [score, setScore] = useState(0);
  const [left, setLeft] = useState(RUSH_SECONDS);
  const [picked, setPicked] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const scoreRef = useRef(0);

  const say = (id: string) => {
    const f = lex.get(id)!.forms[0];
    void play(audioId(id, f.tag), sayOf(f));
  };
  // every new word is said by itself
  useEffect(() => {
    if (round && !over) say(round.answer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);
  useEffect(() => {
    if (over) return;
    const tm = setInterval(() => setLeft((s) => s - 1), 1000);
    return () => clearInterval(tm);
  }, [over]);
  useEffect(() => {
    if (left <= 0 && !over) {
      setOver(true);
      sfx.done();
      onEnd(scoreRef.current);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [left]);

  if (!round) return <p className="hint">Word rush needs four words you have met. Do a lesson or two first.</p>;

  const choose = (id: string) => {
    if (picked || over) return;
    setPicked(id);
    const right = id === round.answer;
    if (right) {
      sfx.correct();
      scoreRef.current++;
      setScore(scoreRef.current);
    }
    // a right answer moves on quickly, a wrong one shows the right picture a moment longer
    setTimeout(
      () => {
        setPicked(null);
        setRound(rushRound(pool, Math.random, round.answer));
      },
      right ? 350 : 1100,
    );
  };

  const f = lex.get(round.answer)!.forms[0];
  return (
    <div className="exercise rush">
      <div className="rush-head">
        <span className="rush-score" aria-live="polite">
          ⚡ {score}
        </span>
        <div className="rush-clock" role="timer" aria-label={`${Math.max(0, left)} seconds left`}>
          <div style={{ width: `${(Math.max(0, left) / RUSH_SECONDS) * 100}%` }} />
        </div>
        <span className="muted small">best {Math.max(best, over ? score : 0)}</span>
      </div>
      {over ? (
        <div className="reveal good" role="status">
          <div className="reveal-head">
            {score > best ? `New best: ${score}!` : `${score} ${score === 1 ? 'word' : 'words'} in ${RUSH_SECONDS} seconds`}
          </div>
        </div>
      ) : (
        <>
          <p className="instruction">Tap the picture for the word you hear.</p>
          <button type="button" className="rush-say" onClick={() => say(round.answer)} aria-label="Say it again">
            🔊
            {picked && (
              <ScriptText script={script}>
                {t(f)}
              </ScriptText>
            )}
          </button>
          <div className="rush-grid" key={round.answer}>
            {round.options.map((id) => (
              <button
                type="button"
                key={id}
                className={`rush-opt ${picked && id === round.answer ? 'right' : ''} ${picked === id && id !== round.answer ? 'wrong' : ''}`}
                onClick={() => choose(id)}
                aria-label={lex.get(id)!.forms[0].en ?? id}
              >
                <Cue lex={lex.get(id)!} size="md" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
