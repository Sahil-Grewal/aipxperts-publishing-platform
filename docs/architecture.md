# Architecture

This is the final architecture for the platform. It implements [assignment-requirements.md](assignment-requirements.md), using the decisions in [assumption-and-clarifications.md](assumption-and-clarifications.md). The design aims to be secure and correct, and small enough to build in 3–4 hours.

## 1. Project structure

```
/
├── agents.md
├── README.md                      # setup, env vars, run commands, credentials, assumptions summary, status (SUB-2..6)
├── package.json                   # root convenience scripts only (no dependencies)
├── docker-compose.yml             # optional: single-node MongoDB replica set for reviewers without one
├── docs/                          # requirements, checklist, assumptions, architecture
├── prompts/                       # prompt log
├── reviews/                       # code/design review notes
├── server/                        # NestJS + TypeScript
│   ├── .env.example
│   ├── src/
│   │   ├── main.ts                # global prefix /api, ValidationPipe, cookie-parser, CORS, CSRF origin check, Swagger at /api/docs
│   │   ├── app.module.ts
│   │   ├── config/                # typed env config + validation (Node `process.loadEnvFile`, no extra dependency)
│   │   ├── database/              # Mongoose connection, replica-set check, runInTransaction helper
│   │   ├── health/                # GET /api/health, GET /api/health/ready
│   │   ├── common/
│   │   │   ├── constants/         # roles, permission catalog + defaults, languages, statuses
│   │   │   ├── decorators/        # @Public, @SuperAdminOnly, @TenantScoped, @RequirePermissions, @Ctx
│   │   │   ├── guards/            # JwtAuthGuard, TenantContextGuard, PermissionsGuard
│   │   │   ├── middleware/        # CSRF origin/header check
│   │   │   ├── pipes/             # ParseObjectIdPipe
│   │   │   └── types/             # RequestContext
│   │   ├── auth/                  # login, logout, /me, cookie + JWT handling
│   │   ├── tenants/               # Super Admin tenant mgmt; tenant settings
│   │   ├── users/                 # members, roles & permission map
│   │   ├── content/               # content variants, versions, restore, translations
│   │   ├── reviews/               # submit, approve, reject, revoke, queue
│   │   ├── publishing/            # publish/unpublish, schedules, scheduler worker, history
│   │   ├── audit/                 # AuditService + read endpoint
│   │   ├── dashboard/             # stats aggregation
│   │   └── seed/                  # seed-data.ts (idempotent, reused by tests) + seed.ts (`npm run seed`, plain Mongoose)
│   └── test/                      # Vitest + supertest e2e against MongoMemoryReplSet
└── client/                        # Next.js (App Router) + TypeScript + Tailwind
    ├── .env.example               # API_PROXY_TARGET (server-side only)
    ├── next.config.ts             # rewrites /api/* → API_PROXY_TARGET (same-origin cookies)
    └── src/
        ├── lib/api.ts             # typed fetch client: same-origin /api, credentials, CSRF header, X-Tenant-Id for Super Admin, 401 → login
        ├── lib/auth-context.tsx   # session (from /auth/me), permissions, selected tenant
        ├── components/            # layout/nav, TenantSwitcher, tables, forms, state components
        └── app/
            ├── login/
            ├── tenants/           # Super Admin only (screen 2)
            ├── dashboard/         # screen 3
            ├── content/           # list (4), new (4)
            ├── content/[id]/      # editor (4), versions (5), publishing (7), translations
            ├── reviews/           # approval queue (6)
            ├── publishing/        # tenant-wide schedules + publication history (7)
            ├── users/             # members & role permissions (8)
            └── audit/             # OPTIONAL read-only audit table, deferred first
```

## 2. Backend modules

