import { Router, json } from "express";
import type { ClientSession, Db } from "mongodb";
import { lockFinancialSettings } from "./auth-data.ts";
import { dateValue, textValue, money, objectValue, invalidAsset, conflictingAsset } from "./asset-input.ts";
import { AuthError, digest } from "./auth-security.ts";
import { records, publicAsset, nextRevision, operationKey, runWrite, scoped, type AssetRecord, type Workspace } from "./asset-routes.ts";

export const financeRouter = Router();
const parse = json({ limit: "32kb" });
const today = () => new Date().toISOString().slice(0, 10);
const month = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const end = (index: number) => new Date(Date.UTC(Math.floor(index / 12), index % 12 + 1, 0)).toISOString().slice(0, 10);
const gross = (asset: AssetRecord) => asset.acquisitionCents + asset.additionalCents;
const base = (asset: AssetRecord) => gross(asset) - asset.salvageCents;
const notFound = () => new AuthError(404, "FINANCE_NOT_FOUND", "Asset or finance record not found.");
function authorize(scope: Workspace, area: "post" | "request" | "approve") {
  const role = scope.role;
  if (role === "Organization Administrator" || role === "Finance Director") return;
  if (area !== "approve" && role === "Accountant") return;
  if (area === "request" && role === "Asset Manager") return;
  throw new AuthError(403, "FORBIDDEN", "You do not have permission for this operation.");
}

function accumulated(asset: AssetRecord, months: number) {
  const life = asset.usefulLifeYears ?? 0;
  if (!life || months <= 0) return 0;
  if (asset.method === "Straight-Line") return Math.round(Math.min(base(asset), base(asset) * months / (life * 12)));
  let remaining = gross(asset);
  for (let year = 0; year < life && months > 0; year++, months -= 12) {
    const available = remaining - asset.salvageCents;
    const annual = Math.min(available, Math.max(available / (life - year), remaining * (asset.decliningRate ?? 2) / life));
    remaining -= annual * Math.min(months, 12) / 12;
  }
  return Math.round(gross(asset) - remaining);
}

type Entry = NonNullable<AssetRecord["depreciationEntries"]>[number];
function calculate(asset: AssetRecord, periodEnd: string): Entry[] | string {
  if (["Draft", "Disposed", "Pending Disposition"].includes(asset.status)) return "Asset is not eligible for posting";
  if (asset.method === "Non-Depreciable" || asset.method === "Modified Approach") return "Not depreciated";
  if (!asset.usefulLifeYears) return "Missing useful life";
  if (asset.inServiceDate > periodEnd) return "Not yet in service";
  if (asset.depreciatedThrough >= periodEnd) return "Already posted for this period";
  const last = month(periodEnd);
  if (asset.method === "Units of Production") {
    if (!asset.totalUnits) return "Missing estimated lifetime units";
    const postedUnits = (asset.depreciationEntries ?? []).reduce((sum, entry) => sum + (entry.units ?? 0), 0);
    const units = (asset.unitsUsed ?? 0) - postedUnits;
    if (units <= 0) return "No new usage recorded";
    const cents = Math.round(base(asset) * (postedUnits + units) / asset.totalUnits) - Math.round(base(asset) * postedUnits / asset.totalUnits);
    return [{ periodEnd, cents, units }];
  }
  const start = month(asset.inServiceDate);
  const entries: Entry[] = [];
  for (let i = Math.max(start, month(asset.depreciatedThrough) + 1); i <= Math.min(last, start + asset.usefulLifeYears * 12 - 1); i++) {
    const cents = accumulated(asset, i - start + 1) - accumulated(asset, i - start);
    if (cents > 0) entries.push({ periodEnd: end(i), cents });
  }
  return entries.length ? entries : "Fully depreciated or below one cent";
}

type RequestRun = { periodEnd: string; ids: string[] };
function runInput(input: Record<string, unknown>): RequestRun {
  const periodEnd = dateValue(input.periodEnd, "period end");
  if (periodEnd !== end(month(periodEnd)) || periodEnd > end(month(today()))) throw invalidAsset("Choose a month end through the current month.");
  if (!Array.isArray(input.assetIds) || !input.assetIds.length || input.assetIds.length > 250
    || input.assetIds.some(id => typeof id !== "string" || !/^AST-\d{4}-\d{3,}$/.test(id))) {
    throw invalidAsset("Select between 1 and 250 assets per run.");
  }
  return { periodEnd, ids: [...new Set<string>(input.assetIds)].sort() };
}

