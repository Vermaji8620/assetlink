"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { Calculator, CalendarRange, Download, Hourglass, Layers, Play, TrendingDown, Wallet } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { useAssetRows, useReporting, type AssetRow } from "@/hooks/useMetrics";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Badge, Button, Card, EmptyState, Tabs } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { useToast } from "@/components/feedback";
import { RunDepreciationWizard } from "./RunDepreciationWizard";
import { DepreciationCalculator } from "./DepreciationCalculator";
import { depreciableBase, isDepreciable, monthlyDepreciation, onBooks } from "@/lib/depreciation";
import { downloadCSV } from "@/utils/export";
import { fmtDate, fmtUSD, monthLabel } from "@/utils/format";

type Filter = "all" | "Straight-Line" | "Declining Balance" | "Units of Production" | "Modified Approach" | "Non-Depreciable" | "pending";

export function DepreciationPage() {
  const { data, org, can, actions } = useApp();
  const r = useReporting();
  const rows = useAssetRows(r.posted);
  const params = useSearchParams();
  const router = useRouter();
  const toast = useToast();
  const [wizard, setWizard] = useState(false);
  const [preselect, setPreselect] = useState<string | undefined>();
  const [filter, setFilter] = useState<Filter>("all");

  useEffect(() => {
    if (params.get("run") === "1" && can("depreciation:run")) { setPreselect(params.get("asset") ?? undefined); setWizard(true); }
  }, [params, can]);

  const onB = rows.filter((a) => onBooks(a, r.posted) || (a.status !== "Disposed" && a.status !== "Draft"));
  const dep = onB.filter((a) => isDepreciable(a.method) && a.status !== "Disposed");
  const statusOf = (a: AssetRow) =>
    !isDepreciable(a.method) ? { label: a.method === "Modified Approach" ? "Modified approach" : "Non-depreciable", tone: "neutral" as const }
      : !a.usefulLifeYears ? { label: "Missing useful life", tone: "red" as const }
      : a.fully ? { label: "Fully depreciated", tone: "neutral" as const }
      : a.depreciatedThrough < r.posted ? { label: "Pending calculation", tone: "amber" as const }
      : { label: `Posted · ${monthLabel(a.depreciatedThrough)}`, tone: "green" as const };

  const metrics = useMemo(() => {
    const total = dep.reduce((s, a) => s + a.acquisitionCost + a.additionalCosts, 0);
    const acc = dep.reduce((s, a) => s + a.accumulated, 0);
    const remaining = dep.reduce((s, a) => s + Math.max(0, depreciableBase(a) - a.accumulated), 0);
    const current = dep.reduce((s, a) => s + (a.usefulLifeYears ? monthlyDepreciation(a, r.open) : 0), 0);
    return { total, acc, remaining, current, pending: dep.filter((a) => a.pending).length };
  }, [dep, r.open]);

  const shown = onB.filter((a) => a.status !== "Disposed").filter((a) => filter === "all" ? true : filter === "pending" ? a.pending : a.method === filter);
  const columns = useMemo<AppColumnDef<AssetRow>[]>(() => [
    { accessorKey: "name", header: "Asset", cell: (c) => <div><Link href={`/assets/${c.row.original.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink-900 hover:text-brand-600">{c.row.original.name}</Link><div className="text-[12px] text-ink-500 tabular">{c.row.original.id}</div></div> },
    { accessorKey: "acquisitionCost", header: "Acquisition Cost", meta: { align: "right" }, cell: (c) => fmtUSD(c.row.original.acquisitionCost + c.row.original.additionalCosts) },
    { accessorKey: "salvageValue", header: "Salvage Value", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { accessorKey: "usefulLifeYears", header: "Useful Life", meta: { align: "right" }, cell: (c) => (c.getValue() ? `${c.getValue()} yrs` : isDepreciable(c.row.original.method) ? <span className="text-danger-700 font-medium">Missing</span> : "—") },
    { accessorKey: "method", header: "Depreciation Method" },
    { id: "current", accessorFn: (a) => (isDepreciable(a.method) && a.usefulLifeYears ? monthlyDepreciation(a, r.open) : 0), header: `Current Period (${monthLabel(r.open)})`, meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number, true) },
    { accessorKey: "accumulated", header: "Accumulated Depreciation", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { accessorKey: "nbv", header: "Net Book Value", meta: { align: "right" }, cell: (c) => <span className="font-medium text-ink-900">{fmtUSD(c.getValue() as number)}</span> },
    { id: "status", accessorFn: (a) => statusOf(a).label, header: "Calculation Status", cell: (c) => { const s = statusOf(c.row.original); return <Badge tone={s.tone} dot>{s.label}</Badge>; } },
  ], [r.open, r.posted]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = (m: Filter) => onB.filter((a) => a.status !== "Disposed" && (m === "pending" ? a.pending : a.method === m)).length;

  return (
    <div className="space-y-6">
      <PageHeader title="Depreciation Management" scene="tower" description={`Calculate, review and post depreciation. Latest posted period: ${monthLabel(r.posted)} · Open period: ${monthLabel(r.open)}.`}
        actions={<>
          <Button variant="secondary" icon={<CalendarRange className="h-4 w-4" />} href="/depreciation/schedules">Schedules & Runs</Button>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => {
            downloadCSV(`AssetLink_Depreciation_${org.shortName}_${r.posted}.csv`, ["Asset ID", "Asset", "Cost", "Salvage", "Useful Life", "Method", `Current Period ${monthLabel(r.open)}`, "Accumulated", "Net Book Value", "Status"],
              shown.map((a) => [a.id, a.name, a.acquisitionCost + a.additionalCosts, a.salvageValue, a.usefulLifeYears ?? "", a.method, isDepreciable(a.method) && a.usefulLifeYears ? monthlyDepreciation(a, r.open).toFixed(2) : 0, a.accumulated.toFixed(2), a.nbv.toFixed(2), statusOf(a).label]));
            actions.logExport("Depreciation", "Exported depreciation table (CSV)"); toast.success("Depreciation table exported");
          }}>Export CSV</Button>
          {can("depreciation:run") && <Button icon={<Play className="h-4 w-4" />} onClick={() => { setPreselect(undefined); setWizard(true); }}>Run Depreciation</Button>}
        </>} />

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4">
        <StatCard label="Total Depreciable Asset Value" value={fmtUSD(metrics.total)} sub={`${dep.length} depreciable assets`} icon={<Wallet className="h-4 w-4" />} />
        <StatCard label="Current Period Depreciation" value={fmtUSD(metrics.current)} sub={`Estimate for ${monthLabel(r.open)}`} icon={<TrendingDown className="h-4 w-4" />} tone="sky" />
        <StatCard label="Accumulated Depreciation" value={fmtUSD(metrics.acc)} sub={`Through ${fmtDate(r.posted)}`} icon={<Layers className="h-4 w-4" />} tone="neutral" />
        <StatCard label="Remaining Depreciable Value" value={fmtUSD(metrics.remaining)} sub="Base less accumulated" icon={<Calculator className="h-4 w-4" />} tone="neutral" />
        <StatCard label="Assets Pending Calculation" value={metrics.pending} sub={metrics.pending ? "Behind the latest period or missing setup" : "All assets current"} icon={<Hourglass className="h-4 w-4" />} tone={metrics.pending ? "amber" : "green"} />
      </div>

      <Card>
        <Tabs className="px-4" value={filter} onChange={setFilter} tabs={[
          { value: "all", label: "All" }, { value: "Straight-Line", label: "Straight-Line", count: count("Straight-Line") },
          { value: "Declining Balance", label: "Declining Balance", count: count("Declining Balance") }, { value: "Units of Production", label: "Units of Production", count: count("Units of Production") },
          { value: "Modified Approach", label: "Modified Approach (infrastructure)", count: count("Modified Approach") }, { value: "Non-Depreciable", label: "Non-Depreciable", count: count("Non-Depreciable") },
          { value: "pending", label: "Pending", count: count("pending") },
        ]} />
        <DataTable data={shown} columns={columns} getRowId={(a) => a.id} resetKey={filter} onRowClick={(a) => router.push(`/assets/${a.id}`)} caption="Depreciation table"
          empty={<EmptyState icon={<Calculator className="h-5 w-5" />} title={filter === "pending" ? "No assets pending calculation" : "No assets in this view"} body={filter === "pending" ? "Every depreciable asset is posted through the latest period." : "Try another method filter."} />} />
      </Card>
      {filter === "Modified Approach" && <p className="-mt-3 text-[12.5px] text-ink-500">Modified-approach infrastructure is not depreciated; it is reported at historical cost with condition assessments. <Link href="/infrastructure" className="text-brand-600 hover:underline">Open Infrastructure Assets</Link>.</p>}

      <DepreciationCalculator />
      <RunDepreciationWizard open={wizard} preselect={preselect} onClose={() => { setWizard(false); if (params.get("run")) router.replace("/depreciation"); }} />
    </div>
  );
}
