import { Router, json } from "express";
import { ObjectId, type Db } from "mongodb";
import { members, organizations, publicOrg, type Organization } from "./auth-data.ts";
import { AuthError, digest } from "./auth-security.ts";
import { conflictingAsset, invalidAsset, money, objectValue, textValue } from "./asset-input.ts";
import { records, runWrite, scoped, type AssetRecord, type Workspace } from "./asset-routes.ts";

export const workspaceRouter = Router();
const methods = ["Straight-Line", "Declining Balance", "Units of Production", "Modified Approach", "Non-Depreciable"];
const categories = ["Infrastructure", "Buildings and Facilities", "Vehicles", "Machinery and Equipment", "Technology Assets", "Land"];
const prefsDefaults = { depreciation: true, compliance: true, grants: true, reports: true, email: false };
type Prefs = typeof prefsDefaults;
type Inbox = { _id: string; read: string[] };
const prefs = (db: Db) => db.collection<Prefs & { _id: string }>("notificationPreferences");
const inbox = (db: Db) => db.collection<Inbox>("notificationInbox");

function list(value: unknown, label: string) {
  if (!Array.isArray(value) || !value.length || value.length > 50) throw invalidAsset("Provide between 1 and 50 " + label + ".");
  const values = value.map(item => textValue(item, label, 80, 1));
  if (new Set(values.map(item => item.toLowerCase())).size !== values.length) throw invalidAsset("Remove duplicate " + label + ".");
  return values;
}

