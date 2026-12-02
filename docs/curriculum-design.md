# Curriculum design: how a unit is built (v0.13)

Why this exists: a learner noticed that a unit taught its words but rarely **combined** them. Sentences came
from generic frames ("Jag vill ha en mamma", "ਮੈਨੂੰ ਭਰਾ ਪਸੰਦ ਹਨ"), and words were seldom bent into new
forms or reused later. This document summarises the research the app now follows, the rules derived from
it (all enforced by tests), and an audit before/after.

## What the research says

| Finding | Source | What it means for a unit |
|---|---|---|
| **Thematic clusters beat semantic sets.** Words from one scene (frog, green, hop, pond) are learnt more easily than unrelated words; sets of near-neighbours taught together (all colours, all fruits, knife/fork/spoon) interfere with each other. Later studies are mixed, and spacing related words apart reduces interference. | Tinkham 1993, 1997; Waring 1997; Sarıoğlu & Yıldırım 2018; Nakata & Suzuki 2019 | A unit is **one scene**: the things in it *and* what you do with them and say about them (cup, coffee, warm, tasty, drink). Near-synonyms and long category lists are split across units. |
| **Many encounters, in varied contexts.** Around 6–12 meetings are needed for a word to stick; varied contexts work better than repeating the same sentence. | Webb 2007, 2008; Elgort et al. 2018 | Each word meets the learner in several **different** sentences: its own drills, the combinations, the conversations, the sprint, and later units. |
| **Chunks and collocations.** Learners remember and reuse multi-word units (en kopp kaffe, ਗਰਮ ਚਾਹ) better than isolated words. | Nation 2013; Boers & Lindstromberg 2009 | Combinations use the word pairs people actually say, never artificial ones ("the fish is happy"). |
| **Generative use / involvement.** Using a word in a new sentence (production, choosing, building) beats only seeing it. | Joe 1998; Laufer & Hulstijn 2001 | Every lesson has the learner **build** a combination and **hear** another; the sprint asks for many sentences. |
| **Spaced, spiral recycling.** Coming back to words after a gap, in new material, strengthens them. | Cepeda et al. 2006; Nation 2013 | Later units reuse earlier units' words in their combinations and conversations (FSRS already spaces the reviews). |

## Rules (tests in `src/engine/v13.test.ts`)

1. **One scene per unit.** ~6 core words; a unit of nouns also gets at least one verb or describing word that
   makes them combine (Fika + *varm, god, kaffe*; ਚਾਹ ਪਾਣੀ + *ਗਰਮ, ਠੰਢਾ*). These "glue" words come last in the
   unit, so first lessons stay short.
2. **Encounters.** Every core word appears in **4+ different sentences** of its unit (combinations + conversation
   lines), on top of its own drills (hear, pick, say, build).
3. **Recycling.** At least **30 %** of a unit's combinations reuse words from earlier units.
4. **Real sentences only.** 10+ hand-written combinations per unit, max 8 words, each something a person would
   really say in that scene, with English (and the phonetic spelling for Punjabi). The generic frames are gone.
5. **Bend and twist.** Combinations use the forms, not only the base word: koppar/kaffet/varmt/goda;
   ਠੰਢਾ/ਠੰਢੀ/ਠੰਢੇ agreeing with ਪਾਣੀ/ਚਾਹ/ਸਮੋਸੇ; past tenses that agree with the thing eaten (ਰੋਟੀ ਖਾਧੀ, ਸਮੋਸੇ ਖਾਧੇ).

## In a lesson

- **Words together** (hear a combination, pick its meaning) and **Build the sentence** (English → word tiles)
  use only combinations whose unit words the learner has met. Building a sentence replaces the single-word
  tiles, so lessons stay ≤ 15 steps and ≥ 70 % listening/speaking.
- The speaking sprint uses the unit's combinations and phrases.
- Combinations are in the review export (`item_type: combination`) for native-speaker checking.

## Audit

| | Before (v0.12) | After (v0.13) |
|---|---|---|
| Sentence source for drills / sprint | generic frames: 24 per noun unit, e.g. "Jag ser tre mammor", "ਇਹ ਭਰਾ ਹਨ" | 169 Swedish + 182 Punjabi hand-written combinations |
| Sentences per word, within its unit (min / median) | Swedish 2 / 6, Punjabi 0 / 6 (e.g. *pojke* 2, ਦੌੜਨਾ 0) | Swedish 4 / 9, Punjabi 4 / 10 |
| Combinations reusing earlier units | none (frames only used one word) | Swedish 81 % average, Punjabi 73 % average (every unit ≥ 30 %) |
| Verbs / describing words in noun scenes | none | 9 Swedish, 8 Punjabi glue words |

Still to do: write combinations for each new unit as the syllabus grows (the tests require them), and have a
native speaker review the Punjabi combinations (export CSV).

## Sources

- Tinkham, T. (1993). Sequencing vocabulary for second-language learning. *System*, 21(3). / (1997) The effects of semantic and thematic clustering on the learning of second language vocabulary. *Second Language Research*, 13(2). https://ideals.illinois.edu/items/19069
- Waring, R. (1997). The negative effects of learning words in semantic sets. *System*, 25(2).
- Nakata, T. & Suzuki, Y. (2019). Effects of massing and spacing on the learning of semantically related and unrelated words. *SSLA*, 41(2). https://www.cambridge.org/core/product/F58BA8D70385603B9C42E408BFCB8A10
- Sarıoğlu, M. & Yıldırım, A. (2018). Category effects of vocabulary presentation. https://dergipark.org.tr/en/download/article-file/440041
- Webb, S. (2007). The effects of repetition on vocabulary knowledge. *Applied Linguistics*, 28(1). Webb, S. (2008). The effects of context on incidental vocabulary learning. *Reading in a Foreign Language*, 20(2). https://scholarspace.manoa.hawaii.edu/items/39e9d5f1-ad45-44cf-ab2e-4a6924dad6bd/full
- Elgort, I. et al. (2018). Contextual word learning during reading in a second language. *SSLA*, 40(2). https://cambridge.org/core/services/aop-cambridge-core/content/view/38C4DF9E3600B6FF3F37B7D37E8D9786/S0272263117000109a.pdf/contextual_word_learning_during_reading_in_a_second_language.pdf
- Laufer, B. & Hulstijn, J. (2001). Incidental vocabulary acquisition in a second language: the construct of task-induced involvement. *Applied Linguistics*, 22(1).
- Joe, A. (1998). What effects do text-based tasks promoting generation have on incidental vocabulary acquisition? *Applied Linguistics*, 19(3).
- Nation, I.S.P. (2013). *Learning Vocabulary in Another Language* (2nd ed.). Cambridge University Press.
- Boers, F. & Lindstromberg, S. (2009). *Optimizing a Lexical Approach to Instructed Second Language Acquisition*. Palgrave.
- Cepeda, N. et al. (2006). Distributed practice in verbal recall tasks. *Psychological Bulletin*, 132(3).
