import { closeDatabase, getDatabase } from "./database.ts";

try {
  const database = await getDatabase();
  for (const name of ["sessions", "authTokens"]) {
    await database.collection(name).createIndexes([
      { key: { tokenDigest: 1 }, name: "token_digest_unique", unique: true },
      { key: { expiresAt: 1 }, name: "expires_at_ttl", expireAfterSeconds: 0 },
    ]);
  }
  console.info("AssetLink database indexes are ready");
} catch (error) {
  console.error("AssetLink database index setup failed", {
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