| Module | Responsibility | Depends on |
|---|---|---|
| `AuthModule` | `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`; JWT in an httpOnly cookie | Users |
| `TenantsModule` | Super Admin tenant create/list/rename; tenant settings (`allowSelfApproval`, `enabledLanguages`) | Audit |
| `UsersModule` | Tenant members: create and change role; role-permission map read/update | Audit |
| `ContentModule` | Content variants CRUD, search/filter/paginate, versions, restore, translations, status recomputation | Audit |
| `ReviewsModule` | Submit, approve, reject, revoke; approval queue | Content, Tenants, Audit |
| `PublishingModule` | Publish, unpublish, schedule, cancel; scheduler worker; publication history | Content, Audit |
| `AuditModule` | `AuditService.record(session, …)` (global, mandatory), `GET /audit-logs` | — |
| `DashboardModule` | Status counts per tenant | Content |
| `DatabaseModule` | Mongoose connection, startup replica-set check, `runInTransaction()` | — |
| `HealthModule` | `GET /health` (liveness), `GET /health/ready` (DB ping + transaction support) | Database |

Modules talk to each other through exported services. The guards in `common/` are registered once, globally or per controller. Controllers stay thin: they parse DTOs and call one service method. Services hold all business rules, take a `RequestContext`, and include `tenantId` in every query.

## 3. MongoDB models and indexes

All tenant-owned collections carry `tenantId: ObjectId` (required) and `timestamps: true`.

### Tenant
`name`, `slug` (unique), `settings: { allowSelfApproval: boolean = false, enabledLanguages: string[] = ['en','pt'] }`, `rolePermissions: { tenant_admin: string[], editor: string[], reviewer: string[], publisher: string[] }`.
- Indexes: `{ slug: 1 }` unique.

### User
`email` (lowercased), `passwordHash` (`select: false`), `name`, `tokenVersion: number = 0` (incremented on logout), `isSuperAdmin: boolean`, `tenantId: ObjectId | null`, `role: 'tenant_admin'|'editor'|'reviewer'|'publisher' | null`.
- Schema validation: a Super Admin has `tenantId = null` and `role = null`; any other user has both set.
- Indexes: `{ email: 1 }` unique, `{ tenantId: 1, role: 1 }`.

### Content (one language variant)
`tenantId`, `translationGroupId: ObjectId`, `language`, the working-copy fields mirroring the latest version (`title`, `slug`, `body`, `contentType`, `category`), `createdBy`, `status` (derived), `latestVersionNumber`, `latestVersionId`, `publishedVersionId | null`, `publishedVersionNumber | null`, `publishedAt | null`, `deletedAt | null`, `deletedBy | null`.
- `{ tenantId, language, slug }` unique, partial on `deletedAt: null` (CNT-4).
- `{ tenantId, translationGroupId, language }` unique, partial on `deletedAt: null` (one variant per language).
- `{ tenantId, status, language, updatedAt: -1 }` for lists and filters.

### ContentVersion
`tenantId`, `contentId`, `versionNumber`, `snapshot: { title, slug, body, contentType, category }`, `authorId`, `restoredFromVersionNumber | null`, `createdAt`.

Workflow fields: `state: draft|in_review|approved|rejected|revoked`, `submittedBy`, `submittedAt`, `review: { reviewerId, decision: 'approved'|'rejected', reason, decidedAt }`, `revocation: { revokedBy, reason, revokedAt }`.
- `contentId`, `versionNumber`, `snapshot`, `authorId` and `restoredFromVersionNumber` are declared `immutable: true`. There are no update or delete endpoints for versions, and schema `pre` hooks reject `deleteOne`, `deleteMany`, `findOneAndDelete` and replace operations, and reject `updateOne`/`updateMany`/`findOneAndUpdate` calls that touch an immutable path (including dotted paths such as `snapshot.title`, which `immutable: true` alone does not block). Only `state`, `submittedBy`, `submittedAt` and `review` change, via conditional state transitions.
- Indexes: `{ contentId, versionNumber }` unique; `{ tenantId, state, submittedAt }` for the approval queue.

### Schedule
`tenantId`, `contentId`, `versionId`, `versionNumber`, `language`, `scheduledAt` (UTC), `status: pending|processing|published|skipped|cancelled`, `createdBy`, `cancelledBy`, `cancelledAt`, `claimedAt`, `processedAt`, `skipReason`.
- `{ status, scheduledAt }` for the worker scan.
- `{ contentId }` unique, partial on `status ∈ {pending, processing}` (A-26), so a variant has at most one open schedule.
- `{ tenantId, status, scheduledAt }` for lists.

