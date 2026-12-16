"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Download, FileText, Link2, Pencil, Plus, ShieldAlert, Unlink, UploadCloud, Activity, FileBarChart, Trash2 } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader, StatCard } from "@/components/layout/PageHeader";
import { Alert, Button, Card, CardHeader, ConfirmDialog, EmptyState, Field, Input, KeyValue, Modal, Progress, Select, Textarea } from "@/components/ui";
import { AssetStatusBadge, GrantBadge, useToast } from "@/components/feedback";
import { FileDrop } from "@/components/forms/FileDrop";
import { RecordNotFound } from "@/features/system/SystemPages";
import { GrantFormModal } from "./GrantFormModal";
import { grossCost } from "@/lib/depreciation";
import { accountApi } from "@/services/accountApi";
import { buildPdf, savePdf } from "@/utils/export";
import { fmtBytes, fmtDate, fmtDateTime, fmtUSD } from "@/utils/format";
import type { AssetDocument, Grant } from "@/types";

export function GrantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, org, can, actions, user, state } = useApp();
  const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [assoc, setAssoc] = useState(false);
  const [assocAsset, setAssocAsset] = useState("");
  const [assocAmount, setAssocAmount] = useState("");
  const [assocErr, setAssocErr] = useState<string | null>(null);
  const [restr, setRestr] = useState(false);
  const [restrText, setRestrText] = useState("");
  const [restrDate, setRestrDate] = useState("");
  const [upload, setUpload] = useState(false);
  const [docs, setDocs] = useState<AssetDocument[]>([]);
  const [unlink, setUnlink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [removeDoc, setRemoveDoc] = useState<AssetDocument | null>(null);
  const restrictionOperation = useRef<{ input: string; id: string } | null>(null);
  const [remote, setRemote] = useState<{ id: string; grant?: Grant; error?: string }>();
  const cached = data.grants.find((item) => item.id === id);
  useEffect(() => {
    if (!state.live || cached) return;
    const controller = new AbortController();
    void accountApi<Grant>("/grants/" + encodeURIComponent(id), undefined, "GET", org.id, controller.signal)
      .then((grant) => { if (!controller.signal.aborted) setRemote({ id, grant }); })
      .catch((error: { status?: number; message?: string }) => {
        if (!controller.signal.aborted) setRemote({ id, error: error.status === 404 ? undefined : error.message ?? "Could not load the grant." });
      });
    return () => controller.abort();
  }, [cached, id, org.id, state.live]);
  const result = remote?.id === id ? remote : undefined;
  const grant = cached ?? result?.grant;
  if (!grant && state.live && !result) return <p role="status">Loading grant…</p>;
  if (result?.error && !cached) return <Alert tone="red">{result.error}</Alert>;
  if (!grant) return <RecordNotFound kind="Grant" back="/grants" />;
  const linked = data.assets.filter((a) => a.grantId === grant.id);
  const allocated = grant.allocated ?? linked.reduce((s, a) => s + (a.grantAmount ?? 0), 0);
  const remaining = (Math.round(grant.award * 100) - Math.round(allocated * 100)) / 100;
  const candidates = data.assets.filter((a) => !a.grantId && a.status !== "Disposed" && a.status !== "Draft");
  const write = can("grant:write");

  const exportSummary = () => {
    const doc = buildPdf({
      org: `${org.name} — ${org.department}`, title: `Grant Summary: ${grant.name}`, subtitle: `${grant.id} · ${grant.funder} · ${fmtDate(grant.startDate)} – ${fmtDate(grant.endDate)}`, generatedBy: `${user.firstName} ${user.lastName}`,
      sections: [
        { heading: "Funding", keyValues: [["Award amount", fmtUSD(grant.award)], ["Allocated to assets", fmtUSD(allocated)], ["Remaining unallocated", fmtUSD(remaining)], ["Status", grant.status]] },
        { heading: "Associated capital assets", table: { head: ["Asset ID", "Asset", "Asset cost", "Grant-funded amount", "Status"], body: linked.map((a) => [a.id, a.name, fmtUSD(grossCost(a)), fmtUSD(a.grantAmount ?? 0), a.status]), foot: ["", "Total", fmtUSD(linked.reduce((s, a) => s + grossCost(a), 0)), fmtUSD(allocated), ""], rightAlignFrom: 2 } },
        { heading: "Restrictions", paragraphs: grant.restrictions.map((r, i) => `${i + 1}. ${r.text}${r.reviewDate ? ` (review by ${fmtDate(r.reviewDate)})` : ""}`) },
        { heading: "Disposition conditions", paragraphs: [grant.dispositionConditions] },
        { heading: "Required documentation", paragraphs: grant.requiredDocs.map((d) => `• ${d}`) },
      ],
    });
    savePdf(doc, `AssetLink_Grant_${grant.id}.pdf`);
    actions.logExport("Grant", `Exported grant summary for ${grant.name}`);
    toast.success("Grant summary downloaded");
  };

  const doAssociate = async () => {
    const a = data.assets.find((x) => x.id === assocAsset);
    const amt = Number(assocAmount);
    if (!a) return setAssocErr("Select an asset.");
    if (!(amt > 0)) return setAssocErr("Enter a grant-funded amount greater than $0.");
    if (Math.round(amt * 100) > Math.round(grossCost(a) * 100)) return setAssocErr(`Amount can’t exceed the asset’s cost (${fmtUSD(grossCost(a))}).`);
    const available = remaining + (a.grantId === grant.id ? a.grantAmount ?? 0 : 0);
    if (Math.round(amt * 100) > Math.round(available * 100)) return setAssocErr(`Amount exceeds the unallocated grant balance (${fmtUSD(remaining)}).`);
    setBusy(true);
    try {
      await actions.associateAsset(grant.id, a.id, amt);
      setAssoc(false);
      toast.success("Grant allocation saved");
    } catch (error) {
      setAssocErr(error instanceof Error ? error.message : "Could not update the allocation.");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={grant.name} description={<span><span className="tabular">{grant.id}</span> · {grant.funder} · {grant.program}</span>} meta={<GrantBadge status={grant.status} />}
        actions={<>
          <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={exportSummary}>Export Grant Summary</Button>
          <Button variant="secondary" icon={<FileBarChart className="h-4 w-4" />} href="/reports?report=grant-assets">Grant-Funded Asset Report</Button>
          {write && <Button variant="secondary" icon={<Pencil className="h-4 w-4" />} onClick={() => setEdit(true)}>Edit Grant</Button>}
          {write && <Button icon={<Link2 className="h-4 w-4" />} onClick={() => { setAssocAsset(""); setAssocAmount(""); setAssocErr(null); setAssoc(true); }} disabled={grant.status === "Closed"}>Associate Asset</Button>}
        </>} />

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Award Amount" value={fmtUSD(grant.award, true)} sub={`${fmtDate(grant.startDate)} – ${fmtDate(grant.endDate)}`} />
        <StatCard label="Allocated Funding" value={fmtUSD(allocated, true)} sub={`${linked.length} associated assets`} tone="sky" />
        <div className="card p-4 sm:p-5">
          <div className="text-[13px] font-medium text-ink-500">Remaining Unallocated</div>
          <div className="mt-2 text-[22px] font-semibold tabular">{fmtUSD(remaining, true)}</div>
          <div className="mt-2"><Progress value={allocated} max={grant.award || 1} label="Share of award allocated" /></div>
          <div className="mt-1 text-[12px] text-ink-500">{((allocated / (grant.award || 1)) * 100).toFixed(1)}% allocated</div>
        </div>
      </div>

      <Card>
        <CardHeader title="Associated Capital Assets" description="Grant allocations reconcile to the assets below" />
        {linked.length ? (
          <div className="relative overflow-x-auto mt-3">
            <table className="w-full">
              <thead><tr><th className="th">Asset</th><th className="th">Department</th><th className="th text-right">Asset cost</th><th className="th text-right">Grant-funded</th><th className="th text-right">Share</th><th className="th">Status</th>{write && <th className="th"><span className="sr-only">Actions</span></th>}</tr></thead>
              <tbody>
                {linked.map((a) => (
                  <tr key={a.id}>
                    <td className="td"><Link href={`/assets/${a.id}`} className="font-medium text-ink-900 hover:text-brand-600">{a.name}</Link><div className="text-[12px] text-ink-500 tabular">{a.id}</div></td>
                    <td className="td">{a.department}</td>
                    <td className="td text-right tabular">{fmtUSD(grossCost(a))}</td>
                    <td className="td text-right tabular font-medium text-ink-900">{fmtUSD(a.grantAmount ?? 0)}</td>
                    <td className="td text-right tabular">{(((a.grantAmount ?? 0) / grossCost(a)) * 100).toFixed(0)}%</td>
                    <td className="td"><AssetStatusBadge status={a.status} /></td>
                    {write && <td className="td text-right">{state.live && grant.status !== "Closed" && a.status !== "Disposed" && <Button size="sm" variant="ghost" onClick={() => {
                      setAssocAsset(a.id); setAssocAmount(String(a.grantAmount ?? "")); setAssocErr(null); setAssoc(true);
                    }}>Edit amount</Button>}<Button size="sm" variant="ghost" icon={<Unlink className="h-3.5 w-3.5" />} onClick={() => setUnlink(a.id)} disabled={a.status === "Disposed"}>Remove</Button></td>}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr className="font-semibold"><td className="td" colSpan={2}>Total</td><td className="td text-right tabular">{fmtUSD(linked.reduce((s, a) => s + grossCost(a), 0))}</td><td className="td text-right tabular">{fmtUSD(allocated)}</td><td className="td" colSpan={write ? 3 : 2} /></tr></tfoot>
            </table>
          </div>
        ) : <EmptyState icon={<Link2 className="h-5 w-5" />} title="No associated assets" body="Associate capital assets purchased with this grant to track restrictions and allocations." action={write && grant.status !== "Closed" ? <Button onClick={() => setAssoc(true)}>Associate Asset</Button> : undefined} />}
      </Card>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Restrictions" description="Funding restrictions that apply to associated assets" actions={write ? <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => { restrictionOperation.current = null; setRestrText(""); setRestrDate(""); setRestr(true); }}>Add Restriction</Button> : undefined} />
          <ul className="px-5 pb-5 pt-3 space-y-2.5">
            {grant.restrictions.map((r) => (
              <li key={r.id} className="flex gap-3 rounded-xl border border-line p-3">
                <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-brand-500" />
                <div><div className="text-[13.5px] text-ink-900">{r.text}</div>{r.reviewDate && <div className="text-[12px] text-ink-500 mt-0.5">Review by {fmtDate(r.reviewDate)}</div>}</div>
              </li>
            ))}
            {!grant.restrictions.length && <li className="text-[13px] text-ink-500">No restrictions recorded.</li>}
          </ul>
          <div className="px-5 pb-5">
            <h4 className="text-[13.5px] font-semibold mb-1.5">Disposition conditions</h4>
            <p className="text-[13.5px] text-ink-700">{grant.dispositionConditions}</p>
          </div>
        </Card>
        <Card>
          <CardHeader title="Documentation" description="Required documentation and supporting files" actions={write ? <Button size="sm" variant="secondary" icon={<UploadCloud className="h-3.5 w-3.5" />} onClick={() => { setDocs([]); setUpload(true); }}>Upload Document</Button> : undefined} />
          <div className="px-5 pb-5 pt-3">
            <h4 className="text-[12.5px] font-medium uppercase tracking-wide text-ink-400 mb-2">Required</h4>
            <ul className="space-y-1.5 text-[13.5px] text-ink-700 list-disc pl-5">{grant.requiredDocs.map((d) => <li key={d}>{d}</li>)}</ul>
            <h4 className="text-[12.5px] font-medium uppercase tracking-wide text-ink-400 mt-5 mb-2">On file</h4>
            <ul className="space-y-2">
              {grant.documents.map((d) => <li key={d.id} className="flex items-center gap-2.5 text-[13px]">
                <FileText className="h-4 w-4 text-brand-500" />
                <span className="truncate flex-1">{d.name}</span>
                <span className="text-[12px] text-ink-500">{fmtBytes(d.size)} · {fmtDate(d.uploadedAt)}</span>
                {state.live && <Button size="sm" variant="ghost" aria-label={"Download " + d.name} icon={<Download className="h-4 w-4" />} onClick={async () => {
                  try { await actions.downloadDocument(d.id); }
                  catch (error) { toast.error("Download failed", error instanceof Error ? error.message : undefined); }
                }} />}
                {state.live && write && <Button size="sm" variant="ghost" aria-label={"Remove " + d.name} icon={<Trash2 className="h-4 w-4" />} onClick={() => setRemoveDoc(d)} />}
              </li>)}
            </ul>
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card className="p-5">
          <h3 className="text-[15px] font-semibold mb-4">Grant Overview</h3>
          <KeyValue items={[{ label: "Funding organization", value: grant.funder }, { label: "Program", value: grant.program }, { label: "Period of performance", value: `${fmtDate(grant.startDate)} – ${fmtDate(grant.endDate)}` }, { label: "Status", value: grant.status }]} />
        </Card>
        <Card>
          <CardHeader title="Activity History" />
          <ol className="px-5 pb-5 pt-3 space-y-3">
            {grant.history.map((h, i) => <li key={i} className="flex gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-600"><Activity className="h-3.5 w-3.5" /></span><div><div className="text-[13px] text-ink-900">{h.text}</div><div className="text-[12px] text-ink-500">{h.user} · {fmtDateTime(h.date)}</div></div></li>)}
          </ol>
        </Card>
      </div>

      <GrantFormModal open={edit} onClose={() => setEdit(false)} grant={grant} minAward={allocated} />
      <Modal open={assoc} onClose={() => setAssoc(false)} title="Associate Asset" description={`Unallocated balance: ${fmtUSD(remaining)}`}
        footer={<><Button variant="secondary" onClick={() => setAssoc(false)}>Cancel</Button><Button loading={busy} onClick={doAssociate}>Associate</Button></>}>
        <div className="space-y-4">
          {assocErr && <Alert tone="red">{assocErr}</Alert>}
          <Field label="Asset" htmlFor="as-asset" required>
            <Select id="as-asset" value={assocAsset} onChange={(e) => { setAssocAsset(e.target.value); const a = data.assets.find((x) => x.id === e.target.value); if (a) setAssocAmount(String(a.grantId === grant.id ? a.grantAmount : Math.min(grossCost(a), remaining))); }}>
              <option value="">Select an asset without grant funding…</option>
              {[...candidates, ...linked.filter((a) => state.live && a.status !== "Disposed")].map((a) => <option key={a.id} value={a.id}>{a.id} — {a.name} ({fmtUSD(grossCost(a))})</option>)}
            </Select>
          </Field>
          <Field label="Grant-funded amount" htmlFor="as-amt" required hint="Cannot exceed the asset cost or the unallocated balance."><Input id="as-amt" prefix="$" type="number" min={0} value={assocAmount} onChange={(e) => setAssocAmount(e.target.value)} /></Field>
          <p className="text-[12.5px] text-ink-500">The grant’s restrictions and disposition conditions will be applied to the asset.</p>
        </div>
      </Modal>
      <Modal open={restr} onClose={() => setRestr(false)} title="Add Restriction"
        footer={<><Button variant="secondary" onClick={() => setRestr(false)}>Cancel</Button><Button disabled={restrText.trim().length < 5} loading={busy} onClick={async () => { setBusy(true);
          const input = JSON.stringify([restrText.trim(), restrDate]);
          if (restrictionOperation.current?.input !== input) restrictionOperation.current = { input, id: crypto.randomUUID() };
          try { await actions.addRestriction(grant.id, restrText.trim(), restrDate || undefined, restrictionOperation.current.id); setRestr(false); toast.success("Restriction added"); }
          catch (error) { toast.error("Could not add restriction", error instanceof Error ? error.message : undefined); }
          finally { setBusy(false); } }}>Add restriction</Button></>}>
        <div className="space-y-4">
          <Field label="Restriction" htmlFor="r-text" required><Textarea id="r-text" value={restrText} onChange={(e) => setRestrText(e.target.value)} placeholder="e.g., Equipment must remain in service for emergency response for 10 years." /></Field>
          <Field label="Review date (optional)" htmlFor="r-date"><Input id="r-date" type="date" value={restrDate} onChange={(e) => setRestrDate(e.target.value)} /></Field>
        </div>
      </Modal>
      <Modal open={upload} onClose={() => { if (!busy) setUpload(false); }} title="Upload Supporting Document"
        footer={<><Button variant="secondary" disabled={busy} onClick={() => setUpload(false)}>Cancel</Button><Button disabled={!docs.length} loading={busy} onClick={async () => { setBusy(true);
          try { await actions.addGrantDocuments(grant.id, docs); setUpload(false); toast.success("Documents uploaded"); }
          catch (error) { toast.error("Could not upload all documents", error instanceof Error ? error.message : undefined); }
          finally { setBusy(false); } }}>Upload</Button></>}>
        <FileDrop keepFiles={state.live} disabled={busy} value={docs} onChange={setDocs} uploadedBy={`${user.firstName} ${user.lastName}`} />
      </Modal>
      <ConfirmDialog open={!!unlink} onClose={() => setUnlink(null)} tone="danger" title="Remove asset association?" confirmLabel="Remove association"
        body={<>The asset will no longer be grant-funded and its grant restrictions will be cleared. The change is recorded in grant activity.</>}
        loading={busy} onConfirm={async () => {
          if (!unlink) return;
          setBusy(true);
          try { await actions.removeAssociation(unlink, grant.id); setUnlink(null); toast.success("Association removed"); }
          catch (error) { toast.error("Could not remove association", error instanceof Error ? error.message : undefined); }
          finally { setBusy(false); }
        }} />
      <ConfirmDialog open={!!removeDoc} onClose={() => setRemoveDoc(null)} tone="danger" title="Remove document?" confirmLabel="Remove"
        body={removeDoc?.name} loading={busy} onConfirm={async () => {
          if (!removeDoc) return;
          setBusy(true);
          try { await actions.removeGrantDocument(removeDoc.id); setRemoveDoc(null); toast.success("Document removed"); }
          catch (error) { toast.error("Could not remove document", error instanceof Error ? error.message : undefined); }
          finally { setBusy(false); }
        }} />
    </div>
  );
}
