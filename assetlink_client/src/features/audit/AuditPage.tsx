"use client";

import { useEffect, useMemo, useState } from "react";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { Download, FilterX, History, Search } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Badge, Button, Card, Drawer, EmptyState, Input, Select } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { useToast } from "@/components/feedback";
import { downloadBlob, downloadCSV } from "@/utils/export";
import { exportAudit, fetchAudit } from "@/services/reviewApi";
import { fmtDateTime } from "@/utils/format";
import type { AuditEntry } from "@/types";

const tone = (a: AuditEntry["action"]) => (a === "Created" || a === "Approved" || a === "Completed" ? "green" : a === "Deleted" ? "red" : a === "Ran" || a === "Generated" ? "blue" : "neutral") as "green" | "red" | "blue" | "neutral";

export function AuditPage() {
  const { org } = useApp();
  return <AuditWorkspace key={org.id} />;
}

function AuditWorkspace() {
  const { data, org, actions, state } = useApp();
  const toast = useToast();
  const [f, setF] = useState({ q: "", user: "", action: "", type: "", dept: "", from: "", to: "" });
  const [sel, setSel] = useState<AuditEntry | null>(null);
  const [serverEntries, setServerEntries] = useState<AuditEntry[]>([]);
  const [loadError, setLoadError] = useState("");
  const [loading, setLoading] = useState(!!state.live);
  const [exporting, setExporting] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    if (!state.live) return;
    const controller = new AbortController();
    setLoading(true);
    setLoadError("");
    fetchAudit(org.id, controller.signal).then(setServerEntries).catch(error => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : "Could not load audit history.");
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [state.live, org.id, refresh]);
  const entries = state.live ? serverEntries : data.audit;
  const users = Array.from(new Set(entries.map((e) => e.user))).sort();
  const actionsList = Array.from(new Set(entries.map((e) => e.action))).sort();
  const types = Array.from(new Set(entries.map((e) => e.recordType))).sort();
  const depts = Array.from(new Set(entries.map((e) => e.department).filter(Boolean) as string[])).sort();

  const shown = useMemo(() => entries.filter((e) =>
    (!f.q.trim() || [e.description, e.recordId].some(value => value.toLowerCase().includes(f.q.trim().toLowerCase()))) && (!f.user || e.user === f.user) && (!f.action || e.action === f.action) &&
    (!f.type || e.recordType === f.type) && (!f.dept || e.department === f.dept) && (!f.from || e.timestamp.slice(0, 10) >= f.from) && (!f.to || e.timestamp.slice(0, 10) <= f.to),
  ), [entries, f]);
  const active = Object.values(f).filter(Boolean).length;
  const invalidRange = !!(f.from && f.to && f.from > f.to);

  const recordHref = (e: AuditEntry) => {
    if (e.recordType === "Asset" && data.assets.some((a) => a.id === e.recordId)) return `/assets/${e.recordId}`;
    if (e.recordType === "Grant" && data.grants.some((g) => g.id === e.recordId)) return `/grants/${e.recordId}`;
    if (e.recordType === "Disposition") return "/dispositions";
    if (e.recordType === "Depreciation") return "/depreciation/schedules";
    if (e.recordType === "Report") return "/reports";
    if (e.recordType === "Compliance") return "/compliance";
    if (e.recordType === "Assessment") { const id = e.description.match(/for (.+?) \(/)?.[1]; const a = data.assets.find((x) => x.name === id); return a ? `/infrastructure/${a.id}` : "/infrastructure"; }
    if (e.recordType === "User") return "/users";
    if (e.recordType === "Settings") return "/settings";
    return undefined;
  };

  const columns = useMemo<AppColumnDef<AuditEntry>[]>(() => [
    { accessorKey: "timestamp", header: "Timestamp", cell: (c) => <span className="tabular">{fmtDateTime(c.getValue() as string)}</span> },
    { accessorKey: "user", header: "User", cell: (c) => <span className="font-medium text-ink-900">{c.getValue() as string}</span> },
    { accessorKey: "action", header: "Action", cell: (c) => <Badge tone={tone(c.row.original.action)}>{c.row.original.action}</Badge> },
    { accessorKey: "recordType", header: "Record Type" },
    { accessorKey: "recordId", header: "Record ID", cell: (c) => <span className="tabular">{c.getValue() as string}</span> },
    { accessorKey: "description", header: "Description", cell: (c) => <span className="inline-block max-w-[380px] truncate align-middle">{c.getValue() as string}</span> },
    { id: "details", header: "Details", enableSorting: false, cell: (c) => <span className="text-[12.5px] text-brand-600 font-medium">{c.row.original.changes?.length ? `${c.row.original.changes.length} field${c.row.original.changes.length > 1 ? "s" : ""}` : "View"}</span> },
  ], []);

  return (
    <div>
      <PageHeader title="Audit Trail" scene="civic" description="Chronological activity history for this workspace. Every change is recorded with the user, time and field-level values."
        actions={<Button variant="secondary" icon={<Download className="h-4 w-4" />} loading={exporting} disabled={loading || !!loadError || invalidRange} onClick={async () => {
          if (state.live) {
            setExporting(true);
            try {
              const csv = await exportAudit(org.id, f);
              downloadBlob(csv, `AssetLink_Audit_Trail_${org.shortName}.csv`, "text/csv;charset=utf-8");
              toast.success("Audit trail exported");
              setRefresh(value => value + 1);
            } catch (error) { toast.error("Could not export audit trail", error instanceof Error ? error.message : undefined); }
            finally { setExporting(false); }
            return;
          }
          downloadCSV(`AssetLink_Audit_Trail_${org.shortName}.csv`, ["Entry ID", "Timestamp", "User", "Action", "Record Type", "Record ID", "Department", "Description", "Changes"],
            shown.map((e) => [e.id, e.timestamp, e.user, e.action, e.recordType, e.recordId, e.department ?? "", e.description, (e.changes ?? []).map((c) => `${c.field}: ${c.from} -> ${c.to}`).join(" | ")]));
          actions.logExport("Report", `Exported ${shown.length} audit trail entries (CSV)`); toast.success("Audit trail exported");
        }}>Export CSV</Button>} />
      {loadError && <Alert tone="red">{loadError} <Button size="sm" onClick={() => setRefresh(value => value + 1)}>Retry</Button></Alert>}
      {loading && <p role="status">Loading audit history…</p>}
      <Card className="@container">
        <div className="grid gap-3 border-b border-line px-4 py-4 @min-[22rem]:grid-cols-2 @min-[44rem]:grid-cols-4 @min-[80rem]:grid-cols-8">
          <div className="relative @min-[22rem]:col-span-2"><label className="label text-[12px]" htmlFor="au-q">Search</label><Search className="pointer-events-none absolute left-3 bottom-2.5 h-4 w-4 text-ink-400" aria-hidden /><Input id="au-q" className="h-9 pl-9 text-[13px]" placeholder="Description or record ID" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
          {([["user", "User", users], ["action", "Action type", actionsList], ["type", "Record type", types], ["dept", "Department", depts]] as const).map(([k, l, o]) => (
            <div key={k}><label className="label text-[12px]" htmlFor={`au-${k}`}>{l}</label><Select id={`au-${k}`} className="h-9 text-[13px]" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}><option value="">All</option>{o.map((x) => <option key={x}>{x}</option>)}</Select></div>
          ))}
          <div><label className="label text-[12px]" htmlFor="au-from">From</label><Input id="au-from" type="date" className="h-9 text-[13px]" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></div>
          <div><label className="label text-[12px]" htmlFor="au-to">To</label><Input id="au-to" type="date" className="h-9 text-[13px]" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></div>
        </div>
        {active > 0 && <div className="flex items-center gap-2 px-4 py-2 text-[13px] text-ink-500 border-b border-line">{shown.length} of {entries.length} entries <Button size="sm" variant="ghost" icon={<FilterX className="h-3.5 w-3.5" />} onClick={() => setF({ q: "", user: "", action: "", type: "", dept: "", from: "", to: "" })}>Clear filters</Button></div>}
        {invalidRange && <Alert tone="red">Choose a start date on or before the end date.</Alert>}
        {!loading && !loadError && !invalidRange && <DataTable data={shown} columns={columns} getRowId={(e) => e.id} pageSize={20} resetKey={JSON.stringify(f)} onRowClick={setSel} caption="Audit trail" initialSort={[{ id: "timestamp", desc: true }]}
          empty={<EmptyState icon={<History className="h-5 w-5" />} title="No activity matches your filters" body="Adjust the filters or date range to see more activity." />} />}
      </Card>

      <Drawer open={!!sel} onClose={() => setSel(null)} title={sel?.description ?? ""} description={sel && <span className="tabular">{sel.id}</span>}>
        {sel && (
          <div className="space-y-6">
            <dl className="grid grid-cols-2 gap-4 text-[13px]">
              {[["Timestamp", fmtDateTime(sel.timestamp)], ["Responsible user", sel.user], ["Action", sel.action], ["Record type", sel.recordType], ["Record ID", sel.recordId], ["Department", sel.department ?? "—"]].map(([k, v]) => <div key={k}><dt className="text-ink-500">{k}</dt><dd className="text-ink-900 font-medium">{v}</dd></div>)}
            </dl>
            {recordHref(sel) && <Button variant="secondary" size="sm" href={recordHref(sel)}>Open associated record</Button>}
            <section>
              <h3 className="text-[13.5px] font-semibold mb-2">Changed fields</h3>
              {sel.changes?.length ? (
                <div className="overflow-hidden rounded-xl border border-line">
                  <table className="w-full text-[13px]">
                    <thead><tr><th className="th">Field</th><th className="th">Previous value</th><th className="th">Updated value</th></tr></thead>
                    <tbody>{sel.changes.map((c) => <tr key={c.field}><td className="td font-medium text-ink-900">{c.field}</td><td className="td whitespace-normal text-danger-700">{c.from}</td><td className="td whitespace-normal text-success-700">{c.to}</td></tr>)}</tbody>
                  </table>
                </div>
              ) : <p className="text-[13px] text-ink-500">No field-level changes were recorded for this activity.</p>}
            </section>
          </div>
        )}
      </Drawer>
    </div>
  );
}