async function preview(db: Db, scope: Workspace, input: RequestRun, session?: ClientSession) {
  const assets = await records(db).find({ orgId: scope.org._id, id: { $in: input.ids } }, { session }).sort({ id: 1 }).toArray();
  if (assets.length !== input.ids.length) throw notFound();
  const processed: { id: string; name: string; amount: number }[] = [];
  const skipped: { id: string; name: string; reason: string }[] = [];
  const entries = new Map<string, Entry[]>();
  let total = 0;
  for (const asset of assets) {
    const { id, name } = asset;
    const plan = calculate(asset, input.periodEnd);
    if (typeof plan === "string") { skipped.push({ id, name, reason: plan }); continue; }
    const cents = plan.reduce((sum, entry) => sum + entry.cents, 0);
    total += cents;
    if (!Number.isSafeInteger(total)) throw invalidAsset("This run exceeds the supported total. Select a smaller group of assets.");
    entries.set(id, plan);
    processed.push({ id, name, amount: cents / 100 });
  }
  const revision = digest(JSON.stringify([scope.org.framework, scope.org.fiscalYearStartMonth, input.periodEnd, assets.map(a => [a.id, a.updatedAt]), processed, skipped]));
  return { assets, entries, result: { periodEnd: input.periodEnd, processed, skipped, amount: total / 100, revision } };
}

type Run = { _id: string; orgId: string; fingerprint: string; result: Awaited<ReturnType<typeof preview>>["result"]; runAt: string; runBy: string; scope: string };
const runs = (db: Db) => db.collection<Run>("depreciationRuns");
function publicRun(run: Run) {
  const { periodEnd, amount, processed, skipped } = run.result;
  return { id: run._id, periodEnd, label: periodEnd.slice(0, 7), amount, assetCount: processed.length, skipped: skipped.length, runAt: run.runAt, runBy: run.runBy, scope: run.scope };
}
function audit(db: Db, scope: Workspace, session: ClientSession, recordType: string, recordId: string, action: string, description: string, notificationKind?: string) {
  return db.collection("assetEvents").insertOne({ orgId: scope.org._id, actorId: scope.userId, user: scope.actor, timestamp: new Date().toISOString(), recordType, recordId, action, description, ...(notificationKind ? { notificationKind } : {}) }, { session });
}

financeRouter.get("/depreciation/runs", scoped(async (db, scope, _req, res) => {
  res.json((await runs(db).find({ orgId: scope.org._id }).sort({ runAt: -1 }).toArray()).map(publicRun));
}));
financeRouter.post("/depreciation/preview", parse, scoped(async (db, scope, req, res) => {
  authorize(scope, "post");
  res.json((await preview(db, scope, runInput(objectValue(req.body)))).result);
}, true));
financeRouter.post("/depreciation/runs", parse, scoped(async (db, scope, req, res) => {
  authorize(scope, "post");
  const input = objectValue(req.body);
  const fields = runInput(input);
  const revision = textValue(input.revision, "Preview revision", 64, 64);
  const label = textValue(input.scope, "Scope", 500, 1);
  const _id = digest(JSON.stringify([scope.org._id, scope.userId, operationKey(input.operationId)]));
  const fingerprint = digest(JSON.stringify([fields, revision, label]));
  const run = await runWrite(db, async session => {
    const prior = await runs(db).findOne({ _id }, { session });
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw conflictingAsset("This operation ID was used for another run.");
      return prior;
    }
    const plan = await preview(db, scope, fields, session);
    if (plan.result.revision !== revision) throw conflictingAsset("Assets have changed. Review a fresh preview before posting.");
    if (!plan.entries.size) throw conflictingAsset("There are no eligible assets to post.");
    await lockFinancialSettings(db, scope.org, session);
    for (const asset of plan.assets) {
      const entries = plan.entries.get(asset.id);
      if (entries) await records(db).updateOne({ _id: asset._id }, {
        $set: { depreciatedThrough: fields.periodEnd, updatedAt: nextRevision(asset.updatedAt) },
        $push: { depreciationEntries: { $each: entries } },
      }, { session });
    }
    const saved: Run = { _id, orgId: scope.org._id, fingerprint, result: plan.result, runAt: new Date().toISOString(), runBy: scope.actor, scope: label };
    await runs(db).insertOne(saved, { session });
    await audit(db, scope, session, "Depreciation", _id, "Ran", "Posted depreciation through " + fields.periodEnd);
    return saved;
  });
  const assets = await records(db).find({ orgId: scope.org._id, id: { $in: run.result.processed.map(row => row.id) } }).toArray();
  res.json({ result: run.result, run: publicRun(run), assets: assets.map(publicAsset) });
}, true));

