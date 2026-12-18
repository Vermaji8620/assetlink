import { closeDatabase, getDatabase } from "./database.ts";

try {
  const database = await getDatabase();
  for (const name of ["sessions", "authTokens"]) {
    await database.collection(name).createIndexes([
      { key: { tokenDigest: 1 }, name: "token_digest_unique", unique: true },
      { key: { expiresAt: 1 }, name: "expires_at_ttl", expireAfterSeconds: 0 },
    ]);
  }
  await database.collection("users").createIndex({ email: 1 }, { unique: true, name: "email_unique" });
  await database.collection("memberships").createIndexes([
    { key: { orgId: 1, email: 1 }, name: "workspace_email_unique", unique: true },
    { key: { userId: 1, status: 1 }, name: "user_memberships" },
  ]);
  await database.collection("sessions").createIndex({ userId: 1 }, { name: "user_sessions" });
  await database.collection("authRateLimits").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "expires_at_ttl" });
  await database.collection("assets").createIndexes([
    { key: { orgId: 1, id: 1 }, name: "workspace_asset_id", unique: true },
    { key: { orgId: 1, _id: 1 }, name: "workspace_asset_cursor" },
    { key: { orgId: 1, department: 1 }, name: "workspace_asset_department" },
  ]);
  await database.collection("assetEvents").createIndex({ orgId: 1, timestamp: -1 }, { name: "workspace_asset_activity" });
  await database.collection("assetEvents").createIndex({ orgId: 1, _id: -1 });
  await database.collection("generatedReports").createIndex({ orgId: 1, _id: -1 });
  await database.collection("assetEvents").createIndex({ orgId: 1, timestamp: -1, _id: -1 });
  await database.collection("generatedReports").createIndex({ orgId: 1, generatedAt: -1, _id: -1 });
  await database.collection("grants").createIndex({ orgId: 1, id: 1 }, { name: "workspace_grant_id", unique: true });
  await database.collection("depreciationRuns").createIndex({ orgId: 1, runAt: -1 });
  await database.collection("dispositions").createIndex({ orgId: 1, createdAt: -1 });
  await database.collection("infrastructureAssessments").createIndex({ orgId: 1, assetId: 1, date: -1, recordedAt: -1 }, { name: "workspace_asset_assessment" });
  await database.collection("infrastructureIssues").createIndex({ orgId: 1 }, { name: "workspace_infrastructure_issues" });
  const uploadCollections = await database.listCollections({ name: "documentUploads" }).toArray();
  if (uploadCollections.length) {
    const uploadIndexes = await database.collection("documentUploads").listIndexes().toArray();
    if (uploadIndexes.some(index => index.name === "pending_upload_expiration")) {
      await database.collection("documentUploads").dropIndex("pending_upload_expiration");
    }
  }
  await database.collection("documentUploads").createIndex({ expiresAt: 1, state: 1 }, { name: "pending_upload_cleanup" });
  await database.collection("documentFiles.files").createIndex(
    { "metadata.uploadId": 1 },
    { name: "gridfs_upload_id_unique", unique: true, partialFilterExpression: { "metadata.uploadId": { $exists: true } } },
  );
  await database.collection("documentFiles.files").createIndex(
    { filename: 1, uploadDate: 1 }, { name: "filename_1_uploadDate_1" },
  );
  await database.collection("documentFiles.chunks").createIndex({ files_id: 1, n: 1 }, { name: "files_id_1_n_1", unique: true });
  await database.collection("documentUploadParts").createIndex(
    { uploadId: 1, index: 1 }, { name: "upload_part_unique", unique: true },
  );
  console.info("AssetLink database indexes are ready");
} catch (error) {
  console.error("AssetLink database index setup failed", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
