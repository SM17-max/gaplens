"use client";

import { useState } from "react";
import type { Origin, Status } from "@/lib/engine/types";

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for browsers that block the async clipboard API.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function CopyButton({ getText, label, className = "" }: { getText: () => string; label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await copyText(getText());
        setState(ok ? "ok" : "fail");
        setTimeout(() => setState("idle"), 1800);
      }}
      className={`inline-flex items-center gap-1.5 rounded-lg bg-brand px-3 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${className}`}
    >
      <span aria-live="polite">{state === "ok" ? "Copied ✓" : state === "fail" ? "Copy failed" : label}</span>
    </button>
  );
}

const STATUS_STYLE: Record<Status, string> = {
  confirmed: "bg-ok-bg text-ok",
  unclear: "bg-warn-bg text-warn",
  missing: "bg-miss-bg text-miss",
};
const STATUS_TEXT: Record<Status, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };
const STATUS_ICON: Record<Status, string> = { confirmed: "✓", unclear: "?", missing: "∅" };

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[status]}`}>
      <span aria-hidden>{STATUS_ICON[status]}</span>
      {STATUS_TEXT[status]}
    </span>
  );
}

const ORIGIN_TEXT: Record<Origin, string> = { request: "From request", reply: "From client reply", user: "Added by you" };

export function OriginTag({ origin, engine }: { origin: Origin; engine?: string }) {
  return (
    <span className="rounded border border-line bg-white px-1.5 py-0.5 text-[11px] text-muted">
      {ORIGIN_TEXT[origin]}
      {engine === "ai" ? " · AI, verified" : ""}
    </span>
  );
}

export function Readiness({ value }: { value: number }) {
  const tone = value >= 75 ? "bg-ok" : value >= 40 ? "bg-warn" : "bg-miss";
  const words = value >= 75 ? "Ready to quote" : value >= 40 ? "Some gaps" : "Not ready: ask the client first";
  return (
    <div>
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium">Brief readiness</span>
        <span className="font-semibold tabular-nums">{value}%</span>
      </div>
      <div
        className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-line"
        role="meter"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={value}
        aria-label="Brief readiness"
      >
        <div className={`h-full rounded-full ${tone} transition-all`} style={{ width: `${Math.max(value, 3)}%` }} />
      </div>
      <p className="mt-1 text-xs text-muted">{words}. Share of key decisions the client has actually confirmed.</p>
    </div>
  );
}
