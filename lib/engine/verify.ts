// Evidence lock. The AI only proposes; this code decides. An AI item keeps a
// Confirmed or Unclear status only if its quote really appears in the text.
// Otherwise it is downgraded to a question, so a guess is never shown as a fact.
// Code also re-checks the STATUS: a quote that is hedged ("maybe ... later") or
// contains a vague term for the same decision ("deliver it quickly") cannot be
// Confirmed, whatever the AI says.

import { hedgeIn, newId } from "./extract";
import type { Category, Item, Status, VagueHit } from "./types";
import { findVague } from "./vague";

export interface Proposal {
  category: Category;
  label: string;
  status: Status;
  quote?: string;
  note?: string;
  question?: string;
}

/**
 * Find `quote` in `text`, ignoring case, curly quotes and runs of whitespace.
 * Returns the exact span in the original text, or null.
 */
export function locate(text: string, quote: string | undefined): { start: number; end: number } | null {
  if (!quote) return null;
  const norm = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').toLowerCase();
  const q = norm(quote).trim().replace(/^["'.,\s]+|["'.,\s]+$/g, "");
  if (q.length < 2) return null;
  // Build a regex where any whitespace in the quote matches any whitespace run.
  const pattern = q
    .split(/\s+/)
    .map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("\\s+");
  const m = new RegExp(pattern, "i").exec(norm(text));
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

export interface VerifyResult {
  items: Item[];
  downgraded: number;
}

/**
 * Status guard for a located AI quote. Returns the reason to downgrade a
 * Confirmed proposal to Unclear, or null if Confirmed is supported by the text.
 */
export function statusGuard(text: string, category: Category, start: number, end: number, vague: VagueHit[] = findVague(text)): { note: string; question?: string } | null {
  const v = vague.find((h) => h.category === category && h.start < end && h.end > start);
  if (v) return { note: `Downgraded by code: the quote contains the vague term "${v.quote}". ${v.why}`, question: v.question };
  if (category !== "deliverables") {
    const h = hedgeIn(text, start, end);
    if (h) return { note: `Downgraded by code: hedged with "${h.word}", so it is mentioned but not decided.`, question: `You wrote "${h.clause}". Is this required in the first version, or can it wait?` };
  }
  return null;
}

export function verifyProposals(text: string, proposals: Proposal[]): VerifyResult {
  let downgraded = 0;
  const items: Item[] = [];
  const vague = findVague(text);
  for (const p of proposals) {
    // Missing items come only from the fixed checklist, never from the AI.
    if (p.status === "missing") continue;
    const span = locate(text, p.quote);
    if (span) {
      const guard = p.status === "confirmed" ? statusGuard(text, p.category, span.start, span.end, vague) : null;
      const status: Status = guard ? "unclear" : p.status;
      items.push({
        id: newId("a"),
        category: p.category,
        label: p.label,
        status,
        quote: text.slice(span.start, span.end),
        start: span.start,
        end: span.end,
        note: guard ? guard.note : p.note,
        question: status === "unclear" ? (guard?.question ?? p.question) : undefined,
        origin: "request",
        engine: "ai",
      });
    } else {
      downgraded++;
      items.push({
        id: newId("a"),
        category: p.category,
        label: p.label,
        status: "missing",
        note: "Suggested by AI, but the request does not say this. Treated as a question, not a fact.",
        question: p.question || `Can you confirm: ${p.label}?`,
        origin: "request",
        engine: "ai",
      });
    }
  }
  return { items, downgraded };
}
