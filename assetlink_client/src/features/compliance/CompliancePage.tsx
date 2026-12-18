"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { BookOpen, CheckCircle2, Download, ExternalLink, MessageSquarePlus, ShieldCheck, UserCheck } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Button, Card, CardHeader, Drawer, EmptyState, Field, Select, Tabs, Textarea } from "@/components/ui";
import { ReviewBadge, SeverityBadge, useToast } from "@/components/feedback";
import { accountApi } from "@/services/accountApi";
import { downloadBlob, downloadCSV } from "@/utils/export";
import { exportCompliance } from "@/services/reviewApi";
import { cn, fmtDate, fmtDateTime } from "@/utils/format";
import type { ComplianceCategory, ReviewStatus } from "@/types";

const CATS: ComplianceCategory[] = [
  "Asset registration completeness", "Depreciation configuration", "Missing useful-life information", "Supporting documentation",
  "Infrastructure condition assessments", "Grant-funded asset restrictions", "Impairment review indicators", "Capital asset disclosure preparation",
];
const STATUSES: ReviewStatus[] = ["Requires Attention", "Pending Review", "Reviewed", "Not Applicable"];

const FRAMEWORK_INFO = {
  "GASB 34": { title: "GASB Statement No. 34", body: "Applies to state and local governments. Capital assets, including infrastructure, are reported in government-wide statements net of depreciation. Eligible infrastructure may use the modified approach when condition is assessed and maintained at an established level, with required supplementary information.", points: ["Capital asset note disclosure (beginning balance, increases, decreases, ending balance)", "Depreciation expense allocated to functions", "Modified approach infrastructure: condition assessments and preservation spending", "Impairment of capital assets (related guidance)"] },
  "FASB ASC 360": { title: "FASB ASC 360 — Property, Plant, and Equipment", body: "Applies to nonprofit and commercial entities following US GAAP. Long-lived assets are carried at cost (or fair value at contribution) less accumulated depreciation, and are tested for recoverability when events indicate the carrying amount may not be recoverable.", points: ["Property and equipment, net presentation", "Depreciation methods and useful lives disclosure", "Impairment testing triggers for long-lived assets", "Contributed long-lived assets recorded at fair value"] },
};

export function CompliancePage() {
  const { org } = useApp();
  return <WorkspaceCompliance key={org.id} />;
}

