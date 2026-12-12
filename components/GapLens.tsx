"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { analyse, assemble } from "@/lib/engine/analyse";
import { defaultClients, inputText, parseInput, type ParsedInput } from "@/lib/engine/chat";
import { quoteRisk } from "@/lib/engine/risk";
import { buildBrief, buildChecklist, briefToMarkdown, questionsToText, type BriefField, type ChecklistRow } from "@/lib/engine/brief";
import { newId } from "@/lib/engine/extract";
import { redact } from "@/lib/engine/redact";
import { applyReply } from "@/lib/engine/reply";
import type { Analysis, Item, Question } from "@/lib/engine/types";
import { PROJECT_TYPE_LABELS } from "@/lib/engine/types";
import type { Proposal } from "@/lib/engine/verify";
import { SAMPLES } from "@/lib/samples";
import { BriefFields, Checklist, QuestionsEditor, type EditableQuestion } from "./BriefEditor";
import ReviewList from "./ReviewList";
import SourceText from "./SourceText";
import { downloadText, PrintBrief, RiskPanel } from "./Extras";
import { CopyButton, Readiness } from "./ui";

type Tab = "review" | "brief" | "questions" | "reply";
const STORE_KEY = "gaplens:draft:v1";
const SHORT_LIST = 7;
const MAX_CHARS = 6000;

interface AiStatus {
  available: boolean;
  provider?: string;
}

/** Keep the user's edited and added questions; refresh the generated ones. */
function syncQuestions(prev: EditableQuestion[], next: Question[], removed: Set<string>): EditableQuestion[] {
  const fresh = next
    .filter((q) => !removed.has(q.id))
    .map((q) => {
      const old = prev.find((p) => p.id === q.id);
      return old?.edited ? old : { id: q.id, text: q.text, priority: q.priority, reason: q.reason, edited: false };
    });
  const userAdded = prev.filter((p) => p.id.startsWith("uq-"));
  return [...fresh, ...userAdded];
}

