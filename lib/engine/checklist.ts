// Fixed checklist of decisions every brief needs, per project type.
// Missing items come from here, never from AI guesses, so the same request
// always produces the same Missing list.

import type { Category, ProjectType } from "./types";

export interface Decision {
  category: Category;
  missingLabel: string;
  question: string;
  /** 1 = changes scope/cost/time the most. */
  priority: 1 | 2 | 3;
  why: string;
}

const D: Record<string, Decision> = {
  deliverables: { category: "deliverables", missingLabel: "What exactly is being delivered", question: "What exactly should be delivered at the end (for example: a website, an app, designs, source files)?", priority: 1, why: "Defines the whole scope." },
  pages: { category: "pages", missingLabel: "List of pages / screens", question: "Which pages or screens do you need? Please list them (for example: Home, About, Services, Contact).", priority: 1, why: "Page count drives most of the cost and time." },
  features: { category: "features", missingLabel: "Required features", question: "What must the product do beyond showing information (for example: contact form, booking, payments, login)?", priority: 1, why: "Each feature adds build and test time." },
  platform: { category: "platform", missingLabel: "Target platforms", question: "Should the app run on Android, iOS, or both? Does it need a web version?", priority: 1, why: "Each platform is a separate build and store listing." },
  deadline: { category: "deadline", missingLabel: "Deadline", question: "What is the exact date this must be live, and is there a fixed event behind that date?", priority: 1, why: "Sets the schedule and whether the scope is realistic." },
  budget: { category: "budget", missingLabel: "Budget", question: "What budget range have you set for this project?", priority: 1, why: "Decides how much of the scope is affordable." },
  content: { category: "content", missingLabel: "Who provides the content", question: "Who will provide the text, images and logo, and by when will they be ready?", priority: 2, why: "Missing content is the most common cause of delay." },
  design: { category: "design", missingLabel: "Design direction / brand assets", question: "Do you have a logo, brand colours or example sites you like?", priority: 2, why: "Avoids redesign rounds." },
  integrations: { category: "integrations", missingLabel: "Payment and third-party services", question: "Which payment gateway or other services must it connect to (for example: Razorpay, Stripe, WhatsApp)?", priority: 2, why: "Integrations need accounts, keys and testing." },
  audience: { category: "audience", missingLabel: "Users and roles", question: "Who will use it, and are there different roles (for example: customer, staff, admin)?", priority: 2, why: "Roles decide screens and permissions." },
  acceptance: { category: "acceptance", missingLabel: "Definition of done", question: "How will we agree the work is finished (for example: specific pages live, works on mobile, you have tested and approved)?", priority: 2, why: "Without it, the project has no clear end." },
  hosting: { category: "hosting", missingLabel: "Hosting and domain", question: "Do you already have a domain and hosting, or should that be arranged as part of the project?", priority: 3, why: "Affects running costs and who owns the site." },
  revisions: { category: "revisions", missingLabel: "Number of revision rounds", question: "How many rounds of changes are included before extra work is charged?", priority: 3, why: "Prevents endless change requests." },
  tech: { category: "tech", missingLabel: "Technology / platform choice", question: "Do you have a preferred platform or technology (for example: WordPress, Shopify, custom code), or is it our choice?", priority: 3, why: "Affects who can maintain it later." },
};

export const REQUIRED: Record<ProjectType, Decision[]> = {
  website: [D.deliverables, D.pages, D.features, D.deadline, D.budget, D.content, D.design, D.acceptance, D.hosting, D.revisions],
  ecommerce: [D.deliverables, D.pages, D.features, D.deadline, D.budget, D.integrations, D.content, D.design, D.acceptance, D.hosting, D.revisions],
  mobile_app: [D.deliverables, D.platform, D.features, D.deadline, D.budget, D.audience, D.design, D.acceptance, D.hosting, D.revisions],
  web_app: [D.deliverables, D.features, D.audience, D.deadline, D.budget, D.design, D.acceptance, D.hosting, D.tech, D.revisions],
  design: [D.deliverables, D.design, D.deadline, D.budget, D.acceptance, D.revisions],
  content: [D.deliverables, D.audience, D.deadline, D.budget, D.acceptance, D.revisions],
  general: [D.deliverables, D.features, D.deadline, D.budget, D.content, D.acceptance],
};

export const DECISIONS = D;

export function priorityOf(category: Category): 1 | 2 | 3 {
  return (D[category]?.priority ?? 3) as 1 | 2 | 3;
}