### PublicationHistory (append-only)
`tenantId`, `contentId`, `versionId`, `versionNumber`, `language`, `action: published|unpublished|scheduled|schedule_cancelled|schedule_skipped`, `source: manual|scheduler`, `actorId | null` (null means the worker), `scheduleId | null`, `reason | null`, `createdAt`.
- Indexes: `{ tenantId, contentId, createdAt: -1 }`, `{ tenantId, createdAt: -1 }`.

### AuditLog (append-only)
`tenantId`, `actorId`, `actorEmail`, `action` (such as `content.created`, `content.updated`, `content.deleted`, `content.restored`, `version.submitted`, `version.approved`, `version.rejected`, `version.revoked`, `schedule.created`, `schedule.cancelled`, `schedule.skipped`, `content.published`, `content.unpublished`, `user.created`, `user.role_changed`, `role.permissions_changed`, `tenant.created`, `tenant.updated`, `tenant.settings_changed`), `targetType`, `targetId`, `metadata`, `createdAt`.
- `{ tenantId, createdAt: -1 }`.
- Scheduler actions use `actorId: null` with `actorEmail: 'system:scheduler'`.

## 4. Tenant context

The guards run in this order for every request:

1. **`JwtAuthGuard`** (global; `@Public()` skips it, used only by login and health). It reads the JWT from the `access_token` httpOnly cookie, verifies the signature and expiry, and returns `401` on failure. It then loads the user by `sub` from the database. A missing user, or a token whose `tv` does not equal `user.tokenVersion`, also gives `401`.
2. **`TenantContextGuard`** (on `@TenantScoped()` controllers, which means every tenant-data controller). It builds a `RequestContext { user, tenantId, role, permissions, isSuperAdmin }`:
   - **Tenant user:** `tenantId` comes from `user.tenantId`. If an `X-Tenant-Id` header is present and differs, the response is `403`. Tenant IDs in params, query or body are never read.
   - **Super Admin:** `X-Tenant-Id` is required (`400` if missing). The tenant must exist (`404` otherwise). Permissions are the full catalog.
   - **Tenant user:** permissions are `tenant.rolePermissions[user.role]` plus the implicit `content.read` and `dashboard.read`.
3. **`PermissionsGuard`**: `@RequirePermissions(...)` must be a subset of `ctx.permissions`, otherwise `403`. `@RequirePermissions` implies `@TenantScoped`, so a permission check always runs inside a validated tenant context.

`@SuperAdminOnly()` protects the platform routes (`/tenants`).

**Data access rule:** every service query on a tenant-owned collection includes `tenantId: ctx.tenantId`, and single-record reads use `findOne({ _id, tenantId })`. A record from another tenant therefore returns `404`, which makes BR-1 a property of the query rather than an extra check. Fields such as `tenantId`, `createdBy`, `authorId`, `submittedBy` and `reviewerId` are always set from `ctx`, never from the DTO.

### 4.1 Authentication session, cookies and CSRF

- **Login** (`POST /auth/login`) verifies the bcrypt hash and signs a JWT `{ sub, tv }`, where `tv` is the user's `tokenVersion`. It sets the JWT as a cookie and returns `{ user }`. **The token is never in the response body and never touches `localStorage`.**
  - The cookie is `access_token`, with `HttpOnly`, `SameSite=Lax`, `Path=/api`, `Max-Age` equal to the JWT lifetime, and `Secure` when `COOKIE_SECURE=true` (required in production, `false` on local http).
- **Same-origin delivery:** the browser only talks to the Next.js origin. `next.config.ts` rewrites `/api/:path*` to the NestJS server (`API_PROXY_TARGET`), so the cookie is first-party and no browser CORS is involved. The backend CORS allowlist (`CORS_ORIGIN`, `credentials: true`) exists only for cross-origin browser clients on an allowlisted origin. Swagger UI is used through the client origin (`/api/docs` via the proxy) so its state-changing calls pass the Origin check.
- **CSRF**, for every unsafe method (`POST`, `PUT`, `PATCH`, `DELETE`):
  1. `SameSite=Lax` stops the cookie from being sent on cross-site subrequests.
  2. Middleware requires the custom header `X-CSRF-Protection: 1`. A cross-origin page cannot set it without a CORS preflight, and the preflight is refused for origins outside the allowlist.
  3. If an `Origin` header is present, it must be in the allowlist (`CORS_ORIGIN`).

  A failing request gets `403`. The client's `api.ts` always sends the header. No CSRF token store is needed.
