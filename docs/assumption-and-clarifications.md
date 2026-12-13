# Assumptions & Clarifications — Final Decisions

This document resolves every ambiguity (A-1 … A-26) listed in [assignment-requirements.md §15](assignment-requirements.md#15-ambiguities-not-specified-by-the-pdf).

**Status: all ambiguities resolved. No clarification questions are pending.**

## How to read this document

- **PDF requirement**: an explicit statement in the assignment PDF. It is fixed and cannot be changed by any decision below.
- **Our assumption**: an implementation decision we made because the PDF is silent or unclear. These may be revisited, but only in this file, and never in a way that contradicts the PDF.

Decision rules applied, in priority order:

1. Explicit PDF requirements always win.
2. Explicitly stated defaults are preserved. In particular, **self-approval is blocked by default**.
3. Unspecified technical details get the simplest secure and maintainable option that fits a 3–4 hour build.
4. Unspecified business behaviour gets a reasonable assumption that does not contradict the PDF.
5. No decision may weaken tenant isolation, backend authorization, version immutability, approval security or publishing integrity.

The README's "Assumptions" section (SUB-5) summarises this file and links to it.

---

## 1. Content model and status

### A-1 / A-2: status values and where status is stored

**PDF requirement:** each content item has a `status` (CNT-2). Status filters exist (CNT-3). Versions are submitted, approved, rejected, scheduled and published (§4, §5). Approval and publication status are tracked independently per language (LOC-2).

**Our assumption:**
- A **content item is one language variant**. See A-13 for how variants are linked.
- **Version workflow state** (`ContentVersion.state`): `draft` → `in_review` → `approved` | `rejected`. An `approved` version can later become `revoked` (see A-6). Publication is **not** a version state. It is tracked on the content item (`publishedVersionId`) and in publication history.
- **Content `status`** (`Content.status`) is one derived value per variant. The server recomputes it after every transition:

  | Status | Condition (checked in this order) |
  |---|---|
  | `published` | The latest version is the live version. |
  | `scheduled` | The latest version is `approved` and has a pending schedule. |
  | `approved` | The latest version is `approved`. |
  | `in_review` | The latest version is `in_review`. |
  | `rejected` | The latest version is `rejected` or `revoked`. |
  | `draft` | The latest version is `draft`. |

- The content item also stores `publishedVersionId` and `publishedVersionNumber`, so a variant can be **live while a newer draft exists**. The list shows a separate "Live" badge (BR-3).
- The status filter accepts the six statuses above, plus `live=true|false`.

**Rationale:** one status field satisfies CNT-2 and the filters. Keeping the live pointer separate is what makes BR-3 possible.

### A-3: "meaningful content update"

**Our assumption:** a save creates a new version only if at least one versioned field (`title`, `slug`, `body`, `contentType`, `category`) differs from the latest version after trimming. A save with no changes returns `200` with `versionCreated: false` and creates no version and no audit record. Creating content always creates version 1.

**Rationale:** this is the simplest deterministic rule, and it avoids empty duplicate versions.

### A-9: delete semantics

**Our assumption:**
- Deletion is a **soft delete** (`deletedAt`, `deletedBy`). Deleted items are hidden from lists, the dashboard and the approval queue.
- Versions, reviews, schedules, publication history and audit logs are **never deleted**.
- A variant that is **live or has a pending schedule cannot be deleted** (`409`). Unpublish or cancel first.
- Deleting one language variant does not affect the other variants in its group.
- Default permission `content.delete`: Editor and Tenant Admin.
- The unique slug index ignores deleted items, so a deleted item's slug can be reused.

**Rationale:** this protects version history and publishing integrity, and avoids silently taking live content down.

### A-14: slug uniqueness scope

**PDF requirement:** no duplicate slugs "within the relevant tenant and language scope".

**Our assumption:**
- Slugs are unique per **(tenant, language)** among non-deleted items, enforced by a unique partial index and a `409` response.
- Variants of the same translation group may share a slug because their languages differ.
- Slug format: lowercase kebab-case `^[a-z0-9]+(?:-[a-z0-9]+)*$`, at most 120 characters.
- The check applies when content is created, updated and restored.

### A-16: search and sort fields

**Our assumption:**
- `search`: case-insensitive match on `title` and `slug`, using an escaped regex.
- `sortBy`: `updatedAt` (default), `createdAt` or `title`, combined with `sortOrder` `asc|desc` (default `desc`).
- Pagination: `page` (default 1) and `limit` (default 10, maximum 50).
- List response shape: `{ items, total, page, limit }`.

### A-17: content type and category

**Our assumption:**
- `contentType` is a fixed enum: `article`, `page`, `news`.
- `category` is required free text, trimmed, 1–100 characters.

**Rationale:** a fixed enum is simpler than a tenant-managed taxonomy, which the PDF does not ask for.

## 2. Roles, permissions and tenants

### A-4: configurable permissions

**PDF requirement:** tenant-specific roles with configurable permissions for content, approval and publishing actions (TEN-2). Tenant Admin manages roles and permissions (§3).

**Our assumption:**
- There are **five fixed roles**: `super_admin` (platform level) and four tenant roles (`tenant_admin`, `editor`, `reviewer`, `publisher`). Custom roles are not supported.
- There is a fixed **permission catalog**. Each tenant stores its own role-to-permissions map (`Tenant.rolePermissions`), seeded from the defaults below. Users with `roles.manage` edit that map for **their tenant only**.
- Every tenant member always has `content.read` and `dashboard.read`; these cannot be configured.
- **Lock-out guard:** `users.manage` and `roles.manage` cannot be removed from `tenant_admin`.

| Permission | tenant_admin | editor | reviewer | publisher |
|---|:-:|:-:|:-:|:-:|
| `content.create` |  | ✔ |  |  |
| `content.update` |  | ✔ |  |  |
| `content.delete` | ✔ | ✔ |  |  |
| `content.restore` |  | ✔ |  |  |
| `content.submit` |  | ✔ |  |  |
| `review.decide` (approve/reject) |  |  | ✔ |  |
| `review.revoke` |  |  | ✔ |  |
| `publish.publish` |  |  |  | ✔ |
| `publish.schedule` |  |  |  | ✔ |
| `publish.cancel` |  |  |  | ✔ |
| `publish.unpublish` |  |  |  | ✔ |
| `users.manage` | ✔ (locked) |  |  |  |
| `roles.manage` | ✔ (locked) |  |  |  |
| `settings.manage` | ✔ |  |  |  |
| `audit.read` | ✔ |  |  |  |

- Permissions are **read from the database on every request**, not from the JWT, so a change takes effect immediately.

### A-10: roles per user

**Our assumption:** each tenant user has **exactly one role** in **exactly one tenant** (AUTH-3). A Super Admin has no tenant membership.

**Rationale:** this is the simplest model, and it keeps self-approval and authorization checks unambiguous. To act as both editor and reviewer, a person needs two accounts.

### A-11: Super Admin acting inside a tenant

**PDF requirement:** Super Admin switches tenants and accesses tenant data "through authorized platform-level controls" (§3, FE-2).

**Our assumption:**
- A Super Admin selects a tenant with the `X-Tenant-Id` header. The backend validates that the caller is a Super Admin and that the tenant exists.
- Inside the selected tenant, the Super Admin has **every tenant permission**.
- Every action is audited with the Super Admin as actor and the selected tenant as `tenantId`.
- **The self-approval rule still applies** to the Super Admin.
- If a tenant-scoped endpoint is called without a selected tenant, the response is `400 Tenant selection required`.

### A-15: tenant content settings and platform configuration

**Our assumption:**
- **Tenant content settings** (permission `settings.manage`, stored in `Tenant.settings`):
  - `allowSelfApproval`, a boolean that defaults to **`false`**;
  - `enabledLanguages`, a subset of the platform languages that defaults to `["en", "pt"]`.
- **Platform-level configuration** (Super Admin):
  - create, list and rename tenants;
  - the platform language list, which is a constant in code (see A-12).
- Nothing else is configurable.

### A-5: self-approval rule configuration

**PDF requirement:** apply the configured self-approval rule. **By default, an editor cannot approve their own submission** (APR-5, BR-4).

**Our assumption:**
- The rule is the per-tenant setting `allowSelfApproval`, which defaults to `false`. Only users with `settings.manage` (Tenant Admin, or a Super Admin in that tenant) can change it, and every change is audited.
- When the setting is `false`, a reviewer is blocked (`403`) from approving **or** rejecting a version if they are **its author or its submitter**.
- Because of A-10, someone in a reviewer role is never also an editor. The check still runs for Super Admins and for any future role setup.

### A-24: user creation

**Our assumption:**
- Users with `users.manage` create members in their own tenant with name, email, password and one tenant role. They can also change a member's role.
- Users cannot change their own role, and nobody can create or assign `super_admin` through the API.
- Email addresses are unique across the platform.
- Super Admins are created only by the seed script. A new tenant's first Tenant Admin is created by a Super Admin through the same user endpoint while that tenant is selected.
- Deactivating or deleting users is out of scope.

## 3. Versioning and approval

### A-20: who can restore

**Our assumption:** `content.restore`, held by Editor by default.
- A restore creates a new **`draft`** version that contains the old snapshot and records `restoredFromVersionNumber`. Restoring version 1 when version 3 is current creates version 4 (BR-8).
- The restored version must go through review again before it can be published.
- Slug uniqueness is re-checked on restore.

### A-21: what happens after rejection

**Our assumption:**
- A rejected version is final; it cannot be resubmitted or edited.
- The editor saves an edit, which creates a new draft version, or restores a version, and then submits that.
- Only the **latest** version of a variant can be submitted, and only while it is `draft`.
- If the editor saves a newer draft while an older version is `in_review`, the older version stays in the queue and can still be decided.

### A-6: revoking approval

**PDF requirement:** if an approval is revoked, the scheduler must skip publication (BR-5).

**Our assumption:**
- A user with `review.revoke` (Reviewer by default) can revoke an `approved` version **that is not currently live**. A reason is required. The state changes to `revoked` and the revoker, reason and timestamp are recorded and audited.
- Pending schedules for that version are **not** cancelled automatically. The scheduler revalidates the version, skips it and records the reason. This keeps BR-5 visible and testable.
- A revoked version can never be published. A new version or a restore is needed.

## 4. Publishing and scheduling

### A-7: unpublish

**Our assumption:**
- A user with `publish.unpublish` (Publisher by default) can unpublish a live variant. This clears `publishedVersionId` and `publishedVersionNumber` and writes an `unpublished` publication-history record and an audit record.
- Versions are untouched, and other languages are unaffected.
- Unpublishing a variant that is not live is a no-op and returns `200` with `changed: false`.

### A-8: when a scheduled version is no longer eligible

**Our assumption:** right before publishing, the worker (and the manual publish endpoint) re-reads state and publishes only if **all** of these hold:

1. the schedule is still pending and was claimed by this run;
2. the content exists in the same tenant and is not deleted;
3. the version belongs to that content and its state is `approved`, so it is not `revoked`, `rejected`, `draft` or `in_review`;
4. the version is newer than the currently live version, or nothing is live.

If any check fails, the schedule becomes `skipped` with a `skipReason` (`approval_revoked`, `not_approved`, `content_deleted`, `already_published` or `newer_version_live`), and a `schedule_skipped` history record and an audit record are written.

Rule 4 also applies to manual publishing. To bring older content back, restore it, which creates a new version that goes through approval again.

### A-26: multiple schedules

**Our assumption:**
- A variant has **at most one pending schedule** at a time, enforced by a unique partial index. A second attempt returns `409`.
- To reschedule, cancel the existing schedule and create a new one.
- Schedules for different language variants are independent.

### A-23: time zones

**Our assumption:**
- The API accepts `scheduledAt` as an ISO-8601 timestamp with an offset and stores it in UTC. It must be later than the server's current time, otherwise the response is `400`.
- The frontend uses the browser's local time for input (`datetime-local`), converts it to ISO/UTC, and shows times in local time.

### A-25: scheduler mechanism

**Our assumption:**
- Use the `@nestjs/schedule` interval worker inside the backend process. The interval comes from `SCHEDULER_INTERVAL_MS` and defaults to 30 s.
- Each due schedule is **claimed atomically** with `findOneAndUpdate({status:'pending', scheduledAt ≤ now})` → `processing`, so two worker runs cannot claim the same schedule.
- A schedule stuck in `processing` for more than 5 minutes is put back to `pending`, which recovers from a crash.
- Publishing itself is idempotent (see the architecture doc), so a reclaimed schedule can never publish twice.
- The claim is the one scheduler write outside a transaction (see architecture §7). The publish step, the final schedule status, history and audit then commit together in one transaction.
- No external queue (such as Redis or BullMQ).

## 5. Localization

### A-12: supported languages

**Our assumption:**
- The platform languages are `en` (English), `pt` (Portuguese) and `es` (Spanish), as ISO 639-1 codes in a code constant.
- Each tenant enables a subset; the default is `en` and `pt`, which matches BR-7.
- Content can be created only in an enabled language.

### A-13: how translation groups work

**PDF requirement:** variants are linked to "a common content item **or** translation group" (LOC-1). Either model is acceptable.

**Our assumption:**
- Each variant is its own `Content` document with a `translationGroupId`. The first variant's group ID is generated when it is created.
- Adding a translation creates a new variant with the same group ID and its own version 1, review, schedule and publication state (LOC-2, LOC-4).
- There is at most one variant per language per group, enforced by a unique index.
- There is no separate group collection.

## 6. Dashboard, audit and authentication

### A-18: dashboard counting unit

**Our assumption:**
- Counts are **per tenant** and count **language variants** (content documents that are not deleted).
- Each variant falls into exactly one `status` bucket: `draft`, `in_review` ("pending approvals"), `approved`, `scheduled` or `published`.
- `rejected` is shown as an extra count.
- A "live" count (variants with a published version) is also shown, because a live variant with a newer draft is in the `draft` bucket.
- The dashboard accepts an optional `language` filter.

### A-19: audit log UI

**Our assumption:**
- Audit logs are always recorded (AUD-1, AUD-2).
- There is a tenant-scoped, paginated read endpoint, `GET /api/audit-logs` (permission `audit.read`).
- Audit **recording** is mandatory for every required action and is written in the same transaction as the business change. It is never deferred.
- The audit **viewing** UI is a minimal read-only table. It is optional and not one of the 8 required screens. It is built last and **must be deferred** before any core feature or the deadline is put at risk.

### A-22: token handling

**Our assumption:**
- A single access JWT (`{ sub, tv }`) that expires after `JWT_EXPIRES_IN` (default `1h`). No refresh tokens.
- **Storage:** the JWT is delivered only as an **httpOnly cookie** (`access_token`, `SameSite=Lax`, `Path=/api`, `Secure` when `COOKIE_SECURE=true`). It is never put in a response body or in `localStorage`, so page scripts cannot read it.
- **Same origin:** the Next.js client proxies `/api/*` to the NestJS server through a rewrite, so the cookie is first-party and the browser makes no cross-origin calls. The backend CORS allowlist (`credentials: true`) exists only for direct calls such as Swagger or tools.
- **CSRF:** `SameSite=Lax`, plus a required `X-CSRF-Protection: 1` header on unsafe methods, plus an allowlist check on `Origin` when that header is present. A failing request gets `403`.
- **Logout:** `POST /auth/logout` increments `user.tokenVersion` (invalidating every outstanding JWT for that user on the server) and clears the cookie.
- **Every request:** the user is reloaded from the database, and a token whose `tv` does not match gives `401`.
- **Expired or invalid token:** `401`, and the client redirects to `/login`.

**Rationale:** an httpOnly cookie removes the risk of token theft through XSS. The rewrite keeps cookies and CORS simple. A required custom header is a standard and lightweight CSRF defence. `tokenVersion` gives a real server-side logout without a session store.

## 7. Other decisions not listed as ambiguities

These came up while designing and are recorded so nobody has to guess later.

| Topic | Decision |
|---|---|
| Tenant user sends `X-Tenant-Id` (or a tenant ID in params or body) for another tenant | Explicitly rejected with `403` (BR-2). Tenant IDs in request bodies are never read. |
| A record from another tenant is requested by ID | `404 Not Found`, so the record's existence is not revealed (BR-1). |
| Invalid ObjectId in a path | `400`. |
| Concurrent publish of the same version | Both requests return `200`. Exactly one changes state and writes **one** history record and **one** audit record. The other returns `alreadyPublished: true` (BR-6). |
| MongoDB transactions | **Required.** Every business state change commits in one transaction with its audit and history records. MongoDB must run as a replica set: a single-node `rs0` locally, `MongoMemoryReplSet` in tests. The server refuses to start without one. Conditional updates and unique indexes still guard concurrency. The only writes outside a transaction are the scheduler claim and the logout `tokenVersion` bump; architecture §7 documents why and the fallback. |
| Password hashing | bcrypt (pure-JS `bcryptjs`), cost 10. |
| Seed and audit | The development seed is a bootstrap, not a business action, so it writes no audit records. It upserts by email and slug, so re-running it resets the seeded accounts. Every change made through the API is audited. |
| Demo credentials | The seed creates `*.test` accounts with one shared demo password, documented in the README (SUB-4). They are demo-only values. |
| Test runner | Vitest instead of Jest. NestJS 12 scaffolds Vitest and its packages are ESM-only; the API is Jest-compatible. |
| Frontend tests | Not required. Effort goes into backend e2e tests of the business rules. The frontend is checked by type-check, lint and manual walkthrough. |
| Public content delivery API | Not built. The PDF does not require an anonymous delivery endpoint. |
| Rate limiting (our assumption) | In-memory `@nestjs/throttler`: `API_RATE_LIMIT` requests/min per client IP (default 300) on every route, plus `LOGIN_RATE_LIMIT` attempts/min per client IP + email (default 5) on login, both `429`. Per-process counters are enough for the single-process deployment; a shared store would be needed for several API instances. |
| Client IP behind the Next.js proxy (our assumption) | `TRUST_PROXY` is off by default so `X-Forwarded-For` cannot be spoofed. Set `TRUST_PROXY=loopback` when the API only receives traffic through the local Next.js proxy, so limits apply per real client. The login limit is also keyed by email, so it protects accounts either way. |
| Security headers and error output (our assumption) | `helmet` on the API (HSTS and `upgrade-insecure-requests` only when `COOKIE_SECURE=true`), baseline headers on the Next.js app, 256 KB JSON limit, and a global exception filter that never returns stack traces or internal messages. |
| Worker interval in tests | `SCHEDULER_INTERVAL_MS=0` disables the interval; tests call `SchedulerService.processDueSchedules()` directly with a chosen "now". |
