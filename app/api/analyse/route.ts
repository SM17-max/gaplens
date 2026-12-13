// Stateless AI route. Receives already-masked text, returns AI proposals.
// Nothing is logged or stored. Verification happens in the browser with the
// same evidence-lock code the tests cover.

import { NextResponse } from "next/server";
import { z } from "zod";
import { aiProvider, proposeWithAi } from "@/lib/ai/provider";

export const runtime = "nodejs";
// Gemini can take 10-20 s; allow for it on Vercel.
export const maxDuration = 30;

const Body = z.object({ text: z.string().min(3).max(6000) });

// Small in-memory rate limit per IP. Good enough for a demo on one instance.
const WINDOW_MS = 60_000;
const LIMIT = 12;
const hits = new Map<string, number[]>();

function limited(ip: string) {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > LIMIT;
}

export async function GET() {
  const provider = aiProvider();
  return NextResponse.json({ available: Boolean(provider), provider: provider ?? undefined });
}

export async function POST(req: Request) {
  if (!aiProvider()) return NextResponse.json({ error: "AI not configured" }, { status: 503 });

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (limited(ip)) return NextResponse.json({ error: "too many requests, try again in a minute" }, { status: 429 });

  let text: string;
  try {
    text = Body.parse(await req.json()).text;
  } catch {
    return NextResponse.json({ error: "invalid request" }, { status: 400 });
  }

  try {
    const { proposals, provider } = await proposeWithAi(text);
    return NextResponse.json({ proposals, provider });
  } catch (e) {
    // Report only a safe, short reason (HTTP status, timeout or bad output), never request text or keys.
    const msg = e instanceof Error ? e.message : "";
    const reason =
      e instanceof Error && e.name === "AbortError" ? "timed out" : /^(Gemini|Groq) \d{3}$/.test(msg) ? msg : e instanceof SyntaxError ? "unreadable output" : "error";
    console.error(`AI provider unavailable: ${reason}`);
    return NextResponse.json({ error: "AI provider unavailable", reason }, { status: 502 });
  }
}
