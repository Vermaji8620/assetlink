"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { AlertTriangle, Archive, Calculator, Download, FilePlus2, FileText, HandCoins, Pencil, ScanSearch, Trash2, Activity } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { useAssetRecord } from "@/hooks/useAssetRecord";
import { useReporting } from "@/hooks/useMetrics";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Alert, Badge, Button, Card, CardHeader, Checkbox, ConfirmDialog, EmptyState, KeyValue, Modal, Progress, Tabs, Textarea } from "@/components/ui";
import { AssetStatusBadge, useToast } from "@/components/feedback";
import { FileDrop } from "@/components/forms/FileDrop";
import { NbvLineChart } from "@/components/charts";
import { RecordNotFound } from "@/features/system/SystemPages";
import { DispositionModal } from "@/features/dispositions/DispositionModal";
import { annualSchedule, assetValues, depreciableBase, grossCost, isDepreciable } from "@/lib/depreciation";
import { buildPdf, savePdf } from "@/utils/export";
import { cn, fmtBytes, fmtDate, fmtDateTime, fmtUSD } from "@/utils/format";
import type { AssetDocument } from "@/types";

type Tab = "overview" | "depreciation" | "documents" | "grant" | "activity";
const INDICATORS = [
  "Evidence of physical damage or deterioration",
  "Change in legal or environmental factors affecting use",
  "Technological development or obsolescence",
  "Change in manner or expected duration of use",
  "Construction stoppage or significant cost overrun",
];

