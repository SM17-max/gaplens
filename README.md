# GapLens

**Turn a vague client request into a brief you can trust.**
Team **The Clarifier**, CodeEncoders Hackathon, Round 2 ("The Build").

Paste a project request from chat or email. GapLens:

- shows the **original wording** next to the review, with every extracted point highlighted in it;
- labels each point **Confirmed**, **Unclear** or **Missing**, and quotes the client's phrase for every Confirmed and Unclear item;
- flags **vague words** ("modern", "simple", "ASAP", "like Swiggy", "budget is tight", ...) and **hedged** points ("maybe iOS later");
- lists the **key decisions the request does not settle** (pages, features, deadline, budget, content owner, definition of done, ...);
- drafts an **editable brief** and **deliverables checklist** from confirmed details only, with everything else marked **"To be confirmed"**;
- ranks a **short list of client questions** by impact on scope, cost and time, ready to copy and send;
- takes the **client's reply** and upgrades what it settles, tagging each point as *from request*, *from client reply* or *added by you*;
- accepts a raw **WhatsApp chat export** or **email thread**: timestamps and quoted history are removed, and only the client's messages are analysed;
- understands common **Hinglish** ("accha sa", "jaldi", "Diwali se pehle", "25 hazaar");
- rates the **fixed-price quote risk** (Low / Medium / High) from scope-creep phrases and unconfirmed decisions, with the reasons;
- exports the brief as **Markdown** or a print-ready **PDF** with an evidence table and sign-off lines.

Design rule: **no quote, no "Confirmed".** Nothing is presented as a fact unless the client's own words say it.

## Try it

1. Open the app and click one of the six examples (try **WhatsApp chat export**: pick whose messages are the client's) (or paste your own request).
2. **Review** tab: click any highlight in the original text to jump to its item.
3. **Brief & checklist**: edit any field; copy the brief, download it as `.md`, or *Save PDF*.
4. **Client questions**: reorder, edit or remove, then *Copy message for client*.
5. **Client replied?**: paste an answer (e.g. *"We already have a domain and hosting. Two rounds of revisions is fine."*) and watch readiness rise.

## Run locally

Requires Node.js 20+.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests (engine, evidence lock, reply loop, privacy)
npm run build      # production build
```

AI assist is optional. Without a key the app runs fully in **No-AI mode** (the rule engine). To enable it, copy `.env.example` to `.env.local` and set `GEMINI_API_KEY` (and/or `GROQ_API_KEY` as a backup).

## Deploy (Vercel, free)

1. Push this folder to a **public** GitHub repository.
2. On vercel.com: *Add New → Project → Import* the repository. Framework: Next.js (detected). No settings needed.
3. Optional: under *Settings → Environment Variables* add `GEMINI_API_KEY` / `GROQ_API_KEY`, then redeploy.
4. Open the `*.vercel.app` link in a private/incognito window to confirm it works without sign-in.

## How it works

```
paste ─► mask emails/phones/links (browser) ─┬─► rule engine (browser, instant) ─────────────┐
                                             └─► AI route (optional, server) ─► proposals ──►│
                                                                                             ▼
                                                     evidence lock: every quote must be found in the text
                                                     (not found → downgraded to a question, never a fact)
                                                                                             ▼
                                fixed checklist of required decisions per project type → Missing items
                                                                                             ▼
                              ranked questions · readiness score · brief & checklist from Confirmed only
```

| Part | File |
| --- | --- |
| Rule extraction (project type, pages, 35+ features/integrations, platforms, dates, budgets, tech, hosting, responsibilities, revisions, acceptance; hedge detection) | `lib/engine/extract.ts` |
| Vague-term dictionary (130+ terms, 12 groups, each with a reason and a client question) | `lib/engine/vague.ts` |
| Required decisions per project type, priorities | `lib/engine/checklist.ts` |
| Evidence lock (AI quote verification) | `lib/engine/verify.ts` |
| WhatsApp chat / email thread clean-up and speaker selection | `lib/engine/chat.ts` |
| Fixed-price quote risk | `lib/engine/risk.ts` |
| Risk panel, PDF (print) brief, Markdown download | `components/Extras.tsx` |
| Assembly: Missing items, question ranking, readiness | `lib/engine/analyse.ts` |
| Client reply loop | `lib/engine/reply.ts` |
| Brief, checklist, Markdown export | `lib/engine/brief.ts` |
| Privacy masking | `lib/engine/redact.ts` |
| AI provider adapter (Gemini → Groq, Zod-validated) | `lib/ai/provider.ts`, `app/api/analyse/route.ts` |
| UI | `components/` |

**Stack:** Next.js 16 (App Router) + TypeScript, React 19, Tailwind CSS 4, Bootstrap 5.3 (components and Bootstrap Icons; dark theme), Zod 4, Vitest. Optional Google Gemini / Groq APIs. No database: drafts are saved only in the user's browser (localStorage).

## Privacy & responsible design

- Emails, phone numbers and links are masked **in the browser** before analysis or any AI call.
- The AI route is stateless: no logging, no storage. Keys stay on the server.
- The AI can only *propose*. Code verifies every quote; an AI claim with no matching text becomes a question, never a Confirmed item. Missing items come from a fixed checklist, not from AI guesses, so results are repeatable.
- The app always works without AI (No-AI mode).
- Status is shown with text and icons as well as colour; highlights are keyboard-focusable.
- GapLens drafts a brief. The user reviews and edits everything before sending.

## Known limitations

- The rule engine covers English and common Hinglish and is pattern-based: unusual phrasing can be missed (it then shows as Missing, which is safe, not wrong).
- Relative dates ("in 2 months", "before Diwali") are kept as Unclear on purpose; they are not converted to calendar dates.
- The in-memory rate limit on the AI route is per server instance.
