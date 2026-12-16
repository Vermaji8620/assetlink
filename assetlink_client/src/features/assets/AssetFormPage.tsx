"use client";

import { useMemo, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useForm, type FieldErrors } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Calculator, Info, Save } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Button, Card, Field, Input, Select, Switch, Textarea } from "@/components/ui";
import { FileDrop } from "@/components/forms/FileDrop";
import { useToast } from "@/components/feedback";
import { RecordNotFound, RequirePermission } from "@/features/system/SystemPages";
import { useAssetRecord } from "@/hooks/useAssetRecord";
import { useUnsavedChanges } from "@/hooks/useUnsavedChanges";
import { annualSchedule, isDepreciable } from "@/lib/depreciation";
import { CATEGORIES } from "@/lib/analytics";
import { nextAssetId } from "@/lib/ids";
import { fmtUSD, parseDate, todayISO } from "@/utils/format";
import type { Asset, AssetDocument, DepreciationMethod } from "@/types";

const METHODS: DepreciationMethod[] = ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"];
const num = (min = 0) => z.coerce.number({ error: "Enter a number" }).min(min, `Must be at least ${min}`);

const schema = z
  .object({
    name: z.string().trim().min(3, "Enter an asset name (at least 3 characters)"),
    id: z.string().trim().regex(/^[A-Z]{2,4}-\d{4}-\d{3,}$/, "Use the format AST-2026-001"),
    description: z.string().optional(),
    category: z.enum(["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"]),
    department: z.string().min(1, "Select a department"),
    location: z.string().trim().min(2, "Enter a physical location"),
    responsible: z.string().trim().min(2, "Enter a responsible person"),
    serialNumber: z.string().optional(),
    condition: z.enum(["Excellent", "Good", "Fair", "Poor"]),
    acquisitionDate: z.string().min(1, "Enter the acquisition date"),
    inServiceDate: z.string().min(1, "Enter the in-service date"),
    acquisitionCost: num(1),
    additionalCosts: num(0),
    salvageValue: num(0),
    usefulLifeYears: z.union([z.coerce.number().int("Use whole years").min(1, "At least 1 year").max(100, "At most 100 years"), z.literal("")]).optional(),
    method: z.enum(["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"]),
    decliningRate: z.coerce.number().optional(),
    totalUnits: z.union([z.coerce.number().positive("Enter estimated lifetime units"), z.literal("")]).optional(),
    unitsUsed: z.union([z.coerce.number().min(0), z.literal("")]).optional(),
    fundingSource: z.enum(["General Fund", "Grant", "Capital Projects Fund", "Enterprise Fund", "Donation"]),
    grantFunded: z.boolean(),
    grantId: z.string().optional(),
    grantAmount: z.union([z.coerce.number().min(0), z.literal("")]).optional(),
    restrictions: z.string().optional(),
    dispositionRequirements: z.string().optional(),
    infraType: z.string().optional(),
    network: z.string().optional(),
    subsystem: z.string().optional(),
    targetCondition: z.union([z.coerce.number().min(1).max(100), z.literal("")]).optional(),
  })
  .superRefine((v, ctx) => {
    const cost = v.acquisitionCost + v.additionalCosts;
    if (v.inServiceDate && v.acquisitionDate && parseDate(v.inServiceDate) < parseDate(v.acquisitionDate)) ctx.addIssue({ path: ["inServiceDate"], code: "custom", message: "In-service date can’t be before acquisition" });
    if (isDepreciable(v.method)) {
      if (!v.usefulLifeYears) ctx.addIssue({ path: ["usefulLifeYears"], code: "custom", message: "Useful life is required for this method" });
      if (v.salvageValue >= cost) ctx.addIssue({ path: ["salvageValue"], code: "custom", message: "Salvage value must be less than total cost" });
    }
    if (v.method === "Units of Production" && !v.totalUnits) ctx.addIssue({ path: ["totalUnits"], code: "custom", message: "Enter estimated lifetime production units" });
    if (v.method === "Units of Production" && v.totalUnits && v.unitsUsed && Number(v.unitsUsed) > Number(v.totalUnits)) ctx.addIssue({ path: ["unitsUsed"], code: "custom", message: "Usage can’t exceed lifetime units" });
    if (v.method === "Modified Approach" && v.category !== "Infrastructure") ctx.addIssue({ path: ["method"], code: "custom", message: "The modified approach applies only to eligible infrastructure assets" });
    if (v.method === "Modified Approach" && !v.targetCondition) ctx.addIssue({ path: ["targetCondition"], code: "custom", message: "Establish a target condition level" });
    if (v.grantFunded) {
      if (!v.grantId) ctx.addIssue({ path: ["grantId"], code: "custom", message: "Select the associated grant" });
      if (!v.grantAmount) ctx.addIssue({ path: ["grantAmount"], code: "custom", message: "Enter the grant-funded amount" });
      else if (Number(v.grantAmount) > cost) ctx.addIssue({ path: ["grantAmount"], code: "custom", message: "Grant amount can’t exceed the asset’s cost" });
    }
  });
