// Vague-term rule engine. Each entry is a word or phrase that sounds like a
// requirement but cannot be built or tested as written.

import type { Category, VagueHit } from "./types";

interface VagueTerm {
  terms: string[];
  category: Category;
  why: string;
  question: string;
  /** Phrases that make a fixed-price quote risky (scope creep). */
  risk?: boolean;
}

const VAGUE_TERMS: VagueTerm[] = [
  {
    terms: ["asap", "as soon as possible", "quickly", "quick", "urgent", "urgently", "fast turnaround", "right away", "immediately", "soonish", "soon", "rush", "in no time", "at the earliest", "jaldi", "jaldi se", "jaldi chahiye", "turant", "fatafat", "abhi ke abhi"],
    category: "deadline",
    why: "Speed words do not give a date.",
    question: "What is the exact date you need this live (and is there an earlier date for a first draft)?",
  },
  {
    terms: ["modern", "sleek", "clean", "fresh", "trendy", "stylish", "beautiful", "attractive", "eye-catching", "nice looking", "good looking", "premium", "elegant", "minimal", "minimalist", "aesthetic", "stunning", "classy", "polished", "accha sa", "acha sa", "achha sa", "sundar", "badhiya", "mast", "zabardast", "modern sa", "stylish sa"],
    category: "design",
    why: "Style words mean different things to different people.",
    question: "Can you share 2-3 websites or apps whose look you like, plus your logo, colours and fonts if you have them?",
  },
  {
    terms: ["simple", "basic", "straightforward", "nothing fancy", "lightweight", "quick and dirty", "simple sa", "basic sa", "chhota sa", "chota sa"],
    category: "features",
    why: "\"Simple\" hides the actual scope; one person's simple is another's complex.",
    question: "Which exact pages and features must the first version include?",
  },
  {
    terms: ["user-friendly", "user friendly", "intuitive", "easy to use", "seamless", "smooth", "responsive", "mobile-friendly", "mobile friendly", "accessible"],
    category: "acceptance",
    why: "Quality words need a test that says when they are met.",
    question: "How will you judge this is done (for example: works on phones and desktop, loads in under 3 seconds, passes accessibility checks)?",
  },
  {
    terms: ["professional", "high quality", "high-quality", "top quality", "best", "world-class", "world class", "perfect", "amazing", "awesome", "robust", "next level", "next-level"],
    category: "acceptance",
    why: "Praise words are not measurable.",
    question: "What would make you say the result is good enough to sign off?",
  },
  {
    terms: ["scalable", "secure", "fast", "fast-loading", "high performance", "performant", "optimized", "optimised", "seo friendly", "seo-friendly", "seo optimized", "reliable"],
    category: "tech",
    why: "Technical qualities need a target number or standard.",
    question: "Are there concrete targets (expected visitors, load time, security standard, SEO keywords)?",
  },
  {
    terms: ["some pages", "a few pages", "few pages", "couple of pages", "several pages", "multiple pages", "some screens", "a few screens"],
    category: "pages",
    why: "The number of pages drives most of the cost.",
    question: "Exactly which pages or screens do you need? Please list them.",
  },
  {
    terms: ["etc", "etc.", "and so on", "and more", "stuff like that", "things like that", "all the usual", "the usual", "standard features", "all features", "everything", "whatever is needed", "anything else", "sab kuch", "baaki sab", "wagera", "waghera", "vagaira", "aur bhi"],
    category: "features",
    why: "Open-ended lists leave scope undefined.",
    question: "Please list every feature you expect; anything not listed will be quoted separately.",
  },
  {
    terms: ["cheap", "low budget", "affordable", "reasonable", "budget-friendly", "not too expensive", "cost-effective", "within budget", "tight budget", "budget is tight", "limited budget", "small budget", "sasta", "saste mein", "kam budget", "kam paise", "budget kam hai", "zyada mehnga nahi"],
    category: "budget",
    why: "Budget words do not give an amount.",
    question: "What budget range have you set for this project?",
  },
  {
    terms: ["like amazon", "like airbnb", "like uber", "like instagram", "like facebook", "like netflix", "like zomato", "like swiggy", "like flipkart", "similar to", "something like", "inspired by", "app like", "website like", "site like", "store like", "jaisa", "jaisi"],
    category: "features",
    why: "Comparisons to big products imply hundreds of features.",
    question: "Which specific features of that product do you need in the first version?",
  },
  {
    terms: ["some content", "content later", "will figure out", "figure it out", "we'll see", "to be decided", "tbd", "kind of", "sort of", "somehow", "not sure", "dekh lenge", "dekhte hain", "baad mein dekhenge", "shayad", "pata nahi"],
    category: "deliverables",
    why: "Hedged wording means the decision has not been made yet.",
    question: "Can you confirm this point, or should it be left out of the first version?",
  },
  {
    terms: ["unlimited revisions", "unlimited changes", "unlimited edits", "as many revisions", "as many changes", "free changes", "free maintenance", "free support", "lifetime support", "lifetime maintenance", "small changes later", "minor changes later", "small tweaks", "minor tweaks", "whenever we need", "ongoing changes", "keep adding", "add more later", "changes karte rahenge", "baad mein changes"],
    category: "revisions",
    why: "Open-ended promises turn a fixed price into unpaid work.",
    question: "How many revision rounds are included, and how should changes after that be charged?",
    risk: true,
  },
  {
    terms: ["just a small", "only a small", "should be easy", "won't take long", "shouldn't take long", "quick job", "simple job", "easy job", "5 minute job", "small job", "chhota sa kaam", "chota sa kaam"],
    category: "features",
    why: "Minimising words set a low price expectation before the scope is known.",
    question: "Which exact pages and features must the first version include, so the effort can be estimated?",
    risk: true,
  },
  {
    terms: ["engaging", "interactive", "dynamic", "creative", "unique", "innovative", "catchy"],
    category: "design",
    why: "These words describe a feeling, not a feature.",
    question: "What should a visitor be able to do or experience that would feel engaging to you?",
  },
];

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// One regex per term, longest first, so "as soon as possible" wins over "soon".
const COMPILED = VAGUE_TERMS.flatMap((v) =>
  v.terms.map((t) => ({ term: t, v, re: new RegExp(`(?<![\\w-])${escapeRe(t)}(?![\\w-])`, "gi") })),
).sort((a, b) => b.term.length - a.term.length);

