/**
 * One place for everything brand- and storefront-specific, so the app can be renamed or split into
 * separate Punjabi / Swedish builds later. Every value has a default: nothing here needs an env var.
 *
 * Optional build-time overrides (see .env.example):
 *   VITE_APP_NAME   the name shown in the app, tab title and install prompt
 *   VITE_PACKS      comma-separated language codes to include, e.g. "pa" for a Punjabi-only build
 */
import { BRAND } from './brand';

type Env = Partial<Record<string, string>>;
const env: Env = (typeof import.meta !== 'undefined' && (import.meta as unknown as { env?: Env }).env) || {};

/** Language codes this build includes (pack target_language). */
export type LangCode = 'pa' | 'sv';
const ALL_PACKS: LangCode[] = ['pa', 'sv'];

export function parsePacks(raw: string | undefined): LangCode[] {
  const picked = (raw ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s): s is LangCode => (ALL_PACKS as string[]).includes(s));
  return picked.length ? picked : ALL_PACKS;
}

export const appConfig = {
  name: env.VITE_APP_NAME || BRAND.name,
  shortName: env.VITE_APP_NAME || BRAND.shortName,
  tagline: BRAND.tagline,
  supportEmail: BRAND.supportEmail,
  domain: BRAND.domain,
  enabledPacks: parsePacks(env.VITE_PACKS),
  /** the language a brand-new learner starts with (if enabled) */
  defaultPack: 'sv' as LangCode,
  subscription: {
    freeName: 'Free',
    proName: 'Pro',
    // display strings only: real prices come from the payment provider later
    priceMonthly: '[price] / month',
    priceYearly: '[price] / year',
    pitch: 'Unlock every unit, story and conversation, and keep your progress on all your devices.',
    freeIncludes: 'The first two units of each language, the Gurmukhi script course and the songs.',
  },
} as const;

export type AppConfig = typeof appConfig;
