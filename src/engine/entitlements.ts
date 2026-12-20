/**
 * Which units a learner may open. Dormant for now: the mock auth defaults to Pro, so everything is
 * unlocked; Settings → Developer (?dev=1) switches to Guest or Free to preview the locks.
 */
import type { Pack, Unit } from '../content/schema';
import { pathUnits } from './curriculum';

export type Tier = 'free' | 'pro';
export type AuthStatus = 'guest' | 'signed_in_free' | 'signed_in_pro';
/** how many units of each language's main path are free (not counting the script course) */
export const FREE_PATH_UNITS = 2;

const courseLevel = (pack: Pack, unitId: string) => pack.courses.find((c) => c.unit_ids.includes(unitId))?.level;

/** A unit's tier: its own `tier`, else free for the first units of the path, the script course and the songs. */
export function tierOf(pack: Pack, unit: Unit): Tier {
  if (unit.tier) return unit.tier;
  if (unit.song || courseLevel(pack, unit.id) === 'A0') return 'free';
  const firstSpoken = pathUnits(pack).filter((u) => courseLevel(pack, u.id) !== 'A0').slice(0, FREE_PATH_UNITS);
  return firstSpoken.includes(unit) ? 'free' : 'pro';
}

/** Guests and free accounts get the free units; Pro gets everything. */
export function canAccessUnit(pack: Pack, unit: Unit, user: { status: AuthStatus }): boolean {
  return user.status === 'signed_in_pro' || tierOf(pack, unit) === 'free';
}