workspaceRouter.patch("/workspace/settings", json({ limit: "215kb" }), scoped(async (db, scope, req, res) => {
  if (scope.role !== "Organization Administrator") throw new AuthError(403, "FORBIDDEN", "Only workspace administrators can change settings.");
  const input = objectValue(req.body);
  const result = await runWrite(db, async session => {
    const org = await organizations(db).findOne({ _id: scope.org._id }, { session });
    if (!org || input.revision !== (org.settingsRevision ?? 0)) throw conflictingAsset("Settings changed. Refresh and try again.");
    const administrator = await members(db).findOne({
      orgId: org._id, userId: scope.userId, status: "Active", role: "Organization Administrator",
    }, { session });
    if (!administrator) throw new AuthError(403, "FORBIDDEN", "Your workspace access changed.");
    const patch: Partial<Organization> = {};
    for (const key of ["name", "department", "address", "phone", "email"] as const) {
      if (key in input) patch[key] = textValue(input[key], key, key === "address" ? 300 : 160, key === "name" || key === "department" ? 2 : 0);
    }
    if (patch.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(patch.email)) throw invalidAsset("Enter a valid contact email.");
    if (patch.name && patch.name !== org.name) {
      patch.shortName = Array.from(patch.name).slice(0, 32).join("");
      patch.logoInitials = patch.name.split(/\s+/).slice(0, 2).map(word => Array.from(word)[0].toUpperCase()).join("");
    }
    if ("type" in input) {
      if (input.type !== "government" && input.type !== "nonprofit") throw invalidAsset("Choose an organization type.");
      patch.type = input.type;
    }
    if ("logoUrl" in input) {
      if (input.logoUrl === null) patch.logoUrl = null;
      else {
        const url = textValue(input.logoUrl, "Logo", 200_060, 1);
        const match = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/]+={0,2})$/.exec(url);
        if (!match) throw invalidAsset("Choose a PNG or JPEG logo.");
        const bytes = Buffer.from(match[2], "base64");
        const signature = match[1] === "png" ? "89504e470d0a1a0a" : "ffd8ff";
        if (bytes.length > 150_000 || !bytes.toString("hex", 0, signature.length / 2).startsWith(signature)) throw invalidAsset("Choose a valid PNG or JPEG logo under 150 KB.");
        patch.logoUrl = url;
      }
    }
    if ("framework" in input) {
      if (input.framework !== "GASB 34" && input.framework !== "FASB ASC 360") throw invalidAsset("Choose an accounting framework.");
      patch.framework = input.framework;
    }
    if ("fiscalYearStartMonth" in input) {
      const month = input.fiscalYearStartMonth;
      if (typeof month !== "number" || !Number.isInteger(month) || month < 1 || month > 12) throw invalidAsset("Choose a fiscal year start month.");
      patch.fiscalYearStartMonth = month;
    }
    const workspace = { orgId: org._id };
    const changed = (key: keyof Organization) => patch[key] !== undefined && patch[key] !== org[key];
    if (changed("framework") || changed("fiscalYearStartMonth")) {
      if (org.financialSettingsLocked || await db.collection("depreciationRuns").findOne(workspace, { session })
        || await db.collection("dispositions").findOne({ ...workspace, status: "Completed" }, { session })
        || await db.collection("generatedReports").findOne(workspace, { session })) {
        throw conflictingAsset("Fiscal year and framework are locked after posting financial activity or generating reports.");
      }
      if (patch.framework === "FASB ASC 360" && await records(db).findOne({ ...workspace, method: "Modified Approach" }, { session })) {
        throw conflictingAsset("Review modified approach assets before changing the framework.");
      }
    }
    if ("capitalizationThreshold" in input) patch.capitalizationThreshold = money(input.capitalizationThreshold, "Capitalization threshold") / 100;
    if ("defaultMethod" in input) {
      const method = methods.find(value => value === input.defaultMethod);
      if (!method || (method === "Modified Approach" && (patch.framework ?? org.framework) !== "GASB 34")) throw invalidAsset("Choose a supported default method.");
      patch.defaultMethod = method;
    }
    if ((patch.framework ?? org.framework) === "FASB ASC 360" && (patch.defaultMethod ?? org.defaultMethod) === "Modified Approach") {
      throw invalidAsset("Choose a different default method for this framework.");
    }
    if ("categories" in input) {
      patch.categories = list(input.categories, "categories");
      if (patch.categories.some(category => !categories.includes(category))) throw invalidAsset("Choose supported asset categories.");
      const removed = org.categories.filter(value => !patch.categories!.includes(value)) as AssetRecord["category"][];
      if (await records(db).findOne({ ...workspace, category: { $in: removed } }, { session })) throw conflictingAsset("Categories used by assets cannot be removed.");
    }
    if ("departments" in input) {
      patch.departments = list(input.departments, "departments");
      const department = { $in: org.departments.filter(value => !patch.departments!.includes(value)) };
      if (await records(db).findOne({ ...workspace, department }, { session })
        || await members(db).findOne({ ...workspace, department, status: { $ne: "Deactivated" } }, { session })) {
        throw conflictingAsset("Departments used by assets or active team memberships cannot be removed.");
      }
    }
    const changes = (Object.keys(patch) as (keyof Organization)[]).filter(key => JSON.stringify(patch[key]) !== JSON.stringify(org[key]));
    if (!changes.length) return org;
    const updated = { ...org, ...patch, settingsRevision: (org.settingsRevision ?? 0) + 1 };
    await organizations(db).replaceOne({ _id: org._id }, updated, { session });
    await db.collection("assetEvents").insertOne({
      orgId: org._id, actorId: scope.userId, user: scope.actor, timestamp: new Date().toISOString(),
      recordType: "Settings", recordId: org._id, action: "Updated", description: "Updated workspace settings",
      changes: changes.map(key => ({ field: key, from: key === "logoUrl" ? (org.logoUrl ? "Set" : "None") : String(org[key] ?? ""),
        to: key === "logoUrl" ? (patch.logoUrl ? "Set" : "None") : String(patch[key] ?? "") })),
    }, { session });
    return updated;
  });
  res.json(publicOrg(result));
}, true));

