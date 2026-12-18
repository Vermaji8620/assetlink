import { Router, json } from "express";
import type { ClientSession, Db } from "mongodb";
import { uuid } from "./auth-data.ts";
import { AuthError, digest } from "./auth-security.ts";
import { conflictingAsset, dateValue, invalidAsset, money, objectValue, textValue } from "./asset-input.ts";
import { nextRevision, operationKey, publicAsset, records, runWrite, scoped, type DocumentSummary, type Workspace } from "./asset-routes.ts";

type GrantFields = ReturnType<typeof grantFields>;
type History = { date: string; text: string; user: string };
export type GrantRecord = GrantFields & {
  _id: string; id: string; orgId: string; fingerprint: string; allocatedCents: number; updatedAt: string;
  restrictions: { id: string; text: string; reviewDate?: string }[];
  requiredDocs: string[]; documents: DocumentSummary[]; history: History[];
};

export const grants = (db: Db) => db.collection<GrantRecord>("grants");
export const grantRouter = Router();
export const missingGrant = () => new AuthError(404, "GRANT_NOT_FOUND", "Grant not found.");

export function publicGrant({ _id, orgId, fingerprint, awardCents, allocatedCents, ...grant }: GrantRecord) {
  return { ...grant, award: awardCents / 100, allocated: allocatedCents / 100 };
}

function grantFields(input: Record<string, unknown>) {
  const startDate = dateValue(input.startDate, "grant start date");
  const endDate = dateValue(input.endDate, "grant end date");
  if (endDate <= startDate) throw invalidAsset("The grant end date must follow the start date.");
  const status = input.status;
  if (status !== "Active" && status !== "Closed" && status !== "Pending") throw invalidAsset("Choose a valid grant status.");
  if (!Array.isArray(input.requiredDocs) || input.requiredDocs.length > 40) throw invalidAsset("Enter up to 40 required documents.");
  return {
    name: textValue(input.name, "Grant name", 160, 3), funder: textValue(input.funder, "Funding organization", 160, 2),
    program: textValue(input.program, "Program", 160, 2), awardCents: money(input.award, "Award", 0.01),
    startDate, endDate, status, requiredDocs: input.requiredDocs.map(item => textValue(item, "Required document", 200, 1)),
    dispositionConditions: textValue(input.dispositionConditions, "Disposition conditions", 3000, 10),
  };
}

function history(user: string, text: string, date = new Date().toISOString()): History {
  return { user, text, date };
}
function recordGrantActivity(db: Db, scope: Workspace, session: ClientSession, grant: GrantRecord, action: string, description: string) {
  return db.collection("assetEvents").insertOne({ orgId: scope.org._id, actorId: scope.userId, user: scope.actor,
    recordType: "Grant", recordId: grant.id, timestamp: grant.updatedAt, action, description }, { session });
}

grantRouter.get("/grants", scoped(async (db, { org }, _req, res) => {
  const rows = await grants(db).find({ orgId: org._id }).sort({ id: 1 }).toArray();
  res.json(rows.map(publicGrant));
}));
grantRouter.get("/grants/:id", scoped(async (db, { org }, req, res) => {
  const grant = await grants(db).findOne({ orgId: org._id, id: req.params.id as string });
  if (!grant) throw missingGrant();
  res.json(publicGrant(grant));
}));

grantRouter.post("/grants", json({ limit: "24kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const fields = grantFields(input);
  const _id = digest(JSON.stringify([scope.org._id, scope.userId, operationKey(input.operationId)]));
  const fingerprint = digest(JSON.stringify(fields));
  const saved = await runWrite(db, async session => {
    const current = await grants(db).findOne({ _id }, { session });
    if (current) {
      if (current.fingerprint !== fingerprint) throw conflictingAsset("This operation was already used for a different grant.");
      return current;
    }
    const year = fields.startDate.slice(0, 4);
    const counter = await db.collection<{ _id: string; sequence: number }>("grantCounters").findOneAndUpdate(
      { _id: scope.org._id + ":" + year }, { $inc: { sequence: 1 } }, { upsert: true, returnDocument: "after", session },
    );
    if (!counter) throw new Error("Grant sequence was not allocated.");
    const entry = history(scope.actor, "Grant record created");
    const grant: GrantRecord = { ...fields, _id, orgId: scope.org._id, id: "GR-" + year + "-" + String(counter.sequence).padStart(2, "0"),
      fingerprint, updatedAt: entry.date, allocatedCents: 0, restrictions: [], documents: [], history: [entry] };
    await grants(db).insertOne(grant, { session });
    await recordGrantActivity(db, scope, session, grant, "Created", "Created " + grant.name);
    return grant;
  });
  res.status(201).json(publicGrant(saved));
}, "grant"));

