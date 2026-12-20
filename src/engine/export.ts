import type { Pack } from '../content/schema';

/**
 * The whole course as review rows: every letter, word form, phrase, grammar tip, song line,
 * conversation line and reply, in course order. For checking translations with AI tools and
 * native speakers (CSV for spreadsheets, JSON for agents). Ids are stable, so flags made in the
 * app and reviewers' verdicts can be matched back to the pack.
 */
export interface ReviewRow {
  id: string;
  language: string;
  level: string;
  course: string;
  unit: string;
  item_type:
    | 'unit'
    | 'tip'
    | 'tip example'
    | 'grammar rule'
    | 'letter'
    | 'word'
    | 'phrase'
    | 'sound pair'
    | 'song line'
    | 'combination'
    | 'story title'
    | 'story sentence'
    | 'question'
    | 'prompt'
    | 'scene'
    | 'conversation line'
    | 'reply'
    | 'recast';
  target: string;
  phonetic: string;
  spoken_form: string;
  english: string;
  /** form tag, scene, feedback: what a reviewer needs to judge the line */
  context: string;
  /** "yes" for replies that are wrong ON PURPOSE (grammar slip / off-topic): don't correct them */
  intended_error: '' | 'yes';
  flagged_by: string;
  flag_note: string;
  /** left blank for reviewers: OK / Wrong / Unsure */
  verdict: string;
  correction: string;
  comment: string;
}

export const REVIEW_COLUMNS: (keyof ReviewRow)[] = [
  'id',
  'language',
  'level',
  'course',
  'unit',
  'item_type',
  'target',
  'phonetic',
  'spoken_form',
  'english',
  'context',
  'intended_error',
  'flagged_by',
  'flag_note',
  'verdict',
  'correction',
  'comment',
];

export interface Flag {
  id: string;
  text: string;
  note: string;
  by: string;
  at: string;
}

const LEVEL_ORDER = ['A0', 'A1', 'A2', 'B1', 'B2', 'C1', 'extra', 'mini'];

type Alt = { Phonetic?: string } | undefined;

