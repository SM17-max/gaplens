import { describe, expect, it } from "vitest";
import { analyse } from "@/lib/engine/analyse";
import { buildBrief, buildChecklist, briefToMarkdown, TBC } from "@/lib/engine/brief";
import { redact } from "@/lib/engine/redact";
import { applyReply } from "@/lib/engine/reply";
import { findVague } from "@/lib/engine/vague";
import { locate, verifyProposals } from "@/lib/engine/verify";
import { SAMPLES } from "@/lib/samples";

const byCat = (a: ReturnType<typeof analyse>, cat: string, status?: string) =>
  a.items.filter((i) => i.category === cat && (!status || i.status === status));

describe("evidence rule: every Confirmed and Unclear item quotes the source", () => {
  for (const s of SAMPLES) {
    it(s.title, () => {
      const a = analyse(s.text);
      for (const i of a.items.filter((x) => x.status !== "missing")) {
        expect(i.quote, i.label).toBeTruthy();
        expect(a.source.slice(i.start!, i.end!)).toBe(i.quote);
      }
    });
  }
});

describe("the problem statement's own example", () => {
  const a = analyse("Build a modern website quickly");

  it("confirms only the deliverable", () => {
    const confirmed = a.items.filter((i) => i.status === "confirmed");
    expect(confirmed.map((i) => i.label)).toEqual(["Website"]);
  });

  it("flags modern and quickly as vague", () => {
    expect(a.vague.map((v) => v.term).sort()).toEqual(["modern", "quickly"]);
  });

  it("lists pages, features, content, deadline and budget as Missing", () => {
    const missing = a.items.filter((i) => i.status === "missing").map((i) => i.category);
    for (const c of ["pages", "features", "content", "deadline", "budget"]) expect(missing).toContain(c);
  });

  it("puts To be confirmed in every unsettled brief field", () => {
    const brief = buildBrief(a);
    expect(brief.find((f) => f.key === "deliverables")!.value).toBe("Website");
    expect(brief.find((f) => f.key === "deadline")!.value).toBe(TBC);
    expect(brief.find((f) => f.key === "pages")!.value).toBe(TBC);
  });

  it("asks a short, ranked list with priority-1 questions first", () => {
    expect(a.questions.length).toBeGreaterThan(3);
    expect(a.questions[0].priority).toBe(1);
    const prios = a.questions.map((q) => q.priority);
    expect([...prios].sort()).toEqual(prios);
  });

  it("has low readiness", () => {
    expect(a.readiness).toBeLessThan(20);
  });
});

describe("extraction on a detailed request", () => {
  const a = analyse(SAMPLES[1].text);
  it("finds page count and named pages", () => {
    const labels = byCat(a, "pages", "confirmed").map((i) => i.label);
    expect(labels).toContain("5 pages");
    expect(labels).toEqual(expect.arrayContaining(["Home page", "About page", "Services page", "Gallery page", "Contact page"]));
  });
  it("finds features", () => {
    const labels = byCat(a, "features", "confirmed").map((i) => i.label);
    expect(labels).toEqual(expect.arrayContaining(["Online booking / appointments", "Notifications"]));
  });
  it("finds budget, explicit date and responsibilities", () => {
    expect(byCat(a, "budget", "confirmed")[0].quote).toContain("40,000");
    expect(byCat(a, "deadline", "confirmed")[0].quote).toBe("15 January 2027");
    const content = byCat(a, "content", "confirmed").map((i) => i.label);
    expect(content.some((l) => l.startsWith("Client provides"))).toBe(true);
    expect(content.some((l) => l.startsWith("Builder creates"))).toBe(true);
  });
  it("still flags premium and mobile friendly", () => {
    expect(a.vague.map((v) => v.term)).toEqual(expect.arrayContaining(["premium", "mobile friendly"]));
  });
  it("is much more ready than the vague request", () => {
    expect(a.readiness).toBeGreaterThanOrEqual(60);
  });
});

describe("relative timing stays Unclear", () => {
  it("in 2 months", () => {
    const a = analyse("Need a booking web app in 2 months");
    const d = byCat(a, "deadline");
    expect(d.some((i) => i.status === "unclear" && i.quote === "in 2 months")).toBe(true);
    expect(d.some((i) => i.status === "confirmed")).toBe(false);
  });
  it("ASAP next to a real date asks no deadline question", () => {
    const a = analyse("Website needed ASAP, latest by 20 March 2027.");
    expect(a.questions.some((q) => q.category === "deadline")).toBe(false);
  });
});

