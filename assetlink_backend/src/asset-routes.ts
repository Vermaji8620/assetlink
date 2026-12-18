import { Router, json, type Request, type RequestHandler, type Response } from "express";
import type { ClientSession, Db } from "mongodb";
import { current, duplicate, members, organizations, type Organization, type Role } from "./auth-data.ts";
import { appOrigin, AuthError, digest } from "./auth-security.ts";
import { assetFields, conflictingAsset, csvFields, invalidAsset, objectValue, previousMonthEnd, textValue, type AssetFields } from "./asset-input.ts";
import { getDatabase } from "./database.ts";

export type DocumentSummary = { id: string; name: string; kind: string; size: number; uploadedAt: string; uploadedBy: string };

export type AssetRecord = Omit<AssetFields, "status"> & {
  status: AssetFields["status"] | "Pending Disposition" | "Disposed";
  _id: string;
  orgId: string;
  id: string;
  createdAt: string;
  updatedAt: string;
  depreciatedThrough: string;
  depreciationEntries?: { periodEnd: string; cents: number; units?: number }[];
  disposal?: { date: string; method: string; proceeds: number; costs: number };
  createFingerprint: string;
  impairmentFlag?: boolean;
  documents: DocumentSummary[];
  grantId?: string;
  grantAmountCents?: number;
};
export const records = (db: Db) => db.collection<AssetRecord>("assets");
const writerRoles: Role[] = ["Organization Administrator", "Finance Director", "Asset Manager", "Accountant"];
const notFound = () => new AuthError(404, "ASSET_NOT_FOUND", "Asset not found.");
export const assetRouter = Router();

export type Workspace = { org: Organization; actor: string; userId: string; role: Role };
type AssetHandler = (db: Db, scope: Workspace, req: Request, res: Response) => Promise<void>;

const assessmentRoles: Role[] = ["Organization Administrator", "Finance Director", "Asset Manager"];
const grantRoles: Role[] = ["Organization Administrator", "Finance Director", "Accountant"];
export function canWriteWorkspaceRole(role: Role, area: "asset" | "grant" | "assessment") {
  const roles = area === "grant" ? grantRoles : area === "assessment" ? assessmentRoles : writerRoles;
  return roles.includes(role);
}

export function scoped(handler: AssetHandler, write: boolean | "grant" | "assessment" | "member" = false): RequestHandler {
  return async (req, res) => {
    if (write && req.get("origin") !== appOrigin()) throw new AuthError(403, "INVALID_ORIGIN", "Request origin is not allowed.");
    const db = await getDatabase();
    const { account, session } = await current(db, req);
    if (!session.orgId || req.get("x-assetlink-workspace") !== session.orgId) {
      throw new AuthError(409, "WORKSPACE_CHANGED", "The active workspace changed. Refresh and try again.");
    }
    const membership = await members(db).findOne({ orgId: session.orgId, userId: account._id, status: "Active" });
    if (!membership || (write && write !== "member" && !canWriteWorkspaceRole(membership.role, write === true ? "asset" : write))) {
      throw new AuthError(403, "FORBIDDEN", "You do not have permission for this asset operation.");
    }
    const org = await organizations(db).findOne({ _id: session.orgId });
    if (!org) throw new AuthError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
    await handler(db, { org, role: membership.role, userId: account._id, actor: account.firstName + " " + account.lastName }, req, res);
  };
}

export function publicAsset(record: AssetRecord) {
  const { _id, orgId, createFingerprint, acquisitionCents, additionalCents, salvageCents, grantAmountCents, ...asset } = record;
  return {
    ...asset,
    depreciationEntries: asset.depreciationEntries ?? [],
    fundingSource: asset.grantId ? "Grant" : asset.fundingSource,
    grantAmount: grantAmountCents == null ? undefined : grantAmountCents / 100,
    acquisitionCost: acquisitionCents / 100, additionalCosts: additionalCents / 100, salvageValue: salvageCents / 100,
    decliningRate: asset.decliningRate ?? undefined, totalUnits: asset.totalUnits ?? undefined,
    unitsUsed: asset.unitsUsed ?? undefined, targetCondition: asset.targetCondition ?? undefined, infraType: asset.infraType ?? undefined,
  };
}

export function operationKey(value: unknown) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) {
    throw invalidAsset("The request needs a valid operation ID.");
  }
  return value.toLowerCase();
}