- **Logout** (`POST /auth/logout`, public so an expired session can still clear its cookie):
  1. If the cookie holds a valid token, increments `user.tokenVersion`, which invalidates every outstanding JWT for that user on the server.
  2. Clears the cookie.
  3. The client then clears its in-memory session and redirects to `/login`.
- **Expired or invalid token:** `401`. The client redirects to `/login?reason=expired`.
- **Hardening (configured in `app.setup.ts` / `app.module.ts`):**
  - `helmet` security headers (CSP `default-src 'self'`, `X-Frame-Options`, `nosniff`, …); HSTS and `upgrade-insecure-requests` only when `COOKIE_SECURE=true`; `X-Powered-By` disabled.
  - `@nestjs/throttler` as the first global guard: `api` limit (`API_RATE_LIMIT`/min per client IP) on every route and `auth` limit (`LOGIN_RATE_LIMIT`/min per client IP + email) on `POST /auth/login`, answering `429`. Counters are in memory (single API process). The client IP honours `X-Forwarded-For` only when `TRUST_PROXY` is set (for example `loopback` behind the Next.js proxy).
  - JSON body limit 256 KB (`413` beyond); `ValidationPipe` with `whitelist` + `forbidNonWhitelisted`, and validation errors never echo values.
  - `AllExceptionsFilter`: HTTP exceptions keep their safe bodies; duplicate keys → `409`; Mongoose cast/validation errors → `400`; anything else returns a bare `500 Internal server error` with an `errorId`. The server log line holds that id, the route pattern and a message-free summary: error class, safe code and stack frames (`safeErrorSummary`), so runtime values in error messages never reach logs. The scheduler uses the same summary.
  - CORS: explicit origin allowlist only (`*` is rejected at startup), credentials on, limited methods and headers.
- **Super Admin tenant selection:** the selected tenant ID is not a secret. The client keeps it in `localStorage` and sends it as `X-Tenant-Id`, and the backend validates it on every request (section 4).

## 5. Authorization

- **Route-level:** permission decorators on every mutating endpoint, using the default role mapping from the assumptions doc (A-4).
- **Service-level business rules:** these sit in the service, alongside the guard:
  - self-approval check (A-5);
  - state-transition checks (`409` for an invalid transition);
  - only `approved` versions can be published or scheduled (APR-4);
  - delete is blocked while live or scheduled;
  - lock-out guard on `tenant_admin` permissions;
  - users cannot change their own role or assign `super_admin`.
- **Frontend:** `/auth/me` returns `permissions`. The UI hides or disables actions the user lacks, and hides the tenant switcher for non-Super Admins. This is convenience only; the backend is the authority.

## 6. API design

REST, JSON, prefix `/api`, Swagger UI at `/api/docs` and OpenAPI JSON at `/api/docs-json`, with two security schemes: `cookie` (`access_token`) and `csrf` (the `X-CSRF-Protection` header, entered once with **Authorize**). Unsafe methods require `X-CSRF-Protection: 1` (section 4.1).
- DTOs use `class-validator` with a global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- Error shape: `{ statusCode, message, error }`.
- Status codes: `400` validation / bad ID, `401`, `403`, `404`, `409` conflict or invalid transition.
- Lists return `{ items, total, page, limit }`.

