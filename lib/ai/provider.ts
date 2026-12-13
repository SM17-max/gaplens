// AI provider adapter (server only). The model proposes items with quotes;
// lib/engine/verify.ts decides what survives. Gemini first, Groq as backup.

import { z } from "zod";
import type { Proposal } from "@/lib/engine/verify";

const CATEGORIES = [
  "project_type", "deliverables", "pages", "features", "platform", "design", "content", "deadline",
  "budget", "tech", "integrations", "hosting", "audience", "responsibilities", "revisions", "acceptance",
] as const;

const ProposalSchema = z.object({
  category: z.enum(CATEGORIES),
  label: z.string().min(1).max(120),
  status: z.enum(["confirmed", "unclear", "missing"]),
  quote: z.string().max(300).optional().nullable(),
  note: z.string().max(240).optional().nullable(),
  question: z.string().max(300).optional().nullable(),
});
const ResponseSchema = z.object({ items: z.array(z.unknown()).max(40) });

export const SYSTEM_PROMPT = `You review a client's project request for a freelancer or small team.
Extract requirements. Return JSON only: {"items":[{"category","label","status","quote","note","question"}]}.

category is one of: ${CATEGORIES.join(", ")}.
status:
- "confirmed": the request states it explicitly. quote MUST be copied character-for-character from the request (a short phrase, max 12 words).
- "unclear": the request mentions it but in vague, hedged or ambiguous words. quote MUST be copied exactly. Add a short note on why it is unclear and a question for the client.
Rules:
- Never invent facts. If something is not in the text, do not output it.
- Do not output "missing" items; a separate checklist handles gaps.
- label: short (2-8 words), e.g. "5 pages", "Online payments", "Deadline: 15 January".
- One item per distinct point. At most 25 items.`;

export interface AiResult {
  proposals: Proposal[];
  provider: string;
}

export function aiProvider(): string | null {
  if (process.env.GEMINI_API_KEY) return "Gemini";
  if (process.env.GROQ_API_KEY) return "Groq";
  return null;
}

async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fn(ctl.signal);
  } finally {
    clearTimeout(t);
  }
}

async function callGemini(text: string, signal: AbortSignal): Promise<string> {
  // An alias that always points at Google's current fast model (pinned model names get retired).
  const model = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ text: `Client request:\n"""\n${text}\n"""` }] }],
      generationConfig: { temperature: 0, responseMimeType: "application/json" },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}`);
  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? "").join("") ?? "";
}

async function callGroq(text: string, signal: AbortSignal): Promise<string> {
  const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
    body: JSON.stringify({
      model: process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: `Client request:\n"""\n${text}\n"""` },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Groq ${res.status}`);
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? "";
}

/** Parse model output; drop any item that does not match the schema instead of failing the whole run. */
export function parseProposals(raw: string): Proposal[] {
  const json = JSON.parse(raw.replace(/^```(json)?|```$/g, "").trim());
  const { items } = ResponseSchema.parse(json);
  const out: Proposal[] = [];
  for (const it of items) {
    const p = ProposalSchema.safeParse(it);
    if (p.success) {
      out.push({
        category: p.data.category,
        label: p.data.label,
        status: p.data.status,
        quote: p.data.quote ?? undefined,
        note: p.data.note ?? undefined,
        question: p.data.question ?? undefined,
      });
    }
  }
  return out;
}

export async function proposeWithAi(text: string): Promise<AiResult> {
  const attempts: [string, (t: string, s: AbortSignal) => Promise<string>][] = [];
  if (process.env.GEMINI_API_KEY) attempts.push(["Gemini", callGemini]);
  if (process.env.GROQ_API_KEY) attempts.push(["Groq", callGroq]);
  let lastError: unknown;
  for (const [name, call] of attempts) {
    // One quick retry when the provider is briefly overloaded (503) or rate-limited (429).
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const raw = await withTimeout(25000, (signal) => call(text, signal));
        return { proposals: parseProposals(raw), provider: name };
      } catch (e) {
        lastError = e;
        if (!(e instanceof Error && / (429|503)$/.test(e.message)) || attempt === 1) break;
        await new Promise((r) => setTimeout(r, 1200));
      }
    }
  }
  throw lastError ?? new Error("no provider configured");
}
