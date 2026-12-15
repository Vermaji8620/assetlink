"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CheckCircle2, CircleAlert, Search } from "@/components/icons";
import { previewDepreciation, useApp, type RunResult } from "@/context/AppStore";
import { Alert, Badge, Button, Checkbox, Input, Modal } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { isDepreciable, onBooks } from "@/lib/depreciation";
import { latestPosted, openPeriod } from "@/lib/analytics";
import { request, LATENCY } from "@/services/mockApi";
import { addMonthsEnd, cn, fmtUSD, monthLabel } from "@/utils/format";

const STEPS = ["Period", "Scope", "Review", "Validation", "Confirm", "Results"];

export function RunDepreciationWizard({ open, onClose, preselect }: { open: boolean; onClose: () => void; preselect?: string }) {
  const { data, org, actions } = useApp();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const posted = latestPosted(data);
  const periods = useMemo(() => [openPeriod(data), posted, addMonthsEnd(posted, -1)], [data, posted]);
  const [period, setPeriod] = useState(periods[0]);
  const [scope, setScope] = useState<"all" | "departments" | "assets">(preselect ? "assets" : "all");
  const [depts, setDepts] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>(preselect ? [preselect] : []);
  const [q, setQ] = useState("");
  const [ack, setAck] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunResult | null>(null);

  useEffect(() => {
    if (open) { setStep(0); setPeriod(openPeriod(data)); setScope(preselect ? "assets" : "all"); setDepts([]); setPicked(preselect ? [preselect] : []); setAck(false); setResult(null); setQ(""); }
  }, [open, preselect]); // eslint-disable-line react-hooks/exhaustive-deps

  const candidates = data.assets.filter((a) => a.status !== "Disposed" && a.status !== "Draft" && onBooks(a, period));
  const ids = scope === "all" ? candidates.map((a) => a.id) : scope === "departments" ? candidates.filter((a) => depts.includes(a.department)).map((a) => a.id) : picked;
  const preview = useMemo(() => previewDepreciation(data, period, ids), [data, period, ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const invalid = preview.skipped.filter((s) => s.reason.startsWith("Missing"));
  const info = preview.skipped.filter((s) => !s.reason.startsWith("Missing"));

  const canNext = step === 1 ? ids.length > 0 : step === 4 ? ack && preview.processed.length > 0 : true;
  const run = async () => {
    setRunning(true);
    const res = await request(() => actions.runDepreciation(period, ids, scope === "all" ? "All departments" : scope === "departments" ? depts.join(", ") : `${ids.length} selected assets`), LATENCY.slow);
    setResult(res);
    setRunning(false);
    setStep(5);
    toast.success("Depreciation run completed", `${fmtUSD(res.amount, true)} posted for ${monthLabel(period)}.`);
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" title="Run Depreciation" description={`${org.name} · Latest posted period: ${monthLabel(posted)}`}
      footer={step < 5 ? (
        <>
          <Button variant="ghost" onClick={step === 0 ? onClose : () => setStep((s) => s - 1)}>{step === 0 ? "Cancel" : "Back"}</Button>
          {step < 4 && <Button disabled={!canNext} onClick={() => setStep((s) => s + 1)}>Continue</Button>}
          {step === 4 && <Button disabled={!canNext} loading={running} onClick={run}>Post depreciation</Button>}
        </>
      ) : <><Button variant="secondary" href="/depreciation/schedules" onClick={onClose}>View schedules</Button><Button onClick={onClose}>Done</Button></>}>
      <ol className="mb-6 flex items-center gap-1.5" aria-label="Run depreciation steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex flex-1 flex-col gap-1.5" aria-current={i === step ? "step" : undefined}>
            <span className={cn("h-1 rounded-full", i <= step ? "bg-brand-500" : "bg-line")} />
            <span className={cn("text-[12px] font-medium hidden sm:block", i === step ? "text-brand-600" : i < step ? "text-ink-700" : "text-ink-400")}>{i + 1}. {s}</span>
          </li>
        ))}
      </ol>

      {step === 0 && (
        <div className="space-y-4">
          <h3 className="text-[15px] font-semibold">Select fiscal period</h3>
          <div className="grid gap-2">
            {periods.map((p, i) => (
              <label key={p} className={cn("flex cursor-pointer items-center gap-3 rounded-xl border px-4 py-3", period === p ? "border-brand-400 bg-brand-50/50 ring-1 ring-brand-400" : "border-line hover:border-line-strong")}>
                <input type="radio" name="period" className="accent-brand-500" checked={period === p} onChange={() => setPeriod(p)} />
                <span className="flex-1"><span className="block text-[14px] font-medium">{monthLabel(p)}</span><span className="block text-[12.5px] text-ink-500">{i === 0 ? "Open period — next period to post" : "Posted period — catches up assets that are behind"}</span></span>
                {i === 0 && <Badge tone="blue">Open</Badge>}
              </label>
            ))}
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <h3 className="text-[15px] font-semibold">Select assets or departments</h3>
          <div className="grid sm:grid-cols-3 gap-2">
            {([["all", "All assets", `${candidates.length} on books`], ["departments", "By department", `${org.departments.length} departments`], ["assets", "Specific assets", `${picked.length} selected`]] as const).map(([v, l, d]) => (
              <label key={v} className={cn("cursor-pointer rounded-xl border px-4 py-3", scope === v ? "border-brand-400 bg-brand-50/50 ring-1 ring-brand-400" : "border-line")}>
                <input type="radio" className="sr-only" name="scope" checked={scope === v} onChange={() => setScope(v)} />
                <span className="block text-[14px] font-medium">{l}</span><span className="block text-[12.5px] text-ink-500">{d}</span>
              </label>
            ))}
          </div>
          {scope === "departments" && (
            <div className="grid sm:grid-cols-2 gap-2.5 rounded-xl border border-line p-4">
              {org.departments.map((d) => <Checkbox key={d} label={`${d} (${candidates.filter((a) => a.department === d).length})`} checked={depts.includes(d)} onChange={(x) => setDepts((c) => (x ? [...c, d] : c.filter((y) => y !== d)))} />)}
            </div>
          )}
          {scope === "assets" && (
            <div className="rounded-xl border border-line">
              <div className="relative border-b border-line p-2"><Search className="absolute left-5 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" /><Input aria-label="Filter assets" placeholder="Filter assets…" className="pl-9 h-9" value={q} onChange={(e) => setQ(e.target.value)} /></div>
              <div className="max-h-64 relative overflow-y-auto p-3 space-y-2">
                {candidates.filter((a) => isDepreciable(a.method) && (!q || `${a.name} ${a.id}`.toLowerCase().includes(q.toLowerCase()))).map((a) => (
                  <Checkbox key={a.id} label={<span>{a.name} <span className="text-ink-500 tabular">· {a.id}</span></span>} checked={picked.includes(a.id)} onChange={(x) => setPicked((c) => (x ? [...c, a.id] : c.filter((y) => y !== a.id)))} />
                ))}
              </div>
            </div>
          )}
          {ids.length === 0 && <p className="text-[13px] text-warning-700">Select at least one {scope === "departments" ? "department" : "asset"} to continue.</p>}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="flex items-end justify-between"><h3 className="text-[15px] font-semibold">Review estimated depreciation</h3><div className="text-right"><div className="text-[12px] text-ink-500">Estimated total · {monthLabel(period)}</div><div className="text-[20px] font-semibold tabular">{fmtUSD(preview.amount, true)}</div></div></div>
          <div className="table-scroll max-h-72 rounded-xl border border-line" role="region" aria-label="Estimated depreciation by asset" tabIndex={0}>
            <table className="w-full"><thead><tr><th className="th">Asset</th><th className="th text-right">Estimated depreciation</th></tr></thead>
              <tbody>{preview.processed.map((p) => <tr key={p.id}><td className="td"><span className="text-ink-900">{p.name}</span> <span className="text-ink-500 tabular text-[12px]">{p.id}</span></td><td className="td text-right tabular">{fmtUSD(p.amount, true)}</td></tr>)}
                {!preview.processed.length && <tr><td colSpan={2} className="td text-center text-ink-500">No assets eligible for this period.</td></tr>}</tbody>
            </table>
          </div>
          <p className="text-[12.5px] text-ink-500">{preview.processed.length} assets will be posted. Amounts include catch-up for any months not yet posted.</p>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <h3 className="text-[15px] font-semibold">Identify missing or invalid configurations</h3>
          {invalid.length ? (
            <Alert tone="amber" title={`${invalid.length} asset${invalid.length > 1 ? "s" : ""} can’t be calculated`}>These assets will be skipped. Fix their configuration and run again.</Alert>
          ) : <Alert tone="green" title="No configuration issues found" icon={<CheckCircle2 className="h-4 w-4" />}>Every selected depreciable asset has a method, useful life and cost.</Alert>}
          {invalid.length > 0 && (
            <ul className="divide-y divide-line rounded-xl border border-line">
              {invalid.map((s) => <li key={s.id} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px]"><CircleAlert className="h-4 w-4 text-warning-600" /><span className="flex-1">{s.name} <span className="text-ink-500 text-[12px]">{s.id}</span></span><span className="text-warning-700 text-[12.5px]">{s.reason}</span><Link href={`/assets/${s.id}/edit`} onClick={onClose} className="text-[12.5px] font-medium text-brand-600 hover:underline">Fix</Link></li>)}
            </ul>
          )}
          {info.length > 0 && (
            <details className="rounded-xl border border-line px-4 py-3 text-[13px]">
              <summary className="cursor-pointer font-medium text-ink-700">{info.length} assets excluded by design (not depreciated, fully depreciated or already posted)</summary>
              <ul className="mt-2 space-y-1 text-ink-500">{info.map((s) => <li key={s.id}>{s.name} — {s.reason}</li>)}</ul>
            </details>
          )}
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <h3 className="text-[15px] font-semibold">Confirm depreciation run</h3>
          <dl className="grid sm:grid-cols-2 gap-3">
            {[["Period", monthLabel(period)], ["Scope", scope === "all" ? "All departments" : scope === "departments" ? depts.join(", ") : `${ids.length} selected assets`], ["Assets to post", String(preview.processed.length)], ["Assets skipped", String(preview.skipped.length)]].map(([k, v]) => (
              <div key={k} className="rounded-xl bg-canvas px-4 py-3"><dt className="text-[12px] text-ink-500">{k}</dt><dd className="text-[14px] font-medium">{v}</dd></div>
            ))}
            <div className="rounded-xl bg-brand-50 px-4 py-3 sm:col-span-2"><dt className="text-[12px] text-brand-700">Total depreciation to post</dt><dd className="text-[22px] font-semibold tabular text-brand-800">{fmtUSD(preview.amount, true)}</dd></div>
          </dl>
          <Checkbox checked={ack} onChange={setAck} label="I confirm these entries should be posted. This updates accumulated depreciation, net book values, dashboards and reports." />
        </div>
      )}

      {step === 5 && result && (
        <div className="space-y-5 text-center py-2">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-success-50 text-success-600"><CheckCircle2 className="h-6 w-6" /></div>
          <div><h3 className="text-[18px] font-semibold">Depreciation posted for {monthLabel(result.periodEnd)}</h3><p className="text-[13.5px] text-ink-500">Accumulated depreciation, net book values, dashboard analytics and reports are updated.</p></div>
          <div className="grid sm:grid-cols-3 gap-3 text-left">
            <div className="rounded-xl bg-canvas px-4 py-3"><div className="text-[12px] text-ink-500">Amount posted</div><div className="text-[17px] font-semibold tabular">{fmtUSD(result.amount, true)}</div></div>
            <div className="rounded-xl bg-canvas px-4 py-3"><div className="text-[12px] text-ink-500">Assets processed</div><div className="text-[17px] font-semibold tabular">{result.processed.length}</div></div>
            <div className="rounded-xl bg-canvas px-4 py-3"><div className="text-[12px] text-ink-500">Skipped</div><div className="text-[17px] font-semibold tabular">{result.skipped.length}</div></div>
          </div>
          {result.processed.length <= 6 && (
            <ul className="text-left text-[13px] divide-y divide-line rounded-xl border border-line">{result.processed.map((p) => <li key={p.id} className="flex justify-between px-4 py-2"><Link href={`/assets/${p.id}`} onClick={onClose} className="text-brand-600 hover:underline">{p.name}</Link><span className="tabular">{fmtUSD(p.amount, true)}</span></li>)}</ul>
          )}
        </div>
      )}
    </Modal>
  );
}
