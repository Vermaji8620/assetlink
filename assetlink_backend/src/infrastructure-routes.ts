import { Router, json } from "express";
import type { Db } from "mongodb";
import { AuthError, digest } from "./auth-security.ts";
import { conflictingAsset, dateValue, invalidAsset, money, objectValue, textValue } from "./asset-input.ts";
import { nextRevision, operationKey, publicAsset, records, runWrite, scoped } from "./asset-routes.ts";

const ratingFor = (score: number) => score >= 85 ? "Excellent" as const : score >= 70 ? "Good" as const : score >= 55 ? "Fair" as const : "Poor" as const;
type Assessment = {
  _id: string; orgId: string; assetId: string; date: string; score: number; rating: ReturnType<typeof ratingFor>;
  assessor: string; method: string; notes: string; preservationCents: number; estimatedCents: number; recordedAt: string; fingerprint: string;
};
type ConditionIssue = {
  _id: string; orgId: string; assetId: string; title: string; category: "Infrastructure condition assessments";
  status: "Requires Attention" | "Reviewed"; updatedAt?: string; severity: "High"; department: string; dueDate: string; detail: string; notes: [];
};
const assessments = (db: Db) => db.collection<Assessment>("infrastructureAssessments");
const issues = (db: Db) => db.collection<ConditionIssue>("infrastructureIssues");
export const infrastructureRouter = Router();
function publicIssue(row: ConditionIssue | null) {
  if (!row) return undefined;
  const { _id, orgId, ...issue } = row;
  return { ...issue, id: _id };
}

const missingAsset = () => new AuthError(404, "INFRASTRUCTURE_NOT_FOUND", "Infrastructure asset not found.");

function publicAssessment({ _id, orgId, fingerprint, preservationCents, estimatedCents, ...assessment }: Assessment) {
  return { ...assessment, id: _id, preservationSpend: preservationCents / 100, estimatedPreservation: estimatedCents / 100 };
}

infrastructureRouter.get("/infrastructure/assessments", scoped(async (db, { org }, _req, res) => {
  const [rows, compliance] = await Promise.all([
    assessments(db).find({ orgId: org._id }).sort({ date: 1, recordedAt: 1, _id: 1 }).toArray(),
    issues(db).find({ orgId: org._id }).toArray(),
  ]);
  const latestByAsset = new Map<string, Assessment>();
  for (const assessment of rows) latestByAsset.set(assessment.assetId, assessment);
  const assetsById = new Map((await records(db).find({ orgId: org._id, category: "Infrastructure" }).toArray()).map(asset => [asset.id, asset]));
  const reconciled = compliance.map(issue => {
    if (!issue.title.includes("below the established target")) return issue;
    const latest = latestByAsset.get(issue.assetId);
    const target = assetsById.get(issue.assetId)?.targetCondition;
    if (!latest || !target || latest.score < target) return issue;
    if (issue.status === "Reviewed" && issue.detail.includes("meets or exceeds")) return issue;
    return { ...issue, status: "Reviewed" as const, detail: `Latest score ${latest.score} meets or exceeds the target of ${target}. The prior below-target condition is resolved.` };
  });
  res.json({ assessments: rows.map(publicAssessment), compliance: reconciled.map(publicIssue) });
}));

