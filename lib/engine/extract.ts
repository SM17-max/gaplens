// Rule-based extraction. Every Confirmed item it produces carries the exact
// matched text and its position, so nothing is Confirmed without a quote.

import type { Category, Item, Origin, ProjectType, Status } from "./types";

let seq = 0;
export function newId(prefix = "i") {
  seq = (seq + 1) % 1e9;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}`;
}

interface Hit {
  category: Category;
  label: string;
  status: Status;
  start: number;
  end: number;
  note?: string;
  question?: string;
}

const NUM_WORDS: Record<string, number> = {
  one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, fifteen: 15, twenty: 20,
};
const NUM = "(\\d{1,3}|one|single|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)";
const toNum = (s: string) => (/^\d+$/.test(s) ? Number(s) : NUM_WORDS[s.toLowerCase()] ?? NaN);

function cap(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Run a regex over the text and turn every match into a hit. */
function scan(text: string, re: RegExp, make: (m: RegExpExecArray) => Omit<Hit, "start" | "end"> | null, group = 0): Hit[] {
  const out: Hit[] = [];
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = g.exec(text))) {
    const made = make(m);
    if (made) {
      const sub = m[group] ?? m[0];
      const start = m.index + (group ? m[0].indexOf(sub) : 0);
      out.push({ ...made, start, end: start + sub.length });
    }
    if (m[0].length === 0) g.lastIndex++;
  }
  return out;
}

// ---------- Project type ----------

const TYPE_RULES: { type: ProjectType; label: string; re: RegExp }[] = [
  { type: "ecommerce", label: "Online store", re: /\b(e-?commerce( (site|website|store|platform))?|online (store|shop)|web ?shop|shopify store|woocommerce|sell (our |my )?products online)\b/i },
  { type: "mobile_app", label: "Mobile app", re: /\b((android|ios|iphone|mobile|flutter|react native)( and (android|ios))? app(lication)?|app for (android|ios|phones?|mobile)|play store|app store)\b/i },
  { type: "web_app", label: "Web application", re: /\b(web ?app(lication)?|saas|dashboard|portal|crm|erp|booking system|management system|admin panel|internal tool)\b/i },
  { type: "website", label: "Website", re: /\b(website|web site|landing page|one-?pager|homepage|portfolio site|blog site|site)\b/i },
  { type: "design", label: "Design", re: /\b(logo design|(design|create|make|need) (a |an |our |the )?(new )?logo|branding|brand identity|ui\/ux design|ui design|ux design|mock-?ups?|wireframes?|figma design|poster|brochure|flyer|banner design)\b/i },
  // A bare "app" with no platform named is most often a phone app.
  { type: "mobile_app", label: "Mobile app", re: /\b((an? |the |our |mobile |new )apps?|apps? (banana|banwana|banani|chahiye))\b/i },
  { type: "content", label: "Content", re: /\b(blog posts?|articles?|copywriting|copy for|content writing|product descriptions)\b/i },
];

/**
 * "used on our website", "link it to my existing site": an existing asset named as
 * context, not something to build. (A change verb such as "redesign our website"
 * still counts as a deliverable.)
 */
const CONTEXT_BEFORE = /\b(on|for|in|to|from|into|with|via|through|of|at)\s+(our|my|your|the|their)\s+(existing\s+|current\s+|old\s+|own\s+)?$/i;

function firstDeliverableMatch(text: string, re: RegExp): RegExpExecArray | null {
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g");
  let m: RegExpExecArray | null;
  while ((m = g.exec(text))) {
    if (!CONTEXT_BEFORE.test(text.slice(Math.max(0, m.index - 40), m.index))) return m;
    if (m[0].length === 0) g.lastIndex++;
  }
  return null;
}

function deliverableLabel(type: ProjectType, fallback: string, matched: string): string {
  if (type === "mobile_app" || type === "website" || type === "ecommerce" || type === "web_app") return fallback;
  if (type === "design" && /logo/i.test(matched)) return "Logo";
  return cap(matched);
}

export function detectProjectType(text: string): { type: ProjectType; hits: Hit[] } {
  const hits: Hit[] = [];
  let type: ProjectType = "general";
  for (const r of TYPE_RULES) {
    const m = firstDeliverableMatch(text, r.re);
    if (!m) continue;
    if (type === "general") type = r.type;
    hits.push({ category: "deliverables", label: deliverableLabel(r.type, r.label, m[0]), status: "confirmed", start: m.index, end: m.index + m[0].length });
  }
  return { type, hits };
}

// ---------- Pages ----------

const PAGE_NAMES = ["home", "homepage", "about us", "about", "contact us", "contact", "services", "service", "portfolio", "gallery", "blog", "pricing", "faq", "faqs", "testimonials", "team", "careers", "shop", "products", "product", "checkout", "cart", "menu", "events", "booking", "privacy policy", "terms"];
const PAGE_LABEL: Record<string, string> = {
  homepage: "Home", "about us": "About", "contact us": "Contact", service: "Services", product: "Products",
  faq: "FAQ", faqs: "FAQ", "privacy policy": "Privacy policy", terms: "Terms",
};
const PAGE_NAME_RE =new RegExp(`\\b(${PAGE_NAMES.map((p) => p.replace(" ", "\\s+")).join("|")})\\b`, "gi");

function pageHits(text: string): Hit[] {
  const hits: Hit[] = [];
  hits.push(
    ...scan(text, new RegExp(`\\b${NUM}[\\s-]*(?:page|pages|screen|screens)\\b`, "i"), (m) => {
      const n = toNum(m[1]);
      return Number.isFinite(n) ? { category: "pages", label: `${n} ${n === 1 ? "page" : "pages"}`, status: "confirmed" } : null;
    }),
    ...scan(text, /\b(one-?pager|single[- ]page (site|website))\b/i, () => ({ category: "pages", label: "1 page", status: "confirmed" })),
  );
  // Named pages: only count a name when it sits next to the word page/section/screen
  // or inside a list that mentions pages, so "contact form" is not read as a page.
  const sentences = text.split(/(?<=[.!?\n])/);
  let offset = 0;
  for (const s of sentences) {
    const listContext = /\b(pages?|screens?|sections?|tabs?)\b/i.test(s);
    if (listContext) {
      PAGE_NAME_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = PAGE_NAME_RE.exec(s))) {
        const after = s.slice(m.index + m[0].length, m.index + m[0].length + 12);
        if (/^\s*(form|button|number|details|info|email)/i.test(after)) continue;
        const raw = m[1].replace(/\s+/g, " ").toLowerCase();
        const name = PAGE_LABEL[raw] ?? cap(raw);
        hits.push({ category: "pages", label: `${name} page`, status: "confirmed", start: offset + m.index, end: offset + m.index + m[0].length });
      }
    }
    offset += s.length;
  }
  return hits;
}

// ---------- Features and integrations ----------

const FEATURES: { label: string; re: RegExp; category?: Category }[] = [
  { label: "Contact form", re: /\b(contact|enquiry|inquiry|lead) form\b/i },
  { label: "Online ordering", re: /\b(online orders?|order(ing)? online|place (an |their |your )?orders?|take orders?|accept orders?)\b/i },
  { label: "Menu display", re: /\b((see|view|browse|show|display) (our |the )?menu|online menu|digital menu|menu page)\b/i },
  { label: "Online booking / appointments", re: /\b(online booking|book(ing)? (an? |the |their )?(appointments?|slots?|tables?|rooms?|sessions?|classes?)|appointment (booking|scheduling)|booking (form|feature|system))\b/i },
  { label: "Online payments", re: /\b(online payments?|payment gateway|accept payments?|pay online|upi payments?|card payments?)\b/i },
  { label: "User login / accounts", re: /\b(user (login|accounts?|registration|profiles?)|log ?in|sign ?up|sign ?in|authentication|register (an )?account)\b/i },
  { label: "Admin panel / CMS", re: /\b(admin (panel|dashboard|area)|cms|content management|edit (the )?content (myself|ourselves))\b/i },
  { label: "Blog", re: /\bblog\b/i },
  { label: "Search", re: /\bsearch( bar| function(ality)?| feature)?\b/i },
  { label: "Live chat / chatbot", re: /\b(live chat|chat ?bot|chat support|in-app chat|chat feature)\b/i },
  { label: "Newsletter sign-up", re: /\b(newsletter|email (list|subscription|sign-?up))\b/i },
  { label: "Image gallery", re: /\b(photo|image) gallery\b/i },
  { label: "Map / location", re: /\b(google maps?|map (of|showing|with)|location map|store locator)\b/i },
  { label: "Reviews / ratings", re: /\b(reviews?|ratings?)\b/i },
  { label: "Notifications", re: /\b(push notifications?|email notifications?|sms (alerts?|notifications?)|notifications?|reminders?)\b/i },
  { label: "Multiple languages", re: /\b(multi-?lingual|multi-?language|multiple languages|hindi and english|english and hindi|translation)\b/i },
  { label: "Shopping cart & checkout", re: /\b(shopping cart|add to cart|checkout|cart)\b/i },
  { label: "Product catalogue", re: /\b(product (catalog(ue)?|listings?|pages?)|catalog(ue)?)\b/i },
  { label: "Inventory management", re: /\b(inventory|stock (management|tracking))\b/i },
  { label: "Order tracking", re: /\b(order tracking|track (their |my )?orders?|delivery tracking)\b/i },
  { label: "Invoices / billing", re: /\b(invoices?|invoicing|billing)\b/i },
  { label: "Reports & analytics dashboard", re: /\b(reports?|analytics dashboard|charts?)\b/i },
  { label: "Filters & sorting", re: /\b(filters?|sorting|sort by)\b/i },
  { label: "Wishlist", re: /\bwish ?list\b/i },
  { label: "Subscriptions / memberships", re: /\b(subscriptions?|memberships?|recurring payments?)\b/i },
  { label: "Video", re: /\b(videos?|video (background|section|player))\b/i },
  { label: "Testimonials section", re: /\btestimonials?\b/i },
  { label: "Calendar / scheduling", re: /\b(calendar|scheduling|schedule)\b/i },
  { label: "File upload", re: /\b(upload (files?|documents?|photos?|images?)|file upload)\b/i },
  { label: "Social media links", re: /\b(social media (links?|icons?|buttons?)|instagram feed|share buttons?)\b/i },
  { label: "Razorpay", re: /\brazorpay\b/i, category: "integrations" },
  { label: "Stripe", re: /\bstripe\b/i, category: "integrations" },
  { label: "PayPal", re: /\bpaypal\b/i, category: "integrations" },
  { label: "WhatsApp", re: /\bwhats ?app (button|chat|integration|link|ordering|notifications?|api|business)\b/i, category: "integrations" },
  { label: "Google Analytics", re: /\bgoogle analytics\b/i, category: "integrations" },
  { label: "Mailchimp", re: /\bmailchimp\b/i, category: "integrations" },
  { label: "Google Calendar", re: /\bgoogle calendar\b/i, category: "integrations" },
  { label: "Zoho / CRM integration", re: /\b(zoho|hubspot|salesforce|crm integration)\b/i, category: "integrations" },
];

function featureHits(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const f of FEATURES) {
    const m = new RegExp(f.re.source, "i").exec(text);
    if (m) hits.push({ category: f.category ?? "features", label: f.label, status: "confirmed", start: m.index, end: m.index + m[0].length });
  }
  return hits;
}

// ---------- Platform ----------

function platformHits(text: string): Hit[] {
  return [
    ...scan(text, /\b(android and ios|ios and android|both android and ios|both ios and android|cross-?platform)\b/i, () => ({ category: "platform", label: "Android and iOS", status: "confirmed" })),
    ...scan(text, /\b(android)\b(?! and ios)/i, () => ({ category: "platform", label: "Android", status: "confirmed" })),
    ...scan(text, /(?<!android and )\b(ios|iphone)\b(?! and android)/i, () => ({ category: "platform", label: "iOS", status: "confirmed" })),
    ...scan(text, /\b(desktop app|windows app|mac app)\b/i, (m) => ({ category: "platform", label: cap(m[1]), status: "confirmed" })),
  ];
}

// ---------- Dates ----------

/** Words just before a date that make it a deadline rather than a date mentioned for context. */
const DEADLINE_CUE = /\b(by|before|until|till|deadline|due|ready|live|launch(ed|ing)?|done|deliver(ed|y)?|finish(ed)?|complete(d)?|need(ed)? (it|this)|want (it|this)|no later than|latest|on or before|tak|pehle)\b/gi;

const MONTH = "(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)";

function dateHits(text: string): Hit[] {
  const hits: Hit[] = [];
  const explicit = [
    new RegExp(`\\b\\d{1,2}(st|nd|rd|th)?\\s+(of\\s+)?${MONTH}\\b(,?\\s*\\d{4})?`, "i"),
    new RegExp(`\\b${MONTH}\\s+\\d{1,2}(st|nd|rd|th)?\\b(,?\\s*\\d{4})?`, "i"),
    /\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/i,
    /\b\d{4}-\d{2}-\d{2}\b/i,
  ];
  for (const re of explicit) {
    hits.push(
      ...scan(text, re, (m) => {
        // "live by 15 March" is a deadline. "Our branch opens on 15 March" is a date
        // mentioned for context: treating it as the deadline would be an assumption.
        const sentenceStart = Math.max(text.slice(0, m.index).search(/[^.!?\n]*$/), 0);
        const before = text.slice(sentenceStart, m.index);
        const cues = [...before.matchAll(DEADLINE_CUE)].filter((c) => before.length - c.index! <= 30);
        if (cues.length) return { category: "deadline", label: `Date: ${m[0]}`, status: "confirmed" };
        const clause = text.slice(sentenceStart, m.index + m[0].length + Math.max(0, text.slice(m.index + m[0].length).search(/[.!?\n]|$/))).trim();
        return {
          category: "deadline",
          label: `Date mentioned: ${m[0]}`,
          status: "unclear",
          note: "A date is mentioned, but not as the deadline for this work.",
          question: `You mentioned ${m[0]} ("${clause}"). Must the work be finished before ${m[0]}? If not, what is the deadline, and is it fixed?`,
        };
      }),
    );
  }
  // Relative dates are real information but need an anchor, so they stay Unclear.
  const relative = [
    new RegExp(`\\b(within|in|under|by)\\s+(the\\s+)?(next\\s+)?(${NUM.slice(1, -1)}|a|an|couple of|few)\\s+(days?|weeks?|months?)\\b`, "i"),
    /\b(by|before)\s+(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|tonight|next week|next month|end of (the )?(week|month|year)|month[- ]end|year[- ]end|diwali|christmas|new year|launch)\b/i,
    /\b(this|next) (week|month|weekend|quarter)\b/i,
    new RegExp(`\\b(by|before|in)\\s+(early |mid |late |end of )?${MONTH}\\b(?!\\s+\\d)`, "i"),
    // Hinglish: "Diwali se pehle", "agle hafte", "do hafte mein".
    /\b(diwali|holi|eid|christmas|new year|pongal|onam|navratri|dussehra|launch)\s+(se\s+)?(pehle|tak)\b/i,
    /\b(agle|is)\s+(hafte|mahine|week|month|saal)\b/i,
    new RegExp(`\\b(${NUM.slice(1, -1)}|ek|do|teen|char|chaar|paanch)\\s+(din|dino|hafte|hafton|mahine|mahino)\\s*(mein|me|tak|ke andar)\\b`, "i"),
  ];
  for (const re of relative) {
    hits.push(
      ...scan(text, re, (m) => ({
        category: "deadline",
        label: `Timing: ${m[0]}`,
        status: "unclear",
        note: "Relative timing: it depends on when work starts.",
        question: `You mentioned "${m[0]}". What is the exact calendar date, and does it count from today or from when content is ready?`,
      })),
    );
  }
  return hits;
}

// ---------- Budget ----------

function budgetHits(text: string): Hit[] {
  const amount = /(?:₹|rs\.?|inr|\$|usd|€|eur|£|gbp)\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakhs?|l|thousand|hazaa?r|hajaa?r)\b)?(?:\s?(?:-|to)\s?(?:₹|rs\.?|\$|€|£)?\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:k|lakhs?|l|thousand|hazaa?r|hajaa?r)\b)?)?|\b\d[\d,]*(?:\.\d+)?\s?(?:k|lakhs?|thousand|hazaa?r|hajaa?r)?\s?(?:rupees|rupaye|rupay|rs|inr|dollars|usd|euros?|pounds)\b/i;
  return [
    ...scan(text, amount, (m) => ({ category: "budget", label: `Budget: ${m[0].trim()}`, status: "confirmed" })),
    // "budget is 20k", "budget: 50,000": the word budget makes a bare number an amount.
    ...scan(text, /\bbudget\s*(?:is|of|:|=|-)?\s*(?:around|about|approx\.?|~|max(?:imum)?|up to)?\s*(\d[\d,]*(?:\.\d+)?\s?(?:k|lakhs?|l|thousand|hazaa?r|hajaa?r)?)\b/i, (m) => ({ category: "budget", label: `Budget: ${m[1].trim()}`, status: "confirmed" }), 1),
  ];
}

// ---------- Technology, hosting ----------

const TECH = ["wordpress", "shopify", "wix", "webflow", "squarespace", "react native", "react", "next\\.?js", "angular", "vue", "flutter", "kotlin", "swift", "laravel", "django", "flask", "node\\.?js", "php", "firebase", "supabase", "aws", "azure", "mongodb", "mysql", "postgres(ql)?", "html", "tailwind", "bootstrap", "figma"];

function techHits(text: string): Hit[] {
  const hits: Hit[] = [];
  for (const t of TECH) {
    const m = new RegExp(`\\b${t}\\b`, "i").exec(text);
    if (m) hits.push({ category: "tech", label: m[0].replace(/^./, (c) => c.toUpperCase()), status: "confirmed", start: m.index, end: m.index + m[0].length });
  }
  return hits;
}

function hostingHits(text: string): Hit[] {
  return [
    ...scan(text, /\b(we|i)\s+(already\s+)?(have|own|bought|purchased)\s+(a\s+|the\s+|our\s+)?(domain|hosting|server)( and (hosting|domain))?\b/i, (m) => ({ category: "hosting", label: `Client already has ${m[5]}${m[6] ?? ""}`, status: "confirmed" })),
    ...scan(text, /\b(you|developer)\s+(should|will|can|need to)\s+(set up|handle|arrange|buy|provide)\s+(the\s+)?(hosting|domain)\b/i, (m) => ({ category: "hosting", label: `Builder arranges ${m[5]}`, status: "confirmed" })),
  ];
}

// ---------- Responsibilities and content ----------

function responsibilityHits(text: string): Hit[] {
  const asset = "(content|text|copy|images|photos|pictures|logo|product details|product photos|videos?|menu|prices|brand guidelines)";
  return [
    ...scan(text, new RegExp(`\\b(we|i)('ll| will| can| shall)?\\s+(provide|send|share|give|supply|write)\\s+(you\\s+)?(all\\s+)?(the\\s+|our\\s+)?${asset}`, "i"), (m) => ({ category: "content", label: `Client provides ${m[7]}`, status: "confirmed" })),
    ...scan(text, new RegExp(`\\b(you|the developer|the designer)\\s+(will|should|need to|must|have to|can)\\s+(write|create|provide|source|handle|take care of)\\s+(all\\s+)?(the\\s+)?${asset}`, "i"), (m) => ({ category: "content", label: `Builder creates ${m[6]}`, status: "confirmed" })),
    ...scan(text, new RegExp(`\\b(we|i)\\s+(already\\s+)?(have|has)\\s+(a\\s+|the\\s+|our\\s+)?${asset}`, "i"), (m) => ({ category: m[5].toLowerCase().startsWith("logo") || m[5].toLowerCase().startsWith("brand") ? "design" : "content", label: `Client has ${m[5]}`, status: "confirmed" })),
    ...scan(text, /\b(content|text|copy)\s+(is|are)\s+(ready|done|written)\b/i, () => ({ category: "content", label: "Content is ready", status: "confirmed" })),
  ];
}

