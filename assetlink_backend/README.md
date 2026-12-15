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
