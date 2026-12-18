"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Eye, FileBarChart, FileSpreadsheet, FileText, Printer, RefreshCw, Sparkles } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Badge, Button, Card, Field, Select } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { REPORTS, type ReportKey } from "./catalog";
import { buildReport, type BuiltReport, type ReportFilters } from "./builders";
import { availableFiscalYears, CATEGORIES, fyLabel } from "@/lib/analytics";
import { request, LATENCY } from "@/services/mockApi";
import { buildPdf, downloadBlob, savePdf, toCSV } from "@/utils/export";
import { fetchReportData } from "@/services/reviewApi";
import { accountApi } from "@/services/accountApi";
import type { GeneratedReport } from "@/types";
import { cn, fmtDateTime, nowISO } from "@/utils/format";

const GROUPS = Array.from(new Set(REPORTS.map((r) => r.group)));
type ReportHistoryEntry = GeneratedReport & { filters?: ReportFilters };

export function ReportsPage() {
  const { org } = useApp();
  return <WorkspaceReports key={org.id} />;
}

function WorkspaceReports() {
  const { data, org, user, can, fiscalYear, actions, state } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const initialKey = (REPORTS.find((r) => r.key === params.get("report"))?.key ?? "capital-note") as ReportKey;
  const [key, setKey] = useState<ReportKey>(initialKey);
  const [f, setF] = useState<ReportFilters>({ fiscalYear, period: "FY", department: "", category: "", framework: org.framework, funding: "" });
  const [generated, setGenerated] = useState<{ id?: string; at: string; filters: ReportFilters; key: ReportKey; report: BuiltReport } | null>(null);
  const [history, setHistory] = useState<ReportHistoryEntry[]>([]);
  const [exporting, setExporting] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => { const k = params.get("report"); if (k && REPORTS.some((r) => r.key === k)) { setKey(k as ReportKey); setGenerated(null); } }, [params]);
  useEffect(() => { setF((x) => ({ ...x, framework: org.framework, fiscalYear })); setGenerated(null); }, [org.id, org.framework, fiscalYear]);
  useEffect(() => {
    if (!state.live) return;
    const controller = new AbortController();
    accountApi<ReportHistoryEntry[]>("/reports/history", undefined, "GET", org.id, controller.signal)
      .then(rows => {
        if (!controller.signal.aborted) setHistory(current => [...current, ...rows.filter(row => !current.some(saved => saved.id === row.id))]
          .sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)));
      })
      .catch(error => { if (!controller.signal.aborted) toast.error("Could not load report history", error.message); });
    return () => controller.abort();
  }, [state.live, org.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const def = REPORTS.find((r) => r.key === key)!;
  const live = generated?.report;
  const recent: ReportHistoryEntry[] = state.live ? history : data.reports;
  const fiscalYears = [...new Set([f.fiscalYear, ...availableFiscalYears(data)])].sort((a, b) => b - a);
  const stale = generated && (generated.key !== key || JSON.stringify(generated.filters) !== JSON.stringify(f));
  const ready = !!generated && !stale;
  const disabled = !can("report:generate");
  const fileBase = `AssetLink_${def.title.replace(/[^A-Za-z0-9]+/g, "_")}_${org.shortName}_FY${f.fiscalYear}${f.period !== "FY" ? `_${f.period}` : ""}`;

  const generate = async () => {
    setLoading(true);
    try {
      const snapshot = state.live ? { ...data, ...await fetchReportData(org.id) } : data;
      const report = buildReport(key, def.title, snapshot, f);
      if (state.live) {
        const row = await accountApi<ReportHistoryEntry>("/reports/history", {
          reportKey: key, title: def.title, filters: f, settingsRevision: org.settingsRevision ?? 0,
        }, "POST", org.id);
        setHistory(current => [row, ...current.filter(item => item.id !== row.id)]);
        setGenerated({ id: row.id, at: row.generatedAt, filters: f, key, report });
      } else {
        await request(() => actions.logReport(key, def.title, f.fiscalYear, "Generated"), LATENCY.slow);
        setGenerated({ at: nowISO(), filters: f, key, report });
      }
      toast.success("Report generated", `${def.title} · ${fyLabel(f.fiscalYear, org.fiscalYearStartMonth)}`);
    } catch (error) { toast.error("Could not generate report", error instanceof Error ? error.message : undefined); }
    finally { setLoading(false); }
  };
  const exportReport = async (format: "PDF" | "CSV" | "print", output: () => void) => {
    if (!ready || exporting) return;
    setExporting(true);
    try {
      if (generated?.id) await accountApi("/reports/" + generated.id + "/export", { format }, "POST", org.id);
      else actions.logReport(key, def.title, f.fiscalYear, "Exported", format);
      output();
    } catch (error) { toast.error("Could not export report", error instanceof Error ? error.message : undefined); }
    finally { setExporting(false); }
  };
  const pdf = () => exportReport("PDF", () => {
    if (!live) return;
    const doc = buildPdf({
      org: `${org.name} — ${org.department}`, title: live.title, subtitle: live.periodLabel, generatedBy: `${user.firstName} ${user.lastName}`, landscape: live.tables.some((t) => t.head.length > 6),
      sections: [{ heading: "Financial summary", keyValues: live.summary }, ...live.tables.map((t) => ({ heading: t.title, table: { head: t.head, body: t.body, foot: t.foot, rightAlignFrom: t.rightAlignFrom } })), { heading: "Notes", paragraphs: live.notes }],
    });
    savePdf(doc, `${fileBase}.pdf`);
    toast.success("PDF downloaded", `${fileBase}.pdf`);
  });
  const csv = () => exportReport("CSV", () => {
    if (!live) return;
    const rows = live.tables.map(table => toCSV(table.head.map(h => h || "Line item"), [...table.body, ...(table.foot ? [table.foot] : [])]));
    const sections = rows.map((table, index) => live.tables[index].title ? toCSV([live.tables[index].title!], []) + "\n" + table : table);
    const intro = toCSV([live.title], [[live.periodLabel]]);
    const summary = toCSV(["Financial summary", "Value"], live.summary);
    downloadBlob("\uFEFF" + [intro, summary, ...sections].join("\n\n"), `${fileBase}.csv`, "text/csv;charset=utf-8");
    toast.success("CSV downloaded", `${fileBase}.csv`);
  });
  const print = () => exportReport("print", () => window.print());

  return (
    <div>
      <PageHeader title="Financial Reports" scene="city" description="Generate capital asset reports and note disclosures from the current register. Reports are unaudited until reviewed by your auditor."
        meta={<Badge tone="sky">{org.framework}</Badge>} />
      <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
        <nav aria-label="Report catalog" className="card self-start space-y-5 p-3 no-print">
          {GROUPS.map((g) => (
            <div key={g}>
              <div className="px-2.5 pb-1.5 text-[12px] font-semibold uppercase tracking-wide text-ink-500">{g}</div>
              <ul className="space-y-0.5">
                {REPORTS.filter((r) => r.group === g).map((r) => {
                  const na = r.framework && r.framework !== org.framework;
                  return (
                    <li key={r.key}>
                      <button disabled={loading || exporting} onClick={() => { setKey(r.key); router.replace(`/reports?report=${r.key}`); }} aria-current={key === r.key ? "true" : undefined}
                        className={cn("flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors", key === r.key ? "bg-brand-50 text-brand-700" : "text-ink-900 hover:bg-canvas")}>
                        <FileText className={cn("h-4 w-4 mt-0.5 shrink-0", key === r.key ? "text-brand-500" : "text-ink-400")} />
                        <span className="min-w-0"><span className="block text-[13.5px] font-medium">{r.title}</span>{na && <span className="block text-[12px] text-ink-400">{r.framework} oriented</span>}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="space-y-5 min-w-0">
          <Card className="p-5 no-print">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><h2 className="text-[16px] font-semibold">{def.title}</h2><p className="text-[13px] text-ink-500">{def.description}</p></div>
              {def.framework && def.framework !== org.framework && <Badge tone="amber">Designed for {def.framework}</Badge>}
            </div>
            <fieldset aria-label="Report filters" disabled={loading || exporting} className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Fiscal year" htmlFor="rf-fy"><Select id="rf-fy" className="h-9 text-[13px]" value={f.fiscalYear} onChange={(e) => setF({ ...f, fiscalYear: Number(e.target.value) })}>{fiscalYears.map((y) => <option key={y} value={y}>{fyLabel(y, org.fiscalYearStartMonth)}</option>)}</Select></Field>
              <Field label="Reporting period" htmlFor="rf-p"><Select id="rf-p" className="h-9 text-[13px]" value={f.period} onChange={(e) => setF({ ...f, period: e.target.value as ReportFilters["period"] })}><option value="FY">Full fiscal year</option><option value="Q1">Q1</option><option value="Q2">Q2</option><option value="Q3">Q3</option><option value="Q4">Q4</option></Select></Field>
              <Field label="Department" htmlFor="rf-d"><Select id="rf-d" className="h-9 text-[13px]" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })}><option value="">All departments</option>{org.departments.map((d) => <option key={d}>{d}</option>)}</Select></Field>
              <Field label="Asset category" htmlFor="rf-c"><Select id="rf-c" className="h-9 text-[13px]" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}><option value="">All categories</option>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</Select></Field>
              <Field label="Accounting framework" htmlFor="rf-fw"><Select id="rf-fw" className="h-9 text-[13px]" value={f.framework} onChange={(e) => setF({ ...f, framework: e.target.value as ReportFilters["framework"] })}><option>GASB 34</option><option>FASB ASC 360</option></Select></Field>
              <Field label="Funding source" htmlFor="rf-fs"><Select id="rf-fs" className="h-9 text-[13px]" value={f.funding} onChange={(e) => setF({ ...f, funding: e.target.value })}><option value="">All sources</option>{["General Fund", "Grant", "Capital Projects Fund", "Enterprise Fund", "Donation"].map((s) => <option key={s}>{s}</option>)}</Select></Field>
            </fieldset>
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Button icon={stale ? <RefreshCw className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />} loading={loading} disabled={disabled || exporting} onClick={generate}>{stale ? "Regenerate" : "Generate Report"}</Button>
              <Button variant="secondary" icon={<Eye className="h-4 w-4" />} disabled={!ready} onClick={() => document.getElementById("print-area")?.scrollIntoView({ behavior: "smooth" })}>Preview Report</Button>
              <Button variant="secondary" icon={<Download className="h-4 w-4" />} disabled={!ready || loading || exporting} onClick={pdf}>Download PDF</Button>
              <Button variant="secondary" icon={<FileSpreadsheet className="h-4 w-4" />} disabled={!ready || loading || exporting} onClick={csv}>Export CSV</Button>
              <Button variant="secondary" icon={<Printer className="h-4 w-4" />} disabled={!ready || loading || exporting} onClick={print}>Print Report</Button>
              <span className="text-[12.5px] text-ink-500">{disabled ? "Your role can’t generate reports." : ready ? `Generated ${fmtDateTime(generated!.at)}` : stale ? "Filters changed — regenerate to export." : "Generate to enable preview and exports."}</span>
            </div>
          </Card>

          {ready && live ? (
            <ReportDocument report={live} orgName={org.name} dept={org.department} generatedAt={generated!.at} by={`${user.firstName} ${user.lastName}`} />
          ) : (
            <Card className="no-print">
              <div className="flex flex-col items-center py-16 text-center px-6">
                <div className="grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-500"><FileBarChart className="h-5 w-5" /></div>
                <h3 className="mt-4 text-[15px] font-semibold">Generate the report to preview it</h3>
                <p className="mt-1 text-[13.5px] text-ink-500 max-w-md">The preview, PDF, CSV and print output are built from the current asset register using the filters above.</p>
              </div>
            </Card>
          )}

          {recent.length > 0 && (
            <Card className="p-5 no-print">
              <h3 className="text-[14px] font-semibold">Recently generated</h3>
              <ul className="mt-3 divide-y divide-line">
                {recent.slice(0, 6).map((r) => (
                  <li key={r.id} className="flex items-center gap-3 py-2.5 text-[13px]">
                    <FileText className="h-4 w-4 text-brand-500" />
                    <button disabled={loading || exporting || !REPORTS.some(report => report.key === r.reportKey)} className="font-medium text-ink-900 hover:text-brand-600" onClick={() => {
                      setKey(r.reportKey as ReportKey);
                      setGenerated(null);
                      setF(current => r.filters ?? { ...current, fiscalYear: r.fiscalYear });
                      router.replace(`/reports?report=${r.reportKey}`);
                    }}>{r.title}</button>
                    <span className="text-ink-500">{fyLabel(r.fiscalYear, org.fiscalYearStartMonth)}</span>
                    <span className="ml-auto text-ink-500">{r.generatedBy} · {fmtDateTime(r.generatedAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function ReportDocument({ report, orgName, dept, generatedAt, by }: { report: BuiltReport; orgName: string; dept: string; generatedAt: string; by: string }) {
  return (
    <article id="print-area" className="card mx-auto max-w-[920px] bg-surface px-6 py-8 sm:px-12 sm:py-12" aria-label={`${report.title} preview`}>
      <header className="flex items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <div className="text-[12px] font-semibold uppercase tracking-[0.08em] text-ink-500">{orgName} — {dept}</div>
          <h2 className="mt-1.5 text-[22px] font-semibold tracking-[-0.01em]">{report.title}</h2>
          <div className="mt-1 text-[13px] text-ink-500">{report.periodLabel}</div>
        </div>
        <span className="shrink-0 rounded-full border border-warning-600/30 bg-warning-50 px-2.5 py-1 text-[12px] font-semibold uppercase tracking-wide text-warning-700">Unaudited</span>
      </header>
      <section className="mt-6 grid grid-cols-2 sm:grid-cols-4 gap-3" aria-label="Financial summary">
        {report.summary.map(([k, v]) => <div key={k} className="rounded-lg bg-canvas px-3 py-2.5"><div className="text-[12px] text-ink-500">{k}</div><div className="text-[15px] font-semibold tabular">{v}</div></div>)}
      </section>
      {report.tables.map((t, i) => (
        <section key={i} className="mt-7">
          {t.title && <h3 className="text-[13.5px] font-semibold mb-2">{t.title}</h3>}
          <div className="relative overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <thead><tr className="border-b-2 border-ink-900/80">{t.head.map((h, j) => <th key={j} className={cn("py-2 pr-3 font-semibold text-ink-700 whitespace-nowrap", j >= (t.rightAlignFrom ?? 1) ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
              <tbody>{t.body.map((r, j) => <tr key={j} className="border-b border-line">{r.map((c, k) => <td key={k} className={cn("py-1.5 pr-3 align-top", k >= (t.rightAlignFrom ?? 1) ? "text-right tabular whitespace-nowrap" : "text-ink-900")}>{c}</td>)}</tr>)}
                {!t.body.length && <tr><td colSpan={t.head.length} className="py-3 text-center text-ink-500">No records for the selected filters.</td></tr>}
              </tbody>
              {t.foot && <tfoot><tr className="border-t-2 border-ink-900/80 font-semibold">{t.foot.map((c, k) => <td key={k} className={cn("py-2 pr-3", k >= (t.rightAlignFrom ?? 1) ? "text-right tabular whitespace-nowrap" : "")}>{c}</td>)}</tr></tfoot>}
            </table>
          </div>
        </section>
      ))}
      <section className="mt-8">
        <h3 className="text-[13px] font-semibold">Notes</h3>
        <ol className="mt-2 list-decimal pl-5 space-y-1 text-[12.5px] text-ink-500">{report.notes.map((n, i) => <li key={i}>{n}</li>)}</ol>
      </section>
      <footer className="mt-10 flex justify-between border-t border-line pt-4 text-[12px] text-ink-400">
        <span>Generated {fmtDateTime(generatedAt)} by {by} · AssetLink</span>
      </footer>
    </article>
  );
}