describe("evidence lock (AI verification)", () => {
  const text = "We need a website with a contact form and a blog.";
  it("locates quotes ignoring case and spacing", () => {
    const at = text.indexOf("contact form");
    expect(locate(text, "Contact   FORM")).toEqual({ start: at, end: at + "contact form".length });
    expect(locate(text, "payment gateway")).toBeNull();
  });
  it("keeps quoted proposals and downgrades invented ones", () => {
    const { items, downgraded } = verifyProposals(text, [
      { category: "features", label: "Blog", status: "confirmed", quote: "a blog" },
      { category: "budget", label: "Budget ₹50,000", status: "confirmed", quote: "₹50,000" },
      { category: "pages", label: "Pricing page", status: "confirmed" },
    ]);
    expect(downgraded).toBe(2);
    expect(items[0].status).toBe("confirmed");
    expect(items[1].status).toBe("missing");
    expect(items[2].status).toBe("missing");
  });
  it("an invented AI fact never reaches the brief", () => {
    const a = analyse(text, { aiProposals: [{ category: "budget", label: "Budget: ₹50,000", status: "confirmed", quote: "₹50,000" }] });
    expect(buildBrief(a).find((f) => f.key === "budget")!.value).toBe(TBC);
    expect(a.notices.join(" ")).toMatch(/Evidence lock/);
  });
  it("ignores AI Missing items (they come from the checklist)", () => {
    const { items } = verifyProposals(text, [{ category: "hosting", label: "Hosting", status: "missing" }]);
    expect(items).toHaveLength(0);
  });
});

describe("client reply loop", () => {
  it("upgrades answered decisions and tags them as from the reply", () => {
    const a = analyse("Build a modern website quickly");
    const { analysis: b, added } = applyReply(a, "We need 4 pages. Budget is 25k and the deadline is 10 Feb 2027. We will provide the content.");
    expect(added).toBeGreaterThanOrEqual(4);
    for (const c of ["pages", "budget", "deadline", "content"]) {
      const conf = b.items.filter((i) => i.category === c && i.status === "confirmed");
      expect(conf.length, c).toBeGreaterThan(0);
      expect(conf[0].origin).toBe("reply");
      expect(b.reply.slice(conf[0].start!, conf[0].end!)).toBe(conf[0].quote);
      expect(b.items.some((i) => i.category === c && i.status === "missing")).toBe(false);
    }
    expect(b.items.find((i) => i.quote === "quickly")!.resolved).toBe(true);
    expect(b.readiness).toBeGreaterThan(a.readiness);
  });
});

describe("brief, checklist and export", () => {
  it("checklist holds confirmed scope plus To be confirmed placeholders", () => {
    const a = analyse("Need a website with a contact form.");
    const rows = buildChecklist(a);
    expect(rows.map((r) => r.text)).toEqual(expect.arrayContaining(["Website", "Contact form", `Pages / screens: ${TBC}`]));
  });
  it("user edits survive a rebuild", () => {
    const a = analyse("Build a website");
    const edited = buildBrief(a).map((f) => (f.key === "budget" ? { ...f, value: "₹30,000 (agreed on call)", edited: true } : f));
    expect(buildBrief(a, edited).find((f) => f.key === "budget")!.value).toBe("₹30,000 (agreed on call)");
  });
  it("markdown export quotes the original request", () => {
    const a = analyse("Build a website");
    const md = briefToMarkdown(a, buildBrief(a), buildChecklist(a), a.questions);
    expect(md).toContain("> Build a website");
    expect(md).toContain(TBC);
  });
});

describe("privacy masking", () => {
  it("masks email, phone and links but keeps amounts", () => {
    const r = redact("Mail me at a.b@x.com or call +91 98765 43210, see www.foo.com. Budget ₹50,000 or 1,00,000.");
    expect(r.text).not.toMatch(/a\.b@x\.com|98765|foo\.com/);
    expect(r.text).toContain("₹50,000");
    expect(r.text).toContain("1,00,000");
    expect(r.count).toBe(3);
  });
});

describe("vague terms", () => {
  it("prefers the longest phrase", () => {
    expect(findVague("Please finish as soon as possible").map((v) => v.term)).toEqual(["as soon as possible"]);
  });
  it("does not flag words inside other words", () => {
    expect(findVague("Our modernisation project")).toHaveLength(0);
  });
});

describe("AI output parsing", () => {
  it("keeps valid items and drops malformed ones", async () => {
    const { parseProposals } = await import("@/lib/ai/provider");
    const raw = JSON.stringify({
      items: [
        { category: "features", label: "Blog", status: "confirmed", quote: "a blog" },
        { category: "not-a-category", label: "x", status: "confirmed" },
        { label: "no category" },
      ],
    });
    expect(parseProposals("```json\n" + raw + "\n```")).toHaveLength(1);
  });
});
