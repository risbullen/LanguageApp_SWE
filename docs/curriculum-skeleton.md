# Curriculum skeleton: 20 language-neutral units (v0.14)

The Swedish path (`src/content/packs/sv/`) fills these 20 slots. Punjabi (and any later language) fills the same
slots with its own words, grammar and culture, so the engine, the tests and the lesson mix stay the same. The rules
that apply to every slot (0 untaught words, 5–8 chunks, dialogue ramp, 40/30/20/10 mix) are in
`docs/curriculum-design.md`.

**How to fill a slot**

- 5–8 **chunks**: whole phrases where a learner needs them ("How are you?" is one chunk that teaches *how*, *are*,
  *you*). The function words of the language (pronouns, the verb "to be", negation, question words, linking
  words) must arrive inside chunks early, because every later conversation needs them.
- 10+ **combinations**: real sentences, ≤ 8 words, 30 %+ reusing earlier units.
- A **capstone conversation** (all words of the unit) and **two short ones** (only the words they `require`),
  3 replies a turn: one good, one realistic slip with a recast, one off-topic.
- Check with `npm run validate`: it prints the difficulty curve and fails on any untaught word.
- Names and places go in the pack's `proper_nouns`; characters in `characters`.

**Dialogue ramp:** units 1–4 ≤ 3 turns of ≤ 5 words · 5–8 ≤ 4 / 7 · 9–11 ≤ 5 / 9 · 12–15 ≤ 6 / 10 · 16–20 ≤ 8 / 12.

## Phase 1 · Survival and instant conversation (A0 → A1)

| # | Goal ("I can …") | Functions and chunks to cover | Grammar to notice | Swedish |
|---|---|---|---|---|
| 1 | greet, thank, say goodbye | hello, goodbye, good morning, thanks, here you go, yes, no | none: whole chunks | Hej! |
| 2 | ask how someone is and say how I feel | how are you, I'm fine, and you?, not so good, I'm tired, a little, poor you | "I am" + adjective | Hur mår du? |
| 3 | introduce myself, ask a name | my name is, what's your name, nice to meet you, where are you from, I live in, I speak a little … | question words, negation | Vem är du? |
| 4 | order at a café | coffee/tea (or the local drink), or, a sweet, a glass of water, can I have …?, with milk, anything else? | polite request, "a/an" (gender if any) | Fika |
| 5 | keep a conversation going when lost | I don't understand, slowly please, say it again, what does … mean, how do you say …, excuse me, sorry, can you help me | imperatives / polite forms | Förstår inte |

## Phase 2 · Daily life, family and active grammar (A1 → A2)

| # | Goal | Functions and chunks | Grammar | Swedish |
|---|---|---|---|---|
| 6 | talk at home with a partner | my husband/wife, darling, I love you, too, at home, the keys, here/there, do you want …? | "the" form of a noun, "want" | Hemma |
| 7 | make plans | today, tomorrow, shall we …?, what are you doing, at (time), numbers 1–3, gladly, see you! | future with "shall/will", time | Planer |
| 8 | ask the way and use transport | how do I get to …, the station, the bus, the train, take, left, right, straight ahead | prepositions of direction | Vägen dit |
| 9 | shop and pay | what does it cost, currency, numbers to 100, I'll take it, expensive, can I pay by card, thanks a lot | adjective agreement (if any) | I affären |
| 10 | eat with family and thank the cook | the food, good/delicious, thanks for the meal, it was …, can you pass …, two dishes, cheers | past of "to be" | Middag hos svärmor |
| 11 | **grammar workshop**: say the forms | 4 everyday nouns + 4 describing words already met | the language's main noun/adjective inflection, *said* (transform drills) | Böjda former |

## Phase 3 · Storytelling and graded micro-fiction (A2)

| # | Goal | Functions and chunks | Grammar | Swedish |
|---|---|---|---|---|
| 12 | say what I did yesterday | yesterday, did, ate, drank, slept, met, then, but | **past tense**, said (transform present ↔ past); word order after a time word | Igår |
| 13 | follow a story about a day, answer questions | woke up, breakfast, went, work, cooked, in the evening, he/she, came/took | third person; **story** 100–150 words + 4 spoken questions | Anna igår |
| 14 | follow a story about a problem | missed, wait for, call, it's raining, angry/happy, late, home | past in a narrative; **story** | Kim missade tåget |
| 15 | say where things are; follow a search story | gone, look for, found, under, behind, the garden, the bed, I don't know | prepositions of place; **story** | Katten är borta |

## Phase 4 · News, humour and cultural nuance (A2 with B1 topics)

| # | Goal | Functions and chunks | Grammar | Swedish |
|---|---|---|---|---|
| 16 | understand a short easy news item; talk weather | the news, the weather, snow, cold, degrees, minus, the schools, closed | passive/participle "closed" or the local equivalent; **news** 60–100 words | Nyheter |
| 17 | small talk at work | work, colleague(s), meeting, lunch, have a nice weekend, day off, Friday, Monday | days, "on Friday" | På jobbet |
| 18 | joke about false friends | 3–4 words that look like English but mean something else, joke, laugh, saw, English | the language's real false friends | Roliga ord |
| 19 | follow the unwritten rules at someone's home | the local "just right"/modesty idea, think/believe, quiet, the queue, take off shoes, on time, important | "I think that …" | Oskrivna regler |
| 20 | give an opinion and talk freely | what do you think, I agree, because, maybe, actually, likes, difficult, easy | linking words; **open talk** (3 prompts with model answers) | Vad tycker du? |

## Punjabi notes (built in v0.15: `src/content/packs/pa/`)

- Same 20 slots, phonetics first (easy spelling shown, Gurmukhi small); the Gurmukhi script course is a bonus after the path.
- Slot 4 is ਚਾਹ (tea) instead of coffee; slot 10 can be a meal with ਸੱਸ; slot 19 covers ਜੀ / ਤੁਸੀਂ politeness and
  taking off shoes; slot 18 uses Punjabi–English look-alikes.
- Slot 11 drills gender/number agreement (ਮੁੰਡਾ/ਮੁੰਡੇ, ਕੁੜੀ/ਕੁੜੀਆਂ, ਵੱਡਾ/ਵੱਡੀ) and slot 12 the ਨੇ past with
  agreement to the object.
- `pa` has the same `dialogue_ramp`, so the curriculum check enforces the closed loop for Punjabi too (0 untaught).
