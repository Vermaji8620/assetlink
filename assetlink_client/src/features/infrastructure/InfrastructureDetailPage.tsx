"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { CheckCircle2, CircleAlert, ClipboardPlus, ExternalLink, FileText, Gauge, Target, CalendarClock, History } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Alert, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Modal, Progress, Textarea } from "@/components/ui";
import { ReviewBadge, useToast } from "@/components/feedback";
import { ComparisonBars, ConditionChart } from "@/components/charts";
import { useAssetRecord } from "@/hooks/useAssetRecord";
import { RecordNotFound } from "@/features/system/SystemPages";
import { infraStatus, intervalMonths } from "./infraUtils";
import { assetValues, grossCost } from "@/lib/depreciation";
import { latestPosted } from "@/lib/analytics";
import { cn, fmtDate, fmtUSD, monthIndex, todayISO } from "@/utils/format";

const schema = z.object({
  date: z.string().min(1, "Enter the assessment date"),
  score: z.coerce.number().min(0, "0–100").max(100, "0–100"),
  assessor: z.string().trim().min(2, "Enter who performed the assessment"),
  method: z.string().trim().min(2, "Describe the assessment method"),
  preservationSpend: z.coerce.number().min(0),
  estimatedPreservation: z.coerce.number().min(0),
  notes: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

export function InfrastructureDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, org, can, actions } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const record = useAssetRecord(id);
  const asset = record.asset;
  const operation = useRef<{ input: string; id: string } | null>(null);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  if (record.loading) return <p role="status">Loading infrastructure asset…</p>;
  if (record.error) return <Alert tone="red">{record.error}</Alert>;
  if (!asset || asset.category !== "Infrastructure") return <RecordNotFound kind="Infrastructure asset" back="/infrastructure" />;

  const today = data.registerAsOf ?? todayISO();
  const s = infraStatus(asset, data.assessments, today);
  const modified = asset.method === "Modified Approach";
  const v = assetValues(asset, data.registerAsOf ?? latestPosted(data));
  const target = asset.targetCondition;
  const gap = s.latest && target ? s.latest.score - target : undefined;

  const maxGap = s.list.reduce((m, x, i) => (i ? Math.max(m, monthIndex(x.date) - monthIndex(s.list[i - 1].date)) : m), 0);
  const eligibility = modified ? [
    { ok: true, label: "Asset inventory maintained in an asset management system", detail: `${asset.network} · ${asset.subsystem}` },
    { ok: s.list.length > 0 && maxGap <= 36 && !s.overdue, label: "Condition assessments performed at least every three years", detail: s.list.length ? `${s.list.length} assessments; longest interval ${maxGap || 0} months${s.overdue ? "; latest assessment is overdue" : ""}` : "No assessments recorded" },
    { ok: !!s.latest && !!target && s.latest.score >= target, label: "Assessed condition at or above the established level", detail: s.latest && target ? `Latest ${s.latest.score} vs. target ${target}` : "Target or assessment missing" },
    { ok: s.list.every((x) => x.estimatedPreservation > 0), label: "Annual estimate of the amount needed to preserve the asset", detail: s.latest ? `Latest estimate ${fmtUSD(s.latest.estimatedPreservation)}` : "—" },
  ] : [];

  const onSubmit = handleSubmit(async (f) => {
    const input = { assetId: asset.id, ...f, notes: f.notes ?? "" };
    const signature = JSON.stringify(input);
    if (operation.current?.input !== signature) operation.current = { input: signature, id: crypto.randomUUID() };
    try {
      await actions.addAssessment(input, operation.current.id);
      toast.success("Condition assessment recorded", "Score " + f.score + " saved to the assessment history.");
      setOpen(false);
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : "Could not save the assessment." });
    }
  });

  return (
    <div>
      <PageHeader title={asset.name} description={<span><span className="tabular">{asset.id}</span> · {asset.infraType} · {asset.network} / {asset.subsystem}</span>}
        meta={<>{modified ? <Badge tone="blue">GASB 34 modified approach</Badge> : <Badge>Depreciation approach</Badge>}<ReviewBadge status={s.review} /></>}
        actions={<>
          <Button variant="secondary" icon={<ExternalLink className="h-4 w-4" />} href={`/assets/${asset.id}`}>Full asset record</Button>
          {can("infrastructure:assess") && asset.status !== "Disposed" && asset.status !== "Draft" && <Button icon={<ClipboardPlus className="h-4 w-4" />} onClick={() => { operation.current = null; reset({ date: today, score: s.latest?.score ?? 75, assessor: "", method: s.latest?.method ?? "", preservationSpend: 0, estimatedPreservation: s.latest?.estimatedPreservation ?? 0, notes: "" }); setOpen(true); }}>Add Assessment</Button>}
        </>} />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Current Assessed Condition" value={s.latest ? `${s.latest.score} / 100` : "—"} sub={s.latest ? `${s.latest.rating} · ${fmtDate(s.latest.date)}` : "No assessment recorded"} icon={<Gauge className="h-4 w-4" />} />
        <StatCard label="Established Target Condition" value={target ?? "—"} sub={gap !== undefined ? `${gap >= 0 ? "+" : ""}${gap} points vs. target` : modified ? "Set a target in the asset record" : "Not required (depreciated)"} icon={<Target className="h-4 w-4" />} tone={gap !== undefined && gap < 0 ? "red" : "sky"} />
        <StatCard label="Next Assessment Due" value={s.nextDue ? fmtDate(s.nextDue) : "—"} sub={s.overdue ? "Overdue" : s.dueSoon ? "Due within 6 months" : `Every ${intervalMonths(asset) / 12 === 1 ? "year" : `${intervalMonths(asset) / 12} years`}`} icon={<CalendarClock className="h-4 w-4" />} tone={s.overdue ? "red" : s.dueSoon ? "amber" : "neutral"} />
        <StatCard label={modified ? "Carrying Value (not depreciated)" : "Net Book Value"} value={fmtUSD(v.nbv)} sub={modified ? `Historical cost ${fmtUSD(grossCost(asset))}` : `${fmtUSD(v.accumulated)} accumulated depreciation`} icon={<History className="h-4 w-4" />} tone="neutral" />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Assessed vs. Target Condition" description="Condition index over time (0–100). Dashed line marks the established target." />
          <div className="px-3 pb-4 pt-2">
            {s.list.length ? <ConditionChart data={s.list.map((x) => ({ date: x.date, score: x.score }))} target={target} /> : <EmptyState title="No assessments yet" body="Add the first condition assessment to start tracking against the target level." />}
          </div>
          {s.latest && target && (
            <div className="px-5 pb-5">
              <div className="flex items-center justify-between text-[12.5px] text-ink-500 mb-1.5"><span>Latest assessed condition</span><span className="tabular">{s.latest.score} of 100 · target {target}</span></div>
              <div className="relative">
                <Progress value={s.latest.score} tone={s.latest.score >= target ? "blue" : "red"} label="Latest assessed condition" />
                <span className="absolute -top-1 h-4 w-0.5 bg-warning-600" style={{ left: `${target}%` }} aria-hidden />
              </div>
            </div>
          )}
        </Card>
        <Card>
          <CardHeader title={modified ? "Modified Approach Eligibility" : "Accounting Approach"} description="Automated review — confirm with your auditor" />
          <div className="px-5 pb-5 pt-4">
            {modified ? (
              <ul className="space-y-3.5">
                {eligibility.map((e) => (
                  <li key={e.label} className="flex gap-3">
                    {e.ok ? <CheckCircle2 className="h-5 w-5 shrink-0 text-success-600" aria-label="Met" /> : <CircleAlert className="h-5 w-5 shrink-0 text-warning-600" aria-label="Needs review" />}
                    <div><div className="text-[13.5px] font-medium text-ink-900">{e.label}</div><div className="text-[12.5px] text-ink-500">{e.detail}</div></div>
                  </li>
                ))}
                <li className="pt-2 text-[12.5px] text-ink-500 border-t border-line">Under the modified approach, infrastructure is not depreciated; expenditures that preserve the asset are expensed, and required supplementary information reports assessed condition and estimated vs. actual preservation spending.</li>
              </ul>
            ) : (
              <div className="space-y-3 text-[13.5px] text-ink-700">
                <p>This asset is depreciated using {asset.method.toLowerCase()} over {asset.usefulLifeYears} years. Condition assessments are recorded for asset management but do not change the accounting treatment.</p>
                {org.framework === "GASB 34" && <Alert tone="blue">An eligible network could elect the modified approach if the government meets the asset management and condition requirements. Consult your auditor before changing the approach.</Alert>}
              </div>
            )}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3 mt-6">
        <Card className="xl:col-span-2">
          <CardHeader title="Assessment History" description="Previous condition assessments and preservation expenditures" />
          <div className="relative overflow-x-auto mt-3">
            <table className="w-full">
              <thead><tr><th className="th">Date</th><th className="th text-right">Score</th><th className="th">Rating</th><th className="th">Assessor / Method</th><th className="th text-right">Actual spend</th><th className="th text-right">Est. need</th></tr></thead>
              <tbody>
                {[...s.list].reverse().map((x) => (
                  <tr key={x.id}>
                    <td className="td font-medium text-ink-900">{fmtDate(x.date)}</td>
                    <td className={cn("td text-right tabular font-medium", target && x.score < target ? "text-danger-700" : "text-ink-900")}>{x.score}</td>
                    <td className="td">{x.rating}</td>
                    <td className="td whitespace-normal min-w-[200px] max-w-[300px]"><div>{x.assessor}</div><div className="text-[12px] text-ink-500">{x.method}</div>{x.notes && <div className="text-[12px] text-ink-500 mt-0.5">{x.notes}</div>}</td>
                    <td className="td text-right tabular">{fmtUSD(x.preservationSpend)}</td>
                    <td className="td text-right tabular">{fmtUSD(x.estimatedPreservation)}</td>
                  </tr>
                ))}
                {!s.list.length && <tr><td className="td text-center text-ink-500" colSpan={6}>No assessments recorded.</td></tr>}
              </tbody>
            </table>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Preservation Expenditure" description="Actual vs. estimated per assessment period" />
            <div className="px-3 pb-4 pt-2">{s.list.length ? <ComparisonBars data={s.list.map((x) => ({ name: x.date.slice(0, 4), a: x.preservationSpend, b: x.estimatedPreservation }))} aLabel="Actual" bLabel="Estimated" height={200} /> : <p className="px-2 py-6 text-[13px] text-ink-500">No data yet.</p>}</div>
          </Card>
          <Card>
            <CardHeader title="Supporting Documentation" actions={<Link href={`/assets/${asset.id}`} className="text-[13px] font-medium text-brand-600 hover:underline">Manage</Link>} />
            <ul className="px-5 pb-5 pt-3 space-y-2">
              {asset.documents.map((d) => <li key={d.id} className="flex items-center gap-2 text-[13px]"><FileText className="h-4 w-4 text-brand-500" /><span className="truncate">{d.name}</span><span className="ml-auto text-[12px] text-ink-500">{d.kind}</span></li>)}
              {!asset.documents.length && <li className="text-[13px] text-ink-500">No documents attached.</li>}
            </ul>
          </Card>
        </div>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add Condition Assessment" description={`${asset.name} · ${modified && target ? `Target condition ${target}` : "Condition tracking"}`}
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button loading={isSubmitting} onClick={onSubmit}>Save assessment</Button></>}>
        <form className="grid gap-4 sm:grid-cols-2" onSubmit={onSubmit} noValidate>
          {errors.root?.message && <div className="sm:col-span-2"><Alert tone="red">{errors.root.message}</Alert></div>}
          <Field label="Assessment date" htmlFor="ca-date" error={errors.date?.message} required><Input id="ca-date" type="date" min={asset.acquisitionDate} max={today} invalid={!!errors.date} {...register("date")} /></Field>
          <Field label="Condition score (0–100)" htmlFor="ca-score" error={errors.score?.message} required><Input id="ca-score" type="number" min={0} max={100} invalid={!!errors.score} {...register("score")} /></Field>
          <Field label="Assessor" htmlFor="ca-assessor" error={errors.assessor?.message} required className="sm:col-span-2"><Input id="ca-assessor" placeholder="Firm or staff engineer" invalid={!!errors.assessor} {...register("assessor")} /></Field>
          <Field label="Assessment method" htmlFor="ca-method" error={errors.method?.message} required className="sm:col-span-2"><Input id="ca-method" placeholder="e.g., Pavement Condition Index (PCI) survey" invalid={!!errors.method} {...register("method")} /></Field>
          <Field label="Actual preservation expenditure" htmlFor="ca-spend"><Input id="ca-spend" prefix="$" type="number" min={0} {...register("preservationSpend")} /></Field>
          <Field label="Estimated preservation needed" htmlFor="ca-est"><Input id="ca-est" prefix="$" type="number" min={0} {...register("estimatedPreservation")} /></Field>
          <Field label="Notes" htmlFor="ca-notes" className="sm:col-span-2"><Textarea id="ca-notes" {...register("notes")} /></Field>
        </form>
      </Modal>
    </div>
  );
}
