"use client";

import { useState } from "react";
import type { Item, Status } from "@/lib/engine/types";
import { CATEGORY_LABELS } from "@/lib/engine/types";
import { OriginTag, StatusBadge } from "./ui";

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
            <div className="mb-2 flex items-baseline gap-2">
              <h3 id={`grp-${g.status}`} className="text-base font-semibold">
                {g.title} <span className="text-muted">({list.length})</span>
              </h3>
              <p className="text-xs text-muted">{g.hint}</p>
            </div>
            {list.length === 0 ? (
              <p className="rounded-lg border border-dashed border-line px-3 py-2 text-sm text-muted">None.</p>
            ) : (
              // Confirmed lists get long; two columns keep Unclear and Missing in view.
              <ul className={g.status === "confirmed" ? "grid gap-2 sm:grid-cols-2" : "space-y-2"}>
                {list.map((i) => (
                  <ItemRow key={i.id} item={i} active={selected === i.id} onConfirmMissing={onConfirmMissing} onSelect={onSelect} />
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
  item,
  active,
  onConfirmMissing,
  onSelect,
}: {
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
      className={`rounded-xl border bg-white p-3 shadow-sm ${active ? "flash border-brand" : "border-line"} ${item.resolved ? "opacity-60" : ""}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={item.status} />
        <span className="text-xs font-medium uppercase tracking-wide text-muted">{CATEGORY_LABELS[item.category]}</span>
        <span className="ml-auto">
          <OriginTag origin={item.origin} engine={item.engine} />
        </span>
      </div>
      <p className="mt-1.5 font-medium">
        {item.label}
        {item.resolved && <span className="ml-2 text-xs font-normal text-ok">Answered later ✓</span>}
      </p>
      {item.quote && (
        <button
          type="button"
          onClick={() => onSelect(item.id)}
          className="mt-1 block text-left text-sm text-muted hover:text-ink"
          title="Show in the original text"
        >
          <span className="font-serif text-lg leading-none text-slate-400">“</span>
          <span className="italic">{item.quote}</span>
          <span className="font-serif text-lg leading-none text-slate-400">”</span>
        </button>
      )}
      {item.note && <p className="mt-1 text-xs text-muted">{item.note}</p>}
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
            <button className="rounded-lg bg-ink px-3 py-1.5 text-sm text-white">Save</button>
            <button type="button" onClick={() => setEditing(false)} className="px-2 text-sm text-muted">
              Cancel
            </button>
          </form>
        ) : (
          <button type="button" onClick={() => setEditing(true)} className="mt-2 text-sm font-medium text-brand hover:underline">
            Client already answered this? Add it
          </button>
        ))}
    </li>
  );
}
