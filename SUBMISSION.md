# Round 2 submission: GapLens (Team The Clarifier)

> Draft for the team leader to paste into the submission form. Fill in the two links, and check every statement before you submit.

## Working project link
https://gaplens-orpin.vercel.app (tested with a fresh browser profile: loads with no sign-in)

## Source-code repository link
https://github.com/SM17-max/gaplens

## Updated project PDF
`GapLens - Round 2 Project Report - The Clarifier.pdf` (kept out of the public repo; generated locally). It has the final name, live and repo links, screenshots of the five screens from the live site, the architecture, and the sections below.
Upload it to Google Drive, set sharing to "Anyone with the link" as Viewer, open the link in a private window, then paste it here: `<Google Drive link>`

## List of completed features

1. **Paste and review**: one pasted request, shown with its original wording next to the review. Each extracted point is highlighted in the text, and clicking a highlight jumps to that item.
2. **Confirmed / Unclear / Missing labels** on every point. Confirmed and Unclear items always quote the client's exact phrase.
3. **Extraction** of deliverables, page counts and named pages, 35+ features and integrations, platforms, explicit dates, budgets (₹, $, €, £, "20k", "lakh"), technology, hosting/domain, who provides content, audience, revisions and acceptance criteria.
4. **Vague-term detection**: 210+ terms in 14 groups (speed, style, scope, quality, comparisons such as "like Swiggy", budget words, hedges). Each one has the reason it is a problem and a ready question.
5. **Hedge detection**: "Android first, maybe iOS later" confirms Android and marks iOS as Unclear.
6. **Relative timing kept Unclear**: "in 2 months" and "before Diwali" are never turned into an invented date.
   **Launch dates are not deadlines**: a date counts as the deadline only when the client ties it to the work ("live by 15 March", "deadline is 10 Feb"). "Our branch opens on 15 March" shows as "Date mentioned", the deadline stays "To be confirmed", and the top question asks "Must the work be finished before 15 March?"
