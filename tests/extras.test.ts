import { describe, expect, it } from "vitest";
import { analyse } from "@/lib/engine/analyse";
import { briefToMarkdown, buildBrief, buildChecklist } from "@/lib/engine/brief";
import { inputText, parseInput } from "@/lib/engine/chat";
import { quoteRisk } from "@/lib/engine/risk";
import { SAMPLES } from "@/lib/samples";

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.text;
const has = (a: ReturnType<typeof analyse>, status: string, label: RegExp) => a.items.some((i) => i.status === status && label.test(i.label));

describe("WhatsApp chat cleanup", () => {
  const p = parseInput(sample("whatsapp"));

  it("detects the chat, its speakers and drops media placeholders", () => {
    expect(p.kind).toBe("chat");
    expect(p.speakers).toEqual(["Neha Sharma", "Rahul (Freelancer)"]);
    expect(p.dropped).toBe(1);
  });

  it("removes timestamps so chat dates are not read as deadlines", () => {
    const text = inputText(p);
    expect(text).not.toMatch(/10\/12\/26/);
    expect(has(analyse(text), "confirmed", /^Date:/)).toBe(false);
  });

  it("analyses only the client's messages: the freelancer's price is not the client's budget", () => {
    const a = analyse(inputText(p));
    expect(a.source).not.toContain("1,20,000");
    expect(a.items.some((i) => i.category === "budget" && i.status === "missing")).toBe(true);
    // Choosing both speakers brings the freelancer's line back in.
    expect(inputText(p, p.speakers)).toContain("1,20,000");
  });

  it("handles the Android export format and multi-line messages", () => {
    const android = "12/10/2026, 22:05 - Messages and calls are end-to-end encrypted.\n12/10/2026, 22:06 - Asha: Need a 3 page website\nwith a contact form\n12/10/2026, 22:07 - Me: ok";
    const q = parseInput(android);
    expect(q.kind).toBe("chat");
    expect(inputText(q)).toBe("Need a 3 page website\nwith a contact form");
  });

  it("leaves a normal request alone", () => {
    const plain = parseInput("We need a website. Our number is 9876543210.");
    expect(plain.kind).toBe("plain");
    expect(plain.text).toBe("We need a website. Our number is 9876543210.");
  });
});

describe("Email cleanup", () => {
  it("drops quoted history", () => {
    const p = parseInput("Yes, 5 pages is fine.\n\nOn Mon, 7 Dec 2026 at 10:00, Ravi <ravi@x.com> wrote:\n> Budget is ₹90,000\n> Thanks");
    expect(p.kind).toBe("email");
    expect(p.text).toBe("Yes, 5 pages is fine.");
  });
});

describe("Hinglish", () => {
  const a = analyse(sample("hinglish"));
  it("reads type, budget and festival timing", () => {
    expect(a.projectType).toBe("ecommerce");
    expect(has(a, "confirmed", /Budget: 25 hazaar/)).toBe(true);
    expect(has(a, "unclear", /Timing: Diwali se pehle/)).toBe(true);
  });
  it("flags Hinglish vague words and hedges", () => {
    for (const w of ["Accha sa", "sab kuch"]) expect(a.items.some((i) => i.quote === w && i.status === "unclear")).toBe(true);
    expect(has(a, "unclear", /^Blog$/)).toBe(true); // "Blog shayad baad mein" is hedged
  });
  it("reads relative Hinglish durations as Unclear", () => {
    expect(has(analyse("Website do hafte mein chahiye"), "unclear", /Timing: do hafte mein/)).toBe(true);
  });
});

describe("Fixed-price quote risk", () => {
  it("is high when the client promises free changes", () => {
    const r = quoteRisk(analyse(inputText(parseInput(sample("whatsapp")))));
    expect(r.level).toBe("high");
    expect(r.reasons.some((x) => x.includes("small changes later"))).toBe(true);
    expect(r.reasons).toContain("Budget not confirmed");
  });

  it("is high for the problem-statement example, low for a well-specified request", () => {
    expect(quoteRisk(analyse("Build a modern website quickly")).level).toBe("high");
    const clear = analyse(
      "We need a 4 page website: Home, About, Services and Contact pages with a contact form. Budget ₹30,000. Deadline 20 January 2027. " +
        "We will provide the text and photos. Two rounds of revisions. We already have hosting.",
    );
    expect(quoteRisk(clear).level).toBe("low");
  });

  it("appears in the Markdown export", () => {
    const a = analyse(sample("vague-site"));
    const md = briefToMarkdown(a, buildBrief(a), buildChecklist(a), a.questions);
    expect(md).toMatch(/Fixed-price quote risk: \*\*HIGH\*\*/);
  });
});

describe("New samples keep the quote/position guarantee", () => {
  for (const id of ["whatsapp", "hinglish"]) {
    it(id, () => {
      const text = inputText(parseInput(sample(id)));
      const a = analyse(text);
      for (const i of a.items.filter((x) => x.status !== "missing")) {
        expect(text.slice(i.start!, i.end!)).toBe(i.quote);
      }
    });
  }
});
