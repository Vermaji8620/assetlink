import { randomUUID } from "node:crypto";
import express, { type ErrorRequestHandler } from "express";
import { assetRouter } from "./asset-routes.ts";
import { financeRouter } from "./finance-routes.ts";
import { reviewRouter } from "./review-routes.ts";
import { workspaceRouter } from "./workspace-routes.ts";
import { documentRouter } from "./document-routes.ts";
import { grantRouter } from "./grant-routes.ts";
import { infrastructureRouter } from "./infrastructure-routes.ts";
import { authRouter } from "./auth-routes.ts";
import { AuthError } from "./auth-security.ts";
import { getDatabase } from "./database.ts";

const app = express();
app.disable("x-powered-by");

app.use("/api/v1", (_request, response, next) => {
  response.locals.requestId = randomUUID();
  response.set({
    "Cache-Control": "no-store",
    "X-Request-Id": response.locals.requestId,
  });
  next();
});

app.get("/api/v1/health", async (_request, response) => {
  const started = performance.now();
  try {
    const database = await getDatabase();
    await database.command({ ping: 1 }, { timeoutMS: 2_000 });
    response.status(200).json({ status: "ok" });
  } catch (error) {
    console.error("health.database_unavailable", {
      requestId: response.locals.requestId,
      durationMs: Math.round(performance.now() - started),
      errorType: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(503).json({ status: "unavailable" });
  }
});

app.use("/api/v1", assetRouter, grantRouter, infrastructureRouter, documentRouter, financeRouter, reviewRouter, workspaceRouter);
app.use("/api/v1", express.json({ limit: "16kb" }), authRouter);

app.use("/api/v1", (_request, response) => {
  response.status(404).json({
    error: { code: "NOT_FOUND", message: "API route not found" },
    requestId: response.locals.requestId,
  });
});

const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof AuthError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message }, requestId: response.locals.requestId });
    return;
  }
  if (error?.type === "entity.parse.failed" || error?.type === "entity.too.large") {
    response.status(error.status).json({ error: { code: "INVALID_BODY", message: "Send a valid JSON request within the size limit." }, requestId: response.locals.requestId });
    return;
  }
  if (error instanceof Error && ["MongoServerSelectionError", "MongoNetworkError", "MongoWaitQueueTimeoutError", "MongoOperationTimeoutError"].includes(error.name)) {
    response.status(503).json({ error: { code: "DATABASE_UNAVAILABLE", message: "The database is temporarily unavailable." }, requestId: response.locals.requestId });
    return;
  }
  console.error("api.unexpected_error", {
    requestId: response.locals.requestId,
    errorType: error instanceof Error ? error.name : "UnknownError",
  });
  response.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "An unexpected error occurred" },
    requestId: response.locals.requestId,
  });
};

app.use(handleError);

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT ?? 4000);
  app.listen(port, "127.0.0.1", (error?: Error) => {
    if (error) {
      console.error("AssetLink API could not start", { port, errorType: error.name });
      process.exitCode = 1;
      return;
    }
    console.info(`AssetLink API listening on http://127.0.0.1:${port}`);
  });
}

export default app;
