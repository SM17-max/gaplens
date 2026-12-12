// Puts the pieces together: rules + optional AI proposals -> verified items,
// missing decisions, ranked questions and a readiness score.

import { DECISIONS, priorityOf, REQUIRED } from "./checklist";
import { extract, newId } from "./extract";
import type { Analysis, Category, Engine, Item, ProjectType, Question } from "./types";
import { findVague } from "./vague";
import { verifyProposals, type Proposal } from "./verify";

// Categories that hold one value: once Confirmed, vague wording about them
// (e.g. "ASAP" next to an actual date) no longer needs a question.
const SINGLE_VALUE: Category[] = ["deadline", "budget"];

export interface AnalyseOptions {
  aiProposals?: Proposal[];
  aiError?: string;
}

export function analyse(source: string, opts: AnalyseOptions = {}): Analysis {
  const { projectType, items: ruleItems } = extract(source, "request");
  const notices: string[] = [];
  const engines: Engine[] = ["rules"];

  const vague = findVague(source);
  const vagueItems: Item[] = vague.map((v) => ({
    id: newId("v"),
    category: v.category,
    label: `Vague: "${v.quote}"`,
    status: "unclear",
    quote: v.quote,
    start: v.start,
    end: v.end,
    note: v.why,
    question: v.question,
    origin: "request",
    engine: "rules",
  }));

  let items = [...ruleItems, ...vagueItems];

  if (opts.aiProposals) {
    engines.push("ai");
    const { items: aiItems, downgraded } = verifyProposals(source, opts.aiProposals);
    items = mergeAi(items, aiItems);
    if (downgraded > 0) {
      notices.push(`Evidence lock: ${downgraded} AI suggestion${downgraded === 1 ? "" : "s"} had no matching quote in the request and ${downgraded === 1 ? "was" : "were"} turned into questions.`);
    }
  } else if (opts.aiError) {
    notices.push(`AI assist unavailable (${opts.aiError}). Showing rule-engine results only.`);
  }

  return assemble({ source, reply: "", projectType, items, vague, engines, notices, questions: [], readiness: 0 });
}

/** Add AI items that the rules did not already find. */
function mergeAi(base: Item[], ai: Item[]): Item[] {
  const out = [...base];
  for (const a of ai) {
    const dup = out.some(
      (b) =>
        b.category === a.category &&
        (b.label.toLowerCase() === a.label.toLowerCase() ||
          (a.start !== undefined && b.start !== undefined && b.origin === "request" && a.start < b.end! && a.end! > b.start)),
    );
    if (!dup) out.push(a);
  }
  return out;
}

/**
 * Recompute everything derived from the items: Missing decisions, resolved
 * flags, questions and readiness. Called after analysis, replies and edits.
 */
export function assemble(a: Analysis): Analysis {
  const required = REQUIRED[a.projectType];
  // Start from the real items; checklist-generated Missing items are rebuilt.
  let items = a.items.filter((i) => !(i.status === "missing" && i.engine === "rules"));

  const confirmed = new Set(items.filter((i) => i.status === "confirmed").map((i) => i.category));
  const answered = new Set(items.filter((i) => i.status === "confirmed" && i.origin !== "request").map((i) => i.category));

  items = items.map((i) => {
    if (i.status !== "unclear") return i;
    const resolved = answered.has(i.category) || (SINGLE_VALUE.includes(i.category) && confirmed.has(i.category));
    return { ...i, resolved };
  });

  // AI-downgraded Missing items for a now-confirmed category are no longer open.
  items = items.filter((i) => !(i.status === "missing" && confirmed.has(i.category)));

  for (const d of required) {
    if (!confirmed.has(d.category)) {
      items.push({
        id: `m-${d.category}`,
        category: d.category,
        label: d.missingLabel,
        status: "missing",
        note: d.why,
        question: d.question,
        origin: "request",
        engine: "rules",
      });
    }
  }

  const readiness = required.length ? Math.round((required.filter((d) => confirmed.has(d.category)).length / required.length) * 100) : 0;
  return { ...a, items, questions: rankQuestions(items, a.projectType), readiness };
}

function rankQuestions(items: Item[], projectType: ProjectType): Question[] {
  const requiredCats = new Set(REQUIRED[projectType].map((d) => d.category));
  const open = items.filter((i) => i.status !== "confirmed" && !i.resolved && i.question);

  // One question per category keeps the list short. Quoted Unclear wording is
  // preferred over a generic Missing question, and the client's own words are
  // repeated back so they see why we ask.
  const byCategory = new Map<Category, Item[]>();
  for (const i of open) byCategory.set(i.category, [...(byCategory.get(i.category) ?? []), i]);

  const qs: (Question & { score: number })[] = [];
  for (const [category, group] of byCategory) {
    const unclear = group.filter((i) => i.status === "unclear");
    const rep = unclear[0] ?? group[0];
    const quotes = [...new Set(unclear.filter((i) => i.label.startsWith("Vague")).map((i) => i.quote!))];
    const alreadyQuotes = rep.question!.includes('"');
    const text = quotes.length && !alreadyQuotes ? `You wrote ${quotes.map((q) => `"${q}"`).join(", ")}. ${rep.question}` : rep.question!;
    const priority = priorityOf(category);
    // Lower score = asked first: core decisions, then decisions this project
    // type needs, then quoted wording before generic gaps.
    const score = priority * 10 + (requiredCats.has(category) ? 0 : 5) + (unclear.length ? 1 : 2);
    qs.push({
      id: `q-${category}`,
      text,
      category,
      priority,
      reason: unclear.length ? `Unclear: ${unclear.map((i) => `"${i.quote}"`).join(", ")}` : `Missing: ${DECISIONS[category]?.why ?? rep.label}`,
      score,
    });
  }
  return qs.sort((x, y) => x.score - y.score).map(({ score: _s, ...q }) => q);
}