async function guardWorkspaceConfiguration(db: Db, scope: Workspace, session: ClientSession) {
  const revision = scope.org.settingsRevision;
  const matched = await organizations(db).updateOne({
    _id: scope.org._id, settingsRevision: revision ?? { $exists: false },
  }, { $inc: { configurationUseRevision: 1 } }, { session });
  if (!matched.matchedCount) throw conflictingAsset("Workspace settings changed. Refresh and try again.");
}

async function createRecord(db: Db, scope: Workspace, fields: AssetFields, key: string, session: ClientSession, configurationGuarded = false) {
  const _id = digest(JSON.stringify([scope.org._id, scope.userId, key]));
  const createFingerprint = digest(JSON.stringify(fields));
  const existing = await records(db).findOne({ _id, orgId: scope.org._id }, { session });
  if (existing) {
    if (existing.createFingerprint !== createFingerprint) throw conflictingAsset("This request was already used for different asset data.");
    return existing;
  }
  if (!configurationGuarded) await guardWorkspaceConfiguration(db, scope, session);
  const year = fields.acquisitionDate.slice(0, 4);
  const counter = await db.collection<{ _id: string; sequence: number }>("assetCounters").findOneAndUpdate(
    { _id: scope.org._id + ":" + year }, { $inc: { sequence: 1 } }, { upsert: true, returnDocument: "after", session },
  );
  if (!counter) throw new Error("Asset sequence was not allocated.");
  const stamp = new Date().toISOString();
  const asset: AssetRecord = {
    _id, orgId: scope.org._id, id: "AST-" + year + "-" + String(counter.sequence).padStart(3, "0"),
    ...fields, createdAt: stamp, updatedAt: stamp, depreciatedThrough: previousMonthEnd(fields.inServiceDate),
    documents: [], createFingerprint,
  };
  await records(db).insertOne(asset, { session });
  await assetEvent(db, scope, asset, "Created", fields.status === "Draft" ? "Saved draft" : "Registered asset", session);
  return asset;
}

async function assetEvent(db: Db, scope: Workspace, asset: AssetRecord, action: string, description: string, session: ClientSession) {
  await db.collection("assetEvents").insertOne({
    orgId: scope.org._id, actorId: scope.userId, user: scope.actor, timestamp: asset.updatedAt,
    action, recordType: "Asset", recordId: asset.id, department: asset.department, description: description + ": " + asset.name,
  }, { session });
}

export function nextRevision(previous: string) {
  return new Date(Math.max(Date.now(), Date.parse(previous) + 1)).toISOString();
}

export async function runWrite<T>(db: Db, write: (session: ClientSession) => Promise<T>) {
  // A concurrent upsert of the same counter or operation can surface a duplicate key.
  try {
    return await db.client.withSession(session => session.withTransaction(() => write(session)));
  } catch (error) {
    if (!duplicate(error)) throw error;
    return db.client.withSession(session => session.withTransaction(() => write(session)));
  }
}

function assetId(req: Request) {
  const value = req.params.id;
  if (typeof value !== "string" || !/^AST-\d{4}-\d{3,}$/.test(value)) throw notFound();
  return value;
}

async function recentEvents(db: Db, orgId: string) {
  const events = await db.collection("assetEvents").find({ orgId }).sort({ timestamp: -1 }).limit(100).toArray();
  return events.map(({ _id, orgId, actorId, ...event }) => ({ ...event, id: _id.toHexString() }));
}

assetRouter.get("/assets/activity", scoped(async (db, { org }, _req, res) => {
  res.json(await recentEvents(db, org._id));
}));

assetRouter.get("/assets", scoped(async (db, { org }, req, res) => {
  const cursor = req.query.cursor;
  if (cursor !== undefined && (typeof cursor !== "string" || !/^[a-f0-9]{64}$/.test(cursor))) throw invalidAsset("Invalid asset cursor.");
  const rows = await records(db).find({ orgId: org._id, ...(cursor ? { _id: { $gt: cursor } } : {}) })
    .sort({ _id: 1 }).limit(251).toArray();
  const audit = cursor ? [] : await recentEvents(db, org._id);
  res.json({ assets: rows.slice(0, 250).map(publicAsset), audit, nextCursor: rows.length > 250 ? rows[249]._id : null, asOf: new Date().toISOString().slice(0, 10) });
}));

