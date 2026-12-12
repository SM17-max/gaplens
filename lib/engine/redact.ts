// Privacy masking. Runs in the browser before any text is sent to the AI route,
// so contact details never leave the device. The rule engine also sees the
// masked text, which keeps quote positions identical for both engines.

const PATTERNS: { re: RegExp; tag: string }[] = [
  { re: /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, tag: "[email]" },
  { re: /\b(?:https?:\/\/|www\.)[^\s<>"')]+/gi, tag: "[link]" },
  // Phone numbers: 10+ digits with optional +country code, spaces or dashes.
  { re: /(?<![\w₹$])\+?\d[\d\s-]{8,}\d(?!\w)/g, tag: "[phone]" },
];

export interface RedactResult {
  text: string;
  count: number;
}

export function redact(input: string): RedactResult {
  let count = 0;
  let text = input;
  for (const { re, tag } of PATTERNS) {
    text = text.replace(re, (m) => {
      // Keep plain amounts like 50000 or 1,00,000 out of the phone rule.
      if (tag === "[phone]" && m.replace(/\D/g, "").length < 10) return m;
      count++;
      return tag;
    });
  }
  return { text, count };
}
