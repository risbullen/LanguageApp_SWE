/**
 * The app's future backend, as stubs. Today there is no backend (GitHub Pages, everything on the device),
 * so every call resolves at once and does nothing. When VITE_API_PROXY_URL is set and a server exists,
 * these become real requests; the callers don't change.
 *
 * Planned server side of each call:
 *  - deleteAccount(): delete Firestore users/{uid} (and any sub-collections), delete the Firebase Auth user,
 *    cancel the subscription at the Merchant of Record, and keep only what the law requires (invoices).
 *  - exportAccount(): the cloud copy of the user's data, merged into the local export.
 *  - syncState(): upload the learner's root (storageService.mergeLocalToCloud).
 */
import type { UserRoot } from './storage';

const API_URL: string = ((import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_PROXY_URL ?? '').trim();
export const apiConfigured = () => API_URL !== '';

export const api = {
  /** GDPR Art. 17 cascade on the server. No-op until a backend exists. */
  async deleteAccount(): Promise<{ deleted: boolean; server: boolean }> {
    if (!apiConfigured()) return { deleted: true, server: false };
    // TODO(backend): await fetch(`${API_URL}/account`, { method: 'DELETE', headers: { Authorization: `Bearer ${idToken}` } })
    return { deleted: true, server: false };
  },
  /** GDPR Art. 20: the server's copy of the user's data. Nothing until a backend exists. */
  async exportAccount(): Promise<Record<string, unknown> | null> {
    return null;
  },
  /** Upload a learner's state. No-op until a backend exists. */
  async syncState(_root: UserRoot): Promise<void> {},
};