function audienceHits(text: string): Hit[] {
  return scan(text, /\b(target(ed)? (audience|users|customers)( is| are|:)?|aimed at|for (our )?(customers|students|parents|patients|clients|members|employees|staff|small businesses|kids|children|tourists|users) (who|to|in|of)\b)[^.!?\n]{0,60}/i, (m) => ({ category: "audience", label: `Audience: ${m[0].trim()}`, status: "confirmed" }));
}

function revisionHits(text: string): Hit[] {
  return [
    ...scan(text, new RegExp(`\\b${NUM}\\s+(rounds?\\s+of\\s+)?(revisions?|changes|iterations)\\b`, "i"), (m) => ({ category: "revisions", label: `${m[0]}`, status: "confirmed" })),
    ...scan(text, /\bunlimited (revisions?|changes)\b/i, () => ({ category: "revisions", label: "Unlimited revisions", status: "unclear", note: "Unlimited revisions has no end point.", question: "How many rounds of revisions are included before extra changes are charged?" })),
  ];
}

function acceptanceHits(text: string): Hit[] {
  return [
    ...scan(text, /\b(load(s)? in (under|less than) \d+(\.\d+)?\s?(s|sec|seconds))\b/i, (m) => ({ category: "acceptance", label: cap(m[0]), status: "confirmed" })),
    ...scan(text, /\b(done when|complete when|sign[- ]off when|accepted when|acceptance criteria)[^.!?\n]{0,80}/i, (m) => ({ category: "acceptance", label: cap(m[0].trim()), status: "confirmed" })),
    ...scan(text, /\b(wcag ?2(\.\d)?( aa)?)\b/i, (m) => ({ category: "acceptance", label: `Accessibility: ${m[0].toUpperCase()}`, status: "confirmed" })),
  ];
}

