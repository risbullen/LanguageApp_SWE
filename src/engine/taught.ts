import type { Pack, Unit } from '../content/schema';
import { lexMap } from '../content/index';
import { buildSession, mutateForRetry, type Rng, type Step } from './session';
import { emptyProgress, type Progress } from './store';
import { dialogueTexts, lexTokens, pathUnits } from './curriculum';
import { sprintSentences } from './sprint';
import { tokens } from './vocab';
import { lessonInfo } from './progress';

/**
 * v0.16 self-check: "a word is always introduced before the app tests you on it".
 * Plays a learner through every lesson of the main path, in order, exactly as the app builds them,
 * and lists every step that shows, plays or asks for a word the learner hasn't met yet
 * (met = primed in an earlier lesson, or earlier in this lesson).
 */

export interface TaughtBreach {
  unit: string;
  lesson: number;
  step: string;
  words: string[];
  text: string;
}

const words = (s: string) => tokens(s.replace(/…/g, ' ')).filter((t) => /[\p{L}\p{N}]/u.test(t));

/** Every target-language text (and lexeme) a step puts in front of the learner. */
export function stepContent(pack: Pack, s: Step): { lexIds: string[]; texts: string[] } {
  const unit = pack.units.find((u) => u.id === s.unitId)!;
  switch (s.kind) {
    case 'listen_pick':
      return { lexIds: [s.lexId, ...s.options], texts: [] };
    case 'structured':
    case 'tiles':
    case 'cloze':
    case 'article':
    case 'speak':
    case 'read':
    case 'transform':
      return { lexIds: [s.lexId], texts: [] };
    case 'combo_listen':
      return { lexIds: [], texts: [unit.combos[s.combo].text] };
    case 'combo_build':
    case 'word_order':
      return { lexIds: [], texts: [unit.combos[s.combo].text] };
    case 'match_pairs':
      return { lexIds: s.lexIds, texts: [] };
    case 'dialogue': {
      const d = s.dialogueId ? unit.mini_dialogues!.find((m) => m.id === s.dialogueId)! : unit.dialogue!;
      return { lexIds: [], texts: dialogueTexts(d) };
    }
    case 'story':
      return { lexIds: [], texts: unit.story!.sentences.map((x) => x.text) };
    case 'story_q': {
      const q = unit.story!.questions[s.q];
      return { lexIds: [], texts: [q.text, ...q.answers.flat()] };
    }
    case 'free_talk': {
      const p = unit.prompts![s.prompt];
      return { lexIds: [], texts: [p.text, ...p.models] };
    }
    case 'fluency':
      return { lexIds: [], texts: sprintSentences(pack, unit.id).map((x) => x.text) };
    case 'rule':
      return { lexIds: [], texts: (unit.tip_examples ?? []).map((e) => e[0]) };
    case 'minimal_pair': {
      const p = unit.minimal_pairs![s.pair];
      return { lexIds: [], texts: p.map((x) => x.text) };
    }
    default:
      return { lexIds: [], texts: [] }; // prime (introduces), songs (fixed lyrics, taught line by line)
  }
}

/** One learner through the whole path. `rng` varies the lessons; retries are checked too. */
export function walkPath(pack: Pack, rng: Rng, maxLessons = 8, startAt = 0): TaughtBreach[] {
  return walkUnits(pack, pathUnits(pack).slice(startAt), rng, maxLessons);
}

/**
 * The same walk over any list of units (e.g. an Extra track), for a learner who starts out
 * knowing `known` (e.g. everything from Phase 1).
 */
export function walkUnits(pack: Pack, units: Unit[], rng: Rng, maxLessons = 8, known0: string[] = []): TaughtBreach[] {
  const lex = lexMap(pack);
  const names = new Set<string>();
  for (const n of [...pack.proper_nouns, ...Object.values(pack.characters)]) for (const t of words(n)) names.add(t);
  const out: TaughtBreach[] = [];
  let p: Progress = { ...emptyProgress(), introduced: [...known0] };
  const now = new Date('2026-12-14T12:00:00Z');
  // a learner who skips straight to the first unit (nothing known before it but known0)
  for (const unit of units) {
    if (unit.song) continue;
    for (let lesson = 1; lesson <= maxLessons && !lessonInfo(unit, p).complete; lesson++) {
      const steps = buildSession(pack, unit.id, p, { rng, now });
      const met = new Set(p.introduced);
      const known = () => {
        const ts = new Set(names);
        for (const id of met) for (const t of lexTokens(lex.get(id)!)) ts.add(t);
        return ts;
      };
      let ts = known();
      const all = [...steps, ...steps.filter((s) => s.kind !== 'prime' && s.kind !== 'dialogue').map((s): Step => ({ ...mutateForRetry(pack, s, rng, unit.id, new Set([...p.introduced, ...steps.flatMap((x) => (x.kind === 'prime' ? x.lexIds : []))])), key: `r${s.key}`, unitId: unit.id, retry: true }))];
      for (const s of all) {
        if (s.kind === 'prime') {
          s.lexIds.forEach((id) => met.add(id));
          ts = known();
          continue;
        }
        const c = stepContent(pack, s);
        const badLex = c.lexIds.filter((id) => !met.has(id)).map((id) => lex.get(id)?.forms[0].text ?? id);
        const badWords = [...new Set(c.texts.flatMap(words).filter((w) => !ts.has(w)))];
        if (badLex.length || badWords.length)
          out.push({ unit: unit.id, lesson, step: s.retry ? `${s.kind} (retry)` : s.kind, words: [...badLex, ...badWords], text: c.texts.join(' / ').slice(0, 160) });
      }
      // what the app saves after the lesson (Session.commit)
      const talked = steps.filter((s) => s.kind === 'dialogue').map((s) => s.dialogueId ?? `${unit.id}:capstone`);
      p = {
        ...p,
        introduced: [...met],
        sessions: { ...p.sessions, [unit.id]: (p.sessions[unit.id] ?? 0) + 1 },
        dialogues: { ...p.dialogues, ...Object.fromEntries(talked.map((d) => [d, (p.dialogues[d] ?? 0) + 1])) },
      };
    }
  }
  return out;
}