7. **Missing decisions** come from a fixed checklist per project type (website, online store, mobile app, web app, design, content, general), never from AI guesses. The project type ignores assets named only as context: "a logo… used on our website" is a design job, not a website.
8. **Editable brief** built only from confirmed details. Unresolved fields read "To be confirmed", and each field shows the quotes it came from.
9. **Editable deliverables checklist**: tick, edit, remove and add items. Open scope shows as "To be confirmed".
10. **Prioritised client questions**: one per decision, ranked by impact on scope, cost and time, and quoting the client's own vague words. Shows the top 7, with the rest one click away. Questions can be reordered, edited, removed or added.
11. **Copy**: the full brief as Markdown, the checklist, or a ready-to-send client message.
12. **Client reply loop**: paste the client's answer and every point it settles is confirmed with a quote from the reply, tagged "From client reply". Answered vague items show "Answered later ✓", readiness is recalculated, and the user's own edits are kept.
13. **Manual confirmation**: when the client answered by phone, the user can fill in a Missing item themselves; it is tagged "Added by you".
14. **Readiness score**: the share of required decisions that are actually confirmed.
15. **Evidence lock for AI assist** (optional): AI proposals must quote the request. Code checks every quote, and anything not found is downgraded to a question. Code also re-checks the status: a quote that is tentative ("maybe add payments later") or contains a vague word for the same decision ("deliver it quickly") is downgraded to Unclear, whatever the AI says.
16. **No-AI mode**: the whole workflow runs without any API key or network call.
17. **Privacy**: emails, phone numbers and links are masked in the browser before analysis. There is no database, and drafts stay in the user's browser.
18. **Accessibility and responsive layout**: status is shown with text and icons as well as colour, highlights are keyboard-focusable, the layout works on mobile, and copy feedback is announced to screen readers.
19. **WhatsApp chat import**: paste a WhatsApp chat export (Android or iPhone format) as it is. GapLens removes timestamps and media placeholders, lists the people in the chat, and analyses only the messages of the people you mark as the client. Your own offer ("I can do it for ₹1,20,000") is never read as the client's budget, and chat dates are never read as deadlines.
20. **Email thread clean-up**: quoted history ("On … wrote:", "> …", forwarded headers) is left out, so old messages do not count as current decisions.
21. **Hinglish support**: Hinglish vague words ("accha sa", "jaldi", "sasta", "sab kuch"), hedges ("shayad", "baad mein") and timing ("Diwali se pehle", "do hafte mein"), plus budgets such as "25 hazaar".
22. **Fixed-price quote risk** (Low / Medium / High): answers "can I send a fixed price yet?". It weighs scope-creep phrases ("small changes later will be free", "should be easy", "unlimited revisions", "like Urban Company") and unconfirmed budget, deadline and scope, lists the reasons, and gives advice (quote now, quote a range, or ask first).
23. **Export**: download the brief as Markdown, or save a print-ready PDF that includes an evidence table (each confirmed point with the client's exact words and whether it came from the request or a reply) and sign-off lines for client and freelancer.

## Technology and implementation details

- **Frontend and backend:** Next.js 16 (App Router), TypeScript, React 19, Tailwind CSS 4, Bootstrap 5.3 components (accordion, progress, toast, tooltip, spinner) and Bootstrap Icons. Dark theme with scroll animations (reveal on scroll, scroll progress bar, parallax hero), all switched off when the user asks for reduced motion. Deployed on Vercel.
- **Analysis engine** (`lib/engine/`, plain TypeScript, runs in the browser):
  - pattern-based extractor
  - vague-term and hedge detection
  - per-project-type decision checklist
  - evidence-lock verifier
  - question ranker
  - reply loop
  - brief and Markdown builder

  It is deterministic, so the same input always gives the same output.
- **AI assist (optional):**
  - a server route (`app/api/analyse`) calls Google Gemini (`gemini-flash-lite-latest`, about 2 s per request), with Groq supported in code as a backup (no Groq key is set on the live site); if AI fails the rule engine result stands
  - temperature 0, JSON output validated with Zod, 25-second timeout, one retry when the provider is briefly overloaded
  - per-IP rate limit; keys stay server-side
  - the browser merges AI proposals only after the evidence lock has checked them
- **Quality:**
  - 55 Vitest unit tests: the problem statement's own example, quote-position integrity on every sample, the evidence lock rejecting invented facts and downgrading hedged or vague AI items, launch dates vs deadlines, design vs website detection, the reply loop, edit preservation, privacy masking, AI output parsing, WhatsApp/email clean-up, Hinglish and quote risk
  - TypeScript strict mode
  - GitHub Actions CI runs typecheck, tests and build on every push
- **Libraries used:** next, react, react-dom, zod, tailwindcss, bootstrap, bootstrap-icons, @popperjs/core, sass, vitest (all MIT or Apache-2.0). No UI templates.

## Changes made to the original plan

| Round 1 plan | Round 2 build | Why |
| --- | --- | --- |
| AI model and rule engine both run on every request | The rule engine runs in the browser and answers instantly; AI assist is optional and merged in when it arrives | A judge gets a result in under a second, and the core workflow never depends on an API quota |
| AI model proposes Missing items | Missing items come only from the fixed checklist (as planned), and the AI's "missing" output is ignored in code | Repeatable results; the AI cannot invent gaps |
| Evidence lock: unverified AI items "downgraded" | Unverified AI items become questions (Missing), never Confirmed or Unclear | Unclear items must quote the text; an unverified item has no quote |
| — | Added hedge detection ("maybe X later") and relative-date handling | Found while testing: these were wrongly shown as confirmed facts |
| Evidence lock checks that the AI's quote exists | It also checks the status: hedged or vague quotes cannot be Confirmed | Found in testing: a real quote such as "Maybe add payments later" was still shown as a confirmed feature |
| Plan's own example: a quoted date may not be the deadline | Implemented as a rule: only a date with a deadline cue settles the deadline | Found in testing: "branch opens on 15 March" was being treated as the deadline |
| — | Added manual "client already answered" confirmation and an origin tag on every item | Builders often get answers by phone; the tag keeps the brief traceable |
| Single pasted request | Also accepts WhatsApp chat exports and email threads, with speaker selection | Requests in India mostly arrive on WhatsApp; pasting a raw export made chat dates look like deadlines and mixed the freelancer's offers into the client's decisions |
| English only | Hinglish vague words, hedges, timing and budgets | Many real client messages mix Hindi and English |
| — | Added the fixed-price quote risk check and PDF export with an evidence table | Readiness says how complete a brief is; freelancers also need to know whether it is safe to quote, and a brief the client can sign |
| Playwright end-to-end tests | Manual browser testing of the full flow on desktop and mobile this round; Playwright moves to Round 3 | Time in the 72-hour window went to the core workflow |
| Optional local Ollama provider | Not included | Not needed for a hosted demo |
| Corpus of 30–40 real requests measured in CI | 6 built-in examples plus 55 unit tests; the full corpus is Round 3 improvement 1 | Needs anonymised real requests from freelancers |

## Three major improvements for Round 3

1. **Accuracy benchmark in CI.** Build a corpus of 30–40 anonymised real client requests, each labelled with its expected Confirmed, Unclear and Missing items. CI reports precision and recall per category on every commit and fails if accuracy drops. Publish the measured accuracy, plus rule-only vs rule+AI results, in the app and the report.
2. **Contradiction and change tracking across a thread.** Round 2 already cleans a WhatsApp export or email thread and keeps only the client's messages; Round 3 reads it message by message, in order. Each decision gets a history (request → reply 1 → reply 2 → user). When a later message contradicts a confirmed point (for example, 5 pages becomes 8 pages, or the deadline moves), flag it as a **scope change**, then show what changed and the brief before and after.
3. **Client answer link.** Generate a no-login link where the client answers the ranked questions directly with structured inputs (dates, budget range, page list). Answers flow back into the brief as "Confirmed by client" with their own evidence, and the final brief can be marked agreed by both sides. Links expire, and no account is needed.

## AI and tool disclosure

- **Code:** written during the build window with AI coding assistance (Claude Code, Anthropic). All design decisions were reviewed and tested by the team.
- **AI in the app:** Google Gemini API (Groq supported as a backup in code, not configured on the live site). Optional and off without keys; its output is verified in code before use.
- **Reuse:** no templates or previously written code were reused. Open-source libraries are listed above.

## Team contribution

The Clarifier is a solo team. SM17-max: product design, engine rules, UI, testing, deployment and documentation, working with AI coding assistance as disclosed above.
