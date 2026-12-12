// Builds the editable brief and deliverables checklist from Confirmed items
// only. Anything not confirmed reads "To be confirmed".

import { REQUIRED } from "./checklist";
import { quoteRisk } from "./risk";
import type { Analysis, Category, Item, Question } from "./types";
import { CATEGORY_LABELS, PROJECT_TYPE_LABELS } from "./types";

export const TBC = "To be confirmed";

export interface BriefField {
  key: Category;
  title: string;
  value: string;
  /** Quotes the value is based on, for traceability. */
  sources: string[];
  /** True once the user has typed in the field: later updates leave it alone. */
  edited: boolean;
}

export interface ChecklistRow {
  id: string;
  text: string;
  done: boolean;
  tbc: boolean;
  origin: "request" | "reply" | "user";
}

const BRIEF_FIELDS: Category[] = [
  "deliverables", "pages", "features", "platform", "integrations", "design", "content",
  "audience", "deadline", "budget", "tech", "hosting", "revisions", "acceptance",
];

const confirmedIn = (items: Item[], c: Category) => items.filter((i) => i.status === "confirmed" && i.category === c);

const cleanLabel = (label: string) => label.replace(/^(Date|Budget|Audience|Timing): /, "");

/** "5 pages" + "Home page", "About page" -> "5 pages: Home, About". */
function formatValue(key: Category, found: Item[]): string {
  if (key === "pages") {
    const count = found.find((i) => /^\d+ pages?$/.test(i.label));
    const names = found.filter((i) => i !== count).map((i) => i.label.replace(/ page$/, ""));
    if (count && names.length) return `${count.label}: ${names.join(", ")}`;
  }
  return found.map((i) => cleanLabel(i.label)).join("; ");
}

export function buildBrief(a: Analysis, previous: BriefField[] = []): BriefField[] {
  // Show the decisions this project type needs, plus any field the client filled.
  const required = new Set(REQUIRED[a.projectType].map((d) => d.category));
  const keys = BRIEF_FIELDS.filter((k) => required.has(k) || confirmedIn(a.items, k).length || previous.some((p) => p.key === k && p.edited));
  return keys.map((key) => {
    const prev = previous.find((p) => p.key === key);
    if (prev?.edited) return prev;
    const found = confirmedIn(a.items, key);
    return {
      key,
      title: CATEGORY_LABELS[key],
      value: found.length ? formatValue(key, found) : TBC,
      sources: found.map((i) => i.quote ?? "").filter(Boolean),
      edited: false,
    };
  });
}

export function buildChecklist(a: Analysis, previous: ChecklistRow[] = []): ChecklistRow[] {
  const rows: ChecklistRow[] = [];
  for (const c of ["deliverables", "pages", "features", "integrations"] as Category[]) {
    for (const i of confirmedIn(a.items, c)) {
      rows.push({ id: `c-${c}-${i.label}`, text: cleanLabel(i.label), done: false, tbc: false, origin: i.origin });
    }
  }
  // Core scope that is still open shows as a placeholder, never as a guess.
  for (const c of ["pages", "features"] as Category[]) {
    const open = a.items.some((i) => i.category === c && i.status === "missing");
    if (open) rows.push({ id: `c-${c}-tbc`, text: `${CATEGORY_LABELS[c]}: ${TBC}`, done: false, tbc: true, origin: "request" });
  }
  // Keep the user's own rows and ticks across updates.
  const merged = rows.map((r) => ({ ...r, done: previous.find((p) => p.id === r.id)?.done ?? false }));
  const userRows = previous.filter((p) => p.origin === "user" || p.id.startsWith("u-"));
  return [...merged.filter((r) => !userRows.some((u) => u.id === r.id)), ...userRows];
}

export function projectSummary(a: Analysis): string {
  return PROJECT_TYPE_LABELS[a.projectType];
}

export function questionsToText(questions: Question[]): string {
  const lines = questions.map((q, n) => `${n + 1}. ${q.text}`);
  return `Hi, thanks for the details. Before we start, could you help with a few points so we quote and plan accurately?\n\n${lines.join("\n")}\n\nThanks!`;
}

export function briefToMarkdown(a: Analysis, fields: BriefField[], checklist: ChecklistRow[], questions: Question[]): string {
  const out: string[] = [];
  out.push(`# Project brief (draft): ${projectSummary(a)}`, "");
  const risk = quoteRisk(a);
  out.push(`Readiness: ${a.readiness}% of key decisions confirmed.`, "");
  out.push(`Fixed-price quote risk: **${risk.level.toUpperCase()}**. ${risk.advice}`, "");
  if (risk.reasons.length) out.push(...risk.reasons.map((r) => `- ${r}`), "");
  out.push("## Original request", "", ...a.source.split("\n").map((l) => `> ${l}`), "");
  if (a.reply) out.push("## Client reply", "", ...a.reply.split("\n").map((l) => `> ${l}`), "");
  out.push("## Brief", "");
  for (const f of fields) out.push(`- **${f.title}:** ${f.value.trim() || TBC}`);
  out.push("", "## Deliverables checklist", "");
  for (const r of checklist) out.push(`- [${r.done ? "x" : " "}] ${r.text}`);
  const unclear = a.items.filter((i) => i.status === "unclear" && !i.resolved);
  if (unclear.length) {
    out.push("", "## Unclear wording", "");
    for (const i of unclear) out.push(`- "${i.quote}": ${i.note ?? ""}`.trim());
  }
  if (questions.length) {
    out.push("", "## Questions for the client", "");
    questions.forEach((q, n) => out.push(`${n + 1}. ${q.text}`));
  }
  out.push("", "_Only details stated by the client are filled in. Everything else is marked \"To be confirmed\"._");
  return out.join("\n");
}
