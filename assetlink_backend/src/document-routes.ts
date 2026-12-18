import { createHash } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Binary, GridFSBucket, ObjectId, type ClientSession, type Db } from "mongodb";
import { Router, json, raw } from "express";
import { AuthError, digest } from "./auth-security.ts";
import { conflictingAsset, invalidAsset, objectValue, textValue } from "./asset-input.ts";
import { canWriteWorkspaceRole, nextRevision, operationKey, publicAsset, records, runWrite, scoped, type DocumentSummary, type Workspace } from "./asset-routes.ts";
import { grants, publicGrant } from "./grant-routes.ts";

const mimeByExtension: Record<string, string> = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
const kinds = ["Purchase Invoice", "Asset Photograph", "Acquisition Agreement", "Inspection Report", "Grant Document", "Other"];
const maxFileSize = 25 * 1024 * 1024;
const gridChunkSize = 255 * 1024;
const gridChunksPerRequest = 4;
const requestChunkSize = gridChunkSize * gridChunksPerRequest;
const missing = () => new AuthError(404, "DOCUMENT_NOT_FOUND", "Document or parent record not found.");
const unavailable = () => new AuthError(503, "STORAGE_UNAVAILABLE", "Document storage is temporarily unavailable.");
type ParentKind = "asset" | "grant";
type Upload = DocumentSummary & {
  _id: string; orgId: string; parentType: ParentKind; parentId: string; owner: string; contentType: string;
  expiresAt?: Date; fileId?: ObjectId; state?: "pending" | "uploading" | "stored" | "attached";
  nextChunk?: number; uploadedBytes?: number; key?: string; removedAt?: string; storageCleanedAt?: string;
};
const uploads = (db: Db) => db.collection<Upload>("documentUploads");
const files = (db: Db) => db.collection("documentFiles.files");
const chunks = (db: Db) => db.collection("documentFiles.chunks");
const parts = (db: Db) => db.collection<{ uploadId: string; index: number; hash: string; size: number }>("documentUploadParts");
const bucket = (db: Db) => new GridFSBucket(db, { bucketName: "documentFiles", chunkSizeBytes: 255 * 1024 });
export const documentRouter = Router();

async function storageTask<T>(task: () => Promise<T>) {
  try { return await task(); }
  catch (error) {
    if (error instanceof AuthError) throw error;
    console.error("documents.storage", { errorType: error instanceof Error ? error.name : "UnknownError" });
    throw unavailable();
  }
}

function parentType(value: unknown): ParentKind {
  if (value !== "asset" && value !== "grant") throw invalidAsset("Choose an asset or grant.");
  return value;
}

function canWrite(scope: Workspace, kind: ParentKind) {
  if (!canWriteWorkspaceRole(scope.role, kind)) throw new AuthError(403, "FORBIDDEN", "You cannot modify documents on this record.");
}

async function loadParent(db: Db, scope: Workspace, kind: ParentKind, id: string, write: boolean, session?: ClientSession) {
  if (write) canWrite(scope, kind);
  const query = { orgId: scope.org._id, id };
  if (kind === "asset") {
    const asset = await records(db).findOne(query, { session });
    if (!asset) throw missing();
    if (write && asset.status === "Disposed") throw conflictingAsset("Documents on a disposed asset cannot be changed.");
    return { asset };
  }
  const grant = await grants(db).findOne(query, { session });
  if (!grant) throw missing();
  return { grant };
}

const summary = ({ id, size, name, kind, uploadedAt, uploadedBy }: Upload): DocumentSummary => ({ id, size, name, kind, uploadedAt, uploadedBy });

async function modifyParent(db: Db, scope: Workspace, upload: Upload, doc: DocumentSummary | undefined, session: ClientSession) {
  const parent = await loadParent(db, scope, upload.parentType, upload.parentId, true, session);
  const documents = [ ...(doc ? [doc] : []), ...(parent.asset ?? parent.grant)!.documents.filter(item => item.id !== upload.id) ];
  if (parent.asset) {
    const timestamp = nextRevision(parent.asset.updatedAt);
    await records(db).updateOne({ _id: parent.asset._id }, { $set: { documents, updatedAt: timestamp } }, { session });
    await db.collection("assetEvents").insertOne({
      orgId: upload.orgId, actorId: scope.userId, user: scope.actor, timestamp,
      action: doc ? "Updated" : "Deleted", recordType: "Asset", recordId: upload.parentId,
      department: parent.asset.department, description: (doc ? "Uploaded document " : "Removed document ") + upload.name,
    }, { session });
  } else if (parent.grant) {
    const date = nextRevision(parent.grant.updatedAt);
    await grants(db).updateOne({ _id: parent.grant._id }, { $set: { documents, updatedAt: date }, $push: {
      history: { $each: [{ date, user: scope.actor, text: (doc ? "Uploaded " : "Removed ") + upload.name }], $position: 0 },
    } }, { session });
  }
}

