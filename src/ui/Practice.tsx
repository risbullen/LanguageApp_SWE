import { useMemo, useState } from 'react';
import { audioId, lexMap, sayOf } from '../content/index';
import { useApp } from '../ctx';
import { buildPractice, dueWords, finishedTalks, mistakeWords, PRACTICE_MAX, rushPool, soundPairSteps, strength, talkStep, unitOfWord, type Strength } from '../engine/practice';
import { matchPairs, type Step } from '../engine/session';
import { saveProgress } from '../engine/store';
import { useBack } from './back';
import { English, ScriptText, SpeakerButton, useText } from './common';
import { MatchBoard, WordRush } from './Games';

export type PracticeRun = { title: string; steps: Step[] };

const shuffle = <T,>(a: T[]): T[] => [...a].sort(() => Math.random() - 0.5);

/**
 * The Practice tab: everything here uses only words the learner has already met.
 * Review and mistakes run as short sessions (they update the memory schedule); games are just play.
 */
export function Practice({ onRun }: { onRun: (run: PracticeRun) => void }) {
  const { pack, progress, setProgress } = useApp();
  const [view, setView] = useState<'hub' | 'bank' | 'match' | 'rush'>('hub');
  useBack(view !== 'hub', () => setView('hub'));

  const due = useMemo(() => dueWords(pack, progress), [pack, progress]);
  const mistakes = useMemo(() => mistakeWords(pack, progress), [pack, progress]);
  const talks = useMemo(() => finishedTalks(pack, progress), [pack, progress]);
  const pool = useMemo(() => rushPool(pack, progress), [pack, progress]);
  const pairs = useMemo(() => soundPairSteps(pack, progress), [pack, progress]);
  const met = progress.introduced.filter((id) => pack.lexicon.some((l) => l.id === id));

  const run = (title: string, steps: Step[]) => steps.length && onRun({ title, steps });
  const n = (k: number, w = 'word') => `${k} ${w}${k === 1 ? '' : 's'}`;

  if (view === 'bank') return <WordBank onBack={() => setView('hub')} />;
  if (view === 'match') return <MatchGame onBack={() => setView('hub')} />;
  if (view === 'rush')
    return (
      <div className="screen practice">
        <button type="button" className="link-btn" onClick={() => setView('hub')}>
          ← Practice
        </button>
        <h2>⚡ Word rush</h2>
        <WordRush
          pool={pool}
          best={progress.rushBest ?? 0}
          onEnd={(score) => {
            if (score <= (progress.rushBest ?? 0)) return;
            const next = { ...progress, rushBest: score };
            saveProgress(pack.pack_id, next);
            setProgress(next);
          }}
        />
        <button type="button" className="secondary" onClick={() => setView('hub')}>
          Done
        </button>
      </div>
    );

  if (!met.length)
    return (
      <div className="screen practice">
        <h2>🎯 Practice</h2>
        <p className="hint">Practice fills up with the words you meet. Start the first lesson on the Learn tab.</p>
      </div>
    );

  return (
    <div className="screen practice">
      <h2>🎯 Practice</h2>
      <p className="muted">Only words you have already met. A few minutes at a time.</p>

      <section className="practice-card review">
        <div>
          <strong>Today’s review</strong>
          <span className="muted small">{due.length ? `${n(due.length)} ready to refresh` : 'Nothing due. Words come back when it’s time.'}</span>
        </div>
        {due.length ? (
          <button type="button" className="primary" onClick={() => run('Today’s review', buildPractice(pack, progress, due))}>
            Review {Math.min(due.length, PRACTICE_MAX)}
          </button>
        ) : (
          <button type="button" className="secondary" onClick={() => run('Free practice', buildPractice(pack, progress, shuffle(met)))}>
            Practise anyway
          </button>
        )}
      </section>

      <section className="practice-card">
        <div>
          <strong>Your mistakes</strong>
          <span className="muted small">
            {mistakes.length ? `${n(mistakes.length)} missed in the last 30 days` : 'No slips lately. Missed words land here.'}
          </span>
        </div>
        {mistakes.length > 0 && (
          <button type="button" className="primary" onClick={() => run('Your mistakes', buildPractice(pack, progress, mistakes))}>
            Fix {Math.min(mistakes.length, PRACTICE_MAX)}
          </button>
        )}
      </section>

      <h3>Games</h3>
      <div className="game-grid">
        <button type="button" className="game-tile" onClick={() => setView('match')} disabled={met.length < 4}>
          <span aria-hidden="true">🧩</span>
          <strong>Match pairs</strong>
          <span className="muted small">word ↔ meaning</span>
        </button>
        <button type="button" className="game-tile" onClick={() => setView('rush')} disabled={pool.length < 4}>
          <span aria-hidden="true">⚡</span>
          <strong>Word rush</strong>
          <span className="muted small">{progress.rushBest ? `best ${progress.rushBest}` : '45 seconds'}</span>
        </button>
        {pairs.length > 0 && (
          <button type="button" className="game-tile" onClick={() => run('Sound pairs', soundPairSteps(pack, progress))}>
            <span aria-hidden="true">👂</span>
            <strong>Sound pairs</strong>
            <span className="muted small">hear the difference</span>
          </button>
        )}
        <button type="button" className="game-tile" onClick={() => setView('bank')}>
          <span aria-hidden="true">📚</span>
          <strong>Word bank</strong>
          <span className="muted small">{n(met.length)}</span>
        </button>
      </div>

      {talks.length > 0 && (
        <>
          <h3>Talk again</h3>
          <ul className="talk-list">
            {talks.map((t) => (
              <li key={t.dialogueId ?? t.unitId}>
                <button type="button" onClick={() => run(t.title, [talkStep(t)])}>
                  <span aria-hidden="true">💬</span> {t.title}
                  <span className="muted small">{t.lines} lines</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function MatchGame({ onBack }: { onBack: () => void }) {
  const { pack, progress } = useApp();
  const [round, setRound] = useState(0);
  const [result, setResult] = useState<number | null>(null);
  const board = useMemo(() => {
    const known = new Set(progress.introduced);
    const start = unitOfWord(pack, shuffle(progress.introduced)[0]);
    const m = start && matchPairs(pack, start, known, Math.random, [], 5);
    return m && m.kind === 'match_pairs' ? m.lexIds : null;
  }, [pack, progress, round]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="screen practice">
      <button type="button" className="link-btn" onClick={onBack}>
        ← Practice
      </button>
      <h2>🧩 Match pairs</h2>
      {board ? <MatchBoard key={round} lexIds={board} onFinish={setResult} /> : <p className="hint">Meet a few more words first.</p>}
      {result !== null && (
        <>
          <div className="reveal good" role="status">
            <div className="reveal-head">{result === 0 ? 'All pairs, no slips!' : `All matched (${result} ${result === 1 ? 'slip' : 'slips'})`}</div>
          </div>
          <button
            type="button"
            className="primary"
            onClick={() => {
              setResult(null);
              setRound((r) => r + 1);
            }}
          >
            Another board
          </button>
        </>
      )}
    </div>
  );
}

const FILTERS: [Strength | 'all', string][] = [
  ['all', 'All'],
  ['new', 'New'],
  ['shaky', 'Shaky'],
  ['solid', 'Solid'],
];

/** Every word met, by unit; tap to hear it. */
function WordBank({ onBack }: { onBack: () => void }) {
  const { pack, progress, script } = useApp();
  const lex = useMemo(() => lexMap(pack), [pack]);
  const t = useText();
  const [filter, setFilter] = useState<Strength | 'all'>('all');
  const lapsed = new Set(mistakeWords(pack, progress));
  const met = new Set(progress.introduced);
  const groups = pack.units
    .map((u) => ({
      u,
      words: u.lexicon_ids
        .filter((id) => met.has(id) && lex.has(id))
        .map((id) => ({ id, s: strength(progress.cards[id], lapsed.has(id)) }))
        .filter((w) => filter === 'all' || w.s === filter),
    }))
    .filter((g) => g.words.length);
  return (
    <div className="screen practice word-bank">
      <button type="button" className="link-btn" onClick={onBack}>
        ← Practice
      </button>
      <h2>📚 Word bank</h2>
      <div className="chips" role="group" aria-label="Show">
        {FILTERS.map(([k, label]) => (
          <button type="button" key={k} className={`chip ${filter === k ? 'on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>
            {label}
          </button>
        ))}
      </div>
      {!groups.length && <p className="hint">No words here yet.</p>}
      {groups.map(({ u, words }) => (
        <section key={u.id} className="bank-unit">
          <h3>
            {u.title}
          </h3>
          <ul>
            {words.map(({ id, s }) => {
              const f = lex.get(id)!.forms[0];
              return (
                <li key={id} className="bank-word">
                  <SpeakerButton audioId={audioId(id, f.tag)} text={sayOf(f)} />
                  <div className="bank-text">
                    <ScriptText script={script}>{t(f)}</ScriptText>
                    <English text={f.en} />
                  </div>
                  <span className={`strength ${s}`}>{s}</span>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
