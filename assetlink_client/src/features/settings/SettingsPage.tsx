"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, Building2, Calculator, FlaskConical, ImagePlus, Pencil, Plus, RotateCcw, Timer, Trash2, X } from "@/components/icons";
import { useApp } from "@/context/AppStore";
import { PageHeader } from "@/components/layout/PageHeader";
import { Alert, Button, Card, Checkbox, ConfirmDialog, Field, Input, Select, Switch } from "@/components/ui";
import { useToast } from "@/components/feedback";
import { RequirePermission } from "@/features/system/SystemPages";
import { CATEGORIES } from "@/lib/analytics";
import { request } from "@/services/mockApi";
import { cn } from "@/utils/format";
import type { AssetCategory, DepreciationMethod, Organization, Role } from "@/types";

type Section = "organization" | "accounting" | "notifications" | "demo";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const ROLES: Role[] = ["Organization Administrator", "Finance Director", "Asset Manager", "Accountant", "Auditor"];

export function SettingsPage() {
  return <RequirePermission perm="settings:manage"><Settings_ /></RequirePermission>;
}

function Settings_() {
  const [section, setSection] = useState<Section>("organization");
  const nav: { id: Section; label: string; icon: typeof Bell }[] = [
    { id: "organization", label: "Organization", icon: Building2 }, { id: "accounting", label: "Accounting", icon: Calculator },
    { id: "notifications", label: "Notifications", icon: Bell }, { id: "demo", label: "Workspace Data", icon: FlaskConical },
  ];
  return (
    <div>
      <PageHeader title="Settings" description="Organization, accounting and workspace preferences." />
      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings sections" className="flex flex-wrap gap-1 lg:flex-col lg:flex-nowrap">
          {nav.map((n) => (
            <button key={n.id} onClick={() => setSection(n.id)} aria-current={section === n.id ? "page" : undefined}
              className={cn("flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-[13.5px] font-medium", section === n.id ? "bg-brand-50 text-brand-600" : "text-ink-700 hover:bg-surface")}>
              <n.icon className="h-4 w-4" />{n.label}
            </button>
          ))}
        </nav>
        <div className="min-w-0">
          {section === "organization" && <OrgSettings />}
          {section === "accounting" && <AccountingSettings />}
          {section === "notifications" && <NotificationSettings />}
          {section === "demo" && <DemoSettings />}
        </div>
      </div>
    </div>
  );
}

function SaveBar({ dirty, saving, onSave, onReset }: { dirty: boolean; saving: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-4">
      {dirty && <span className="mr-auto text-[12.5px] text-warning-700">Unsaved changes</span>}
      <Button variant="ghost" disabled={!dirty} onClick={onReset}>Discard</Button>
      <Button disabled={!dirty} loading={saving} onClick={onSave}>Save changes</Button>
    </div>
  );
}