async function currentParent(db: Db, scope: Workspace, upload: Upload) {
  const parent = await loadParent(db, scope, upload.parentType, upload.parentId, false);
  return { ...(parent.asset ? { asset: publicAsset(parent.asset) } : {}), ...(parent.grant ? { grant: publicGrant(parent.grant) } : {}) };
}

async function purgeGridFile(db: Db, id: ObjectId) {
  await files(db).deleteOne({ _id: id });
  await chunks(db).deleteMany({ files_id: id });
}

async function cleanupExpiredUploads(db: Db) {
  // New uploads keep their GridFS ID in the intent so an interrupted stream can be cleaned safely.
  // Legacy S3 rows are deliberately left untouched for a separate migration.
  const expired = await uploads(db).find({
    expiresAt: { $lte: new Date() }, key: { $exists: false }, state: { $exists: true },
  }).limit(25).toArray();
  for (const upload of expired) {
    await runWrite(db, async session => {
      const claimed = await uploads(db).findOneAndDelete({
        _id: upload._id, expiresAt: upload.expiresAt, key: { $exists: false },
        state: { $in: ["pending", "uploading", "stored"] },
      }, { session });
      if (!claimed) return;
      if (claimed.fileId) {
        await files(db).deleteOne({ _id: claimed.fileId }, { session });
        await chunks(db).deleteMany({ files_id: claimed.fileId }, { session });
      }
      await parts(db).deleteMany({ uploadId: claimed._id }, { session });
    });
  }
  const removed = await uploads(db).find({ removedAt: { $exists: true }, storageCleanedAt: { $exists: false }, fileId: { $exists: true } }).limit(25).toArray();
  for (const upload of removed) {
    try {
      await purgeGridFile(db, upload.fileId!);
      await uploads(db).updateOne({ _id: upload._id, removedAt: upload.removedAt }, { $set: { storageCleanedAt: new Date().toISOString() } });
    } catch (error) {
      console.error("documents.delete_cleanup_failed", { errorType: error instanceof Error ? error.name : "UnknownError" });
    }
  }
}

documentRouter.post("/uploads", json({ limit: "8kb" }), scoped(async (db, scope, req, res) => {
  await cleanupExpiredUploads(db);
  const input = objectValue(req.body);
  const parent = parentType(input.parentType);
  const parentId = textValue(input.parentId, "Parent record", 100, 1);
  await loadParent(db, scope, parent, parentId, true);
  const name = textValue(input.name, "File name", 200, 1);
  if (/[\p{Cc}\p{Cs}\/\\]/u.test(name)) throw invalidAsset("Enter a filename without path separators or control characters.");
  const extension = /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? "";
  const contentType = Object.hasOwn(mimeByExtension, extension) ? mimeByExtension[extension] : undefined;
  if (!contentType) throw invalidAsset("Upload a PDF, JPG, PNG or XLSX file.");
  const size = input.size;
  if (typeof size !== "number" || !Number.isInteger(size) || size < 1 || size > maxFileSize) {
    throw invalidAsset("Files must be between 1 byte and 25 MB.");
  }
  const documentKind = kinds.find(value => value === input.kind);
  if (!documentKind) throw invalidAsset("Choose a document type.");
  const operationId = operationKey(input.operationId);
  const _id = digest(JSON.stringify([scope.org._id, scope.userId, operationId]));
  const newUpload: Upload = {
    _id, id: _id, orgId: scope.org._id, owner: scope.userId, parentType: parent, parentId,
    name, size, contentType, kind: documentKind, uploadedBy: scope.actor, uploadedAt: new Date().toISOString(),
    fileId: new ObjectId(), state: "pending", nextChunk: 0, uploadedBytes: 0,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  };
  const upload = await uploads(db).findOneAndUpdate({ _id }, { $setOnInsert: newUpload }, { upsert: true, returnDocument: "after" });
  if (!upload || upload.parentType !== parent || upload.parentId !== parentId || upload.size !== size || upload.name !== name || upload.kind !== documentKind || upload.removedAt) {
    throw conflictingAsset("This upload was already used for another file.");
  }
  // A legacy S3 upload with this ID remains available for the migration path; never overwrite it.
  if (upload.key) throw new AuthError(409, "LEGACY_DOCUMENT", "This document uses legacy S3 storage and must be migrated before it can be changed.");
  if (upload.state === "attached") { res.json({ id: _id, completed: true }); return; }
  res.status(201).json({ id: _id, completed: upload.state === "stored" });
}, true));