export function AssetDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { data, org, can, actions, user, state } = useApp();
  const r = useReporting();
  const router = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("overview");
  const [docOpen, setDocOpen] = useState(false);
  const [newDocs, setNewDocs] = useState<AssetDocument[]>([]);
  const [impOpen, setImpOpen] = useState(false);
  const [checked, setChecked] = useState<string[]>([]);
  const [impNote, setImpNote] = useState("");
  const [disposeOpen, setDisposeOpen] = useState(false);
  const [grantWarn, setGrantWarn] = useState(false);
  const [removeDoc, setRemoveDoc] = useState<AssetDocument | null>(null);
  const [busy, setBusy] = useState(false);

  const { asset, loading, error } = useAssetRecord(id);
  const schedule = useMemo(() => (asset ? annualSchedule(asset, org.fiscalYearStartMonth) : []), [asset, org.fiscalYearStartMonth]);
  if (loading) return <p role="status">Loading asset…</p>;
  if (error) return <Alert tone="red">{error}</Alert>;
  if (!asset) return <RecordNotFound kind="Asset" back="/assets" />;

  const asOf = asset.status === "Disposed" && asset.disposal ? asset.disposal.date : r.asOf;
  const v = assetValues(asset, asOf);
  const grant = data.grants.find((g) => g.id === asset.grantId);
  const history = data.audit.filter((a) => a.recordId === asset.id || a.description.includes(asset.name));
  const disposition = data.dispositions.find((d) => d.assetId === asset.id);
  const depreciable = isDepreciable(asset.method);
  const lifePct = depreciable && asset.usefulLifeYears && v.remainingMonths !== null ? 100 - (v.remainingMonths / (asset.usefulLifeYears * 12)) * 100 : 0;
  const pending = depreciable && asset.status !== "Draft" && (!asset.usefulLifeYears || asset.depreciatedThrough < (data.registerAsOf ?? r.posted));

  const downloadSummary = () => {
    const doc = buildPdf({
      org: `${org.name} — ${org.department}`, title: `Asset Summary: ${asset.name}`, subtitle: `${asset.id} · Values as of ${fmtDate(asOf)}`, generatedBy: `${user.firstName} ${user.lastName}`,
      sections: [
        { heading: "Asset information", keyValues: [["Category", asset.category], ["Department", asset.department], ["Location", asset.location], ["Responsible person", asset.responsible], ["Status", asset.status], ["Condition", asset.condition], ["Acquisition date", fmtDate(asset.acquisitionDate)], ["In-service date", fmtDate(asset.inServiceDate)]] },
        { heading: "Financial summary", keyValues: [["Acquisition cost", fmtUSD(asset.acquisitionCost)], ["Additional capitalized costs", fmtUSD(asset.additionalCosts)], ["Salvage value", fmtUSD(asset.salvageValue)], ["Method", asset.method], ["Useful life", asset.usefulLifeYears ? `${asset.usefulLifeYears} years` : "Not applicable"], ["Accumulated depreciation", fmtUSD(v.accumulated, true)], ["Net book value", fmtUSD(v.nbv, true)], ["Depreciation posted through", fmtDate(asset.depreciatedThrough)]] },
        ...(schedule.length ? [{ heading: "Depreciation schedule", table: { head: ["Fiscal year", "Beginning NBV", "Depreciation", "Accumulated", "Ending NBV", "Status"], body: schedule.map((s) => [s.label, fmtUSD(s.beginning, true), fmtUSD(s.depreciation, true), fmtUSD(s.accumulated, true), fmtUSD(s.ending, true), s.posted ? "Posted" : "Projected"]), rightAlignFrom: 1 } }] : []),
        ...(grant ? [{ heading: "Grant information", paragraphs: [`${grant.name} (${grant.id}), ${grant.funder}. Grant-funded amount: ${fmtUSD(asset.grantAmount ?? 0)}.`, `Restrictions: ${asset.restrictions ?? grant.restrictions.map((x) => x.text).join(" ")}`] }] : []),
        { paragraphs: ["Unaudited. Generated from the AssetLink capital asset register."] },
      ],
    });
    savePdf(doc, `AssetLink_${asset.id}_Summary.pdf`);
    actions.logExport("Asset", `Downloaded asset summary for ${asset.name}`);
    toast.success("Asset summary downloaded");
  };

  const startDisposition = () => (grant ? setGrantWarn(true) : setDisposeOpen(true));
  const chartData = schedule.map((s) => ({ label: s.label.replace("FY ", ""), ending: s.ending, accumulated: s.accumulated }));

  return (
    <div>
      <PageHeader
        title={asset.name}
        description={<span className="tabular">Asset ID: {asset.id}</span>}
        meta={<>
          <AssetStatusBadge status={asset.status} fully={v.fully} />
          <Badge>{asset.category}</Badge>
          {grant && <Badge tone="sky">Grant-funded</Badge>}
          {asset.impairmentFlag && <Badge tone="amber">Impairment indicator</Badge>}
        </>}
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={downloadSummary}>Download Summary</Button>
          {can("asset:write") && asset.status !== "Disposed" && <Button variant="secondary" icon={<FilePlus2 className="h-4 w-4" />} onClick={() => { setNewDocs([]); setDocOpen(true); }}>Add Document</Button>}
          {can("asset:write") && asset.status !== "Disposed" && (!state.live || asset.status !== "Draft") && <Button variant="secondary" icon={<ScanSearch className="h-4 w-4" />} onClick={() => { setChecked([]); setImpNote(""); setImpOpen(true); }}>Review Impairment</Button>}
          {can("disposition:request") && asset.status !== "Disposed" && asset.status !== "Pending Disposition" && <Button variant="secondary" icon={<Archive className="h-4 w-4" />} onClick={startDisposition}>Initiate Disposition</Button>}
          {can("asset:write") && asset.status !== "Disposed" && <Button icon={<Pencil className="h-4 w-4" />} href={`/assets/${asset.id}/edit`}>Edit Asset</Button>}
        </>}
      />

      {asset.status === "Disposed" && asset.disposal && <div className="mb-5"><Alert tone="blue" title="Historical record">Disposed by {asset.disposal.method.toLowerCase()} on {fmtDate(asset.disposal.date)}. Values below are as of the disposal date.</Alert></div>}
      {asset.status === "Pending Disposition" && disposition && <div className="mb-5"><Alert tone="amber" title={`Disposition ${disposition.status.toLowerCase()}`}>{disposition.method} proposed for {fmtDate(disposition.proposedDate)}. <Link className="font-medium underline" href="/dispositions">View in Asset Dispositions</Link></Alert></div>}
      {pending && asset.status !== "Disposed" && (
        <div className="mb-5"><Alert tone="amber" title={asset.usefulLifeYears ? "Depreciation pending calculation" : "Missing useful life"}>
          {asset.usefulLifeYears ? `Depreciation is posted through ${fmtDate(asset.depreciatedThrough)}; the organization is posted through ${fmtDate(r.posted)}.` : "Depreciation cannot be calculated until an estimated useful life is set."}{" "}
          {asset.usefulLifeYears ? (can("depreciation:run") && <Link className="font-medium underline" href={`/depreciation?run=1&asset=${asset.id}`}>Run depreciation</Link>) : (can("asset:write") && <Link className="font-medium underline" href={`/assets/${asset.id}/edit`}>Configure depreciation</Link>)}
        </Alert></div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
        <StatCard label="Acquisition Cost" value={fmtUSD(grossCost(asset))} sub={asset.additionalCosts ? `Includes ${fmtUSD(asset.additionalCosts)} additional costs` : `Acquired ${fmtDate(asset.acquisitionDate)}`} />
        <StatCard label="Accumulated Depreciation" value={fmtUSD(v.accumulated, true)} sub={depreciable ? `As of ${fmtDate(asOf)}` : "Not depreciated"} tone="neutral" />
        <StatCard label="Current Net Book Value" value={fmtUSD(v.nbv, true)} sub={`As of ${fmtDate(asOf)}`} tone="sky" />
        <div className="card p-4 sm:p-5">
          <div className="text-[13px] font-medium text-ink-500">Remaining Useful Life</div>
          <div className="mt-2 text-[22px] font-semibold tabular">{v.remainingMonths === null ? "—" : `${Math.floor(v.remainingMonths / 12)}y ${v.remainingMonths % 12}m`}</div>
          {v.remainingMonths !== null ? <div className="mt-2"><Progress value={lifePct} label="Useful life consumed" /><div className="mt-1 text-[12px] text-ink-500">{lifePct.toFixed(0)}% of {asset.usefulLifeYears}-year life consumed</div></div> : <div className="mt-1 text-[12.5px] text-ink-500">{asset.method === "Modified Approach" ? "Modified approach" : asset.method === "Non-Depreciable" ? "Non-depreciable" : "Useful life not set"}</div>}
        </div>
      </div>

      <Card>
        <Tabs className="px-4" value={tab} onChange={setTab} tabs={[
          { value: "overview", label: "Overview" }, { value: "depreciation", label: "Depreciation" }, { value: "documents", label: "Documents", count: asset.documents.length },
          { value: "grant", label: "Grant Information" }, { value: "activity", label: "Activity History", count: history.length },
        ]} />
        <div className="p-5 sm:p-6">
          {tab === "overview" && (
            <div className="grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="text-[14px] font-semibold mb-4">General information</h3>
                <KeyValue items={[
                  { label: "Category", value: asset.category }, { label: "Department", value: asset.department }, { label: "Location", value: asset.location },
                  { label: "Responsible person", value: asset.responsible }, { label: "Serial number", value: asset.serialNumber || "—" }, { label: "Condition", value: asset.condition },
                  { label: "Description", value: asset.description || "—" },
                ]} />
              </div>
              <div>
                <h3 className="text-[14px] font-semibold mb-4">Financial details</h3>
                <KeyValue items={[
                  { label: "Acquisition date", value: fmtDate(asset.acquisitionDate) }, { label: "In-service date", value: fmtDate(asset.inServiceDate) },
                  { label: "Acquisition cost", value: fmtUSD(asset.acquisitionCost) }, { label: "Capitalizable additional costs", value: fmtUSD(asset.additionalCosts) },
                  { label: "Salvage value", value: fmtUSD(asset.salvageValue) }, { label: "Depreciable base", value: depreciable ? fmtUSD(depreciableBase(asset)) : "—" },
                  { label: "Depreciation method", value: asset.method + (asset.method === "Declining Balance" ? ` (${(asset.decliningRate ?? 2) * 100}%)` : "") },
                  { label: "Estimated useful life", value: asset.usefulLifeYears ? `${asset.usefulLifeYears} years` : depreciable ? <span className="text-warning-700 font-medium">Not set</span> : "—" },
                  ...(asset.method === "Units of Production" ? [{ label: "Lifetime units", value: asset.totalUnits?.toLocaleString() ?? "—" }, { label: "Units used to date", value: asset.unitsUsed?.toLocaleString() ?? "—" }] : []),
                  { label: "Funding source", value: asset.fundingSource },
                ]} />
              </div>
            </div>
          )}

          {tab === "depreciation" && (
            depreciable && schedule.length ? (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="text-[13.5px] text-ink-500">{asset.method} · {asset.usefulLifeYears}-year life · Posted through <span className="font-medium text-ink-900">{fmtDate(asset.depreciatedThrough)}</span> · Next month ≈ <span className="font-medium text-ink-900 tabular">{fmtUSD(v.monthly, true)}</span></div>
                  <div className="flex gap-2">
                    {can("asset:write") && asset.status !== "Disposed" && <Button size="sm" variant="secondary" icon={<Pencil className="h-3.5 w-3.5" />} href={`/assets/${asset.id}/edit`}>Configure depreciation</Button>}
                    {can("depreciation:run") && asset.status !== "Disposed" && <Button size="sm" icon={<Calculator className="h-3.5 w-3.5" />} href={`/depreciation?run=1&asset=${asset.id}`}>Run calculation</Button>}
                  </div>
                </div>
                <div className="rounded-xl border border-line p-3"><NbvLineChart data={chartData} /></div>
                <div className="relative overflow-x-auto rounded-xl border border-line">
                  <table className="w-full">
                    <thead><tr><th className="th">Fiscal year</th><th className="th">Period end</th><th className="th text-right">Beginning NBV</th><th className="th text-right">Depreciation</th><th className="th text-right">Accumulated</th><th className="th text-right">Ending NBV</th><th className="th">Status</th></tr></thead>
                    <tbody>
                      {schedule.map((s) => (
                        <tr key={s.label} className={cn(!s.posted && "text-ink-500")}>
                          <td className="td font-medium text-ink-900">{s.label}</td><td className="td">{fmtDate(s.periodEnd)}</td>
                          <td className="td text-right tabular">{fmtUSD(s.beginning, true)}</td><td className="td text-right tabular">{fmtUSD(s.depreciation, true)}</td>
                          <td className="td text-right tabular">{fmtUSD(s.accumulated, true)}</td><td className="td text-right tabular font-medium text-ink-900">{fmtUSD(s.ending, true)}</td>
                          <td className="td">{s.posted ? <Badge tone="green">Posted</Badge> : <Badge>Projected</Badge>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="text-[12.5px] text-ink-500">Projected carrying values assume the current configuration and never fall below the {fmtUSD(asset.salvageValue)} salvage value.</p>
              </div>
            ) : (
              <EmptyState icon={<Calculator className="h-5 w-5" />} title={depreciable ? "No depreciation schedule yet" : "Not depreciated"}
                body={asset.method === "Modified Approach" ? "This infrastructure asset is reported under the GASB 34 modified approach. Condition is tracked instead of depreciation." : asset.method === "Non-Depreciable" ? "Non-depreciable assets such as land are carried at historical cost." : "Set an estimated useful life to generate the schedule."}
                action={depreciable && can("asset:write") ? <Button href={`/assets/${asset.id}/edit`}>Configure depreciation</Button> : asset.method === "Modified Approach" ? <Button href={`/infrastructure/${asset.id}`}>View condition assessments</Button> : undefined} />
            )
          )}

          {tab === "documents" && (
            asset.documents.length ? (
              <ul className="divide-y divide-line rounded-xl border border-line">
                {asset.documents.map((d) => (
                  <li key={d.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="grid h-9 w-9 place-items-center rounded-lg bg-brand-50 text-brand-600"><FileText className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1"><div className="truncate text-[13.5px] font-medium text-ink-900">{d.name}</div><div className="text-[12px] text-ink-500">{d.kind} · {fmtBytes(d.size)} · {d.uploadedBy} · {fmtDate(d.uploadedAt)}</div></div>
                    {state.live && <Button size="sm" variant="ghost" icon={<Download className="h-4 w-4" />} aria-label={"Download " + d.name} onClick={async () => {
                      try { await actions.downloadDocument(d.id); }
                      catch (error) { toast.error("Download failed", error instanceof Error ? error.message : undefined); }
                    }} />}
                    {can("asset:write") && asset.status !== "Disposed" && <button aria-label={`Remove ${d.name}`} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-danger-50 hover:text-danger-600" onClick={() => setRemoveDoc(d)}><Trash2 className="h-4 w-4" /></button>}
                  </li>
                ))}
              </ul>
            ) : <EmptyState icon={<FileText className="h-5 w-5" />} title="No supporting documents" body="Attach invoices, photographs, agreements or inspection reports to support audit review." action={can("asset:write") && asset.status !== "Disposed" ? <Button onClick={() => { setNewDocs([]); setDocOpen(true); }}>Add Document</Button> : undefined} />
          )}

          {tab === "grant" && (
            grant ? (
              <div className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <Link href={`/grants/${grant.id}`} className="text-[15px] font-semibold text-ink-900 hover:text-brand-600">{grant.name}</Link>
                    <div className="text-[13px] text-ink-500">{grant.id} · {grant.funder} · {fmtDate(grant.startDate)} – {fmtDate(grant.endDate)}</div>
                  </div>
                  <Button size="sm" variant="secondary" href={`/grants/${grant.id}`}>Open grant</Button>
                </div>
                <KeyValue cols={3} items={[{ label: "Grant-funded amount", value: fmtUSD(asset.grantAmount ?? 0) }, { label: "Share of asset cost", value: `${(((asset.grantAmount ?? 0) / grossCost(asset)) * 100).toFixed(1)}%` }, { label: "Grant award", value: fmtUSD(grant.award) }]} />
                <div><h4 className="text-[13.5px] font-semibold mb-1.5">Funding restrictions</h4><p className="text-[13.5px] text-ink-700">{asset.restrictions || grant.restrictions.map((x) => x.text).join(" ")}</p></div>
                <div><h4 className="text-[13.5px] font-semibold mb-1.5">Disposition requirements</h4><p className="text-[13.5px] text-ink-700">{asset.dispositionRequirements || grant.dispositionConditions}</p></div>
                <div><h4 className="text-[13.5px] font-semibold mb-1.5">Required documentation</h4><ul className="list-disc pl-5 text-[13.5px] text-ink-700 space-y-0.5">{grant.requiredDocs.map((d) => <li key={d}>{d}</li>)}</ul></div>
              </div>
            ) : <EmptyState icon={<HandCoins className="h-5 w-5" />} title="Not grant-funded" body={`Funded by ${asset.fundingSource}. Associate this asset with a grant from the grant’s detail page or by editing the asset.`} action={can("asset:write") && asset.status !== "Disposed" ? <Button variant="secondary" href={`/assets/${asset.id}/edit`}>Edit funding</Button> : undefined} />
          )}

          {tab === "activity" && (
            history.length ? (
              <ol className="space-y-0">
                {history.map((h, i) => (
                  <li key={h.id} className="relative flex gap-3 pb-5">
                    {i < history.length - 1 && <span className="absolute left-[15px] top-8 bottom-0 w-px bg-line" aria-hidden />}
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><Activity className="h-3.5 w-3.5" /></span>
                    <div className="min-w-0">
                      <div className="text-[13.5px] text-ink-900">{h.description}</div>
                      <div className="text-[12px] text-ink-500">{h.user} · {fmtDateTime(h.timestamp)}</div>
                      {h.changes && h.changes.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 text-[12.5px]">
                          {h.changes.map((c) => <li key={c.field} className="text-ink-500"><span className="font-medium text-ink-700">{c.field}:</span> <span className="line-through decoration-ink-300">{c.from}</span> → <span className="text-ink-900">{c.to}</span></li>)}
                        </ul>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            ) : <EmptyState icon={<Activity className="h-5 w-5" />} title="No recorded activity" body="Changes to this asset will appear here." />
          )}
        </div>
      </Card>

      <Modal open={docOpen} onClose={() => { if (!busy) setDocOpen(false); }} title="Add Documents" description={`Attach supporting documents to ${asset.name}.`}
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setDocOpen(false)}>Cancel</Button><Button disabled={!newDocs.length} loading={busy} onClick={async () => { setBusy(true);
          try {
            await actions.addAssetDocuments(asset.id, newDocs);
            setDocOpen(false); setTab("documents"); toast.success("Documents uploaded");
          } catch (error) {
            toast.error("Could not upload all documents", error instanceof Error ? error.message : undefined);
          } finally { setBusy(false); } }}>Upload</Button></>}>
        <FileDrop keepFiles={state.live} disabled={busy} value={newDocs} onChange={setNewDocs} uploadedBy={`${user.firstName} ${user.lastName}`} />
      </Modal>

      <Modal open={impOpen} onClose={() => setImpOpen(false)} title="Review Impairment Indicators" description="Identify events or changes in circumstances that may indicate a significant, unexpected decline in service utility."
        footer={<><Button variant="secondary" onClick={() => setImpOpen(false)}>Cancel</Button><Button loading={busy} onClick={async () => {
          setBusy(true);
          try {
            await actions.reviewImpairment(asset.id, checked, impNote);
            setImpOpen(false);
            toast.success(checked.length ? "Impairment indicators recorded" : "Review recorded");
          } catch (error) {
            toast.error("Could not record review", error instanceof Error ? error.message : undefined);
          } finally { setBusy(false); }
        }}>Record review</Button></>}>
        <div className="space-y-3">
          {INDICATORS.map((i) => <Checkbox key={i} label={i} checked={checked.includes(i)} onChange={(x) => setChecked((c) => (x ? [...c, i] : c.filter((y) => y !== i)))} />)}
          <div className="pt-2"><label className="label" htmlFor="imp-note">Review notes</label><Textarea id="imp-note" value={impNote} onChange={(e) => setImpNote(e.target.value)} placeholder="Describe the evidence reviewed." /></div>
          <p className="text-[12.5px] text-ink-500">Indicators prompt a financial review; they are not an impairment determination.</p>
        </div>
      </Modal>

      <ConfirmDialog open={grantWarn} onClose={() => setGrantWarn(false)} title="Grant-restricted asset" confirmLabel="Continue to disposition"
        body={<div className="space-y-2"><div className="flex gap-2 text-warning-700"><AlertTriangle className="h-4 w-4 mt-1 shrink-0" /><span>{asset.name} is funded in part by <b>{grant?.name}</b> ({fmtUSD(asset.grantAmount ?? 0)}).</span></div><p>{grant?.dispositionConditions}</p></div>}
        onConfirm={() => { setGrantWarn(false); setDisposeOpen(true); }} />
      <ConfirmDialog open={!!removeDoc} onClose={() => setRemoveDoc(null)} tone="danger" title="Remove document?" confirmLabel="Remove"
        body={<>Remove <b>{removeDoc?.name}</b> from this asset? The removal is recorded in the audit trail.</>}
        loading={busy} onConfirm={async () => {
          if (!removeDoc) return;
          setBusy(true);
          try { await actions.removeAssetDocument(asset.id, removeDoc.id); setRemoveDoc(null); toast.success("Document removed"); }
          catch (error) { toast.error("Could not remove document", error instanceof Error ? error.message : undefined); }
          finally { setBusy(false); }
        }} />
      <DispositionModal open={disposeOpen} onClose={() => setDisposeOpen(false)} assetId={asset.id} onCreated={() => router.push("/dispositions")} />
    </div>
  );
}