// ---------- Hedges ----------

const HEDGE = /\b(maybe|possibly|perhaps|might|probably|optional(ly)?|if possible|if (the )?budget allows|nice to have|would be nice|later|in (the )?future|phase 2|not sure|not decided|shayad|baad (mein|me)|dekh lenge|dekhte hain|pata nahi)\b/i;

/**
 * A confirmed point inside a hedged clause ("maybe iOS later") was not really
 * decided, so it becomes Unclear. The clause runs between punctuation marks.
 */
export function hedgeIn(text: string, start: number, end: number): { word: string; clause: string } | null {
  const before = text.slice(0, start);
  const clauseStart = Math.max(before.search(/[^.,;!?\n]*$/), 0);
  const restIdx = text.slice(end).search(/[.,;!?\n]/);
  const clauseEnd = restIdx === -1 ? text.length : end + restIdx;
  const clause = text.slice(clauseStart, clauseEnd);
  const m = HEDGE.exec(clause);
  return m ? { word: m[0], clause: clause.trim() } : null;
}

function hedge(text: string, h: Hit): Hit {
  if (h.status !== "confirmed" || h.category === "deliverables") return h;
  const found = hedgeIn(text, h.start, h.end);
  if (!found) return h;
  const what = h.label.replace(/^(Date|Budget|Timing): /, "");
  return {
    ...h,
    status: "unclear",
    note: `Hedged with "${found.word}": mentioned, but not decided.`,
    question: `You wrote "${found.clause}". Is ${what} required in the first version, or can it wait?`,
  };
}

