"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { CalendarClock, Download, HandCoins, Plus, Search, Wallet, Building2 } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Button, Card, EmptyState, Input, Progress, Tabs } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { GrantBadge, useToast } from "@/components/feedback";
import { GrantFormModal } from "./GrantFormModal";
import { downloadCSV } from "@/utils/export";
import { addMonthsEnd, fmtDate, fmtUSD, parseDate, todayISO } from "@/utils/format";
import type { Grant } from "@/types";

type Row = Grant & { allocated: number; assetCount: number };

export function GrantsPage() {
  const { data, org, can, actions } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"all" | "Active" | "Pending" | "Closed">("all");
  const [q, setQ] = useState("");

  const rows = useMemo<Row[]>(() => data.grants.map((g) => {
    const linked = data.assets.filter((a) => a.grantId === g.id);
    return { ...g, allocated: linked.reduce((s, a) => s + (a.grantAmount ?? 0), 0), assetCount: linked.length };
  }), [data.grants, data.assets]);
  const horizon = addMonthsEnd(todayISO(), 6);
  const reviews = data.grants.filter((g) => g.status === "Active").flatMap((g) => [
    ...g.restrictions.filter((r) => r.reviewDate && parseDate(r.reviewDate) <= parseDate(horizon)),
    ...(parseDate(g.endDate) <= parseDate(horizon) ? [{ id: `${g.id}-end` }] : []),
  ]);
  const shown = rows.filter((g) => (tab === "all" || g.status === tab) && (!q || `${g.name} ${g.id} ${g.funder}`.toLowerCase().includes(q.toLowerCase())));

  const columns = useMemo<AppColumnDef<Row>[]>(() => [
    { accessorKey: "id", header: "Grant ID", cell: (c) => <span className="font-medium text-ink-900 tabular">{c.getValue() as string}</span> },
    { accessorKey: "name", header: "Grant Name", cell: (c) => <span className="font-medium text-ink-900">{c.getValue() as string}</span> },
    { accessorKey: "funder", header: "Funding Organization" },
    { accessorKey: "award", header: "Award Amount", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { accessorKey: "allocated", header: "Allocated Asset Funding", meta: { align: "right" }, cell: (c) => (
      <div className="min-w-[150px]"><div className="tabular">{fmtUSD(c.row.original.allocated)}</div><div className="mt-1"><Progress value={c.row.original.allocated} max={c.row.original.award || 1} label="Allocated share of award" /></div></div>
    ) },
    { accessorKey: "startDate", header: "Start Date", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "endDate", header: "End Date", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "status", header: "Status", cell: (c) => <GrantBadge status={c.row.original.status} /> },
  ], []);

  return (
    <div>
      <PageHeader title="Grant Management" scene="park" description="Manage grant-funded capital assets, restrictions and disposition requirements."
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => {
            downloadCSV(`AssetLink_Grants_${org.shortName}.csv`, ["Grant ID", "Name", "Funder", "Program", "Award", "Allocated", "Unallocated", "Assets", "Start", "End", "Status"], rows.map((g) => [g.id, g.name, g.funder, g.program, g.award, g.allocated, g.award - g.allocated, g.assetCount, g.startDate, g.endDate, g.status]));
            actions.logExport("Grant", "Exported grant register (CSV)"); toast.success("Grant register exported");
          }}>Export CSV</Button>
          {can("grant:write") && <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>Create Grant</Button>}
        </>} />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Active Grants" value={data.grants.filter((g) => g.status === "Active").length} sub={`${data.grants.length} grants on record`} icon={<HandCoins className="h-4 w-4" />} />
        <StatCard label="Total Grant Funding" value={fmtUSD(rows.filter((g) => g.status !== "Pending").reduce((s, g) => s + g.award, 0))} sub={`${fmtUSD(rows.reduce((s, g) => s + g.allocated, 0))} allocated to assets`} icon={<Wallet className="h-4 w-4" />} tone="sky" />
        <StatCard label="Grant-Funded Assets" value={data.assets.filter((a) => a.grantId && a.status !== "Disposed").length} sub="Linked capital assets" icon={<Building2 className="h-4 w-4" />} />
        <StatCard label="Upcoming Restriction Reviews" value={reviews.length} sub="Review dates or grant end within 6 months" icon={<CalendarClock className="h-4 w-4" />} tone={reviews.length ? "amber" : "green"} />
      </div>
      <Card>
        <Tabs className="px-4" value={tab} onChange={setTab} tabs={[{ value: "all", label: "All Grants", count: rows.length }, { value: "Active", label: "Active", count: rows.filter((g) => g.status === "Active").length }, { value: "Pending", label: "Pending", count: rows.filter((g) => g.status === "Pending").length }, { value: "Closed", label: "Closed", count: rows.filter((g) => g.status === "Closed").length }]} />
        <div className="px-4 py-3 border-b border-line">
          <div className="relative max-w-md"><Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" /><Input aria-label="Search grants" placeholder="Search grant name, ID or funder…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        </div>
        <DataTable data={shown} columns={columns} getRowId={(g) => g.id} resetKey={`${tab}${q}`} onRowClick={(g) => router.push(`/grants/${g.id}`)} caption="Grant register"
          empty={<EmptyState icon={<HandCoins className="h-5 w-5" />} title="No grants found" body="Create a grant to start tracking grant-funded assets and restrictions." action={can("grant:write") ? <Button onClick={() => setOpen(true)}>Create Grant</Button> : undefined} />} />
      </Card>
      <GrantFormModal open={open} onClose={() => setOpen(false)} onSaved={(id) => router.push(`/grants/${id}`)} />
    </div>
  );
}