export default function GapLens() {
  const [input, setInput] = useState("");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [fields, setFields] = useState<BriefField[]>([]);
  const [checklist, setChecklist] = useState<ChecklistRow[]>([]);
  const [questions, setQuestions] = useState<EditableQuestion[]>([]);
  const [removedQs, setRemovedQs] = useState<Set<string>>(new Set());
  const [showAllQs, setShowAllQs] = useState(false);
  const [tab, setTab] = useState<Tab>("review");
  const [selected, setSelected] = useState<string | null>(null);
  const [ai, setAi] = useState<AiStatus>({ available: false });
  const [useAi, setUseAi] = useState(true);
  const [aiBusy, setAiBusy] = useState(false);
  const [masked, setMasked] = useState(0);
  const [reply, setReply] = useState("");
  const [replyMsg, setReplyMsg] = useState("");
  const [restored, setRestored] = useState(false);
  const [clients, setClients] = useState<string[] | null>(null);
  const [cleanNote, setCleanNote] = useState("");
  const parsed = useMemo(() => parseInput(input), [input]);
  const runId = useRef(0);

  // Is AI assist configured on the server? The key itself never reaches the browser.
  useEffect(() => {
    fetch("/api/analyse")
      .then((r) => r.json())
      .then((d: AiStatus) => setAi(d))
      .catch(() => setAi({ available: false }));
  }, []);

  // Restore the last draft from this browser only (nothing is stored on the server).
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d?.analysis?.source) {
          setInput(d.input ?? "");
          setAnalysis(d.analysis);
          setFields(d.fields ?? []);
          setChecklist(d.checklist ?? []);
          setQuestions(d.questions ?? []);
          setRemovedQs(new Set(d.removedQs ?? []));
          setRestored(true);
        }
      }
    } catch {
      /* storage blocked or corrupt: start fresh */
    }
  }, []);

  useEffect(() => {
    if (!analysis) return;
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ input, analysis, fields, checklist, questions, removedQs: [...removedQs] }));
    } catch {
      /* ignore */
    }
  }, [input, analysis, fields, checklist, questions, removedQs]);

  /** Apply a new analysis while keeping everything the user edited. */
  const apply = useCallback(
    (a: Analysis, reset = false) => {
      setAnalysis(a);
      setFields((prev) => buildBrief(a, reset ? [] : prev));
      setChecklist((prev) => buildChecklist(a, reset ? [] : prev));
      setQuestions((prev) => syncQuestions(reset ? [] : prev, a.questions, reset ? new Set() : removedQs));
      if (reset) setRemovedQs(new Set());
    },
    [removedQs],
  );

  async function run(text: string, chosen?: string[]) {
    // WhatsApp exports and email threads: drop timestamps, quoted history and
    // the freelancer's own messages before anything is analysed.
    const p = parseInput(text.trim());
    const raw = inputText(p, chosen).trim();
    if (!raw) return;
    setCleanNote(cleanupNote(p, chosen));
    const id = ++runId.current;
    const { text: source, count } = redact(raw.slice(0, MAX_CHARS));
    setMasked(count);
    setRestored(false);
    setSelected(null);
    setReplyMsg("");
    setShowAllQs(false);
    setTab("review");
    // The rule engine answers instantly; AI results are merged in when they arrive.
    apply(analyse(source), true);
    window.scrollTo({ top: 0, behavior: "smooth" });

    if (!(ai.available && useAi)) return;
    setAiBusy(true);
    let aiProposals: Proposal[] | undefined;
    let aiError: string | undefined;
    try {
      const res = await fetch("/api/analyse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: source }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.proposals)) aiProposals = data.proposals;
      else aiError = data.error ?? `error ${res.status}`;
    } catch {
      aiError = "network error";
    }
    if (id !== runId.current) return; // a newer run started meanwhile
    setAiBusy(false);
    apply(analyse(source, { aiProposals, aiError }));
  }

  function select(id: string) {
    setSelected(id);
    setTab("review");
    requestAnimationFrame(() => document.getElementById(`item-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function confirmMissing(item: Item, value: string) {
    if (!analysis) return;
    const added: Item = { id: newId("u"), category: item.category, label: value, status: "confirmed", origin: "user", engine: "user" };
    apply(assemble({ ...analysis, items: [...analysis.items, added] }));
  }

  function submitReply() {
    if (!analysis || !reply.trim()) return;
    const p = parseInput(reply.trim());
    // In a chat export, keep the client's lines (same people as the request if they appear).
    const replyClients = p.speakers.filter((s) => (clients ?? []).includes(s));
    const text = p.kind === "chat" ? inputText(p, replyClients.length ? replyClients : p.speakers) : p.text;
    const { analysis: next, added, masked: m } = applyReply(analysis, text);
    apply(next);
    setReply("");
    setReplyMsg(
      added
        ? `${added} point${added === 1 ? "" : "s"} confirmed from the reply. Readiness ${analysis.readiness}% → ${next.readiness}%.${m ? ` ${m} contact detail(s) masked.` : ""}`
        : "No new confirmed details found in that reply. You can still add answers by hand on the Review tab.",
    );
  }

  function startOver() {
    setAnalysis(null);
    setFields([]);
    setChecklist([]);
    setQuestions([]);
    setRemovedQs(new Set());
    setRestored(false);
    try {
      localStorage.removeItem(STORE_KEY);
    } catch {
      /* ignore */
    }
  }

  const visibleQs = showAllQs ? questions : questions.slice(0, SHORT_LIST);
  const questionsAsQ = (qs: EditableQuestion[]) => qs.filter((q) => q.text.trim()).map((q) => ({ ...q, category: "deliverables" as const }));
  const markdown = () => (analysis ? briefToMarkdown(analysis, fields, checklist, questionsAsQ(visibleQs)) : "");
  const risk = analysis ? quoteRisk(analysis) : null;
  const fileDate = new Date().toISOString().slice(0, 10);

  return (
    <>
    {analysis && risk && (
      <PrintBrief analysis={analysis} fields={fields} checklist={checklist} questions={visibleQs.map((q) => q.text).filter((t) => t.trim())} risk={risk} />
    )}
    <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 print:hidden">
      <header className="flex flex-wrap items-center gap-3 py-5">
        <button type="button" onClick={startOver} className="flex items-center gap-2" aria-label="GapLens home">
          <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand text-sm font-black text-white">
            G
          </span>
          <span className="text-lg font-bold tracking-tight">GapLens</span>
        </button>
        <span className="hidden text-sm text-muted sm:inline">No quote, no “Confirmed”.</span>
        <span className="ml-auto text-xs text-muted">
          Engine: rules{ai.available ? ` + AI (${ai.provider}), quotes verified in code` : " only (No-AI mode)"}
        </span>
      </header>

      {!analysis ? (
        <InputScreen
          input={input}
          setInput={setInput}
          onRun={() => run(input, clients ?? undefined)}
          onSample={(t) => {
            setInput(t);
            setClients(null);
            // A chat sample stops on the input screen so the speaker choice is visible.
            if (parseInput(t).kind !== "chat") run(t);
            else window.scrollTo({ top: 0, behavior: "smooth" });
          }}
          parsed={parsed}
          clients={clients?.some((c) => parsed.speakers.includes(c)) ? clients.filter((c) => parsed.speakers.includes(c)) : defaultClients(parsed)}
          setClients={setClients}
          ai={ai}
          useAi={useAi}
          setUseAi={setUseAi}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          {/* Left: the client's own words, always visible next to the review. */}
          <aside className="space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
            <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="orig-h">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h2 id="orig-h" className="text-sm font-semibold uppercase tracking-wide text-muted">
                  Original request
                </h2>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs">{PROJECT_TYPE_LABELS[analysis.projectType]}</span>
              </div>
              <SourceText text={analysis.source} items={analysis.items} origin="request" onSelect={select} />
              <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted">
                <span>
                  <mark className="hl hl-confirmed">confirmed</mark>
                </span>
                <span>
                  <mark className="hl hl-unclear">unclear</mark>
                </span>
                <span>Click a highlight to see the item.</span>
              </div>
              {masked > 0 && <p className="mt-2 text-xs text-muted">🔒 {masked} contact detail(s) were masked before analysis.</p>}
              {cleanNote && <p className="mt-1 text-xs text-muted">🧹 {cleanNote}</p>}
            </section>
            {analysis.reply && (
              <section className="rounded-2xl border border-line bg-white p-4 shadow-sm" aria-labelledby="reply-h">
                <h2 id="reply-h" className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">
                  Client reply
                </h2>
                <SourceText text={analysis.reply} items={analysis.items} origin="reply" onSelect={select} />
              </section>
            )}
            <section className="rounded-2xl border border-line bg-white p-4 shadow-sm">
              <Readiness value={analysis.readiness} />
              <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
                {(["confirmed", "unclear", "missing"] as const).map((s) => (
                  <div key={s} className={`rounded-lg py-2 ${s === "confirmed" ? "bg-ok-bg text-ok" : s === "unclear" ? "bg-warn-bg text-warn" : "bg-miss-bg text-miss"}`}>
                    <dt className="text-xs font-medium capitalize">{s}</dt>
                    <dd className="text-xl font-bold tabular-nums">{analysis.items.filter((i) => i.status === s && !i.resolved).length}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setInput(input || analysis.source);
                    startOver();
                  }}
                  className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-slate-50"
                >
                  ← New request
                </button>
              </div>
            </section>
            {risk && <RiskPanel risk={risk} />}
          </aside>

          {/* Right: review, brief, questions, reply loop. */}
          <main className="min-w-0">
            {restored && (
              <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900">Restored your last draft from this browser.</p>
            )}
            {aiBusy && (
              <p className="mb-3 rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-900" role="status">
                Rule-engine results shown. AI assist is checking for more; its suggestions will only be added if their quotes are found in the request…
              </p>
            )}
            {analysis.notices.map((n) => (
              <p key={n} className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status">
                {n}
              </p>
            ))}

            <div className="flex flex-wrap items-center gap-2 border-b border-line" role="tablist" aria-label="Result sections">
              {(
                [
                  ["review", "Review"],
                  ["brief", "Brief & checklist"],
                  ["questions", `Client questions (${questions.length})`],
                  ["reply", "Client replied?"],
                ] as [Tab, string][]
              ).map(([t, label]) => (
                <button
                  key={t}
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${tab === t ? "border-brand text-brand" : "border-transparent text-muted hover:text-ink"}`}
                >
                  {label}
                </button>
              ))}
              <div className="ml-auto flex flex-wrap gap-2 pb-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                  title="Opens the print dialog: choose “Save as PDF”"
                >
                  Save PDF
                </button>
                <button
                  type="button"
                  onClick={() => downloadText(`gaplens-brief-${fileDate}.md`, markdown())}
                  className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                >
                  Download .md
                </button>
                <CopyButton getText={markdown} label="Copy full brief" />
              </div>
            </div>

            <div className="pt-4" role="tabpanel">
              {tab === "review" && (
                <ReviewList items={analysis.items} selected={selected} onConfirmMissing={confirmMissing} onSelect={select} />
              )}

              {tab === "brief" && (
                <div className="grid gap-6 xl:grid-cols-2">
                  <section aria-labelledby="brief-h">
                    <div className="mb-2 flex items-center justify-between">
                      <h2 id="brief-h" className="text-base font-semibold">
                        Draft brief
                      </h2>
                      <CopyButton getText={markdown} label="Copy as Markdown" className="!bg-ink" />
                    </div>
                    <p className="mb-3 text-xs text-muted">Filled only from confirmed details. Edit anything; your edits are kept when the client replies.</p>
                    <BriefFields fields={fields} onChange={setFields} />
                  </section>
                  <section aria-labelledby="ck-h">
                    <div className="mb-2 flex items-center justify-between">
                      <h2 id="ck-h" className="text-base font-semibold">
                        Deliverables checklist
                      </h2>
                      <CopyButton
                        getText={() => checklist.map((r) => `- [${r.done ? "x" : " "}] ${r.text}`).join("\n")}
                        label="Copy checklist"
                        className="!bg-ink"
                      />
                    </div>
                    <p className="mb-3 text-xs text-muted">Confirmed scope only. Open scope stays “To be confirmed”.</p>
                    <Checklist rows={checklist} onChange={setChecklist} />
                  </section>
                </div>
              )}

              {tab === "questions" && (
                <section aria-labelledby="q-h">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <h2 id="q-h" className="text-base font-semibold">
                      Questions to send the client
                    </h2>
                    <CopyButton getText={() => questionsToText(questionsAsQ(visibleQs))} label="Copy message for client" />
                  </div>
                  <p className="mb-3 text-xs text-muted">Ranked by impact on scope, cost and time. Reorder, edit or remove before sending.</p>
                  {questions.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-muted">No open questions. The brief is fully confirmed.</p>
                  ) : (
                    <>
                      <QuestionsEditor
                        questions={visibleQs}
                        onChange={(next) => {
                          const hidden = showAllQs ? [] : questions.slice(SHORT_LIST);
                          const gone = visibleQs.filter((q) => !next.some((n) => n.id === q.id)).map((q) => q.id);
                          if (gone.length) setRemovedQs((s) => new Set([...s, ...gone]));
                          setQuestions([...next, ...hidden]);
                        }}
                      />
                      {questions.length > SHORT_LIST && (
                        <button type="button" onClick={() => setShowAllQs((v) => !v)} className="mt-3 text-sm text-muted underline">
                          {showAllQs ? `Show only the top ${SHORT_LIST}` : `Show ${questions.length - SHORT_LIST} lower-priority question(s)`}
                        </button>
                      )}
                    </>
                  )}
                </section>
              )}

              {tab === "reply" && (
                <section aria-labelledby="r-h" className="max-w-2xl">
                  <h2 id="r-h" className="text-base font-semibold">
                    Paste the client&apos;s reply
                  </h2>
                  <p className="mb-3 mt-1 text-sm text-muted">
                    GapLens reads the answer, confirms what it settles (quoting the reply), and updates the brief, checklist and questions. Your edits are kept.
                  </p>
                  <label htmlFor="reply" className="sr-only">
                    Client reply
                  </label>
                  <textarea
                    id="reply"
                    value={reply}
                    onChange={(e) => setReply(e.target.value)}
                    rows={6}
                    maxLength={MAX_CHARS}
                    placeholder="e.g. We need 4 pages: Home, Menu, About and Contact. Budget is ₹25,000 and we want it live by 10 February 2027. We will provide the photos."
                    className="w-full rounded-xl border border-line bg-white p-3 text-sm shadow-sm focus:border-brand focus:outline-none"
                  />
                  <div className="mt-2 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={submitReply}
                      disabled={!reply.trim()}
                      className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
                    >
                      Update brief from reply
                    </button>
                  </div>
                  {replyMsg && (
                    <p className="mt-3 rounded-lg bg-ok-bg px-3 py-2 text-sm text-ok" role="status">
                      {replyMsg}
                    </p>
                  )}
                </section>
              )}
            </div>
          </main>
        </div>
      )}

      <footer className="mt-16 border-t border-line pt-4 text-xs text-muted">
        GapLens drafts a brief; it does not decide scope. Always check the result with your client. Requests are analysed in your browser
        {ai.available ? " (and, if AI assist is on, sent with contact details masked to the AI provider; not stored by GapLens)" : ""}. Drafts are saved only
        in this browser.
      </footer>
    </div>
    </>
  );
}

