// Evidence lock. The AI only proposes; this code decides. An AI item keeps a
// Confirmed or Unclear status only if its quote really appears in the text.
// Otherwise it is downgraded to a question, so a guess is never shown as a fact.

import { newId } from "./extract";
import type { Category, Item, Status } from "./types";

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

export function verifyProposals(text: string, proposals: Proposal[]): VerifyResult {
  let downgraded = 0;
  const items: Item[] = [];
  for (const p of proposals) {
    // Missing items come only from the fixed checklist, never from the AI.
    if (p.status === "missing") continue;
    const span = locate(text, p.quote);
    if (span) {
      items.push({
        id: newId("a"),
        category: p.category,
        label: p.label,
        status: p.status,
        quote: text.slice(span.start, span.end),
        start: span.start,
        end: span.end,
        note: p.note,
        question: p.status === "unclear" ? p.question : undefined,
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