function signatureMatches(mime: string, bytes: Uint8Array) {
  const signatures = mime === "application/pdf" ? [37, 80, 68, 70, 45] : mime === "image/jpeg" ? [255, 216, 255]
    : mime === "image/png" ? [137, 80, 78, 71, 13, 10, 26, 10] : [80, 75, 3, 4];
  return signatures.every((byte, index) => bytes[index] === byte);
}

documentRouter.put("/uploads/:id/content", raw({ type: "application/octet-stream", limit: requestChunkSize }), scoped(async (db, scope, req, res) => {
  const filter = { _id: req.params.id as string, orgId: scope.org._id, owner: scope.userId, key: { $exists: false } };
  const upload = await uploads(db).findOne(filter);
  if (!upload || upload.removedAt) throw missing();
  await loadParent(db, scope, upload.parentType, upload.parentId, true);
  if (upload.state === "attached") { res.status(204).end(); return; }
  if (!upload.expiresAt || upload.expiresAt <= new Date()) throw conflictingAsset("This upload expired. Select the file again.");
  const contentType = req.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/octet-stream") throw invalidAsset("Upload chunks as application/octet-stream.");
  if (!upload.fileId) throw unavailable();
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length < 1 || body.length > requestChunkSize) throw invalidAsset("Send one upload chunk no larger than 1 MB.");
  const rawIndex = req.get("x-upload-chunk");
  if (!rawIndex || !/^\d{1,3}$/.test(rawIndex)) throw invalidAsset("The upload chunk number is invalid.");
  const index = Number(rawIndex);
  const count = Math.ceil(upload.size / requestChunkSize);
  const expectedLength = index === count - 1 ? upload.size - index * requestChunkSize : requestChunkSize;
  if (index >= count || body.length !== expectedLength) throw invalidAsset("The upload chunk size or number is invalid.");
  if (index === 0 && !signatureMatches(upload.contentType, body.subarray(0, 8))) throw invalidAsset("The file content does not match its extension.");
  const hash = createHash("sha256").update(body).digest("hex");
  const partFilter = { uploadId: upload._id, index };
  const existingPart = await parts(db).findOne(partFilter);
  if (existingPart) {
    if (existingPart.hash !== hash || existingPart.size !== body.length) throw conflictingAsset("This upload chunk was already used for different content.");
    res.status(204).end();
    return;
  }
  if (index !== (upload.nextChunk ?? 0)) throw conflictingAsset("Upload chunks must be sent in order. Retry the upload from the last confirmed chunk.");
  await runWrite(db, async session => {
    const current = await uploads(db).findOne(filter, { session });
    if (!current || current.removedAt || !current.fileId?.equals(upload.fileId!)) throw missing();
    if (current.state === "attached") return;
    if (!current.expiresAt || current.expiresAt <= new Date()) throw conflictingAsset("This upload expired. Select the file again.");
    const part = await parts(db).findOne(partFilter, { session });
    if (part) {
      if (part.hash !== hash || part.size !== body.length) throw conflictingAsset("This upload chunk was already used for different content.");
      return;
    }
    if (index !== (current.nextChunk ?? 0)) throw conflictingAsset("Upload chunks must be sent in order. Retry the upload from the last confirmed chunk.");
    for (let offset = 0, sequence = index * gridChunksPerRequest; offset < body.length; offset += gridChunkSize, sequence++) {
      const bytes = body.subarray(offset, Math.min(offset + gridChunkSize, body.length));
      await chunks(db).insertOne({ files_id: current.fileId, n: sequence, data: new Binary(bytes) }, { session });
    }
    await parts(db).insertOne({ uploadId: current._id, index, hash, size: body.length }, { session });
    await uploads(db).updateOne(filter, { $set: { nextChunk: index + 1, uploadedBytes: (current.uploadedBytes ?? 0) + body.length } }, { session });
  });
  res.status(204).end();
}, true));