function OrgSettings() {
  const { org, actions } = useApp();
  const toast = useToast();
  const pick = (o: Organization) => ({ name: o.name, department: o.department, type: o.type, address: o.address, phone: o.phone, email: o.email, currency: o.currency, logoUrl: o.logoUrl });
  const [v, setV] = useState(pick(org));
  const [saving, setSaving] = useState(false);
  useEffect(() => setV(pick(org)), [org]);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick(org));
  const err = v.name.trim().length < 2 ? "Enter an organization name" : v.email && !/^\S+@\S+\.\S+$/.test(v.email) ? "email" : null;

  return (
    <Card>
      <div className="p-6">
        <h2 className="text-[16px] font-semibold">Organization</h2>
        <p className="text-[13px] text-ink-500">Shown on reports and across the workspace.</p>
        <div className="mt-6 flex items-center gap-4">
          {v.logoUrl ? <img src={v.logoUrl} alt="Organization logo" className="h-16 w-16 rounded-xl object-cover border border-line" /> : <span className="grid h-16 w-16 place-items-center rounded-xl bg-primary text-[20px] font-semibold text-white">{org.logoInitials}</span>}
          <div className="flex gap-2">
            <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-line-strong bg-surface px-4 text-[13px] font-medium hover:bg-canvas">
              <ImagePlus className="h-4 w-4" /> Upload logo
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => {
                const f = e.target.files?.[0]; if (!f) return;
                if (f.size > 150_000) { toast.error("Logo is too large", "Use an image under 150 KB."); return; }
                const r = new FileReader(); r.onload = () => setV((x) => ({ ...x, logoUrl: String(r.result) })); r.readAsDataURL(f);
              }} />
            </label>
            {v.logoUrl && <Button variant="ghost" size="md" onClick={() => setV((x) => ({ ...x, logoUrl: undefined }))}>Remove</Button>}
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field label="Organization name" htmlFor="o-name" error={v.name.trim().length < 2 ? "Enter an organization name" : undefined} required><Input id="o-name" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
          <Field label="Department / unit" htmlFor="o-dept"><Input id="o-dept" value={v.department} onChange={(e) => setV({ ...v, department: e.target.value })} /></Field>
          <Field label="Organization type" htmlFor="o-type" hint="Changing type does not change the accounting framework automatically."><Select id="o-type" value={v.type} onChange={(e) => setV({ ...v, type: e.target.value as Organization["type"] })}><option value="government">Government agency</option><option value="nonprofit">Nonprofit organization</option></Select></Field>
          <Field label="Default currency" htmlFor="o-cur"><Select id="o-cur" value={v.currency} onChange={() => {}}><option value="USD">USD — US Dollar</option></Select></Field>
          <Field label="Address" htmlFor="o-addr" className="sm:col-span-2"><Input id="o-addr" value={v.address} onChange={(e) => setV({ ...v, address: e.target.value })} /></Field>
          <Field label="Contact phone" htmlFor="o-phone"><Input id="o-phone" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></Field>
          <Field label="Contact email" htmlFor="o-email" error={err === "email" ? "Enter a valid email" : undefined}><Input id="o-email" type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} /></Field>
        </div>
      </div>
      <SaveBar dirty={dirty} saving={saving} onReset={() => setV(pick(org))} onSave={async () => {
        if (err) { toast.error("Check the highlighted fields"); return; }
        setSaving(true); await request(() => actions.updateOrg({ ...v, name: v.name.trim() }, "Updated organization profile")); setSaving(false); toast.success("Organization settings saved");
      }} />
    </Card>
  );
}

