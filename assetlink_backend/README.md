# AssetLink API

The API runs on Node.js 24 with Express and the native MongoDB driver. Its endpoints are under `/api/v1`.

## Local setup

1. From this folder, run `npm ci`.
2. Copy `.env.example` to `.env` and set the Atlas URI and database for development.
3. Run `npm run db:setup` to create the initial session and token indexes. Run it again to confirm that setup is repeatable.
4. Run `npm run build` and `npm start`. Use `npm run dev` for development.
5. Call `http://127.0.0.1:4000/api/v1/health`. The API returns HTTP 200 when MongoDB responds and HTTP 503 when it is unavailable.

The Next.js application defaults to this local API and forwards `/api/v1/*`.

## Vercel

- Create an Express project with root directory `assetlink_backend` and Node.js 24. Set `MONGODB_URI` and `MONGODB_DB` separately for Preview and Production.
- Choose a function region close to Atlas and allowlist the backend project's outbound addresses in Atlas. Run the index setup command with the intended database and authorized network access before deploying routes that use the indexes.
- In the separate Next.js project rooted at `assetlink_client`, set `ASSETLINK_BACKEND_URL` to the matching backend HTTPS origin before building. Use a stable preview deployment alias or preview domain. Verify that deployment protection permits the frontend rewrite to reach the backend.
- Test the backend health URL directly, then request the same path on the frontend to verify the rewrite. Both responses should be uncached.

## Accounts and organizations

Use a MongoDB replica set or Atlas cluster for the account transactions. Run the updated `npm run db:setup` in each database before deploying Phase 2.

Set `APP_ORIGIN` on the backend to the exact client HTTPS origin for the corresponding environment. Use the stable client preview alias for Preview. Set `RESEND_API_KEY` and `AUTH_EMAIL_FROM` to credentials and a sender authorized in Resend. Verification, reset and invitation links always use the configured client origin.

For local development, start the client at `http://localhost:3000` or set `APP_ORIGIN` to the exact local address in use. Keep preview and production MongoDB databases and credentials separate.

## Asset register

Run the updated `npm run db:setup` against each environment before deploying Phase 3. The register, dashboard and search read the active workspace’s MongoDB assets. Asset creation assigns an ID using the acquisition year.

Preview and import use the nine-column template available in AssetLink. Imports accept up to 100 rows and skip invalid rows. A retry of the same submission returns the original import result.