export const VAGUE_TERM_COUNT = COMPILED.length;

// Phrases that signal scope creep: open-ended promises, minimising words,
// open lists and comparisons to big products. Used by the quote-risk check.
const RISK_TERMS = new Set(VAGUE_TERMS.filter((v) => v.risk).flatMap((v) => v.terms));
const PROMISE_TERMS = new Set(VAGUE_TERMS.filter((v) => v.risk && v.category === "revisions").flatMap((v) => v.terms));
const OPEN_SCOPE_TERMS = new Set(
  VAGUE_TERMS.filter((v) => !v.risk && v.category === "features" && v.why.match(/Open-ended|Comparisons/)).flatMap((v) => v.terms),
);

export type ScopeSignal = "promise" | "minimise" | "open";

export function scopeSignal(quote: string): ScopeSignal | null {
  const q = quote.toLowerCase();
  if (PROMISE_TERMS.has(q)) return "promise";
  if (RISK_TERMS.has(q)) return "minimise";
  if (OPEN_SCOPE_TERMS.has(q)) return "open";
  return null;
}

export function findVague(text: string): VagueHit[] {
  const hits: VagueHit[] = [];
  const taken: [number, number][] = [];
  for (const { term, v, re } of COMPILED) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const start = m.index;
      const end = start + m[0].length;
      if (taken.some(([s, e]) => start < e && end > s)) continue;
      taken.push([start, end]);
      hits.push({ term, quote: m[0], start, end, category: v.category, why: v.why, question: v.question });
    }
  }
  return hits.sort((a, b) => a.start - b.start);
}