infrastructureRouter.post("/infrastructure/:id/assessments", json({ limit: "16kb" }), scoped(async (db, scope, req, res) => {
  const assetId = req.params.id as string;
  const input = objectValue(req.body);
  const score = input.score;
  if (typeof score !== "number" || !Number.isFinite(score) || score < 0 || score > 100) throw invalidAsset("Enter a score from 0 to 100.");
  const date = dateValue(input.date, "assessment date");
  const today = new Date().toISOString().slice(0, 10);
  if (date > today) throw invalidAsset("Assessment date cannot be in the future.");
  const fields = { date, score, rating: ratingFor(score), assessor: textValue(input.assessor, "Assessor", 160, 2),
    method: textValue(input.method, "Assessment method", 250, 2), notes: textValue(input.notes, "Assessment notes", 3000),
    preservationCents: money(input.preservationSpend, "Preservation spending"), estimatedCents: money(input.estimatedPreservation, "Estimated preservation cost") };
  const orgId = scope.org._id;
  const _id = digest(JSON.stringify([orgId, scope.userId, assetId, operationKey(input.operationId)]));
  const fingerprint = digest(JSON.stringify(fields));
  const result = await runWrite(db, async session => {
    const asset = await records(db).findOne({ orgId, id: assetId, category: "Infrastructure" }, { session });
    if (!asset) throw missingAsset();
    const issueId = digest(JSON.stringify([orgId, assetId]));
    const prior = await assessments(db).findOne({ _id }, { session });
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw conflictingAsset("This operation was already used for a different assessment.");
      return { asset: publicAsset(asset), assessment: publicAssessment(prior), issue: publicIssue(await issues(db).findOne({ _id: issueId }, { session })) };
    }
    if (asset.status === "Disposed" || asset.status === "Draft") throw conflictingAsset("Assess a registered, undisposed infrastructure asset.");
    if (date < asset.acquisitionDate) throw invalidAsset("The assessment cannot predate acquisition.");
    const recordedAt = nextRevision(asset.updatedAt);
    const row: Assessment = { _id, orgId, assetId, ...fields, recordedAt, fingerprint };
    await assessments(db).insertOne(row, { session });
    const latest = await assessments(db).findOne({ orgId, assetId }, { session, sort: { date: -1, recordedAt: -1, _id: -1 } });
    if (!latest) throw new Error("Assessment was not recorded.");
    const updated = await records(db).findOneAndUpdate({ _id: asset._id }, { $set: { condition: latest.rating, updatedAt: recordedAt } }, { session, returnDocument: "after" });
    if (!updated) throw missingAsset();
    const currentIssue = latest._id === _id ? await issues(db).findOne({ _id: issueId, orgId }, { session }) : null;
    const issueRevision = nextRevision(currentIssue?.updatedAt ?? recordedAt);
    if (latest._id === _id && asset.targetCondition && latest.score < asset.targetCondition) {
      const [year, month] = today.split("-").map(Number);
      const dueDate = new Date(Date.UTC(year, month + 3, 0)).toISOString().slice(0, 10);
      await issues(db).updateOne({ _id: issueId }, { $set: {
        orgId, assetId, title: "Condition below the established target — " + asset.name, category: "Infrastructure condition assessments",
        status: "Requires Attention", updatedAt: issueRevision, severity: "High", department: asset.department, dueDate,
        detail: "Latest score " + latest.score + " is below the target of " + asset.targetCondition + ".",
      }, $setOnInsert: { notes: [] } }, { session, upsert: true });
    } else if (latest._id === _id) {
      // Resolve only the below-target item when the current assessment meets the target.
      await issues(db).updateOne({ _id: issueId, orgId }, { $set: {
        status: "Reviewed", updatedAt: issueRevision,
        detail: `Latest score ${latest.score} meets or exceeds the target of ${asset.targetCondition ?? "—"}. The prior below-target condition is resolved.`,
      } }, { session });
    }
    await db.collection("assetEvents").insertOne({ orgId, actorId: scope.userId, user: scope.actor,
      timestamp: recordedAt, action: "Created", recordType: "Assessment", recordId: _id,
      department: asset.department, description: "Recorded condition assessment for " + asset.name + " (score " + score + ")",
      ...(latest._id === _id && asset.targetCondition && score < asset.targetCondition ? { notificationKind: "below-target", notificationRecordId: issueId } : {}),
    }, { session });
    const currentIssues = await issues(db).find({ orgId, assetId }, { session }).toArray();
    const reconciledIssues = currentIssues.map(issue => {
      if (!issue.title.includes("below the established target") || !asset.targetCondition || latest.score < asset.targetCondition || (issue.status === "Reviewed" && issue.detail.includes("meets or exceeds"))) return issue;
      return { ...issue, status: "Reviewed" as const, detail: `Latest score ${latest.score} meets or exceeds the target of ${asset.targetCondition}. The prior below-target condition is resolved.` };
    });
    return { asset: publicAsset(updated), assessment: publicAssessment(row), issue: publicIssue(reconciledIssues.find(issue => issue._id === issueId) ?? null), compliance: reconciledIssues.map(publicIssue).filter((issue): issue is NonNullable<typeof issue> => !!issue) };
  });
  res.status(201).json(result);
}, "assessment"));
