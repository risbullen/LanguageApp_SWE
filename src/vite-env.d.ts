/// <reference types="vite/client" />

/** Optional build-time settings (see .env.example). Every one has a default; none is required. */
interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string;
  readonly VITE_PACKS?: string;
  readonly VITE_AUTH_PROVIDER?: 'mock' | 'firebase';
  readonly VITE_API_PROXY_URL?: string;
  readonly VITE_TTS_PROXY_URL?: string;
  readonly VITE_PAYMENT_PROVIDER?: 'none' | 'paddle' | 'lemonsqueezy';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
