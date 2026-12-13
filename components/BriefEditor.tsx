"use client";

import { useState } from "react";
import { TBC, type BriefField, type ChecklistRow } from "@/lib/engine/brief";

export function BriefFields({ fields, onChange }: { fields: BriefField[]; onChange: (f: BriefField[]) => void }) {
  return (
    <div className="space-y-3">
      {fields.map((f) => {
        const tbc = f.value.trim() === TBC || !f.value.trim();
        return (
          <div key={f.key} data-reveal className="card glow-hover p-4">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={`f-${f.key}`} className="text-sm font-semibold">
                {f.title}
              </label>
              {f.edited ? (
                <span className="text-[11px] text-muted">Edited by you</span>
              ) : tbc ? (
                <span className="rounded-full bg-miss-bg px-2 py-0.5 text-[11px] font-semibold text-miss">To be confirmed</span>
              ) : (
                <span className="rounded-full bg-ok-bg px-2 py-0.5 text-[11px] font-semibold text-ok">From the client</span>
              )}
            </div>
            <textarea
              id={`f-${f.key}`}
              value={f.value}
              rows={Math.min(6, Math.max(1, Math.ceil(f.value.length / 55)))}
              onChange={(e) => onChange(fields.map((x) => (x.key === f.key ? { ...x, value: e.target.value, edited: true } : x)))}
              className={`autogrow mt-2 w-full resize-y rounded-lg border border-transparent bg-surface-2 px-3 py-2 text-sm leading-6 hover:border-line focus:border-brand focus:bg-surface focus:outline-none focus:ring-4 focus:ring-brand/25 ${tbc && !f.edited ? "italic text-muted" : ""}`}
            />
            {f.sources.length > 0 && !f.edited && (
              <p className="mt-2 line-clamp-2 text-xs leading-5 text-muted" title={f.sources.join(" · ")}>
                Source: {f.sources.map((s) => `“${s}”`).join(", ")}
              </p>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function Checklist({ rows, onChange }: { rows: ChecklistRow[]; onChange: (r: ChecklistRow[]) => void }) {
  const [draft, setDraft] = useState("");
  return (
    <div>
      <ul className="card divide-y divide-line overflow-hidden">
        {rows.map((r) => (
          <li key={r.id} className="group flex items-center gap-3 px-3.5 py-2.5 hover:bg-white/5">
            <input
              type="checkbox"
              id={`ck-${r.id}`}
              checked={r.done}
              onChange={() => onChange(rows.map((x) => (x.id === r.id ? { ...x, done: !x.done } : x)))}
              className="size-4 accent-brand"
            />
            <label htmlFor={`ck-${r.id}`} className="sr-only">
              Done: {r.text}
            </label>
            <input
              value={r.text}
              aria-label="Checklist item"
              onChange={(e) => onChange(rows.map((x) => (x.id === r.id ? { ...x, text: e.target.value } : x)))}
              className={`min-w-0 flex-1 bg-transparent text-sm focus:outline-none ${r.tbc ? "italic text-miss" : ""} ${r.done ? "line-through text-muted" : ""}`}
            />
            {r.origin !== "request" && <span className="text-[11px] text-muted">{r.origin === "reply" ? "from reply" : "added by you"}</span>}
            <button
              type="button"
              aria-label={`Remove ${r.text}`}
              onClick={() => onChange(rows.filter((x) => x.id !== r.id))}
              className="rounded px-1.5 text-muted opacity-40 hover:bg-miss-bg hover:text-miss group-hover:opacity-100 focus:opacity-100"
            >
              <i className="bi bi-x-lg" />
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!draft.trim()) return;
          onChange([...rows, { id: `u-${Date.now()}`, text: draft.trim(), done: false, tbc: false, origin: "user" }]);
          setDraft("");
        }}
      >
        <label htmlFor="ck-new" className="sr-only">
          New checklist item
        </label>
        <input
          id="ck-new"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Add a deliverable…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm focus:border-brand focus:outline-none focus:ring-4 focus:ring-brand/25"
        />
        <button className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium hover:bg-white/5">Add</button>
      </form>
    </div>
  );
}

export interface EditableQuestion {
  id: string;
  text: string;
  priority: 1 | 2 | 3;
  reason: string;
  edited: boolean;
}

const PRIO = { 1: "High", 2: "Medium", 3: "Low" } as const;

export function QuestionsEditor({ questions, onChange }: { questions: EditableQuestion[]; onChange: (q: EditableQuestion[]) => void }) {
  const move = (i: number, d: -1 | 1) => {
    const j = i + d;
    if (j < 0 || j >= questions.length) return;
    const next = [...questions];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };
  return (
    <div>
      <ol className="space-y-3">
        {questions.map((q, i) => (
          <li key={q.id} data-reveal style={{ "--i": i } as React.CSSProperties} className="card glow-hover p-4">
            <div className="flex items-center gap-2 text-xs">
              <span className="grid size-6 place-items-center rounded-full bg-brand text-[11px] font-semibold text-white tabular-nums">{i + 1}</span>
              <span
                className={`rounded-full px-2 py-0.5 font-semibold ${q.priority === 1 ? "bg-miss-bg text-miss" : q.priority === 2 ? "bg-warn-bg text-warn" : "bg-white/[0.06] text-muted"}`}
              >
                {PRIO[q.priority]} impact
              </span>
              <span className="truncate text-muted" title={q.reason}>
                {q.reason}
              </span>
              <span className="ml-auto flex shrink-0 gap-1">
                <button type="button" aria-label="Move up" onClick={() => move(i, -1)} className="rounded px-1.5 text-muted hover:bg-white/10">
                  <i className="bi bi-arrow-up" />
                </button>
                <button type="button" aria-label="Move down" onClick={() => move(i, 1)} className="rounded px-1.5 text-muted hover:bg-white/10">
                  <i className="bi bi-arrow-down" />
                </button>
                <button type="button" aria-label="Remove question" onClick={() => onChange(questions.filter((x) => x.id !== q.id))} className="rounded px-1.5 text-muted hover:text-miss">
                  <i className="bi bi-x-lg" />
                </button>
              </span>
            </div>
            <textarea
              aria-label={`Question ${i + 1}`}
              value={q.text}
              rows={2}
              onChange={(e) => onChange(questions.map((x) => (x.id === q.id ? { ...x, text: e.target.value, edited: true } : x)))}
              className="autogrow mt-2.5 w-full resize-y rounded-lg border border-transparent bg-surface-2 px-3 py-2 text-[15px] leading-6 hover:border-line focus:border-brand focus:bg-surface focus:outline-none focus:ring-4 focus:ring-brand/25"
            />
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...questions, { id: `uq-${Date.now()}`, text: "", priority: 2, reason: "Added by you", edited: true }])}
        className="mt-2 text-sm font-medium text-brand hover:underline"
      >
        <i className="bi bi-plus-circle me-1.5" aria-hidden />
        Add a question
      </button>
    </div>
  );
}
