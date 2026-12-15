import { MongoClient, type Db } from "mongodb";

const clientOptions = {
  minPoolSize: 0,
  maxPoolSize: 10,
  maxConnecting: 2,
  maxIdleTimeMS: 60_000,
  waitQueueTimeoutMS: 2_000,
  serverSelectionTimeoutMS: 4_000,
  connectTimeoutMS: 4_000,
};

let connection: Promise<MongoClient> | undefined;

function databaseConfig() {
  const uri = process.env.MONGODB_URI?.trim();
  const name = process.env.MONGODB_DB?.trim();
  if (!uri || !name) {
    throw new Error("MONGODB_URI and MONGODB_DB must be configured");
  }
  return { uri, name };
}

export async function getDatabase(): Promise<Db> {
  const { uri, name } = databaseConfig();
  if (!connection) {
    const client = new MongoClient(uri, clientOptions);
    connection = client.connect().catch(async (error: unknown) => {
      // A failed cold start must not poison later requests in this process.
      try {
        await client.close();
      } finally {
        connection = undefined;
      }
      throw error;
    });
  }
  return (await connection).db(name);
}

// Used by the one-shot setup command. Request handlers keep the pool open.
export async function closeDatabase(): Promise<void> {
  if (connection) {
    const client = await connection;
    connection = undefined;
    await client.close();
  }
}
