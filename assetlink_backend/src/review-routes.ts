import { Router, json } from "express";
import { ObjectId, type Db, type Filter } from "mongodb";
import { lockFinancialSettings, members } from "./auth-data.ts";
import { AuthError } from "./auth-security.ts";
import { dateValue, invalidAsset, objectValue, textValue } from "./asset-input.ts";
import { nextRevision, runWrite, scoped, type Workspace } from "./asset-routes.ts";

export const reviewRouter = Router();
const parse = json({ limit: "8kb" });
const notFound = (label: string) => new AuthError(404, "NOT_FOUND", label + " not found.");
type Change = { field: string; from: string; to: string };
type Event = {
  _id: ObjectId; orgId: string; actorId: string; user: string; timestamp: string; action: string;
  recordType: string; recordId: string; department?: string; description: string; changes?: Change[];
};
const events = (db: Db) => db.collection<Event>("assetEvents");
function event(scope: Workspace, fields: Pick<Event, "action" | "recordType" | "recordId" | "description" | "department" | "changes">) {
  return { _id: new ObjectId(), orgId: scope.org._id, actorId: scope.userId, user: scope.actor, timestamp: new Date().toISOString(), ...fields };
}

reviewRouter.get("/audit", scoped(async (db, scope, req, res) => {
  const cursor = req.query.cursor;
  if (cursor !== undefined && (typeof cursor !== "string" || !/^[a-f\d]{24}$/.test(cursor))) throw invalidAsset("Invalid audit cursor.");
  const rows = await events(db).find({ orgId: scope.org._id, ...(cursor ? { _id: { $lt: new ObjectId(cursor) } } : {}) })
    .sort({ _id: -1 }).limit(251).toArray();
  res.json({
    entries: rows.slice(0, 250).map(({ _id, orgId, actorId, ...row }) => ({ ...row, id: _id.toHexString() })),
    nextCursor: rows.length > 250 ? rows[249]._id.toHexString() : null,
  });
}));

function csvCell(value: string) {
  const safe = /^[\s\uFEFF]*[=+@－＋＝＠-]/u.test(value) ? "\t" + value : value;
  return '"' + safe.replace(/"/g, '""') + '"';
}

reviewRouter.post("/audit/export", parse, scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const filter: Filter<Event> = { orgId: scope.org._id };
  for (const [name, field] of [["user", "user"], ["action", "action"], ["type", "recordType"], ["dept", "department"]] as const) {
    const value = textValue(input[name] ?? "", name, 250);
    if (value) filter[field] = value;
  }
  const from = input.from ? dateValue(input.from, "Start date") : "";
  const to = input.to ? dateValue(input.to, "End date") : "";
  if (from && to && from > to) throw invalidAsset("The start date must be on or before the end date.");
  if (from || to) filter.timestamp = { ...(from ? { $gte: from } : {}), ...(to ? { $lte: to + "T23:59:59.999Z" } : {}) };
  const q = textValue(input.q ?? "", "Search", 250);
  if (q) {
    const search = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ description: search }, { recordId: search }];
  }
  const lines = ["\uFEFFEntry ID,Timestamp,User,Action,Record Type,Record ID,Department,Description,Changes"];
  let bytes = Buffer.byteLength(lines[0]);
  for await (const row of events(db).find(filter).sort({ timestamp: -1, _id: -1 })) {
    const line = [String(row._id), row.timestamp, row.user, row.action, row.recordType, row.recordId,
      row.department ?? "", row.description, (row.changes ?? []).map(change => change.field + ": " + change.from + " -> " + change.to).join(" | ")].map(csvCell).join(",");
    bytes += Buffer.byteLength(line) + 1;
    if (bytes > 3_500_000) throw invalidAsset("This export is too large. Narrow the date range or filters.");
    lines.push(line);
  }
  await events(db).insertOne(event(scope, { action: "Exported", recordType: "Report", recordId: "audit-export",
    description: "Exported " + (lines.length - 1) + " audit trail entries (CSV)" }));
  res.type("text/csv; charset=utf-8").send(lines.join("\n"));
}, "member"));

type Issue = {
  _id: string; orgId: string; title: string; department: string; status: string; updatedAt?: string;
  category: string; severity: string; dueDate: string; assetId?: string;
  reviewer?: string; reviewerId?: string; notes: { date: string; user: string; text: string }[];
};
const issues = (db: Db) => db.collection<Issue>("infrastructureIssues");
reviewRouter.post("/compliance/export", scoped(async (db, scope, _req, res) => {
  const lines = ["\uFEFFID,Title,Category,Status,Severity,Department,Due,Reviewer,Asset,Notes"];
  let bytes = Buffer.byteLength(lines[0]);
  for await (const row of issues(db).find({ orgId: scope.org._id }).sort({ dueDate: 1, _id: 1 })) {
    const line = [row._id, row.title, row.category, row.status, row.severity, row.department, row.dueDate,
      row.reviewer ?? "", row.assetId ?? "", row.notes.map(note => note.user + ": " + note.text).join(" | ")].map(csvCell).join(",");
    bytes += Buffer.byteLength(line) + 1;
    if (bytes > 3_500_000) throw invalidAsset("This compliance summary exceeds the export size limit.");
    lines.push(line);
  }
  await events(db).insertOne(event(scope, { action: "Exported", recordType: "Compliance", recordId: "compliance-export",
    description: "Exported " + (lines.length - 1) + " compliance review items (CSV)" }));
  res.type("text/csv; charset=utf-8").send(lines.join("\n"));
}, "member"));
reviewRouter.get("/compliance/reviewers", scoped(async (db, scope, _req, res) => {
  const rows = await members(db).find({ orgId: scope.org._id, status: "Active" }).toArray();
  res.json(rows.filter(row => row.userId && row.role !== "Auditor").map(row => ({
    id: row.userId, name: row.firstName + " " + row.lastName,
  })));
}));

