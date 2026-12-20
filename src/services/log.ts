/**
 * The only logging helper. It takes an opaque event code and, at most, opaque ids: never a name, email,
 * typed answer, transcript or any other personal string (docs/DATA_INVENTORY.md). A test fails on
 * console.* anywhere else in src/.
 */
export type LogCode = 'storage.migrated' | 'storage.write_failed' | 'privacy.exported' | 'privacy.deleted' | 'audio.proxy_failed';

const SAFE_ID = /^[a-z0-9_-]{1,40}$/i;

export function logEvent(code: LogCode, ids: Record<string, string | number | boolean> = {}) {
  const clean: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(ids)) clean[k] = typeof v === 'string' && !SAFE_ID.test(v) ? '[redacted]' : v;
  if (typeof console !== 'undefined' && (import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) console.info(`[app] ${code}`, clean);
}
