/**
 * Brand defaults, in plain data so both the app and vite.config.ts can read them.
 * Rename the app here (or with VITE_APP_NAME at build time). See src/config/app.ts.
 */
export const BRAND = {
  name: 'LanguageApp', // placeholder until the real brand is picked
  shortName: 'LanguageApp',
  tagline: 'Learn Punjabi and Swedish with pictures, sound and real conversations.',
  supportEmail: 'support@example.com', // placeholder
  domain: 'example.com', // placeholder
  themeColor: '#020617',
} as const;