reviewRouter.patch("/compliance/:id", parse, scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const result = await runWrite(db, async session => {
    const row = await issues(db).findOne({ _id: req.params.id as string, orgId: scope.org._id }, { session });
    if (!row) throw notFound("Review item");
    const date = nextRevision(row.updatedAt ?? "1970-01-01T00:00:00.000Z");
    const changes: Change[] = [];
    if (input.action === "assign") {
      const id = textValue(input.reviewerId, "Reviewer", 80, 1);
      const member = await members(db).findOne({ orgId: scope.org._id, userId: id, status: "Active", role: { $ne: "Auditor" } }, { session });
      if (!member) throw invalidAsset("Choose an active reviewer in this workspace.");
      const reviewer = member.firstName + " " + member.lastName;
      changes.push({ field: "Reviewer", from: row.reviewer ?? "Unassigned", to: reviewer });
      row.reviewer = reviewer;
      row.reviewerId = id;
    } else if (input.action === "note") {
      if (row.notes.length >= 250) throw invalidAsset("This item has reached its 250 note limit.");
      row.notes.push({ date, user: scope.actor, text: textValue(input.text, "Note", 2000, 3) });
    } else if (input.action === "status") {
      const status = input.status;
      if (status !== "Reviewed" && status !== "Pending Review" && status !== "Requires Attention") throw invalidAsset("Choose a supported review status.");
      changes.push({ field: "Status", from: row.status, to: status });
      row.status = status;
      if (!row.reviewer) { row.reviewer = scope.actor; row.reviewerId = scope.userId; }
    } else throw invalidAsset("Choose a review action.");
    row.updatedAt = date;
    await issues(db).replaceOne({ _id: row._id, orgId: row.orgId }, row, { session });
    await events(db).insertOne(event(scope, {
      action: input.action === "status" && row.status === "Reviewed" ? "Reviewed" : "Updated",
      recordType: "Compliance", recordId: row._id, department: row.department,
      description: (input.action === "note" ? "Added a note to " : "Updated ") + row.title, changes,
    }), { session });
    const { _id, orgId, ...issue } = row;
    return { issue: { ...issue, id: _id } };
  });
  res.json(result);
}, true));

type Report = { _id: ObjectId; orgId: string; reportKey: string; title: string; fiscalYear: number; generatedAt: string; generatedBy: string; filters: Record<string, unknown> };
const reports = (db: Db) => db.collection<Report>("generatedReports");
function publicReport({ _id, orgId, ...row }: Report) { return { ...row, id: _id.toHexString() }; }
reviewRouter.get("/reports/history", scoped(async (db, scope, _req, res) => {
  res.json((await reports(db).find({ orgId: scope.org._id }).sort({ generatedAt: -1, _id: -1 }).limit(30).toArray()).map(publicReport));
}));
reviewRouter.post("/reports/history", parse, scoped(async (db, scope, req, res) => {
  const input = objectValue(req.body);
  const reportKey = textValue(input.reportKey, "Report key", 50, 1);
  if (input.settingsRevision !== undefined && input.settingsRevision !== (scope.org.settingsRevision ?? 0)) {
    throw new AuthError(409, "SETTINGS_CHANGED", "Workspace settings changed. Refresh before generating the report again.");
  }
  const title = textValue(input.title, "Title", 120, 1);
  const filters = objectValue(input.filters);
  const fiscalYear = filters.fiscalYear;
  if (typeof fiscalYear !== "number" || !Number.isInteger(fiscalYear) || fiscalYear < 1900 || fiscalYear > 2200) throw invalidAsset("Choose a valid fiscal year.");
  const period = textValue(filters.period, "Period", 2, 2);
  if (!["FY", "Q1", "Q2", "Q3", "Q4"].includes(period)) throw invalidAsset("Choose a valid period.");
  const row: Report = { _id: new ObjectId(), orgId: scope.org._id, reportKey, title, fiscalYear,
    generatedAt: new Date().toISOString(), generatedBy: scope.actor, filters: {
      fiscalYear, period, department: textValue(filters.department, "Department", 120),
      category: textValue(filters.category, "Category", 120), funding: textValue(filters.funding, "Funding source", 120),
      framework: textValue(filters.framework, "Framework", 30, 1),
    } };
  await runWrite(db, async session => {
    await lockFinancialSettings(db, scope.org, session);
    await reports(db).insertOne(row, { session });
    const fiscalYearLabel = `FY ${fiscalYear}`;
    const reportTitle = new RegExp(`\\b${fiscalYearLabel.replace(" ", "\\s+")}\\b`, "i").test(title)
      ? title
      : `${title} (${fiscalYearLabel})`;
    await events(db).insertOne(event(scope, { action: "Generated", recordType: "Report", recordId: row._id.toHexString(), description: `Generated ${reportTitle}${period === "FY" ? "" : ` (${period})`}` }), { session });
  });
  res.status(201).json(publicReport(row));
}, "member"));
reviewRouter.post("/reports/:id/export", parse, scoped(async (db, scope, req, res) => {
  const id = req.params.id as string;
  const format = objectValue(req.body).format;
  if (format !== "PDF" && format !== "CSV" && format !== "print") throw invalidAsset("Choose an export format.");
  const row = /^[a-f\d]{24}$/.test(id) && await reports(db).findOne({ _id: new ObjectId(id), orgId: scope.org._id });
  if (!row) throw notFound("Report");
  await events(db).insertOne(event(scope, { action: "Exported", recordType: "Report", recordId: id, description: "Exported " + row.title + " as " + format }));
  res.json({ ok: true });
}, "member"));
