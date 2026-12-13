import { describe, expect, it } from "vitest";
import { analyse } from "@/lib/engine/analyse";
import { buildBrief, TBC } from "@/lib/engine/brief";
import { verifyProposals } from "@/lib/engine/verify";

const items = (a: ReturnType<typeof analyse>, cat: string, status?: string) =>
  a.items.filter((i) => i.category === cat && (!status || i.status === status));

describe("evidence lock also checks the status, not just the quote", () => {
  const text = "We need a website. Maybe add payments later. Deliver it quickly.";

  it("a hedged quote cannot stay Confirmed", () => {
    const { items: out } = verifyProposals(text, [{ category: "features", label: "Online payments", status: "confirmed", quote: "add payments" }]);
    expect(out[0].status).toBe("unclear");
    expect(out[0].note).toMatch(/Downgraded by code/);
    expect(out[0].question).toBeTruthy();
  });

  it("a quote containing a vague term for the same decision cannot stay Confirmed", () => {
    const { items: out } = verifyProposals(text, [{ category: "deadline", label: "Deadline: quickly", status: "confirmed", quote: "Deliver it quickly" }]);
    expect(out[0].status).toBe("unclear");
    expect(out[0].note).toMatch(/quickly/);
  });

  it("a plain, stated fact stays Confirmed", () => {
    const { items: out } = verifyProposals(text, [{ category: "deliverables", label: "Website", status: "confirmed", quote: "We need a website" }]);
    expect(out[0].status).toBe("confirmed");
  });

  it("a guarded AI item never reaches the brief", () => {
    const a = analyse(text, { aiProposals: [{ category: "deadline", label: "Date: quickly", status: "confirmed", quote: "Deliver it quickly" }] });
    expect(buildBrief(a).find((f) => f.key === "deadline")!.value).toBe(TBC);
  });
});

describe("a date mentioned for context is not the deadline", () => {
  it("'opens on 15 March' leaves the deadline Unclear and asks about it", () => {
    const a = analyse("Our new branch opens on 15 March. We need a website with online orders.");
    expect(items(a, "deadline", "confirmed")).toHaveLength(0);
    const d = items(a, "deadline", "unclear")[0];
    expect(d.label).toBe("Date mentioned: 15 March");
    expect(d.quote).toBe("15 March");
    const q = a.questions.find((x) => x.category === "deadline")!;
    expect(q.text).toMatch(/Must the work be finished before 15 March/);
    expect(buildBrief(a).find((f) => f.key === "deadline")!.value).toBe(TBC);
  });

  it("a date with a deadline cue is still Confirmed", () => {
    for (const t of ["We want it live by 15 January 2027.", "The deadline is 10 Feb 2027.", "Please deliver before 3 March 2027."]) {
      expect(items(analyse(t), "deadline", "confirmed"), t).toHaveLength(1);
    }
  });
});

describe("design requests are not mistaken for websites", () => {
  const text =
    "Need a logo for my startup NovaFit (online fitness coaching). Something clean and premium, not too flashy. It will be used on our website and Instagram. Please share 3 concepts and the final files in PNG and SVG by Friday. 2 rounds of revisions is fine.";

  it("'used on our website' is context, so the project is a design job", () => {
    const a = analyse(text);
    expect(a.projectType).toBe("design");
    expect(items(a, "deliverables").map((i) => i.label)).toEqual(["Logo"]);
    // No website-only questions (pages, features) for a logo.
    expect(a.questions.some((q) => q.category === "pages" || q.category === "features")).toBe(false);
  });

  it("a change to an existing site is still a website job", () => {
    expect(analyse("Please redesign our website and add a contact form.").projectType).toBe("website");
  });
});

describe("features that were missed before", () => {
  it("online orders and the menu", () => {
    const a = analyse("We need a website where people can see our menu and place online orders for pickup.");
    const labels = items(a, "features", "confirmed").map((i) => i.label);
    expect(labels).toContain("Online ordering");
    expect(labels).toContain("Menu display");
  });
  it("'book a slot'", () => {
    const a = analyse("Users should be able to sign up, book a slot and pay online.");
    expect(items(a, "features", "confirmed").map((i) => i.label)).toContain("Online booking / appointments");
  });
});
