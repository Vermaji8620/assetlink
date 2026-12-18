"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { AppColumnDef } from "@/components/tables/DataTable";
import { AlertTriangle, Archive, Check, CheckCircle2, ClipboardList, DollarSign, Hourglass, Plus, Send, X } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Alert, Button, Card, Checkbox, ConfirmDialog, Drawer, EmptyState, Tabs, Textarea } from "@/components/ui";
import { DataTable } from "@/components/tables/DataTable";
import { DispositionBadge, useToast } from "@/components/feedback";
import { DispositionModal } from "./DispositionModal";
import { grossCost, postedAccumulated } from "@/lib/depreciation";
import { request } from "@/services/mockApi";
import { cn, fmtDate, fmtDateTime, fmtUSD } from "@/utils/format";
import type { Disposition, DispositionStatus } from "@/types";

const FLOW: DispositionStatus[] = ["Draft", "Pending Review", "Approved", "Completed"];
type Row = Disposition & { assetName: string; nbv: number; gl: number; grantId?: string };

export function DispositionsPage() {
  const { data, can, actions } = useApp();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<"open" | "completed" | "rejected" | "all">("open");
  const [sel, setSel] = useState<string | null>(null);
  const recordId = useSearchParams().get("record");
  const router = useRouter();
  useEffect(() => { if (recordId) setSel(recordId); }, [recordId]);
  const closeRecord = () => {
    setSel(null);
    if (recordId) router.replace("/dispositions", { scroll: false });
  };
  const [confirm, setConfirm] = useState<{ to: DispositionStatus; id: string } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [grantAck, setGrantAck] = useState(false);

  const rows = useMemo<Row[]>(() => data.dispositions.map((d) => {
    const a = data.assets.find((x) => x.id === d.assetId)!;
    const nbv = d.snapshot?.nbv ?? (a ? grossCost(a) - postedAccumulated(a, d.proposedDate) : 0);
    return { ...d, assetName: a?.name ?? d.assetId, nbv, gl: d.snapshot?.gainLoss ?? d.proceeds - d.costs - nbv, grantId: a?.grantId };
  }), [data.dispositions, data.assets]);
  const shown = rows.filter((d) => tab === "all" || (tab === "open" ? !["Completed", "Rejected"].includes(d.status) : tab === "completed" ? d.status === "Completed" : d.status === "Rejected"));
  const current = rows.find((d) => d.id === sel);
  const asset = current ? data.assets.find((a) => a.id === current.assetId) : undefined;
  const grant = asset?.grantId ? data.grants.find((g) => g.id === asset.grantId) : undefined;

  const nextAction = (d: Row): { to: DispositionStatus; label: string; perm: boolean } | null =>
    d.status === "Draft" ? { to: "Pending Review", label: "Submit for review", perm: can("disposition:request") }
      : d.status === "Pending Review" ? { to: "Approved", label: "Approve", perm: can("disposition:approve") }
      : d.status === "Approved" ? { to: "Completed", label: "Mark completed", perm: can("disposition:approve") }
      : null;

  const transition = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await request(() => actions.transitionDisposition(confirm.id, confirm.to, note || undefined, grantAck));
    } catch (error) {
      toast.error("Could not update disposition", error instanceof Error ? error.message : undefined);
      return;
    } finally { setBusy(false); }
    const name = rows.find((r) => r.id === confirm.id)?.assetName;
    toast.success(confirm.to === "Completed" ? "Disposition completed" : confirm.to === "Approved" ? "Disposition approved" : confirm.to === "Rejected" ? "Disposition rejected" : "Submitted for review",
      confirm.to === "Completed" ? `${name} moved to the historical register as Disposed.` : name);
    setConfirm(null); setNote(""); setGrantAck(false);
  };

  const columns = useMemo<AppColumnDef<Row>[]>(() => [
    { id: "reference", accessorFn: (d) => d.reference ?? d.id, header: "Request", cell: (c) => <span className="font-medium text-ink-900 tabular">{c.getValue() as string}</span> },
    { accessorKey: "assetName", header: "Asset", cell: (c) => <div><div className="font-medium text-ink-900 flex items-center gap-1.5">{c.row.original.assetName}{c.row.original.grantId && <AlertTriangle className="h-3.5 w-3.5 text-warning-600" aria-label="Grant-restricted" />}</div><div className="text-[12px] text-ink-500 tabular">{c.row.original.assetId}</div></div> },
    { accessorKey: "method", header: "Method" },
    { accessorKey: "proposedDate", header: "Proposed Date", cell: (c) => fmtDate(c.getValue() as string) },
    { accessorKey: "nbv", header: "Net Book Value", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { accessorKey: "proceeds", header: "Proceeds", meta: { align: "right" }, cell: (c) => fmtUSD(c.getValue() as number) },
    { accessorKey: "gl", header: "Gain / (Loss)", meta: { align: "right" }, cell: (c) => { const v = c.getValue() as number; return <span className={v >= 0 ? "text-success-700" : "text-danger-700"}>{v < 0 ? `(${fmtUSD(-v)})` : fmtUSD(v)}</span>; } },
    { accessorKey: "status", header: "Status", cell: (c) => <DispositionBadge status={c.row.original.status} /> },
  ], []);

  return (
    <div>
      <PageHeader title="Asset Dispositions" scene="fire" description="Retire, sell, donate, transfer or scrap assets through a reviewed workflow. Disposed assets are kept in the historical register."
        actions={can("disposition:request") ? <Button icon={<Plus className="h-4 w-4" />} onClick={() => setOpen(true)}>New Disposition</Button> : undefined} />
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Pending Dispositions" value={rows.filter((d) => d.status === "Draft" || d.status === "Pending Review").length} sub="Draft or awaiting review" icon={<Hourglass className="h-4 w-4" />} tone="amber" />
        <StatCard label="Successfully Completed" value={rows.filter((d) => d.status === "Completed").length} sub="Recorded in the historical register" icon={<CheckCircle2 className="h-4 w-4" />} tone="green" />
        <StatCard label="Rejected Requests" value={rows.filter((d) => d.status === "Rejected").length} sub="Not completed; asset returned to prior status" icon={<X className="h-4 w-4" />} tone="amber" />
        <StatCard label="Assets Under Review" value={data.assets.filter((a) => a.status === "Pending Disposition").length} sub="Status: pending disposition" icon={<ClipboardList className="h-4 w-4" />} />
        <StatCard label="Recorded Disposal Proceeds" value={fmtUSD(rows.filter((d) => d.status === "Completed").reduce((s, d) => s + d.proceeds, 0))} sub="Completed dispositions" icon={<DollarSign className="h-4 w-4" />} tone="sky" />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 text-[12.5px] text-ink-500">
        <span className="font-medium text-ink-700">Workflow:</span>
        {FLOW.map((s, i) => <span key={s} className="flex items-center gap-2"><DispositionBadge status={s} />{i < FLOW.length - 1 && <span aria-hidden>→</span>}</span>)}
        <span className="ml-2">Methods: Sale · Retirement · Donation · Transfer · Scrap</span>
      </div>
      <Card>
        <Tabs className="px-4" value={tab} onChange={setTab} tabs={[{ value: "open", label: "In Progress", count: rows.filter((d) => !["Completed", "Rejected"].includes(d.status)).length }, { value: "completed", label: "Completed", count: rows.filter((d) => d.status === "Completed").length }, { value: "rejected", label: "Rejected", count: rows.filter((d) => d.status === "Rejected").length }, { value: "all", label: "All", count: rows.length }]} />
        <DataTable data={shown} columns={columns} getRowId={(d) => d.id} resetKey={tab} onRowClick={(d) => setSel(d.id)} caption="Asset dispositions" initialSort={[{ id: "proposedDate", desc: true }]}
          empty={<EmptyState icon={<Archive className="h-5 w-5" />} title={tab === "open" ? "No dispositions in progress" : "No dispositions"} body="Start a disposition from an asset’s detail page or with New Disposition." action={can("disposition:request") ? <Button onClick={() => setOpen(true)}>New Disposition</Button> : undefined} />} />
      </Card>

      <Drawer open={!!current} onClose={closeRecord} width="max-w-xl" title={current ? `${current.reference ?? current.id} · ${current.assetName}` : ""} description={current && <DispositionBadge status={current.status} />}
        footer={current && (() => {
          const n = nextAction(current);
          return (<>
            {(current.status === "Pending Review" || current.status === "Approved") && can("disposition:approve") && <Button variant="secondary" icon={<X className="h-4 w-4" />} onClick={() => setConfirm({ to: "Rejected", id: current.id })}>Reject</Button>}
            {n && <Button disabled={!n.perm} title={n.perm ? undefined : "Not permitted for your role"} icon={n.to === "Pending Review" ? <Send className="h-4 w-4" /> : <Check className="h-4 w-4" />} onClick={() => setConfirm({ to: n.to, id: current.id })}>{n.label}</Button>}
            {!n && <Button variant="secondary" onClick={closeRecord}>Close</Button>}
          </>);
        })()}>
        {current && (
          <div className="space-y-6">
            {current.status === "Rejected" && <Alert tone="red" title="Request rejected">This request was not completed. The asset has been returned to its prior status.</Alert>}
            <ol className="flex items-center gap-1.5" aria-label="Disposition workflow">
              {FLOW.map((s) => {
                const idx = FLOW.indexOf(current.status as DispositionStatus);
                const i = FLOW.indexOf(s);
                return <li key={s} className="flex-1"><div className={cn("h-1.5 rounded-full", current.status === "Rejected" ? "bg-danger-600/40" : i <= idx ? "bg-brand-500" : "bg-line")} /><div className={cn("mt-1.5 text-[12px] font-medium", i <= idx ? "text-ink-900" : "text-ink-400")}>{s}</div></li>;
              })}
            </ol>
            {grant && current.status !== "Completed" && <Alert tone="amber" title="Grant-restricted asset">{asset?.name} was funded by {grant.name} ({fmtUSD(asset?.grantAmount ?? 0)}). {grant.dispositionConditions} {current.grantReviewAcknowledged ? "Grant restriction review acknowledged by requester." : ""}</Alert>}
            <section>
              <h3 className="text-[13.5px] font-semibold mb-2">Request</h3>
              <dl className="grid grid-cols-2 gap-3 text-[13px]">
                {[["Method", current.method], ["Proposed date", fmtDate(current.proposedDate)], ["Requested by", current.requestedBy], ["Created", fmtDate(current.createdAt)]].map(([k, v]) => <div key={k}><dt className="text-ink-500">{k}</dt><dd className="text-ink-900">{v}</dd></div>)}
                <div className="col-span-2"><dt className="text-ink-500">Reason</dt><dd className="text-ink-900">{current.reason}</dd></div>
              </dl>
              {asset && <Link href={`/assets/${asset.id}`} className="mt-2 inline-block text-[13px] font-medium text-brand-600 hover:underline">Open asset record</Link>}
            </section>
            <section className="rounded-xl border border-line bg-canvas/60 p-4">
              <h3 className="text-[13.5px] font-semibold">Financial impact {current.snapshot ? "(recorded at completion)" : "(estimate)"}</h3>
              <dl className="mt-3 space-y-2 text-[13px]">
                {(() => {
                  const cost = current.snapshot?.cost ?? (asset ? grossCost(asset) : 0);
                  const acc = current.snapshot?.accumulated ?? (asset ? postedAccumulated(asset, current.proposedDate) : 0);
                  return [["Original asset cost", cost], ["Accumulated depreciation", -acc], ["Net book value", current.nbv], ["Disposal proceeds", current.proceeds], ["Disposal costs", -current.costs]].map(([k, v]) => <div key={k as string} className="flex justify-between"><dt className="text-ink-500">{k}</dt><dd className="tabular">{fmtUSD(v as number)}</dd></div>);
                })()}
                <div className="flex justify-between border-t border-line pt-2 font-semibold"><dt>Estimated {current.gl >= 0 ? "gain" : "loss"}</dt><dd className={cn("tabular", current.gl >= 0 ? "text-success-700" : "text-danger-700")}>{current.gl < 0 ? `(${fmtUSD(-current.gl)})` : fmtUSD(current.gl)}</dd></div>
              </dl>
            </section>
            <section>
              <h3 className="text-[13.5px] font-semibold mb-3">History</h3>
              <ol className="space-y-3">
                {current.history.map((h, i) => <li key={i} className="flex gap-3"><DispositionBadge status={h.status} /><div className="text-[12.5px] text-ink-500">{h.user} · {fmtDateTime(h.date)}{h.note && <div className="text-ink-700">{h.note}</div>}</div></li>)}
              </ol>
            </section>
          </div>
        )}
      </Drawer>

      <ConfirmDialog open={!!confirm} onClose={() => { if (!busy) { setConfirm(null); setNote(""); setGrantAck(false); } }} loading={busy} tone={confirm?.to === "Rejected" ? "danger" : "primary"}
        title={confirm?.to === "Completed" ? "Complete disposition?" : confirm?.to === "Approved" ? "Approve disposition?" : confirm?.to === "Rejected" ? "Reject disposition?" : "Submit for review?"}
        confirmLabel={confirm?.to === "Completed" ? "Complete disposition" : confirm?.to === "Approved" ? "Approve" : confirm?.to === "Rejected" ? "Reject" : "Submit"}
        body={<div className="space-y-3">
          <p>{confirm?.to === "Completed" ? "The asset will be marked Disposed as of the proposed date, removed from active balances and preserved in the historical register. This action is recorded in the audit trail." : confirm?.to === "Rejected" ? "The asset will return to its previous status." : "This status change is recorded in the audit trail."}</p>
          <label className="label" htmlFor="tr-note">Note (optional)</label>
          {grant && confirm?.to === "Pending Review" && <Checkbox checked={grantAck} onChange={setGrantAck} label="I reviewed the grant’s disposition conditions." />}
          <Textarea id="tr-note" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>}
        onConfirm={transition} />
      <DispositionModal open={open} onClose={() => setOpen(false)} onCreated={(id) => setSel(id)} />
    </div>
  );
}
