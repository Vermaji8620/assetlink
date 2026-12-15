"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  AppNotification, Asset, AssetDocument, AuditEntry, ComplianceItem, ConditionAssessment, Disposition, DispositionStatus,
  Grant, NotificationPrefs, Organization, OrgData, ReviewStatus, Role, Session, User,
} from "@/types";
import { buildGovData, buildNpData, DEMO_EMAIL, DEMO_PASSWORD, emptyOrgData, GOV_ID, NP_ID, users as seedUsers } from "@/data/seed";
import { accumulatedAt, depreciableBase, grossCost, isDepreciable, monthsInService, onBooks, postedAccumulated, toCalc } from "@/lib/depreciation";
import { availableFiscalYears, fyOf, latestPosted } from "@/lib/analytics";
import { can as roleCan, type Permission } from "@/lib/permissions";
import { addMonthsEnd, fmtUSD, monthLabel, nowISO, parseDate, todayISO } from "@/utils/format";

const STORAGE_KEY = "assetlink:v1";
const TAB_KEY = "assetlink:tab";
const VERSION = 4;

interface Account { email: string; password: string; userId: string; verified: boolean }

export interface AppState {
  version: number;
  orgs: Record<string, OrgData>;
  users: User[];
  accounts: Account[];
  session: Session | null;
  fiscalYear: Record<string, number>;
  notificationPrefs: NotificationPrefs;
  sidebarCollapsed: boolean;
  pendingUserId?: string; // signup awaiting verification/onboarding
  pendingOrgName?: string;
}

function initialState(): AppState {
  return {
    version: VERSION,
    orgs: { [GOV_ID]: buildGovData(), [NP_ID]: buildNpData() },
    users: seedUsers.map((u) => ({ ...u })),
    accounts: [
      { email: DEMO_EMAIL, password: DEMO_PASSWORD, userId: "usr-sarah", verified: true },
      ...seedUsers.filter((u) => u.id !== "usr-sarah" && u.status === "Active").map((u) => ({ email: u.email, password: DEMO_PASSWORD, userId: u.id, verified: true })),
    ],
    session: null,
    fiscalYear: {},
    notificationPrefs: { depreciation: true, compliance: true, grants: true, reports: true, email: false },
    sidebarCollapsed: false,
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialState();
    const s = JSON.parse(raw) as AppState;
    if (s.version !== VERSION) return initialState();
    if (s.session && !s.session.remember && !sessionStorage.getItem(TAB_KEY)) s.session = null;
    return s;
  } catch {
    return initialState();
  }
}

export interface RunResult {
  periodEnd: string;
  processed: { id: string; name: string; amount: number }[];
  skipped: { id: string; name: string; reason: string }[];
  amount: number;
}

// --------- pure helpers used by the run-depreciation wizard ---------
export function previewDepreciation(data: OrgData, periodEnd: string, assetIds: string[]): RunResult {
  const processed: RunResult["processed"] = [];
  const skipped: RunResult["skipped"] = [];
  for (const id of assetIds) {
    const a = data.assets.find((x) => x.id === id);
    if (!a) continue;
    if (!isDepreciable(a.method)) { skipped.push({ id, name: a.name, reason: a.method === "Modified Approach" ? "Modified approach — not depreciated" : "Non-depreciable asset" }); continue; }
    if (!onBooks(a, periodEnd) || a.status === "Disposed") { skipped.push({ id, name: a.name, reason: "Not on books for this period" }); continue; }
    if (!a.usefulLifeYears) { skipped.push({ id, name: a.name, reason: "Missing useful life" }); continue; }
    if (a.method === "Units of Production" && !a.totalUnits) { skipped.push({ id, name: a.name, reason: "Missing estimated lifetime units" }); continue; }
    if (parseDate(a.depreciatedThrough) >= parseDate(periodEnd)) { skipped.push({ id, name: a.name, reason: "Already posted for this period" }); continue; }
    const amount = runAmount(a, periodEnd);
    if (amount <= 0) { skipped.push({ id, name: a.name, reason: "Fully depreciated" }); continue; }
    processed.push({ id, name: a.name, amount });
  }
  return { periodEnd, processed, skipped, amount: Math.round(processed.reduce((s, p) => s + p.amount, 0) * 100) / 100 };
}

function advanceUnits(a: Asset, periodEnd: string): number | undefined {
  if (a.method !== "Units of Production" || !a.unitsUsed) return a.unitsUsed;
  const m = monthsInService(a.inServiceDate, a.depreciatedThrough) || 1;
  const perMonth = a.unitsUsed / m;
  const months = Math.max(0, monthsInService(a.depreciatedThrough, periodEnd) - 1);
  return Math.min(a.totalUnits ?? Infinity, Math.round(a.unitsUsed + perMonth * months));
}

