import { z } from 'zod';

/**
 * Universal language content pack.
 * Simplified from the research "UniversalLanguageContentPack" schema: one engine,
 * many languages. Everything language-specific lives in the pack, never in code.
 */

export const ScriptId = z.enum(['Latin', 'Gurmukhi']);
export type ScriptId = z.infer<typeof ScriptId>;

/** A written form: canonical text in the pack's primary script, plus optional alternates. */
const Form = z.object({
  tag: z.string(), // e.g. indef_sg, def_sg, indef_pl, def_pl, direct_sg, oblique_sg
  text: z.string(), // primary script
  alt: z
    .object({
      Latin: z.string().optional(), // pedagogical transliteration
      /** Easy English-style spelling for reading aloud, e.g. ਘੋੜਾ → "ghoraa (low tone)" */
      Phonetic: z.string().optional(),
    })
    .partial()
    .optional(),
  ipa: z.string().optional(),
  /** Length (in grapheme clusters) of the stem; the rest is the inflection ("bent form"). */
  stem: z.number().int().nonnegative().optional(),
  /** English meaning: the prompt (English-first), and confirmation after answering. */
  en: z.string().optional(),
  /** How it's actually said in casual speech, e.g. "Ja e trött å hungri". Also accepted when speaking. */
  spoken: z.string().optional(),
  /** What the voice reads, if not the text itself, e.g. a lone letter ਤ is read by its name ਤੱਤਾ. */
  say: z.string().optional(),
  /** Picture-sentence: each word (or chunk) with its emoji, e.g. [["Jag","🙋"],["gillar","👍"],["fisk","🐟"]] */
  parts: z.array(z.tuple([z.string(), z.string()])).optional(),
});
export type Form = z.infer<typeof Form>;

const Lexeme = z.object({
  id: z.string(),
  visual: z.string(), // emoji / image key — meaning comes from this, never from an L1 gloss
  pos: z.enum(['noun', 'verb', 'adjective', 'phrase', 'particle', 'pronoun', 'adverb', 'letter']),
  gender: z.string().optional(),
  article: z.string().optional(), // e.g. "en" / "ett"
  forms: z.array(Form).min(1),
  prosodic_class: z
    .enum(['accent_1', 'accent_2', 'level', 'low_rising', 'high_falling'])
    .optional(),
  note: z.string().optional(), // analytical-mode only
  gloss: z.string().optional(), // English base form, e.g. "eat" (used to build English sentences)
  /** Other inflections, only to recognise the word inside sentences (e.g. dricka, drick; ਪੀਤੀ, ਪੀਤੇ). */
  also: z.array(z.string()).optional(),
  /** Optional memory hook ("sounds like…"), per learner language. Shown only when the setting is on. */
  hooks: z.object({ en: z.string().optional(), sv: z.string().optional() }).optional(),
});
export type Lexeme = z.infer<typeof Lexeme>;

const MinimalPairSide = z.object({
  id: z.string(),
  text: z.string(),
  alt: Form.shape.alt,
  visual: z.string(),
  label: z.string(), // e.g. "Accent 1", "low-rising tone"
  /**
   * Recorded audio file. Required for the drill to run: text-to-speech pronounces both
   * sides of a pitch-accent pair identically, so a TTS-only drill would be misleading.
   */
  audio: z.string().optional(),
});

const DialogueChoice = z.object({
  text: z.string(),
  alt: Form.shape.alt,
  next: z.string().nullable(), // null = dialogue ends
  /** ok = pragmatically appropriate; "meh" = understood but off; "no" = breaks the exchange */
  fit: z.enum(['ok', 'meh', 'no']),
  feedback: z.string().optional(), // English UI explanation, shown after choice
  recast: z.string().optional(), // interlocutor's corrective recast in target language
  recast_alt: Form.shape.alt, // its spelling in other scripts (Punjabi: the easy phonetic spelling)
  en: z.string().optional(),
  spoken: z.string().optional(),
  recast_en: z.string().optional(),
  /** social register of this reply, e.g. du vs ni, ਤੂੰ vs ਤੁਸੀਂ */
  register: z.enum(['intimate', 'informal', 'polite', 'formal']).optional(),
});

const DialogueNode = z.object({
  id: z.string(),
  speaker: z.string(), // emoji of interlocutor
  visual: z.string().optional(), // what the speaker is pointing at / showing
  line: z.string(),
  alt: Form.shape.alt,
  en: z.string().optional(),
  spoken: z.string().optional(),
  choices: z.array(DialogueChoice).min(1),
});

const Dialogue = z.object({
  scene: z.string(), // English goal for the task, e.g. "You're at a café"
  start: z.string(),
  nodes: z.array(DialogueNode).min(1),
});
export type Dialogue = z.infer<typeof Dialogue>;