async function getInbox(db: Db, scope: Workspace) {
  const key = digest(JSON.stringify([scope.org._id, scope.userId]));
  const [saved, receipts] = await Promise.all([prefs(db).findOne({ _id: scope.userId }), inbox(db).findOne({ _id: key })]);
  const notificationPrefs = { ...prefsDefaults };
  for (const k of ["depreciation", "compliance", "grants", "reports"] as const) notificationPrefs[k] = saved?.[k] ?? true;
  const rules: { recordType: string; action?: string; notificationKind?: string; category: string; title: string; href: string }[] = [];
  if (notificationPrefs.depreciation) rules.push({ recordType: "Depreciation", action: "Ran", category: "Depreciation", title: "Depreciation posted", href: "/depreciation/schedules" });
  if (notificationPrefs.grants) rules.push({ recordType: "Grant", category: "Grants", title: "Grant activity", href: "/grants" });
  if (notificationPrefs.reports) rules.push({ recordType: "Report", action: "Generated", category: "Reports", title: "Report generated", href: "/reports" });
  if (notificationPrefs.compliance) {
    rules.push({ recordType: "Compliance", action: "Reviewed", category: "Compliance", title: "Compliance item reviewed", href: "/compliance" });
    rules.push({ recordType: "Assessment", notificationKind: "below-target", category: "Infrastructure", title: "Infrastructure requires attention", href: "/compliance" });
    if (scope.role === "Organization Administrator" || scope.role === "Finance Director") {
      rules.push({ recordType: "Disposition", notificationKind: "awaiting-review", category: "Dispositions", title: "Disposition awaiting review", href: "/dispositions" });
    }
  }
  const events = rules.length ? await db.collection<{ _id: ObjectId; recordType: string; action: string; notificationKind?: string; notificationRecordId?: string; recordId: string; timestamp: string; description: string }>("assetEvents")
    .find({ orgId: scope.org._id, $or: rules.map(({ recordType, action, notificationKind }) => ({ recordType, ...(action ? { action } : {}), ...(notificationKind ? { notificationKind } : {}) })) })
    .sort({ timestamp: -1, _id: -1 }).limit(100).toArray() : [];
  const read = new Set(receipts?.read ?? []);
  const notifications = events.map(event => {
    const rule = rules.find(rule => rule.recordType === event.recordType && (!rule.action || rule.action === event.action) && (!rule.notificationKind || rule.notificationKind === event.notificationKind))!;
    const id = event._id.toHexString();
    return { id, title: rule.title, body: event.description, category: rule.category, date: event.timestamp,
      href: rule.category === "Grants" ? "/grants/" + encodeURIComponent(event.recordId)
        : rule.category === "Dispositions" || rule.category === "Infrastructure" || rule.category === "Compliance"
          ? rule.href + "?record=" + encodeURIComponent(event.notificationRecordId ?? event.recordId) : rule.href,
      read: read.has(id) };
  });
  return { key, notifications, notificationPrefs };
}

workspaceRouter.get("/notifications", scoped(async (db, scope, _req, res) => {
  const { notifications, notificationPrefs } = await getInbox(db, scope);
  res.json({ notifications, notificationPrefs });
}));
workspaceRouter.patch("/notifications/preferences", json({ limit: "2kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const keys = ["depreciation", "compliance", "grants", "reports"] as const;
  const patch: Partial<Prefs> = {};
  for (const k of keys) {
    if (!(k in input)) continue;
    if (typeof input[k] !== "boolean") throw invalidAsset("Choose a valid notification preference.");
    patch[k] = input[k];
  }
  if (Object.keys(patch).length) await prefs(db).updateOne({ _id: scope.userId }, { $set: patch }, { upsert: true });
  const { notifications, notificationPrefs } = await getInbox(db, scope);
  res.json({ notifications, notificationPrefs });
}, "member"));
workspaceRouter.post("/notifications/read", json({ limit: "8kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  if (!Array.isArray(input.ids) || input.ids.length > 100 || input.ids.some(id => typeof id !== "string" || !/^[a-f0-9]{24}$/.test(id))) throw invalidAsset("Choose valid notifications.");
  const current = await getInbox(db, scope);
  const ids = current.notifications.filter(item => (input.ids as string[]).includes(item.id)).map(item => item.id);
  if (ids.length) {
    await inbox(db).updateOne({ _id: current.key }, [{ $set: {
      read: { $slice: [{ $concatArrays: [{ $filter: { input: { $ifNull: ["$read", []] }, cond: { $not: [{ $in: ["$$this", ids] }] } } }, ids] }, -1000] },
    } }], { upsert: true });
  }
  const { notifications, notificationPrefs } = await getInbox(db, scope);
  res.json({ notifications, notificationPrefs });
}, "member"));