assetRouter.get("/assets/:id", scoped(async (db, { org }, req, res) => {
  const asset = await records(db).findOne({ orgId: org._id, id: assetId(req) });
  if (!asset) throw notFound();
  res.json(publicAsset(asset));
}));

assetRouter.post("/assets", json({ limit: "16kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const fields = assetFields(input, scope.org);
  const key = operationKey(input.operationId);
  const asset = await runWrite(db, session => createRecord(db, scope, fields, key, session));
  res.status(201).json(publicAsset(asset));
}, true));

assetRouter.patch("/assets/:id", json({ limit: "16kb" }), scoped(async (db, scope, req, res) => {
  const id = assetId(req);
  const input = objectValue(req.body);
  const revision = textValue(input.updatedAt, "Last updated timestamp", 30, 1);
  const asset = await runWrite(db, async session => {
    const filter = { orgId: scope.org._id, id };
    const previous = await records(db).findOne(filter, { session });
    if (!previous) throw notFound();
    if (previous.status === "Disposed") throw conflictingAsset("Disposed assets cannot be edited.");
    if (previous.updatedAt !== revision) throw conflictingAsset("This asset changed. Refresh before editing it again.");
    const fields = assetFields({ ...input, fundingSource: input.fundingSource === "Grant" && previous.grantId ? previous.fundingSource : input.fundingSource }, scope.org);
    if (fields.department !== previous.department || fields.category !== previous.category || fields.method !== previous.method) {
      await guardWorkspaceConfiguration(db, scope, session);
    }
    if (previous.depreciationEntries?.length && (["acquisitionDate", "inServiceDate", "acquisitionCents", "additionalCents", "salvageCents", "usefulLifeYears", "method", "decliningRate", "totalUnits"] as const).some(key => previous[key] !== fields[key])) {
      throw conflictingAsset("Depreciation settings cannot be changed after posting.");
    }
    const postedUnits = previous.depreciationEntries?.reduce((sum, entry) => sum + (entry.units ?? 0), 0) ?? 0;
    if ((fields.unitsUsed ?? 0) < postedUnits) throw conflictingAsset("Usage cannot be reduced below the units already posted.");
    if ((previous.grantAmountCents ?? 0) > fields.acquisitionCents + fields.additionalCents) {
      throw conflictingAsset("The asset cost cannot be lower than its grant allocation.");
    }
    const hasAssessment = previous.category === "Infrastructure" && await db.collection("infrastructureAssessments")
      .findOne({ orgId: scope.org._id, assetId: id }, { session, projection: { _id: 1 } });
    if (hasAssessment && fields.category !== "Infrastructure") throw conflictingAsset("An asset with condition assessments must remain in the Infrastructure category.");
    if (fields.status === "Draft" && previous.status !== "Draft") throw conflictingAsset("Only an existing draft can be saved as a draft.");
    const updated: AssetRecord = {
      ...previous, ...fields, condition: hasAssessment ? previous.condition : fields.condition, status: previous.status === "Pending Disposition" ? previous.status : fields.status,
      updatedAt: new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString(),
      depreciatedThrough: previous.depreciatedThrough === previousMonthEnd(previous.inServiceDate)
        ? previousMonthEnd(fields.inServiceDate) : previous.depreciatedThrough,
    };
    await records(db).replaceOne(filter, updated, { session });
    await assetEvent(db, scope, updated, "Updated", "Updated asset", session);
    return updated;
  });
  res.json(publicAsset(asset));
}, true));

function importRows(value: unknown, scope: Workspace) {
  if (!Array.isArray(value) || !value.length || value.length > 100) throw invalidAsset("Upload between 1 and 100 CSV rows.");
  const seen = new Set<number>();
  return value.map(raw => {
    const input = objectValue(raw);
    const row = input.row;
    if (typeof row !== "number" || !Number.isInteger(row) || row < 1 || row > 200_000 || seen.has(row)) {
      throw invalidAsset("CSV row numbers must be unique positive integers.");
    }
    seen.add(row);
    try { return { row, fields: csvFields(input.cells, scope.org, scope.actor), error: null }; }
    catch (error) {
      if (!(error instanceof AuthError)) throw error;
      return { row, fields: null, error: error.message };
    }
  });
}

