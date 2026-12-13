"use client";

import { useEffect, useState } from "react";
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

export function CopyButton({ getText, label, className = "", icon = "bi-clipboard" }: { getText: () => string; label: string; className?: string; icon?: string }) {
  const [state, setState] = useState<"idle" | "ok" | "fail">("idle");
  return (
    <button
      type="button"
      onClick={async () => {
        const ok = await copyText(getText());
        setState(ok ? "ok" : "fail");
        window.dispatchEvent(new CustomEvent("gaplens:toast", { detail: ok ? `${label.replace(/^Copy /, "")}: copied to clipboard` : "Copy failed: your browser blocked the clipboard" }));
        setTimeout(() => setState("idle"), 1800);
      }}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white shadow-sm shadow-indigo-500/20 transition hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${className}`}
    >
      <i className={`bi ${state === "ok" ? "bi-check2" : icon}`} aria-hidden />
      <span>{state === "ok" ? "Copied" : state === "fail" ? "Copy failed" : label}</span>
    </button>
  );
}

const STATUS_STYLE: Record<Status, string> = {
  confirmed: "bg-ok-bg text-ok ring-ok/15",
  unclear: "bg-warn-bg text-warn ring-warn/15",
  missing: "bg-miss-bg text-miss ring-miss/15",
};
const STATUS_TEXT: Record<Status, string> = { confirmed: "Confirmed", unclear: "Unclear", missing: "Missing" };
const STATUS_ICON: Record<Status, string> = { confirmed: "bi-check-circle-fill", unclear: "bi-question-circle-fill", missing: "bi-exclamation-circle-fill" };

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${STATUS_STYLE[status]}`}>
      <i className={`bi ${STATUS_ICON[status]}`} aria-hidden />
      {STATUS_TEXT[status]}
    </span>
  );
}

const ORIGIN_TEXT: Record<Origin, string> = { request: "From request", reply: "From client reply", user: "Added by you" };

export function OriginTag({ origin, engine }: { origin: Origin; engine?: string }) {
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-muted">
      {ORIGIN_TEXT[origin]}
      {engine === "ai" && <span className="rounded bg-violet-500/15 px-1.5 py-px font-medium text-violet-300 ring-1 ring-inset ring-violet-500/30">AI · verified</span>}
    </span>
  );
}

export function readinessWords(value: number): string {
  return value >= 75 ? "Ready to quote" : value >= 40 ? "Some gaps to close" : "Not ready: ask the client first";
}

/** Circular meter for brief readiness. */
export function ReadinessRing({ value: target, size = 72 }: { value: number; size?: number }) {
  // Start empty and fill on mount so the ring animates in.
  const [value, setValue] = useState(0);
  useEffect(() => {
    const t = requestAnimationFrame(() => setValue(target));
    return () => cancelAnimationFrame(t);
  }, [target]);
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const tone = value >= 75 ? "#059669" : value >= 40 ? "#d97706" : "#e11d48";
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value} aria-label="Brief readiness">
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#1d2230" strokeWidth={7} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone}
          strokeWidth={7}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(value, 2) / 100)}
          style={{ transition: "stroke-dashoffset 1.1s cubic-bezier(.2,.7,.2,1), stroke .4s ease", filter: `drop-shadow(0 0 6px ${tone}66)` }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center text-lg font-semibold tabular-nums">{target}%</span>
    </div>
  );
}

export function Logo({ className = "size-8" }: { className?: string }) {
  return (
    <span aria-hidden className={`grid place-items-center rounded-[10px] bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-sm shadow-indigo-500/30 ${className}`}>
      <svg viewBox="0 0 24 24" className="size-[60%]" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round">
        <circle cx="10.5" cy="10.5" r="6" />
        <path d="M15 15l5 5" />
        <path d="M8 10.5h5" />
      </svg>
    </span>
  );
}

/** Bootstrap toast for copy feedback, driven by "gaplens:toast" events. */
export function Toaster() {
  const [msg, setMsg] = useState<{ text: string; id: number } | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const on = (e: Event) => {
      setMsg({ text: (e as CustomEvent<string>).detail, id: Date.now() });
      clearTimeout(t);
      t = setTimeout(() => setMsg(null), 2400);
    };
    window.addEventListener("gaplens:toast", on);
    return () => {
      window.removeEventListener("gaplens:toast", on);
      clearTimeout(t);
    };
  }, []);
  return (
    <div className="toast-container !fixed bottom-6 left-1/2 z-50 -translate-x-1/2 print:hidden" aria-live="polite" aria-atomic="true">
      {msg && (
        <div key={msg.id} className="toast toast-in show align-items-center" role="status">
          <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-sm">
            <i className="bi bi-check-circle-fill text-emerald-400" aria-hidden />
            <span className="flex-1">{msg.text}</span>
            <button type="button" className="btn-close btn-close-white" aria-label="Close" onClick={() => setMsg(null)} />
          </div>
        </div>
      )}
    </div>
  );
}
