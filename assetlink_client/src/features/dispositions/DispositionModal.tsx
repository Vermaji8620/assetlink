"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AlertTriangle } from "@/components/icons";
import { Alert, Button, Checkbox, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { FileDrop } from "@/components/forms/FileDrop";
import { useToast } from "@/components/feedback";
import { useApp } from "@/context/AppStore";
import { grossCost, postedAccumulated } from "@/lib/depreciation";
import { request } from "@/services/mockApi";
import { cn, fmtUSD, todayISO } from "@/utils/format";
import type { AssetDocument, DispositionMethod } from "@/types";

const METHODS: DispositionMethod[] = ["Sale", "Retirement", "Donation", "Transfer", "Scrap"];

const schema = z.object({
  assetId: z.string().min(1, "Select an asset"),
  reason: z.string().trim().min(10, "Describe the reason (at least 10 characters)"),
  method: z.enum(["Sale", "Retirement", "Donation", "Transfer", "Scrap"]),
  proposedDate: z.string().min(1, "Choose a proposed date"),
  proceeds: z.coerce.number().min(0, "Cannot be negative"),
  costs: z.coerce.number().min(0, "Cannot be negative"),
  ack: z.boolean(),
});
type FormValues = z.infer<typeof schema>;

export function DispositionModal({ open, onClose, assetId, onCreated }: { open: boolean; onClose: () => void; assetId?: string; onCreated?: (id: string) => void }) {
  const { data, actions, user, state } = useApp();
  const operation = useRef<{ signature: string; id: string } | null>(null);
  const toast = useToast();
  const [docs, setDocs] = useState<AssetDocument[]>([]);
  const [submitting, setSubmitting] = useState<"draft" | "submit" | null>(null);
  const eligible = data.assets.filter((a) => a.status !== "Disposed" && a.status !== "Pending Disposition" && a.status !== "Draft");
  const { register, handleSubmit, watch, reset, setValue, setError, formState: { errors } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { assetId: assetId ?? "", reason: "", method: "Sale", proposedDate: todayISO(), proceeds: 0, costs: 0, ack: false },
  });
  useEffect(() => { if (open) { reset({ assetId: assetId ?? "", reason: "", method: "Sale", proposedDate: todayISO(), proceeds: 0, costs: 0, ack: false }); setDocs([]); operation.current = null; } }, [open, assetId, reset]);

  const v = watch();
  const asset = data.assets.find((a) => a.id === v.assetId);
  const grant = asset?.grantId ? data.grants.find((g) => g.id === asset.grantId) : undefined;
  const preview = useMemo(() => {
    if (!asset) return null;
    const cost = grossCost(asset);
    const acc = postedAccumulated(asset, v.proposedDate || todayISO());
    const nbv = cost - acc;
    const proceeds = Number(v.proceeds) || 0, costs = Number(v.costs) || 0;
    return { cost, acc, nbv, proceeds, costs, gl: proceeds - costs - nbv };
  }, [asset, v.proposedDate, v.proceeds, v.costs]);

  const submit = (mode: "draft" | "submit") => handleSubmit(async (vals) => {
    if (grant && mode === "submit" && !vals.ack) { setError("ack", { message: "Confirm the grant restriction review before submitting" }); return; }
    setSubmitting(mode);
    try {
      const input = { ...vals, status: mode === "draft" ? "Draft" as const : "Pending Review" as const, grantReviewAcknowledged: vals.ack || !grant };
      const signature = JSON.stringify(input);
      if (operation.current?.signature !== signature) operation.current = { signature, id: crypto.randomUUID() };
      const id = await request(() => actions.createDisposition(input, operation.current!.id));
      if (docs.length) {
        try { await actions.addAssetDocuments(vals.assetId, docs); }
        catch { toast.warning("Disposition saved", "Some attachments could not be uploaded. Retry from the asset’s Documents section."); }
      }
      toast.success(mode === "draft" ? "Disposition saved as draft" : "Disposition submitted for review", `${asset?.name} is now pending disposition.`);
      onCreated?.(id);
      onClose();
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : "Could not save the disposition." });
    } finally { setSubmitting(null); }
  })();

  return (
    <Modal open={open} onClose={() => { if (!submitting) onClose(); }} size="lg" title="Initiate Asset Disposition" description="Disposed assets remain in the historical register; nothing is permanently deleted."
      footer={<>
        <Button variant="secondary" disabled={!!submitting} onClick={onClose}>Cancel</Button>
        <Button variant="secondary" disabled={!!submitting} loading={submitting === "draft"} onClick={() => submit("draft")}>Save Draft</Button>
        <Button disabled={!!submitting} loading={submitting === "submit"} onClick={() => submit("submit")}>Submit for Review</Button>
      </>}>
      <form className="grid gap-5 lg:grid-cols-[1fr_280px]" onSubmit={(e) => e.preventDefault()} noValidate>
        <div className="space-y-4">
          {errors.root?.message && <Alert tone="red">{errors.root.message}</Alert>}
          <Field label="Asset" htmlFor="d-asset" error={errors.assetId?.message} required>
            <Select id="d-asset" invalid={!!errors.assetId} {...register("assetId")}>
              <option value="">Select an asset…</option>
              {(assetId ? data.assets.filter((a) => a.id === assetId) : eligible).map((a) => <option key={a.id} value={a.id}>{a.id} — {a.name}</option>)}
            </Select>
          </Field>
          {grant && (
            <Alert tone="amber" title="Grant-restricted asset" icon={<AlertTriangle className="h-4 w-4" />}>
              {asset?.name} was funded in part by <span className="font-medium">{grant.name}</span> ({fmtUSD(asset?.grantAmount ?? 0)}). {grant.dispositionConditions}
            </Alert>
          )}
          <Field label="Disposition reason" htmlFor="d-reason" error={errors.reason?.message} required><Textarea id="d-reason" invalid={!!errors.reason} placeholder="e.g., Vehicle exceeded useful life; repair costs exceed value." {...register("reason")} /></Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label="Disposition method" htmlFor="d-method"><Select id="d-method" {...register("method")}>{METHODS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
            <Field label="Proposed disposition date" htmlFor="d-date" error={errors.proposedDate?.message} required><Input id="d-date" type="date" invalid={!!errors.proposedDate} {...register("proposedDate")} /></Field>
            <Field label="Estimated proceeds" htmlFor="d-proc" error={errors.proceeds?.message}><Input id="d-proc" prefix="$" type="number" min={0} step="100" invalid={!!errors.proceeds} {...register("proceeds")} /></Field>
            <Field label="Disposal costs" htmlFor="d-costs" error={errors.costs?.message}><Input id="d-costs" prefix="$" type="number" min={0} step="50" invalid={!!errors.costs} {...register("costs")} /></Field>
          </div>
          <div>
            <span className="label">Supporting documentation</span>
            <FileDrop compact keepFiles={state.live} disabled={!!submitting} value={docs} onChange={setDocs} uploadedBy={`${user.firstName} ${user.lastName}`} />
          </div>
          <div>
            <span className="label">Grant restriction review</span>
            {grant ? (
              <>
                <Checkbox checked={!!v.ack} onChange={(x) => setValue("ack", x)} label="I reviewed the grant’s disposition conditions and will obtain grantor instructions as required." />
                {errors.ack && <p role="alert" className="mt-1.5 text-[12.5px] text-danger-700">{errors.ack.message}</p>}
              </>
            ) : (
              <p className="text-[13px] text-ink-500">{asset ? "No grant funding is associated with this asset." : "Select an asset to check grant restrictions."}</p>
            )}
          </div>
        </div>
        <aside className="rounded-xl border border-line bg-canvas/60 p-4 h-fit">
          <h3 className="text-[13.5px] font-semibold">Financial preview</h3>
          <p className="text-[12px] text-ink-500">Estimated as of the proposed date</p>
          {preview ? (
            <dl className="mt-4 space-y-2.5 text-[13px]">
              {[["Original asset cost", preview.cost], ["Accumulated depreciation", -preview.acc], ["Net book value", preview.nbv], ["Disposal proceeds", preview.proceeds], ["Disposal costs", -preview.costs]].map(([l, n]) => (
                <div key={l as string} className="flex justify-between gap-2"><dt className="text-ink-500">{l}</dt><dd className="tabular text-ink-900">{fmtUSD(n as number)}</dd></div>
              ))}
              <div className="border-t border-line pt-2.5 flex justify-between gap-2">
                <dt className="font-medium">Estimated {preview.gl >= 0 ? "gain" : "loss"}</dt>
                <dd className={cn("tabular font-semibold", preview.gl >= 0 ? "text-success-700" : "text-danger-700")}>{preview.gl >= 0 ? "" : "−"}{fmtUSD(Math.abs(preview.gl))}</dd>
              </div>
            </dl>
          ) : <p className="mt-4 text-[13px] text-ink-500">Select an asset to preview the financial impact.</p>}
        </aside>
      </form>
    </Modal>
  );
}