function cleanupNote(p: ParsedInput, chosen?: string[]): string {
  if (p.kind === "chat") {
    const keep = (chosen?.filter((c) => p.speakers.includes(c)).length ? chosen.filter((c) => p.speakers.includes(c)) : defaultClients(p)).join(", ");
    const others = p.speakers.length - keep.split(", ").length;
    return `WhatsApp chat: timestamps removed; analysed messages from ${keep}${others > 0 ? ` only (${others} other speaker${others === 1 ? "" : "s"} left out)` : ""}.`;
  }
  if (p.kind === "email") return `Email: ${p.dropped} line(s) of quoted history removed.`;
  return "";
}

function InputScreen({
  input,
  setInput,
  onRun,
  onSample,
  ai,
  useAi,
  setUseAi,
  parsed,
  clients,
  setClients,
}: {
  parsed: ParsedInput;
  clients: string[];
  setClients: (c: string[]) => void;
  input: string;
  setInput: (s: string) => void;
  onRun: () => void;
  onSample: (t: string) => void;
  ai: AiStatus;
  useAi: boolean;
  setUseAi: (b: boolean) => void;
}) {
  return (
    <div className="mx-auto max-w-3xl pt-6 sm:pt-12">
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Turn a vague client request into a brief you can trust.</h1>
      <p className="mt-3 text-muted">
        Paste a project request from chat or email (a WhatsApp chat export or Hinglish works too). GapLens separates what the client <strong className="text-ok">confirmed</strong> from what is{" "}
        <strong className="text-warn">unclear</strong> or <strong className="text-miss">missing</strong>, quotes their exact words, and drafts an editable brief,
        a deliverables checklist and the questions to send back.
      </p>

      <form
        className="mt-6"
        onSubmit={(e) => {
          e.preventDefault();
          onRun();
        }}
      >
        <label htmlFor="req" className="mb-1.5 block text-sm font-semibold">
          Client request
        </label>
        <textarea
          id="req"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) onRun();
          }}
          rows={8}
          maxLength={MAX_CHARS}
          autoFocus
          placeholder="e.g. Hi, we need a modern website for our bakery quickly. Something simple…"
          className="w-full rounded-2xl border border-line bg-white p-4 text-[15px] leading-7 shadow-sm focus:border-brand focus:outline-none focus:ring-4 focus:ring-indigo-100"
        />
        <div className="mt-1 flex justify-between text-xs text-muted">
          <span>🔒 Emails, phone numbers and links are masked before analysis.</span>
          <span className="tabular-nums">
            {input.length}/{MAX_CHARS}
          </span>
        </div>

        {parsed.kind === "chat" && (
          <fieldset className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm">
            <legend className="px-1 font-semibold text-indigo-900">WhatsApp chat detected ({parsed.messages.length} messages)</legend>
            <p className="text-indigo-900">Timestamps will be removed. Whose messages are the client&apos;s? Only these are analysed, so your own offers are never read as client decisions.</p>
            <div className="mt-2 flex flex-wrap gap-3">
              {parsed.speakers.map((sp) => (
                <label key={sp} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={clients.includes(sp)}
                    onChange={(e) => setClients(e.target.checked ? [...clients, sp] : clients.filter((c) => c !== sp))}
                  />
                  {sp}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {parsed.kind === "email" && (
          <p className="mt-2 text-sm text-indigo-900">Email thread detected: {parsed.dropped} line(s) of quoted history will be left out.</p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={!input.trim() || (parsed.kind === "chat" && clients.length === 0)}
            className="rounded-xl bg-brand px-5 py-3 font-semibold text-white shadow-sm hover:bg-indigo-800 disabled:opacity-40"
          >
            Review request →
          </button>
          {ai.available ? (
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="size-4 accent-brand" />
              AI assist ({ai.provider}); every AI claim is checked against your text
            </label>
          ) : (
            <span className="text-sm text-muted">Running in No-AI mode: deterministic rule engine.</span>
          )}
        </div>
      </form>

      <div className="mt-8">
        <h2 className="text-sm font-semibold text-muted">Or try an example</h2>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {SAMPLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => onSample(s.text)}
              className="rounded-xl border border-line bg-white p-3 text-left shadow-sm hover:border-brand"
            >
              <span className="block text-sm font-semibold">{s.title}</span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-muted">{s.text}</span>
            </button>
          ))}
        </div>
      </div>

      <ol className="mt-10 grid gap-3 text-sm sm:grid-cols-3">
        {[
          ["1. Paste", "One request from chat or email."],
          ["2. Review", "Confirmed / Unclear / Missing, each tied to the client's words."],
          ["3. Send", "Check the quote risk, send the ranked questions, export the brief as PDF."],
        ].map(([t, d]) => (
          <li key={t} className="rounded-xl border border-line bg-white/60 p-3">
            <span className="font-semibold">{t}</span>
            <span className="mt-0.5 block text-muted">{d}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
