// Input clean-up for the way requests really arrive: WhatsApp chat exports and
// email threads. Timestamps are removed (so "12/10/26" in a chat header is not
// read as a deadline), and only the client's messages are analysed (so the
// freelancer's own "I can do it for ₹15,000" is not Confirmed as the budget).

export interface ChatMessage {
  speaker: string;
  text: string;
}

export interface ParsedInput {
  kind: "chat" | "email" | "plain";
  /** Chat only: speakers in order of first appearance. */
  speakers: string[];
  messages: ChatMessage[];
  /** Text with chat headers / quoted email history removed. */
  text: string;
  /** Lines dropped (system lines, media placeholders, quoted email history). */
  dropped: number;
}

// Android: "12/10/26, 10:05 am - Priya: text"   iOS: "[12/10/26, 10:05:12 AM] Priya: text"
const CHAT_LINE =
  /^\s*\[?(\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}),?\s+(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:[\s ]?[ap]\.?\s?m\.?)?)\]?\s*(?:[-–]\s*)?([^:\n]{1,40}?):\s?(.*)$/i;
const CHAT_HEADER_ONLY = /^\s*\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},?\s+\d{1,2}[:.]\d{2}/;
const NOISE = /^(<media omitted>|<attached:.*>|image omitted|video omitted|audio omitted|sticker omitted|gif omitted|document omitted|this message was deleted|you deleted this message|<this message was edited>|null)$/i;

function clean(s: string) {
  // WhatsApp exports carry invisible direction marks.
  return s.replace(/[‎‏‪-‮]/g, "").trim();
}

function parseChat(lines: string[]): ParsedInput | null {
  const messages: ChatMessage[] = [];
  let headerLines = 0;
  let dropped = 0;
  for (const raw of lines) {
    const line = clean(raw);
    if (!line) continue;
    const m = CHAT_LINE.exec(line);
    if (m) {
      headerLines++;
      const text = clean(m[4]);
      if (!text || NOISE.test(text)) {
        dropped++;
        continue;
      }
      messages.push({ speaker: clean(m[3]), text });
    } else if (CHAT_HEADER_ONLY.test(line)) {
      // System line such as "Messages and calls are end-to-end encrypted".
      headerLines++;
      dropped++;
    } else if (messages.length) {
      // A message that ran over several lines.
      if (NOISE.test(line)) dropped++;
      else messages[messages.length - 1].text += `\n${line}`;
    }
  }
  const nonEmpty = lines.filter((l) => clean(l)).length;
  if (headerLines < 2 || headerLines < nonEmpty * 0.4 || messages.length === 0) return null;
  const speakers = [...new Set(messages.map((m) => m.speaker))];
  return { kind: "chat", speakers, messages, text: messages.map((m) => m.text).join("\n"), dropped };
}

/** Drop quoted history and forwarding headers from a pasted email. */
function parseEmail(lines: string[]): ParsedInput | null {
  const out: string[] = [];
  let dropped = 0;
  let cut = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (/^-{2,}\s*(original message|forwarded message)\s*-{2,}$/i.test(line.trim()) || /^on .{6,160} wrote:\s*$/i.test(line.trim())) {
      cut = true;
    }
    if (cut || /^\s*>/.test(line)) {
      if (line.trim()) dropped++;
      continue;
    }
    out.push(line);
  }
  if (!dropped) return null;
  return { kind: "email", speakers: [], messages: [], text: out.join("\n").trim(), dropped };
}

export function parseInput(input: string): ParsedInput {
  const lines = input.split(/\r?\n/);
  return parseChat(lines) ?? parseEmail(lines) ?? { kind: "plain", speakers: [], messages: [], text: input, dropped: 0 };
}

/**
 * Which speakers to treat as the client when the user has not chosen: the
 * person who wrote first is usually the one asking for the work.
 */
export function defaultClients(p: ParsedInput): string[] {
  return p.speakers.length ? [p.speakers[0]] : [];
}

/** The text to analyse: only the chosen speakers' messages for a chat. */
export function inputText(p: ParsedInput, clients?: string[]): string {
  if (p.kind !== "chat") return p.text;
  const keep = new Set((clients ?? []).filter((c) => p.speakers.includes(c)));
  const chosen = keep.size ? keep : new Set(defaultClients(p));
  return p.messages
    .filter((m) => chosen.has(m.speaker))
    .map((m) => m.text)
    .join("\n");
}
