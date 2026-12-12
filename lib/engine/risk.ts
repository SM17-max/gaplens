// Fixed-price quote risk: should the freelancer send a fixed price yet?
// Based only on what the analysis found: scope-creep phrases still open, and
// core decisions (scope, deadline, budget) not yet confirmed.

import type { Analysis, Category } from "./types";
import { scopeSignal } from "./vague";

export type RiskLevel = "low" | "medium" | "high";

export interface QuoteRisk {
  level: RiskLevel;
  score: number;
  reasons: string[];
  advice: string;
}

const CORE: { category: Category; label: string }[] = [
  { category: "budget", label: "Budget not confirmed" },
  { category: "deadline", label: "Deadline not confirmed" },
  { category: "pages", label: "Page / screen count not confirmed" },
  { category: "features", label: "Feature list not confirmed" },
];

const ADVICE: Record<RiskLevel, string> = {
  high: "Don't send a fixed price yet. Send the questions first, or quote a small paid discovery step.",
  medium: "Quote a range, and list your assumptions and the open points next to it.",
  low: "Safe to quote. Use the checklist as the agreed scope and charge extras separately.",
};

export function quoteRisk(a: Analysis): QuoteRisk {
  const reasons: string[] = [];
  let score = 0;
  let promise = false;

  for (const item of a.items) {
    if (item.resolved || item.status !== "unclear" || !item.quote || !item.label.startsWith("Vague:")) continue;
    const signal = scopeSignal(item.quote);
    if (signal === "promise") {
      promise = true;
      score += 3;
      reasons.push(`"${item.quote}": open-ended promise of free work`);
    } else if (signal === "minimise") {
      score += 2;
      reasons.push(`"${item.quote}": sets a low price expectation before scope is known`);
    } else if (signal === "open") {
      score += 1;
      reasons.push(`"${item.quote}": open-ended scope`);
    }
  }

  const required = new Set(a.items.filter((i) => i.status === "missing").map((i) => i.category));
  const confirmed = new Set(a.items.filter((i) => i.status === "confirmed").map((i) => i.category));
  for (const c of CORE) {
    // Pages and features only count when this project type needs them.
    if (!confirmed.has(c.category) && (required.has(c.category) || c.category === "budget" || c.category === "deadline")) {
      score += 1;
      reasons.push(c.label);
    }
  }

  // Too little is decided to estimate effort at all.
  if (a.readiness < 40) {
    score += 3;
    reasons.unshift(`Only ${a.readiness}% of key decisions confirmed`);
  }

  const level: RiskLevel = promise || score >= 5 ? "high" : score >= 2 ? "medium" : "low";
  return { level, score, reasons, advice: ADVICE[level] };
}
