"use client";

import { useState } from "react";
import type { Item, Status } from "@/lib/engine/types";
import { CATEGORY_LABELS } from "@/lib/engine/types";
import { OriginTag, StatusBadge } from "./ui";

const DOT: Record<Status, string> = { confirmed: "bg-emerald-500", unclear: "bg-amber-500", missing: "bg-rose-500" };
const BAR: Record<Status, string> = { confirmed: "bg-emerald-400", unclear: "bg-amber-400", missing: "bg-rose-400" };

const GROUPS: { status: Status; title: string; hint: string }[] = [
  { status: "confirmed", title: "Confirmed", hint: "Stated by the client. Each one quotes their words." },
  { status: "unclear", title: "Unclear", hint: "Mentioned, but vague or hedged. Needs the client's answer." },
  { status: "missing", title: "Missing", hint: "Key decisions the request does not settle." },
];

export default function ReviewList({
  items,
  selected,
  onConfirmMissing,
  onSelect,
}: {
  items: Item[];
  selected: string | null;
  onConfirmMissing: (item: Item, value: string) => void;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="space-y-6">
      {GROUPS.map((g) => {
        const list = items.filter((i) => i.status === g.status);
        return (
          <section key={g.status} aria-labelledby={`grp-${g.status}`}>
            <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
              <h3 id={`grp-${g.status}`} className="flex items-center gap-2 text-base font-semibold">
                <span aria-hidden className={`size-2.5 rounded-full ${DOT[g.status]}`} />
                {g.title}
                <span className="rounded-full bg-white/[0.06] px-2 text-xs font-medium tabular-nums text-ink/80">{list.length}</span>
              </h3>
              <p className="text-xs text-muted">{g.hint}</p>
            </div>
            {list.length === 0 ? (
              <p className="rounded-xl border border-dashed border-line bg-white/5 px-3 py-3 text-sm text-muted">None.</p>
            ) : (
              // Confirmed lists get long; two columns keep Unclear and Missing in view.
              <ul className={g.status === "confirmed" ? "grid gap-2.5 sm:grid-cols-2 2xl:grid-cols-3" : "grid gap-2.5"}>
                {list.map((i, n) => (
                  <ItemRow key={i.id} index={n} item={i} active={selected === i.id} onConfirmMissing={onConfirmMissing} onSelect={onSelect} />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}

function ItemRow({
  index,
  item,
  active,
  onConfirmMissing,
  onSelect,
}: {
  index: number;
  item: Item;
  active: boolean;
  onConfirmMissing: (item: Item, value: string) => void;
  onSelect: (id: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  return (
    <li
      id={`item-${item.id}`}
      data-reveal
      style={{ "--i": index } as React.CSSProperties}
      className={`card glow-hover relative overflow-hidden px-4 py-3.5 pl-5 ${active ? "flash !border-brand" : ""} ${item.resolved ? "opacity-60" : ""}`}
    >
      <span aria-hidden className={`absolute inset-y-0 left-0 w-1 ${BAR[item.status]}`} />
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-[11px] font-semibold uppercase tracking-wider text-muted">{CATEGORY_LABELS[item.category]}</p>
        <StatusBadge status={item.status} />
      </div>
      <p className="mt-1 font-semibold leading-snug">
        {item.label}
        {item.resolved && <span className="ml-2 text-xs font-normal text-ok">Answered later ✓</span>}
      </p>
      {item.quote && (
        <button
          type="button"
          onClick={() => onSelect(item.id)}
          className="mt-2 block w-full rounded-lg border-l-2 border-white/15 bg-surface-2 px-3 py-1.5 text-left text-sm italic text-ink/80 transition hover:border-brand hover:bg-brand/15 hover:text-ink"
          data-bs-toggle="tooltip"
          data-bs-title="Show in the original text"
        >
          “{item.quote}”
        </button>
      )}
      {item.note && <p className="mt-2 text-xs leading-5 text-muted">{item.note}</p>}
      {(item.origin !== "request" || item.engine === "ai") && (
        <div className="mt-2">
          <OriginTag origin={item.origin} engine={item.engine} />
        </div>
      )}
      {item.status === "missing" &&
        (editing ? (
          <form
            className="mt-2 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (value.trim()) onConfirmMissing(item, value.trim());
            }}
          >
            <label className="sr-only" htmlFor={`v-${item.id}`}>
              Confirmed value for {item.label}
            </label>
            <input
              id={`v-${item.id}`}
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="What did the client confirm?"
              className="min-w-0 flex-1 rounded-lg border border-line px-2 py-1.5 text-sm focus:border-brand focus:outline-none"
            />
            <button className="rounded-lg bg-brand px-3 py-1.5 text-sm text-white">Save</button>
            <button type="button" onClick={() => setEditing(false)} className="px-2 text-sm text-muted">
              Cancel
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="mt-3 rounded-lg bg-brand/15 px-3 py-1.5 text-sm font-medium text-indigo-300 hover:bg-brand/25">
            Client already answered this? Add it
          </button>
        ))}
    </li>
  );
}
