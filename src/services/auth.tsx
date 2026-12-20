/**
 * authService: who is signed in and what they may use.
 *
 * Today a mock adapter stands in for a real provider (no SDK installed, no login needed): it defaults to
 * Pro so everything stays unlocked, and Settings → Developer (open the app with ?dev=1) switches between
 * Guest, Free and Pro to preview the locks. A real adapter (e.g. Firebase Auth + a Merchant-of-Record
 * webhook for the plan) implements the same AuthAdapter interface; see .env.example (VITE_AUTH_PROVIDER).
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import type { AuthStatus } from '../engine/entitlements';
import { storageService, type DevTier } from './storage';

export interface AuthUser {
  status: AuthStatus;
  /** account id from the provider; null for a guest (local learners have their own ids in storage) */
  uid: string | null;
}

export interface AuthAdapter {
  readonly name: string;
  current(): AuthUser;
  signIn(): Promise<AuthUser>;
  signOut(): Promise<AuthUser>;
  /** start checkout with the payment provider; the mock just flips to Pro */
  upgrade(): Promise<AuthUser>;
  /** delete the account at the provider (Auth user, cloud data, subscription); no-op for the mock */
  deleteAccount(): Promise<void>;
}

const statusOf: Record<DevTier, AuthStatus> = { guest: 'guest', free: 'signed_in_free', pro: 'signed_in_pro' };

/** Local stand-in: the "tier" lives in device prefs (developer mode), Pro by default. */
export class MockAuthAdapter implements AuthAdapter {
  readonly name = 'mock';
  current(): AuthUser {
    const tier = storageService.pref('devTier') ?? 'pro';
    return { status: statusOf[tier], uid: tier === 'guest' ? null : 'mock-account' };
  }
  private set(tier: DevTier) {
    storageService.setPref('devTier', tier);
    return Promise.resolve(this.current());
  }
  setTier = (tier: DevTier) => this.set(tier);
  signIn = () => this.set('free');
  signOut = () => this.set('guest');
  upgrade = () => this.set('pro');
  deleteAccount = async () => {
    // the next build's real adapter deletes the Auth user here
  };
}

export const authAdapter = new MockAuthAdapter();

/** Developer mode: ?dev=1 turns it on (remembered on this device), ?dev=0 off. */
export function syncDevModeFromUrl(search = typeof location === 'undefined' ? '' : location.search) {
  const dev = new URLSearchParams(search).get('dev');
  if (dev === '1') storageService.setPref('devMode', true);
  if (dev === '0') storageService.setPref('devMode', false);
}
export const devMode = () => storageService.pref('devMode') === true;

interface AuthCtx extends AuthUser {
  signIn(): Promise<void>;
  signOut(): Promise<void>;
  upgrade(): Promise<void>;
  /** developer mode only: pretend to be this tier */
  setDevTier(t: DevTier): void;
  refresh(): void;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser>(() => authAdapter.current());
  const run = useCallback((p: Promise<AuthUser>) => p.then(setUser), []);
  const value = useMemo<AuthCtx>(
    () => ({
      ...user,
      signIn: () => run(authAdapter.signIn()),
      signOut: () => run(authAdapter.signOut()),
      upgrade: () => run(authAdapter.upgrade()),
      setDevTier: (t) => void run(authAdapter.setTier(t)),
      refresh: () => setUser(authAdapter.current()),
    }),
    [user, run],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('no auth context');
  return c;
}