const Unit = z.object({
  id: z.string(),
  title: z.string(),
  visual: z.string(),
  lexicon_ids: z.array(z.string()).default([]),
  /** Part of the syllabus but not built yet: shown as a gray frame on Home, not playable. */
  planned: z.boolean().optional(),
  /** Subscription tier. Unset: the default rule in src/engine/entitlements.ts decides. */
  tier: z.enum(['free', 'pro']).optional(),
  /** One line: what you'll be able to do after this unit (shown on Home). */
  about: z.string().optional(),
  /** One-off tip shown once, for units without a two-form grammar contrast (e.g. word order). */
  tip: z.string().optional(),
  /** Examples shown big under the tip: [target, English, optional phonetic spelling]. */
  tip_examples: z.array(z.tuple([z.string(), z.string()]).rest(z.string())).optional(),
  /**
   * Combinations: short, natural sentences that put this unit's words together with each other
   * and with earlier units' words (the "bent and twisted" vocabulary). Used for listening,
   * sentence building and the speaking sprint.
   */
  combos: z
    .array(
      z.object({
        text: z.string(),
        en: z.string(),
        alt: Form.shape.alt,
        /**
         * Word-order picture (optional): the sentence in chunks, in target order, each with its
         * English meaning, plus the order those English chunks take in English (indexes into pairs).
         * "ਮੈਂ ਪੰਜਾਬੀ ਨਹੀਂ ਬੋਲਦਾ" → pairs I / Punjabi / don't / speak, en_order [0, 2, 3, 1].
         */
        gloss: z.object({ pairs: z.array(z.tuple([z.string(), z.string()])).min(2), en_order: z.array(z.number().int()) }).optional(),
      }),
    )
    .default([]),
  /** Song unit: learn a song line by line. */
  song: z
    .object({
      title: z.string(),
      lines: z.array(z.object({ text: z.string(), gap: z.string(), visual: z.string(), en: z.string().optional(), alt: Form.shape.alt })).min(1),
    })
    .optional(),
  grammar_focus: z
    .object({
      contrast: z.tuple([z.string(), z.string()]), // two form tags to contrast
      rule: z.string(), // micro-rule revealed AFTER structured input, never before
    })
    .optional(),
  article_cloze: z.boolean().optional(), // drill the article (en/ett) as a cloze
  minimal_pairs: z.array(z.tuple([MinimalPairSide, MinimalPairSide])).optional(),
  /** Path phase (1 survival … 4 news & culture): shown on Home. */
  phase: z.number().int().min(1).max(9).optional(),
  /** "I can …" statement for the unit. */
  can_do: z.string().optional(),
  /** Graded story or easy news item: heard sentence by sentence, then spoken questions. */
  story: z
    .object({
      kind: z.enum(['story', 'news']),
      title: z.string(),
      title_alt: Form.shape.alt,
      sentences: z.array(z.object({ text: z.string(), en: z.string(), visual: z.string(), alt: Form.shape.alt })).min(1),
      questions: z.array(z.object({ text: z.string(), en: z.string(), answers: z.array(z.string()).min(1), alt: Form.shape.alt })).default([]),
    })
    .optional(),
  /** Open talk: a question to answer freely, with model answers shown afterwards. */
  prompts: z.array(z.object({ text: z.string(), en: z.string(), models: z.array(z.string()).min(1), alt: Form.shape.alt })).optional(),
  /** Capstone: needs every word of the unit. */
  dialogue: Dialogue.optional(),
  /** Short conversations that only need a few words — used mid-session and early on. */
  mini_dialogues: z.array(Dialogue.extend({ id: z.string(), requires: z.array(z.string()).min(1) })).optional(),
});
export type Unit = z.infer<typeof Unit>;

