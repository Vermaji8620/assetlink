"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type {
  AppNotification, Asset, AssetDocument, AuditEntry, ComplianceItem, ConditionAssessment, DepreciationRun, Disposition, DispositionStatus,
  Grant, NotificationPrefs, Organization, OrgData, ReviewStatus, Role, Session, User,
} from "@/types";
import { emptyOrgData } from "@/data/seed";
import { accumulatedAt, depreciableBase, grossCost, isDepreciable, monthsInService, onBooks, postedAccumulated, toCalc } from "@/lib/depreciation";
import { availableFiscalYears, fyOf, latestPosted } from "@/lib/analytics";
import { can as roleCan, type Permission } from "@/lib/permissions";
import { commitCsv, fetchRegister, type CsvAssetRow } from "@/services/assetApi";
import { downloadWorkspaceDocument, loadWorkspaceRecords, uploadDocument, type RecordChanges } from "@/services/workspaceRecordsApi";
import { AccountApiError, accountApi, type AccountWorkspace } from "@/services/accountApi";
import { addMonthsEnd, fmtUSD, monthLabel, nowISO, parseDate, todayISO } from "@/utils/format";
import { WorkspaceLoadingSkeleton } from "@/components/ui/PageSkeleton";

const STORAGE_KEY = "assetlink:v1";
const TAB_KEY = "assetlink:tab";
const VERSION = 5;

export interface AppState {
  version: number;
  orgs: Record<string, OrgData>;
  users: User[];
  live?: boolean;
  authUnavailable?: boolean;
  session: Session | null;
  fiscalYear: Record<string, number>;
  notificationPrefs: NotificationPrefs;
  sidebarCollapsed: boolean;
  sidebarWidth: number;
  pendingUserId?: string; // signup awaiting verification/onboarding
  pendingOrgName?: string;
}

function initialState(): AppState {
  return {
    version: VERSION,
    orgs: {},
    users: [],
    session: null,
    fiscalYear: {},
    notificationPrefs: { depreciation: true, compliance: true, grants: true, reports: true, email: false },
    sidebarCollapsed: false,
    sidebarWidth: 260,
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return initialState();
    const previous = JSON.parse(raw) as AppState;
    if (previous.version !== VERSION && previous.version !== 4) return initialState();
    return {
      ...initialState(), fiscalYear: previous.fiscalYear ?? {}, sidebarCollapsed: previous.sidebarCollapsed ?? false,
      sidebarWidth: Number.isFinite(previous.sidebarWidth) ? Math.min(260, Math.max(76, previous.sidebarWidth!)) : previous.sidebarCollapsed ? 76 : 260,
    };
  } catch {
    return initialState();
  }
}

export interface RunResult {
  revision?: string;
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
      if (!s.session || s.live) return s;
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

  let latestActivityRequest = 0;
  let switchingWorkspace = false;
  let latestNotificationRequest = 0;
  let notificationWrites: Promise<void> = Promise.resolve();
  let pendingNotificationWrites = 0;
  async function syncNotifications(active: Session, path = "/notifications", data?: object, method = "GET", signal?: AbortSignal) {
    const sameSession = () => {
      const current = get().session;
      return current?.orgId === active.orgId && current.userId === active.userId && current.signedInAt === active.signedInAt;
    };
    const load = async () => {
      if (!sameSession() || signal?.aborted) return;
      const sequence = ++latestNotificationRequest;
      const result = await accountApi<{ notifications: AppNotification[]; notificationPrefs: NotificationPrefs }>(path, data, method, active.orgId, signal);
      if (signal?.aborted || sequence !== latestNotificationRequest || !sameSession()) return;
      set(state => ({ ...state, notificationPrefs: result.notificationPrefs, orgs: { ...state.orgs, [active.orgId]: {
        ...state.orgs[active.orgId], notifications: result.notifications,
      } } }));
    };
    if (method === "GET") {
      if (pendingNotificationWrites) await notificationWrites;
      return load();
    }
    pendingNotificationWrites++;
    const task = notificationWrites.then(load).finally(() => { pendingNotificationWrites--; });
    notificationWrites = task.catch(() => {});
    return task;
  }
  function updateRegister(active: Session, assets: Asset[]) {
    const sameWorkspace = () => get().session?.orgId === active.orgId && get().session?.userId === active.userId;
    if (!sameWorkspace()) return;
    set((state) => {
      const current = state.orgs[active.orgId];
      const updated = new Map(current.assets.map((asset) => [asset.id, asset]));
      for (const asset of assets) {
        const previous = updated.get(asset.id);
        if (!previous || previous.updatedAt <= asset.updatedAt) updated.set(asset.id, asset);
      }
      return { ...state, orgs: { ...state.orgs, [active.orgId]: { ...current, assets: [...updated.values()] } } };
    });
    // The successful write is already reflected above. Refresh its related activity independently.
    const request = ++latestActivityRequest;
    void accountApi<AuditEntry[]>("/assets/activity", undefined, "GET", active.orgId).then((audit) => {
      if (!sameWorkspace() || request !== latestActivityRequest) return;
      set((state) => ({ ...state, orgs: { ...state.orgs, [active.orgId]: { ...state.orgs[active.orgId], audit } } }));
    }).catch(() => {});
    void syncNotifications(active).catch(() => {});
  }