grantRouter.patch("/grants/:id", json({ limit: "24kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const fields = grantFields(input);
  const saved = await runWrite(db, async session => {
    const previous = await grants(db).findOne({ orgId: scope.org._id, id: req.params.id as string }, { session });
    if (!previous) throw missingGrant();
    if (previous.updatedAt !== input.updatedAt) throw conflictingAsset("The grant changed. Reopen it before editing.");
    if (fields.awardCents < previous.allocatedCents) throw conflictingAsset("The award cannot be lower than its allocated balance.");
    const updatedAt = nextRevision(previous.updatedAt);
    const changed = await grants(db).findOneAndUpdate({ _id: previous._id }, { $set: { ...fields, updatedAt },
      $push: { history: { $each: [history(scope.actor, "Grant details updated", updatedAt)], $position: 0 } },
    }, { session, returnDocument: "after" });
    if (!changed) throw missingGrant();
    await recordGrantActivity(db, scope, session, changed, "Updated", "Updated " + changed.name);
    return changed;
  });
  res.json(publicGrant(saved));
}, "grant"));

grantRouter.post("/grants/:id/restrictions", json({ limit: "12kb" }), scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const item = { id: operationKey(input.operationId), text: textValue(input.text, "Restriction", 2000, 5),
    ...(input.reviewDate ? { reviewDate: dateValue(input.reviewDate, "restriction review date") } : {}) };
  const saved = await runWrite(db, async session => {
    const grant = await grants(db).findOne({ orgId: scope.org._id, id: req.params.id as string }, { session });
    if (!grant) throw missingGrant();
    const existing = grant.restrictions.find(restriction => restriction.id === item.id);
    if (existing) {
      if (existing.text !== item.text || existing.reviewDate !== item.reviewDate) throw conflictingAsset("This operation was already used for a different restriction.");
      return grant;
    }
    const updatedAt = nextRevision(grant.updatedAt);
    const updated = await grants(db).findOneAndUpdate({ _id: grant._id }, { $set: { updatedAt }, $push: {
      restrictions: item, history: { $each: [history(scope.actor, "Added funding restriction", updatedAt)], $position: 0 },
    } }, { session, returnDocument: "after" });
    if (!updated) throw missingGrant();
    await recordGrantActivity(db, scope, session, updated, "Updated", "Added a funding restriction to " + updated.name);
    return updated;
  });
  res.json(publicGrant(saved));
}, "grant"));

function allocation(unlink: boolean) {
  return scoped(async (db, scope, req, res) => {
    const id = req.params.id as string;
    const assetId = req.params.assetId as string;
    const cents = unlink ? 0 : money(objectValue(req.body).amount, "Grant-funded amount", 0.01);
    const result = await runWrite(db, async session => {
      const grant = await grants(db).findOne({ orgId: scope.org._id, id }, { session });
      if (!grant) throw missingGrant();
      const asset = await records(db).findOne({ orgId: scope.org._id, id: assetId }, { session });
      if (!asset) throw new AuthError(404, "ASSET_NOT_FOUND", "Asset not found.");
      if (asset.status === "Disposed" || asset.status === "Draft") throw conflictingAsset("Use a registered, undisposed asset.");
      if (asset.status === "Pending Disposition") throw conflictingAsset("Grant allocations cannot change during a pending disposition.");
      if (asset.grantId && asset.grantId !== id) throw conflictingAsset("This asset is linked to a different grant.");
      const previous = asset.grantAmountCents ?? 0;
      if (previous === cents) return { asset: publicAsset(asset), grant: publicGrant(grant) };
      if (!unlink && grant.status === "Closed") throw conflictingAsset("A closed grant cannot fund additional assets.");
      if (cents > asset.acquisitionCents + asset.additionalCents) throw invalidAsset("The allocation cannot exceed the asset’s capitalized cost.");
      const allocatedCents = grant.allocatedCents + cents - previous;
      if (allocatedCents > grant.awardCents) throw conflictingAsset("The amount exceeds the unallocated grant balance.");
      const updatedAt = nextRevision(asset.updatedAt);
      const updated = await records(db).findOneAndUpdate({ _id: asset._id }, unlink
        ? { $set: { updatedAt }, $unset: { grantId: "", grantAmountCents: "" } }
        : { $set: { updatedAt, grantId: id, grantAmountCents: cents } }, { session, returnDocument: "after" });
      const changed = await grants(db).findOneAndUpdate({ _id: grant._id }, { $set: { allocatedCents, updatedAt: nextRevision(grant.updatedAt) }, $push: {
        history: { $each: [history(scope.actor, (unlink ? "Removed " : "Associated ") + asset.name)], $position: 0 },
      } }, { session, returnDocument: "after" });
      if (!updated || !changed) throw conflictingAsset("The allocation changed. Try again.");
      await recordGrantActivity(db, scope, session, changed, "Updated", (unlink ? "Removed " : "Associated ") + asset.name + (unlink ? " from " : " with ") + changed.name);
      return { asset: publicAsset(updated), grant: publicGrant(changed) };
    });
    res.json(result);
  }, "grant");
}

grantRouter.put("/grants/:id/assets/:assetId", json({ limit: "4kb" }), allocation(false));
grantRouter.delete("/grants/:id/assets/:assetId", allocation(true));

