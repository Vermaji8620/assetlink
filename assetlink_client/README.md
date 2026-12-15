# AssetLink — Fixed Asset Management & Compliance

AssetLink helps government agencies and nonprofits manage capital assets across their lifecycle: a central fixed asset register, depreciation (straight-line, declining balance, units of production), GASB 34 modified-approach infrastructure, grant-funded asset restrictions, dispositions, and capital asset disclosures for financial statements.

This repository is the **frontend application**, running against an in-browser mock service layer. The product UI uses production language throughout; this README is the place that notes the dataset is fictional and calculations are simplified (full-month convention) rather than a certified accounting engine. Generated reports are marked *Unaudited*.

> Case study context (company level, not customer metrics): Columbus, Ohio govtech startup · $1.1M pre-seed · 7-person team · 30 government and nonprofit customers · 8 months of development collaboration · external auditors accepted AssetLink-generated capital asset disclosures at 100% of customer sites (as reported in the case study). The production product uses React, Node.js, PostgreSQL, WeasyPrint (PDF) and AWS; this prototype uses mock services in their place.

## Technology stack (current majors)

- **Next.js 16** (App Router, Turbopack) · **React 19.3** · **TypeScript 7**
- **Tailwind CSS 4** — design tokens live as CSS variables (`src/app/globals.css`) mapped in `tailwind.config.ts`, so every color flips between light and dark themes
- **Motion 15** (`motion/react`) — page transitions, staggered reveals, KPI count-ups, sliding nav indicator; honors *prefers-reduced-motion*
- **Recharts 3** with a theme-aware palette · **TanStack Table 9** (explicit `tableFeatures`: sorting, pagination, row selection, column visibility)
- **React Hook Form 7** + **Zod 4** via `@hookform/resolvers` 7
- **jsPDF 4** + **jspdf-autotable 5** for downloadable PDFs; native CSV export
- **Custom icon set** (`src/components/icons`) — 108 hand-drawn duotone icons on a 24px grid; no third-party icon library
- Inter, self-hosted via `@fontsource-variable/inter`

## Design system

- **Asset skyline:** a layered custom illustration (distant skyline, sun by day / moon and stars by night, drifting clouds, birds) of a public asset portfolio — city hall, administration tower, suspension bridge, water tower, fire station, park and wind turbine — with asset-register ID tags pinned to structures, on a blueprint grid. Used on sign-in, the dashboard banner, module page-header banners (each shows a matching crop: bridge for Infrastructure, park for Grants, fire station for Dispositions…), onboarding and system pages. Animated traffic, river, lit windows and turbine; static when reduced motion is on. `src/components/brand/AssetSkyline.tsx`.
- **Workspace background:** soft gradient orbs with outline shapes (rings, hexagons, rotated squares, plus marks, dot grids, striped pill, wave) that drift slowly; kept out of title areas. `src/components/brand/GeometricBackdrop.tsx`.
- **Logo:** an "A" whose crossbar is a chain link (Asset + Link) on a royal-blue gradient tile — `LogoMark` in `src/components/layout/PageHeader.tsx`; animated stroke-draw on sign-in; reproduced in the favicon (`src/app/icon.svg`) and PDF headers.
- **Themes:** Light, Dark and System (follows the OS). Switch from the header (sun/moon icon), the sign-in screen, or Profile → Display preferences. The choice is applied before first paint (no flash) and persisted.
- **Legibility:** all text meets WCAG AA contrast (4.5:1, 3:1 for large text) in both themes — verified with an automated audit across the main screens. Minimum UI text size is 12px.
- **Motion:** subtle and purposeful — 350–500ms ease-out transitions; disabled automatically for users who prefer reduced motion (and via Profile → Reduce motion).

## Getting started

Requires Node.js 20.9+ (tested on Node 22).

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build:

```bash
npm run build
npm start
```

Type-check only: `npm run typecheck`


## Sign-in credentials

| Email | Password | Role |
|---|---|---|
| `finance@assetlink.app` | `AssetLink@2026` | Sarah Mitchell — Finance Director |