  function applyRecordChanges(active: Session, changes: RecordChanges) {
    if (get().session?.orgId !== active.orgId || get().session?.userId !== active.userId) return;
    if (changes.asset) updateRegister(active, [changes.asset]);
    if (!changes.grant && !changes.assessment && !changes.issue && !changes.disposition && !changes.compliance?.length) return;
    set((state) => {
      const data = state.orgs[active.orgId];
      const replace = <T extends { id: string }>(items: T[], updated?: T) => updated
        ? items.some((item) => item.id === updated.id) ? items.map((item) => item.id === updated.id ? updated : item) : [updated, ...items]
        : items;
      const previousGrant = changes.grant && data.grants.find((grant) => grant.id === changes.grant?.id);
      const previousIssue = changes.issue && data.compliance.find((issue) => issue.id === changes.issue?.id);
      const issue = previousIssue?.updatedAt && changes.issue?.updatedAt && previousIssue.updatedAt > changes.issue.updatedAt ? undefined : changes.issue;
      const grant = previousGrant?.updatedAt && changes.grant?.updatedAt && previousGrant.updatedAt > changes.grant.updatedAt ? undefined : changes.grant;
      return { ...state, orgs: { ...state.orgs, [active.orgId]: {
        ...data, grants: replace(data.grants, grant), assessments: replace(data.assessments, changes.assessment),
        compliance: changes.compliance ? changes.compliance.reduce((items, item) => replace(items, item), replace(data.compliance, issue)) : replace(data.compliance, issue), dispositions: replace(data.dispositions, changes.disposition),
      } } };
    });
  }

  async function writeRecords(path: string, input: object | undefined, method = "POST") {
    const active = session();
    const changes = await accountApi<RecordChanges>(path, input, method, active.orgId);
    applyRecordChanges(active, changes);
    if (!changes.asset) void syncNotifications(active).catch(() => {});
    return changes;
  }

  async function attachFiles(parentType: "asset" | "grant", parentId: string, docs: AssetDocument[]) {
    const active = session();
    for (const doc of docs) {
      if (!doc.file) continue;
      if (get().session?.orgId !== active.orgId || get().session?.userId !== active.userId) throw new Error("The active workspace changed.");
      applyRecordChanges(active, await uploadDocument(active.orgId, parentType, parentId, doc));
    }
  }

  const message = (error: unknown) => error instanceof Error ? error.message : "The request failed.";
  async function loadAccount(path: string, input: object, method?: string, orgId?: string) {
    const snapshot = await accountApi<AccountWorkspace>(path, input, method, orgId);
    set((state) => applyAccount(state, snapshot));
    return snapshot;
  }

