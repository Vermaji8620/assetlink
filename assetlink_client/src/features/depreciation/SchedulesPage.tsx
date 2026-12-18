"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CalendarRange, Download, Play } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { useReporting } from "@/hooks/useMetrics";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Select } from "@/components/ui";
import { MonthlyBarChart } from "@/components/charts";
import { useToast } from "@/components/feedback";
import { annualSchedule, assetValues, isDepreciable, onBooks } from "@/lib/depreciation";
import { depreciationByMonth } from "@/lib/analytics";
import { downloadCSV } from "@/utils/export";
import { fmtDate, fmtDateTime, fmtUSD, monthLabel } from "@/utils/format";

export function SchedulesPage() {
  const { data, org, can, fiscalYear, actions } = useApp();
  const r = useReporting();
  const toast = useToast();
  const depAssets = data.assets.filter((a) => onBooks(a, r.asOf) && isDepreciable(a.method) && a.usefulLifeYears);
  const [assetId, setAssetId] = useState(depAssets[0]?.id ?? "");
  const asset = depAssets.find((a) => a.id === assetId) ?? depAssets[0];
  const balance = asset ? assetValues(asset, r.asOf) : null;
  const schedule = useMemo(() => (asset ? annualSchedule(asset, org.fiscalYearStartMonth) : []), [asset, org.fiscalYearStartMonth]);
  const monthly = useMemo(() => depreciationByMonth(data, fiscalYear), [data, fiscalYear]);
  const runs = data.runs.filter(run => run.periodEnd >= r.start && run.periodEnd <= r.asOf).sort((a, b) => b.periodEnd.localeCompare(a.periodEnd));

  return (
    <div className="space-y-6">
      <PageHeader title="Depreciation Schedules" scene="tower" description="Posted depreciation runs, monthly expense and asset-level schedules."
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} disabled={!runs.length} onClick={() => {
            downloadCSV(`AssetLink_Depreciation_Runs_${org.shortName}_FY${fiscalYear}.csv`, ["Run ID", "Period End", "Run At", "Run By", "Assets", "Amount", "Scope"], runs.map((x) => [x.id, x.periodEnd, x.runAt, x.runBy, x.assetCount, x.amount.toFixed(2), x.scope]));
            actions.logExport("Depreciation", "Exported depreciation run history (CSV)"); toast.success("Run history exported");
          }}>Export runs</Button>
          {can("depreciation:run") && <Button icon={<Play className="h-4 w-4" />} href="/depreciation?run=1">Run Depreciation</Button>}
        </>} />

      <Card>
        <CardHeader title={`Monthly Depreciation · ${r.fyLabel}`} description="Posted periods vs. projected open periods" />
        <div className="px-3 pb-4 pt-2"><MonthlyBarChart data={monthly} /></div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Depreciation Runs" description={`${runs.length} runs · ${r.fyLabel}`} />
          {runs.length ? (
            <div className="table-scroll mt-3 max-h-[460px]" role="region" aria-label="Depreciation runs" tabIndex={0}>
              <table className="w-full">
                <thead><tr><th className="th">Period</th><th className="th">Posted</th><th className="th text-right">Assets</th><th className="th text-right">Amount</th></tr></thead>
                <tbody>{runs.map((x) => (
                  <tr key={x.id}>
                    <td className="td"><div className="font-medium text-ink-900">{monthLabel(x.periodEnd)}</div><div className="text-[12px] text-ink-500">{x.scope}</div></td>
                    <td className="td"><div>{fmtDateTime(x.runAt)}</div><div className="text-[12px] text-ink-500">{x.runBy}</div></td>
                    <td className="td text-right tabular">{x.assetCount}</td>
                    <td className="td text-right tabular font-medium text-ink-900">{fmtUSD(x.amount, true)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <EmptyState icon={<CalendarRange className="h-5 w-5" />} title="No depreciation runs this period" body="Choose another fiscal year to see its posted runs." action={can("depreciation:run") ? <Button href="/depreciation?run=1">Run Depreciation</Button> : undefined} />}
        </Card>

        <Card>
          <CardHeader title="Asset Depreciation Schedule" description="Annual schedule by fiscal year" />
          <div className="px-5 pt-4">
            <Field label="Asset" htmlFor="sched-asset">
              <Select id="sched-asset" value={asset?.id ?? ""} onChange={(e) => setAssetId(e.target.value)}>
                {depAssets.map((a) => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
              </Select>
            </Field>
            {balance && <p className="mt-2 text-[13px] font-medium">As of {fmtDate(r.asOf)} · Accumulated depreciation {fmtUSD(balance.accumulated, true)} · Net book value {fmtUSD(balance.nbv, true)}</p>}
            {asset && <p className="mt-2 text-[12.5px] text-ink-500">{asset.method} · {asset.usefulLifeYears} years · Posted through {fmtDate(asset.depreciatedThrough)} · <Link href={`/assets/${asset.id}`} className="text-brand-600 hover:underline">Open asset</Link></p>}
          </div>
          <div className="table-scroll mt-4 max-h-[360px]" role="region" aria-label="Asset depreciation schedule" tabIndex={0}>
            <table className="w-full">
              <thead><tr><th className="th">Fiscal year end</th><th className="th text-right">Depreciation</th><th className="th text-right">Accumulated</th><th className="th text-right">Ending NBV</th><th className="th">Status</th></tr></thead>
              <tbody>{schedule.map((s) => (
                <tr key={s.label}><td className="td font-medium text-ink-900">{s.label} · {fmtDate(s.periodEnd)}</td><td className="td text-right tabular">{fmtUSD(s.depreciation, true)}</td><td className="td text-right tabular">{fmtUSD(s.accumulated, true)}</td><td className="td text-right tabular">{fmtUSD(s.ending, true)}</td><td className="td">{s.posted ? <Badge tone="green">Posted</Badge> : <Badge>Projected</Badge>}</td></tr>
              ))}</tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
