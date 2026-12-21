# SvenskaKul: language-learning prototype

A prototype built from two deep-research documents on language acquisition. It teaches **Swedish** (prototype complete) and **Punjabi** (full prototype since v0.11, mirroring the Swedish syllabus, *not yet checked by a native speaker*). The engine is language-neutral: each language is one content file.

**Run it:** https://risbullen.github.io/LanguageApp_SWE/ in any browser, phone included. To get an app icon: in the browser menu choose *Add to Home Screen* (iPhone: Share → Add to Home Screen). It then works offline too.

## Courses
**Swedish (v0.14): a 20-unit path from zero, in 4 phases, with 0 untaught words.** Every conversation,
reply, story and question only uses words taught by then (checked by `npm run validate` and the tests).

| Phase | Course | Units |
|---|---|---|
| 1 · Survival (A0 → A1) | 🌱 Överleva | Hej! · Hur mår du? · Vem är du? · Fika · Förstår inte |
| 2 · Daily life (A1 → A2) | 🏡 Vardag | Hemma · Planer · Vägen dit · I affären · Middag hos svärmor · Böjda former (say the forms) |
| 3 · Stories (A2) | 📖 Berättelser | Igår · Anna igår · Kim missade tåget · Katten är borta (100-word stories, questions answered out loud) |
| 4 · News & culture (A2, B1 topics) | 📰 Nyheter & kultur | Nyheter · På jobbet · Roliga ord · Oskrivna regler · Vad tycker du? (open talk) |
| Extra | 🧩 Extra övning | the earlier units: Fika, Djur, Hemma, Familj, Ordföljd, Verb, Åsikter, Idiom, Vardagssvenska, Roliga ord |
| Shop | 🛍️ Mini-courses | 👵 Svärmor · 🎵 Barnsånger · ❤️ Kärleksord · 🍓 Midsommar |

Each unit adds 5–8 chunks. Conversations grow from 3 short turns in unit 1 to 6 turns in phase 4. Lessons mix
about 40 % listening (the picture grid shows pictures only), 30 % speaking, 20 % building words and sentences
and 10 % conversation. Honest level at the end: solid A2 speaking with B1 topics (see `docs/curriculum-design.md`).
Progress on words that were kept carries over from earlier versions.

**Punjabi (v0.15): the same 20-unit closed-loop path, phonetics first.** Every word and line is shown in an easy
English-style spelling (ਘਰ → *kàr*, the grave accent marks the low tone), with the Gurmukhi small underneath
(Settings can hide it, or switch back to Gurmukhi first). Audio still reads the Gurmukhi.

| Phase | Course | Units |
|---|---|---|
| 1 · Survival | 🌱 Pehle kadam | Sat sri akaal! · Ki haal aa? · Meraa naam · Chaah · Samajh nahin aayi |
| 2 · Daily life | 🏡 Rozaana zindagi | Ghar vich · Plan · Raah · Bazaar · Mummy ji de ghar · Roop badlo (say the forms: gender and number) |
| 3 · Stories | 📖 Kahaaniaan | Kallh (the past with ਨੇ) · Simran da din · Gurpreet di bas · Jasleen di billi (100-word stories) |
| 4 · News & talk | 📰 Khabraan te gall-baat | Khabraan (fog in Punjab) · Daftar vich · Mazedaar shabad · Tameez (good manners) · Tuhaadaa ki khiaal aa? (open talk) |
| Family (after Phase 1) | 👨‍👩‍👧 Ghar di gall-baat | Pairin painaa · Roti vele · Sehat kiddaan aa? · Parivaar di khabar · Phone te · Tihaar te gurduaaraa |
| Bonus | ✍️ Read Gurmukhi | the script course: 10 letters, the vowel signs, first words to read |
| Shop | 🎵 Bachchiaan de geet | two children's songs |

