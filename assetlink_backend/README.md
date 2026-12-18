# AssetLink API

## Phase 7 setup and manual checks

Use the existing **SyntaxMedia** and **Butterflow Media** workspaces. In the backend's local environment, point `MONGODB_URI` and `MONGODB_DB` to the intended shared database. Run `npm run db:setup` to apply indexes, then start the backend and client with `npm run dev` in their respective folders. Sign in with an existing account. Workspace access follows existing memberships.

1. **Workspace switcher.** With an account that belongs to both organizations, switch between SyntaxMedia and Butterflow Media. Confirm each workspace displays its own records, settings, and notifications.
2. **Settings.** Open Settings as an administrator and verify the displayed values against the workspace's existing settings. Make an unsaved edit, click **Discard**, and confirm the original value returns. With an existing Auditor account, verify Settings is unavailable. A workspace with posted financial history should have its fiscal year and framework locked.
3. **Notifications.** Compare the bell and inbox for each workspace. Check existing read badges, and compare the administrator and Auditor views if both accounts are already available. Workspace activity determines which notifications appear, so an empty inbox is valid.
4. **Fiscal years.** Compare the dashboard and posted schedules across years with existing records. Confirm reports and totals already saved for each workspace remain scoped to that workspace. Generating or exporting a report records activity, so use existing report history for this read-only pass.
5. **Sign-in.** Sign out and confirm there are no demo credentials or demo sign-in options. Verify `/explore` redirects to sign-in.

Saving settings, marking notifications read, and changing preferences write to the shared database. Verify those persistence paths on a separate test database if existing data must stay untouched.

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

## Grants, assessments and documents

Run the updated index setup against each environment before deploying Phase 4.

Documents use a dedicated MongoDB GridFS bucket named `documentFiles` on the existing `MONGODB_URI` and `MONGODB_DB` connection. The browser streams file bytes through the authenticated API; files are not placed in Vercel's temporary filesystem or embedded in ordinary MongoDB documents. No S3 credentials, bucket, or CORS configuration is needed for new uploads.

PDF, JPG, PNG and XLSX files are supported up to 25 MB. Upload and download use sequential 1 MB HTTP chunks so they work within Vercel Function request and response limits. Each upload chunk is committed to GridFS atomically and can be safely retried after a network interruption. Incomplete uploads expire after one hour; the next upload cleans their partial GridFS chunks. Run `npm run db:setup` against each environment after deploying the change so it removes the old intent TTL index and installs the GridFS and upload indexes.

Existing S3 objects and their MongoDB metadata are left in place. This source checkout cannot inspect the deployed Atlas database or bucket, so their count and status still need to be checked in the deployed environment. Legacy records remain visible in asset/grant metadata but the updated app reports that they need migration before download or removal. Keep the old bucket and objects until you inventory and migrate them; do not delete them as part of this deployment. A future migration can stream each legacy object into GridFS, preserve its document metadata, then switch its stored file reference while leaving the original S3 object untouched.

Grant funding is managed on the grant detail page. An asset can belong to one grant at a time. Removing the allocation restores the underlying funding source selected on the asset.
