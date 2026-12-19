import { audioId, isScriptUnit, lexMap, sayOf, singlePicture } from '../content/index';
import { VisualContent } from './pics';
import { lessonInfo } from '../engine/progress';
import { Ctx, useApp } from '../ctx';
import { hookFor, Phonetic, ScriptText, SpeakerButton, useText } from './common';
import { OrderPicture } from './Games';
import { wordOrderCombos } from '../engine/session';

/**
 * The first page of a unit: what you'll be able to do, and every word and phrase it teaches
 * (picture, text, English, sound). Conversations only use these and earlier words.
 */
type Props = { unitId: string; onStart: () => void; onBack: () => void };
export function UnitIntro(props: Props) {
  const app = useApp();
  // the bonus script course shows the script itself
  if (isScriptUnit(app.pack, props.unitId))
    return (
      <Ctx.Provider value={{ ...app, script: app.pack.script_metadata.primary_script }}>
        <IntroPage {...props} />
      </Ctx.Provider>
    );
  return <IntroPage {...props} />;
}

function IntroPage({ unitId, onStart, onBack }: Props) {
  const { pack, progress, script, settings } = useApp();
  const t = useText();
  const unit = pack.units.find((u) => u.id === unitId)!;
  const course = pack.courses.find((c) => c.unit_ids.includes(unitId));
  const lex = lexMap(pack);
  const known = new Set(progress.introduced);
  const li = lessonInfo(unit, progress);
  const items = unit.lexicon_ids.map((id) => lex.get(id)!).filter(Boolean);
  // word-order pictures already seen in a lesson (every word met), to look at again
  const orderable = wordOrderCombos(pack, unit, known);
  const canDo = unit.can_do ?? unit.about ?? course?.tagline;
  return (
    <div className="screen unit-intro">
      <header className="intro-head">
        <button type="button" className="icon-btn" onClick={onBack} aria-label="Back home">
          ←
        </button>
        <span className="muted small">{course?.title}</span>
      </header>
      <div className="intro-title">
        <span className="intro-visual" aria-hidden="true">
          {unit.visual}
        </span>
        <h2>{unit.title}</h2>
      </div>
      {canDo && (
        <p className="can-do">
          <strong>You’ll be able to:</strong> {canDo}
        </p>
      )}
      {items.length > 0 && (
        <>
          <h3 className="intro-sub">
            In this unit · {items.length} {items.length === 1 ? 'word' : 'words and phrases'}
          </h3>
          <ul className="intro-words">
            {items.map((l) => {
              const f = l.forms[0];
              const pic = singlePicture(l);
              return (
                <li key={l.id} className={known.has(l.id) ? 'met' : ''}>
                  <span className="intro-pic" aria-hidden="true">
                    {pic ? <VisualContent v={pic} /> : '💬'}
                  </span>
                  <span className="intro-text">
                    <ScriptText script={script}>{t(f)}</ScriptText>
                    <Phonetic form={f} />
                    <span className="intro-en">{f.en}</span>
                    {hookFor(l, settings.hooks) && <span className="intro-hook">💡 {hookFor(l, settings.hooks)}</span>}
                  </span>
                  {known.has(l.id) && (
                    <span className="intro-met" aria-label="already met">
                      ✓
                    </span>
                  )}
                  <SpeakerButton audioId={audioId(l.id, f.tag)} text={sayOf(f)} label={`Listen: ${f.en}`} />
                </li>
              );
            })}
          </ul>
          <p className="muted small">The conversations in this unit only use these words and ones you’ve learnt before.</p>
        </>
      )}
      {orderable.length > 0 && (
        <details className="intro-order">
          <summary>How the words move ({orderable.length})</summary>
          {orderable.map((i) => (
            <OrderPicture key={i} pack={pack} unitId={unit.id} combo={i} />
          ))}
        </details>
      )}
      <div className="intro-start">
        <span className="muted">
          {li.complete ? `All ${li.total} lessons done. Practise again any time.` : `Lesson ${li.current} of ${li.total}`}
        </span>
        <button type="button" className="primary" onClick={onStart}>
          {li.complete ? 'Practise' : li.current > 1 || items.some((l) => known.has(l.id)) ? 'Continue lesson' : 'Start lesson'} →
        </button>
      </div>
    </div>
  );
}