const methods = ["Sale", "Retirement", "Donation", "Transfer", "Scrap"] as const;
type Status = "Draft" | "Pending Review" | "Approved" | "Rejected" | "Completed";
type Disposition = {
  _id: string; orgId: string; fingerprint: string; reference?: string; assetId: string; status: Status; reason: string;
  method: typeof methods[number]; proposedDate: string; proceeds: number; costs: number;
  grantReviewAcknowledged: boolean; reviewedGrantId?: string; originalStatus: "Active" | "Under Review"; requestedBy: string; createdAt: string;
  history: { date: string; status: Status; user: string; note?: string }[];
  snapshot?: { cost: number; accumulated: number; nbv: number; gainLoss: number };
};
const dispositions = (db: Db) => db.collection<Disposition>("dispositions");
function withDispositionReferences(rows: Disposition[]) {
  const ordered = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a._id.localeCompare(b._id));
  const sequences = new Map<number, number>();
  const references = new Map<string, string>();
  for (const row of ordered) {
    const year = new Date(row.createdAt).getUTCFullYear();
    if (row.reference) { references.set(row._id, row.reference); continue; }
    const sequence = (sequences.get(year) ?? 0) + 1;
    sequences.set(year, sequence);
    references.set(row._id, `DISP-${year}-${String(sequence).padStart(3, "0")}`);
  }
  return references;
}
async function nextDispositionReference(db: Db, orgId: string, year: number, session: ClientSession) {
  const key = `${orgId}:DISP:${year}`;
  const counter = await db.collection<{ _id: string; value: number }>("sequenceCounters").findOneAndUpdate(
    { _id: key }, { $inc: { value: 1 } }, { upsert: true, returnDocument: "after", session },
  );
  if (!counter) throw new Error("Could not allocate a disposition reference.");
  return `DISP-${year}-${String(counter.value).padStart(3, "0")}`;
}
function publicDisposition({ _id, orgId, fingerprint, originalStatus, reviewedGrantId, ...record }: Disposition) {
  return { id: _id, ...record, reference: record.reference ?? _id };
}
financeRouter.get("/dispositions", scoped(async (db, scope, _req, res) => {
  const rows = await dispositions(db).find({ orgId: scope.org._id }).sort({ createdAt: -1 }).toArray();
  const references = withDispositionReferences(rows);
  res.json(rows.map(row => ({ ...publicDisposition(row), reference: references.get(row._id) })));
}));
financeRouter.post("/dispositions", parse, scoped(async (db, scope, req, res) => {
  authorize(scope, "request");
  const input = objectValue(req.body);
  const status = input.status;
  const method = methods.find(value => value === input.method);
  if (!method || (status !== "Draft" && status !== "Pending Review")) throw invalidAsset("Choose a valid method and request status.");
  const assetId = textValue(input.assetId, "Asset", 60, 1);
  const fields = { assetId, method, proposedDate: dateValue(input.proposedDate, "proposed date"), reason: textValue(input.reason, "Reason", 3000, 10),
    proceeds: money(input.proceeds, "Proceeds") / 100, costs: money(input.costs, "Costs") / 100, grantReviewAcknowledged: input.grantReviewAcknowledged === true };
  const orgId = scope.org._id;
  const _id = digest(JSON.stringify([orgId, scope.userId, operationKey(input.operationId)]));
  const fingerprint = digest(JSON.stringify([fields, status]));
  const result = await runWrite(db, async session => {
    const asset = await records(db).findOne({ orgId, id: assetId }, { session });
    if (!asset) throw notFound();
    const prior = await dispositions(db).findOne({ _id }, { session });
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw conflictingAsset("This operation ID was used for another request.");
      return { disposition: publicDisposition(prior), asset: publicAsset(asset) };
    }
    if (asset.status !== "Active" && asset.status !== "Under Review") throw conflictingAsset("Only an active asset without a pending disposition can be requested.");
    if (fields.proposedDate < asset.acquisitionDate || (asset.depreciationEntries?.length && fields.proposedDate < asset.depreciatedThrough)) throw conflictingAsset("Choose a date on or after acquisition and the last depreciation posting.");
    if (status === "Pending Review" && asset.grantId && !fields.grantReviewAcknowledged) throw invalidAsset("Acknowledge the grant conditions before submitting.");
    const date = new Date().toISOString();
    const reference = await nextDispositionReference(db, orgId, new Date(date).getUTCFullYear(), session);
    const row: Disposition = { ...fields, _id, orgId, fingerprint, reference, status, originalStatus: asset.status, createdAt: date,
      ...(fields.grantReviewAcknowledged && asset.grantId ? { reviewedGrantId: asset.grantId } : {}),
      requestedBy: scope.actor, history: [{ date, status, user: scope.actor }] };
    const updated = await records(db).findOneAndUpdate({ _id: asset._id }, { $set: { status: "Pending Disposition", updatedAt: nextRevision(asset.updatedAt) } }, { session, returnDocument: "after" });
    await dispositions(db).insertOne(row, { session });
    await audit(db, scope, session, "Disposition", _id, "Created", "Created disposition for " + assetId, status === "Pending Review" ? "awaiting-review" : undefined);
    return { disposition: publicDisposition(row), asset: publicAsset(updated!) };
  });
  res.status(201).json(result);
}, true));

