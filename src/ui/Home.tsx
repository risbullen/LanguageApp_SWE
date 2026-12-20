import type { Course } from '../content/schema';
import { DAILY_GOAL, levelOf, todayXp } from '../engine/store';
import { courseProgress, lessonInfo, unitProgress } from '../engine/progress';
import { useApp } from '../ctx';
import { isScriptUnit, lexMap, phoneticFirst, phoneticOf } from '../content/index';
import { useText } from './common';
import { versionLabel } from '../version';
import { useState } from 'react';
import { useAuth } from '../services/auth';
import { canAccessUnit } from '../engine/entitlements';
import { appConfig } from '../config/app';
import { UpgradeModal } from './Upgrade';

const LEVEL_LABEL: Record<Course['level'], string> = {
  A0: 'A0 · Script',
  A1: 'Phase 1 · Survival',
  A2: 'Phase 2 · Daily life',
  B1: 'Phase 3 · Stories',
  B2: 'Phase 4 · News & culture',
  C1: 'C1 · Nuance',
  extra: 'Extra practice',
  mini: 'Mini-course',
};

function Ring({ value, size = 76, children }: { value: number; size?: number; children: React.ReactNode }) {
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-fg" strokeDasharray={c} strokeDashoffset={c * (1 - value)} />
      </svg>
      <span className="ring-inner">{children}</span>
    </span>
  );
}

export function Home({ onStart, onShop }: { onStart: (unitId: string) => void; onShop: () => void }) {
  const { pack, progress, learner, switchLearner, script } = useApp();
  const auth = useAuth();
  const [locked, setLocked] = useState<string | null>(null); // title of the locked unit tapped
  const t = useText();
  const lex = lexMap(pack);
  const lvl = levelOf(progress.xp);
  const today = todayXp(progress);
  const tracks = pack.courses.filter((c) => c.level !== 'mini');
  const minis = pack.courses.filter((c) => c.level === 'mini' && progress.owned.includes(c.id));
  // suggested next unit: the first unfinished one along the tracks, else the one with most to review
  const isPlanned = (id: string) => !!pack.units.find((u) => u.id === id)?.planned;
  const trackUnits = tracks.flatMap((c) => c.unit_ids).filter((id) => !isPlanned(id));
  const prog = new Map(pack.units.map((u) => [u.id, unitProgress(u, progress)]));
  const suggested =
    trackUnits.find((id) => {
      const u = pack.units.find((x) => x.id === id);
      return u && pack.courses.find((c) => c.unit_ids.includes(id))?.level !== 'extra' && !lessonInfo(u, progress).complete;
    }) ??
    [...trackUnits].sort((a, b) => (prog.get(b)?.due ?? 0) - (prog.get(a)?.due ?? 0))[0];

  const unitRow = (uid: string) => {
    const u = pack.units.find((x) => x.id === uid)!;
    if (u.planned)
      return (
        <li key={uid}>
          <div className="unit-row planned" aria-label={`${u.title}: planned, not built yet`}>
            <span className="unit-icon" aria-hidden="true">
              {u.visual}
            </span>
            <span className="unit-text">
              <span className="unit-title">{u.title}</span>
              {u.about && <span className="unit-about">{u.about}</span>}
              <span className="planned-badge">Planned</span>
            </span>
          </div>
        </li>
      );
    const p = prog.get(uid)!;
    const words = u.lexicon_ids
      .map((id) => lex.get(id))
      .filter((l) => l && l.pos !== 'phrase')
      .slice(0, 4)
      .map((l) => (phoneticFirst(pack, script) && !isScriptUnit(pack, uid) ? phoneticOf(pack, l!.forms[0].text) : t(l!.forms[0])));
    const li = lessonInfo(u, progress);
    const status = u.song
      ? p.seen
        ? 'Sing it again'
        : 'Learn the song'
      : !li.complete
        ? p.seen > 0
          ? `Lesson ${li.current} of ${li.total}`
          : `Start · ${li.total} lesson${li.total > 1 ? 's' : ''}`
        : p.due
          ? `✓ Done · ${p.due} to review`
          : '✓ Done · practise again';
    const isNext = uid === suggested;
    const open = canAccessUnit(pack, u, auth);
    return (
      <li key={uid}>
        <button
          type="button"
          className={`unit-row ${isNext ? 'next' : ''} ${p.seen >= 1 ? 'done' : ''} ${open ? '' : 'locked'}`}
          onClick={() => (open ? onStart(uid) : setLocked(u.title))}
          aria-label={open ? undefined : `${u.title}: ${appConfig.subscription.proName}, locked`}
        >
          <span className="unit-icon" aria-hidden="true">
            {u.visual}
          </span>
          <span className="unit-text">
            <span className="unit-title">{u.title}</span>
            {u.about && <span className="unit-about">{u.about}</span>}
            {words.length > 0 && (
              <span className="unit-words">
                {words.join(' · ')}
                {u.lexicon_ids.length > words.length ? ' …' : ''}
              </span>
            )}
            <span className="unit-bar" aria-hidden="true">
              <span className="seen" style={{ width: `${p.seen * 100}%` }} />
              <span className="stable" style={{ width: `${p.stable * 100}%` }} />
            </span>
            {open ? (
              <span className={`unit-status ${isNext ? 'next' : ''}`}>{isNext ? `▶ ${status}` : status}</span>
            ) : (
              <span className="lock-badge">🔒 {appConfig.subscription.proName}</span>
            )}
          </span>
        </button>
      </li>
    );
  };

  return (
    <div className="screen home">
      {locked !== null && <UpgradeModal unitTitle={locked} onClose={() => setLocked(null)} />}
      {!pack.verified_by_native && pack.target_language !== 'sv' && <p className="banner">Demo content, not yet checked by a native speaker.</p>}

      <section className="hero" aria-label="Your progress">
        <div className="hero-top">
          <span className="hero-flag" aria-hidden="true">
            {pack.flag}
          </span>
          <div className="hero-mid">
            <div className="hero-title">{pack.name}</div>
            <div className="hero-pills">
              {learner && (
                <button type="button" className="learner-pill" onClick={switchLearner} aria-label={`Learning as ${learner}. Switch learner`}>
                  👤 {learner}
                </button>
              )}
              <span className="level-pill">Level {lvl.level}</span>
              <button type="button" className="coin-pill" onClick={onShop} aria-label={`${progress.coins} coins. Open the shop`}>
                🪙 {progress.coins}
              </button>
            </div>
          </div>
          <Ring value={Math.min(1, today / DAILY_GOAL)} size={64}>
            <span className="goal-num">{today >= DAILY_GOAL ? '🎯' : today}</span>
          </Ring>
        </div>
        <div className="xp-head">
          <span>XP · daily goal {Math.min(today, DAILY_GOAL)}/{DAILY_GOAL}</span>
          <span>
            {lvl.into} / {lvl.per}
          </span>
        </div>
        <div className="xp-bar" aria-hidden="true">
          <div style={{ width: `${(lvl.into / lvl.per) * 100}%` }} />
        </div>
      </section>

      <Journey />

      {tracks.map((c) => (
        <section key={c.id} className={`track level-${c.level} ${c.coming_soon ? 'soon' : ''}`} aria-label={`${LEVEL_LABEL[c.level]}: ${c.title}`}>
          <header className="track-head">
            <span className="track-level">{c.level}</span>
            <div>
              <div className="track-kind">{LEVEL_LABEL[c.level].split(' · ')[1]}</div>
              <h2>
                {c.emoji} {c.title}
              </h2>
              <p className="muted">{c.coming_soon ? `Coming later. ${c.tagline}` : c.tagline}</p>
              <p className="track-count">
                {c.unit_ids.filter((id) => !isPlanned(id)).length} of {c.unit_ids.length} units ready
              </p>
            </div>
          </header>
          {c.unit_ids.length > 0 && <ol className="unit-list">{c.unit_ids.map(unitRow)}</ol>}
        </section>
      ))}

      <section className="track level-mini" aria-label="Mini-courses">
        <header className="track-head">
          <span className="track-level">🛍️</span>
          <div>
            <div className="track-kind">Extra</div>
            <h2>Mini-courses</h2>
            <p className="muted">{minis.length ? 'Short, fun courses you own.' : 'Short, fun courses: buy them with coins you earn.'}</p>
          </div>
        </header>
        {minis.map((c) => (
          <ol key={c.id} className="unit-list">
            {c.unit_ids.map(unitRow)}
          </ol>
        ))}
        <button type="button" className="secondary shop-link" onClick={onShop}>
          🛍️ {minis.length ? 'More in the shop' : 'Open the shop'}
        </button>
      </section>


      <p className="version">{versionLabel()}</p>
    </div>
  );
}

