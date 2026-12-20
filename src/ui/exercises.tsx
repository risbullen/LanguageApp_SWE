import { useEffect, useMemo, useState } from 'react';
import type { Lexeme } from '../content/schema';
import { audioId, graphemes, languageName, lexMap, sayOf, singlePicture } from '../content/index';
import type { Step } from '../engine/session';
import { useApp } from '../ctx';
import { sfx } from '../audio/sfx';
import { buildTiles, spells, tilesInOrder } from '../engine/tiles';
import { matchSpeech, passes } from '../engine/match';
import { recognitionSupported, type ListenResult } from '../audio/listen';
import { VisualContent } from './pics';
import { Continue, Cue, Details, DontKnow, English, FaintText, FlagButton, Inflected, MemoryHook, Mixed, Phonetic, PushToTalk, ScriptText, SpeakerButton, useHeardText, usePlayer, useText } from './common';

const IDK = '__idk__';

export type Done = (correct: boolean | null, extra?: { sprintPoints?: number }) => void;
type P<K extends Step['kind']> = { step: Extract<Step, { kind: K }>; onDone: Done };

function useLex() {
  const { pack } = useApp();
  return useMemo(() => lexMap(pack), [pack]);
}

const formOf = (l: Lexeme, tag: string) => l.forms.find((f) => f.tag === tag) ?? l.forms[0];

/** Shown after every scored answer: the correct form, heard again (immediate recast). */
function Reveal({ lex, tag, correct, onDone, extra }: { lex: Lexeme; tag: string; correct: boolean; onDone: Done; extra?: React.ReactNode }) {
  const { pack, script } = useApp();
  const t = useText();
  const f = formOf(lex, tag);
  const pic = singlePicture(lex);
  useEffect(() => {
    if (correct) sfx.correct();
  }, [correct]);
  return (
    <>
      <div className={`reveal ${correct ? 'good' : 'fix'}`} role="status">
        <div className="reveal-head">{correct ? 'Yes!' : 'This one:'}</div>
        <div className="reveal-body">
          {pic && (
            <span className="reveal-visual" aria-hidden="true">
              <VisualContent v={pic} />
            </span>
          )}
          <Inflected text={t(f)} stem={script === pack.script_metadata.primary_script && f !== lex.forms[0] ? f.stem : undefined} script={script} />
          <SpeakerButton audioId={audioId(lex.id, tag)} text={sayOf(f)} auto />
        </div>
        <Phonetic form={f} />
        {f.spoken && <p className="spoken-form">🗣️ Casual: {f.spoken}</p>}
        <English text={f.en} />
        <Details lex={lex} form={f} />
        {extra}
        <FlagButton id={`lex:${lex.id}:${f.tag}`} text={f.text} />
      </div>
      <Continue onClick={() => onDone(correct)} tone={correct ? 'good' : 'fix'} />
    </>
  );
}

/* ───────────── 1 · Priming: just listen and look ───────────── */
export function Prime({ step, onDone }: P<'prime'>) {
  const lex = useLex();
  const { settings, script } = useApp();
  const t = useText();
  const [i, setI] = useState(0);
  const [showText, setShowText] = useState(settings.mode === 'analytical');
  const l = lex.get(step.lexIds[i])!;
  const f = l.forms[0];
  const isLetter = l.pos === 'letter';
  useEffect(() => setShowText(settings.mode === 'analytical'), [i, settings.mode]);
  return (
    <div className="exercise">
      <p className="instruction">Listen and look. Nothing to answer yet.</p>
      <div className="card prime" key={l.id}>
        {isLetter ? (
          // a letter is the thing to learn: show it big, with its sound
          <ScriptText script={script} big className="letter-big">
            {t(f)}
          </ScriptText>
        ) : (
          <Cue lex={l} tag={f.tag} size="xl" />
        )}
        <SpeakerButton audioId={audioId(l.id, f.tag)} text={sayOf(f)} auto />
        {isLetter ? (
          <Cue lex={l} size="md" />
        ) : showText ? (
          <>
            <ScriptText script={script} big>
              {t(f)}
            </ScriptText>
            <Phonetic form={f} />
          </>
        ) : (
          <FaintText text={t(f)} onReveal={() => setShowText(true)} form={f} />
        )}
        {(showText || isLetter) && <Details lex={l} form={f} />}
        <MemoryHook lex={l} />
      </div>
      <div className="dots" aria-label={`${i + 1} of ${step.lexIds.length}`}>
        {step.lexIds.map((id, k) => (
          <span key={id} className={k <= i ? 'on' : ''} />
        ))}
      </div>
      <Continue onClick={() => (i + 1 < step.lexIds.length ? setI(i + 1) : onDone(null))} label={i + 1 < step.lexIds.length ? 'Next' : 'Start practising'} />
    </div>
  );
}