- **Explore AssetLink** on the sign-in page signs in with one click.
- `/explore` lets you sign in with any of the five roles.
- Other seeded users (e.g. `e.carter@assetlink.app`, `m.roberts@assetlink.app`) also use `AssetLink@2026`.
- Preview roles at any time from the account menu (top right) → **View as role**.

## Routes

**Public / authentication**

| Route | Page |
|---|---|
| `/sign-in` | Sign In (split screen, demo login) |
| `/sign-up` | Create Account |
| `/verify-email` | Email Verification (simulated) |
| `/onboarding` | 4-step Organization Setup |
| `/forgot-password`, `/reset-password` | Password reset (simulated — no email sent) |
| `/explore` | Sign in with a specific role |
| `/session-expired`, `/access-denied` | System pages |

**Protected application**

| Route | Page |
|---|---|
| `/dashboard` | Overview Dashboard |
| `/assets` | Asset Register |
| `/assets/new` | Add New Asset |
| `/assets/[id]` | Asset Details |
| `/assets/[id]/edit` | Edit Asset |
| `/infrastructure`, `/infrastructure/[id]` | Infrastructure Assets & modified approach detail |
| `/depreciation` | Depreciation Management (run wizard + calculator) |
| `/depreciation/schedules` | Depreciation Schedules & run history |
| `/grants`, `/grants/[id]` | Grant Management & Grant Details |
| `/dispositions` | Asset Dispositions |
| `/reports` | Financial Reports (`?report=<key>` deep links) |
| `/compliance` | Compliance Center |
| `/audit` | Audit Trail |
| `/notifications` | Notifications |
| `/users` | User Management (admin roles) |
| `/settings` | Organization, accounting, notification and demo settings |
| `/profile` | User Profile |

Unknown routes render a 404 page; unknown record IDs render an in-app "not found" state.

## Project structure

```
src/
  app/                 Next.js routes (thin wrappers around feature pages)
    (auth)/            public & auth routes
    (app)/             protected routes + shell layout (route guard)
  components/
    ui/                Button, Card, Badge, Field/Input/Select, Tabs, Modal, Drawer,
                       ConfirmDialog, Dropdown, EmptyState, Alert, Progress…
    layout/            AppShell (sidebar, header, Ctrl/Cmd+K search, help), PageHeader, StatCard
    brand/             AssetSkyline illustration + blueprint grid
    icons/             custom duotone icon set (108 icons)
    motion/            Motion helpers: PageTransition, Stagger/Reveal, AnimatedNumber
    charts/            Recharts components with a theme-aware blue/sky/grey palette
    tables/            DataTable (TanStack: sort, paginate, select, column visibility)
    forms/             FileDrop (simulated uploads)
    feedback/          Toasts, status badges
  features/            one folder per module (auth, onboarding, dashboard, assets,
                       infrastructure, depreciation, grants, dispositions, reports,
                       compliance, audit, notifications, users, settings, system)
  context/Theme.tsx    light/dark/system theme + no-flash init script
  context/AppStore.tsx application state, persistence, all mutations + audit generation
  services/mockApi.ts  simulated async request layer
  lib/                 depreciation engine, analytics, permissions, ID generation
  data/seed.ts         relational demonstration dataset
  hooks/               derived metrics, unsaved-changes guard
  types/               TypeScript business entities
  utils/               formatting, CSV/PDF export
```

## Key workflows