| Method & path | Permission | Notes |
|---|---|---|
| `POST /auth/login` | public | `{ email, password }` → sets `access_token` cookie, returns the session `{ user, tenant, permissions }` (no token) |
| `POST /auth/logout` | public | bumps `tokenVersion` if the token is valid; always clears the cookie; `204` |
| `GET /auth/me` | authenticated | user, role, tenant, permissions |
| `GET /health`, `GET /health/ready` | public | liveness; DB ping + replica-set/transaction support |
| `GET/POST /tenants`, `PATCH /tenants/:id` | Super Admin | platform tenant management |
| `GET /tenant` | member | current tenant info and settings |
| `PATCH /tenant/settings` | `settings.manage` | `allowSelfApproval`, `enabledLanguages` |
| `GET /users`, `POST /users`, `PATCH /users/:id/role` | `users.manage` | tenant members |
| `GET /roles`, `PUT /roles/:role/permissions` | `roles.manage` | permission map + catalog |
| `GET /contents` | member | `search`, `status`, `language`, `live`, `contentType`, `category`, `page`, `limit`, `sortBy`, `sortOrder` |
| `POST /contents` | `content.create` | creates variant and version 1 (`draft`) |
| `GET /contents/:id` | member | working copy, live snapshot, latest version state, variants in group |
| `PATCH /contents/:id` | `content.update` | creates a new version if the content changed (A-3) |
| `DELETE /contents/:id` | `content.delete` | soft delete (A-9) |
| `POST /contents/:id/translations` | `content.create` | new language variant in the same group |
| `GET /contents/:id/versions` | member | history, newest first |
| `GET /contents/:id/versions/:versionId` | member | full snapshot |
| `POST /contents/:id/versions/:versionId/restore` | `content.restore` | creates new draft version |
| `POST /contents/:id/versions/:versionId/submit` | `content.submit` | latest `draft` → `in_review` |
| `POST /contents/:id/versions/:versionId/approve` | `review.decide` | optional `comment` |
| `POST /contents/:id/versions/:versionId/reject` | `review.decide` | `reason` required |
| `POST /contents/:id/versions/:versionId/revoke` | `review.revoke` | `reason` required |
| `GET /reviews/queue` | `review.decide` | `in_review` versions; `language`, pagination |
| `POST /contents/:id/publish` | `publish.publish` | `{ versionId }`; idempotent |
| `POST /contents/:id/unpublish` | `publish.unpublish` | |
| `POST /contents/:id/schedules` | `publish.schedule` | `{ versionId, scheduledAt }` |
| `GET /contents/:id/schedules`, `GET /schedules` | member | per content / tenant-wide (filter `status`) |
| `POST /schedules/:id/cancel` | `publish.cancel` | pending → cancelled |
| `GET /contents/:id/publication-history`, `GET /publication-history` | member | |
| `GET /dashboard/stats` | member | optional `language` |
| `GET /audit-logs` | `audit.read` | paginated, optional `action` filter |

## 7. Transactions and audit consistency

**Rule:** every operation that changes business state **and** writes audit or publication-history records runs in **one MongoDB transaction**. Either all of the writes commit or none do. Audit logging is mandatory and never optional or best-effort.

- **Deployment requirement:** MongoDB must be a replica set, since transactions are not available on a standalone server.
  - Locally that is a single-node replica set (`rs0`); see `docker-compose.yml` or any existing replica set. The URI includes `?replicaSet=rs0`.
  - Tests use `MongoMemoryReplSet`.
  - At startup, `DatabaseModule` runs `hello`. If `setName` is missing, it **refuses to start** with a clear error, and `/health/ready` reports `transactions: false`.
- **Helper:** `runInTransaction(fn)` wraps `connection.transaction()` / `session.withTransaction()`, which retries `TransientTransactionError` and `UnknownTransactionCommitResult` automatically.
  - Every service write and every `AuditService.record()` call inside it receives the `session`.
  - `AuditService.record()` requires a session argument for business actions, so an audit write outside a transaction is a type error.
- **Transactional operations:** each of these includes its audit write, plus a publication-history write where noted.
  - Content: create, update, delete, restore.
  - Translations: create.
  - Reviews: submit, approve, reject, revoke.
  - Publishing: publish and unpublish (plus history), schedule create and cancel (plus history), and scheduler finalize (plus history).
  - Users: create and role change.
  - Role permissions: update.
  - Tenant settings: update.
  - Tenants: create and rename.
- **Concurrency inside transactions:** conditional updates (`findOneAndUpdate` on an expected state) stay as the correctness guard.
  - If two transactions touch the same document, MongoDB aborts one with a write conflict, and `withTransaction` retries it.
  - On retry, the condition no longer matches, so that request returns `alreadyPublished` or `409`.
  - Result: one effective change, and one history record and one audit record (BR-6).