function runAmount(a: Asset, periodEnd: string) {
  const before = postedAccumulated(a, a.depreciatedThrough);
  const next = { ...a, unitsUsed: advanceUnits(a, periodEnd), depreciatedThrough: periodEnd };
  const after = accumulatedAt(toCalc(next), periodEnd);
  return Math.round(Math.max(0, Math.min(depreciableBase(a), after) - before) * 100) / 100;
}

// ---------------------------------------------------------------------

interface Ctx {
  state: AppState;
  data: OrgData;
  org: Organization;
  user: User;
  role: Role;
  fiscalYear: number;
  can: (p: Permission) => boolean;
  actions: ReturnType<typeof createActions>;
}

const AppContext = createContext<Ctx | null>(null);
const RawContext = createContext<{ state: AppState; actions: ReturnType<typeof createActions> } | null>(null);

type SetState = (fn: (s: AppState) => AppState) => void;

function createActions(set: SetState, get: () => AppState) {
  const session = () => get().session!;
  const actor = () => {
    const s = get();
    const u = s.users.find((x) => x.id === s.session?.userId);
    return u ? `${u.firstName} ${u.lastName}` : "System";
  };
  const mutateOrg = (fn: (d: OrgData, s: AppState) => OrgData) =>
    set((s) => {
      if (!s.session) return s;
      const d = s.orgs[s.session.orgId];
      return { ...s, orgs: { ...s.orgs, [s.session.orgId]: fn(d, s) } };
    });
  let seq = 0;
  const audit = (d: OrgData, e: Omit<AuditEntry, "id" | "timestamp" | "user">): OrgData => ({
    ...d,
    audit: [{ id: `AUD-${Date.now().toString().slice(-6)}${seq++}`, timestamp: nowISO(), user: actor(), ...e }, ...d.audit],
  });
  const notify = (d: OrgData, n: Omit<AppNotification, "id" | "date" | "read">): OrgData => {
    const prefs = get().notificationPrefs;
    const map: Record<AppNotification["category"], boolean> = {
      Depreciation: prefs.depreciation, Compliance: prefs.compliance, Infrastructure: prefs.compliance,
      Grants: prefs.grants, Dispositions: prefs.compliance, Reports: prefs.reports,
    };
    if (!map[n.category]) return d;
    return { ...d, notifications: [{ id: `NTF-${Date.now()}${seq++}`, date: nowISO(), read: false, ...n }, ...d.notifications] };
  };
  const setAsset = (d: OrgData, id: string, fn: (a: Asset) => Asset): OrgData => ({ ...d, assets: d.assets.map((a) => (a.id === id ? fn(a) : a)) });

  return {
    // ---------------- Authentication ----------------
    signIn(email: string, password: string, remember: boolean): { ok: true } | { ok: false; error: string } {
      const s = get();
      const acc = s.accounts.find((a) => a.email.toLowerCase() === email.trim().toLowerCase());
      if (!acc || acc.password !== password) return { ok: false, error: "The email or password you entered is incorrect." };
      const user = s.users.find((u) => u.id === acc.userId)!;
      if (user.status === "Deactivated") return { ok: false, error: "This account has been deactivated. Contact your organization administrator." };
      if (!acc.verified) {
        set((st) => ({ ...st, pendingUserId: user.id }));
        return { ok: false, error: "verify" };
      }
      const orgId = user.orgIds[0];
      sessionStorage.setItem(TAB_KEY, "1");
      set((st) => {
        const next: AppState = { ...st, session: { userId: user.id, orgId, role: user.role, remember, signedInAt: nowISO() } };
        return next;
      });
      mutateOrg((d) => audit(d, { action: "Signed In", recordType: "Session", recordId: user.id, description: `${user.firstName} ${user.lastName} signed in` }));
      return { ok: true };
    },
    demoSignIn(role?: Role) {
      sessionStorage.setItem(TAB_KEY, "1");
      set((s) => ({ ...s, session: { userId: "usr-sarah", orgId: GOV_ID, role: role ?? "Finance Director", remember: true, signedInAt: nowISO() } }));
    },
    signOut() {
      sessionStorage.removeItem(TAB_KEY);
      set((s) => ({ ...s, session: null }));
    },
    register(input: { firstName: string; lastName: string; email: string; orgName: string; password: string }): { ok: boolean; error?: string } {
      const s = get();
      if (s.accounts.some((a) => a.email.toLowerCase() === input.email.toLowerCase())) return { ok: false, error: "An account with this email already exists." };
      const id = `usr-${Date.now()}`;
      const user: User = {
        id, firstName: input.firstName, lastName: input.lastName, email: input.email, role: "Organization Administrator",
        department: "Finance", title: "Organization Administrator", status: "Active", lastActive: nowISO(), orgIds: [],
      };
      set((st) => ({
        ...st,
        users: [...st.users, user],
        accounts: [...st.accounts, { email: input.email, password: input.password, userId: id, verified: false }],
        pendingUserId: id,
        pendingOrgName: input.orgName,
      }));
      return { ok: true };
    },
    verifyEmail() {
      set((s) => ({ ...s, accounts: s.accounts.map((a) => (a.userId === s.pendingUserId ? { ...a, verified: true } : a)) }));
    },
    accountExists(email: string) {
      return get().accounts.some((a) => a.email.toLowerCase() === email.trim().toLowerCase());
    },
    resetPassword(email: string, password: string) {
      set((s) => ({ ...s, accounts: s.accounts.map((a) => (a.email.toLowerCase() === email.toLowerCase() ? { ...a, password } : a)) }));
    },
    completeOnboarding(cfg: {
      name: string; type: Organization["type"]; city: string; state: string; country: string; framework: Organization["framework"];
      fiscalYearStartMonth: number; capitalizationThreshold: number; categories: Organization["categories"]; departments: string[];
      defaultMethod: Organization["defaultMethod"]; importSample: boolean;
    }) {
      const s = get();
      const userId = s.pendingUserId;
      if (!userId) return;
      const orgId = `org-${Date.now()}`;
      const org: Organization = {
        id: orgId, name: cfg.name, shortName: cfg.name.split(" ").slice(-1)[0], department: "Finance Department", type: cfg.type,
        framework: cfg.framework, city: cfg.city, state: cfg.state, country: cfg.country, address: `${cfg.city}, ${cfg.state}`,
        phone: "", email: "", currency: "USD", fiscalYearStartMonth: cfg.fiscalYearStartMonth, capitalizationThreshold: cfg.capitalizationThreshold,
        defaultMethod: cfg.defaultMethod, categories: cfg.categories, departments: cfg.departments,
        logoInitials: cfg.name.split(/\s+/).filter((w) => /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]).join("") || "AL",
      };
      let data = emptyOrgData(org);
      if (cfg.importSample) {
        const sample = buildGovData();
        const depts = Array.from(new Set([...cfg.departments, ...sample.org.departments]));
        org.departments = depts;
        org.categories = Array.from(new Set([...cfg.categories, ...sample.org.categories]));
        data = { ...sample, org, audit: [], notifications: sample.notifications.slice(0, 2), reports: [] };
      }
      sessionStorage.setItem(TAB_KEY, "1");
      set((st) => ({
        ...st,
        orgs: { ...st.orgs, [orgId]: data },
        users: st.users.map((u) => (u.id === userId ? { ...u, orgIds: [orgId, ...u.orgIds] } : u)),
        session: { userId, orgId, role: "Organization Administrator", remember: true, signedInAt: nowISO() },
        pendingUserId: undefined,
      }));
      mutateOrg((d) => audit(d, { action: "Created", recordType: "Settings", recordId: orgId, description: `Created workspace for ${cfg.name}` }));
    },

    // ---------------- Workspace ----------------
    switchOrg(orgId: string) {
      set((s) => (s.session ? { ...s, session: { ...s.session, orgId } } : s));
    },
    setRole(role: Role) {
      set((s) => (s.session ? { ...s, session: { ...s.session, role } } : s));
    },
    setFiscalYear(fy: number) {
      set((s) => (s.session ? { ...s, fiscalYear: { ...s.fiscalYear, [s.session.orgId]: fy } } : s));
    },
    toggleSidebar() {
      set((s) => ({ ...s, sidebarCollapsed: !s.sidebarCollapsed }));
    },
    updateOrg(patch: Partial<Organization>, label = "Updated organization settings") {
      mutateOrg((d) => {
        const changes = Object.entries(patch)
          .filter(([k, v]) => JSON.stringify((d.org as unknown as Record<string, unknown>)[k]) !== JSON.stringify(v))
          .map(([k, v]) => ({ field: k, from: String((d.org as unknown as Record<string, unknown>)[k] ?? "—"), to: String(v) }));
        return audit({ ...d, org: { ...d.org, ...patch } }, { action: "Updated", recordType: "Settings", recordId: d.org.id, description: label, changes });
      });
    },

    // ---------------- Assets ----------------
    saveAsset(input: Asset, isNew: boolean) {
      mutateOrg((d) => {
        if (isNew) {
          const asset: Asset = {
            ...input,
            depreciatedThrough: addMonthsEnd(input.inServiceDate || input.acquisitionDate, -1),
            createdAt: nowISO(), updatedAt: nowISO(),
          };
          let next = { ...d, assets: [asset, ...d.assets] };
          next = audit(next, {
            action: "Created", recordType: "Asset", recordId: asset.id, department: asset.department,
            description: `${asset.status === "Draft" ? "Saved draft" : "Registered a new asset"}: ${asset.name}`,
            changes: [{ field: "Acquisition Cost", from: "—", to: fmtUSD(asset.acquisitionCost) }, { field: "Status", from: "—", to: asset.status }],
          });
          if (asset.grantId) next = notify(next, { title: "New grant-funded asset has been registered", body: `${asset.name} was linked to ${d.grants.find((g) => g.id === asset.grantId)?.name ?? asset.grantId}.`, category: "Grants", href: `/assets/${asset.id}` });
          return next;
        }
        const prev = d.assets.find((a) => a.id === input.id)!;
        const fields: [keyof Asset, string, (v: unknown) => string][] = [
          ["name", "Name", String], ["category", "Category", String], ["department", "Department", String], ["location", "Location", String],
          ["acquisitionCost", "Acquisition Cost", (v) => fmtUSD(Number(v))], ["additionalCosts", "Additional Costs", (v) => fmtUSD(Number(v))],
          ["salvageValue", "Salvage Value", (v) => fmtUSD(Number(v))], ["usefulLifeYears", "Useful Life", (v) => (v ? `${v} years` : "Not set")],
          ["method", "Depreciation Method", String], ["status", "Status", String], ["condition", "Condition", String],
          ["grantId", "Grant", (v) => String(v ?? "—")], ["unitsUsed", "Units Used", (v) => String(v ?? "—")], ["responsible", "Responsible Person", String],
        ];
        const changes = fields
          .filter(([k]) => JSON.stringify(prev[k] ?? null) !== JSON.stringify(input[k] ?? null))
          .map(([k, label, f]) => ({ field: label, from: f(prev[k]), to: f(input[k]) }));
        // A change to the depreciation configuration re-opens unposted calculation from in-service.
        let updated: Asset = { ...input, updatedAt: nowISO() };
        const configChanged = ["acquisitionCost", "additionalCosts", "salvageValue", "usefulLifeYears", "method", "inServiceDate"].some(
          (k) => JSON.stringify(prev[k as keyof Asset]) !== JSON.stringify(input[k as keyof Asset]),
        );
        if (prev.usefulLifeYears == null && input.usefulLifeYears) updated = { ...updated, status: updated.status === "Under Review" ? "Active" : updated.status };
        let next = setAsset(d, input.id, () => updated);
        next = audit(next, { action: "Updated", recordType: "Asset", recordId: input.id, department: input.department, description: `Updated ${input.name}${configChanged ? " (depreciation configuration)" : ""}`, changes });
        return next;
      });
    },
    addAssetDocuments(assetId: string, docs: AssetDocument[]) {
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const next = setAsset(d, assetId, (x) => ({ ...x, documents: [...docs, ...x.documents] }));
        return audit(next, { action: "Updated", recordType: "Asset", recordId: assetId, department: a.department, description: `Added ${docs.length} document${docs.length > 1 ? "s" : ""} to ${a.name}`, changes: docs.map((x) => ({ field: "Document", from: "—", to: x.name })) });
      });
    },
    removeAssetDocument(assetId: string, docId: string) {
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const doc = a.documents.find((x) => x.id === docId);
        const next = setAsset(d, assetId, (x) => ({ ...x, documents: x.documents.filter((y) => y.id !== docId) }));
        return audit(next, { action: "Deleted", recordType: "Asset", recordId: assetId, department: a.department, description: `Removed document from ${a.name}`, changes: [{ field: "Document", from: doc?.name ?? "", to: "—" }] });
      });
    },
    reviewImpairment(assetId: string, indicators: string[], note: string) {
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const flagged = indicators.length > 0;
        let next = setAsset(d, assetId, (x) => ({ ...x, impairmentFlag: flagged }));
        next = audit(next, { action: "Reviewed", recordType: "Asset", recordId: assetId, department: a.department, description: `Impairment indicator review for ${a.name}: ${flagged ? "indicators present" : "no indicators"}`, changes: [{ field: "Impairment Indicator", from: a.impairmentFlag ? "Yes" : "No", to: flagged ? "Yes" : "No" }] });
        if (flagged && !d.compliance.some((c) => c.assetId === assetId && c.category === "Impairment review indicators" && c.status !== "Reviewed")) {
          const item: ComplianceItem = {
            id: `CMP-${String(d.compliance.length + 1).padStart(3, "0")}${Date.now().toString().slice(-3)}`,
            title: `Impairment indicators identified — ${a.name}`, category: "Impairment review indicators", status: "Pending Review", severity: "High",
            assetId, department: a.department, dueDate: addMonthsEnd(todayISO(), 1), detail: `Indicators: ${indicators.join("; ")}. ${note}`.trim(), notes: [],
          };
          next = { ...next, compliance: [item, ...next.compliance] };
          next = notify(next, { title: "Impairment indicator flagged", body: `${a.name} was flagged for impairment review.`, category: "Compliance", href: `/compliance` });
        }
        return next;
      });
    },

    // ---------------- Depreciation ----------------
    runDepreciation(periodEnd: string, assetIds: string[], scope: string): RunResult {
      const s = get();
      const d = s.orgs[s.session!.orgId];
      const result = previewDepreciation(d, periodEnd, assetIds);
      const ids = new Set(result.processed.map((p) => p.id));
      mutateOrg((data) => {
        let next: OrgData = {
          ...data,
          assets: data.assets.map((a) => (ids.has(a.id) ? { ...a, unitsUsed: advanceUnits(a, periodEnd), depreciatedThrough: periodEnd, updatedAt: nowISO() } : a)),
        };
        const runId = `RUN-${periodEnd.slice(0, 7)}`;
        const existing = next.runs.find((r) => r.id === runId);
        const run = {
          id: runId, periodEnd, label: monthLabel(periodEnd), runAt: nowISO(), runBy: actor(),
          assetCount: (existing?.assetCount ?? 0) + result.processed.length, amount: Math.round(((existing?.amount ?? 0) + result.amount) * 100) / 100,
          skipped: result.skipped.length, scope,
        };
        next = { ...next, runs: existing ? next.runs.map((r) => (r.id === runId ? run : r)) : [...next.runs, run].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd)) };
        next = audit(next, { action: "Ran", recordType: "Depreciation", recordId: runId, description: `Posted depreciation for period ending ${monthLabel(periodEnd)}: ${fmtUSD(result.amount, true)} across ${result.processed.length} assets`, changes: [{ field: "Period", from: "Open", to: "Posted" }, { field: "Amount", from: "—", to: fmtUSD(result.amount, true) }] });
        // resolve "awaiting first calculation" items for processed assets
        next = { ...next, compliance: next.compliance.map((c) => (c.assetId && ids.has(c.assetId) && c.category === "Depreciation configuration" && c.status !== "Reviewed" ? { ...c, status: "Reviewed" as ReviewStatus, notes: [...c.notes, { date: nowISO(), user: actor(), text: `Resolved by depreciation run ${runId}.` }] } : c)) };
        next = notify(next, { title: "Depreciation run completed", body: `${monthLabel(periodEnd)}: ${fmtUSD(result.amount, true)} posted across ${result.processed.length} assets.`, category: "Depreciation", href: "/depreciation/schedules" });
        return next;
      });
      return result;
    },

    // ---------------- Infrastructure ----------------
    addAssessment(ca: Omit<ConditionAssessment, "id" | "rating">) {
      mutateOrg((d) => {
        const rating = ca.score >= 85 ? "Excellent" : ca.score >= 70 ? "Good" : ca.score >= 55 ? "Fair" : "Poor";
        const a = d.assets.find((x) => x.id === ca.assetId)!;
        const rec: ConditionAssessment = { ...ca, rating, id: `CA-${ca.assetId.slice(4)}-${ca.date.slice(0, 7)}-${Date.now().toString().slice(-3)}` };
        let next: OrgData = { ...d, assessments: [...d.assessments, rec] };
        next = setAsset(next, a.id, (x) => ({ ...x, condition: rating }));
        next = audit(next, { action: "Created", recordType: "Assessment", recordId: rec.id, department: a.department, description: `Recorded condition assessment for ${a.name} (score ${ca.score})`, changes: [{ field: "Condition Score", from: String(d.assessments.filter((x) => x.assetId === a.id).slice(-1)[0]?.score ?? "—"), to: String(ca.score) }] });
        // Close overdue-assessment items for this asset
        next = { ...next, compliance: next.compliance.map((c) => (c.assetId === a.id && c.category === "Infrastructure condition assessments" && c.title.includes("past its review date") ? { ...c, status: "Reviewed", notes: [...c.notes, { date: nowISO(), user: actor(), text: `New assessment recorded ${ca.date}.` }] } : c)) };
        if (a.targetCondition && ca.score < a.targetCondition) {
          next = {
            ...next,
            compliance: [{ id: `CMP-${Date.now().toString().slice(-5)}`, title: `Assessed condition below established target — ${a.name}`, category: "Infrastructure condition assessments", status: "Requires Attention", severity: "High", assetId: a.id, department: a.department, dueDate: addMonthsEnd(todayISO(), 3), detail: `Assessed condition ${ca.score} is below the established target of ${a.targetCondition}. Review modified approach eligibility and disclosure requirements.`, notes: [] }, ...next.compliance],
          };
          next = notify(next, { title: `${a.name} condition assessment requires attention`, body: `Assessed condition ${ca.score} is below the target of ${a.targetCondition}.`, category: "Infrastructure", href: `/infrastructure/${a.id}` });
        }
        return next;
      });
    },

    // ---------------- Grants ----------------
    saveGrant(g: Grant, isNew: boolean) {
      mutateOrg((d) => {
        if (isNew) {
          const next = { ...d, grants: [{ ...g, history: [{ date: nowISO(), text: "Grant record created", user: actor() }] }, ...d.grants] };
          return audit(next, { action: "Created", recordType: "Grant", recordId: g.id, description: `Created grant ${g.name}`, changes: [{ field: "Award", from: "—", to: fmtUSD(g.award) }] });
        }
        const prev = d.grants.find((x) => x.id === g.id)!;
        const changes = (["name", "funder", "award", "startDate", "endDate", "status"] as const)
          .filter((k) => prev[k] !== g[k]).map((k) => ({ field: k, from: String(prev[k]), to: String(g[k]) }));
        const next = { ...d, grants: d.grants.map((x) => (x.id === g.id ? { ...g, history: [{ date: nowISO(), text: "Grant details updated", user: actor() }, ...g.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: g.id, description: `Updated grant ${g.name}`, changes });
      });
    },
    associateAsset(grantId: string, assetId: string, amount: number, restrictions?: string) {
      mutateOrg((d) => {
        const g = d.grants.find((x) => x.id === grantId)!;
        const a = d.assets.find((x) => x.id === assetId)!;
        let next = setAsset(d, assetId, (x) => ({ ...x, grantId, grantAmount: amount, fundingSource: "Grant", restrictions: restrictions || x.restrictions || g.restrictions.map((r) => r.text).join(" "), dispositionRequirements: g.dispositionConditions }));
        next = { ...next, grants: next.grants.map((x) => (x.id === grantId ? { ...x, history: [{ date: nowISO(), text: `Associated ${a.name} (${fmtUSD(amount)})`, user: actor() }, ...x.history] } : x)) };
        next = audit(next, { action: "Updated", recordType: "Grant", recordId: grantId, department: a.department, description: `Associated ${a.name} with ${g.name}`, changes: [{ field: "Asset", from: "—", to: a.id }, { field: "Allocated Amount", from: "—", to: fmtUSD(amount) }] });
        return notify(next, { title: "New grant-funded asset has been registered", body: `${a.name} was linked to ${g.name}.`, category: "Grants", href: `/grants/${grantId}` });
      });
    },
    removeAssociation(assetId: string) {
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const g = d.grants.find((x) => x.id === a.grantId);
        let next = setAsset(d, assetId, (x) => ({ ...x, grantId: undefined, grantAmount: undefined, fundingSource: "General Fund", restrictions: undefined, dispositionRequirements: undefined }));
        if (g) next = { ...next, grants: next.grants.map((x) => (x.id === g.id ? { ...x, history: [{ date: nowISO(), text: `Removed association with ${a.name}`, user: actor() }, ...x.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: g?.id ?? "—", department: a.department, description: `Removed ${a.name} from ${g?.name ?? "grant"}`, changes: [{ field: "Asset", from: a.id, to: "—" }] });
      });
    },
    addRestriction(grantId: string, text: string, reviewDate?: string) {
      mutateOrg((d) => {
        const g = d.grants.find((x) => x.id === grantId)!;
        const next = { ...d, grants: d.grants.map((x) => (x.id === grantId ? { ...x, restrictions: [...x.restrictions, { id: `${grantId}-R${Date.now().toString().slice(-4)}`, text, reviewDate }], history: [{ date: nowISO(), text: "Added funding restriction", user: actor() }, ...x.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: grantId, description: `Added restriction to ${g.name}`, changes: [{ field: "Restrictions", from: `${g.restrictions.length} items`, to: `${g.restrictions.length + 1} items` }] });
      });
    },
    addGrantDocuments(grantId: string, docs: AssetDocument[]) {
      mutateOrg((d) => {
        const g = d.grants.find((x) => x.id === grantId)!;
        const next = { ...d, grants: d.grants.map((x) => (x.id === grantId ? { ...x, documents: [...docs, ...x.documents], history: [{ date: nowISO(), text: `Uploaded ${docs.map((y) => y.name).join(", ")}`, user: actor() }, ...x.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: grantId, description: `Uploaded supporting document to ${g.name}` });
      });
    },

    // ---------------- Dispositions ----------------
    createDisposition(input: Omit<Disposition, "id" | "createdAt" | "history" | "requestedBy">) {
      const id = `DSP-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === input.assetId)!;
        const disp: Disposition = { ...input, id, createdAt: nowISO(), requestedBy: actor(), history: [{ date: nowISO(), status: input.status, user: actor() }] };
        let next = { ...d, dispositions: [disp, ...d.dispositions] };
        next = setAsset(next, a.id, (x) => ({ ...x, status: "Pending Disposition" }));
        next = audit(next, { action: "Created", recordType: "Disposition", recordId: id, department: a.department, description: `${input.status === "Draft" ? "Drafted" : "Submitted"} disposition (${input.method.toLowerCase()}) for ${a.name}`, changes: [{ field: "Asset Status", from: a.status, to: "Pending Disposition" }] });
        if (input.status === "Pending Review") next = notify(next, { title: "Asset disposition request awaits approval", body: `${a.name} — ${input.method.toLowerCase()} requested by ${actor()}.`, category: "Dispositions", href: "/dispositions" });
        return next;
      });
      return id;
    },
    transitionDisposition(id: string, to: DispositionStatus, note?: string) {
      mutateOrg((d) => {
        const disp = d.dispositions.find((x) => x.id === id)!;
        const a = d.assets.find((x) => x.id === disp.assetId)!;
        let updated: Disposition = { ...disp, status: to, history: [...disp.history, { date: nowISO(), status: to, user: actor(), note }] };
        let next = d;
        if (to === "Completed") {
          const date = disp.proposedDate;
          const cost = grossCost(a);
          const acc = postedAccumulated(a, date);
          const nbv = cost - acc;
          updated = { ...updated, snapshot: { cost, accumulated: acc, nbv, gainLoss: disp.proceeds - disp.costs - nbv } };
          next = setAsset(next, a.id, (x) => ({ ...x, status: "Disposed", disposal: { date, method: disp.method, proceeds: disp.proceeds, costs: disp.costs } }));
        } else if (to === "Rejected") {
          next = setAsset(next, a.id, (x) => ({ ...x, status: "Active" }));
        }
        next = { ...next, dispositions: next.dispositions.map((x) => (x.id === id ? updated : x)) };
        next = { ...next, compliance: next.compliance.map((c) => (c.assetId === a.id && c.title.startsWith("Asset disposal awaiting") && (to === "Approved" || to === "Completed" || to === "Rejected") ? { ...c, status: "Reviewed", notes: [...c.notes, { date: nowISO(), user: actor(), text: `Disposition ${to.toLowerCase()}.` }] } : c)) };
        const action: AuditEntry["action"] = to === "Approved" ? "Approved" : to === "Completed" ? "Completed" : "Updated";
        next = audit(next, { action, recordType: "Disposition", recordId: id, department: a.department, description: `${to === "Pending Review" ? "Submitted" : to} disposition of ${a.name}`, changes: [{ field: "Status", from: disp.status, to }, ...(to === "Completed" ? [{ field: "Asset Status", from: a.status, to: "Disposed" }] : [])] });
        if (to === "Pending Review") next = notify(next, { title: "Asset disposition request awaits approval", body: `${a.name} — ${disp.method.toLowerCase()}.`, category: "Dispositions", href: "/dispositions" });
        return next;
      });
    },

    // ---------------- Compliance ----------------
    assignReviewer(id: string, reviewer: string) {
      mutateOrg((d) => {
        const c = d.compliance.find((x) => x.id === id)!;
        const next = { ...d, compliance: d.compliance.map((x) => (x.id === id ? { ...x, reviewer } : x)) };
        return audit(next, { action: "Updated", recordType: "Compliance", recordId: id, department: c.department, description: `Assigned reviewer for "${c.title}"`, changes: [{ field: "Reviewer", from: c.reviewer ?? "Unassigned", to: reviewer }] });
      });
    },
    addComplianceNote(id: string, text: string) {
      mutateOrg((d) => {
        const c = d.compliance.find((x) => x.id === id)!;
        const next = { ...d, compliance: d.compliance.map((x) => (x.id === id ? { ...x, notes: [...x.notes, { date: nowISO(), user: actor(), text }] } : x)) };
        return audit(next, { action: "Updated", recordType: "Compliance", recordId: id, department: c.department, description: `Added review note to "${c.title}"` });
      });
    },
    setComplianceStatus(id: string, status: ReviewStatus) {
      mutateOrg((d) => {
        const c = d.compliance.find((x) => x.id === id)!;
        const next = { ...d, compliance: d.compliance.map((x) => (x.id === id ? { ...x, status, reviewer: x.reviewer ?? actor() } : x)) };
        return audit(next, { action: status === "Reviewed" ? "Reviewed" : "Updated", recordType: "Compliance", recordId: id, department: c.department, description: `${status === "Reviewed" ? "Resolved" : "Updated"} "${c.title}"`, changes: [{ field: "Status", from: c.status, to: status }] });
      });
    },

    // ---------------- Notifications ----------------
    markRead(id: string) {
      mutateOrg((d) => ({ ...d, notifications: d.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
    },
    markAllRead() {
      mutateOrg((d) => ({ ...d, notifications: d.notifications.map((n) => ({ ...n, read: true })) }));
    },
    setNotificationPrefs(p: NotificationPrefs) {
      set((s) => ({ ...s, notificationPrefs: p }));
    },

    // ---------------- Users ----------------
    inviteUser(input: { firstName: string; lastName: string; email: string; role: Role; department: string; title: string }) {
      const s = get();
      if (s.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) return { ok: false, error: "A user with this email already exists." };
      const id = `usr-${Date.now()}`;
      set((st) => ({ ...st, users: [...st.users, { ...input, id, status: "Invited", lastActive: nowISO(), orgIds: [st.session!.orgId] }] }));
      mutateOrg((d) => audit(d, { action: "Invited", recordType: "User", recordId: id, description: `Invited ${input.firstName} ${input.lastName} as ${input.role}`, changes: [{ field: "Role", from: "—", to: input.role }] }));
      return { ok: true };
    },
    updateUser(id: string, patch: Partial<User>) {
      const prev = get().users.find((u) => u.id === id)!;
      set((s) => ({ ...s, users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
      const changes = (Object.keys(patch) as (keyof User)[]).filter((k) => prev[k] !== patch[k]).map((k) => ({ field: String(k), from: String(prev[k]), to: String(patch[k]) }));
      mutateOrg((d) => audit(d, { action: "Updated", recordType: "User", recordId: id, description: `Updated ${prev.firstName} ${prev.lastName}`, changes }));
    },
    changePassword(current: string, next: string) {
      const s = get();
      const acc = s.accounts.find((a) => a.userId === s.session?.userId);
      if (!acc || acc.password !== current) return { ok: false, error: "Current password is incorrect." };
      set((st) => ({ ...st, accounts: st.accounts.map((a) => (a.userId === st.session?.userId ? { ...a, password: next } : a)) }));
      return { ok: true };
    },

    // ---------------- Reports ----------------
    logReport(reportKey: string, title: string, fiscalYear: number, kind: "Generated" | "Exported", format?: string) {
      mutateOrg((d) => {
        let next: OrgData = kind === "Generated" ? { ...d, reports: [{ id: `GEN-${Date.now()}`, reportKey, title, fiscalYear, generatedAt: nowISO(), generatedBy: actor() }, ...d.reports] } : d;
        next = audit(next, { action: kind, recordType: "Report", recordId: `RPT-${reportKey}-${fiscalYear}`, description: `${kind} ${title} (FY ${fiscalYear})${format ? ` as ${format}` : ""}` });
        if (kind === "Generated") next = notify(next, { title: "Capital asset report has been generated", body: `${title} (FY ${fiscalYear}) generated by ${actor()}.`, category: "Reports", href: "/reports" });
        return next;
      });
    },
    logExport(recordType: AuditEntry["recordType"], description: string) {
      mutateOrg((d) => audit(d, { action: "Exported", recordType, recordId: "export", description }));
    },

    // ---------------- Demo ----------------
    resetDemo() {
      const keep = get().session;
      const fresh = initialState();
      set(() => ({ ...fresh, session: keep && fresh.users.some((u) => u.id === keep.userId) ? { ...keep, orgId: fresh.orgs[keep.orgId] ? keep.orgId : GOV_ID } : null }));
    },
    reloadSampleAssets() {
      mutateOrg((d) => {
        const sample = d.org.id === NP_ID ? buildNpData() : buildGovData();
        return audit({ ...d, assets: sample.assets, assessments: sample.assessments, grants: sample.grants, dispositions: sample.dispositions, runs: sample.runs }, { action: "Updated", recordType: "Settings", recordId: d.org.id, description: "Reloaded sample asset data" });
      });
    },
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const ref = useRef<AppState | null>(null);

  useEffect(() => {
    const loaded = loadState();
    ref.current = loaded;
    setState(loaded);
  }, []);
  useEffect(() => {
    if (state) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch {
        /* storage full or unavailable — app continues in memory */
      }
    }
  }, [state]);

  // Apply updates synchronously to the ref so sequential actions always read fresh state.
  const set = useCallback<SetState>((fn) => {
    const next = fn(ref.current!);
    ref.current = next;
    setState(next);
  }, []);
  const actions = useMemo(() => createActions(set, () => ref.current!), [set]);

  if (!state) {
    return (
      <div className="min-h-screen grid place-items-center bg-canvas" aria-busy="true">
        <div className="flex items-center gap-3 text-ink-500 text-sm">
          <span className="h-4 w-4 rounded-full border-2 border-brand-500 border-t-transparent animate-spin" />
          Loading AssetLink…
        </div>
      </div>
    );
  }
  return <RawContext.Provider value={{ state, actions }}>{children}</RawContext.Provider>;
}

/** Raw access (auth pages; may have no session). */
export function useStore() {
  const c = useContext(RawContext);
  if (!c) throw new Error("useStore must be used within AppProvider");
  return c;
}

/** Session-scoped access for protected pages. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const { state, actions } = useStore();
  const value = useMemo<Ctx | null>(() => {
    const s = state.session;
    if (!s) return null;
    const data = state.orgs[s.orgId] ?? state.orgs[GOV_ID];
    const user = state.users.find((u) => u.id === s.userId)!;
    const years = availableFiscalYears(data);
    const fy = state.fiscalYear[s.orgId] && years.includes(state.fiscalYear[s.orgId]) ? state.fiscalYear[s.orgId] : fyOf(latestPosted(data), data.org.fiscalYearStartMonth);
    return { state, data, org: data.org, user, role: s.role, fiscalYear: fy, can: (p) => roleCan(s.role, p), actions };
  }, [state, actions]);
  if (!value) return null;
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("useApp must be used within SessionProvider");
  return c;
}