type FormValues = z.infer<typeof schema>;

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <Card className="p-5 sm:p-6">
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {description && <p className="text-[13px] text-ink-500 mt-0.5">{description}</p>}
      <div className="mt-5 grid gap-4 sm:grid-cols-2">{children}</div>
    </Card>
  );
}

export function AssetFormPage() {
  return <RequirePermission perm="asset:write"><AssetForm /></RequirePermission>;
}
export function AssetEditPage() {
  const { id } = useParams<{ id: string }>();
  const { asset, loading, error } = useAssetRecord(id);
  if (loading) return <p role="status">Loading asset…</p>;
  if (error) return <Alert tone="red">{error}</Alert>;
  if (!asset) return <RecordNotFound kind="Asset" back="/assets" />;
  return <RequirePermission perm="asset:write"><AssetForm key={asset.id} existing={asset} /></RequirePermission>;
}

function AssetForm({ existing }: { existing?: Asset }) {
  const { data, org, user, actions, state } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [docs, setDocs] = useState<AssetDocument[]>(state.live ? [] : existing?.documents ?? []);
  const [saving, setSaving] = useState<"draft" | "save" | null>(null);
  const originalRevision = useRef(existing?.updatedAt);
  const operation = useRef<{ signature: string; id: string } | null>(null);
  const isNew = !existing;
  const defaultId = useMemo(() => existing?.id ?? nextAssetId(data, new Date().getFullYear()), []); // eslint-disable-line react-hooks/exhaustive-deps

  const { register, handleSubmit, watch, setValue, getValues, formState: { errors, isDirty } } = useForm({
    resolver: zodResolver(schema),
    defaultValues: existing
      ? {
          ...existing, description: existing.description, serialNumber: existing.serialNumber, usefulLifeYears: existing.usefulLifeYears ?? "",
          totalUnits: existing.totalUnits ?? "", unitsUsed: existing.unitsUsed ?? "", grantFunded: !!existing.grantId, grantId: existing.grantId ?? "",
          grantAmount: existing.grantAmount ?? "", restrictions: existing.restrictions ?? "", dispositionRequirements: existing.dispositionRequirements ?? "",
          decliningRate: existing.decliningRate ?? 2, targetCondition: existing.targetCondition ?? "", infraType: existing.infraType ?? "", network: existing.network ?? "", subsystem: existing.subsystem ?? "",
        }
      : {
          id: defaultId, name: "", description: "", category: state.live ? org.categories[0] ?? "Machinery and Equipment" : "Machinery and Equipment", department: org.departments[0] ?? "", location: "", responsible: `${user.firstName} ${user.lastName}`,
          serialNumber: "", condition: "Excellent", acquisitionDate: todayISO(), inServiceDate: todayISO(), acquisitionCost: "" as unknown as number, additionalCosts: 0, salvageValue: 0,
          usefulLifeYears: "", method: state.live && org.defaultMethod === "Modified Approach" && (org.framework !== "GASB 34" || org.categories[0] !== "Infrastructure") ? "Straight-Line" : org.defaultMethod, decliningRate: 2, totalUnits: "", unitsUsed: "", fundingSource: "General Fund", grantFunded: false, grantId: "", grantAmount: "",
          restrictions: "", dispositionRequirements: "", infraType: "", network: "", subsystem: "", targetCondition: "",
        },
  });
  const dirty = isDirty || docs.length !== (state.live ? 0 : existing?.documents.length ?? 0);
  const { dialog, confirmLeave } = useUnsavedChanges(dirty && !saving);
  const v = watch();
  const grant = data.grants.find((g) => g.id === v.grantId);

  const preview = useMemo(() => {
    const cost = (Number(v.acquisitionCost) || 0) + (Number(v.additionalCosts) || 0);
    const salvage = Number(v.salvageValue) || 0;
    const life = Number(v.usefulLifeYears) || 0;
    const base = Math.max(0, cost - salvage);
    const draft: Asset = {
      ...(existing ?? ({} as Asset)), id: v.id, name: v.name, category: v.category, method: v.method, acquisitionCost: Number(v.acquisitionCost) || 0, additionalCosts: Number(v.additionalCosts) || 0,
      salvageValue: salvage, usefulLifeYears: life || null, inServiceDate: v.inServiceDate || todayISO(), acquisitionDate: v.acquisitionDate || todayISO(), decliningRate: Number(v.decliningRate) || 2,
      totalUnits: Number(v.totalUnits) || undefined, unitsUsed: Number(v.unitsUsed) || 0, depreciatedThrough: existing?.depreciatedThrough ?? (v.inServiceDate || todayISO()), documents: [], status: "Active",
    } as Asset;
    const sched = isDepreciable(v.method) && life && cost > 0 ? annualSchedule(draft, org.fiscalYearStartMonth).slice(0, 5) : [];
    return { cost, base, life, annualSL: life ? base / life : 0, sched, belowThreshold: cost > 0 && cost < org.capitalizationThreshold };
  }, [v.acquisitionCost, v.additionalCosts, v.salvageValue, v.usefulLifeYears, v.method, v.decliningRate, v.totalUnits, v.unitsUsed, v.inServiceDate, v.acquisitionDate, v.id, v.name, v.category, existing, org]); // eslint-disable-line react-hooks/exhaustive-deps

  const toAsset = (f: FormValues, status: Asset["status"]): Asset => ({
    ...(existing ?? { documents: [], createdAt: "", updatedAt: "", depreciatedThrough: "", impairmentFlag: false }),
    id: f.id, name: f.name, description: f.description ?? "", category: f.category, department: f.department, location: f.location, responsible: f.responsible,
    serialNumber: f.serialNumber ?? "", condition: f.condition, status, acquisitionDate: f.acquisitionDate, inServiceDate: f.inServiceDate,
    acquisitionCost: Number(f.acquisitionCost) || 0, additionalCosts: Number(f.additionalCosts) || 0, salvageValue: isDepreciable(f.method) ? Number(f.salvageValue) || 0 : 0,
    usefulLifeYears: isDepreciable(f.method) ? Number(f.usefulLifeYears) || null : null, method: f.method,
    decliningRate: f.method === "Declining Balance" ? Number(f.decliningRate) || 2 : undefined,
    totalUnits: f.method === "Units of Production" ? Number(f.totalUnits) || undefined : undefined,
    unitsUsed: f.method === "Units of Production" ? Number(f.unitsUsed) || 0 : undefined,
    fundingSource: f.grantFunded ? "Grant" : f.fundingSource === "Grant" ? "General Fund" : f.fundingSource,
    grantId: f.grantFunded ? f.grantId : undefined, grantAmount: f.grantFunded ? Number(f.grantAmount) || 0 : undefined,
    restrictions: f.grantFunded ? f.restrictions : undefined, dispositionRequirements: f.grantFunded ? f.dispositionRequirements : undefined,
    infraType: f.category === "Infrastructure" ? (f.infraType as Asset["infraType"]) || undefined : undefined,
    network: f.category === "Infrastructure" ? f.network : undefined, subsystem: f.category === "Infrastructure" ? f.subsystem : undefined,
    targetCondition: f.method === "Modified Approach" ? Number(f.targetCondition) || undefined : undefined,
    updatedAt: originalRevision.current ?? "",
    documents: state.live ? [] : docs,
  });

  const onInvalid = (e: FieldErrors) => {
    toast.error("Check the highlighted fields", `${Object.keys(e).length} field${Object.keys(e).length > 1 ? "s need" : " needs"} attention.`);
    const first = Object.keys(e)[0];
    document.getElementById(`a-${first}`)?.focus();
  };
  function save(input: Asset) {
    if (!state.live || !isNew) return actions.saveAsset(input, isNew);
    const signature = JSON.stringify(input);
    if (operation.current?.signature !== signature) operation.current = { signature, id: crypto.randomUUID() };
    return actions.saveAsset(input, true, operation.current.id);
  }

  async function uploadAfterSave(id: string) {
    if (!state.live || !docs.length) return;
    try { await actions.addAssetDocuments(id, docs); }
    catch (error) {
      toast.error("Asset saved. Some documents could not be uploaded.", (error instanceof Error ? error.message + " " : "") + "Retry from the asset’s Documents section.");
    }
  }

  const submit = handleSubmit(async (f) => {
    if (saving) return;
    if (!state.live && isNew && data.assets.some((a) => a.id === f.id)) { toast.error("Asset ID already exists", "Choose a different Asset ID."); return; }
    setSaving("save");
    const status = existing ? (existing.status === "Draft" ? "Active" : existing.status) : "Active";
    try {
      const id = await save(toAsset(f, status));
      await uploadAfterSave(id);
      toast.success(isNew ? "Asset registered" : "Changes saved", f.name + " (" + id + ")");
      router.push(f.category === "Infrastructure" && !docs.length ? "/infrastructure/" + id : "/assets/" + id);
    } catch (error) {
      toast.error("Could not save asset", error instanceof Error ? error.message : undefined);
      setSaving(null);
    }
  }, onInvalid);
  const saveDraft = async () => {
    if (saving) return;
    const f = getValues() as unknown as FormValues;
    if (!f.name || f.name.trim().length < 3) { toast.error("Add an asset name", "A draft needs at least a name."); document.getElementById("a-name")?.focus(); return; }
    setSaving("draft");
    try {
      const id = await save(toAsset(f, "Draft"));
      await uploadAfterSave(id);
      toast.success("Draft saved", "You can finish registering this asset later from the Under Review tab.");
      router.push("/assets");
    } catch (error) {
      toast.error("Could not save draft", error instanceof Error ? error.message : undefined);
      setSaving(null);
    }
  };

  const err = (k: keyof FormValues) => (errors as Record<string, { message?: string } | undefined>)[k]?.message;
  const showLife = isDepreciable(v.method);

  return (
    <form onSubmit={submit} noValidate>
      <PageHeader title={isNew ? "Add New Asset" : `Edit ${existing!.name}`} description={isNew ? "Register a capital asset. Required fields are marked with an asterisk." : `${existing!.id} · Changes are recorded in the audit trail.`}
        actions={<>
          <Button type="button" variant="ghost" onClick={() => confirmLeave(existing ? `/assets/${existing.id}` : "/assets")}>Cancel</Button>
          {(isNew || existing?.status === "Draft") && <Button type="button" variant="secondary" icon={<Save className="h-4 w-4" />} loading={saving === "draft"} onClick={saveDraft}>Save Draft</Button>}
          <Button type="submit" loading={saving === "save"}>{isNew || existing?.status === "Draft" ? "Register Asset" : "Save Changes"}</Button>
        </>} />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Section title="General Information">
            <Field label="Asset name" htmlFor="a-name" error={err("name")} required><Input id="a-name" invalid={!!errors.name} placeholder="e.g., Public Works Excavator" {...register("name")} /></Field>
            {state.live && isNew ? <Field label="Asset ID" htmlFor="a-assigned-id"><Input id="a-assigned-id" value="Assigned on save" readOnly /></Field> :
              <Field label="Asset ID" htmlFor="a-id" error={err("id")} required><Input id="a-id" invalid={!!errors.id} readOnly={!isNew} {...register("id")} /></Field>}
            <Field label="Description" htmlFor="a-description" className="sm:col-span-2"><Textarea id="a-description" rows={3} {...register("description")} /></Field>
            <Field label="Asset category" htmlFor="a-category" required><Select id="a-category" {...register("category")}>{CATEGORIES.filter((c) => org.categories.includes(c) || c === v.category).map((c) => <option key={c}>{c}</option>)}</Select></Field>
            <Field label="Department" htmlFor="a-department" error={err("department")} required><Select id="a-department" invalid={!!errors.department} {...register("department")}>{org.departments.map((d) => <option key={d}>{d}</option>)}</Select></Field>
            <Field label="Physical location" htmlFor="a-location" error={err("location")} required><Input id="a-location" invalid={!!errors.location} placeholder="Building, address or yard" {...register("location")} /></Field>
            <Field label="Responsible person" htmlFor="a-responsible" error={err("responsible")} required><Input id="a-responsible" invalid={!!errors.responsible} {...register("responsible")} /></Field>
            <Field label="Serial number" htmlFor="a-serialNumber"><Input id="a-serialNumber" {...register("serialNumber")} /></Field>
            <Field label="Asset condition" htmlFor="a-condition"><Select id="a-condition" {...register("condition")}>{["Excellent", "Good", "Fair", "Poor"].map((c) => <option key={c}>{c}</option>)}</Select></Field>
            {v.category === "Infrastructure" && (
              <>
                <Field label="Infrastructure type" htmlFor="a-infraType"><Select id="a-infraType" {...register("infraType")}><option value="">Select…</option>{["Roads and Highways", "Bridges", "Water Infrastructure", "Sewer Systems", "Public Parks", "Municipal Facilities"].map((c) => <option key={c}>{c}</option>)}</Select></Field>
                <Field label="Network" htmlFor="a-network"><Input id="a-network" placeholder="e.g., Street Network" {...register("network")} /></Field>
                <Field label="Subsystem" htmlFor="a-subsystem"><Input id="a-subsystem" placeholder="e.g., Arterial & Collector Streets" {...register("subsystem")} /></Field>
              </>
            )}
          </Section>

          <Section title="Financial Information">
            <Field label="Acquisition date" htmlFor="a-acquisitionDate" error={err("acquisitionDate")} required><Input id="a-acquisitionDate" type="date" invalid={!!errors.acquisitionDate} {...register("acquisitionDate")} /></Field>
            <Field label="In-service date" htmlFor="a-inServiceDate" error={err("inServiceDate")} required hint="Depreciation begins in this month."><Input id="a-inServiceDate" type="date" invalid={!!errors.inServiceDate} {...register("inServiceDate")} /></Field>
            <Field label="Acquisition cost" htmlFor="a-acquisitionCost" error={err("acquisitionCost")} required><Input id="a-acquisitionCost" prefix="$" type="number" min={0} step="0.01" invalid={!!errors.acquisitionCost} {...register("acquisitionCost")} /></Field>
            <Field label="Capitalizable additional costs" htmlFor="a-additionalCosts" error={err("additionalCosts")} hint="Freight, installation, site preparation."><Input id="a-additionalCosts" prefix="$" type="number" min={0} step="0.01" {...register("additionalCosts")} /></Field>
            <Field label="Funding source" htmlFor="a-fundingSource"><Select id="a-fundingSource" {...register("fundingSource")}>{["General Fund", "Capital Projects Fund", "Enterprise Fund", "Donation", ...(!state.live || existing?.grantId ? ["Grant"] : [])].map((c) => <option key={c}>{c}</option>)}</Select></Field>
            {preview.belowThreshold && <div className="sm:col-span-2"><Alert tone="amber">Total cost is below the {fmtUSD(org.capitalizationThreshold)} capitalization threshold. Items below the threshold are usually expensed rather than capitalized.</Alert></div>}
          </Section>

          <Section title="Depreciation Configuration" description="Fields adapt to the selected accounting method.">
            <Field label="Depreciation method" htmlFor="a-method" error={err("method")} required className="sm:col-span-2">
              <Select id="a-method" invalid={!!errors.method} {...register("method")}>
                {METHODS.filter((m) => m !== "Modified Approach" || (v.category === "Infrastructure" && org.framework === "GASB 34")).map((m) => <option key={m} value={m}>{m === "Modified Approach" ? "Infrastructure modified approach (GASB 34)" : m}</option>)}
              </Select>
            </Field>
            {showLife && (
              <>
                <Field label="Estimated useful life (years)" htmlFor="a-usefulLifeYears" error={err("usefulLifeYears")} required><Input id="a-usefulLifeYears" type="number" min={1} max={100} invalid={!!errors.usefulLifeYears} {...register("usefulLifeYears")} /></Field>
                <Field label="Salvage value" htmlFor="a-salvageValue" error={err("salvageValue")}><Input id="a-salvageValue" prefix="$" type="number" min={0} invalid={!!errors.salvageValue} {...register("salvageValue")} /></Field>
              </>
            )}
            {v.method === "Declining Balance" && (
              <Field label="Declining balance rate" htmlFor="a-decliningRate" hint="Multiple of the straight-line rate; switches to straight-line when greater.">
                <Select id="a-decliningRate" {...register("decliningRate")}><option value={2}>200% (double declining)</option><option value={1.5}>150% declining</option></Select>
              </Field>
            )}
            {v.method === "Units of Production" && (
              <>
                <Field label="Estimated lifetime production units" htmlFor="a-totalUnits" error={err("totalUnits")} required hint="e.g., engine hours or miles"><Input id="a-totalUnits" type="number" min={1} invalid={!!errors.totalUnits} {...register("totalUnits")} /></Field>
                <Field label="Actual usage to date" htmlFor="a-unitsUsed" error={err("unitsUsed")}><Input id="a-unitsUsed" type="number" min={0} invalid={!!errors.unitsUsed} {...register("unitsUsed")} /></Field>
              </>
            )}
            {v.method === "Modified Approach" && (
              <>
                <div className="sm:col-span-2"><Alert tone="blue" title="Infrastructure accounting treatment, not a depreciation formula">Under GASB 34, eligible infrastructure may be reported without depreciation when the government manages it with an asset management system, documents that it is preserved at or above an established condition level, and performs condition assessments at least every three years. Expenditures to preserve the asset are expensed. Confirm eligibility with your auditor before electing it.</Alert></div>
                <Field label="Established target condition (0–100)" htmlFor="a-targetCondition" error={err("targetCondition")} required><Input id="a-targetCondition" type="number" min={1} max={100} invalid={!!errors.targetCondition} {...register("targetCondition")} /></Field>
              </>
            )}
            {v.method === "Non-Depreciable" && <div className="sm:col-span-2"><Alert tone="blue">Non-depreciable assets such as land are carried at historical cost and excluded from depreciation runs.</Alert></div>}
          </Section>

          {!state.live && <>
          <Section title="Grant Information">
            <div className="sm:col-span-2"><Switch label="Grant-funded asset" description="Link this asset to a grant to track restrictions and disposition requirements." checked={v.grantFunded} onChange={(x) => setValue("grantFunded", x, { shouldDirty: true })} /></div>
            {v.grantFunded && (
              <>
                <Field label="Associated grant" htmlFor="a-grantId" error={err("grantId")} required>
                  <Select id="a-grantId" invalid={!!errors.grantId} {...register("grantId", { onChange: (e) => { const g = data.grants.find((x) => x.id === e.target.value); if (g) { setValue("restrictions", g.restrictions.map((r) => r.text).join(" ")); setValue("dispositionRequirements", g.dispositionConditions); } } })}>
                    <option value="">Select a grant…</option>
                    {data.grants.filter((g) => g.status !== "Closed" || g.id === v.grantId).map((g) => <option key={g.id} value={g.id}>{g.id} — {g.name}</option>)}
                  </Select>
                </Field>
                <Field label="Grant-funded amount" htmlFor="a-grantAmount" error={err("grantAmount")} required hint={grant ? `Unallocated on grant: ${fmtUSD(grant.award - data.assets.filter((a) => a.grantId === grant.id && a.id !== existing?.id).reduce((s, a) => s + (a.grantAmount ?? 0), 0))}` : undefined}>
                  <Input id="a-grantAmount" prefix="$" type="number" min={0} invalid={!!errors.grantAmount} {...register("grantAmount")} />
                </Field>
                <Field label="Funding restrictions" htmlFor="a-restrictions" className="sm:col-span-2"><Textarea id="a-restrictions" rows={2} {...register("restrictions")} /></Field>
                <Field label="Disposition requirements" htmlFor="a-dispositionRequirements" className="sm:col-span-2"><Textarea id="a-dispositionRequirements" rows={2} {...register("dispositionRequirements")} /></Field>
              </>
            )}
          </Section>
          </>}
          {state.live && existing?.grantId && <p className="text-sm text-ink-500">Manage this allocation from the grant record.</p>}

          <Card className="p-5 sm:p-6">
            <h2 className="text-[15px] font-semibold">Documents</h2>
            <p className="text-[13px] text-ink-500 mt-0.5">Purchase invoices, photographs, acquisition agreements, inspection reports and grant documents.</p>
            <div className="mt-5"><FileDrop keepFiles={state.live} disabled={!!saving} value={docs} onChange={setDocs} uploadedBy={`${user.firstName} ${user.lastName}`} /></div>
          </Card>
        </div>

        <aside className="space-y-4 xl:sticky xl:top-24 h-fit">
          <Card className="p-5">
            <div className="flex items-center gap-2"><Calculator className="h-4 w-4 text-brand-500" /><h2 className="text-[14.5px] font-semibold">Calculation preview</h2></div>
            <p className="text-[12px] text-ink-500 mt-0.5">Updates as you type</p>
            <dl className="mt-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between"><dt className="text-ink-500">Total capitalized cost</dt><dd className="tabular font-medium">{fmtUSD(preview.cost)}</dd></div>
              {showLife && <div className="flex justify-between"><dt className="text-ink-500">Depreciable base</dt><dd className="tabular font-medium">{fmtUSD(preview.base)}</dd></div>}
              {v.method === "Straight-Line" && preview.life > 0 && <div className="flex justify-between"><dt className="text-ink-500">Annual depreciation</dt><dd className="tabular font-medium">{fmtUSD(preview.annualSL)}</dd></div>}
              {v.method === "Straight-Line" && preview.life > 0 && <div className="flex justify-between"><dt className="text-ink-500">Monthly depreciation</dt><dd className="tabular font-medium">{fmtUSD(preview.annualSL / 12, true)}</dd></div>}
              {v.method === "Units of Production" && Number(v.totalUnits) > 0 && <div className="flex justify-between"><dt className="text-ink-500">Rate per unit</dt><dd className="tabular font-medium">{fmtUSD(preview.base / Number(v.totalUnits), true)}</dd></div>}
            </dl>
            {preview.sched.length > 0 && (
              <table className="mt-4 w-full text-[12.5px]">
                <thead><tr className="text-ink-500"><th className="text-left font-medium py-1">Year</th><th className="text-right font-medium py-1">Expense</th><th className="text-right font-medium py-1">Net book value</th></tr></thead>
                <tbody>{preview.sched.map((s) => <tr key={s.label} className="border-t border-line"><td className="py-1.5">{s.label}</td><td className="py-1.5 text-right tabular">{fmtUSD(s.depreciation)}</td><td className="py-1.5 text-right tabular">{fmtUSD(s.ending)}</td></tr>)}</tbody>
              </table>
            )}
            {!showLife && <p className="mt-4 text-[13px] text-ink-500">{v.method === "Modified Approach" ? "Not depreciated. Preservation costs are expensed; condition is tracked against the target." : "Not depreciated. Carried at historical cost."}</p>}
          </Card>
          <div className="flex items-start gap-2 rounded-xl border border-line bg-surface p-4 text-[12.5px] text-ink-500">
            <Info className="h-4 w-4 shrink-0 text-brand-500 mt-0.5" aria-hidden />
            Calculated with the full-month convention, starting in the in-service month.
          </div>
        </aside>
      </div>
      {dialog}
    </form>
  );
}