export function reviewRows(pack: Pack, flags: Flag[] = []): ReviewRow[] {
  const lex = new Map(pack.lexicon.map((l) => [l.id, l]));
  const rows: ReviewRow[] = [];
  const courses = [...pack.courses].sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
  const placed = new Set<string>();
  const exported = new Set<string>();
  const order: { unitId: string; level: string; course: string }[] = [];
  for (const c of courses)
    for (const id of c.unit_ids)
      if (!placed.has(id)) {
        placed.add(id);
        order.push({ unitId: id, level: c.level, course: c.title });
      }
  for (const u of pack.units) if (!placed.has(u.id)) order.push({ unitId: u.id, level: '', course: '' });

  for (const { unitId, level, course } of order) {
    const u = pack.units.find((x) => x.id === unitId)!;
    const add = (r: Partial<ReviewRow> & Pick<ReviewRow, 'id' | 'item_type' | 'target'>, alt?: Alt) =>
      rows.push({
        language: pack.target_language,
        level,
        course,
        unit: u.title,
        phonetic: alt?.Phonetic ?? '',
        spoken_form: '',
        english: '',
        context: '',
        intended_error: '',
        flagged_by: '',
        flag_note: '',
        verdict: '',
        correction: '',
        comment: '',
        ...r,
      });
    add({ id: `unit:${u.id}`, item_type: 'unit', target: u.title, english: u.about ?? '', context: u.planned ? 'planned, not built yet' : '' });
    if (u.planned) continue;
    if (u.tip) add({ id: `tip:${u.id}`, item_type: 'tip', target: '', english: u.tip });
    (u.tip_examples ?? []).forEach(([t, en, ph], i) => add({ id: `tipex:${u.id}:${i}`, item_type: 'tip example', target: t, english: en, phonetic: ph ?? '' }));
    if (u.grammar_focus)
      add({ id: `rule:${u.id}`, item_type: 'grammar rule', target: '', english: u.grammar_focus.rule, context: u.grammar_focus.contrast.join(' vs ') });
    for (const id of u.lexicon_ids) {
      const l = lex.get(id);
      if (!l || exported.has(id)) continue; // a word reused by a later unit is reviewed once, where it is first taught
      exported.add(id);
      for (const f of l.forms)
        add(
          {
            id: `lex:${l.id}:${f.tag}`,
            item_type: l.pos === 'letter' ? 'letter' : l.pos === 'phrase' ? 'phrase' : 'word',
            target: f.text,
            spoken_form: f.spoken ?? '',
            english: f.en ?? '',
            context: [l.pos, l.gender, l.article && `article ${l.article}`, f.tag, f.say && `voice reads: ${f.say}`, l.note].filter(Boolean).join(' · '),
          },
          f.alt,
        );
    }
    (u.minimal_pairs ?? []).forEach((pair, i) =>
      pair.forEach((side, k) =>
        add({ id: `pair:${u.id}:${i}:${k}`, item_type: 'sound pair', target: side.text, context: side.label, english: side.visual }, side.alt),
      ),
    );
    u.combos.forEach((c, i) => add({ id: `combo:${u.id}:${i}`, item_type: 'combination', target: c.text, english: c.en, context: 'words of the unit used together' }, c.alt));
    if (u.story) {
      const kind = u.story.kind === 'news' ? 'easy news' : 'story';
      add({ id: `storytitle:${u.id}`, item_type: 'story title', target: u.story.title, context: kind }, u.story.title_alt);
      u.story.sentences.forEach((x, i) =>
        add({ id: `story:${u.id}:${i}`, item_type: 'story sentence', target: x.text, english: x.en, context: `${kind}, sentence ${i + 1} ${x.visual}` }, x.alt),
      );
      u.story.questions.forEach((q, i) =>
        add({ id: `storyq:${u.id}:${i}`, item_type: 'question', target: q.text, english: q.en, context: `answers: ${q.answers.join(' / ')}` }, q.alt),
      );
    }
    (u.prompts ?? []).forEach((p, i) =>
      add({ id: `prompt:${u.id}:${i}`, item_type: 'prompt', target: p.text, english: p.en, context: `model answers: ${p.models.join(' / ')}` }, p.alt),
    );
    (u.song?.lines ?? []).forEach((line, i) =>
      add({ id: `song:${u.id}:${i}`, item_type: 'song line', target: line.text, english: line.en ?? '', context: u.song!.title }, line.alt),
    );
    const dialogues = [...(u.dialogue ? [{ id: 'final', ...u.dialogue }] : []), ...(u.mini_dialogues ?? [])];
    for (const d of dialogues) {
      add({ id: `scene:${u.id}:${d.id}`, item_type: 'scene', target: '', english: d.scene, context: d.id === 'final' ? 'final conversation' : 'short conversation' });
      for (const n of d.nodes) {
        const who = pack.characters[n.speaker] ? `${n.speaker} ${pack.characters[n.speaker]}` : n.speaker;
        add({ id: `dlg:${u.id}:${d.id}:${n.id}`, item_type: 'conversation line', target: n.line, spoken_form: n.spoken ?? '', english: n.en ?? '', context: `${who} says` }, n.alt);
        n.choices.forEach((c, i) => {
          add(
            {
              id: `dlg:${u.id}:${d.id}:${n.id}:${i}`,
              item_type: 'reply',
              target: c.text,
              spoken_form: c.spoken ?? '',
              english: c.en ?? '',
              context: [c.fit === 'ok' ? 'good reply' : c.fit === 'meh' ? 'grammar slip on purpose' : 'off-topic on purpose', c.register, c.feedback && `feedback: ${c.feedback}`]
                .filter(Boolean)
                .join(' · '),
              intended_error: c.fit === 'ok' ? '' : 'yes',
            },
            c.alt,
          );
          if (c.recast) add({ id: `dlg:${u.id}:${d.id}:${n.id}:${i}:recast`, item_type: 'recast', target: c.recast, english: c.recast_en ?? '', context: 'the partner repeats it correctly' }, c.recast_alt);
        });
      }
    }
  }
  // flags made while playing
  const byId = new Map<string, Flag[]>();
  for (const f of flags) byId.set(f.id, [...(byId.get(f.id) ?? []), f]);
  for (const r of rows) {
    const fs = byId.get(r.id);
    if (fs) {
      r.flagged_by = [...new Set(fs.map((f) => f.by))].join(', ');
      r.flag_note = fs.map((f) => f.note).filter(Boolean).join(' | ');
    }
  }
  return rows;
}

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** CSV with a UTF-8 BOM so Excel shows Gurmukhi and å/ä/ö correctly. */
export function toCsv(rows: ReviewRow[]): string {
  return '﻿' + [REVIEW_COLUMNS.join(','), ...rows.map((r) => REVIEW_COLUMNS.map((c) => cell(String(r[c] ?? ''))).join(','))].join('\r\n') + '\r\n';
}

export function toJson(pack: Pack, rows: ReviewRow[]): string {
  return JSON.stringify(
    {
      about:
        'Review export of a language-learning course. Fill verdict (OK / Wrong / Unsure), correction and comment. ' +
        'Rows with intended_error = "yes" are wrong on purpose (the learner must spot them): judge only whether the mistake is a realistic learner mistake.',
      pack: pack.pack_id,
      language: pack.name,
      verified_by_native: pack.verified_by_native,
      columns: REVIEW_COLUMNS,
      rows,
    },
    null,
    1,
  );
}