- **Operations outside a transaction, with their fallback:**

  | Operation | Why it is outside | Safe fallback |
  |---|---|---|
  | Scheduler **claim** (`pending` → `processing`) | A short single-document atomic write that must be visible to other workers before the publish transaction starts | It records no business change and no audit. If the process dies after the claim, the stale-claim reset (more than 5 min) returns the schedule to `pending`, and the publish transaction stays idempotent. |
  | Scheduler stale-claim reset (`processing` older than 5 min → `pending`) | Recovery of an abandoned claim; no business change | The reclaimed schedule is processed by the normal idempotent path. |
  | Logout `tokenVersion` increment | A single-document update with no business record attached | None needed; logout is not a required audited action. |
  | Read-only endpoints (lists, dashboard, history, audit read) | No writes | — |

  No other write may bypass the transaction helper.

## 8. Versioning

All steps below run inside one transaction, together with the audit record (section 7).

- **Create:** insert the content with `latestVersionNumber: 1` and insert version 1 (`draft`, author = actor).
- **Update** (`PATCH`):
  1. Compare the versioned fields with the latest snapshot. If nothing changed, return `versionCreated: false`.
  2. Otherwise run `Content.findOneAndUpdate({_id, tenantId}, {$inc: {latestVersionNumber: 1}, $set: workingCopy})` to reserve the number atomically.
  3. Insert the new `draft` version with that number. The unique `{contentId, versionNumber}` index is a safety net.
  4. Recompute `status`.
  5. Audit `content.updated`.
- **Published version protection (VER-5, BR-3):** updates never touch `publishedVersionId` or `publishedVersionNumber`. The live snapshot is always read from the published version document, so a draft cannot change live content.
- **Restore (BR-8):** create a new version, numbered the same way as an update, with `snapshot = old.snapshot` and `restoredFromVersionNumber = old.versionNumber`. Its state is `draft`. Re-check the slug, update the working copy, and audit `content.restored`. Old versions are never modified.
- **Status recomputation:** `ContentService.recomputeStatus(contentId)` applies the table in A-1/A-2. It is called after every transition: save, submit, decide, revoke, publish, unpublish, schedule, cancel and skip.

## 9. Approval workflow

```
draft ──submit──▶ in_review ──approve──▶ approved ──revoke──▶ revoked
                      │                      │
                      └──reject (reason)──▶ rejected     publish / schedule (approved only)
```

- **Submit:** only the latest version, only from `draft`. It records `submittedBy` and `submittedAt`.
- **Approve / reject:** only from `in_review`. Each transition is a conditional update `findOneAndUpdate({_id, tenantId, state: 'in_review'}, …)`. If no document matches, the response is `409`, which also stops two reviewers from deciding the same version.
  - Rejection requires a non-empty `reason` (DTO validation). Approval accepts an optional `comment`.
  - The `review` subdocument records the reviewer, decision, comment or reason, and `decidedAt` (APR-3).
- **Self-approval:** if `!tenant.settings.allowSelfApproval` and `actor` is the version's `authorId` or `submittedBy`, the response is `403` (BR-4). This applies to approve and reject, and to every user including Super Admins.
- **Revoke:** only from `approved`, and only if the version is not live. A reason is required. Pending schedules are left in place and are skipped by the scheduler (BR-5).
- Every decision writes an audit record.

## 10. Publishing and scheduled publishing

### Core: `PublishingService.publishVersion(tenantId, contentId, versionId, actor, source, scheduleId?)`

Both the manual endpoint and the worker use this method.

1. **Revalidate** (PUB-3, A-8). Re-read the content (same tenant, not deleted) and the version (belongs to the content, `state === 'approved'`). If either fails, the result is `ineligible(reason)`.
2. **Atomic publish** (PUB-5, BR-6):
   ```
   Content.findOneAndUpdate(
     { _id, tenantId, deletedAt: null,
       $or: [{ publishedVersionNumber: null }, { publishedVersionNumber: { $lt: v.versionNumber } }] },
     { $set: { publishedVersionId, publishedVersionNumber, publishedAt: now } })
   ```
   A single-document conditional update is atomic in MongoDB, so of two concurrent attempts exactly one matches. A write conflict between concurrent transactions is retried by `withTransaction`, and on retry the condition fails.
3. **Winner:** in the **same transaction**, writes one `published` history record and one `content.published` audit record, and recomputes `status`.
4. **Loser or repeat:** writes nothing and returns `{ alreadyPublished: true }`. If a newer version is already live, the result is `ineligible('newer_version_live')`.

Manual publish returns `200` for both success and `alreadyPublished`, `409` for `newer_version_live`, and `409` for not-approved or revoked.