function AccountingSettings() {
  const { org, data, actions } = useApp();
  const toast = useToast();
  const pick = (o: Organization) => ({ framework: o.framework, fiscalYearStartMonth: o.fiscalYearStartMonth, capitalizationThreshold: o.capitalizationThreshold, defaultMethod: o.defaultMethod, categories: o.categories, departments: o.departments });
  const [v, setV] = useState(pick(org));
  const [newDept, setNewDept] = useState("");
  const [editing, setEditing] = useState<{ i: number; name: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [fyConfirm, setFyConfirm] = useState(false);
  useEffect(() => setV(pick(org)), [org]);
  const dirty = JSON.stringify(v) !== JSON.stringify(pick(org));
  const inUse = (d: string) => data.assets.some((a) => a.department === d);
  const save = async () => {
    setSaving(true);
    await request(() => actions.updateOrg(v, "Updated accounting settings"));
    setSaving(false); setFyConfirm(false);
    toast.success("Accounting settings saved");
  };

  return (
    <Card>
      <div className="p-6">
        <h2 className="text-[16px] font-semibold">Accounting</h2>
        <p className="text-[13px] text-ink-500">Framework, fiscal year and asset configuration.</p>
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          <Field label="Accounting framework" htmlFor="ac-fw"><Select id="ac-fw" value={v.framework} onChange={(e) => setV({ ...v, framework: e.target.value as Organization["framework"] })}><option>GASB 34</option><option>FASB ASC 360</option></Select></Field>
          <Field label="Fiscal year start" htmlFor="ac-fy" hint={`Fiscal year ends ${MONTHS[(v.fiscalYearStartMonth + 10) % 12]}.`}><Select id="ac-fy" value={v.fiscalYearStartMonth} onChange={(e) => setV({ ...v, fiscalYearStartMonth: Number(e.target.value) })}>{MONTHS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</Select></Field>
          <Field label="Capitalization threshold" htmlFor="ac-thr" error={!(v.capitalizationThreshold >= 0) ? "Enter a valid amount" : undefined}><Input id="ac-thr" prefix="$" type="number" min={0} value={v.capitalizationThreshold} onChange={(e) => setV({ ...v, capitalizationThreshold: Number(e.target.value) })} /></Field>
          <Field label="Default depreciation method" htmlFor="ac-m"><Select id="ac-m" value={v.defaultMethod} onChange={(e) => setV({ ...v, defaultMethod: e.target.value as DepreciationMethod })}><option>Straight-Line</option><option>Declining Balance</option><option>Units of Production</option></Select></Field>
        </div>
        <fieldset className="mt-7">
          <legend className="text-[14px] font-semibold">Asset categories</legend>
          <div className="mt-3 grid sm:grid-cols-2 gap-2.5">{CATEGORIES.map((c) => <Checkbox key={c} label={c} description={`${data.assets.filter((a) => a.category === c).length} assets`} checked={v.categories.includes(c)} disabled={v.categories.includes(c) && data.assets.some((a) => a.category === c)} onChange={(x) => setV({ ...v, categories: x ? [...v.categories, c] : v.categories.filter((y) => y !== c) as AssetCategory[] })} />)}</div>
          <p className="mt-2 text-[12px] text-ink-500">Categories in use can’t be disabled.</p>
        </fieldset>
        <div className="mt-7">
          <h3 className="text-[14px] font-semibold">Department management</h3>
          <ul className="mt-3 divide-y divide-line rounded-xl border border-line">
            {v.departments.map((d, i) => (
              <li key={`${d}-${i}`} className="flex items-center gap-3 px-4 py-2.5">
                {editing?.i === i ? (
                  <>
                    <Input aria-label="Department name" className="h-9" value={editing.name} onChange={(e) => setEditing({ i, name: e.target.value })} />
                    <Button size="sm" disabled={!editing.name.trim()} onClick={() => { setV({ ...v, departments: v.departments.map((x, j) => (j === i ? editing.name.trim() : x)) }); setEditing(null); }}>Done</Button>
                    <button aria-label="Cancel rename" onClick={() => setEditing(null)} className="text-ink-400"><X className="h-4 w-4" /></button>
                  </>
                ) : (
                  <>
                    <span className="flex-1 text-[13.5px]">{d}</span>
                    <span className="text-[12px] text-ink-500">{data.assets.filter((a) => a.department === d).length} assets</span>
                    <button aria-label={`Rename ${d}`} disabled={inUse(d)} title={inUse(d) ? "Departments with assets can’t be renamed" : undefined} onClick={() => setEditing({ i, name: d })} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-canvas disabled:opacity-30"><Pencil className="h-3.5 w-3.5" /></button>
                    <button aria-label={`Remove ${d}`} disabled={inUse(d)} title={inUse(d) ? "Departments with assets can’t be removed" : undefined} onClick={() => setV({ ...v, departments: v.departments.filter((_, j) => j !== i) })} className="grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-danger-50 hover:text-danger-600 disabled:opacity-30"><Trash2 className="h-3.5 w-3.5" /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2 max-w-md">
            <Input aria-label="New department" placeholder="Add a department" value={newDept} onChange={(e) => setNewDept(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && newDept.trim() && !v.departments.includes(newDept.trim())) { setV({ ...v, departments: [...v.departments, newDept.trim()] }); setNewDept(""); } }} />
            <Button variant="secondary" icon={<Plus className="h-4 w-4" />} disabled={!newDept.trim() || v.departments.includes(newDept.trim())} onClick={() => { setV({ ...v, departments: [...v.departments, newDept.trim()] }); setNewDept(""); }}>Add</Button>
          </div>
        </div>
      </div>
      <SaveBar dirty={dirty} saving={saving} onReset={() => setV(pick(org))} onSave={() => (v.fiscalYearStartMonth !== org.fiscalYearStartMonth || v.framework !== org.framework ? setFyConfirm(true) : save())} />
      <ConfirmDialog open={fyConfirm} onClose={() => setFyConfirm(false)} onConfirm={save} loading={saving} title="Change fiscal year or framework?" confirmLabel="Save changes"
        body="Changing the fiscal year or accounting framework affects how reporting periods, dashboards and disclosures are presented across the workspace." />
    </Card>
  );
}

function NotificationSettings() {
  const { state, actions } = useApp();
  const toast = useToast();
  const p = state.notificationPrefs;
  const set = (k: keyof typeof p, v: boolean) => { actions.setNotificationPrefs({ ...p, [k]: v }); toast.success("Notification settings saved"); };
  return (
    <Card className="p-6">
      <h2 className="text-[16px] font-semibold">Notifications</h2>
      <p className="text-[13px] text-ink-500">Choose which reminders appear in your notification center. Saved in this browser.</p>
      <div className="mt-6 space-y-5">
        <Switch label="Depreciation reminders" description="Monthly depreciation runs and assets pending calculation" checked={p.depreciation} onChange={(v) => set("depreciation", v)} />
        <Switch label="Compliance review reminders" description="Open review items, condition assessments and disposition approvals" checked={p.compliance} onChange={(v) => set("compliance", v)} />
        <Switch label="Grant restriction reminders" description="New grant-funded assets and restriction review dates" checked={p.grants} onChange={(v) => set("grants", v)} />
        <Switch label="Report notifications" description="When financial reports are generated" checked={p.reports} onChange={(v) => set("reports", v)} />
      </div>
    </Card>
  );
}

function DemoSettings() {
  const { role, actions } = useApp();
  const router = useRouter();
  const toast = useToast();
  const [confirm, setConfirm] = useState<"reset" | "reload" | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="text-[16px] font-semibold">Workspace Data</h2>
        <p className="text-[13px] text-ink-500">Maintenance tools for administrators. Changes apply to this workspace.</p>
        <div className="mt-6 divide-y divide-line rounded-xl border border-line">
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><div className="text-[14px] font-medium">Reset workspace data</div><div className="text-[13px] text-ink-500">Restore both organizations, users and activity to their original state.</div></div>
            <Button variant="danger" icon={<RotateCcw className="h-4 w-4" />} onClick={() => setConfirm("reset")}>Reset data</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><div className="text-[14px] font-medium">Restore default records</div><div className="text-[13px] text-ink-500">Replace this organization’s assets, grants, assessments and dispositions with the default records.</div></div>
            <Button variant="secondary" onClick={() => setConfirm("reload")}>Restore records</Button>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><div className="text-[14px] font-medium">View as role</div><div className="text-[13px] text-ink-500">Experience role-specific navigation and permissions.</div></div>
            <div className="w-64"><Select aria-label="View as role" value={role} onChange={(e) => { actions.setRole(e.target.value as Role); toast.info(`Now viewing as ${e.target.value}`); if (e.target.value !== "Organization Administrator" && e.target.value !== "Finance Director") router.push("/dashboard"); }}>{ROLES.map((r) => <option key={r}>{r}</option>)}</Select></div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div><div className="text-[14px] font-medium">Lock session</div><div className="text-[13px] text-ink-500">Signs you out immediately, as an inactivity timeout would.</div></div>
            <Button variant="secondary" icon={<Timer className="h-4 w-4" />} onClick={() => { actions.signOut(); router.push("/session-expired"); }}>Lock now</Button>
          </div>
        </div>
      </Card>
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} loading={busy} tone={confirm === "reset" ? "danger" : "primary"}
        title={confirm === "reset" ? "Reset all workspace data?" : "Restore default records?"} confirmLabel={confirm === "reset" ? "Reset data" : "Restore records"}
        body={confirm === "reset" ? "Every change you made — assets, runs, grants, users, notes and activity — will be discarded. You’ll stay signed in." : "Assets, grants, assessments, dispositions and depreciation runs for this organization will be replaced with the default records."}
        onConfirm={async () => { setBusy(true); await request(() => (confirm === "reset" ? actions.resetDemo() : actions.reloadSampleAssets())); setBusy(false); setConfirm(null); toast.success(confirm === "reset" ? "Workspace data reset" : "Default records restored"); router.push("/dashboard"); }} />
    </div>
  );
}