The earlier Punjabi units (animals, family, word order, idioms…) and the mini-courses ਸੱਸ, ਪਿਆਰ ਦੇ ਬੋਲ, ਮਜ਼ੇਦਾਰ ਸ਼ਬਦ
and ਵਿਸਾਖੀ were retired: they used many words the path never teaches. Not checked by a native speaker yet.

Home is one scrolling list, a section per track. Each lesson says each new word on its own first, then uses it in conversation: 42 conversations of 3–6 turns, always 3 replies to choose from (one usually a grammar slip or off-topic), answered by voice or tap. Grammar slips get a hint and a second try before the partner recasts. Once all words of a unit are known, a **speaking sprint** comes before the final conversation: say as many short sentences as you can in 60 seconds (built from the unit's words, e.g. "Jag vill ha en kopp."), one point each, personal best saved. Casual **spoken forms** ("Ja e trött å hungri", "humårru") are shown and accepted. A ↶ button goes back a step (undoing its XP/coins). Optional: the mic can start by itself after the voice (Settings). Sessions are checked by a test to stay ≥ 70 % listening/speaking and ≤ 25 % explicit grammar.

## What the research says, and where it is in the app

| Research principle | In the app |
|---|---|
| **Session loop**: priming → structured input → scaffolded retrieval → speaking → recast → capstone | `src/engine/session.ts` builds every session in that order |
| **Meaning first**: English prompt + one clear picture (changed in v0.10: emoji combinations were hard to read) | Prompts show the English word or sentence with at most one picture (🐎, ☕) and ⏪/⏩ for tense; answers are heard, picked, built or said in the target language. Settings → "Show English" off gives the old picture-only mode |
| **Progressive disclosure**: text only after you've heard it | "Listen first" mode hides spelling until you've answered or tapped *Show* |
| **Processing Instruction (VanPatten)**: only the ending tells you the answer | "Listen to the ending" tasks (🐕 vs 🐕🐕🐕, 🐕 vs 👉🐕), with a short rule shown afterwards, never before |
| **Scaffolding**: tiles → partial cloze → speaking, no keyboard | Tile builder, ending-cloze (`hund__` → `-ar`), en/ett cloze |
| **Sticky buffer**: a failed item comes back about 4 steps later in a different format; the session can't end until it's right | `insertRetry` + `mutateForRetry` |
| **FSRS spaced repetition**, one long-term update per session, rated from response time instead of self-grading | `src/engine/scheduler.ts` (ts-fsrs) |
| **~85% success target** | Review difficulty steps up or down based on your last 20 answers |
| **Immediate contrastive feedback** | Push-to-talk: after you speak, you hear the native model, then your own attempt (kept in memory only, never stored) |
| **Sound pairs** | Pairs spelled differently run with text-to-speech: Swedish vowel length (glas/glass, väg/vägg, tak/tack, ful/full), Punjabi tone (ਘਰ/ਕਰ, ਘੋੜਾ/ਕੋੜਾ), dental/retroflex (ਤਾਲ/ਟਾਲ), double consonant (ਪਕਾ/ਪੱਕਾ). Pairs spelled the same (*anden* 🦆/👻, pitch accent) need real recordings |
| **Communicative tasks** | Short conversations using only words you know (mid-session and at the end), plus a capstone conversation once the whole unit is known. Answer by speaking or tapping; the other person recasts your mistakes |
| **No hearts, no streaks** | Mistakes never lock you out. Light XP/levels; activity shown as active days in the last 30, not a streak |
| **Script-aware typography** | Gurmukhi with its own line height from the research |

## What's new in v0.20: a calmer, happier look
- **One color.** Neutral grays and black plus a single sunny gold, in a few shades (`--gold-50` … `--gold-800` at the top of `src/styles.css`). Gold only means something: the next lesson, the main button, progress, XP and coins, celebrations.
- **Light by day, dark by night:** the app follows the phone's setting.
- **Quieter shapes:** no glows, 1px borders, smaller corners, lighter type weights.
- **Feedback:** "right" is the one calm green. A mistake is neutral gray, never red: information, not punishment.
- **Contrast:** text pairs are at least 4.5:1 (WCAG AA) in both modes.

## What's new in v0.19: ready for accounts and payments (still off)
Nothing changes for learners: everything is unlocked, with no login, and no keys or env vars are needed. The new pieces stay dormant until real sign-in and payments are added.
- **Name:** the app is installed as **LanguageApp** (a neutral placeholder; set it in `src/config/brand.ts` or `VITE_APP_NAME`). Already-installed icons keep the old name until reinstalled. `src/config/app.ts` holds the support email, domain, enabled packs (`VITE_PACKS=pa` gives a Punjabi-only build) and the subscription copy.
- **One record per learner:** each learner's data is now a single root, `lang:user:{uid}` (`schemaVersion`, `profile`, `settings`, `progress`, `fsrs`, `flags`), that maps 1:1 to a future `users/{uid}`. Device-wide settings live in `lang:device`. Old keys migrate on first open (checked before the old ones are removed). Only `src/services/storage.ts` touches browser storage; `mergeLocalToCloud` is a stub.
- **Plans:** `src/services/auth.tsx` (`useAuth`: guest / free / pro, mock, default Pro) and `src/engine/entitlements.ts` (`canAccessUnit`). Free = the first 2 spoken units of each language, the Gurmukhi script course and the songs. Open the app with `?dev=1` to switch plans in Settings and see the 🔒 badges and the upgrade sheet (`?dev=0` hides it).
- **Audio:** UI code goes through `src/audio/audioService.ts`. The order is pre-made file → TTS proxy (only if `VITE_TTS_PROXY_URL` is set; cached as `tts-proxy`) → Google Translate voice → device voice. `npx tsx scripts/pregenerate-audio.ts --dry-run` prints characters and cost per language. Replace the Google Translate fallback (an unofficial endpoint) with the proxy before charging money.
- **Account & legal:** Settings → *Account & my data*, plus Privacy · Terms · Refund links in the footer. All are marked **[DRAFT PLACEHOLDER]**.
- **Privacy (GDPR):** *Download my data (JSON)* exports the learner's whole record (Art. 20). *Delete my account & data* (type the name to confirm) removes that learner, and on the last learner also every `lang:*` key, the speech caches and any IndexedDB on the device (Art. 17); `api.deleteAccount()` is the stub for the server side. Voice recordings stay in memory only, and logs carry codes and ids, never names. Every key, cache and third party is listed in `docs/DATA_INVENTORY.md`; `src/engine/v19.test.ts` enforces the rules.
- **Stubs for later:** `.env.example` (all optional), `firebase.json` (SPA rewrite, long caching for `/audio/**`). GitHub Pages deploys exactly as before.

## What's new in v0.18: spoken Doabi
- **Punjabi now sounds like Doaba** (Jalandhar, Hoshiarpur and the diaspora) instead of textbook Punjabi, after a native speaker's review. What you read, hear and say is the same:
  - ਹੈ → ਆ, ਹਨ → ਨੇ, ਮੈਂ … ਹਾਂ → ਆਂ, ਤੁਸੀਂ … ਹੋ → ਓ, ਕਿਵੇਂ → ਕਿੱਦਾਂ, ਇਸ ਦਾ → ਇਹਦਾ, ਉਸ ਨੇ → ਉਹਨੇ, ਹੋਵੇਗਾ → ਹੋਊਗਾ (*tusi kiddaan?*, *ki haal aa?*).
  - Done by `scripts/doabi.ts` (rules and counts in the file; it can be re-run safely). Songs, sound pairs, the script course and the unit 16 news keep the formal forms; the news tip explains the difference.
  - Speaking the textbook form still counts as right (`textbookPunjabi()` in `src/engine/match.ts`).
  - Tests (`src/engine/v18.test.ts`) block Malwai forms (ਥੋਡਾ, ਬਾਈ…), the old spellings and textbook copulas outside the news.
- **The review fixes**: stories move to Jalandhar; the cat is ਮਾਨੋ; ਬੱਸ ਤੇ (by bus), ਚਾਹ ਪੀਈਏ?, ਪੈਰੀਂ ਪੈਣਾ, ਤੁਸੀਂ ਦਿਸ ਨਹੀਂ ਰਹੇ, ਬਿਲਕੁਲ ਠੀਕ ਆ (I agree), ਘਰਵਾਲੀ (wife); fewer ਧੰਨਵਾਦ with family; your partner gets ਤੂੰ / ਤੈਨੂੰ in unit 6; fairer answer choices in units 1–2; notes on ਨਿਆਣੇ, ਕੁੰਜੀ, *'ch* for ਵਿੱਚ and v said as b.
- **Phonetics everywhere**: partner recasts and story titles have their own spelling now (`recast_alt`, `title_alt`), so the review sheet has no empty phonetic cells. One spelling per word (*tusi*, *thand*, *gayi*, *aayi*), and low tone marked with a grave accent on the first letter (*kàr* for ਘਰ, *tùpp* for ਧੁੱਪ).
- **Listen & choose** shows the English big with a small picture (pictures only if *Show English* is off).
- **Build the sentence: say it instead.** Tap the tiles, or press the mic and say the whole sentence; a pass fills the tiles in order. Shown only where the phone can recognise speech.
- **Match pairs: drag and drop.** Drag a word onto its meaning (or the other way), or tap one then the other as before.

## What's new in v0.17: playful, personal
- **Practice tab** (Learn · Practice · Shop · Settings), only words you have met:
  - *Today's review*: up to 8 due words in a 3-minute mixed session that updates the memory schedule.
  - *Your mistakes*: words missed in the last 30 days; a word leaves the list once you get it right.
  - *Games*: **Match pairs** (word ↔ meaning boards), **Word rush** (45 s: hear a word, tap its picture; best score kept), **Sound pairs**, **Word bank** (every word met, by unit, tap to hear, filter new / shaky / solid).
  - *Talk again*: replay any conversation you have finished.
- **New lesson steps**: *Match pairs* after the review words, and *Word order* right after a grammar tip: English on top, the target sentence below, lines showing how the words move (*main Punjabi boldaa aan*: the verb goes last). Unit pages can show those pictures again (*How the words move*).
- **Ghar di gall-baat** (Punjabi, after Phase 1): 6 units for talking with the in-laws: greeting elders (*pairin painaa ji*, *jeonde raho*), at the table (*hor lao ji*, *bass ji, main rajj giaa*), health, family news, the video call (*aavaaz nahin aa rahi*), festivals and the gurdwara. Closed loop: only Phase 1 words plus the track's own (tested). **Not checked by a native speaker yet.**
- **Drawn pictures**: 41 simple SVG drawings (`src/ui/pics.tsx`, `"visual": "pic:<name>"`) replace emojis that didn't carry the meaning (*touch an elder's feet*, *I can't hear you*, *maybe*, *fika*…). They use theme colours, so they work in dark mode. `npm run audit:visuals` lists the words whose emoji is still weak; a test keeps every unit free of two words with the same picture.
- **Memory hooks** (Settings, off by default, English or Swedish): an optional "sounds like…" link on the new-word card and unit page, e.g. *chaah is chai*. About 30 Punjabi and 15 Swedish words have one.
- **Subtle motion**: steps slide in, right answers pop, misses shake, word tiles land, XP counts up. Everything is still under *reduce motion*.

## Back button (v0.16)
The phone's back button steps back inside the app (Settings → Home, unit page → Home, lesson → saved and Home); only on Home does it leave the app (`src/ui/back.ts`).

## How a unit is built (v0.13, closed loop since v0.14)
Since v0.14 the Swedish path is a **closed loop**: no word appears in a conversation before it is taught, conversations follow a length ramp, and lessons follow the 40/30/20/10 mix. New exercises: **Say the form** (see *en hund* + 🐕🐕, say *hundar*), **Story** (sentence by sentence with a picture), **Answer out loud** (questions about the story), **Open talk** (answer freely, then hear model answers). When the phone can't check speech (no recognition, or it missed twice) a **self-check** appears: record yourself, compare with the voice, and judge it. Each unit is one scene: its words plus a verb or describing word that make them combine, 10+ hand-written **combinations** (real sentences, max 8 words) that bend the words into their forms and reuse earlier units, and steps that use them (*Words together*: hear → meaning; *Build the sentence*: English → word tiles). Research basis, rules and audit: `docs/curriculum-design.md` (rules enforced by `src/engine/v13.test.ts`). **Since v0.16 a lesson walk checks it as the learner sees it** (`src/engine/taught.ts`, tested in `v16.test.ts`): 20 simulated learners per language go through every lesson of the path, retries included, and no step may show, play or ask for a word not met yet: picture choices only show words already met, a combination sentence needs every word known, the grammar tip waits until its examples are known, and a learner who skips ahead to a unit gets the story, sprint and open talk only once the earlier words are known.

## Learners, flags and review export
- **Learner names instead of a login:** on first open, type your name. Progress, settings and flags are kept per learner on this device until deleted (Settings → Account & my data). No password, no sync between devices yet.
- **🚩 Flag** any word or conversation line that looks wrong while playing (with an optional note).
- **Settings → Review & export:** the whole course (every word form, sentence, conversation line, reply, tip and song line) as **CSV** (Excel / Google Sheets), **JSON** (AI agents) or a **printable table** (Print → Save as PDF), with empty *verdict / correction / comment* columns. Deliberately wrong replies are marked `intended_error`. Flags appear on their rows. The deploy also publishes `export/sv-review.csv` / `export/pa-review.csv` (+ `.json`). A ready prompt for deep-research review: `docs/review-prompt.md`.

## Voice and speech
- **Google Cloud voices (recommended, on):** with the GitHub secret `GOOGLE_TTS_API_KEY`, the deploy generates every Swedish *and* Punjabi line with 4 Google Chirp 3 HD voices (Kore and Sulafat female, Charon and Iapetus male; `scripts/tts-voices.json`), played at random (switch any off in Settings → Voices) instead of Piper (`scripts/gen_audio_google.py`). **Cost model:** each line is stored as one mp3 per speaker, generated once and kept in the Actions cache; playing costs nothing. Only new or changed lines are billed, at *characters × speakers*. **Since v0.16 a new line gets only 2 speakers** (Kore and Charon, a woman and a man: `TTS_REQUIRED_VOICES=2`); the other two speakers' clips are kept where they already exist but never paid for again. Every clip gets 350 ms of silence in front (ffmpeg, no API cost): phones swallow the start of a sound, which made short words like *Ja* or *ji* come out as a click. The generator stops itself at 900k characters a month (`TTS_MONTH_CAP`), under Google's free 1M; lines made after that play with the fallback voice until the next month. (Up to v0.15 there were 8 speakers; cutting to 4 kept the existing clips and halved the site's size.) It paces itself under Google's per-minute quota and stops after 25 minutes; the next deploy continues where it stopped.
- **Choosing voices:** Settings → Voices plays a sample of every available speaker (made by `--samples`); star favourites and copy the list. Put the names in `scripts/tts-voices.json` (`{"sv": [...], "pa": [...]}`, empty = auto-pick) and redeploy: only that language is regenerated.
- **Voice:** pre-generated audio files first (Google Chirp 3 HD, or **Piper** as the free fallback without the key, `scripts/gen_audio.py`), then Google Translate's voice online, then a device voice *only* if it is really Swedish. An English voice never reads Swedish; if no voice is available a warning shows instead.
- **Budget:** the generator stops at 900k characters a month (`TTS_MONTH_CAP`, counted in `usage.json` next to the clips); the free tier is 1M. Lines without a clip use the Google Translate voice until the next month.
- **Offline:** each lesson fetches its clips when it starts (in the voices it will use); the app keeps up to 6,000 clips. Offline it prefers a voice it already has.
- **Push-to-talk:** hold the mic button and speak (or tap once; it stops after a 1.6 s pause). It waits up to 8 s for you to start, and keeps listening if the phone gives up early. Punjabi answers are matched by sound, whatever script the phone writes them in (Gurmukhi, Hindi script or Latin), and what it heard is shown in the easy spelling. In the 60-second sprint, after two misses you can tap **✓ I said it**, and **Finish now** ends it early. Uses the browser's speech recognition, so it works best in Chrome. It checks that you were *understood*, not your accent: speech-to-text auto-corrects towards real words.

## Not built yet
- **Accent scoring:** Microsoft Azure Pronunciation Assessment (acoustic, phoneme-level; not an LLM) is the best ready-made candidate. Needs a paid key and a small backend.
- **Punjabi audio:** Google Chirp 3 HD pa-IN (Preview). If it disappoints: Azure neural voices Vaani / Ojas as plan B. Aksharamukha for Gurmukhi↔Shahmukhi conversion.
- Real recordings for tone/accent pairs. Real sign-in, payments and sync between devices (the seams exist since v0.19; progress still lives in the browser).

## Tools considered and skipped
Full-stack Duolingo clones (Next.js + Postgres + auth + Stripe): too heavy for a local-first prototype; we borrowed their course/unit and shop patterns instead. AI voice tutors and LLM prompt kits: no AI engine by design. SM-2 schedulers: FSRS is better and already in use.

## Adding or changing content
Everything language-specific lives in `src/content/packs/`, validated by `src/content/schema.ts`. Swedish is split into `sv/pack.json` (settings, courses, ramp, mix) and one file per unit in `sv/units/` (`01-hej.json` … `20-tycker.json`, each with its own words; `90-extra.json` holds the earlier units), put together by `src/content/assemble.ts`. Punjabi is split the same way (`pa/pack.json`, `pa/units/01-salaam.json` … `20-khiaal.json`, `30-pairi.json` … `35-tihaar.json` for Ghar di gall-baat, `80-gurmukhi.json`, `85-geet.json`); after editing it, run `npx tsx scripts/fill-phonetic.ts` to add the easy spelling to new lines (fix words it spells wrong in `EXCEPTIONS` in `src/content/translit.ts`). `npm run build` refuses to build a pack that doesn't match the schema, and `npm run validate` prints each language's difficulty curve and fails on any untaught word (have a native speaker check Punjabi; it is **not verified**).

## Syllabus
Home shows the whole program in order. Swedish: the 20-unit path, then Extra övning. Punjabi: the same 20-unit path, then the bonus script course. Every unit has a small grammar "💡 Aha!" with examples.

## Punjabi
Phonetics first: the easy spelling is the main text and the Gurmukhi sits small underneath (Settings → Script →
*Gurmukhi first* swaps them back; *Show Gurmukhi under the spelling* hides it). The path never asks you to spell
with Gurmukhi letters. The bonus **Read Gurmukhi** course teaches the script in three units (10 letters + ਅ,
the vowel signs on ਕ, first real words), with a **Read it** exercise: see the script, pick how it sounds. All
Punjabi content is a demo, not yet checked by a native speaker.

## Curriculum
`docs/curriculum-prompt.md` is a ready prompt for Gemini Deep Research: a language-neutral, CEFR-anchored curriculum that each language pack fills in with its own words, grammar and culture.

## Development (optional)
```bash
npm install
npm run dev      # local dev server
npm test         # engine unit tests
npm run build    # validate packs + typecheck + build
```
