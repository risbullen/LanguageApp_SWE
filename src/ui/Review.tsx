import { useMemo, useState } from 'react';
import { useApp } from '../ctx';
import { allFlags } from '../engine/store';
import { reviewRows, toCsv, toJson, type ReviewRow } from '../engine/export';
import { ScriptText } from './common';

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const TYPE_LABEL: Partial<Record<ReviewRow['item_type'], string>> = {
  'conversation line': 'line',
  'tip example': 'example',
  'grammar rule': 'rule',
};

/**
 * Settings → Review & export: the whole course (every word, sentence, conversation line and
 * reply) as CSV / JSON / a printable table, with columns for reviewers to mark wrong translations.
 */
export function Review({ onBack }: { onBack: () => void }) {
  const { pack, script } = useApp();
  const rows = useMemo(() => reviewRows(pack, allFlags(pack.pack_id)), [pack]);
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const shown = onlyFlagged ? rows.filter((r) => r.flagged_by) : rows;
  const flagged = rows.filter((r) => r.flagged_by).length;
  const units = [...new Set(shown.map((r) => `${r.level}|${r.course}|${r.unit}`))];
  const file = `${pack.target_language}-course-review-${new Date().toISOString().slice(0, 10)}`;
  const counts = {
    words: rows.filter((r) => r.item_type === 'word' || r.item_type === 'phrase' || r.item_type === 'letter').length,
    lines: rows.filter((r) => ['conversation line', 'reply', 'recast'].includes(r.item_type)).length,
  };

  return (
    <div className="screen review">
      <div className="no-print">
        <button type="button" className="link" onClick={onBack}>
          ← Settings
        </button>
        <h2>Review &amp; export</h2>
        <p className="hint left">
          The whole {pack.name} course: {rows.length} rows ({counts.words} word forms, {counts.lines} conversation lines and replies, plus tips and
          songs). Each row has empty <strong>verdict</strong>, <strong>correction</strong> and <strong>comment</strong> columns for a reviewer.
          Replies marked <strong>intended_error</strong> are wrong on purpose.
          {flagged > 0 && ` ${flagged} rows are flagged 🚩 from lessons.`}
        </p>
        <div className="review-actions">
          <button type="button" className="primary" onClick={() => download(`${file}.csv`, toCsv(rows), 'text/csv;charset=utf-8')}>
            ⬇ CSV (Excel, Google Sheets)
          </button>
          <button type="button" className="secondary" onClick={() => download(`${file}.json`, toJson(pack, rows), 'application/json')}>
            ⬇ JSON (for AI agents)
          </button>
          <button type="button" className="secondary" onClick={() => window.print()}>
            🖨 Print / save as PDF
          </button>
        </div>
        <p className="hint left">
          Tip: give the JSON to a deep-research AI with the prompt in <code>docs/review-prompt.md</code>, then go through the rows it marks
          Wrong or Unsure with a native speaker. Send the filled-in CSV back and the corrections can be applied to the course.
        </p>
        {flagged > 0 && (
          <label className="radio">
            <input type="checkbox" checked={onlyFlagged} onChange={(e) => setOnlyFlagged(e.target.checked)} />
            <span>Show only flagged rows</span>
          </label>
        )}
      </div>

      <h1 className="print-only">
        {pack.name} · course review · {new Date().toISOString().slice(0, 10)}
      </h1>
      {units.map((key) => {
        const [level, course, unit] = key.split('|');
        const urows = shown.filter((r) => `${r.level}|${r.course}|${r.unit}` === key);
        const planned = urows[0]?.context === 'planned, not built yet' && urows.length === 1;
        return (
          <section key={key} className={`review-unit ${planned ? 'planned' : ''}`}>
            <h3>
              <span className="muted">
                {level} {course} ·
              </span>{' '}
              {unit}
              {planned && <span className="muted"> (planned)</span>}
            </h3>
            {!planned && (
              <table className="review-table">
                <thead>
                  <tr>
                    <th>Type</th>
                    <th>{pack.name}</th>
                    <th>English</th>
                    <th>Notes</th>
                    <th className="print-only">✓ / ✗</th>
                  </tr>
                </thead>
                <tbody>
                  {urows
                    .filter((r) => r.item_type !== 'unit')
                    .map((r) => (
                      <tr key={r.id} className={`${r.intended_error ? 'intended' : ''} ${r.flagged_by ? 'flagged' : ''}`}>
                        <td className="rt-type">{TYPE_LABEL[r.item_type] ?? r.item_type}</td>
                        <td>
                          {r.target && <ScriptText script={script}>{r.target}</ScriptText>}
                          {r.phonetic && <div className="rt-sub">🗣 {r.phonetic}</div>}
                          {r.spoken_form && <div className="rt-sub">casual: {r.spoken_form}</div>}
                        </td>
                        <td>{r.english}</td>
                        <td className="rt-notes">
                          {r.intended_error && <strong>wrong on purpose · </strong>}
                          {r.context}
                          {r.flagged_by && (
                            <div>
                              🚩 {r.flagged_by}
                              {r.flag_note && `: ${r.flag_note}`}
                            </div>
                          )}
                        </td>
                        <td className="print-only" />
                      </tr>
                    ))}
                </tbody>
              </table>
            )}
          </section>
        );
      })}
    </div>
  );
}
