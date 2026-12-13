"use client";

import type { Item, Origin } from "@/lib/engine/types";

/** Shows text with every quoted item highlighted; clicking a highlight selects the item. */
export default function SourceText({
  text,
  items,
  origin,
  onSelect,
}: {
  text: string;
  items: Item[];
  origin: Origin;
  onSelect: (id: string) => void;
}) {
  // Unclear spans first so vague words stay visible when they sit inside a
  // larger confirmed phrase; overlapping spans are skipped.
  const spans = items
    .filter((i) => i.origin === origin && i.status !== "missing" && i.start !== undefined && i.end !== undefined)
    .sort((a, b) => (a.status === b.status ? a.start! - b.start! : a.status === "unclear" ? -1 : 1));
  const chosen: Item[] = [];
  for (const s of spans) if (!chosen.some((c) => s.start! < c.end! && s.end! > c.start!)) chosen.push(s);
  chosen.sort((a, b) => a.start! - b.start!);

  const parts: React.ReactNode[] = [];
  let pos = 0;
  for (const s of chosen) {
    if (s.start! > pos) parts.push(text.slice(pos, s.start));
    const status = s.resolved ? "confirmed" : s.status;
    parts.push(
      <mark
        key={s.id}
        className={`hl hl-${status}`}
        tabIndex={0}
        role="button"
        data-bs-toggle="tooltip"
        data-bs-title={`${s.status === "unclear" ? "Unclear" : "Confirmed"}: ${s.label}`}
        aria-label={`${s.status}: ${s.label}`}
        onClick={() => onSelect(s.id)}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(s.id))}
      >
        {text.slice(s.start, s.end)}
      </mark>,
    );
    pos = s.end!;
  }
  parts.push(text.slice(pos));

  return <blockquote className="whitespace-pre-wrap break-words text-[15px] leading-7">{parts}</blockquote>;
}
