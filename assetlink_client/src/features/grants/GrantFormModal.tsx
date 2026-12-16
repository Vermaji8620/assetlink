"use client";

import { useEffect, useRef } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Alert, Button, Field, Input, Modal, Select, Textarea } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { useApp } from "@/context/AppStore";
import { nextGrantId } from "@/lib/ids";
import { parseDate } from "@/utils/format";
import type { Grant } from "@/types";

const schema = z.object({
  name: z.string().trim().min(3, "Enter the grant name"),
  funder: z.string().trim().min(2, "Enter the funding organization"),
  program: z.string().trim().min(2, "Enter the program"),
  award: z.coerce.number().positive("Enter the award amount"),
  startDate: z.string().min(1, "Enter a start date"),
  endDate: z.string().min(1, "Enter an end date"),
  status: z.enum(["Active", "Closed", "Pending"]),
  requiredDocs: z.string().optional(),
  dispositionConditions: z.string().trim().min(10, "Describe disposition conditions"),
}).refine((v) => !v.startDate || !v.endDate || parseDate(v.endDate) > parseDate(v.startDate), { path: ["endDate"], message: "End date must be after the start date" });
type FormValues = z.infer<typeof schema>;

export function GrantFormModal({ open, onClose, grant, onSaved, minAward = 0 }: { open: boolean; onClose: () => void; grant?: Grant; onSaved?: (id: string) => void; minAward?: number }) {
  const { data, actions } = useApp();
  const toast = useToast();
  const operation = useRef<{ input: string; id: string } | null>(null);
  const { register, handleSubmit, reset, setError, formState: { errors, isSubmitting } } = useForm({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (!open) return;
    operation.current = null;
    reset(grant
      ? { ...grant, requiredDocs: grant.requiredDocs.join("\n") }
      : { name: "", funder: "", program: "", award: "" as unknown as number, startDate: "", endDate: "", status: "Active", requiredDocs: "Grant agreement\nVendor invoices", dispositionConditions: "Obtain written grantor instructions before disposing of assets acquired with these funds." });
  }, [open, grant, reset]);

  const submit = handleSubmit(async (v) => {
    if (v.award < minAward) { setError("award", { message: `Award can’t be less than the ${minAward.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 })} already allocated` }); return; }
    const id = grant?.id ?? nextGrantId(data, parseDate(v.startDate).getFullYear());
    const g: Grant = {
      ...(grant ?? { restrictions: [], documents: [], history: [] }),
      id, name: v.name, funder: v.funder, program: v.program, award: v.award, startDate: v.startDate, endDate: v.endDate, status: v.status,
      requiredDocs: (v.requiredDocs ?? "").split("\n").map((s: string) => s.trim()).filter(Boolean), dispositionConditions: v.dispositionConditions,
    };
    const signature = JSON.stringify(g);
    if (operation.current?.input !== signature) operation.current = { input: signature, id: crypto.randomUUID() };
    try {
      const savedId = await actions.saveGrant(g, !grant, operation.current.id);
      toast.success(grant ? "Grant updated" : "Grant created", v.name + " (" + savedId + ")");
      onSaved?.(savedId);
      onClose();
    } catch (error) {
      setError("root", { message: error instanceof Error ? error.message : "Could not save the grant." });
    }
  });

  return (
    <Modal open={open} onClose={onClose} size="lg" title={grant ? "Edit Grant" : "Create Grant"} description="Grant records track award amounts, restrictions and the capital assets they fund."
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button loading={isSubmitting} onClick={submit}>{grant ? "Save changes" : "Create grant"}</Button></>}>
      <form className="grid gap-4 sm:grid-cols-2" onSubmit={submit} noValidate>
        {errors.root?.message && <div className="sm:col-span-2"><Alert tone="red">{errors.root.message}</Alert></div>}
        <Field label="Grant name" htmlFor="g-name" error={errors.name?.message} required className="sm:col-span-2"><Input id="g-name" invalid={!!errors.name} {...register("name")} /></Field>
        <Field label="Funding organization" htmlFor="g-funder" error={errors.funder?.message} required><Input id="g-funder" invalid={!!errors.funder} {...register("funder")} /></Field>
        <Field label="Program" htmlFor="g-program" error={errors.program?.message} required><Input id="g-program" invalid={!!errors.program} {...register("program")} /></Field>
        <Field label="Award amount" htmlFor="g-award" error={errors.award?.message} required><Input id="g-award" prefix="$" type="number" min={0} invalid={!!errors.award} {...register("award")} /></Field>
        <Field label="Status" htmlFor="g-status"><Select id="g-status" {...register("status")}><option>Active</option><option>Pending</option><option>Closed</option></Select></Field>
        <Field label="Start date" htmlFor="g-start" error={errors.startDate?.message} required><Input id="g-start" type="date" invalid={!!errors.startDate} {...register("startDate")} /></Field>
        <Field label="End date" htmlFor="g-end" error={errors.endDate?.message} required><Input id="g-end" type="date" invalid={!!errors.endDate} {...register("endDate")} /></Field>
        <Field label="Required documentation (one per line)" htmlFor="g-docs" className="sm:col-span-2"><Textarea id="g-docs" rows={3} {...register("requiredDocs")} /></Field>
        <Field label="Disposition conditions" htmlFor="g-disp" error={errors.dispositionConditions?.message} required className="sm:col-span-2"><Textarea id="g-disp" rows={3} invalid={!!errors.dispositionConditions} {...register("dispositionConditions")} /></Field>
      </form>
    </Modal>
  );
}
