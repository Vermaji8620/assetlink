"use client";

import { useMemo, useState } from "react";
import { RotateCcw } from "@/components/icons";
import { Button, Card, CardHeader, Field, Input, Select } from "@/components/ui";
import { NbvLineChart } from "@/components/charts";
import { calculatorSchedule } from "@/lib/depreciation";
import { cn, fmtUSD } from "@/utils/format";

type M = "Straight-Line" | "Declining Balance" | "Units of Production";
const DEFAULTS = { cost: 100000, salvage: 10000, life: 10, method: "Straight-Line" as M, rate: 2, totalUnits: 50000 };

/** Interactive calculator. Defaults reproduce the documented example: $100,000 cost, $10,000 salvage, 10 years → $9,000/yr. */
export function DepreciationCalculator() {
  const [v, setV] = useState(DEFAULTS);
  const [units, setUnits] = useState<number[]>(Array(10).fill(5000));
  const life = Math.max(1, Math.min(50, Math.round(v.life) || 1));
  const err = {
    cost: !(v.cost > 0) ? "Enter a cost greater than $0" : undefined,
    salvage: v.salvage < 0 ? "Can’t be negative" : v.salvage >= v.cost ? "Must be less than cost" : undefined,
    life: !(v.life >= 1 && v.life <= 50) ? "Enter 1–50 years" : undefined,
  };
  const ok = !err.cost && !err.salvage && !err.life;
  const unitsPerYear = Array.from({ length: life }, (_, i) => units[i] ?? 0);
  const rows = useMemo(() => (ok ? calculatorSchedule({ ...v, life, unitsPerYear }) : []), [v, life, unitsPerYear.join(","), ok]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = <K extends keyof typeof v>(k: K, x: (typeof v)[K]) => setV((s) => ({ ...s, [k]: x }));
  const unitsTotal = unitsPerYear.reduce((s, x) => s + x, 0);

  return (
    <Card>
      <CardHeader title="Depreciation Calculator" description="Modify the inputs to see the annual schedule and declining net book value instantly."
        actions={<Button size="sm" variant="ghost" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => { setV(DEFAULTS); setUnits(Array(10).fill(5000)); }}>Reset example</Button>} />
      <div className="grid gap-6 p-5 lg:grid-cols-[300px_minmax(0,1fr)]">
        <div className="space-y-4">
          <Field label="Acquisition cost" htmlFor="c-cost" error={err.cost}><Input id="c-cost" prefix="$" type="number" min={0} value={v.cost} invalid={!!err.cost} onChange={(e) => set("cost", Number(e.target.value))} /></Field>
          <Field label="Salvage value" htmlFor="c-salvage" error={err.salvage}><Input id="c-salvage" prefix="$" type="number" min={0} value={v.salvage} invalid={!!err.salvage} onChange={(e) => set("salvage", Number(e.target.value))} /></Field>
          <Field label="Useful life (years)" htmlFor="c-life" error={err.life}><Input id="c-life" type="number" min={1} max={50} value={v.life} invalid={!!err.life} onChange={(e) => set("life", Number(e.target.value))} /></Field>
          <Field label="Method" htmlFor="c-method"><Select id="c-method" value={v.method} onChange={(e) => set("method", e.target.value as M)}><option>Straight-Line</option><option>Declining Balance</option><option>Units of Production</option></Select></Field>
          {v.method === "Declining Balance" && <Field label="Rate" htmlFor="c-rate"><Select id="c-rate" value={v.rate} onChange={(e) => set("rate", Number(e.target.value))}><option value={2}>200% (double declining)</option><option value={1.5}>150%</option></Select></Field>}
          {v.method === "Units of Production" && (
            <>
              <Field label="Estimated lifetime units" htmlFor="c-units"><Input id="c-units" type="number" min={1} value={v.totalUnits} onChange={(e) => set("totalUnits", Number(e.target.value))} /></Field>
              <div>
                <span className="label">Actual units by year</span>
                <div className="grid grid-cols-3 gap-2">{unitsPerYear.map((u, i) => <Input key={i} aria-label={`Units in year ${i + 1}`} type="number" min={0} className="h-9 text-[13px]" value={u} onChange={(e) => setUnits((x) => { const n = [...x]; n[i] = Number(e.target.value); return n; })} />)}</div>
                <p className={cn("mt-1.5 text-[12px]", unitsTotal > v.totalUnits ? "text-warning-700" : "text-ink-500")}>{unitsTotal.toLocaleString()} of {v.totalUnits.toLocaleString()} units{unitsTotal > v.totalUnits ? " — depreciation stops at salvage value" : ""}</p>
              </div>
            </>
          )}
          {ok && (
            <div className="rounded-xl bg-brand-50 p-4">
              <div className="text-[12px] text-brand-700">{v.method === "Straight-Line" ? "Annual depreciation" : "First-year depreciation"}</div>
              <div className="text-[22px] font-semibold tabular text-brand-800">{fmtUSD(rows[0]?.depreciation ?? 0)}</div>
              {rows.length >= 3 && <div className="mt-2 text-[12.5px] text-brand-800">After 3 complete years: accumulated <b className="tabular">{fmtUSD(rows[2].accumulated)}</b> · net book value <b className="tabular">{fmtUSD(rows[2].ending)}</b></div>}
            </div>
          )}
        </div>
        <div className="min-w-0 space-y-4">
          {ok ? (
            <>
              <div className="rounded-xl border border-line p-3"><NbvLineChart data={[{ label: "Start", ending: v.cost, accumulated: 0 }, ...rows.map((r) => ({ label: `Yr ${r.year}`, ending: r.ending, accumulated: r.accumulated }))]} height={220} /></div>
              <div className="table-scroll max-h-[300px] rounded-xl border border-line" role="region" aria-label="Projected depreciation schedule" tabIndex={0}>
                <table className="w-full">
                  <thead><tr><th className="th">Year</th><th className="th text-right">Beginning NBV</th><th className="th text-right">Depreciation</th><th className="th text-right">Accumulated</th><th className="th text-right">Ending NBV</th></tr></thead>
                  <tbody>{rows.map((r) => <tr key={r.year} className={cn(r.year === 3 && "bg-brand-50/50")}><td className="td">{r.year}</td><td className="td text-right tabular">{fmtUSD(r.beginning)}</td><td className="td text-right tabular">{fmtUSD(r.depreciation)}</td><td className="td text-right tabular">{fmtUSD(r.accumulated)}</td><td className="td text-right tabular font-medium text-ink-900">{fmtUSD(r.ending)}</td></tr>)}</tbody>
                </table>
              </div>
              <p className="text-[12px] text-ink-500">Carrying value never falls below salvage value or zero.</p>
            </>
          ) : <div className="grid h-full place-items-center rounded-xl border border-dashed border-line-strong p-10 text-[13.5px] text-ink-500">Correct the highlighted inputs to see the schedule.</div>}
        </div>
      </div>
    </Card>
  );
}