// ---------- Orchestration ----------

export interface Extraction {
  projectType: ProjectType;
  items: Item[];
}

/** Extract every item the rules can find. `origin` marks request vs client reply. */
export function extract(text: string, origin: Origin = "request"): Extraction {
  const { type, hits: typeHits } = detectProjectType(text);
  const hits = [
    ...typeHits,
    ...pageHits(text),
    ...featureHits(text),
    ...platformHits(text),
    ...dateHits(text),
    ...budgetHits(text),
    ...techHits(text),
    ...hostingHits(text),
    ...responsibilityHits(text),
    ...audienceHits(text),
    ...revisionHits(text),
    ...acceptanceHits(text),
  ];

  // Drop duplicates: same category and label, or a span already covered in that
  // category (e.g. "Date" and "Timing" on the same words).
  const kept: Hit[] = [];
  for (const h of hits.sort((a, b) => (a.status === b.status ? a.start - b.start : a.status === "confirmed" ? -1 : 1))) {
    const dup = kept.some(
      (k) => k.category === h.category && (k.label.toLowerCase() === h.label.toLowerCase() || (h.start < k.end && h.end > k.start)),
    );
    if (!dup) kept.push(h);
  }

  const items: Item[] = kept
    .sort((a, b) => a.start - b.start)
    .map((h) => hedge(text, h))
    .map((h) => ({
      id: newId(),
      category: h.category,
      label: h.label,
      status: h.status,
      quote: text.slice(h.start, h.end),
      start: h.start,
      end: h.end,
      note: h.note,
      question: h.question,
      origin,
      engine: "rules",
    }));
  return { projectType: type, items };
}