const Course = z.object({
  id: z.string(),
  title: z.string(),
  emoji: z.string(),
  tagline: z.string(),
  /** CEFR-based track (A1 spoken core → C1 nuance), a free "extra practice" course, or a buyable mini-course */
  level: z.enum(['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'extra', 'mini']), // A0 = learning the script
  price: z.number().int().positive().optional(), // in coins; only mini-courses are bought
  unit_ids: z.array(z.string()).default([]),
  coming_soon: z.boolean().optional(), // shown on the journey bar, no lessons yet
});
export type Course = z.infer<typeof Course>;

export const Pack = z
  .object({
    pack_id: z.string().regex(/^[a-z]{2,3}-[a-z]{2,3}-\d+\.\d+\.\d+$/),
    name: z.string(),
    flag: z.string(),
    source_language: z.string(),
    target_language: z.string(),
    tts_lang: z.string(), // BCP-47 for speechSynthesis, e.g. sv-SE
    verified_by_native: z.boolean(),
    script_metadata: z.object({
      primary_script: ScriptId,
      supported_scripts: z.array(ScriptId).min(1),
      /** The script shown first. For Punjabi: Latin = the easy phonetic spelling, with Gurmukhi small underneath. */
      default_script: ScriptId.optional(),
      has_pitch_or_tone: z.boolean(),
      tone_type: z.enum(['none', 'lexical_pitch_accent', 'contour_tone']),
    }),
    /** How each form tag is shown visually, with {v} replaced by the lexeme visual. */
    form_visuals: z.record(z.string(), z.string()),
    lexicon: z.array(Lexeme).min(1),
    units: z.array(Unit).min(1),
    courses: z.array(Course).min(1),
    /**
     * Sentence frames for the speaking sprint, filled with a unit's words. Placeholders:
     * {tag} = that form's text (e.g. {def_sg}), {en:tag} = its English, {ph:tag} = its phonetic spelling, {article}, {v} = the word's picture.
     * A frame is used for a word only if the word has every form tag the frame needs.
     */
    sprint_frames: z
      .array(z.object({ needs: z.array(z.string()), text: z.string(), visual: z.string(), en: z.string().optional(), ph: z.string().optional() }))
      .default([]),
    /** "english": conversations show the English of every line and reply (for a hard new language). */
    dialogue_support: z.enum(['none', 'english']).default('none'),
    /** Recurring characters: speaker emoji → name, so the same people show up across lessons. */
    characters: z.record(z.string(), z.string()).default({}),
    /** Names and places that may appear in conversations without being taught. */
    proper_nouns: z.array(z.string()).default([]),
    /** Conversation length by unit position on the main path: up to unit N, at most this many turns and words per line. */
    dialogue_ramp: z.array(z.object({ upto: z.number().int().positive(), turns: z.number().int().positive(), words: z.number().int().positive() })).default([]),
    /** Target share of each exercise family in a lesson (sums to 1). */
    exercise_mix: z
      .object({ listen: z.number(), speak: z.number(), build: z.number(), talk: z.number() })
      .default({ listen: 0.4, speak: 0.3, build: 0.2, talk: 0.1 }),
  })
  .superRefine((pack, ctx) => {
    const ids = new Set(pack.lexicon.map((l) => l.id));
    if (ids.size !== pack.lexicon.length) ctx.addIssue({ code: 'custom', message: 'duplicate lexeme id' });
    for (const u of pack.units) {
      for (const id of u.lexicon_ids)
        if (!ids.has(id)) ctx.addIssue({ code: 'custom', message: `unit ${u.id}: unknown lexeme ${id}` });
      if (u.grammar_focus)
        for (const tag of u.grammar_focus.contrast)
          if (!pack.form_visuals[tag])
            ctx.addIssue({ code: 'custom', message: `unit ${u.id}: no form_visual for ${tag}` });
      const dialogues = [...(u.dialogue ? [{ id: 'capstone', ...u.dialogue }] : []), ...(u.mini_dialogues ?? [])];
      for (const d of dialogues) {
        const nodeIds = new Set(d.nodes.map((n) => n.id));
        if (!nodeIds.has(d.start)) ctx.addIssue({ code: 'custom', message: `unit ${u.id}/${d.id}: dialogue start missing` });
        for (const n of d.nodes)
          for (const c of n.choices)
            if (c.next && !nodeIds.has(c.next))
              ctx.addIssue({ code: 'custom', message: `unit ${u.id}/${d.id}: bad dialogue link ${c.next}` });
        for (const id of ('requires' in d ? (d.requires as string[]) : []))
          if (!ids.has(id)) ctx.addIssue({ code: 'custom', message: `unit ${u.id}/${d.id}: unknown required word ${id}` });
      }
    }
    const unitIds = new Set(pack.units.map((u) => u.id));
    for (const c of pack.courses) {
      for (const id of c.unit_ids) if (!unitIds.has(id)) ctx.addIssue({ code: 'custom', message: `course ${c.id}: unknown unit ${id}` });
      if (c.level === 'mini' && !c.price) ctx.addIssue({ code: 'custom', message: `course ${c.id}: mini-courses need a price` });
      if (!c.coming_soon && !c.unit_ids.length) ctx.addIssue({ code: 'custom', message: `course ${c.id}: needs units or coming_soon` });
    }
    for (const u of pack.units) {
      if (!u.planned && !u.lexicon_ids.length && !u.song && !u.dialogue)
        ctx.addIssue({ code: 'custom', message: `unit ${u.id}: needs words, a song or a dialogue` });
      for (const line of u.song?.lines ?? [])
        if (!line.text.includes(line.gap)) ctx.addIssue({ code: 'custom', message: `unit ${u.id}: song gap "${line.gap}" not in line` });
    }
    for (const l of pack.lexicon)
      for (const f of l.forms)
        if (!pack.form_visuals[f.tag])
          ctx.addIssue({ code: 'custom', message: `lexeme ${l.id}: no form_visual for ${f.tag}` });
  });
export type Pack = z.infer<typeof Pack>;