financeRouter.patch("/dispositions/:id", parse, scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const status = input.status;
  if (status !== "Pending Review" && status !== "Approved" && status !== "Rejected" && status !== "Completed") throw invalidAsset("Choose a valid disposition action.");
  authorize(scope, status === "Pending Review" ? "request" : "approve");
  const note = textValue(input.note ?? "", "Note", 3000);
  const result = await runWrite(db, async session => {
    const row = await dispositions(db).findOne({ _id: req.params.id as string, orgId: scope.org._id }, { session });
    if (!row) throw notFound();
    let asset = await records(db).findOne({ orgId: row.orgId, id: row.assetId }, { session });
    if (!asset) throw notFound();
    if (row.status === status) return { disposition: publicDisposition(row), asset: publicAsset(asset) };
    if (row.status === "Rejected" || row.status === "Completed") throw conflictingAsset("A rejected or completed disposition is final and cannot be changed.");
    const expected = status === "Pending Review" ? "Draft" : status === "Completed" ? "Approved" : "Pending Review";
    const canRejectApproved = status === "Rejected" && row.status === "Approved";
    if ((row.status !== expected && !canRejectApproved) || asset.status !== "Pending Disposition") throw conflictingAsset("This disposition cannot make that transition.");
    if (status !== "Rejected" && asset.grantId && asset.grantId !== row.reviewedGrantId) {
      if (status !== "Pending Review" || input.grantReviewAcknowledged !== true) throw conflictingAsset("Review and acknowledge the current grant conditions.");
      row.reviewedGrantId = asset.grantId;
      row.grantReviewAcknowledged = true;
    }
    if (status === "Completed") {
      await lockFinancialSettings(db, scope.org, session);
      if (row.proposedDate > today() || row.proposedDate < asset.acquisitionDate || (asset.depreciationEntries?.length && row.proposedDate < asset.depreciatedThrough)) throw conflictingAsset("The disposal date must have occurred and be on or after acquisition and the last depreciation posting.");
      const cost = gross(asset);
      const accumulated = (asset.depreciationEntries ?? []).reduce((sum, entry) => sum + entry.cents, 0);
      const nbv = cost - accumulated;
      row.snapshot = { cost: cost / 100, accumulated: accumulated / 100, nbv: nbv / 100, gainLoss: (Math.round(row.proceeds * 100) - Math.round(row.costs * 100) - nbv) / 100 };
      asset = (await records(db).findOneAndUpdate({ _id: asset._id }, { $set: {
        status: "Disposed", updatedAt: nextRevision(asset.updatedAt),
        disposal: { date: row.proposedDate, method: row.method, proceeds: row.proceeds, costs: row.costs },
      } }, { session, returnDocument: "after" }))!;
    }
    if (status === "Rejected") {
      asset = (await records(db).findOneAndUpdate({ _id: asset._id }, { $set: { status: row.originalStatus, updatedAt: nextRevision(asset.updatedAt) } }, { session, returnDocument: "after" }))!;
    }
    row.status = status;
    row.history.push({ date: new Date().toISOString(), status, user: scope.actor, ...(note ? { note } : {}) });
    await dispositions(db).replaceOne({ _id: row._id }, row, { session });
    await audit(db, scope, session, "Disposition", row._id, status === "Pending Review" || status === "Rejected" ? "Updated" : status, status + " disposition for " + row.assetId, status === "Pending Review" ? "awaiting-review" : undefined);
    return { disposition: publicDisposition(row), asset: publicAsset(asset) };
  });
  res.json(result);
}, true));
