// Vague-term rule engine. Each entry is a word or phrase that sounds like a
// requirement but cannot be built or tested as written.

import type { Category, VagueHit } from "./types";

interface VagueTerm {
  terms: string[];
  category: Category;
  why: string;
  question: string;
}

const VAGUE_TERMS: VagueTerm[] = [
  {
    terms: ["asap", "as soon as possible", "quickly", "quick", "urgent", "urgently", "fast turnaround", "right away", "immediately", "soonish", "soon", "rush", "in no time", "at the earliest"],
    category: "deadline",
    why: "Speed words do not give a date.",
    question: "What is the exact date you need this live (and is there an earlier date for a first draft)?",
  },
  {
    terms: ["modern", "sleek", "clean", "fresh", "trendy", "stylish", "beautiful", "attractive", "eye-catching", "nice looking", "good looking", "premium", "elegant", "minimal", "minimalist", "aesthetic", "stunning", "classy", "polished"],
    category: "design",
    why: "Style words mean different things to different people.",
    question: "Can you share 2-3 websites or apps whose look you like, plus your logo, colours and fonts if you have them?",
  },
  {
    terms: ["simple", "basic", "straightforward", "nothing fancy", "lightweight", "quick and dirty"],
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
    terms: ["etc", "etc.", "and so on", "and more", "stuff like that", "things like that", "all the usual", "the usual", "standard features", "all features", "everything", "whatever is needed", "anything else"],
    category: "features",
    why: "Open-ended lists leave scope undefined.",
    question: "Please list every feature you expect; anything not listed will be quoted separately.",
  },
  {
    terms: ["cheap", "low budget", "affordable", "reasonable", "budget-friendly", "not too expensive", "cost-effective", "within budget", "tight budget", "budget is tight", "limited budget", "small budget"],
    category: "budget",
    why: "Budget words do not give an amount.",
    question: "What budget range have you set for this project?",
  },
  {
    terms: ["like amazon", "like airbnb", "like uber", "like instagram", "like facebook", "like netflix", "like zomato", "like swiggy", "like flipkart", "similar to", "something like", "inspired by"],
    category: "features",
    why: "Comparisons to big products imply hundreds of features.",
    question: "Which specific features of that product do you need in the first version?",
  },
  {
    terms: ["some content", "content later", "will figure out", "figure it out", "we'll see", "to be decided", "tbd", "kind of", "sort of", "somehow", "not sure"],
    category: "deliverables",
    why: "Hedged wording means the decision has not been made yet.",
    question: "Can you confirm this point, or should it be left out of the first version?",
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
