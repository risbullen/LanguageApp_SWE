# Data inventory (v0.19)

This document lists everything the app stores or sends today. It also lists the rows we expect to add once accounts and payments exist. Keep it up to date whenever a key, cache or third-party call changes. `src/engine/v19.test.ts` enforces the code rules listed at the end.

**Status: prototype.** There is no server and no account. All data stays in the browser on the device. The *Download my data* button implements GDPR Art. 20 (portability), and *Delete my account & data* implements Art. 17 (erasure). Both are under Settings → Account & my data.

## 1. On the device: localStorage

Only `src/services/storage.ts` reads or writes these keys.

| Key / field | What it holds | Why | Retention | In export | How `deleteAllUserData(uid)` removes it |
|---|---|---|---|---|---|
| `lang:device` → `learners[]` | `{uid, name}` for each learner on this device | "Who's learning?" picker | Until the learner is deleted | Own entry only (`user.profile`) | The learner's entry is removed. When it was the last learner, the whole key is removed |
| `lang:device` → `active` | uid of the current learner | Resume where you left off | Same as above | No | Cleared |
| `lang:device` → `prefs.recorderConflicts` | `true` if this browser can't record and listen at the same time | Avoid a broken mic mode | Until the device is wiped | Yes (`device.prefs`) | Removed with the key (last learner) |
| `lang:device` → `prefs.devMode`, `prefs.devTier` | Developer switch (`?dev=1`) and mock plan | Testing only | Until the device is wiped | Yes | Same as above |
| `lang:user:{uid}` → `schemaVersion`, `uid` | Format version and opaque id (`local_…`) | Migrations, future `users/{uid}` | Until deleted | Yes | Whole key removed |
| … → `profile.name`, `profile.createdAt` | Name typed by the learner, and when it was created | Show and pick the learner | Until deleted | Yes | Same as above |
| … → `settings` | Pack, mode, script, speech rate, English on or off, … | Preferences | Until deleted | Yes | Same as above |
| … → `progress[pack]` | XP, finished units, activity days, mistakes, mini-course state | Learning progress | Until deleted | Yes | Same as above |
| … → `fsrs[pack]` | Spaced-repetition cards (due date, stability, …) | Review scheduling | Until deleted | Yes | Same as above |
| … → `flags[]` | Words or lines the learner flagged, with a note. **`by` holds the learner's name** so a native reviewer can see who flagged it in the review export | Content feedback | Until deleted | Yes | Same as above |
| `lang:user:local_unclaimed` | Progress made before any name was entered | Kept for the first learner | Taken over by the first learner | Yes, once taken over | The first learner adopts it. A device wipe removes it |
| Any other `lang:*` key | None expected (old v0 keys are migrated, then removed) | Not applicable | Not applicable | Not applicable | Device wipe removes every `lang:*` key |

**Migration (v0 → v1).** Old keys (`lang:learners`, `lang:learner`, `lang:u:{name}:*`, `lang:progress:*`, `lang:settings`, `lang:flags`, `lang:recorderConflicts`) are copied into the format above. The copy is read back to check it, and only then are the old keys removed. If it fails partway, the old keys stay. Running it again changes nothing.

## 2. On the device: caches

| Store | What | Why | Retention | In export | Removal |
|---|---|---|---|---|---|
| Cache Storage `audio-v2` | Course audio MP3s (course text only) | Offline playback | Up to 6000 files, oldest dropped first | No (not personal) | Deleted on device wipe |
| Cache Storage `tts-proxy` | MP3s from the future TTS proxy (course text only) | Offline playback | Until the device is wiped | No | Deleted on device wipe |
| Cache Storage `fonts` | Google Fonts files | Gurmukhi / Shahmukhi script | Until the browser evicts it | No | Deleted on device wipe |
| Cache Storage `workbox-precache-*` | The app's own code | Offline app | Replaced on each update | No | **Kept**: it holds no personal data and the app needs it to start |
| IndexedDB | Not used by the app today | Not applicable | Not applicable | Not applicable | Any database found via `indexedDB.databases()` is deleted on device wipe |
| Memory: object-URL map | Up to 200 proxy clips | Faster replay | Until the tab closes | No | Gone when the page reloads |

## 3. Voice and microphone

- **Recordings are never stored or sent.** The "hear yourself" clip (`MediaRecorder`) lives only in component memory as an object URL. It is gone when you leave the exercise. No `storageService`, `caches.put` or `fetch` call ever receives it (enforced by a test).
- **Speech recognition** uses the browser's built-in `SpeechRecognition`. In Chrome and Android the browser sends the audio to Google for recognition. That is the browser's processing, not ours, and the Privacy Policy must disclose it. Only the recognised text reaches the app, and it is not stored except as a right/wrong result in `progress`.

## 4. Third parties contacted today

| Who | What is sent | When |
|---|---|---|
| GitHub Pages (host) | Normal web requests (IP, user agent) | Every visit |
| Google Fonts | Normal web requests | First load (then cached) |
| Google Translate voice (`translate.google.com/translate_tts`) | **Course text only** (≤200 characters), never user input | Only when a line has no pre-generated MP3. Unofficial: replace it with our own TTS proxy before charging money |
| Browser speech service (Google in Chrome) | Microphone audio while 🎤 is on | Only when the learner taps the mic |

Logs: `src/services/log.ts` takes fixed event codes and opaque ids only. Strings that look like names or emails are redacted, and output goes to the console in dev builds only. No analytics.

## 5. Future rows (placeholders, not built yet)

| System | Data | Purpose / legal basis | Retention | Export | Deletion |
|---|---|---|---|---|---|
| Firebase Auth | uid, email, sign-in provider, timestamps | Account (contract) | While the account exists | Yes (`api.exportAccount`) | `api.deleteAccount()` → Admin SDK `deleteUser(uid)` |
| Firestore `users/{uid}` | The same root as `lang:user:{uid}` | Sync across devices (contract) | While the account exists | Yes | Recursive delete of `users/{uid}` in `api.deleteAccount()` |
| Merchant of Record (Paddle or Lemon Squeezy) | Name, email, country, payment method, invoices | Billing (contract, tax law) | Required by tax law (often 7–10 years). The MoR is the controller for this data | Via the MoR | Cancel the subscription in `api.deleteAccount()`. Invoices are kept by the MoR as the law requires |
| TTS proxy (`/api/tts`) | Course text and request logs (IP) | Audio generation | Logs ≤ 30 days, no user content | No | Logs expire |
| Crash or analytics tool (if any) | TBD, no names or emails | TBD | TBD | TBD | TBD |

When real sign-in arrives, `storageService.mergeLocalToCloud()` must ask which local learner becomes the account, because a device can hold several learners.

## 6. Code rules (enforced by tests)

1. No `console.*` outside `src/services/log.ts`.
2. No `localStorage`, `sessionStorage` or `indexedDB` outside `src/services/storage.ts`.
3. No recording Blob is passed to storage, the cache or the network.
4. The only POST request in the app is the TTS proxy, and it sends course text only.
