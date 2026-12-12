// Client reply loop: paste the client's answer and every item it settles is
// upgraded, tagged as coming from the reply, with its own quote.

import { assemble } from "./analyse";
import { extract } from "./extract";
import { redact } from "./redact";
import type { Analysis } from "./types";

const SEPARATOR = "\n\n---\n\n";

export interface ReplyResult {
  analysis: Analysis;
  added: number;
  masked: number;
}

export function applyReply(a: Analysis, rawReply: string): ReplyResult {
  const { text: reply, count: masked } = redact(rawReply.trim());
  if (!reply) return { analysis: a, added: 0, masked };

  // Quote positions are kept relative to the combined reply text.
  const prefix = a.reply ? a.reply + SEPARATOR : "";
  const offset = prefix.length;
  const { projectType, items } = extract(reply, "reply");

  // Only keep reply items that add something new.
  const fresh = items
    .filter((r) => r.status === "confirmed")
    .filter((r) => !a.items.some((i) => i.status === "confirmed" && i.category === r.category && i.label.toLowerCase() === r.label.toLowerCase()))
    .map((r) => ({ ...r, start: r.start! + offset, end: r.end! + offset }));

  const next = assemble({
    ...a,
    reply: prefix + reply,
    projectType: a.projectType === "general" ? projectType : a.projectType,
    items: [...a.items, ...fresh],
  });
  return { analysis: next, added: fresh.length, masked };
}