const STAGES = [
  { level: 'A1', label: 'A1' },
  { level: 'A2', label: 'A2' },
  { level: 'B1', label: 'B1' },
  { level: 'B2', label: 'B2' },
  { level: 'C1', label: 'C1' },
] as const;

/** One bar, five stages (A1 → C1): how far through the whole curriculum you are. */
function Journey() {
  const { pack, progress } = useApp();
  const stages = STAGES.map((s) => {
    const course = pack.courses.find((c) => c.level === s.level);
    return { ...s, course, p: course ? courseProgress(pack, progress, course.id) : null };
  }).filter((s) => s.course);
  if (!stages.length) return null;
  return (
    <section className="journey" aria-label="Your journey">
      <div className="journey-head">
        <span>Your journey</span>
      </div>
      <div className="journey-bar" style={{ gridTemplateColumns: `repeat(${stages.length}, 1fr)` }}>
        {stages.map((s) => (
          <div
            key={s.level}
            className={`journey-seg ${s.course!.coming_soon ? 'soon' : ''}`}
            role="progressbar"
            aria-label={s.course!.coming_soon ? `${s.label}: coming soon` : `${s.label}: ${s.p!.wordsSeen} of ${s.p!.words} words`}
            aria-valuenow={Math.round((s.p?.seen ?? 0) * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <span className="seen" style={{ width: `${(s.p?.seen ?? 0) * 100}%` }} />
            <span className="stable" style={{ width: `${(s.p?.stable ?? 0) * 100}%` }} />
          </div>
        ))}
      </div>
      <div className="journey-labels" style={{ gridTemplateColumns: `repeat(${stages.length}, 1fr)` }}>
        {stages.map((s) => (
          <span key={s.level}>
            <span>
              <span aria-hidden="true">{s.course!.emoji}</span> {s.label}
            </span>
            <small>{s.course!.coming_soon ? 'soon' : `${s.p!.wordsSeen}/${s.p!.words}`}</small>
          </span>
        ))}
      </div>
    </section>
  );
}
