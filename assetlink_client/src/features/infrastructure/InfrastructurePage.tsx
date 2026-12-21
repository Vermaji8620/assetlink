"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { Construction, Download, Landmark, Plus, ClipboardCheck, Wallet, Waves, TrafficCone, Trees, Building, Droplets, Route } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { useAssetRows, useReporting, type AssetRow } from "@/hooks/useMetrics";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Alert, Badge, Button, Card, EmptyState } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { ReviewBadge, useToast } from "@/components/feedback";
import { infraStatus } from "./infraUtils";
import { downloadCSV } from "@/utils/export";
import { cn, fmtDate, fmtUSD, todayISO } from "@/utils/format";
import { onBooks } from "@/lib/depreciation";
import type { InfraType } from "@/types";

const TYPES: { t: InfraType; icon: typeof Route }[] = [
  { t: "Roads and Highways", icon: Route }, { t: "Bridges", icon: Landmark }, { t: "Water Infrastructure", icon: Droplets },
  { t: "Sewer Systems", icon: Waves }, { t: "Public Parks", icon: Trees }, { t: "Municipal Facilities", icon: Building },
];

type Row = AssetRow & { score?: number; lastDate?: string; review: ReturnType<typeof infraStatus>["review"]; nextDue?: string };

export function InfrastructurePage() {
  const { data, org, can, actions } = useApp();
  const r = useReporting();
  const rows = useAssetRows(r.asOf);
  const router = useRouter();
  const toast = useToast();
  const [type, setType] = useState<InfraType | "Uncategorized" | "">("");
  const today = todayISO();

  const infra = useMemo<Row[]>(() => rows.filter((a) => a.category === "Infrastructure" && onBooks(a, r.asOf)).map((a) => {
    const s = infraStatus(a, data.assessments, today);
    return { ...a, score: s.latest?.score, lastDate: s.latest?.date, review: s.review, nextDue: s.nextDue };
  }), [rows, data.assessments, r.asOf, today]);
  const isUncategorized = (a: Row) => !a.infraType || !TYPES.some(({ t }) => t === a.infraType);
  const shown = infra.filter((a) => !type || (type === "Uncategorized" ? isUncategorized(a) : a.infraType === type));
  const modified = infra.filter((a) => a.method === "Modified Approach");
  const due = modified.filter((a) => { const s = infraStatus(a, data.assessments, today); return s.overdue || s.dueSoon || !s.latest; });
  const latestSpend = modified.reduce((s, a) => s + (infraStatus(a, data.assessments, today).latest?.preservationSpend ?? 0), 0);
  const latestEst = modified.reduce((s, a) => s + (infraStatus(a, data.assessments, today).latest?.estimatedPreservation ?? 0), 0);

  const columns = useMemo<AppColumnDef<Row>[]>(() => [
    { accessorKey: "name", header: "Infrastructure Asset", cell: (c) => <div><div className="font-medium text-ink-900">{c.row.original.name}</div><div className="text-[12px] text-ink-500 tabular">{c.row.original.id}</div></div> },
    { id: "net", accessorFn: (a) => `${a.network ?? ""} ${a.subsystem ?? ""}`, header: "Network / Subsystem", cell: (c) => <div><div>{c.row.original.network ?? "—"}</div><div className="text-[12px] text-ink-500">{c.row.original.subsystem}</div></div> },
    { accessorKey: "acquisitionCost", header: "Asset Value", meta: { align: "right" }, cell: (c) => fmtUSD(c.row.original.acquisitionCost + c.row.original.additionalCosts) },
    { accessorKey: "method", header: "Accounting Approach", cell: (c) => c.row.original.method === "Modified Approach" ? <Badge tone="blue">Modified approach</Badge> : <Badge>Depreciation ({c.row.original.usefulLifeYears} yr)</Badge> },
    { accessorKey: "score", header: "Condition Rating", cell: (c) => c.row.original.score !== undefined ? <span className="tabular"><span className="font-medium text-ink-900">{c.row.original.score}</span> <span className="text-ink-500">· {c.row.original.condition}</span></span> : <span className="text-ink-500">{c.row.original.condition}</span> },
    { accessorKey: "lastDate", header: "Last Assessment", cell: (c) => fmtDate(c.row.original.lastDate) },
    { accessorKey: "targetCondition", header: "Target Level", meta: { align: "right" }, cell: (c) => c.row.original.targetCondition ?? "—" },
    { accessorKey: "review", header: "Review Status", cell: (c) => <ReviewBadge status={c.row.original.review} /> },
  ], []);

  const exportCsv = () => {
    downloadCSV(`AssetLink_Infrastructure_${org.shortName}.csv`, ["Asset ID", "Name", "Type", "Network", "Subsystem", "Value", "Approach", "Condition Score", "Last Assessment", "Target", "Next Due", "Review Status"],
      infra.map((a) => [a.id, a.name, a.infraType ?? "", a.network ?? "", a.subsystem ?? "", a.acquisitionCost + a.additionalCosts, a.method, a.score ?? "", a.lastDate ?? "", a.targetCondition ?? "", a.nextDue ?? "", a.review]));
    actions.logExport("Asset", "Exported infrastructure register (CSV)");
    toast.success("Infrastructure register exported");
  };

  return (
    <div>
      <PageHeader title="Infrastructure Assets" scene="bridge" description="Track public infrastructure networks, condition assessments and the GASB 34 modified approach."
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportCsv}>Export CSV</Button>
          {can("asset:write") && <Button icon={<Plus className="h-4 w-4" />} href="/assets/new">Add Infrastructure Asset</Button>}
        </>} />
      {org.framework !== "GASB 34" && <div className="mb-5"><Alert tone="blue" title="Modified approach not applicable">The modified approach is a GASB 34 provision for governments. {org.name} reports under {org.framework}, so infrastructure-type assets are depreciated.</Alert></div>}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Total Infrastructure Asset Value" value={fmtUSD(infra.reduce((s, a) => s + a.acquisitionCost + a.additionalCosts, 0))} sub={`${infra.length} networks and subsystems`} icon={<Construction className="h-4 w-4" />} />
        <StatCard label="Assets Under Modified Approach" value={modified.length} sub={fmtUSD(modified.reduce((s, a) => s + a.acquisitionCost, 0)) + " not depreciated"} icon={<Landmark className="h-4 w-4" />} tone="sky" />
        <StatCard label="Condition Assessments Due" value={due.length} sub="Overdue or due within 6 months" icon={<ClipboardCheck className="h-4 w-4" />} tone={due.length ? "amber" : "green"} />
        <StatCard label="Preservation Expenditure" value={fmtUSD(latestSpend)} sub={`vs. ${fmtUSD(latestEst)} estimated (latest assessment periods)`} icon={<Wallet className="h-4 w-4" />} tone={latestSpend < latestEst ? "amber" : "green"} />
      </div>

      <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filter by infrastructure category">
        <button onClick={() => setType("")} aria-pressed={!type} className={cn("rounded-full border px-3.5 py-1.5 text-[13px] font-medium", !type ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-700 hover:border-line-strong")}>All ({infra.length})</button>
        {TYPES.map(({ t, icon: Icon }) => (
          <button key={t} onClick={() => setType(t)} aria-pressed={type === t} className={cn("inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-[13px] font-medium", type === t ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-700 hover:border-line-strong")}>
            <Icon className="h-3.5 w-3.5" aria-hidden /> {t} ({infra.filter((a) => a.infraType === t).length})
          </button>
        ))}
        <button onClick={() => setType("Uncategorized")} aria-pressed={type === "Uncategorized"} className={cn("rounded-full border px-3.5 py-1.5 text-[13px] font-medium", type === "Uncategorized" ? "border-brand-300 bg-brand-50 text-brand-700" : "border-line bg-surface text-ink-700 hover:border-line-strong")}>Uncategorized ({infra.filter(isUncategorized).length})</button>
      </div>

      <Card>
        <div className="px-5 pt-5 pb-3"><h2 className="text-[15px] font-semibold">Infrastructure Register</h2><p className="text-[13px] text-ink-500">Review status is calculated from assessment dates and established condition levels.</p></div>
        <DataTable data={shown} columns={columns} getRowId={(a) => a.id} onRowClick={(a) => router.push(`/infrastructure/${a.id}`)} resetKey={type} caption="Infrastructure register"
          empty={<EmptyState icon={<TrafficCone className="h-5 w-5" />} title="No infrastructure assets" body="Register roads, bridges, water and sewer networks to track condition and accounting approach." action={can("asset:write") ? <Button href="/assets/new">Add Infrastructure Asset</Button> : undefined} />} />
      </Card>
    </div>
  );
}
