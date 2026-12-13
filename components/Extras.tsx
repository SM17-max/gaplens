"use client";

import { TBC, type BriefField, type ChecklistRow } from "@/lib/engine/brief";
import type { QuoteRisk } from "@/lib/engine/risk";
import type { Analysis } from "@/lib/engine/types";
import { CATEGORY_LABELS, PROJECT_TYPE_LABELS } from "@/lib/engine/types";

const RISK_STYLE = {
  high: { box: "border-miss/30 bg-miss-bg", text: "text-miss", label: "High" },
  medium: { box: "border-warn/30 bg-warn-bg", text: "text-warn", label: "Medium" },
  low: { box: "border-ok/30 bg-ok-bg", text: "text-ok", label: "Low" },
} as const;

/** "Can I send a fixed price yet?" panel shown under the original request. */
export function RiskPanel({ risk }: { risk: QuoteRisk }) {
  const s = RISK_STYLE[risk.level];
  return (
    <section className={`rounded-2xl border p-5 ${s.box}`} aria-labelledby="risk-h">
      <div className="flex items-center justify-between gap-2">
        <h2 id="risk-h" className="text-xs font-semibold uppercase tracking-wider text-ink/80">
          Fixed-price quote risk
        </h2>
        <span className={`rounded-full bg-surface px-2.5 py-0.5 text-xs font-bold ring-1 ring-inset ring-current/20 ${s.text}`}>{s.label}</span>
      </div>
      <p className="mt-2 text-sm leading-6">{risk.advice}</p>
      {risk.reasons.length > 0 && (
        <div className="accordion mt-3" id="risk-why">
          <div className="accordion-item">
            <h3 className="accordion-header">
              <button className="accordion-button collapsed !py-2 !text-xs" type="button" data-bs-toggle="collapse" data-bs-target="#risk-why-body" aria-expanded="false" aria-controls="risk-why-body">
                <i className="bi bi-info-circle me-2" aria-hidden />
                Why this rating? ({Math.min(6, risk.reasons.length)})
              </button>
            </h3>
            <div id="risk-why-body" className="accordion-collapse collapse" data-bs-parent="#risk-why">
              <ul className="accordion-body list-disc space-y-0.5 !pl-8 text-xs leading-5 text-ink/80">
                {risk.reasons.slice(0, 6).map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Compact version for the summary bar. */
export function RiskChip({ risk }: { risk: QuoteRisk }) {
  const s = RISK_STYLE[risk.level];
  return (
    <div className={`rounded-xl border px-3 py-2 ${s.box}`} title={risk.advice}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-ink/80">Quote risk</p>
      <p className={`text-2xl font-semibold leading-tight ${s.text}`}>{s.label}</p>
    </div>
  );
}

/** Save text as a file in the browser; nothing goes to a server. */
export function downloadText(filename: string, text: string, type = "text/markdown") {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Print-only version of the brief (hidden on screen). "Save as PDF" in the
 * browser's print dialog turns it into a PDF the client can sign off.
 */
export function PrintBrief({
  analysis,
  fields,
  checklist,
  questions,
  risk,
}: {
  analysis: Analysis;
  fields: BriefField[];
  checklist: ChecklistRow[];
  questions: string[];
  risk: QuoteRisk;
}) {
  const evidence = analysis.items.filter((i) => i.status === "confirmed" && i.quote);
  const date = new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  return (
    <article className="print-brief hidden text-[11pt] leading-snug text-black print:block">
      <header className="mb-4 border-b-2 border-black pb-2">
        <h1 className="text-2xl font-bold">Project brief (draft): {PROJECT_TYPE_LABELS[analysis.projectType]}</h1>
        <p className="text-sm">
          Prepared {date} with GapLens · Readiness {analysis.readiness}% · Fixed-price quote risk: {RISK_STYLE[risk.level].label}
        </p>
      </header>

      <h2 className="mt-4 mb-1 text-lg font-bold">Brief</h2>
      <table className="w-full border-collapse text-sm">
        <tbody>
          {fields.map((f) => (
            <tr key={f.key} className="border-b border-gray-300 align-top">
              <th className="w-1/4 py-1 pr-3 text-left font-semibold">{f.title}</th>
              <td className="py-1 whitespace-pre-wrap">{f.value.trim() || TBC}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="mt-5 mb-1 text-lg font-bold">Deliverables checklist</h2>
      <ul className="text-sm">
        {checklist.map((r) => (
          <li key={r.id}>
            {r.done ? "☑" : "☐"} {r.text}
          </li>
        ))}
      </ul>

      {questions.length > 0 && (
        <>
          <h2 className="mt-5 mb-1 text-lg font-bold">Open questions</h2>
          <ol className="list-decimal pl-5 text-sm">
            {questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
        </>
      )}

      <h2 className="mt-5 mb-1 text-lg font-bold">Evidence: where each confirmed point came from</h2>
      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-b border-black text-left">
            <th className="py-1 pr-2">Topic</th>
            <th className="py-1 pr-2">Point</th>
            <th className="py-1 pr-2">Client&apos;s exact words</th>
            <th className="py-1">Source</th>
          </tr>
        </thead>
        <tbody>
          {evidence.map((i) => (
            <tr key={i.id} className="border-b border-gray-300 align-top">
              <td className="py-1 pr-2">{CATEGORY_LABELS[i.category]}</td>
              <td className="py-1 pr-2">{i.label}</td>
              <td className="py-1 pr-2">“{i.quote}”</td>
              <td className="py-1">{i.origin === "reply" ? "Client reply" : "Request"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-6 text-xs">
        Only details stated by the client are filled in; everything else is marked “{TBC}”. Please confirm or correct this brief before work starts.
      </p>
      <div className="mt-10 grid grid-cols-2 gap-10 text-xs">
        <p className="border-t border-black pt-1">Client sign-off &amp; date</p>
        <p className="border-t border-black pt-1">Freelancer sign-off &amp; date</p>
      </div>
    </article>
  );
}
