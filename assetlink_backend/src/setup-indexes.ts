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
  console.info("AssetLink database indexes are ready");
} catch (error) {
  console.error("AssetLink database index setup failed", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