  return {
    async signIn(email: string, password: string, remember: boolean) {
      try {
        const result = await loadAccount("/auth/sign-in", { email, password, remember });
        return { ok: true as const, onboarding: !result.session.orgId };
      } catch (error) {
        if (error instanceof AccountApiError && error.code === "EMAIL_UNVERIFIED") return { ok: false as const, error: "verify" };
        return { ok: false as const, error: message(error) };
      }
    },
    async signOut() {
      if (get().live) await accountApi("/auth/sign-out", {});
      sessionStorage.removeItem(TAB_KEY);
      set(() => ({ ...loadState(), session: null }));
    },
    async register(input: { firstName: string; lastName: string; email: string; orgName: string; password: string; terms: boolean }) {
      try { await accountApi("/auth/register", input); return { ok: true }; }
      catch (error) { return { ok: false, error: message(error) }; }
    },
    async verifyEmail(token: string, password: string) {
      return loadAccount("/auth/verify-email", { token, password });
    },
    async acceptInvitation(token: string, password?: string) {
      return loadAccount("/auth/accept-invitation", { token, password });
    },
    async resetPassword(token: string, password: string) {
      await accountApi("/auth/reset-password", { token, password });
      sessionStorage.removeItem(TAB_KEY);
      set(() => ({ ...loadState(), session: null }));
    },
    async completeOnboarding(cfg: {
      name: string; type: Organization["type"]; city: string; state: string; country: string; framework: Organization["framework"];
      fiscalYearStartMonth: number; capitalizationThreshold: number; categories: Organization["categories"]; departments: string[];
      defaultMethod: Organization["defaultMethod"];
    }) {
      await loadAccount("/onboarding/complete", cfg);
    },
    async switchOrg(orgId: string) {
      if (get().live) {
        if (switchingWorkspace) throw new Error("A workspace switch is already in progress.");
        const active = session();
        switchingWorkspace = true;
        try {
          const snapshot = await accountApi<AccountWorkspace>("/auth/switch-organization", { orgId });
          const current = get().session;
          if (current?.userId !== active.userId || current.signedInAt !== active.signedInAt) return;
          set(state => applyAccount(state, snapshot));
        } finally { switchingWorkspace = false; }
        return;
      }
      set((s) => (s.session ? { ...s, session: { ...s.session, orgId } } : s));
    },
    setFiscalYear(fy: number) {
      set((s) => (s.session ? { ...s, fiscalYear: { ...s.fiscalYear, [s.session.orgId]: fy } } : s));
    },
    toggleSidebar() {
      set((s) => {
        const sidebarCollapsed = !s.sidebarCollapsed;
        return { ...s, sidebarCollapsed, sidebarWidth: sidebarCollapsed ? 76 : 260 };
      });
    },
    setSidebarWidth(width: number) {
      const sidebarWidth = Math.min(260, Math.max(76, Math.round(width)));
      set((s) => ({ ...s, sidebarWidth, sidebarCollapsed: sidebarWidth <= 190 }));
    },
    async updateOrg(patch: Partial<Organization>, label = "Updated organization settings") {
      if (get().live) {
        const active = session();
        const current = get().orgs[active.orgId].org;
        const changes = Object.fromEntries((Object.keys(patch) as (keyof Organization)[])
          .filter(key => JSON.stringify(patch[key]) !== JSON.stringify(current[key]))
          .map(key => [key, patch[key]]));
        if (!Object.keys(changes).length) return;
        const org = await accountApi<Organization>("/workspace/settings", { ...changes, revision: current.settingsRevision ?? 0 }, "PATCH", active.orgId);
        if (get().session?.orgId === active.orgId && get().session?.userId === active.userId) {
          set(state => ({ ...state, orgs: { ...state.orgs, [org.id]: { ...state.orgs[org.id], org } } }));
        }
        return;
      }
      mutateOrg((d) => {
        const changes = Object.entries(patch)
          .filter(([k, v]) => JSON.stringify((d.org as unknown as Record<string, unknown>)[k]) !== JSON.stringify(v))
          .map(([k, v]) => ({ field: k, from: String((d.org as unknown as Record<string, unknown>)[k] ?? "—"), to: String(v) }));
        return audit({ ...d, org: { ...d.org, ...patch } }, { action: "Updated", recordType: "Settings", recordId: d.org.id, description: label, changes });
      });
    },

    // ---------------- Assets ----------------
    async loadRegister(signal?: AbortSignal) {
      const active = get().session;
      if (!active || !get().live) return;
      const [register, related] = await Promise.all([
        fetchRegister(active.orgId, signal), loadWorkspaceRecords(active.orgId, signal),
      ]);
      if (!signal?.aborted && get().session === active) {
        set((state) => ({ ...state, orgs: { ...state.orgs, [active.orgId]: { ...state.orgs[active.orgId], ...register, ...related } } }));
      }
    },
    async importAssets(rows: CsvAssetRow[], operationId: string) {
      const active = session();
      const outcome = await commitCsv(active.orgId, rows, operationId);
      updateRegister(active, outcome.assets);
      return outcome;
    },
    async saveAsset(input: Asset, isNew: boolean, operationId?: string) {
      if (get().live) {
        const active = session();
        const path = isNew ? "/assets" : "/assets/" + encodeURIComponent(input.id);
        const { documents, depreciationEntries, ...fields } = input;
        const asset = await accountApi<Asset>(path, { ...fields, operationId }, isNew ? "POST" : "PATCH", active.orgId);
        updateRegister(active, [asset]);
        return asset.id;
      }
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
      return input.id;
    },
    async addAssetDocuments(assetId: string, docs: AssetDocument[]) {
      if (get().live) return attachFiles("asset", assetId, docs);
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const next = setAsset(d, assetId, (x) => ({ ...x, documents: [...docs, ...x.documents] }));
        return audit(next, { action: "Updated", recordType: "Asset", recordId: assetId, department: a.department, description: `Added ${docs.length} document${docs.length > 1 ? "s" : ""} to ${a.name}`, changes: docs.map((x) => ({ field: "Document", from: "—", to: x.name })) });
      });
    },
    async removeAssetDocument(assetId: string, docId: string) {
      if (get().live) { await writeRecords("/documents/" + encodeURIComponent(docId), undefined, "DELETE"); return; }
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const doc = a.documents.find((x) => x.id === docId);
        const next = setAsset(d, assetId, (x) => ({ ...x, documents: x.documents.filter((y) => y.id !== docId) }));
        return audit(next, { action: "Deleted", recordType: "Asset", recordId: assetId, department: a.department, description: `Removed document from ${a.name}`, changes: [{ field: "Document", from: doc?.name ?? "", to: "—" }] });
      });
    },
    async reviewImpairment(assetId: string, indicators: string[], note: string) {
      if (get().live) {
        const active = session();
        const asset = await accountApi<Asset>("/assets/" + encodeURIComponent(assetId) + "/impairment-reviews", { indicators, note }, "POST", active.orgId);
        updateRegister(active, [asset]);
        return;
      }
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
    async previewRun(periodEnd: string, assetIds: string[]): Promise<RunResult> {
      const active = session();
      return accountApi("/depreciation/preview", { periodEnd, assetIds }, "POST", active.orgId);
    },
    async runDepreciation(periodEnd: string, assetIds: string[], scope: string, revision?: string, operationId?: string): Promise<RunResult> {
      if (get().live) {
        const active = session();
        const { result, assets, run } = await accountApi<{ result: RunResult; assets: Asset[]; run: DepreciationRun }>(
          "/depreciation/runs", { periodEnd, assetIds, scope, revision, operationId }, "POST", active.orgId,
        );
        if (get().session?.orgId === active.orgId && get().session?.userId === active.userId) {
          updateRegister(active, assets);
          set(state => {
            const data = state.orgs[active.orgId];
            return { ...state, orgs: { ...state.orgs, [active.orgId]: { ...data, runs: [run, ...data.runs.filter(item => item.id !== run.id)] } } };
          });
        }
        return result;
      }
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
    async addAssessment(ca: Omit<ConditionAssessment, "id" | "rating">, operationId?: string) {
      if (get().live) {
        return writeRecords("/infrastructure/" + encodeURIComponent(ca.assetId) + "/assessments", { ...ca, operationId });
      }
      mutateOrg((d) => {
        const rating = ca.score >= 85 ? "Excellent" : ca.score >= 70 ? "Good" : ca.score >= 55 ? "Fair" : "Poor";
        const a = d.assets.find((x) => x.id === ca.assetId)!;
        const rec: ConditionAssessment = { ...ca, rating, id: `CA-${ca.assetId.slice(4)}-${ca.date.slice(0, 7)}-${Date.now().toString().slice(-3)}` };
        let next: OrgData = { ...d, assessments: [...d.assessments, rec] };
        next = setAsset(next, a.id, (x) => ({ ...x, condition: rating }));
        next = audit(next, { action: "Created", recordType: "Assessment", recordId: rec.id, department: a.department, description: `Recorded condition assessment for ${a.name} (score ${ca.score})`, changes: [{ field: "Condition Score", from: String(d.assessments.filter((x) => x.assetId === a.id).slice(-1)[0]?.score ?? "—"), to: String(ca.score) }] });
        // Resolve stale condition issues when a new assessment is current and meets the target.
        next = { ...next, compliance: next.compliance.map((c) => {
          if (c.assetId !== a.id || c.category !== "Infrastructure condition assessments") return c;
          const overdue = c.title.includes("past its review date");
          const belowTarget = c.title.includes("below established target");
          const resolves = (overdue && c.status !== "Reviewed") || (belowTarget && a.targetCondition != null && ca.score >= a.targetCondition && c.status !== "Reviewed");
          if (resolves && c.status !== "Reviewed") return { ...c, status: "Reviewed", detail: belowTarget ? `Latest score ${ca.score} meets or exceeds the target of ${a.targetCondition ?? "—"}. The prior below-target condition is resolved.` : c.detail, notes: [...c.notes, { date: nowISO(), user: actor(), text: `New assessment recorded ${ca.date}${belowTarget ? ` with score ${ca.score}, meeting the target of ${a.targetCondition ?? "—"}` : ""}.` }] };
          if (belowTarget && a.targetCondition && ca.score < a.targetCondition) return { ...c, status: "Requires Attention", detail: `Latest score ${ca.score} is below the established target of ${a.targetCondition}.` };
          return c;
        }) };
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
    async saveGrant(g: Grant, isNew: boolean, operationId?: string) {
      if (get().live) {
        const active = session();
        const { documents, restrictions, history, ...fields } = g;
        const grant = await accountApi<Grant>(isNew ? "/grants" : "/grants/" + encodeURIComponent(g.id), { ...fields, operationId }, isNew ? "POST" : "PATCH", active.orgId);
        applyRecordChanges(active, { grant });
        return grant.id;
      }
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
      return g.id;
    },
    async associateAsset(grantId: string, assetId: string, amount: number, restrictions?: string) {
      if (get().live) { await writeRecords("/grants/" + encodeURIComponent(grantId) + "/assets/" + encodeURIComponent(assetId), { amount }, "PUT"); return; }
      mutateOrg((d) => {
        const g = d.grants.find((x) => x.id === grantId)!;
        const a = d.assets.find((x) => x.id === assetId)!;
        let next = setAsset(d, assetId, (x) => ({ ...x, grantId, grantAmount: amount, fundingSource: "Grant", restrictions: restrictions || x.restrictions || g.restrictions.map((r) => r.text).join(" "), dispositionRequirements: g.dispositionConditions }));
        next = { ...next, grants: next.grants.map((x) => (x.id === grantId ? { ...x, history: [{ date: nowISO(), text: `Associated ${a.name} (${fmtUSD(amount)})`, user: actor() }, ...x.history] } : x)) };
        next = audit(next, { action: "Updated", recordType: "Grant", recordId: grantId, department: a.department, description: `Associated ${a.name} with ${g.name}`, changes: [{ field: "Asset", from: "—", to: a.id }, { field: "Allocated Amount", from: "—", to: fmtUSD(amount) }] });
        return notify(next, { title: "New grant-funded asset has been registered", body: `${a.name} was linked to ${g.name}.`, category: "Grants", href: `/grants/${grantId}` });
      });
    },
    async removeAssociation(assetId: string, grantId?: string) {
      if (get().live) { await writeRecords("/grants/" + encodeURIComponent(grantId ?? "") + "/assets/" + encodeURIComponent(assetId), undefined, "DELETE"); return; }
      mutateOrg((d) => {
        const a = d.assets.find((x) => x.id === assetId)!;
        const g = d.grants.find((x) => x.id === a.grantId);
        let next = setAsset(d, assetId, (x) => ({ ...x, grantId: undefined, grantAmount: undefined, fundingSource: "General Fund", restrictions: undefined, dispositionRequirements: undefined }));
        if (g) next = { ...next, grants: next.grants.map((x) => (x.id === g.id ? { ...x, history: [{ date: nowISO(), text: `Removed association with ${a.name}`, user: actor() }, ...x.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: g?.id ?? "—", department: a.department, description: `Removed ${a.name} from ${g?.name ?? "grant"}`, changes: [{ field: "Asset", from: a.id, to: "—" }] });
      });
    },
    async addRestriction(grantId: string, text: string, reviewDate?: string, operationId?: string) {
      if (get().live) {
        const active = session();
        const grant = await accountApi<Grant>("/grants/" + encodeURIComponent(grantId) + "/restrictions", { text, reviewDate, operationId }, "POST", active.orgId);
        applyRecordChanges(active, { grant });
        return;
      }
      mutateOrg((d) => {
        const g = d.grants.find((x) => x.id === grantId)!;
        const next = { ...d, grants: d.grants.map((x) => (x.id === grantId ? { ...x, restrictions: [...x.restrictions, { id: `${grantId}-R${Date.now().toString().slice(-4)}`, text, reviewDate }], history: [{ date: nowISO(), text: "Added funding restriction", user: actor() }, ...x.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: grantId, description: `Added restriction to ${g.name}`, changes: [{ field: "Restrictions", from: `${g.restrictions.length} items`, to: `${g.restrictions.length + 1} items` }] });
      });
    },
    async downloadDocument(docId: string) {
      await downloadWorkspaceDocument(session().orgId, docId);
    },
    async removeGrantDocument(docId: string) {
      await writeRecords("/documents/" + encodeURIComponent(docId), undefined, "DELETE");
    },
    async addGrantDocuments(grantId: string, docs: AssetDocument[]) {
      if (get().live) return attachFiles("grant", grantId, docs);
      mutateOrg((d) => {
        const g = d.grants.find((x) => x.id === grantId)!;
        const next = { ...d, grants: d.grants.map((x) => (x.id === grantId ? { ...x, documents: [...docs, ...x.documents], history: [{ date: nowISO(), text: `Uploaded ${docs.map((y) => y.name).join(", ")}`, user: actor() }, ...x.history] } : x)) };
        return audit(next, { action: "Updated", recordType: "Grant", recordId: grantId, description: `Uploaded supporting document to ${g.name}` });
      });
    },

    // ---------------- Dispositions ----------------
    async createDisposition(input: Omit<Disposition, "id" | "createdAt" | "history" | "requestedBy">, operationId?: string) {
      if (get().live) {
        const result = await writeRecords("/dispositions", { ...input, operationId });
        return result.disposition!.id;
      }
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
    async transitionDisposition(id: string, to: DispositionStatus, note?: string, grantReviewAcknowledged?: boolean) {
      if (get().live) {
        await writeRecords("/dispositions/" + encodeURIComponent(id), { status: to, note, grantReviewAcknowledged }, "PATCH");
        return;
      }
      mutateOrg((d) => {
        const disp = d.dispositions.find((x) => x.id === id)!;
        if (!disp || disp.status === "Rejected" || disp.status === "Completed") throw new Error("A rejected or completed disposition is final and cannot be changed.");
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
          next = setAsset(next, a.id, (x) => ({ ...x, status: disp.originalStatus ?? "Active" }));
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
    async assignReviewer(id: string, reviewer: string) {
      if (get().live) { await writeRecords("/compliance/" + encodeURIComponent(id), { action: "assign", reviewerId: reviewer }, "PATCH"); return; }
      mutateOrg((d) => {
        const c = d.compliance.find((x) => x.id === id)!;
        const next = { ...d, compliance: d.compliance.map((x) => (x.id === id ? { ...x, reviewer } : x)) };
        return audit(next, { action: "Updated", recordType: "Compliance", recordId: id, department: c.department, description: `Assigned reviewer for "${c.title}"`, changes: [{ field: "Reviewer", from: c.reviewer ?? "Unassigned", to: reviewer }] });
      });
    },
    async addComplianceNote(id: string, text: string) {
      if (get().live) { await writeRecords("/compliance/" + encodeURIComponent(id), { action: "note", text }, "PATCH"); return; }
      mutateOrg((d) => {
        const c = d.compliance.find((x) => x.id === id)!;
        const next = { ...d, compliance: d.compliance.map((x) => (x.id === id ? { ...x, notes: [...x.notes, { date: nowISO(), user: actor(), text }] } : x)) };
        return audit(next, { action: "Updated", recordType: "Compliance", recordId: id, department: c.department, description: `Added review note to "${c.title}"` });
      });
    },
    async setComplianceStatus(id: string, status: ReviewStatus) {
      if (get().live) { await writeRecords("/compliance/" + encodeURIComponent(id), { action: "status", status }, "PATCH"); return; }
      mutateOrg((d) => {
        const c = d.compliance.find((x) => x.id === id)!;
        const next = { ...d, compliance: d.compliance.map((x) => (x.id === id ? { ...x, status, reviewer: x.reviewer ?? actor() } : x)) };
        return audit(next, { action: status === "Reviewed" ? "Reviewed" : "Updated", recordType: "Compliance", recordId: id, department: c.department, description: `${status === "Reviewed" ? "Resolved" : "Updated"} "${c.title}"`, changes: [{ field: "Status", from: c.status, to: status }] });
      });
    },

    // ---------------- Notifications ----------------
    async refreshNotifications(signal?: AbortSignal) {
      const active = get().session;
      if (active?.orgId && get().live) await syncNotifications(active, "/notifications", undefined, "GET", signal);
    },
    async markRead(id: string) {
      if (get().live) return syncNotifications(session(), "/notifications/read", { ids: [id] }, "POST");
      mutateOrg((d) => ({ ...d, notifications: d.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) }));
    },
    async markAllRead() {
      if (get().live) {
        const active = session();
        const ids = get().orgs[active.orgId].notifications.filter(item => !item.read).map(item => item.id);
        return syncNotifications(active, "/notifications/read", { ids }, "POST");
      }
      mutateOrg((d) => ({ ...d, notifications: d.notifications.map((n) => ({ ...n, read: true })) }));
    },
    async setNotificationPrefs(p: Partial<NotificationPrefs>) {
      if (get().live) return syncNotifications(session(), "/notifications/preferences", p, "PATCH");
      set((s) => ({ ...s, notificationPrefs: { ...s.notificationPrefs, ...p } }));
    },

    // ---------------- Users ----------------
    async inviteUser(input: { firstName: string; lastName: string; email: string; role: Role; department: string; title: string }) {
      const s = get();
      if (s.live) {
        try {
          const snapshot = await accountApi<AccountWorkspace & { emailDelivered: boolean; previewInviteUrl?: string }>("/invitations", input, "POST", s.session?.orgId);
          if (get().session?.orgId === s.session?.orgId) set((state) => applyAccount(state, snapshot));
          return { ok: true, emailDelivered: snapshot.emailDelivered, previewInviteUrl: snapshot.previewInviteUrl };
        } catch (error) { return { ok: false, error: message(error) }; }
      }
      if (s.users.some((u) => u.email.toLowerCase() === input.email.toLowerCase())) return { ok: false, error: "A user with this email already exists." };
      const id = `usr-${Date.now()}`;
      set((st) => ({ ...st, users: [...st.users, { ...input, id, status: "Invited", lastActive: nowISO(), orgIds: [st.session!.orgId] }] }));
      mutateOrg((d) => audit(d, { action: "Invited", recordType: "User", recordId: id, description: `Invited ${input.firstName} ${input.lastName}` }));
      return { ok: true };
    },
    async resendInvitation(id: string) {
      return accountApi<{ previewInviteUrl?: string }>("/invitations/" + encodeURIComponent(id) + "/resend", {}, "POST", get().session?.orgId);
    },
    async updateUser(id: string, patch: Partial<User>) {
      const state = get();
      if (state.live) {
        const snapshot = await accountApi<AccountWorkspace>("/members/" + encodeURIComponent(id), {
          department: patch.department, title: patch.title, role: patch.role, status: patch.status,
        }, "PATCH", state.session?.orgId);
        if (get().session?.orgId === state.session?.orgId) set((current) => applyAccount(current, snapshot));
        return;
      }
      const prev = state.users.find((user) => user.id === id);
      if (!prev) return;
      const orgId = state.session?.orgId;
      const activeAdministrators = orgId ? state.users.filter((user) => user.orgIds.includes(orgId)
        && user.role === "Organization Administrator" && user.status === "Active").length : 0;
      const removesLastAdministrator = prev.role === "Organization Administrator" && prev.status === "Active"
        && activeAdministrators <= 1
        && ((patch.role !== undefined && patch.role !== "Organization Administrator") || patch.status === "Deactivated");
      if (removesLastAdministrator) throw new Error("Keep at least one active organization administrator.");
      set((s) => ({ ...s, users: s.users.map((u) => (u.id === id ? { ...u, ...patch } : u)) }));
      const changes = (Object.keys(patch) as (keyof User)[]).filter((key) => prev[key] !== patch[key])
        .map((key) => ({ field: String(key), from: String(prev[key]), to: String(patch[key]) }));
      mutateOrg((d) => audit(d, { action: "Updated", recordType: "User", recordId: id, description: "Updated " + prev.firstName + " " + prev.lastName, changes }));
    },
    async updateProfile(input: { firstName: string; lastName: string; department: string; title: string }) {
      if (get().live) { await loadAccount("/me", input, "PATCH", get().session?.orgId); return; }
      await this.updateUser(session().userId, input);
    },
    async changePassword(current: string, next: string) {
      if (!get().live) return { ok: false, error: "Password changes are available for registered accounts." };
      try { await loadAccount("/me/change-password", { current, next }); return { ok: true }; }
      catch (error) { return { ok: false, error: message(error) }; }
    },

    // ---------------- Reports ----------------
    logReport(reportKey: string, title: string, fiscalYear: number, kind: "Generated" | "Exported", format?: string) {
      mutateOrg((d) => {
        let next: OrgData = kind === "Generated" ? { ...d, reports: [{ id: `GEN-${Date.now()}`, reportKey, title, fiscalYear, generatedAt: nowISO(), generatedBy: actor() }, ...d.reports] } : d;
        next = audit(next, { action: kind, recordType: "Report", recordId: `RPT-${reportKey}-${fiscalYear}`, description: `${kind} ${title} (FY ${fiscalYear})${format ? ` as ${format}` : ""}` });
        if (kind === "Generated") {
          const fiscalYearLabel = `FY ${fiscalYear}`;
          const reportTitle = new RegExp(`\\b${fiscalYearLabel.replace(" ", "\\s+")}\\b`, "i").test(title)
            ? title
            : `${title} (${fiscalYearLabel})`;
          next = notify(next, { title: "Capital asset report has been generated", body: `${reportTitle} generated by ${actor()}.`, category: "Reports", href: "/reports" });
        }
        return next;
      });
    },
    logExport(recordType: AuditEntry["recordType"], description: string) {
      mutateOrg((d) => audit(d, { action: "Exported", recordType, recordId: "export", description }));
    },

  };
}

function applyAccount(state: AppState, snapshot: AccountWorkspace): AppState {
  const sameUser = state.live && state.session?.userId === snapshot.user.id;
  const orgs = Object.fromEntries(snapshot.organizations.map((org) => {
    const current = sameUser && snapshot.session.orgId === state.session?.orgId && state.session?.orgId === org.id ? state.orgs[org.id] : undefined;
    return [org.id, current ? { ...current, org } : emptyOrgData(org)];
  }));
  const users = [snapshot.user, ...snapshot.members.filter((member) => member.id !== snapshot.user.id)];
  return {
    ...state, authUnavailable: false, live: true, session: snapshot.session,
    orgs, users,
    notificationPrefs: sameUser ? state.notificationPrefs : initialState().notificationPrefs,
    pendingUserId: snapshot.pendingOrgName ? snapshot.user.id : undefined,
    pendingOrgName: snapshot.pendingOrgName,
  };
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);
  const ref = useRef<AppState | null>(null);

  useEffect(() => {
    let active = true;
    const loaded = loadState();
    const initialize = async () => {
      let next = loaded;
      try {
        const snapshot = await accountApi<AccountWorkspace | null>("/auth/session");
        if (snapshot) next = applyAccount(loaded, snapshot);
      } catch {
        next = { ...loaded, authUnavailable: true };
      }
      if (active) {
        ref.current = next;
        setState(next);
      }
    };
    void initialize();
    return () => { active = false; };
  }, []);
  const fiscalYearPreference = state?.fiscalYear;
  const sidebarPreference = state?.sidebarCollapsed;
  const sidebarWidthPreference = state?.sidebarWidth;
  useEffect(() => {
    if (!fiscalYearPreference || sidebarPreference === undefined || sidebarWidthPreference === undefined) return;
    const timeout = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          version: VERSION, fiscalYear: fiscalYearPreference, sidebarCollapsed: sidebarPreference, sidebarWidth: sidebarWidthPreference,
        }));
      } catch {}
    }, 150);
    return () => window.clearTimeout(timeout);
  }, [fiscalYearPreference, sidebarPreference, sidebarWidthPreference]);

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
    const data = state.orgs[s.orgId];
    const user = state.users.find((u) => u.id === s.userId);
    if (!data || !user) return null;
    const years = availableFiscalYears(data);
    const fy = state.fiscalYear[s.orgId] && years.includes(state.fiscalYear[s.orgId]) ? state.fiscalYear[s.orgId] : fyOf(data.registerAsOf ?? latestPosted(data), data.org.fiscalYearStartMonth);
    const livePermissions: Permission[] = [
      "users:manage", "asset:write", "grant:write", "infrastructure:assess",
      "depreciation:run", "disposition:request", "disposition:approve",
      "compliance:review", "report:generate", "settings:manage",
    ];
    return { state, data, org: data.org, user, role: s.role, fiscalYear: fy, can: (p) =>
      (!state.live || (livePermissions.includes(p) && (p !== "settings:manage" || s.role === "Organization Administrator"))) && roleCan(s.role, p), actions };
  }, [state, actions]);
  const orgId = value?.org.id;
  const needsRegister = !!(state.live && value && !value.data.registerAsOf);
  const [registerError, setRegisterError] = useState("");
  const [retry, setRetry] = useState(0);
  const accountId = state?.session?.userId;
  useEffect(() => {
    if (!accountId || !orgId) return;
    const controller = new AbortController();
    const refresh = () => void actions.refreshNotifications(controller.signal).catch(() => {});
    refresh();
    const interval = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    return () => { controller.abort(); window.clearInterval(interval); window.removeEventListener("focus", refresh); };
  }, [actions, accountId, orgId]);
  useEffect(() => {
    if (!needsRegister) return;
    const controller = new AbortController();
    setRegisterError("");
    void actions.loadRegister(controller.signal).catch((error: unknown) => {
      if (!controller.signal.aborted) setRegisterError(error instanceof Error ? error.message : "Could not load assets.");
    });
    return () => controller.abort();
  }, [actions, needsRegister, orgId, retry]);
  if (needsRegister) return registerError ? (
    <main className="mx-auto max-w-lg p-8" aria-live="polite">
        <p>{registerError}</p>
        <button type="button" className="mt-4 font-medium text-brand-600" onClick={() => setRetry(attempt => attempt + 1)}>Retry loading workspace</button>
    </main>
  ) : <WorkspaceLoadingSkeleton />;
  if (!value) return null;
  return <AppContext.Provider key={JSON.stringify([value.user.id, value.org.id, value.role])} value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const c = useContext(AppContext);
  if (!c) throw new Error("useApp must be used within SessionProvider");
  return c;
}
