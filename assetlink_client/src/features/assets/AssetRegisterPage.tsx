"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { Archive, Columns3, Download, Eye, FilterX, MoreHorizontal, Pencil, Plus, Search, SlidersHorizontal, Upload, Building2 } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { useAssetRows, useReporting, type AssetRow } from "@/hooks/useMetrics";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button, Card, Checkbox, Dropdown, EmptyState, Input, MenuItem, Select, Tabs } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { AssetStatusBadge, useToast } from "@/components/feedback";
import { ImportAssetsModal } from "./ImportAssetsModal";
import { DispositionModal } from "@/features/dispositions/DispositionModal";
import { downloadCSV } from "@/utils/export";
import { cn, fmtDate, fmtUSD } from "@/utils/format";
import { CATEGORIES } from "@/lib/analytics";

type Tab = "all" | "active" | "review" | "fully" | "disposed";
const COLS = [
  { id: "category", label: "Category" }, { id: "department", label: "Department" }, { id: "acquisitionDate", label: "Acquisition Date" },
  { id: "acquisitionCost", label: "Acquisition Cost" }, { id: "capitalizedCost", label: "Capitalized Cost" }, { id: "accumulated", label: "Accumulated Depreciation" }, { id: "nbv", label: "Net Book Value" },
  { id: "method", label: "Depreciation Method" }, { id: "location", label: "Location" }, { id: "fundingSource", label: "Funding Source" },
];

