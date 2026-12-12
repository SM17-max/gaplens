// Shared types for the GapLens analysis engine.

export type Status = "confirmed" | "unclear" | "missing";

/** Where an item came from. Only "request", "reply" and "user" can be Confirmed. */
export type Origin = "request" | "reply" | "user";

/** Which engine proposed the item. */
export type Engine = "rules" | "ai" | "user";

/**
 * The decisions a brief needs. Every item belongs to one, and the checklist of
 * required decisions per project type is written in terms of these keys.
 */
export type Category =
  | "project_type"
  | "deliverables"
  | "pages"
  | "features"
  | "platform"
  | "design"
  | "content"
  | "deadline"
  | "budget"
  | "tech"
  | "integrations"
  | "hosting"
  | "audience"
  | "responsibilities"
  | "revisions"
  | "acceptance";

export interface Item {
  id: string;
  category: Category;
  /** Short human label, e.g. "5 pages" or "Contact form". */
  label: string;
  status: Status;
  /** Exact text from the request (or reply). Required for confirmed and unclear items. */
  quote?: string;
  /** Character range of the quote inside the source text, set by the verifier. */
  start?: number;
  end?: number;
  /** Why this item has its status, shown to the user. */
  note?: string;
  origin: Origin;
  engine: Engine;
  /** For unclear and missing items: the question to put to the client. */
  question?: string;
  /** An unclear item answered later by the client reply or the user. */
  resolved?: boolean;
}

export interface VagueHit {
  term: string;
  quote: string;
  start: number;
  end: number;
  category: Category;
  why: string;
  question: string;
}

export interface Question {
  id: string;
  text: string;
  category: Category;
  /** 1 = most important. */
  priority: 1 | 2 | 3;
  reason: string;
}

export interface Analysis {
  /** The request exactly as pasted (after privacy masking). */
  source: string;
  /** Client replies pasted later (reply loop), joined in order. */
  reply: string;
  projectType: ProjectType;
  items: Item[];
  vague: VagueHit[];
  questions: Question[];
  /** 0-100: share of required decisions that are Confirmed. */
  readiness: number;
  engines: Engine[];
  /** Notes about the run, e.g. "AI unavailable, rule engine only". */
  notices: string[];
}

export type ProjectType = "website" | "ecommerce" | "mobile_app" | "web_app" | "design" | "content" | "general";

export const CATEGORY_LABELS: Record<Category, string> = {
  project_type: "Project type",
  deliverables: "Deliverables",
  pages: "Pages / screens",
  features: "Features",
  platform: "Platform",
  design: "Design & style",
  content: "Content",
  deadline: "Deadline",
  budget: "Budget",
  tech: "Technology",
  integrations: "Integrations",
  hosting: "Hosting & domain",
  audience: "Audience",
  responsibilities: "Responsibilities",
  revisions: "Revisions",
  acceptance: "Definition of done",
};

export const PROJECT_TYPE_LABELS: Record<ProjectType, string> = {
  website: "Website",
  ecommerce: "Online store",
  mobile_app: "Mobile app",
  web_app: "Web application",
  design: "Design work",
  content: "Content / copywriting",
  general: "General project",
};