/* ───────────── 2 · Referential: hear → pick the picture ───────────── */
export function ListenPick({ step, onDone }: P<'listen_pick'>) {
  const lex = useLex();
  const { script, settings } = useApp();
  const t = useText();
  const target = lex.get(step.lexId)!;
  const f = formOf(target, step.tag);
  const isLetter = target.pos === 'letter';
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="exercise">
      <p className="instruction">{isLetter ? 'Which letter makes this sound?' : 'What does it mean?'}</p>
      <div className="center">
        <SpeakerButton audioId={audioId(target.id, f.tag)} text={sayOf(f)} auto />
        {/* letters: the sound is the cue, the letters are the answers (never letter → same letter) */}
        {isLetter && <Cue lex={target} size="md" />}
      </div>
      <div className="grid-options">
        {step.options.map((id) => {
          const l = lex.get(id)!;
          const state = picked && (id === step.lexId ? 'right' : id === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={id} className={`option ${isLetter ? 'letter' : 'meaning'} ${state || ''}`} disabled={!!picked} onClick={() => setPicked(id)}>
              {isLetter ? (
                <ScriptText script={script} big>
                  {t(l.forms[0])}
                </ScriptText>
              ) : (
                <>
                  {/* the English is the answer (pictures alone got mixed up); the picture is a small reminder.
                      With "Show English" off it stays pictures only. */}
                  <Cue lex={l} size="md" enFirst />
                  {/* after answering: what each picture is called */}
                  {picked && (
                    <span className="option-word">
                      <ScriptText script={script}>{t(l.forms[0])}</ScriptText>
                      <Phonetic form={l.forms[0]} />
                      {settings.english === false && (
                        <span className="option-en" lang="en">
                          {l.forms[0].en ?? l.gloss}
                        </span>
                      )}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
      {!picked && <DontKnow onClick={() => setPicked(IDK)} />}
      {picked && <Reveal lex={target} tag={f.tag} correct={picked === step.lexId} onDone={onDone} />}
    </div>
  );
}

/* ───────────── 2b · Structured input: only the ending tells you ───────────── */
export function Structured({ step, onDone }: P<'structured'>) {
  const lex = useLex();
  const { script } = useApp();
  const t = useText();
  const l = lex.get(step.lexId)!;
  const tag = step.tags[step.answer];
  const f = formOf(l, tag);
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="exercise">
      <p className="instruction">Listen to the ending. Which one do you hear?</p>
      <div className="center">
        <SpeakerButton audioId={audioId(l.id, tag)} text={sayOf(f)} auto />
      </div>
      <div className="grid-options two">
        {step.tags.map((tg, k) => {
          const state = picked !== null && (k === step.answer ? 'right' : k === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={tg} className={`option meaning ${state || ''}`} disabled={picked !== null} onClick={() => setPicked(k)}>
              <Cue lex={l} tag={tg} size="md" />
              {picked !== null && (
                <span className="option-word">
                  <ScriptText script={script}>{t(formOf(l, tg))}</ScriptText>
                  <Phonetic form={formOf(l, tg)} />
                </span>
              )}
            </button>
          );
        })}
      </div>
      {picked === null && <DontKnow onClick={() => setPicked(-1)} />}
      {picked !== null && <Reveal lex={l} tag={tag} correct={picked === step.answer} onDone={onDone} />}
    </div>
  );
}

/* ───────────── Micro-rule, revealed after the learner has met the pattern ───────────── */
export function Rule({ step, onDone }: P<'rule'>) {
  const { pack, script } = useApp();
  const lex = useLex();
  const t = useText();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const gf = unit.grammar_focus;
  if (!gf)
    return (
      <div className="exercise">
        <p className="instruction">💡 Aha!</p>
        <div className="card rule aha">
          <p>
            <Mixed text={unit.tip ?? ''} />
          </p>
          {unit.tip_examples && (
            <ul className="aha-examples">
              {unit.tip_examples.map(([sv, en, ph], i) => (
                <li key={i}>
                  <ScriptText script={script}>{sv}</ScriptText>
                  <Phonetic form={{ alt: { Phonetic: ph } }} />
                  <span className="muted">{en}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Continue onClick={() => onDone(null)} label="Got it" />
      </div>
    );
  const examples = unit.lexicon_ids
    .map((id) => lex.get(id)!)
    .filter((l) => gf.contrast.every((tag) => l.forms.some((f) => f.tag === tag)))
    .slice(0, 3);
  const showStem = script === pack.script_metadata.primary_script;
  return (
    <div className="exercise">
      <p className="instruction">💡 Aha! You've been hearing a pattern.</p>
      <div className="card rule">
        <p>
          <Mixed text={gf.rule} />
        </p>
        <table>
          <tbody>
            {examples.map((l) => (
              <tr key={l.id}>
                {gf.contrast.map((tag) => {
                  const f = formOf(l, tag);
                  return (
                    <td key={tag}>
                      <Inflected text={t(f)} stem={showStem ? f.stem : undefined} script={script} />
                      {f.en && <small className="rule-en">{f.en}</small>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Continue onClick={() => onDone(null)} label="Got it" />
    </div>
  );
}

/* ───────────── Minimal pair: word accent / tone discrimination ───────────── */
export function MinimalPair({ step, onDone }: P<'minimal_pair'>) {
  const { pack, script } = useApp();
  const t = useText();
  const unit = pack.units.find((u) => u.minimal_pairs?.[step.pair] && u.id === step.unitId) ?? pack.units.find((u) => u.minimal_pairs);
  const pair = unit!.minimal_pairs![step.pair];
  const target = pair[step.answer];
  const [picked, setPicked] = useState<number | null>(null);
  const { play } = usePlayer();
  return (
    <div className="exercise">
      <p className="instruction">Two words that sound almost the same. Which one do you hear?</p>
      <div className="center">
        <SpeakerButton audioId={target.id} text={target.text} auto />
      </div>
      <div className="grid-options two">
        {pair.map((side, k) => {
          const state = picked !== null && (k === step.answer ? 'right' : k === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={side.id} className={`option pic ${state || ''}`} disabled={picked !== null} onClick={() => setPicked(k)}>
              {side.visual}
              {picked !== null && <small>{side.label}</small>}
            </button>
          );
        })}
      </div>
      <p className="hint">Listen closely: only the sound differs (vowel length, tone or tongue position).</p>
      {picked === null && <DontKnow onClick={() => setPicked(-1)} />}
      {picked !== null && (
        <>
          <div className={`reveal ${picked === step.answer ? 'good' : 'fix'}`} role="status">
            <div className="reveal-head">{picked === step.answer ? 'Yes!' : 'Listen to both:'}</div>
            <div className="pair-compare">
              {pair.map((side) => (
                <button type="button" key={side.id} className="pair-btn" onClick={() => play(side.id, side.text)}>
                  <span aria-hidden="true">{side.visual}</span>
                  <ScriptText script={script}>{t(side)}</ScriptText>
                  <small>{side.label}</small>
                </button>
              ))}
            </div>
          </div>
          <Continue onClick={() => onDone(picked === step.answer)} tone={picked === step.answer ? 'good' : 'fix'} />
        </>
      )}
    </div>
  );
}

/* ───────────── 3 · Tile scramble: build the word, no keyboard ───────────── */
export function Tiles({ step, onDone }: P<'tiles'>) {
  const { pack, script } = useApp();
  const lex = useLex();
  const t = useText();
  const l = lex.get(step.lexId)!;
  const f = formOf(l, step.tag);
  // phrases are built from word tiles (sentence builder), single words from letters
  const wordMode = t(f).trim().includes(' ');
  // punctuation is never part of the answer: "Orka!" is built as O-r-k-a
  const split = (s: string) => {
    const bare = s.replace(/[!?.,…¡¿;:"“”«»।॥]/g, '').trim();
    return wordMode ? bare.split(/\s+/).filter(Boolean) : graphemes(bare.replace(/\s+/g, ''));
  };
  const target = useMemo(() => split(t(f)), [f, t]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiles = useMemo(() => {
    // distractors: pieces of other words/phrases in the pack that aren't in this one
    const pool = new Set<string>();
    const lower = new Set(target.map((x) => x.toLowerCase()));
    for (const o of pack.lexicon)
      if (o.id !== l.id && (o.pos === 'phrase') === (l.pos === 'phrase'))
        for (const g of split(t(o.forms[0]))) if (!lower.has(g.toLowerCase())) pool.add(g);
    const extra = [...pool].sort(() => Math.random() - 0.5).slice(0, wordMode ? 1 : 2);
    return buildTiles(target, extra, wordMode);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.key]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);

  const tap = (i: number) => {
    if (result !== null) return;
    const next = [...placed, i];
    setPlaced(next);
    if (next.length === target.length) setResult(spells(tiles, next, target, wordMode));
  };
  const unplace = (k: number) => result === null && setPlaced(placed.filter((_, idx) => idx !== k));
  const said = () => {
    setPlaced(tilesInOrder(tiles, target, wordMode));
    setResult(true);
  };

  return (
    <div className="exercise">
      <p className="instruction">{wordMode ? 'Put the words in order.' : 'Build the word.'}</p>
      {!wordMode && <p className="muted small">Each letter appears once. Tap it again if the word has it twice.</p>}
      <div className="center">
        <Cue lex={l} tag={step.tag} />
        {/* non-Latin scripts: build the script from how it sounds */}
        <Phonetic form={f} />
        <SpeakerButton audioId={audioId(l.id, step.tag)} text={sayOf(f)} auto />
      </div>
      <div className={`slots ${wordMode ? "words" : ""}`} data-script={script} dir="ltr">
        {target.map((_, k) => {
          const tile = placed[k] !== undefined ? tiles.find((x) => x.i === placed[k]) : undefined;
          return (
            <button type="button" key={k} className={`slot ${tile ? 'filled' : ''}`} onClick={() => tile && unplace(k)} disabled={!tile || result !== null}>
              <ScriptText script={script}>{tile?.g ?? ''}</ScriptText>
            </button>
          );
        })}
      </div>
      <div className="tiles" dir="ltr">
        {tiles.map(({ g, i }) => (
          // letter tiles never run out or gray out (tap again for a double letter); word tiles are used once
          <button type="button" key={i} className="tile" disabled={(wordMode && placed.includes(i)) || result !== null} onClick={() => tap(i)}>
            <ScriptText script={script}>{g}</ScriptText>
          </button>
        ))}
      </div>
      {result === null && <SayInstead target={f.spoken ? [f.text, f.spoken] : f.text} onPass={said} />}
      {result === null && <DontKnow onClick={() => setResult(false)} />}
      {result !== null && <Reveal lex={l} tag={step.tag} correct={result} onDone={onDone} />}
    </div>
  );
}

/* ───────────── 3b · Morphological cloze: only the ending is missing ───────────── */
export function Cloze({ step, onDone }: P<'cloze'>) {
  const { script } = useApp();
  const lex = useLex();
  const l = lex.get(step.lexId)!;
  const f = formOf(l, step.tag);
  const stem = [...f.text].slice(0, f.stem).join('');
  const right = [...f.text].slice(f.stem).join('');
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="exercise">
      <p className="instruction">Finish the word.</p>
      <div className="center">
        <Cue lex={l} tag={step.tag} />
        <SpeakerButton audioId={audioId(l.id, step.tag)} text={sayOf(f)} auto />
        <div className="cloze-line">
          <ScriptText script={script} big>
            {stem}
            <span className="blank">{picked && picked !== IDK ? picked : picked ? right : '   '}</span>
          </ScriptText>
        </div>
      </div>
      <div className="row-options">
        {step.options.map((o) => {
          const state = picked && (o === right ? 'right' : o === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={o} className={`option chip ${state || ''}`} disabled={!!picked} onClick={() => setPicked(o)}>
              <ScriptText script={script}>-{o}</ScriptText>
            </button>
          );
        })}
      </div>
      {!picked && <DontKnow onClick={() => setPicked(IDK)} />}
      {picked && <Reveal lex={l} tag={step.tag} correct={picked === right} onDone={onDone} />}
    </div>
  );
}

/* ───────────── 3c · Article cloze (en / ett) ───────────── */
export function Article({ step, onDone }: P<'article'>) {
  const { script } = useApp();
  const lex = useLex();
  const l = lex.get(step.lexId)!;
  const f = l.forms[0];
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="exercise">
      <p className="instruction">Which little word goes in front?</p>
      <div className="center">
        <Cue lex={l} tag={f.tag} />
        <SpeakerButton audioId={audioId(l.id, f.tag)} text={sayOf(f)} auto />
        <div className="cloze-line">
          <ScriptText script={script} big>
            <span className="blank">{picked && picked !== IDK ? picked : picked ? l.article : '   '}</span> {f.text}
          </ScriptText>
        </div>
      </div>
      <div className="row-options">
        {step.options.map((o) => {
          const state = picked && (o === l.article ? 'right' : o === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={o} className={`option chip ${state || ''}`} disabled={!!picked} onClick={() => setPicked(o)}>
              {o}
            </button>
          );
        })}
      </div>
      {!picked && <DontKnow onClick={() => setPicked(IDK)} />}
      {picked && (
        <Reveal
          lex={l}
          tag={f.tag}
          correct={picked === l.article}
          onDone={onDone}
          extra={
            <p className="note">
              <strong>
                {l.article} {f.text}
              </strong>
            </p>
          }
        />
      )}
    </div>
  );
}

/* ───────────── Read it: the script → how it sounds (phonetic spelling) ───────────── */
export function ReadIt({ step, onDone }: P<'read'>) {
  const { script } = useApp();
  const lex = useLex();
  const t = useText();
  const l = lex.get(step.lexId)!;
  const f = l.forms[0];
  const right = f.alt?.Phonetic ?? '';
  const [picked, setPicked] = useState<string | null>(null);
  return (
    <div className="exercise">
      <p className="instruction">How do you say this?</p>
      <div className="card read-card">
        <ScriptText script={script} big>
          {t(f)}
        </ScriptText>
      </div>
      <div className="choices">
        {step.options.map((o) => {
          const state = picked && (o === right ? 'right' : o === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={o} className={`option choice ${state || ''}`} disabled={!!picked} onClick={() => setPicked(o)}>
              🗣 {o}
            </button>
          );
        })}
      </div>
      {!picked && <DontKnow onClick={() => setPicked(IDK)} />}
      {picked && <Reveal lex={l} tag={f.tag} correct={picked === right} onDone={onDone} />}
    </div>
  );
}

/* ───────────── Combinations: the unit's words together in a real sentence ───────────── */
function ComboReveal({ unitId, combo, correct, onDone }: { unitId: string; combo: number; correct: boolean; onDone: Done }) {
  const { pack, script } = useApp();
  const t = useText();
  const c = pack.units.find((u) => u.id === unitId)!.combos[combo];
  useEffect(() => {
    if (correct) sfx.correct();
  }, [correct]);
  return (
    <>
      <div className={`reveal ${correct ? 'good' : 'fix'}`} role="status">
        <div className="reveal-head">{correct ? 'Yes!' : 'This one:'}</div>
        <div className="reveal-body">
          <ScriptText script={script}>{t(c)}</ScriptText>
          <SpeakerButton audioId={`combo.${unitId}.${combo}`} text={c.text} auto />
        </div>
        <Phonetic form={c} />
        <English text={c.en} />
        <FlagButton id={`combo:${unitId}:${combo}`} text={c.text} />
      </div>
      <Continue onClick={() => onDone(correct)} tone={correct ? 'good' : 'fix'} />
    </>
  );
}

/** Hear a sentence that combines the unit's words → pick what it means. */
export function ComboListen({ step, onDone }: P<'combo_listen'>) {
  const { pack } = useApp();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const c = unit.combos[step.combo];
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <div className="exercise">
      <p className="instruction">What does it mean?</p>
      <div className="center">
        <SpeakerButton audioId={`combo.${unit.id}.${step.combo}`} text={c.text} auto />
      </div>
      <div className="choices">
        {step.options.map((o) => {
          const state = picked !== null && (o === step.combo ? 'right' : o === picked ? 'wrong' : 'dim');
          return (
            <button type="button" key={o} className={`option choice ${state || ''}`} disabled={picked !== null} onClick={() => setPicked(o)}>
              {unit.combos[o].en}
            </button>
          );
        })}
      </div>
      {picked === null && <DontKnow onClick={() => setPicked(-1)} />}
      {picked !== null && <ComboReveal unitId={unit.id} combo={step.combo} correct={picked === step.combo} onDone={onDone} />}
    </div>
  );
}

/** English (+ how it sounds) → build the sentence from word tiles. */
export function ComboBuild({ step, onDone }: P<'combo_build'>) {
  const { pack, script } = useApp();
  const t = useText();
  const unit = pack.units.find((u) => u.id === step.unitId)!;
  const c = unit.combos[step.combo];
  const words = (s: string) =>
    s
      .replace(/[!?.,…¡¿;:"“”«»।॥]/g, '')
      .trim()
      .split(/\s+/)
      .filter(Boolean);
  const target = useMemo(() => words(t(c)), [c]); // eslint-disable-line react-hooks/exhaustive-deps
  const tiles = useMemo(() => {
    // one or two words from the unit's other sentences that aren't in this one
    const lower = new Set(target.map((w) => w.toLowerCase()));
    const pool = [...new Set(unit.combos.flatMap((o, i) => (i === step.combo ? [] : words(t(o)))))].filter((w) => !lower.has(w.toLowerCase()));
    const extra = pool.sort(() => Math.random() - 0.5).slice(0, 2);
    return buildTiles(target, extra, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step.key]);
  const [placed, setPlaced] = useState<number[]>([]);
  const [result, setResult] = useState<boolean | null>(null);
  const tap = (i: number) => {
    if (result !== null) return;
    const next = [...placed, i];
    setPlaced(next);
    if (next.length === target.length) setResult(spells(tiles, next, target, true));
  };
  const said = () => {
    setPlaced(tilesInOrder(tiles, target, true));
    setResult(true);
  };
  return (
    <div className="exercise">
      <p className="instruction">Say it in {languageName(pack, script)}: build the sentence.</p>
      <div className="center">
        <div className="cue cue-lg">
          <span className="cue-en" lang="en">
            {c.en}
          </span>
        </div>
        <Phonetic form={c} />
        <SpeakerButton audioId={`combo.${unit.id}.${step.combo}`} text={c.text} />
      </div>
      <div className="slots words" data-script={script}>
        {target.map((_, k) => {
          const tile = placed[k] !== undefined ? tiles.find((x) => x.i === placed[k]) : undefined;
          return (
            <button
              type="button"
              key={k}
              className={`slot ${tile ? 'filled' : ''}`}
              onClick={() => tile && result === null && setPlaced(placed.filter((_, idx) => idx !== k))}
              disabled={!tile || result !== null}
            >
              <ScriptText script={script}>{tile?.g ?? ''}</ScriptText>
            </button>
          );
        })}
      </div>
      <div className="tiles">
        {tiles.map(({ g, i }) => (
          <button type="button" key={i} className="tile" disabled={placed.includes(i) || result !== null} onClick={() => tap(i)}>
            <ScriptText script={script}>{g}</ScriptText>
          </button>
        ))}
      </div>
      {result === null && <SayInstead target={c.text} onPass={said} />}
      {result === null && <DontKnow onClick={() => setResult(false)} />}
      {result !== null && <ComboReveal unitId={unit.id} combo={step.combo} correct={result} onDone={onDone} />}
    </div>
  );
}

/**
 * Building a word or sentence can also be done out loud: a pass fills the slots and counts as right;
 * a miss says what was heard and leaves the tiles to tap. Hidden where the phone can't recognise speech.
 */
function SayInstead({ target, onPass }: { target: string | string[]; onPass: () => void }) {
  const shown = useHeardText();
  const [heard, setHeard] = useState<string | null>(null);
  if (!recognitionSupported()) return null;
  const onResult = (r: ListenResult) => {
    if (r.error || !r.transcripts.length) return setHeard('');
    const m = matchSpeech(target, r.transcripts);
    if (passes(m)) {
      sfx.correct();
      onPass();
    } else setHeard(m.heard);
  };
  return (
    <div className="say-instead">
      <span className="muted small">or say it</span>
      <PushToTalk onResult={onResult} compact label="Say it" />
      {heard !== null && (
        <p className="muted small" role="status">
          {heard ? <>Heard “{shown(heard)}”. Try again, or tap the tiles.</> : 'Didn’t catch that. Try again, or tap the tiles.'}
        </p>
      )}
    </div>
  );
}