documentRouter.post("/uploads/:id/complete", scoped(async (db, scope, req, res) => {
  const _id = req.params.id as string;
  const filter = { _id, orgId: scope.org._id, owner: scope.userId, key: { $exists: false } };
  const upload = await uploads(db).findOne(filter);
  if (!upload || upload.removedAt) throw missing();
  await loadParent(db, scope, upload.parentType, upload.parentId, true);
  if (upload.state === "attached") { res.json(await currentParent(db, scope, upload)); return; }
  const expectedParts = Math.ceil(upload.size / requestChunkSize);
  if (!upload.fileId || upload.nextChunk !== expectedParts || upload.uploadedBytes !== upload.size) throw conflictingAsset("Upload the complete file before attaching it.");
  await runWrite(db, async session => {
    const current = await uploads(db).findOne(filter, { session });
    if (!current || current.removedAt) throw missing();
    if (current.state === "attached") return;
    if (!current.expiresAt || current.expiresAt <= new Date()) throw conflictingAsset("This upload expired. Select the file again.");
    if (current.nextChunk !== expectedParts || current.uploadedBytes !== current.size || !current.fileId?.equals(upload.fileId!)) throw conflictingAsset("The upload is no longer available. Select the file again.");
    const count = await chunks(db).countDocuments({ files_id: current.fileId }, { session });
    const expectedGridChunks = Math.ceil(current.size / gridChunkSize);
    if (count !== expectedGridChunks) throw conflictingAsset("Some upload chunks are missing. Retry the file upload.");
    await files(db).insertOne({
      _id: current.fileId, length: current.size, chunkSize: gridChunkSize,
      uploadDate: new Date(), filename: current.name, contentType: current.contentType,
      metadata: { uploadId: current._id, orgId: scope.org._id, parentType: current.parentType, parentId: current.parentId },
    }, { session });
    const uploadedAt = new Date().toISOString();
    await modifyParent(db, scope, current, { ...summary(current), uploadedAt }, session);
    await uploads(db).updateOne(filter, { $set: { state: "attached", uploadedAt }, $unset: { expiresAt: "" } }, { session });
    await parts(db).deleteMany({ uploadId: current._id }, { session });
  });
  res.json(await currentParent(db, scope, upload));
}, true));

documentRouter.get("/documents/:id/download", scoped(async (db, scope, req, res) => {
  const upload = await uploads(db).findOne({ _id: req.params.id as string, orgId: scope.org._id, removedAt: { $exists: false } });
  if (!upload) throw missing();
  await loadParent(db, scope, upload.parentType, upload.parentId, false);
  if (upload.key || !upload.fileId) throw new AuthError(409, "LEGACY_DOCUMENT", "This file is still in legacy S3 storage. Its metadata is preserved; migrate it to GridFS before downloading it here.");
  if (upload.state !== "attached") throw missing();
  const file = await files(db).findOne({ _id: upload.fileId, "metadata.uploadId": upload._id, "metadata.orgId": scope.org._id });
  if (!file || file.length !== upload.size) throw missing();
  const rawChunk = req.query.chunk;
  if (typeof rawChunk !== "string" || !/^\d{1,3}$/.test(rawChunk)) throw invalidAsset("Choose a valid download chunk.");
  const index = Number(rawChunk);
  const count = Math.ceil(upload.size / requestChunkSize);
  if (index >= count) throw invalidAsset("Choose a valid download chunk.");
  const start = index * requestChunkSize;
  const length = Math.min(requestChunkSize, upload.size - start);
  const safeName = upload.name.replace(/[^\x20-\x7E]|[\"\\]/g, "_");
  const encodedName = encodeURIComponent(upload.name).replace(/[!'()*]/g, value => "%" + value.charCodeAt(0).toString(16));
  res.set({
    "Content-Type": "application/octet-stream", "Content-Length": String(length),
    "Content-Disposition": `attachment; filename="${safeName}"; filename*=UTF-8''${encodedName}`,
    "X-Document-Chunk-Count": String(count), "X-Document-Chunk-Size": String(requestChunkSize),
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  });
  try { await pipeline(bucket(db).openDownloadStream(upload.fileId, { start, end: start + length }), res); }
  catch (error) {
    console.error("documents.download_failed", { errorType: error instanceof Error ? error.name : "UnknownError" });
    if (!res.destroyed) res.destroy();
  }
}));

documentRouter.delete("/documents/:id", scoped(async (db, scope, req, res) => {
  const filter = { _id: req.params.id as string, orgId: scope.org._id };
  const upload = await runWrite(db, async session => {
    const found = await uploads(db).findOne(filter, { session });
    if (!found) throw missing();
    canWrite(scope, found.parentType);
    if (found.key || !found.fileId) throw new AuthError(409, "LEGACY_DOCUMENT", "This file remains in legacy S3 storage. Its records are preserved and must be migrated before removal here.");
    if (!found.removedAt) {
      if (found.state !== "attached") throw conflictingAsset("Finish or cancel the upload before removing this document.");
      await loadParent(db, scope, found.parentType, found.parentId, true, session);
      await modifyParent(db, scope, found, undefined, session);
      await uploads(db).updateOne(filter, { $set: { removedAt: new Date().toISOString() } }, { session });
    }
    return found;
  });
  await storageTask(async () => {
    await purgeGridFile(db, upload.fileId!);
  });
  await uploads(db).updateOne({ _id: upload._id, removedAt: { $exists: true } }, { $set: { storageCleanedAt: new Date().toISOString() } });
  res.json(await currentParent(db, scope, upload));
}, true));
