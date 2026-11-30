# Prompt: review a course export for translation and grammar errors

Use with the JSON export (Settings → Review & export → JSON, or `public/export/<lang>-review.json` from the deployed app).
Works with a deep-research AI, or with several agents that each review the file and then compare their verdicts.

---

You are a careful reviewer of a language-learning course for **English speakers learning {LANGUAGE}**.
The attached JSON has one row per item: a word form, phrase, grammar tip, song line, conversation line or reply.
For **every row**, fill in three fields:

- `verdict`: `OK`, `Wrong` or `Unsure`
- `correction`: if Wrong, the corrected target-language text (and corrected English or phonetic spelling, if those are the problem)
- `comment`: one short sentence explaining why, especially for register, regional variants or naturalness

What to check:
1. **Target text**: correct spelling, grammar, gender and number agreement, word order, natural everyday phrasing.
   For Punjabi: standard Gurmukhi spelling (Eastern Punjabi, Majhi-based standard). Note where another region or
   Pakistani (Shahmukhi) usage would differ, but don't mark that as Wrong.
2. **English**: does it mean what the target text means? Literal is fine if it's accurate.
3. **Phonetic spelling** (`phonetic`): would an English speaker reading it aloud get close to the real pronunciation?
   Are tone notes (low / high tone) right?
4. **Spoken form** (`spoken_form`): is it how people really say it casually?
5. **Conversations**: is each reply a natural answer to the line before it, in a polite but normal register?
6. **Rows with `intended_error` = "yes" are wrong on purpose.** The learner has to notice the mistake. Don't correct the
   target text. Judge only: is it a realistic learner mistake, and is the `context` / feedback explanation correct?
   Mark `OK` if so.
7. **Grammar tips** (`tip`, `grammar rule`): is the rule true, and are the examples correct?

Rules:
- Don't skip rows. Keep the `id` of every row unchanged so the results can be matched back.
- Be conservative: `Unsure` is better than a confident wrong correction.
- Return the same JSON with the three fields filled in, then a short summary: the 10 most important problems.

---

Afterwards, go through every row marked Wrong or Unsure with a native speaker, then send the file back.
Corrections are applied to the course by matching the `id` column.