1. **Authentication** — Sign In → Dashboard → Profile → Sign Out.
2. **Asset registration** — Dashboard → Add Asset → complete form (live depreciation preview) → Register → Asset Details → appears in the Asset Register; dashboard totals update.
3. **Depreciation** — Asset Details → *Run depreciation* (pending alert) → 6-step wizard (period, scope, review, validation, confirm, results) → schedule and financial summary update.
4. **Infrastructure** — Infrastructure Assets → Riverside Bridge → Add Assessment → modified-approach eligibility review, assessed-vs-target chart, assessment history. Scores below target create compliance items and notifications.
5. **Grants** — Create Grant → Associate Asset (validated against cost and unallocated balance) → Add Restriction → Grant-Funded Asset report.
6. **Disposition** — Asset → Initiate Disposition (grant-restriction warning + acknowledgement) → financial preview with gain/loss → Approve → Complete → asset kept in the Disposed history tab.
7. **Reporting** — Reports → Capital Asset Note Disclosures → choose fiscal year/period/filters → Generate → Preview → Download PDF / Export CSV / Print.
8. **Compliance** — Compliance Center → open item → Inspect asset → add review note → Mark as reviewed.
9. **Audit** — Audit Trail → filter → open entry → previous vs. updated values.
10. **Administration** — User Management → Invite User → assign role → switch demo role (e.g. Auditor: read-only, admin navigation hidden, `/users` shows Access Denied).

Also: organization switching (City of Brookfield — GASB 34, calendar FY; Lakeview Community Services — FASB ASC 360, July FY), fiscal-year switching, Ctrl/Cmd + K global search, CSV import with row validation, and "Reset demonstration data" in Settings.

## Mock data & persistence

- Two fictional organizations, 9 users across 5 roles, 7 departments, 66 government assets (12 infrastructure, 4 under the modified approach, 3 disposed) plus 14 nonprofit assets, 9 grants, 11 condition assessments, 12+ monthly depreciation runs, 12 compliance items, 24+ audit records, notifications.
- **Accumulated depreciation and net book value are never stored.** They are derived from cost, salvage, life, method, in-service date and the last posted period by `lib/depreciation.ts`. Dashboard KPIs, charts, register totals, depreciation tables and every report come from the same functions, so they reconcile (e.g. the capital asset note's "Capital assets, net" equals the register's net book value).
- The KPI figures in the original brief were illustrative targets; the interface shows values derived from the seeded records instead of hard-coded numbers.
- State is saved to `localStorage` (`assetlink:v1`) and survives refreshes. "Remember me" off keeps the session for the browser tab only.
- Every mutation writes an audit entry; relevant ones also create notifications (respecting notification preferences).

Depreciation conventions (illustrative): full-month convention from the in-service month; declining balance switches to straight-line when greater; units of production uses recorded usage; carrying value never falls below salvage value.

## Prototype limitations

- No backend, database, real authentication, email or file storage. Uploaded files are recorded by name/size only and stay in the browser.
- Role permissions are frontend checks for demonstration — **not security enforcement**.
- Compliance indicators and modified-approach eligibility are illustrative, not authoritative determinations; the prototype does not guarantee compliance with GASB or FASB standards.
- The audit trail is a demonstration activity history in local storage, not an immutable audit log.
- PDFs are generated client-side with jsPDF (production uses server-side WeasyPrint).

## Future backend integration points

| Frontend | Replace with |
|---|---|
| `services/mockApi.ts` `request()` | `fetch` wrapper with auth headers, error mapping (`ApiError`) |
| `AppStore` auth actions (`signIn`, `register`, `verifyEmail`, `resetPassword`) | `POST /auth/*`, session cookies / tokens, real email |
| Asset actions (`saveAsset`, documents) | `GET/POST/PATCH /assets`, `POST /assets/:id/documents` (S3 pre-signed uploads) |
| `runDepreciation`, `previewDepreciation` | `POST /depreciation/runs` (server-side engine in Node/PostgreSQL) |
| `addAssessment` | `POST /infrastructure/:id/assessments` |
| Grant actions | `/grants`, `/grants/:id/assets`, `/grants/:id/restrictions` |
| `createDisposition`, `transitionDisposition` | `/dispositions` with server-enforced approval workflow |
| `features/reports/builders.ts` | `/reports/:key?fy=&period=…` returning JSON + server PDF (WeasyPrint) |
| Compliance, audit, notifications, users, settings actions | corresponding REST resources; audit written server-side |

Because pages only call `useApp().actions` and derived selectors, swapping the store's internals for API calls (e.g. with React Query) does not require redesigning the UI.