assetRouter.post("/assets/import/preview", json({ limit: "384kb" }), scoped(async (_db, scope, req, res) => {
  const rows = importRows(objectValue(req.body).rows, scope);
  res.json({ results: rows.map(({ row, error }) => ({ row, error })) });
}, true));

assetRouter.post("/assets/import", json({ limit: "384kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const key = operationKey(input.operationId);
  const rows = importRows(input.rows, scope);
  const batchId = digest(JSON.stringify([scope.org._id, scope.userId, key]));
  const fingerprint = digest(JSON.stringify(input.rows));
  const batches = db.collection<{ _id: string; fingerprint: string; results: { row: number; error: string | null }[]; assetIds: string[] }>("assetImports");
  const batch = await runWrite(db, async session => {
    const previous = await batches.findOne({ _id: batchId }, { session });
    if (previous) {
      if (previous.fingerprint !== fingerprint) throw conflictingAsset("This import request was already used for a different file.");
      return previous;
    }
    const assetIds: string[] = [];
    if (rows.some(row => row.fields)) await guardWorkspaceConfiguration(db, scope, session);
    for (const row of rows) {
      if (row.fields) {
        const asset = await createRecord(db, scope, row.fields, key + ":" + row.row, session, true);
        assetIds.push(asset.id);
      }
    }
    const imported = { _id: batchId, fingerprint, results: rows.map(({ row, error }) => ({ row, error })), assetIds };
    await batches.insertOne(imported, { session });
    return imported;
  });
  const assets = await records(db).find({ orgId: scope.org._id, id: { $in: batch.assetIds } }).toArray();
  res.json({ assets: assets.map(publicAsset), results: batch.results });
}, true));

assetRouter.post("/assets/:id/impairment-reviews", json({ limit: "8kb" }), scoped(async (db, scope, req, res) => {
  const id = assetId(req);
  const input = objectValue(req.body);
  if (!Array.isArray(input.indicators) || input.indicators.length > 20) throw invalidAsset("Choose valid impairment indicators.");
  const indicators = [...new Set(input.indicators.map(value => textValue(value, "Indicator", 200, 1)))];
  const note = textValue(input.note, "Review note", 2000);
  const asset = await runWrite(db, async session => {
    const filter = { orgId: scope.org._id, id };
    const previous = await records(db).findOne(filter, { session });
    if (!previous) throw notFound();
    if (previous.status === "Disposed" || previous.status === "Draft") throw conflictingAsset("Review a registered, undisposed asset.");
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(previous.updatedAt) + 1)).toISOString();
    const asset = await records(db).findOneAndUpdate(filter, { $set: { impairmentFlag: !!indicators.length, updatedAt } }, { session, returnDocument: "after" });
    if (!asset) throw notFound();
    await db.collection("assetImpairmentReviews").insertOne({
      orgId: scope.org._id, assetId: id, actorId: scope.userId, indicators, note, timestamp: updatedAt,
    }, { session });
    await assetEvent(db, scope, asset, "Reviewed", "Recorded impairment review", session);
    return asset;
  });
  res.json(publicAsset(asset));
}, true));

assetRouter.get("/search", scoped(async (db, { org }, req, res) => {
  const query = textValue(req.query.q, "Search query", 120, 1);
  const literal = query.replace(/[.*+?^$\x7B\x7D()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(literal, "i");
  const departments = org.departments.filter(department => pattern.test(department)).slice(0, 4);
  const collection = records(db);
  const [assets, counts, grants] = await Promise.all([
    collection.find({ orgId: org._id, $or: [{ name: pattern }, { id: pattern }, { serialNumber: pattern }] })
      .project({ _id: 0, id: 1, name: 1, department: 1, category: 1 }).sort({ id: 1 }).limit(6).toArray(),
    departments.length ? collection.aggregate<{ _id: string; count: number }>([
      { $match: { orgId: org._id, department: { $in: departments } } },
      { $group: { _id: "$department", count: { $sum: 1 } } },
    ]).toArray() : [],
    db.collection("grants").find({ orgId: org._id, $or: [{ name: pattern }, { id: pattern }, { funder: pattern }] })
      .project({ _id: 0, id: 1, name: 1, funder: 1 }).sort({ id: 1 }).limit(4).toArray(),
  ]);
  res.json({ assets, grants, departments: departments.map(name => ({ name, count: counts.find(entry => entry._id === name)?.count ?? 0 })) });
}));