export function AssetRegisterPage() {
  const { data, org, can, user, actions } = useApp();
  const r = useReporting();
  const allRows = useAssetRows(r.asOf);
  const rows = useMemo(() => allRows.filter(asset => asset.acquisitionDate <= r.asOf), [allRows, r.asOf]);
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();

  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [showFilters, setShowFilters] = useState(!!params.get("department"));
  const [f, setF] = useState({ category: "", department: params.get("department") ?? "", status: "", funding: "", method: "", location: "", from: "", to: "" });
  const [selected, setSelected] = useState<string[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [dispose, setDispose] = useState<string | null>(null);
  const [visible, setVisible] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("assetlink:cols") ?? "") ?? {}; } catch { return { method: false, location: false, fundingSource: false }; }
  });
  useEffect(() => { try { localStorage.setItem("assetlink:cols", JSON.stringify(visible)); } catch {} }, [visible]);
  useEffect(() => { const d = params.get("department"); if (d) { setF((x) => ({ ...x, department: d })); setShowFilters(true); } }, [params]);

  const locations = useMemo(() => Array.from(new Set(data.assets.map((a) => a.location))).sort(), [data.assets]);
  const inTab = (a: AssetRow, t: Tab) =>
    t === "all" ? true
      : t === "active" ? a.status === "Active" && !a.fully
      : t === "review" ? a.status === "Under Review" || a.status === "Pending Disposition" || a.status === "Draft" || !!a.impairmentFlag
      : t === "fully" ? a.fully && a.status !== "Disposed"
      : a.status === "Disposed";

  const filtered = useMemo(() => {
    const term = q.trim().toLowerCase();
    return rows.filter((a) =>
      inTab(a, tab) &&
      (!term || a.name.toLowerCase().includes(term) || a.id.toLowerCase().includes(term) || a.serialNumber.toLowerCase().includes(term)) &&
      (!f.category || a.category === f.category) && (!f.department || a.department === f.department) && (!f.status || a.status === f.status) &&
      (!f.funding || a.fundingSource === f.funding) && (!f.method || a.method === f.method) && (!f.location || a.location === f.location) &&
      (!f.from || a.acquisitionDate >= f.from) && (!f.to || a.acquisitionDate <= f.to),
    );
  }, [rows, tab, q, f]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeFilters = Object.values(f).filter(Boolean).length;
  const clear = () => { setF({ category: "", department: "", status: "", funding: "", method: "", location: "", from: "", to: "" }); setQ(""); router.replace("/assets"); };

  const exportRows = (list: AssetRow[], label: string) => {
    downloadCSV(`AssetLink_${label}_${org.shortName}_${r.asOf}.csv`,
      ["Asset ID", "Asset Name", "Category", "Department", "Location", "Acquisition Date", "In-Service Date", "Acquisition Cost", "Capitalized Cost", "Additional Costs", "Salvage Value", "Useful Life (yrs)", "Method", "Accumulated Depreciation", "Net Book Value", "Status", "Funding Source", "Grant ID"],
      list.map((a) => [a.id, a.name, a.category, a.department, a.location, a.acquisitionDate, a.inServiceDate, a.acquisitionCost, a.acquisitionCost + a.additionalCosts, a.additionalCosts, a.salvageValue, a.usefulLifeYears ?? "", a.method, a.accumulated.toFixed(2), a.nbv.toFixed(2), a.fully && a.status === "Active" ? "Fully Depreciated" : a.status, a.fundingSource, a.grantId ?? ""]));
    actions.logExport("Asset", `Exported ${list.length} asset records (CSV) as of ${fmtDate(r.asOf)}`);
    toast.success("CSV exported", `${list.length} records as of ${fmtDate(r.asOf)}.`);
  };

  const columns = useMemo<AppColumnDef<AssetRow>[]>(() => [
    { accessorKey: "id", header: "Asset ID", cell: (c) => <span className="font-medium text-ink-900 tabular">{c.getValue() as string}</span> },
    { accessorKey: "name", header: "Asset Name", cell: (c) => <Link href={c.row.original.status !== "Draft" && c.row.original.category === "Infrastructure" ? `/infrastructure/${c.row.original.id}` : `/assets/${c.row.original.id}`} onClick={(e) => e.stopPropagation()} className="font-medium text-ink-900 hover:text-brand-600 max-w-[260px] truncate inline-block align-middle">{c.getValue() as string}</Link> },
    { accessorKey: "category", header: "Category" },
    { accessorKey: "department", header: "Department" },
    { accessorKey: "acquisitionDate", header: "Acquisition Date", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "acquisitionCost", header: "Acquisition Cost", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { id: "capitalizedCost", accessorFn: (a) => a.acquisitionCost + a.additionalCosts, header: "Capitalized Cost", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { accessorKey: "accumulated", header: "Accumulated Depreciation", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number, true) },
    { accessorKey: "nbv", header: "Net Book Value", meta: { align: "right" }, cell: (c) => <span className="font-medium text-ink-900">{fmtUSD(c.getValue() as number, true)}</span> },
    { accessorKey: "method", header: "Method" },
    { accessorKey: "location", header: "Location", cell: (c) => <span className="max-w-[200px] truncate inline-block align-middle">{c.getValue() as string}</span> },
    { accessorKey: "fundingSource", header: "Funding" },
    { accessorKey: "status", header: "Status", cell: (c) => <AssetStatusBadge status={c.row.original.status} fully={c.row.original.fully} /> },
    {
      id: "actions", header: () => <span className="sr-only">Actions</span>, enableSorting: false,
      cell: (c) => {
        const a = c.row.original;
        return (
          <div onClick={(e) => e.stopPropagation()} className="flex justify-end">
            <Dropdown width="w-52" trigger={({ toggle }) => <button onClick={toggle} aria-label={`Actions for ${a.name}`} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-surface hover:text-ink-900"><MoreHorizontal className="h-4 w-4" /></button>}>
              {(close) => (
                <>
                  <MenuItem icon={<Eye className="h-4 w-4" />} href={a.status !== "Draft" && a.category === "Infrastructure" ? `/infrastructure/${a.id}` : `/assets/${a.id}`} onClick={close}>View details</MenuItem>
                  {can("asset:write") && a.status !== "Disposed" && <MenuItem icon={<Pencil className="h-4 w-4" />} href={`/assets/${a.id}/edit`} onClick={close}>Edit asset</MenuItem>}
                  {can("disposition:request") && a.status !== "Disposed" && a.status !== "Pending Disposition" && <MenuItem icon={<Archive className="h-4 w-4" />} onClick={() => { close(); setDispose(a.id); }}>Initiate disposition</MenuItem>}
                </>
              )}
            </Dropdown>
          </div>
        );
      },
    },
  ], [can]);

  const counts = { all: rows.length, active: rows.filter((a) => inTab(a, "active")).length, review: rows.filter((a) => inTab(a, "review")).length, fully: rows.filter((a) => inTab(a, "fully")).length, disposed: rows.filter((a) => inTab(a, "disposed")).length };
  const sel = filtered.filter((a) => selected.includes(a.id));

  return (
    <div>
      <PageHeader title="Asset Register" scene="civic" description="Manage, monitor, and maintain your organization's fixed and capital assets."
        meta={<span className="text-[12.5px] text-ink-500">Values as of {fmtDate(r.asOf)} · {r.fyLabel} · Current record statuses</span>}
        actions={<>
          {can("asset:write") && <Button variant="secondary" icon={<Upload className="h-4 w-4" />} onClick={() => setImportOpen(true)}>Import Assets</Button>}
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => exportRows(filtered, "Asset_Register")}>Export CSV</Button>
          {can("asset:write") && <Button icon={<Plus className="h-4 w-4" />} href="/assets/new">Add Asset</Button>}
        </>} />

      <Card className="@container">
        <Tabs className="px-4" value={tab} onChange={setTab} tabs={[
          { value: "all", label: "All Assets", count: counts.all }, { value: "active", label: "Active Assets", count: counts.active },
          { value: "review", label: "Under Review", count: counts.review }, { value: "fully", label: "Fully Depreciated", count: counts.fully },
          { value: "disposed", label: "Disposed Assets", count: counts.disposed },
        ]} />
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-line">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-400" aria-hidden />
            <Input aria-label="Search by asset name or ID" placeholder="Search by asset name, ID or serial…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <Button variant={showFilters || activeFilters ? "subtle" : "secondary"} icon={<SlidersHorizontal className="h-4 w-4" />} onClick={() => setShowFilters((s) => !s)} aria-expanded={showFilters}>
            Filters{activeFilters ? ` (${activeFilters})` : ""}
          </Button>
          {(activeFilters > 0 || q) && <Button variant="ghost" icon={<FilterX className="h-4 w-4" />} onClick={clear}>Clear filters</Button>}
          <div className="flex-1" />
          {selected.length > 0 && (
            <div className="flex items-center gap-2 rounded-full bg-brand-50 pl-3 pr-1 py-1 text-[13px] text-brand-700">
              {selected.length} selected
              <Button size="sm" variant="secondary" icon={<Download className="h-3.5 w-3.5" />} onClick={() => exportRows(sel.length ? sel : rows.filter((a) => selected.includes(a.id)), "Selected_Assets")}>Export selected</Button>
            </div>
          )}
          <Dropdown width="w-60" trigger={({ toggle, open }) => <Button variant="secondary" icon={<Columns3 className="h-4 w-4" />} onClick={toggle} aria-expanded={open}>Columns</Button>}>
            {() => (
              <div className="p-2 space-y-2">
                <div className="text-[12px] font-medium uppercase tracking-wide text-ink-400 px-0.5">Visible columns</div>
                {COLS.map((c) => <Checkbox key={c.id} label={c.label} checked={visible[c.id] !== false} onChange={(v) => setVisible((x) => ({ ...x, [c.id]: v }))} />)}
              </div>
            )}
          </Dropdown>
        </div>
        {showFilters && (
          <div className="grid gap-3 border-b border-line bg-canvas/50 px-4 py-4 @min-[22rem]:grid-cols-2 @min-[44rem]:grid-cols-4 @min-[80rem]:grid-cols-8 animate-fadeIn">
            {[
              ["category", "Asset category", CATEGORIES],
              ["department", "Department", org.departments],
              ["status", "Asset status", ["Active", "Under Review", "Pending Disposition", "Disposed", "Draft"]],
              ["funding", "Funding source", ["General Fund", "Grant", "Capital Projects Fund", "Enterprise Fund", "Donation"]],
              ["method", "Depreciation method", ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"]],
              ["location", "Location", locations],
            ].map(([k, label, opts]) => (
              <div key={k as string}>
                <label className="label text-[12px]" htmlFor={`f-${k}`}>{label as string}</label>
                <Select id={`f-${k}`} className="h-9 text-[13px]" value={f[k as keyof typeof f]} onChange={(e) => setF((x) => ({ ...x, [k as string]: e.target.value }))}>
                  <option value="">All</option>
                  {(opts as string[]).map((o) => <option key={o}>{o}</option>)}
                </Select>
              </div>
            ))}
            <div>
              <label className="label text-[12px]" htmlFor="f-from">Acquired from</label>
              <Input id="f-from" type="date" className="h-9 text-[13px]" value={f.from} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} />
            </div>
            <div>
              <label className="label text-[12px]" htmlFor="f-to">Acquired to</label>
              <Input id="f-to" type="date" className="h-9 text-[13px]" value={f.to} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} />
            </div>
          </div>
        )}
        <DataTable data={filtered} columns={columns} selectable getRowId={(a) => a.id} onSelectionChange={setSelected} caption="Asset register"
          columnVisibility={visible} resetKey={`${tab}-${q}-${JSON.stringify(f)}`} initialSort={[{ id: "acquisitionDate", desc: true }]}
          onRowClick={(a) => router.push(a.status !== "Draft" && a.category === "Infrastructure" ? `/infrastructure/${a.id}` : `/assets/${a.id}`)}
          footer={filtered.length > 0 ? (
            <tfoot><tr className={cn("bg-canvas/60 font-semibold")}>
              <td className="td" colSpan={1 + 2 + (["category", "department", "acquisitionDate"].filter((k) => visible[k] !== false).length)}>Totals ({filtered.length} assets)</td>
              {visible.acquisitionCost !== false && <td className="td text-right tabular text-ink-900">{fmtUSD(filtered.reduce((s, a) => s + a.acquisitionCost, 0))}</td>}
              {visible.capitalizedCost !== false && <td className="td text-right tabular text-ink-900">{fmtUSD(filtered.reduce((s, a) => s + a.acquisitionCost + a.additionalCosts, 0))}</td>}
              {visible.accumulated !== false && <td className="td text-right tabular text-ink-900">{fmtUSD(filtered.reduce((s, a) => s + a.accumulated, 0))}</td>}
              {visible.nbv !== false && <td className="td text-right tabular text-ink-900">{fmtUSD(filtered.reduce((s, a) => s + a.nbv, 0))}</td>}
              <td className="td" colSpan={2 + ["method", "location", "fundingSource"].filter((k) => visible[k] !== false).length} />
            </tr></tfoot>
          ) : undefined}
          empty={<EmptyState icon={<Building2 className="h-5 w-5" />} title="No assets found" body="Try adjusting your filters or register a new asset."
            action={<div className="flex gap-2"><Button variant="secondary" onClick={clear}>Clear filters</Button>{can("asset:write") && <Button href="/assets/new" icon={<Plus className="h-4 w-4" />}>Add Asset</Button>}</div>} />} />
      </Card>
      <p className="mt-3 text-[12.5px] text-ink-500">Signed in as {user.firstName} {user.lastName}. Disposed assets are retained in the historical register. Totals include disposed assets at their value on disposal when the Disposed tab is selected.</p>
      <ImportAssetsModal open={importOpen} onClose={() => setImportOpen(false)} />
      <DispositionModal open={!!dispose} assetId={dispose ?? undefined} onClose={() => setDispose(null)} onCreated={() => router.push("/dispositions")} />
    </div>
  );
}
