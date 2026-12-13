import type { Pack, Unit } from '../content/schema';
import type { Progress } from './store';
import { isDue, isMastered } from './scheduler';

export interface UnitProgress {
  seen: number; // 0..1 share of words met
  stable: number; // 0..1 share of words remembered ≥ 1 week
  due: number; // words ready for review
}

/** How far into a unit the learner is. Song/dialogue-only units count as done after one session. */
export function unitProgress(u: Unit, p: Progress, now = new Date()): UnitProgress {
  if (!u.lexicon_ids.length) {
    const done = (p.sessions[u.id] ?? 0) > 0 ? 1 : 0;
    return { seen: done, stable: done, due: 0 };
  }
  const intro = new Set(p.introduced);
  const n = u.lexicon_ids.length;
  return {
    seen: u.lexicon_ids.filter((id) => intro.has(id)).length / n,
    stable: u.lexicon_ids.filter((id) => isMastered(p.cards[id])).length / n,
    due: u.lexicon_ids.filter((id) => isDue(p.cards[id], now)).length,
  };
}

/** New words per lesson (buildSession's default). */
export const NEW_PER_LESSON = 3;

export interface LessonInfo {
  current: number; // 1-based lesson you're on (or the last one, once complete)
  total: number;
  complete: boolean;
}

/**
 * A unit is taught in lessons of up to 3 new words; the last one ends with the unit's conversation
 * (and story / open talk). Complete = every word met and the conversation done once.
 */
export function lessonInfo(u: Unit, p: Progress): LessonInfo {
  const n = u.lexicon_ids.length;
  if (!n || u.song) {
    const complete = (p.sessions[u.id] ?? 0) > 0;
    return { current: 1, total: 1, complete };
  }
  const total = Math.max(1, Math.ceil(n / NEW_PER_LESSON));
  const intro = new Set(p.introduced);
  const met = u.lexicon_ids.filter((id) => intro.has(id)).length;
  const allMet = met === n;
  // (or every lesson finished, for a learner whose conversation is held back by missing words)
  const complete = allMet && (!u.dialogue || (p.dialogues[`${u.id}:capstone`] ?? 0) > 0 || (p.sessions[u.id] ?? 0) > total);
  // all words met but the conversation not done yet → still on the last lesson
  const current = complete || allMet ? total : Math.min(total, Math.floor(met / NEW_PER_LESSON) + 1);
  return { current, total, complete };
}

export interface CourseProgress {
  seen: number; // 0..1
  stable: number; // 0..1
  wordsSeen: number;
  words: number;
}

/** Progress through a whole course, counted in words (units without words count as one item each). */
export function courseProgress(pack: Pack, p: Progress, courseId: string): CourseProgress {
  const course = pack.courses.find((c) => c.id === courseId);
  if (!course) return { seen: 0, stable: 0, wordsSeen: 0, words: 0 };
  let total = 0;
  let seen = 0;
  let stable = 0;
  for (const uid of course.unit_ids) {
    const u = pack.units.find((x) => x.id === uid);
    if (!u || u.planned) continue; // planned units don't count until they're built
    const weight = u.lexicon_ids.length || 1;
    const up = unitProgress(u, p);
    total += weight;
    seen += up.seen * weight;
    stable += up.stable * weight;
  }
  return {
    seen: total ? seen / total : 0,
    stable: total ? stable / total : 0,
    wordsSeen: Math.round(seen),
    words: total,
  };
}

/** The unit after this one in its course (or the first of the next course of the same kind). */
export function nextUnit(pack: Pack, unitId: string): string | null {
  const course = pack.courses.find((c) => c.unit_ids.includes(unitId));
  if (!course) return null;
  const built = (id: string) => !!pack.units.find((u) => u.id === id && !u.planned);
  const at = course.unit_ids.indexOf(unitId);
  const inCourse = course.unit_ids.slice(at + 1).find(built);
  if (inCourse) return inCourse;
  if (course.level === 'mini' || course.level === 'extra') return null;
  const order = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1'];
  const later = pack.courses
    .filter((c) => order.includes(c.level))
    .sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
  const ci = later.indexOf(course);
  for (const c of later.slice(ci + 1)) {
    const u = c.unit_ids.find(built);
    if (u) return u;
  }
  return null;
}
