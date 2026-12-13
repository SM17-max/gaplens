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
import { CopyButton, Logo, ReadinessRing, readinessWords, Toaster } from "./ui";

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
    <Toaster />
    <header className="site-header sticky top-0 z-30 border-b border-line/70 bg-paper/50 backdrop-blur-xl print:hidden">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <button type="button" onClick={startOver} className="flex items-center gap-2.5" aria-label="GapLens home">
          <Logo />
          <span className="text-[17px] font-semibold tracking-tight">GapLens</span>
        </button>
        <span aria-hidden className="hidden h-5 w-px bg-line md:block" />
        <span className="hidden text-sm text-muted md:inline">No quote, no “Confirmed”.</span>
        <span
          className="ml-auto inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1 text-xs font-medium text-ink/80"
          data-bs-toggle="tooltip"
          data-bs-placement="bottom"
          data-bs-title="Every item must quote the client's words; AI proposals are checked in code before they are shown."
        >
          <span aria-hidden className={`size-2 rounded-full ${ai.available ? "bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,.25)]" : "bg-slate-500"}`} />
          <span className="sm:hidden">{ai.available ? "Rules + AI" : "Rules only"}</span>
          <span className="hidden sm:inline">
            Engine: rules{ai.available ? ` + AI (${ai.provider}), quotes verified in code` : " only (No-AI mode)"}
          </span>
        </span>
      </div>
    </header>

    <div className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 print:hidden">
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
        <>
          {/* Summary bar: how ready the brief is, at a glance, with the export actions. */}
          <section data-reveal className="card mt-6 p-4 sm:p-5" aria-label="Summary">
            <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
            <div className="flex items-center gap-4" data-bs-toggle="tooltip" data-bs-title="Share of key decisions the client has actually confirmed">
              <ReadinessRing value={analysis.readiness} />
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-muted">{PROJECT_TYPE_LABELS[analysis.projectType]} · brief readiness</p>
                <p className="text-lg font-semibold leading-tight">{readinessWords(analysis.readiness)}</p>
              </div>
            </div>
            <dl className="flex gap-2">
              {(["confirmed", "unclear", "missing"] as const).map((s) => (
                <div
                  key={s}
                  className={`min-w-[5.5rem] rounded-xl px-3 py-2 ring-1 ring-inset ${s === "confirmed" ? "bg-ok-bg/60 text-ok ring-ok/15" : s === "unclear" ? "bg-warn-bg/60 text-warn ring-warn/15" : "bg-miss-bg/60 text-miss ring-miss/15"}`}
                >
                  <dt className="text-[11px] font-semibold uppercase tracking-wider">{s}</dt>
                  <dd className="text-2xl font-semibold leading-tight tabular-nums">
                    <CountUp value={analysis.items.filter((i) => i.status === s && !i.resolved).length} />
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2 lg:ml-auto">
              <button
                type="button"
                onClick={() => {
                  setInput(input || analysis.source);
                  startOver();
                }}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium hover:bg-white/5"
              >
                <i className="bi bi-arrow-left me-1.5" aria-hidden />
                New request
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium hover:bg-white/5"
                data-bs-toggle="tooltip"
                data-bs-title="Opens the print dialog: choose “Save as PDF”"
              >
                <i className="bi bi-filetype-pdf me-1.5" aria-hidden />
                Save PDF
              </button>
              <button
                type="button"
                onClick={() => downloadText(`gaplens-brief-${fileDate}.md`, markdown())}
                className="rounded-lg border border-line bg-surface px-3 py-2 text-sm font-medium hover:bg-white/5"
              >
                <i className="bi bi-download me-1.5" aria-hidden />
                Download .md
              </button>
              <CopyButton getText={markdown} label="Copy full brief" icon="bi-clipboard-check" />
            </div>
            </div>
            <StatusBar items={analysis.items} />
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] xl:grid-cols-[minmax(0,4fr)_minmax(0,8fr)]">
            {/* Left: the client's own words, always visible next to the review. */}
            <aside data-reveal="left" className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto">
              <section className="card p-5" aria-labelledby="orig-h">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <h2 id="orig-h" className="text-xs font-semibold uppercase tracking-wider text-muted">
                    Original request
                  </h2>
                  <span className="rounded-full bg-brand/15 px-2.5 py-0.5 text-xs font-medium text-indigo-300 ring-1 ring-inset ring-brand/30">
                    {PROJECT_TYPE_LABELS[analysis.projectType]}
                  </span>
                </div>
                <SourceText text={analysis.source} items={analysis.items} origin="request" onSelect={select} />
                <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 text-xs text-muted">
                  <mark className="hl hl-confirmed">confirmed</mark>
                  <mark className="hl hl-unclear">unclear</mark>
                  <span>Click a highlight to jump to its item.</span>
                </div>
                {masked > 0 && <p className="mt-2 text-xs text-muted">🔒 {masked} contact detail(s) were masked before analysis.</p>}
                {cleanNote && <p className="mt-1 text-xs text-muted">🧹 {cleanNote}</p>}
              </section>
              {analysis.reply && (
                <section className="card p-5" aria-labelledby="reply-h">
                  <h2 id="reply-h" className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted">
                    Client reply
                  </h2>
                  <SourceText text={analysis.reply} items={analysis.items} origin="reply" onSelect={select} />
                </section>
              )}
              {risk && <RiskPanel risk={risk} />}
            </aside>

            {/* Right: review, brief, questions, reply loop. */}
            <main data-reveal="right" className="min-w-0" style={{ "--i": 1 } as React.CSSProperties}>
              {restored && <Banner tone="info">Restored your last draft from this browser.</Banner>}
              {aiBusy && (
                <Banner tone="info" busy>
                  Rule-engine results are shown. AI assist is checking for more; its suggestions are only added if their quotes are found in the request.
                </Banner>
              )}
              {analysis.notices.map((n) => (
                <Banner key={n} tone="warn">
                  {n}
                </Banner>
              ))}

              <div className="flex overflow-x-auto rounded-xl bg-white/[0.06] p-1" role="tablist" aria-label="Result sections">
                {(
                  [
                    ["review", "Review", analysis.items.length, "bi-list-check"],
                    ["brief", "Brief & checklist", null, "bi-file-earmark-text"],
                    ["questions", "Client questions", questions.length, "bi-chat-left-dots"],
                    ["reply", "Client replied?", null, "bi-reply"],
                  ] as [Tab, string, number | null, string][]
                ).map(([t, label, n, icon]) => (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium transition ${tab === t ? "bg-brand/20 text-white shadow-sm ring-1 ring-inset ring-brand/40" : "text-muted hover:bg-white/5 hover:text-ink"}`}
                  >
                    <i className={`bi ${icon}`} aria-hidden />
                    {label}
                    {n !== null && (
                      <span className={`rounded-full px-1.5 text-[11px] tabular-nums ${tab === t ? "bg-brand/15 text-indigo-300" : "bg-white/5 text-muted"}`}>{n}</span>
                    )}
                  </button>
                ))}
              </div>

              <div key={tab} className="tab-enter pt-5" role="tabpanel">
                {tab === "review" && <ReviewList items={analysis.items} selected={selected} onConfirmMissing={confirmMissing} onSelect={select} />}

                {tab === "brief" && (
                  <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <section aria-labelledby="brief-h">
                      <SectionHead id="brief-h" title="Draft brief" hint="Filled only from confirmed details. Edit anything; your edits are kept when the client replies.">
                        <CopyButton getText={markdown} label="Copy as Markdown" icon="bi-markdown" className="!bg-surface-2 !text-ink !shadow-none ring-1 ring-inset ring-line hover:!bg-white/10" />
                      </SectionHead>
                      <BriefFields fields={fields} onChange={setFields} />
                    </section>
                    <section aria-labelledby="ck-h">
                      <SectionHead id="ck-h" title="Deliverables checklist" hint="Confirmed scope only. Open scope stays “To be confirmed”.">
                        <CopyButton
                          getText={() => checklist.map((r) => `- [${r.done ? "x" : " "}] ${r.text}`).join("\n")}
                          label="Copy checklist"
                          icon="bi-list-task"
                          className="!bg-surface-2 !text-ink !shadow-none ring-1 ring-inset ring-line hover:!bg-white/10"
                        />
                      </SectionHead>
                      <Checklist rows={checklist} onChange={setChecklist} />
                    </section>
                  </div>
                )}

                {tab === "questions" && (
                  <section aria-labelledby="q-h">
                    <SectionHead id="q-h" title="Questions to send the client" hint="Ranked by impact on scope, cost and time. Reorder, edit or remove before sending.">
                      <CopyButton getText={() => questionsToText(questionsAsQ(visibleQs))} label="Copy message for client" icon="bi-send" />
                    </SectionHead>
                    {questions.length === 0 ? (
                      <p className="rounded-xl border border-dashed border-line bg-surface px-3 py-8 text-center text-sm text-muted">No open questions. The brief is fully confirmed.</p>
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
                  <section aria-labelledby="r-h" className="card p-5">
                    <h2 id="r-h" className="text-base font-semibold">
                      Paste the client&apos;s reply
                    </h2>
                    <p className="mb-4 mt-1 text-sm text-muted">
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
                      className="w-full rounded-xl border border-line bg-surface-2/60 p-3.5 text-[15px] leading-7 focus:border-brand focus:bg-surface focus:outline-none focus:ring-4 focus:ring-brand/25"
                    />
                    <div className="mt-3 flex items-center gap-3">
                      <button
                        type="button"
                        onClick={submitReply}
                        disabled={!reply.trim()}
                        className="rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white shadow-sm shadow-indigo-500/20 hover:bg-brand-dark disabled:bg-white/10 disabled:text-muted disabled:shadow-none"
                      >
                        <i className="bi bi-arrow-repeat me-1.5" aria-hidden />
                        Update brief from reply
                      </button>
                    </div>
                    {replyMsg && (
                      <p className="mt-4 rounded-lg bg-ok-bg px-3 py-2 text-sm text-ok ring-1 ring-inset ring-ok/15" role="status">
                        {replyMsg}
                      </p>
                    )}
                  </section>
                )}
              </div>
            </main>
          </div>
        </>
      )}

      <footer className="mt-16 border-t border-line pt-5 text-xs leading-5 text-muted">
        GapLens drafts a brief; it does not decide scope. Always check the result with your client. Requests are analysed in your browser
        {ai.available ? " (and, if AI assist is on, sent with contact details masked to the AI provider; not stored by GapLens)" : ""}. Drafts are saved only
        in this browser.
      </footer>
    </div>
    </>
  );
}

/** Counts up to a number when it first appears or changes. */
function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 700);
      const eased = 1 - Math.pow(1 - k, 3);
      setShown(Math.round(a + (value - a) * eased));
      if (k < 1) raf = requestAnimationFrame(step);
      else from.current = value;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}</>;
}

/** Bootstrap stacked progress bar: how the items split across the three statuses. */
function StatusBar({ items }: { items: Item[] }) {
  const live = items.filter((i) => !i.resolved);
  const total = Math.max(1, live.length);
  const parts = [
    ["confirmed", "#34d399", "Confirmed"],
    ["unclear", "#fbbf24", "Unclear"],
    ["missing", "#fb7185", "Missing"],
  ] as const;
  return (
    <div className="progress-stacked mt-4" aria-label="Item status split">
      {parts.map(([st, color, label]) => {
        const n = live.filter((i) => i.status === st).length;
        const pct = Math.round((n / total) * 100);
        return (
          <div
            key={st}
            className="progress"
            role="progressbar"
            aria-label={label}
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            style={{ width: `${pct}%`, transition: "width .8s cubic-bezier(.2,.7,.2,1)" }}
            data-bs-toggle="tooltip"
            data-bs-title={`${label}: ${n} of ${live.length}`}
          >
            <div className="progress-bar" style={{ "--bs-progress-bar-bg": color } as React.CSSProperties} />
          </div>
        );
      })}
    </div>
  );
}

function Banner({ tone, busy, children }: { tone: "info" | "warn"; busy?: boolean; children: React.ReactNode }) {
  return (
    <p
      className={`mb-3 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm ring-1 ring-inset ${tone === "info" ? "bg-brand/15 text-indigo-200 ring-brand/30" : "bg-warn-bg text-amber-200 ring-warn/30"}`}
      role="status"
    >
      {busy && <span className="spinner-border spinner-border-sm mt-0.5 shrink-0 text-indigo-300" aria-hidden />}
      <span>{children}</span>
    </p>
  );
}

function SectionHead({ id, title, hint, children }: { id: string; title: string; hint: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0 flex-1">
        <h2 id={id} className="text-base font-semibold">
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-muted">{hint}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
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

const SAMPLE_ICON: Record<string, string> = {
  "vague-site": "bi-cloud-fog2",
  clinic: "bi-hospital",
  app: "bi-phone",
  store: "bi-bag-heart",
  whatsapp: "bi-whatsapp",
  hinglish: "bi-translate",
};

const SAMPLE_TAG: Record<string, string> = {
  "vague-site": "Very vague",
  clinic: "Detailed",
  app: "Mobile app",
  store: "E-commerce",
  whatsapp: "Chat export",
  hinglish: "Hinglish",
};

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
  const disabled = !input.trim() || (parsed.kind === "chat" && clients.length === 0);
  return (
    <div className="relative grid gap-10 pt-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-12 lg:pt-16">
      {/* Floating glow behind the hero; drifts away as the page scrolls. */}
      <div aria-hidden className="parallax-slow pointer-events-none absolute inset-x-0 -top-24 -z-10 h-[520px] overflow-hidden">
        <div className="orb absolute left-[8%] top-10 size-72 rounded-full bg-indigo-600/30 blur-3xl" />
        <div className="orb orb-2 absolute left-[42%] top-32 size-64 rounded-full bg-fuchsia-600/20 blur-3xl" />
        <div className="orb absolute right-[6%] top-0 size-56 rounded-full bg-cyan-500/10 blur-3xl" />
      </div>
      <div className="min-w-0">
        <p data-reveal className="inline-flex items-center gap-2 rounded-full bg-surface/80 px-3 py-1 text-xs font-medium text-indigo-300 shadow-sm ring-1 ring-inset ring-brand/30">
          <i className="bi bi-stars" aria-hidden />
          Scope check for freelancers and small studios
        </p>
        <h1 data-reveal style={{ "--i": 1 } as React.CSSProperties} className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight text-balance sm:text-5xl">
          Turn a vague client request into a brief you can <span className="shimmer bg-gradient-to-r from-indigo-400 via-fuchsia-400 to-indigo-400 bg-clip-text text-transparent">trust</span>.
        </h1>
        <p data-reveal style={{ "--i": 2 } as React.CSSProperties} className="mt-5 max-w-2xl text-[17px] leading-7 text-ink/80">
          Paste a request from chat or email. GapLens separates what the client <Pill tone="ok">confirmed</Pill> from what is <Pill tone="warn">unclear</Pill> or{" "}
          <Pill tone="miss">missing</Pill>, quotes their exact words, and drafts the brief, checklist and questions to send back.
        </p>

        <form
          data-reveal
          style={{ "--i": 3 } as React.CSSProperties}
          className="card mt-8 overflow-hidden shadow-xl shadow-black/40 transition focus-within:border-brand/60 focus-within:ring-4 focus-within:ring-brand/20"
          onSubmit={(e) => {
            e.preventDefault();
            onRun();
          }}
        >
          <div className="flex items-center justify-between px-5 pt-4">
            <label htmlFor="req" className="text-sm font-semibold">
              Client request
            </label>
            <span className="text-xs tabular-nums text-muted">
              {input.length}/{MAX_CHARS}
            </span>
          </div>
          <textarea
            id="req"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) onRun();
            }}
            rows={7}
            maxLength={MAX_CHARS}
            autoFocus
            placeholder="e.g. Hi, we need a modern website for our bakery quickly. Something simple…"
            className="block w-full resize-y bg-transparent px-5 py-3 text-[15px] leading-7 placeholder:text-muted/70 focus:outline-none"
          />

          {parsed.kind === "chat" && (
            <fieldset className="mx-5 mb-4 rounded-xl bg-brand/15 p-3 text-sm ring-1 ring-inset ring-brand/30">
              <legend className="sr-only">Client speakers</legend>
              <p className="font-semibold text-indigo-200">WhatsApp chat detected ({parsed.messages.length} messages)</p>
              <p className="mt-0.5 text-indigo-200/80">Timestamps will be removed. Whose messages are the client&apos;s? Only these are analysed, so your own offers are never read as client decisions.</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {parsed.speakers.map((sp) => (
                  <label key={sp} className="flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 ring-1 ring-inset ring-brand/30">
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
          {parsed.kind === "email" && <p className="mx-5 mb-3 text-sm text-indigo-200">Email thread detected: {parsed.dropped} line(s) of quoted history will be left out.</p>}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line bg-surface-2/60 px-5 py-3">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <svg aria-hidden viewBox="0 0 20 20" className="size-3.5" fill="currentColor">
                <path d="M10 1.5a4 4 0 00-4 4V8H5a1.5 1.5 0 00-1.5 1.5v7A1.5 1.5 0 005 18h10a1.5 1.5 0 001.5-1.5v-7A1.5 1.5 0 0015 8h-1V5.5a4 4 0 00-4-4zm2.5 6.5h-5V5.5a2.5 2.5 0 015 0V8z" />
              </svg>
              Contact details masked
            </span>
            {ai.available ? (
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-ink/80" title="Every AI claim is checked against your text in code">
                <input type="checkbox" checked={useAi} onChange={(e) => setUseAi(e.target.checked)} className="peer sr-only" />
                <span aria-hidden className="relative h-5 w-9 rounded-full bg-white/15 transition peer-checked:bg-brand peer-focus-visible:ring-2 peer-focus-visible:ring-brand/50 after:absolute after:left-0.5 after:top-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4" />
                AI assist ({ai.provider})
              </label>
            ) : (
              <span className="text-xs text-muted">No-AI mode: deterministic rule engine</span>
            )}
            <span className="ml-auto">
              <button
                type="submit"
                disabled={disabled}
                className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-500/25 transition hover:bg-brand-dark disabled:bg-white/10 disabled:text-muted disabled:shadow-none"
              >
                Review request <i className="bi bi-arrow-right ms-1" aria-hidden />
              </button>
            </span>
          </div>
        </form>
        <p className="mt-2.5 text-xs text-muted">WhatsApp chat exports, email threads and Hinglish work too. Press Ctrl + Enter to review.</p>
      </div>

      <aside className="min-w-0 space-y-6">
        <section>
          <h2 data-reveal="right" className="text-sm font-semibold">
            <i className="bi bi-lightning-charge-fill me-1.5 text-amber-300" aria-hidden />
            Or try an example
          </h2>
          <p data-reveal="right" className="text-xs text-muted">One click runs the full review.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
            {SAMPLES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                data-reveal="right"
                style={{ "--i": i + 1 } as React.CSSProperties}
                onClick={() => onSample(s.text)}
                className="group card glow-hover flex items-start gap-3 p-3.5 text-left"
              >
                <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/15 text-indigo-300 ring-1 ring-inset ring-brand/25 transition group-hover:bg-brand group-hover:text-white">
                  <i className={`bi ${SAMPLE_ICON[s.id] ?? "bi-chat-left-text"}`} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="text-sm font-semibold">{s.title}</span>
                    {SAMPLE_TAG[s.id] && <span className="rounded-full bg-white/[0.06] px-2 py-px text-[10px] font-medium uppercase tracking-wider text-muted">{SAMPLE_TAG[s.id]}</span>}
                  </span>
                  <span className="mt-1 line-clamp-2 text-xs leading-5 text-muted">{s.text}</span>
                </span>
                <i aria-hidden className="bi bi-arrow-right mt-0.5 text-white/25 transition group-hover:translate-x-1 group-hover:text-indigo-300" />
              </button>
            ))}
          </div>
        </section>

        <div data-reveal="right" className="accordion" id="how">
          {[
            ["bi-clipboard", "Paste", "One request from chat or email. WhatsApp exports and email threads are cleaned up first, and contact details are masked."],
            ["bi-search", "Review", "Every point is Confirmed, Unclear or Missing. Confirmed points must quote the client's own words, or they are not shown."],
            ["bi-send", "Send", "Check the fixed-price quote risk, send the ranked questions, then paste the reply to update the brief."],
          ].map(([icon, t, d], i) => (
            <div key={t} className="accordion-item">
              <h3 className="accordion-header">
                <button
                  className={`accordion-button ${i === 0 ? "" : "collapsed"}`}
                  type="button"
                  data-bs-toggle="collapse"
                  data-bs-target={`#how-${i}`}
                  aria-expanded={i === 0}
                  aria-controls={`how-${i}`}
                >
                  <span className="me-2.5 grid size-6 place-items-center rounded-full bg-brand/15 text-xs text-indigo-300">{i + 1}</span>
                  <i className={`bi ${icon} me-2 text-muted`} aria-hidden />
                  {t}
                </button>
              </h3>
              <div id={`how-${i}`} className={`accordion-collapse collapse ${i === 0 ? "show" : ""}`} data-bs-parent="#how">
                <div className="accordion-body text-sm leading-6 text-muted">{d}</div>
              </div>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

function Pill({ tone, children }: { tone: "ok" | "warn" | "miss"; children: React.ReactNode }) {
  const c = tone === "ok" ? "bg-ok-bg text-ok" : tone === "warn" ? "bg-warn-bg text-warn" : "bg-miss-bg text-miss";
  return <strong className={`rounded-md px-1.5 py-px font-semibold ${c}`}>{children}</strong>;
}
