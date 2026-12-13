# Advanced Content Delivery & Publishing Platform

A multi-tenant content management and publishing platform: tenant-isolated content with immutable versioning, language variants, an approval workflow, and manual and scheduled publishing.

- `client/`: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- `server/`: NestJS 12 (ESM), TypeScript, Mongoose 9 / MongoDB 8, Swagger/OpenAPI
- `docs/`: requirements, assumptions, architecture, implementation checklist
- `prompts/`: the prompts used to build this project

> **Status:** every required feature in the assignment PDF is implemented and covered by backend tests. Known limitations and the few items left incomplete are listed [below](#known-limitations-and-incomplete-items). The task-by-task status is in [docs/implementation-checklist.md](docs/implementation-checklist.md).

## Prerequisites

- Node.js 24+ and npm 11+
- MongoDB 8 **running as a replica set**. Transactions are required, and the server refuses to start without a replica set. Either:
  - run `docker compose up -d`, which uses the provided `docker-compose.yml` (single-node replica set `rs0` on port 27017), or
  - use an existing replica set (for example `mongod --replSet rs0 --dbpath <dir>`, then `rs.initiate()` once in `mongosh`).

The automated tests do **not** need a local database: they start an in-memory replica set.

## Setup

```bash
npm run install:all
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Then set a real `JWT_SECRET` in `server/.env`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

`.env` files are git-ignored. Only the `.env.example` files, with placeholder values, are committed.

### Environment variables

| Variable | App | Default | Purpose |
|---|---|---|---|
| `MONGODB_URI` | server | none (required) | Replica-set URI, for example `mongodb://127.0.0.1:27017/publishing?replicaSet=rs0` |
| `PORT` | server | `4000` | API port |
| `CORS_ORIGIN` | server | `http://localhost:3000` | Comma-separated browser origins allowed for CORS and the CSRF `Origin` check. `*` is rejected. Open the client at exactly this origin. |
| `JWT_SECRET` | server | none (required) | At least 32 random characters |
| `JWT_EXPIRES_IN` | server | `1h` | JWT and cookie lifetime: `3600`, `30m`, `1h`, `7d` |
| `COOKIE_SECURE` | server | `false` | `true` behind HTTPS; **required** when `NODE_ENV=production`. Also turns on HSTS. |
| `SCHEDULER_INTERVAL_MS` | server | `30000` | How often the scheduled-publishing worker runs; `0` disables it |
| `API_RATE_LIMIT` | server | `300` | Requests per minute per client IP, for every route |
| `LOGIN_RATE_LIMIT` | server | `5` | Login attempts per minute per client IP + email |
| `TRUST_PROXY` | server | `false` | Express `trust proxy`. Use `loopback` when the API is reached only through the local Next.js proxy, so rate limits see real client IPs. |
| `SEED_PASSWORD` | server (seed only) | none | Development-only shared password for the seeded accounts |
| `NODE_ENV` | server | `development` | `production` refuses insecure cookies and the seed script |
| `API_PROXY_TARGET` | client | `http://localhost:4000` | Where Next.js proxies `/api/*`; read at build and start |

## Seed development data and test credentials

```bash
npm --prefix server run seed
```

The seed is for development only. It refuses to run when `NODE_ENV=production`, and re-running it is safe: it upserts the accounts below and resets their passwords to `SEED_PASSWORD`. **Every seeded account uses the `SEED_PASSWORD` value from `server/.env`.** The placeholder in `server/.env.example` is `DevOnly-Passw0rd!`, a demo value only.

The seed creates two tenants, each with every required role:

| Role | Acme Media (`acme`) | Globex News (`globex`) |
|---|---|---|
| Super Admin (platform-wide, switches tenants) | `superadmin@platform.test` | (same account) |
| Tenant Admin | `admin@acme.test` | `admin@globex.test` |
| Editor | `editor@acme.test` | `editor@globex.test` |
| Second editor (shows the self-approval rule) | `editor2@acme.test` | `editor2@globex.test` |
| Reviewer | `reviewer@acme.test` | `reviewer@globex.test` |
| Publisher | `publisher@acme.test` | `publisher@globex.test` |

## Run

Development, with watch mode:

```bash
npm run dev:server   # API on http://localhost:4000/api
npm run dev:client   # app on http://localhost:3000, Swagger UI on http://localhost:3000/api/docs
```

Production build and start:

```bash
npm run build
npm --prefix server run start:prod
npm --prefix client run start
```

Health checks: `GET /api/health` (liveness) and `GET /api/health/ready` (database reachable and transactions supported).

## API documentation

The NestJS server serves Swagger UI at **`/api/docs`** and the raw OpenAPI JSON at **`/api/docs-json`**.

**Open it through the client origin, http://localhost:3000/api/docs**, which the Next.js proxy forwards to the API. On the API's own origin (http://localhost:4000/api/docs) the docs are readable, but "Try it out" POST requests are refused with `403` by the CSRF Origin check, because `http://localhost:4000` is not in `CORS_ORIGIN`.

To call protected endpoints:

1. Click **Authorize**, enter `1` for **csrf** (`X-CSRF-Protection`) and apply it. Leave the cookie field empty.
2. Run `POST /api/auth/login` with a seeded account. The response sets the httpOnly `access_token` cookie, which the browser sends with later calls.
3. As Super Admin, fill the `X-Tenant-Id` header on tenant-scoped routes; tenant IDs come from `GET /api/tenants`. Tenant users need no header.

Main endpoints:

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me` |
| Tenants and users | `GET/POST /tenants`, `PATCH /tenants/:id` (Super Admin); `GET /tenant`, `PATCH /tenant/settings`, `GET /roles`, `PUT /roles/:role/permissions`, `GET/POST /users`, `PATCH /users/:id/role` |
| Content | `GET/POST /contents`, `GET/PATCH/DELETE /contents/:id`, `POST /contents/:id/translations` |
| Versions and review | `GET /contents/:id/versions[/:versionId]`, `POST …/versions/:versionId/{restore,submit,approve,reject,revoke}`, `GET /reviews/queue` |
| Publishing | `POST /contents/:id/publish`, `POST /contents/:id/unpublish`, `GET/POST /contents/:id/schedules`, `GET /schedules`, `POST /schedules/:id/cancel`, `GET /contents/:id/publication-history`, `GET /publication-history` |
| Dashboard and audit | `GET /dashboard/stats`, `GET /audit-logs` |

## Implemented features

- **Multi-tenancy and isolation:** every tenant-scoped query filters by the tenant that the backend derives. A tenant user's tenant always comes from their user record. A Super Admin selects a tenant with `X-Tenant-Id`, which is validated on every request. Another tenant's records return `404`, and a tenant user sending another tenant's ID gets `403`.
- **Authentication:** email and password login. The JWT is only in an **httpOnly** `SameSite=Lax` cookie, never in a response body or `localStorage`. Passwords are hashed with bcrypt. Logout revokes every token for that user (`tokenVersion`). CSRF protection uses a custom header plus an Origin allowlist.
- **Roles and permissions:** Super Admin, Tenant Admin, Editor, Reviewer and Publisher. Each tenant has its own role-to-permission map, editable on the Settings screen. Guards and services enforce permissions on every request.
- **Content management:** create, view, edit, search, filter (status, language, type, category, live), sort, paginate and soft-delete. Slugs are unique per tenant and language.
- **Immutable versioning:** every meaningful edit creates a new version (number, snapshot, author, timestamp). Versions cannot be updated or deleted; model hooks enforce this too. Restore creates a new version, and editing published content never changes the live version.
- **Localization:** language variants share a translation group. Each language has its own versions, approval, schedule and publication state, and the list, dashboard and queue filter by language.
- **Approval workflow:** an editor submits a specific version, and a reviewer approves it (optional comment) or rejects it (reason required). The reviewer, decision, comment and timestamp are recorded. Self-approval is blocked by default, for Super Admins too, and is configurable per tenant. Approvals can be revoked with a reason.
- **Publishing:** manual publish and unpublish, plus **scheduled publishing** of an exact approved version at a future time. A background worker built on `@nestjs/schedule` runs inside the API process, with no Redis or external queue.
  - **Before publishing,** the worker revalidates approval, the version's state, deletion and whether a newer version is live. Ineligible schedules become `skipped`, with a recorded reason.
  - **Duplicate runs** cannot publish twice: the claim is atomic, the publish is a conditional single-document update, and history and audit are written only by the winner.
  - **Schedules** can be cancelled. Publication history records `published`, `unpublished`, `scheduled`, `schedule_cancelled` and `schedule_skipped`.
- **Dashboard:** per-tenant counts of drafts, pending approval, approved, scheduled, published, rejected, live and pending schedules, with a language filter.
- **Audit logging:** every required action is audited in the **same MongoDB transaction** as its state change: content changes, restore, submit, approve, reject, revoke, schedule, cancel, skip, publish, unpublish, and user, role, permission and settings changes. `GET /audit-logs` is available with `audit.read`.
- **Security hardening:**
  - `helmet` headers and baseline headers on the Next.js app.
  - Rate limiting on the whole API and a stricter per-account limit on login.
  - A CORS allowlist; `*` is rejected.
  - DTO validation that rejects unknown fields.
  - A 256 KB body limit.
  - A global exception filter that never leaks stack traces.
  - Capped pagination and indexed tenant-scoped queries.
- **Frontend screens:** login; dashboard; content list; create and edit (with language selection); content detail with variants, version history, restore, submit, publish, schedule, cancel, unpublish and revoke; approval queue; publishing (schedules and history); tenants (Super Admin); users and roles; settings.
  - Actions and navigation are role-aware, and every screen has loading, empty, validation and error states.

## Architecture and key decisions

Each backend domain is its own NestJS module: auth, tenants, users, content (and versions), reviews, publishing (including the scheduler worker), dashboard and audit. Controllers stay thin and business rules live in services. Global guards run in this order: rate limit → JWT → tenant context → permissions. Full details are in [docs/architecture.md](docs/architecture.md).

- **One `Content` document per language variant,** linked by `translationGroupId`. Its `status` is derived from the latest version. The live pointer (`publishedVersionId`) is separate, so a variant can be live while a newer draft exists.
- **Transactions:** every business state change commits in one MongoDB transaction together with its audit and history records. This is why a replica set is required. The writes outside a transaction are listed, with their fallbacks, in architecture §7.
- **Concurrency:** state transitions use conditional `findOneAndUpdate` calls on the expected state (`409` on mismatch), unique indexes guard slugs and open schedules, and publishing is idempotent through one shared `publishVersion()` path.

### Assumptions

The PDF leaves several points open. Our decisions are recorded in [docs/assumption-and-clarifications.md](docs/assumption-and-clarifications.md) (A-1 … A-26 plus "Other decisions"). These are **our assumptions, not PDF requirements**. The most important ones:

- **A-1/A-2:** content status is derived from the latest version, and the live version is tracked separately.
- **A-5:** self-approval is blocked for both the author and the submitter.
- **A-6:** revoked approvals are skipped by the scheduler, never auto-cancelled.
- **A-8:** a scheduled publish happens only if the version is still approved, the content is not deleted and the version is newer than the live one.
- **A-9:** deletion is soft and blocked while content is live or scheduled.
- **A-12:** each tenant enables a set of languages (default English and Portuguese).
- **A-18:** dashboard counts language variants.
- **A-22:** authentication uses an httpOnly cookie.
- **A-26:** each variant has at most one open schedule.
- **Rate limits and trusted proxy:** see "Other decisions" in the assumptions document.

## Build and test

```bash
npm run build   # server and client production builds
npm run lint    # oxlint (server) and eslint (client)
npm test        # server unit and e2e tests (Vitest, supertest, in-memory MongoDB replica set)
```

The end-to-end tests boot the real `AppModule`, with real transactions. They cover:

- authentication, rate limiting, CSRF, CORS, security headers and error sanitization;
- tenant isolation and tenant switching, RBAC and configurable permissions;
- content CRUD, validation and duplicate slugs;
- version immutability, restore, and published content staying unchanged when a draft is edited;
- independent language variants;
- approval and rejection permissions, self-approval prevention and rejection reasons;
- only-approved publishing and concurrent publishing;
- scheduling validation, worker revalidation (revoked or already published), cancellation, duplicate worker runs, stale-claim recovery, unpublish and the dashboard.

The frontend has no automated tests; it is checked by type-check, lint, production build and a manual walkthrough with the seeded accounts.

## Known limitations and incomplete items

- **Audit log viewer:** there is no UI for it. It is an optional extra (A-19), so only the `GET /audit-logs` API exists. Audit **recording** is complete.
- **Rate-limit counters** are in memory, per API process. Running several API instances would need a shared store, and the per-IP API limit needs `TRUST_PROXY` set correctly behind a proxy.
- **The scheduler** runs inside the API process. Several processes are safe (atomic claims, idempotent publish), but each one polls. A schedule is published within about `SCHEDULER_INTERVAL_MS` of its due time, not to the second.
- **Search** is a case-insensitive substring match on title and slug within the tenant, not a full-text index.
- **Permission changes** take effect on the server on the next request, but the signed-in user's navigation updates only after a reload.
- **No public, anonymous content-delivery API**, no password reset and no user deactivation: the PDF does not require them.
- **No frontend automated tests** (see above).
- **Mobile check not finished (incomplete):** the layout is responsive (wrapping toolbars, horizontally scrollable tables), but only the login, users and tenant screens were checked at phone width. The content, approval, publishing, dashboard and settings screens have not been checked on mobile (checklist FE-T14).