### Scheduling

- **Create** (`publish.schedule`): the version must be `approved`, belong to the content and be newer than the live version, and `scheduledAt` must be later than now (`400` otherwise). Only one open schedule is allowed per variant (unique partial index → `409`). The transaction also touches the content document, so a concurrent delete or schedule of the same variant conflicts and retries. Writes a `scheduled` history record and a `schedule.created` audit record. Content cannot be deleted while it has an open schedule (`409`).
- **Unpublish** (`publish.unpublish`): conditional update that clears the live pointer of that variant only; writes `unpublished` history and `content.unpublished` audit. Not live → `200 { changed: false }`.
- **Revoke** (`review.revoke`, reason required): `approved` → `revoked` for a non-live version; audited as `version.revoked`. Pending schedules stay and are skipped by the worker (BR-5).
- **Cancel:** `findOneAndUpdate({_id, tenantId, status: 'pending'}, {status: 'cancelled', …})`. If no document matches, `409`. Writes history and audit records.

### Worker: `SchedulerService`, an interval registered with `@nestjs/schedule`'s `SchedulerRegistry` every `SCHEDULER_INTERVAL_MS` (0 disables it; tests call `processDueSchedules()` directly)

1. Put stale `processing` schedules (`claimedAt` older than 5 minutes) back to `pending`.
2. Loop: claim one due schedule with `findOneAndUpdate({status:'pending', scheduledAt:{$lte: now}}, {status:'processing', claimedAt: now}, {sort:{scheduledAt:1}})`.
3. `PublishingService.completeClaimedSchedule()` re-reads the schedule (still `processing` with this run's `claimedAt`) and calls `publishVersion(..., source: 'scheduler')` inside one transaction that also sets the schedule's final status with a conditional update on the claim (a lost claim rolls the whole transaction back):
   - **published:** the schedule becomes `published`;
   - **alreadyPublished or ineligible:** the schedule becomes `skipped` with a `skipReason`, and `schedule_skipped` history and audit records are written (BR-5).
4. A re-entrancy flag stops overlapping runs within one process. The atomic claim plus the idempotent publish protect against duplicate runs across processes.
5. `processDueSchedules()` is public, so tests can call it directly.

## 11. Localization

- Each variant is a `Content` document. Variants in the same `translationGroupId` are linked (LOC-1).
- Versions, review state, schedules, publication state and history are all keyed by `contentId`, which identifies one variant. Every language therefore has its own lifecycle (LOC-2).
- Publishing updates only the target variant's document, and no code path touches sibling variants. So publishing English never publishes Portuguese (LOC-4, BR-7).
- The language filter applies to the content list, the approval queue and the dashboard (LOC-3).
- The editor shows a language selector, limited to the tenant's enabled languages, plus the group's variants with an "Add translation" action.

## 12. Dashboard and audit

- `GET /dashboard/stats` runs one aggregation: `$match {tenantId, deletedAt: null[, language]}` → `$group` by `status`. A second count gives the live variants. A third count gives pending schedules. It returns `{ total, draft, in_review, approved, scheduled, published, rejected, live, pendingSchedules }`.
- `AuditService.record(session, ctx | system, action, target, metadata)` is **mandatory** for every required action (AUD-1). It is written inside the same transaction as the state change, so the change and its audit record commit together. Every audit record has tenant, actor, action, target and timestamp (AUD-2).
- The audit **viewing** screen is optional. It is deferred before any core feature or the deadline is put at risk. Audit **recording** is never deferred.

## 13. Frontend

- **Auth:** the browser holds the JWT only as an httpOnly cookie, so the client never reads it. `AuthProvider` calls `/api/auth/me` (same origin, via the rewrite) to build the in-memory session. The protected layout redirects to `/login` when that call returns `401`.
  - `api.ts` sends `credentials: 'same-origin'`, `X-CSRF-Protection: 1` on unsafe methods, and `X-Tenant-Id` for a Super Admin. On `401` it clears the session and redirects.
  - Logout calls `POST /api/auth/logout` and then redirects.
- **Super Admin:** a `TenantSwitcher` in the header lists the tenants. The selected tenant is kept in `localStorage`, and tenant-scoped data refetches when it changes. Before a tenant is selected, only `/tenants` is available. The switcher is not rendered for tenant users.
- **Navigation:** nav items and action buttons are filtered by `permissions`.
- **Screens:** one route per required screen (section 1). Every data view uses shared `Loading`, `Empty` and `Error` components, and forms show field-level validation errors from the API.
- **Layout:** responsive with Tailwind; tables collapse to cards on small screens.

## 14. Testing

- **Tooling:** Vitest + supertest e2e tests. Vitest is the NestJS 12 default; its API is Jest-compatible, and Nest 12 packages are ESM-only, which Jest handles poorly. They boot the real `AppModule` against `MongoMemoryReplSet` (a single-node replica set, so transactions run for real), with fixtures created per suite (two tenants, all roles). Authenticated requests carry the login cookie and the CSRF header.
- **Required business-rule tests** (checklist TS-1 … TS-12):

| Test | Rule |
|---|---|
| A content ID from tenant B, requested as a tenant A user, gives `404`; update and delete are also blocked | BR-1 |
| A tenant user sending `X-Tenant-Id` for another tenant gets `403`; a Super Admin can switch | BR-2 |
| Edit a published variant: a new draft version is created, and `publishedVersionId` and the live snapshot are unchanged | BR-3 / VER-5 |
| A user without `review.decide` gets `403`; self-approval gets `403` by default and is allowed when the setting is enabled | BR-4 / APR-5 |
| Reject without a reason gives `400` | APR-2 |
| Schedule, then revoke, then `processDueSchedules()`: the schedule is `skipped`, nothing is published | BR-5 / PUB-3 |
| `Promise.all` of two publish requests, and two parallel `processDueSchedules()` runs: exactly one history and one audit record | BR-6 / PUB-5 |
| EN approved and published while the PT variant is `in_review`: PT is not live | BR-7 / LOC-4 |
| Restore v1 at v3: v4 has v1's snapshot, and v1–v3 are unchanged | BR-8 / VER-4 |
| Publish or schedule a draft, in-review or rejected version gives `409` | APR-4 |
| Duplicate slug in the same tenant and language gives `409`; the same slug in another language is allowed | CNT-4 |
| No token, a bad token or an expired token gives `401`; a token used after logout gives `401` | AUTH-5 / AUTH-7 |
| An unsafe request without the CSRF header, or from a foreign `Origin`, gives `403` | CSRF (our assumption) |
| If the audit write fails, the transaction rolls back the business change | AUD-1 (our assumption) |

- **Unit tests:** status derivation and permission resolution.
- **Frontend:** checked by `tsc --noEmit`, lint and a manual walkthrough with the seeded accounts. There are no frontend automated tests.

## 15. Configuration

| Variable | Where | Default / example |
|---|---|---|
| `MONGODB_URI` | server | `mongodb://127.0.0.1:27017/publishing?replicaSet=rs0` (must be a replica set) |
| `JWT_SECRET` | server | none; required, placeholder only in `.env.example` |
| `JWT_EXPIRES_IN` | server | `1h` |
| `COOKIE_SECURE` | server | `false` locally, `true` in production |
| `PORT` | server | `4000` |
| `CORS_ORIGIN` | server | `http://localhost:3000` (allowlist for CORS and the CSRF `Origin` check; comma-separated) |
| `SCHEDULER_INTERVAL_MS` | server | `30000`; `0` disables the worker interval |
| `API_RATE_LIMIT` | server | `300` requests/min per client IP |
| `LOGIN_RATE_LIMIT` | server | `5` login attempts/min per client IP + email |
| `TRUST_PROXY` | server | `false`; `loopback` when the API only receives traffic via the local Next.js proxy |
| `SEED_PASSWORD` | server (seed script only) | development-only shared password for seeded accounts; the seed refuses to run when `NODE_ENV=production` |
| `NODE_ENV` | server | `production` makes `COOKIE_SECURE=true` mandatory |
| `API_PROXY_TARGET` | client (server-side, used by the rewrite) | `http://localhost:4000` |

The backend refuses to start if `MONGODB_URI` is missing, the database is not a replica set, `JWT_SECRET` is shorter than 32 characters, or `NODE_ENV=production` without `COOKIE_SECURE=true`. Only variables the code actually reads are listed in `.env.example`.
