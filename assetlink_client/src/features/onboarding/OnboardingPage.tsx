"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, CheckCircle2, Plus, X } from "@/components/icons";
import { Logo } from "@/components/layout/PageHeader";
import { AssetSkyline, BlueprintGrid } from "@/components/brand/AssetSkyline";
import { Alert, Button, Checkbox, Field, Input, Select } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { useStore } from "@/context/AppStore";
import type { AssetCategory, DepreciationMethod, Framework, OrgType } from "@/types";
import { cn } from "@/utils/format";

const STEPS = ["Organization", "Accounting", "Assets", "Ready"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const CATS: AssetCategory[] = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"];
const US_STATES = ["Ohio", "Indiana", "Kentucky", "Michigan", "Pennsylvania", "West Virginia", "Illinois", "New York", "Texas", "California", "Other"];

export function OnboardingPage() {
  const { state, actions } = useStore();
  const router = useRouter();
  const toast = useToast();
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [f, setF] = useState({
    name: state.pendingOrgName ?? "",
    type: "government" as OrgType,
    city: "Columbus",
    state: "Ohio",
    country: "United States",
    framework: "GASB 34" as Framework,
    fyStart: 1,
    currency: "USD",
    threshold: 5000,
    categories: [...CATS] as AssetCategory[],
    departments: ["Public Works", "Administration", "Transportation", "Parks and Recreation", "Emergency Services", "Water Utilities"],
    newDept: "",
    method: "Straight-Line" as DepreciationMethod,
  });
  useEffect(() => {
    if (!state.session) router.replace("/sign-in");
    else if (state.session.orgId) router.replace("/dashboard");
  }, [state.session, router]);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (step === 0) {
      if (f.name.trim().length < 2) e.name = "Enter your organization’s name";
      if (!f.city.trim()) e.city = "Enter a city";
    }
    if (step === 1 && (!(f.threshold >= 0) || f.threshold > 1_000_000)) e.threshold = "Enter a threshold between $0 and $1,000,000";
    if (step === 2) {
      if (!f.categories.length) e.categories = "Select at least one asset category";
      if (!f.departments.length) e.departments = "Add at least one department";
    }
    setErrors(e);
    return Object.keys(e).length === 0;
  };

  const finish = () => setStep(3);
  const enter = async () => {
    setSaving(true);
    setErrors({});
    try {
      await actions.completeOnboarding({
        name: f.name.trim(), type: f.type, city: f.city, state: f.state, country: f.country, framework: f.framework,
        fiscalYearStartMonth: f.fyStart, capitalizationThreshold: f.threshold, categories: f.categories, departments: f.departments,
        defaultMethod: f.method,
      });
      toast.success("Workspace ready", f.name + " is set up.");
      router.replace("/dashboard");
    } catch (error) {
      setErrors({ submit: error instanceof Error ? error.message : "Could not create the workspace." });
    } finally {
      setSaving(false);
    }
  };
  if (!state.session || state.session.orgId) return null;
  if (!state.pendingUserId) return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-semibold">Choose a workspace</h1>
      {state.session && state.users.find((user) => user.id === state.session?.userId)?.orgIds.map((id) => (
        <Button key={id} className="mt-4" onClick={async () => {
          try { await actions.switchOrg(id); router.replace("/dashboard"); }
          catch (error) { toast.error("Could not open workspace", error instanceof Error ? error.message : undefined); }
        }}>{state.orgs[id]?.org.name ?? "Open workspace"}</Button>
      ))}
      <p className="my-4 text-ink-500">To join a workspace, open your email invitation or contact your administrator.</p>
      <Button onClick={async () => {
        try { await actions.signOut(); router.replace("/sign-in"); }
        catch (error) { toast.error("Could not sign out", error instanceof Error ? error.message : undefined); }
      }}>Sign out</Button>
    </main>
  );
  const fyEndMonth = MONTHS[(f.fyStart + 10) % 12];

  return (
    <div className="relative min-h-screen overflow-hidden auth-atmosphere">
      <BlueprintGrid />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0"><AssetSkyline className="w-full h-auto opacity-90" /></div>
      <div className="relative mx-auto max-w-3xl px-6 pt-8 pb-56">
        {errors.submit && <div className="mb-4"><Alert tone="red">{errors.submit}</Alert></div>}
        <div className="flex items-center justify-between">
          <Logo />

        </div>
        <ol className="mt-10 flex items-center gap-2" aria-label="Onboarding progress">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <span className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-semibold", i < step ? "bg-primary text-white" : i === step ? "bg-surface text-brand-600 ring-2 ring-brand-500" : "bg-surface text-ink-400 ring-1 ring-line-strong")} aria-current={i === step ? "step" : undefined}>
                {i < step ? <Check className="h-4 w-4" /> : i + 1}
              </span>
              <span className={cn("hidden sm:inline text-[13px] font-medium", i <= step ? "text-ink-900" : "text-ink-400")}>{s}</span>
              {i < STEPS.length - 1 && <span className={cn("h-px flex-1", i < step ? "bg-brand-400" : "bg-line-strong")} />}
            </li>
          ))}
        </ol>

        <div className="card mt-6 p-6 sm:p-8 animate-slideUp" key={step}>
          {step === 0 && (
            <>
              <h1 className="text-[20px] font-semibold">Tell us about your organization</h1>
              <p className="mt-1 text-[14px] text-ink-500">This determines your default accounting framework and reporting formats.</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <Field label="Organization name" htmlFor="name" error={errors.name} required className="sm:col-span-2"><Input id="name" value={f.name} invalid={!!errors.name} onChange={(e) => set("name", e.target.value)} /></Field>
                <fieldset className="sm:col-span-2">
                  <legend className="label">Organization type</legend>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {([["government", "Government agency", "Municipalities, counties, special districts. GASB 34."], ["nonprofit", "Nonprofit organization", "501(c)(3) and similar entities. FASB ASC 360."]] as const).map(([v, l, d]) => (
                      <label key={v} className={cn("flex cursor-pointer gap-3 rounded-xl border p-4 transition-colors", f.type === v ? "border-brand-400 bg-brand-50/50 ring-1 ring-brand-400" : "border-line hover:border-line-strong")}>
                        <input type="radio" name="orgType" className="mt-1 accent-brand-500" checked={f.type === v} onChange={() => setF((x) => ({ ...x, type: v, framework: v === "government" ? "GASB 34" : "FASB ASC 360", fyStart: v === "government" ? 1 : 7 }))} />
                        <span><span className="block text-[14px] font-medium">{l}</span><span className="block text-[12.5px] text-ink-500">{d}</span></span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <Field label="City" htmlFor="city" error={errors.city} required><Input id="city" value={f.city} invalid={!!errors.city} onChange={(e) => set("city", e.target.value)} /></Field>
                <Field label="State" htmlFor="state"><Select id="state" value={f.state} onChange={(e) => set("state", e.target.value)}>{US_STATES.map((s) => <option key={s}>{s}</option>)}</Select></Field>
                <Field label="Country" htmlFor="country"><Select id="country" value={f.country} onChange={(e) => set("country", e.target.value)}><option>United States</option></Select></Field>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h1 className="text-[20px] font-semibold">Accounting configuration</h1>
              <p className="mt-1 text-[14px] text-ink-500">You can change these later in Settings.</p>
              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <Field label="Applicable accounting framework" htmlFor="fw" hint={f.framework === "GASB 34" ? "Enables infrastructure modified-approach tracking." : "Property and equipment presentation under ASC 360."} className="sm:col-span-2">
                  <Select id="fw" value={f.framework} onChange={(e) => set("framework", e.target.value as Framework)}><option>GASB 34</option><option>FASB ASC 360</option></Select>
                </Field>
                <Field label="Fiscal year start" htmlFor="fys"><Select id="fys" value={f.fyStart} onChange={(e) => set("fyStart", Number(e.target.value))}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m} 1</option>)}</Select></Field>
                <Field label="Fiscal year end" htmlFor="fye" hint="Derived from the start month."><Input id="fye" value={`${fyEndMonth} ${fyEndMonth === "February" ? 28 : ["April", "June", "September", "November"].includes(fyEndMonth) ? 30 : 31}`} readOnly /></Field>
                <Field label="Reporting currency" htmlFor="cur"><Select id="cur" value={f.currency} onChange={(e) => set("currency", e.target.value)}><option value="USD">USD — US Dollar</option></Select></Field>
                <Field label="Default capitalization threshold" htmlFor="thr" error={errors.threshold} hint="Items below this cost are expensed."><Input id="thr" prefix="$" type="number" min={0} value={f.threshold} invalid={!!errors.threshold} onChange={(e) => set("threshold", Number(e.target.value))} /></Field>
              </div>
            </>
          )}
          {step === 2 && (
            <>
              <h1 className="text-[20px] font-semibold">Asset configuration</h1>
              <p className="mt-1 text-[14px] text-ink-500">Choose the categories and departments you track.</p>
              <fieldset className="mt-6">
                <legend className="label">Asset categories</legend>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  {CATS.map((c) => <Checkbox key={c} label={c} checked={f.categories.includes(c)} onChange={(v) => set("categories", v ? [...f.categories, c] : f.categories.filter((x) => x !== c))} />)}
                </div>
                {errors.categories && <p role="alert" className="mt-1.5 text-[12.5px] text-danger-700">{errors.categories}</p>}
              </fieldset>
              <div className="mt-6">
                <span className="label">Departments</span>
                <div className="flex flex-wrap gap-2">
                  {f.departments.map((d) => (
                    <span key={d} className="inline-flex items-center gap-1 rounded-full border border-line bg-canvas px-3 py-1 text-[13px]">
                      {d}<button type="button" aria-label={`Remove ${d}`} className="text-ink-400 hover:text-danger-600" onClick={() => set("departments", f.departments.filter((x) => x !== d))}><X className="h-3.5 w-3.5" /></button>
                    </span>
                  ))}
                </div>
                <div className="mt-3 flex gap-2">
                  <Input aria-label="New department name" placeholder="Add a department" value={f.newDept} onChange={(e) => set("newDept", e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter" && f.newDept.trim()) { e.preventDefault(); setF((x) => ({ ...x, departments: [...x.departments, x.newDept.trim()], newDept: "" })); } }} />
                  <Button variant="secondary" icon={<Plus className="h-4 w-4" />} onClick={() => f.newDept.trim() && setF((x) => ({ ...x, departments: [...x.departments, x.newDept.trim()], newDept: "" }))}>Add</Button>
                </div>
                {errors.departments && <p role="alert" className="mt-1.5 text-[12.5px] text-danger-700">{errors.departments}</p>}
              </div>
              <div className="mt-6 grid sm:grid-cols-2 gap-4">
                <Field label="Default depreciation method" htmlFor="m"><Select id="m" value={f.method} onChange={(e) => set("method", e.target.value as DepreciationMethod)}><option>Straight-Line</option><option>Declining Balance</option><option>Units of Production</option></Select></Field>
              </div>
              <div className="mt-6 rounded-xl border border-line p-4">
              </div>
            </>
          )}
          {step === 3 && (
            <div className="text-center py-6">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-success-50 text-success-600"><CheckCircle2 className="h-7 w-7" /></div>
              <h1 className="mt-5 text-[22px] font-semibold">Your workspace is ready</h1>
              <p className="mt-2 text-[14px] text-ink-500 max-w-md mx-auto">{f.name} is configured for {f.framework} with a fiscal year starting {MONTHS[f.fyStart - 1]} 1 and a {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(f.threshold)} capitalization threshold.</p>
              <div className="mx-auto mt-6 max-w-sm text-left space-y-2 text-[13.5px] text-ink-700">
                <div className="flex gap-2"><Check className="h-4 w-4 text-success-600 mt-0.5" /> {f.categories.length} asset categories · {f.departments.length} departments</div>
                <div className="flex gap-2"><Check className="h-4 w-4 text-success-600 mt-0.5" /> Default method: {f.method}</div>
                <div className="flex gap-2"><Check className="h-4 w-4 text-success-600 mt-0.5" /> Empty asset register</div>
              </div>
              <Button size="lg" className="mt-8" loading={saving} onClick={enter}>Go to dashboard</Button>
            </div>
          )}
          {step < 3 && (
            <div className="mt-8 flex items-center justify-between border-t border-line pt-5">
              <Button variant="ghost" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</Button>
              <Button loading={saving} onClick={() => { if (!validate()) return; if (step === 2) finish(); else setStep((s) => s + 1); }}>{step === 2 ? "Create workspace" : "Continue"}</Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