function WorkspaceCompliance() {
  const { data, org, state, can, actions, user } = useApp();
  const toast = useToast();
  const [status, setStatus] = useState<ReviewStatus | "open" | "all">("all");
  const [dept, setDept] = useState("");
  const [category, setCategory] = useState<ComplianceCategory | "">("");
  const [sel, setSel] = useState<string | null>(null);
  const recordId = useSearchParams().get("record");
  const router = useRouter();
  useEffect(() => { if (recordId) { setSel(recordId); setNote(""); } }, [recordId]);
  const closeRecord = () => {
    setSel(null);
    if (recordId) router.replace("/compliance", { scroll: false });
  };
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const info = FRAMEWORK_INFO[org.framework];
  const [serverReviewers, setServerReviewers] = useState<{ id: string; name: string }[]>([]);
  const reviewers = state.live ? serverReviewers : state.users.filter((u) => u.orgIds.includes(org.id) && u.status === "Active").map((u) => {
    const name = `${u.firstName} ${u.lastName}`;
    return { id: name, name };
  });

  const items = useMemo(() => data.compliance.filter((c) => (status === "all" || (status === "open" ? c.status === "Requires Attention" || c.status === "Pending Review" : c.status === status)) && (!dept || c.department === dept) && (!category || c.category === category))
    .sort((a, b) => STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) || a.dueDate.localeCompare(b.dueDate)), [data.compliance, status, dept, category]);
  const current = data.compliance.find((c) => c.id === sel);
  const asset = current?.assetId ? data.assets.find((a) => a.id === current.assetId) : undefined;
  const depts = Array.from(new Set(data.compliance.map((c) => c.department)));
  const canReview = can("compliance:review");
  useEffect(() => {
    if (!state.live || !canReview) return;
    const controller = new AbortController();
    accountApi<{ id: string; name: string }[]>("/compliance/reviewers", undefined, "GET", org.id, controller.signal)
      .then(rows => { if (!controller.signal.aborted) setServerReviewers(rows); })
      .catch(error => { if (!controller.signal.aborted) toast.error("Could not load reviewers", error.message); });
    return () => controller.abort();
  }, [state.live, org.id, canReview]); // eslint-disable-line react-hooks/exhaustive-deps

  async function save(change: () => Promise<void>, message: string, after?: () => void) {
    if (busy) return;
    setBusy(true);
    try { await change(); after?.(); toast.success(message); }
    catch (error) { toast.error("Could not update review", error instanceof Error ? error.message : undefined); }
    finally { setBusy(false); }
  }

  const exportSummary = async () => {
    if (state.live) {
      setExporting(true);
      try {
        downloadBlob(await exportCompliance(org.id), `AssetLink_Compliance_Review_${org.shortName}.csv`, "text/csv;charset=utf-8");
        toast.success("Review summary exported");
      } catch (error) { toast.error("Could not export review summary", error instanceof Error ? error.message : undefined); }
      finally { setExporting(false); }
      return;
    }
    downloadCSV(`AssetLink_Compliance_Review_${org.shortName}.csv`, ["ID", "Title", "Category", "Status", "Severity", "Department", "Due", "Reviewer", "Asset", "Notes"],
      data.compliance.map((c) => [c.id, c.title, c.category, c.status, c.severity, c.department, c.dueDate, c.reviewer ?? "", c.assetId ?? "", c.notes.map((n) => `${n.user}: ${n.text}`).join(" | ")]));
    actions.logExport("Compliance", "Exported compliance review summary (CSV)");
    toast.success("Review summary exported");
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Compliance Center" scene="water" description="Monitor review items that support accurate capital asset reporting. Automated indicators help prioritize review; confirm determinations with your auditor."
        actions={<Button variant="secondary" icon={<Download className="h-4 w-4" />} loading={exporting} onClick={exportSummary}>Export All Review Items</Button>} />

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Compliance Overview" description="Review status by area" />
          <div className="grid gap-3 p-5 sm:grid-cols-2">
            {CATS.map((c) => {
              const list = data.compliance.filter((x) => x.category === c);
              const att = list.filter((x) => x.status === "Requires Attention").length;
              const pend = list.filter((x) => x.status === "Pending Review").length;
              const st: ReviewStatus = !list.length || list.every((x) => x.status === "Not Applicable") ? "Not Applicable" : att ? "Requires Attention" : pend ? "Pending Review" : "Reviewed";
              return (
                <button key={c} type="button" aria-pressed={category === c} onClick={() => { setCategory(category === c ? "" : c); setStatus("all"); }} className={cn("flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left hover:border-line-strong", category === c ? "border-brand-500" : "border-line")}>
                  <div className="min-w-0"><div className="text-[13.5px] font-medium text-ink-900">{c}</div><div className="text-[12px] text-ink-500">{list.length} item{list.length === 1 ? "" : "s"}{att ? ` · ${att} need attention` : ""}{pend ? ` · ${pend} pending` : ""}</div></div>
                  <ReviewBadge status={st} />
                </button>
              );
            })}
          </div>
        </Card>
        <Card>
          <CardHeader title="Applicable Framework" description={`${org.type === "government" ? "Government agency" : "Nonprofit organization"} · ${org.framework}`} />
          <div className="p-5 pt-3 space-y-3 text-[13.5px] text-ink-700">
            <div className="flex items-center gap-2 font-semibold text-ink-900"><BookOpen className="h-4 w-4 text-brand-500" />{info.title}</div>
            <p>{info.body}</p>
            <ul className="space-y-1.5">{info.points.map((p) => <li key={p} className="flex gap-2"><ShieldCheck className="h-4 w-4 mt-0.5 text-brand-500 shrink-0" />{p}</li>)}</ul>
            <p className="text-[12px] text-ink-500">Summary for orientation only. Consult the authoritative standards and your auditor.</p>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-end justify-between gap-3 px-4 pt-3">
          <Tabs value={status} onChange={setStatus} tabs={[
            { value: "all", label: "All" },
            { value: "open", label: "Open", count: data.compliance.filter((c) => c.status === "Requires Attention" || c.status === "Pending Review").length },
            { value: "Requires Attention", label: "Requires Attention", count: data.compliance.filter((c) => c.status === "Requires Attention").length },
            { value: "Pending Review", label: "Pending Review", count: data.compliance.filter((c) => c.status === "Pending Review").length },
            { value: "Reviewed", label: "Reviewed", count: data.compliance.filter((c) => c.status === "Reviewed").length },
            { value: "Not Applicable", label: "Not Applicable" },
          ]} />
          <div className="w-56 pb-2"><Select aria-label="Filter by department" className="h-9 text-[13px]" value={dept} onChange={(e) => setDept(e.target.value)}><option value="">All departments</option>{depts.map((d) => <option key={d}>{d}</option>)}</Select></div>
          {category && <Button size="sm" variant="ghost" onClick={() => setCategory("")}>Clear category filter</Button>}
        </div>
        {items.length ? (
          <ul className="divide-y divide-line border-t border-line">
            {items.map((c) => (
              <li key={c.id}>
                <button onClick={() => { setSel(c.id); setNote(""); }} className="flex w-full flex-wrap items-center gap-3 px-5 py-3.5 text-left hover:bg-brand-50/30">
                  <div className="min-w-0 flex-1 basis-[300px]">
                    <div className="text-[13.5px] font-medium text-ink-900">{c.title}</div>
                    <div className="text-[12px] text-ink-500">{c.category} · {c.department} · Due {fmtDate(c.dueDate)}{c.reviewer ? ` · ${c.reviewer}` : " · Unassigned"}</div>
                  </div>
                  <SeverityBadge s={c.severity} />
                  <ReviewBadge status={c.status} />
                </button>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={<CheckCircle2 className="h-5 w-5" />} title="No pending compliance reviews" body="There are currently no outstanding review items in this workspace." />}
      </Card>

      <Drawer open={!!current} onClose={closeRecord} width="max-w-xl" title={current?.title ?? ""} description={current && <span className="flex flex-wrap gap-2 mt-1"><ReviewBadge status={current.status} /><SeverityBadge s={current.severity} /></span>}
        footer={current && canReview && (<>
          {current.status !== "Requires Attention" && current.status !== "Reviewed" && <Button variant="secondary" disabled={busy} onClick={() => save(() => actions.setComplianceStatus(current.id, "Requires Attention"), "Marked as requiring attention")}>Requires attention</Button>}
          {current.status !== "Reviewed" ? <Button icon={<CheckCircle2 className="h-4 w-4" />} disabled={busy} onClick={() => save(() => actions.setComplianceStatus(current.id, "Reviewed"), "Item marked as reviewed")}>Mark as reviewed</Button>
            : <Button variant="secondary" disabled={busy} onClick={() => save(() => actions.setComplianceStatus(current.id, "Pending Review"), "Item reopened")}>Reopen</Button>}
        </>)}>
        {current && (
          <div className="space-y-6">
            <p className="text-[13.5px] text-ink-700 leading-6">{current.detail}</p>
            <dl className="grid grid-cols-2 gap-3 text-[13px]">
              {[["Category", current.category], ["Department", current.department], ["Due date", fmtDate(current.dueDate)], ["Item ID", current.id]].map(([k, v]) => <div key={k}><dt className="text-ink-500">{k}</dt><dd className="text-ink-900">{v}</dd></div>)}
            </dl>
            {asset && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line px-4 py-3">
                <div className="min-w-0"><div className="text-[12px] text-ink-500">Associated asset</div><div className="text-[13.5px] font-medium text-ink-900 truncate">{asset.name} <span className="text-ink-500 tabular">· {asset.id}</span></div></div>
                <Button size="sm" variant="secondary" icon={<ExternalLink className="h-3.5 w-3.5" />} href={asset.category === "Infrastructure" ? `/infrastructure/${asset.id}` : `/assets/${asset.id}`}>Inspect asset</Button>
              </div>
            )}
            {current.grantId && <Link href={`/grants/${current.grantId}`} className="inline-block text-[13px] font-medium text-brand-600 hover:underline">Open associated grant</Link>}
            <Field label="Reviewer" htmlFor="c-rev">
              <div className="flex gap-2">
                <Select id="c-rev" disabled={!canReview || busy} value={state.live ? current.reviewerId ?? "" : current.reviewer ?? ""} onChange={(e) => {
                  const id = e.target.value;
                  if (id) void save(() => actions.assignReviewer(current.id, id), "Reviewer assigned");
                }}>
                  <option value="" disabled>{current.reviewerId ? "Unassigned" : current.reviewer ?? "Unassigned"}</option>
                  {state.live && current.reviewerId && !reviewers.some(r => r.id === current.reviewerId) && <option value={current.reviewerId}>{current.reviewer}</option>}
                  {reviewers.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </Select>
                {canReview && <Button variant="secondary" disabled={busy} icon={<UserCheck className="h-4 w-4" />} onClick={() => save(() => actions.assignReviewer(current.id, state.live ? user.id : `${user.firstName} ${user.lastName}`), "Assigned to you")}>Me</Button>}
              </div>
            </Field>
            <section>
              <h3 className="text-[13.5px] font-semibold mb-2">Review notes</h3>
              <ul className="space-y-2.5">
                {current.notes.map((n, i) => <li key={i} className="rounded-xl bg-canvas px-3.5 py-2.5"><div className="text-[13px] text-ink-900">{n.text}</div><div className="text-[12px] text-ink-500 mt-0.5">{n.user} · {fmtDateTime(n.date)}</div></li>)}
                {!current.notes.length && <li className="text-[13px] text-ink-500">No notes yet.</li>}
              </ul>
              {canReview ? (
                <div className="mt-3 space-y-2">
                  <Textarea aria-label="Add a review note" maxLength={2000} disabled={busy} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Document evidence reviewed, conclusions or follow-up." />
                  <Button size="sm" variant="secondary" icon={<MessageSquarePlus className="h-4 w-4" />} disabled={busy || note.trim().length < 3} onClick={() => save(() => actions.addComplianceNote(current.id, note.trim()), "Note added", () => setNote(""))}>Add note</Button>
                </div>
              ) : <div className="mt-3"><Alert tone="blue">Your role has read-only access to compliance items.</Alert></div>}
            </section>
            <p className={cn("text-[12px] text-ink-500")}>Review statuses track workflow; final determinations rest with your finance team and auditor.</p>
          </div>
        )}
      </Drawer>
    </div>
  );
}
