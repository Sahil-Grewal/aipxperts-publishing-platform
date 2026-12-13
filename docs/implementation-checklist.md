# Implementation Checklist

Derived from [assignment-requirements.md](assignment-requirements.md), implementing the decisions in [assumption-and-clarifications.md](assumption-and-clarifications.md) and the design in [architecture.md](architecture.md). Requirement IDs in brackets (e.g. `[AUTH-4]`, `[BR-1]`) trace each task back to the requirement it satisfies.

**Status values:** `pending` · `in_progress` · `completed` · `deferred`

Rules for updating this file:
- Mark a task `completed` only when it is implemented **and** verified (test or manual check).
- Mark a task `deferred` only with a one-line reason; deferred items must also appear in the README's "incomplete features / known limitations" list `[SUB-6]`.
- Ambiguities (`A-*`) are resolved in `assumption-and-clarifications.md`; the README summarises them `[SUB-5]`.

---

## 1. Project Foundation

| # | Task | Req | Status |
|---|---|---|---|
| F-1 | Initialise a single Git repository containing `client/` (Next.js + TypeScript), `server/` (NestJS + TypeScript), `docs/`, `prompts/`, `reviews/` | SUB-1, §2 | completed |
| F-2 | Configure MongoDB connection via Mongoose, read from environment variables | §2 | completed |
| F-3 | Add `.env.example` files for server and client; keep real `.env` files out of Git | SUB-2 | completed |
| F-4 | Set up global request validation (class-validator / ValidationPipe with whitelist) | §2, CNT-4 | completed |
| F-5 | Set up consistent API error responses (400/401/403/404/409) | AUTH-7, FE-11 | completed |
| F-6 | Set up Swagger/OpenAPI at `/api/docs` (setup done; every new endpoint must be documented) | SUB-3 | completed |
| F-7 | Configure Tailwind CSS (or similar) in the client | §2 | completed |
| F-8 | Define Mongoose schemas: Tenant, User/Membership, Role/Permissions, Content (language variant), TranslationGroup (if used), ContentVersion, Review/Decision, Schedule, PublicationHistory, AuditLog | Objective (sound data modelling) | completed |
| F-9 | Add indexes: tenant-scoped indexes, unique slug per tenant + language, unique version number per content | CNT-4, VER-2 | completed |
| F-10 | Require a MongoDB replica set (startup check) and provide `TransactionService.run()`; tested commit + rollback | AUD-1, PUB-5 | completed |
| F-11 | Health endpoints `GET /api/health` and `GET /api/health/ready` (DB + transaction support) | Foundation | completed |
| F-12 | Root `package.json` scripts, `.gitignore`, optional `docker-compose.yml` replica set, starter README | SUB-2 | completed |
| F-13 | Client landing page and `/api/*` rewrite proxy to the server (same-origin cookies) | Foundation | completed |

## 2. Authentication & Tenant Isolation

| # | Task | Req | Status |
|---|---|---|---|
| AT-1 | Login endpoint: email + password, bcrypt hashes; JWT set as httpOnly `access_token` cookie (SameSite=Lax, Secure via `COOKIE_SECURE`), never in body/localStorage | AUTH-1 | completed |
| AT-2 | JWT auth guard protecting all non-public API routes | AUTH-5 | completed |
| AT-3 | Return 401 for missing, expired, or invalid tokens | AUTH-7 | completed |
| AT-4 | Model tenant users as belonging to exactly one tenant | AUTH-3, TEN-3 | completed |
| AT-5 | Tenant context resolver: for tenant users, derive tenant **only** from the authenticated user (ignore/reject any tenant in params, headers, or body) | AUTH-4, BR-2 | completed |
| AT-6 | Tenant context for Super Admin: accept the selected tenant (e.g. header or switch endpoint), validate the tenant exists | AUTH-2, AUTH-4 | completed |
| AT-7 | Reject tenant-switch attempts by non-Super Admin users (403) | AUTH-2, BR-2 | completed |
| AT-8 | Scope every tenant-scoped query by the resolved tenant ID (lookup by `{_id, tenantId}`), returning 404 for other tenants' records | TEN-4, BR-1 | completed |
| AT-9 | Permission guard enforcing role/permission checks on the backend for every action | AUTH-6, BR-4 | completed |
| AT-10 | `GET /auth/me` (or equivalent) returning user, role, permissions, tenant | FE-1, FE-3 | completed |
| AT-11 | Logout: `POST /auth/logout` bumps `tokenVersion` and clears cookie; client clears session and redirects | AUTH-7 | completed |
| AT-12 | CSRF middleware: unsafe methods require `X-CSRF-Protection: 1` and an allowlisted `Origin` when present (403 otherwise) | AUTH-5 | completed |

## 3. Tenant & Role Management

| # | Task | Req | Status |
|---|---|---|---|
| TR-1 | Seed script: Super Admin + at least two tenants, each with users across Tenant Admin, Editor, Reviewer, Publisher roles (plus a second editor to demonstrate self-approval blocking) | TEN-1, SUB-4 | completed |
| TR-2 | Super Admin: list and create tenants | §3 Super Admin, Screen 2 | completed |
| TR-3 | Define permission set for content, approval, and publishing actions | TEN-2 | completed |
| TR-4 | Tenant-specific role → permission mapping stored per tenant, with defaults matching the PDF role table | TEN-2, §3 | completed |
| TR-5 | Tenant Admin: view members and change member roles within own tenant | §3 Tenant Admin, Screen 8 | completed |
| TR-6 | Tenant Admin: configure role permissions within own tenant | TEN-2, §3 Tenant Admin | completed |
| TR-7 | Tenant setting for the self-approval rule (default: blocked) | APR-5, BR-4 | completed |
| TR-8 | Ensure roles/permissions apply only within the user's assigned tenant | TEN-3 | completed |
| TR-9 | Audit role/permission changes | AUD-1 | completed |
| TR-10 | Tenant settings endpoint (`settings.manage`): `allowSelfApproval`, `enabledLanguages`; audited (A-15) | APR-5, LOC-1 | completed |
| TR-11 | Lock-out guard: `users.manage`/`roles.manage` cannot be removed from `tenant_admin`; users cannot change own role or assign `super_admin` (A-4, A-24) | TEN-2 | completed |

## 4. Content Management

| # | Task | Req | Status |
|---|---|---|---|
| CM-1 | Content schema with title, slug, body/description, content type, category, tenant, creator, timestamps, status, language | CNT-2, LOC-1 | completed |
| CM-2 | Create content (permission-checked) | CNT-1 | completed |
| CM-3 | View single content item (tenant-scoped) | CNT-1, BR-1 | completed |
| CM-4 | Update content (permission-checked; produces a version — see VR) | CNT-1, VER-1 | completed |
| CM-5 | Soft-delete content (`content.delete`); block while live or scheduled (409); keep versions/history (A-9) | CNT-1 | completed |
| CM-6 | List content with search | CNT-1 | completed |
| CM-7 | Status and language filters | CNT-3, LOC-3 | completed |
| CM-8 | Pagination and sorting | CNT-3 | completed |
| CM-9 | Required-field validation via DTOs | CNT-4 | completed |
| CM-10 | Prevent duplicate slugs within tenant + language scope (DB unique index + 409 response) | CNT-4 | completed |
| CM-11 | Audit content create/update/delete | AUD-1 | completed |

## 5. Versioning & Restoration

| # | Task | Req | Status |
|---|---|---|---|
| VR-1 | Create a new immutable version only when a versioned field changes; no-op saves return `versionCreated: false` (A-3) | VER-1 | completed |
| VR-2 | Store version number, content snapshot, author, timestamp | VER-2 | completed |
| VR-3 | Prevent update/delete of existing versions at the service/API level | VER-1, VER-4 | completed |
| VR-4 | Version history endpoint (tenant-scoped, per language variant) | VER-3, LOC-2 | completed |
| VR-5 | Restore endpoint for authorized users: creates a **new** version with the old snapshot (v1 restored at v3 → v4) | VER-3, VER-4, BR-8 | completed |
| VR-6 | Keep a separate pointer to the published version so draft edits never change live content | VER-5, BR-3 | completed |
| VR-7 | Audit restoration | AUD-1 | completed |

## 6. Approval Workflow

| # | Task | Req | Status |
|---|---|---|---|
| AP-1 | Editor submits a specific version for review | APR-1 | completed |
| AP-2 | Reviewer approves a submitted version | APR-2 | completed |
| AP-3 | Reviewer rejects a submitted version; reason required (validation error if missing) | APR-2 | completed |
| AP-4 | Record reviewer, decision, comments/reason, decision timestamp | APR-3 | completed |
| AP-5 | Block approve/reject for users without review permission (403) | BR-4, AUTH-6 | completed |
| AP-6 | Enforce configured self-approval rule; default blocks approving own submission | APR-5, BR-4 | completed |
| AP-7 | Only allow decisions on versions currently in submitted state | APR-2 | completed |
| AP-8 | Approval queue endpoint listing submitted versions in the tenant | FE-8, Screen 6 | completed |
| AP-9 | Audit approval/rejection (and submission as a content change) | AUD-1 | completed |
| AP-10 | Revoke approval (`review.revoke`, reason required) for approved, non-live versions; pending schedules left for scheduler to skip (A-6) | BR-5 | completed |
| AP-11 | Only the latest `draft` version can be submitted; rejected/revoked versions are final (A-21) | APR-1 | completed |

## 7. Scheduled Publishing

| # | Task | Req | Status |
|---|---|---|---|
| SP-1 | Publish-now endpoint for publishers; only approved versions | PUB-6, APR-4 | completed |
| SP-2 | Schedule endpoint: approved version + future date/time only | PUB-1, APR-4 | completed |
| SP-3 | Cancel-schedule endpoint | PUB-4 | completed |
| SP-4 | Unpublish endpoint (`publish.unpublish`): clears live pointer, writes history + audit; no-op if not live (A-7) | PUB-6 | completed |
| SP-5 | Background worker (e.g. `@nestjs/schedule`) that picks up due schedules | PUB-2 | completed |
| SP-6 | Revalidate approval and version eligibility immediately before publishing; skip and record reason if ineligible | PUB-3, BR-5 | completed |
| SP-7 | Idempotent publish: atomic conditional update (e.g. `findOneAndUpdate` on state) so duplicate worker runs / simultaneous requests publish once | PUB-5, BR-6 | completed |
| SP-8 | Atomically claim schedules so two workers cannot process the same schedule | PUB-5 | completed |
| SP-9 | Publication history records (publish, unpublish, scheduled publish, skipped, cancelled) | PUB-4 | completed |
| SP-10 | Audit scheduling, cancellation, publishing — exactly one record per effective publication | AUD-1, BR-6 | completed |
| SP-11 | At most one pending schedule per variant (unique partial index → 409); `scheduledAt` must be in the future, stored UTC (A-23, A-26) | PUB-1 | completed |
| SP-12 | Reset schedules stuck in `processing` > 5 min back to `pending`; worker re-entrancy flag (A-25) | PUB-2, PUB-5 | completed |

## 8. Localization

| # | Task | Req | Status |
|---|---|---|---|
| LC-1 | Link language variants via `translationGroupId`; one variant per language per group (A-13) | LOC-1 | completed |
| LC-2 | Create a new language variant of an existing content item | LOC-1, §3 Editor | completed |
| LC-3 | Versions, approval status, and publication status tracked independently per language | LOC-2 | completed |
| LC-4 | Filter and view content by language | LOC-3 | completed |
| LC-5 | Publishing one language never publishes another | LOC-4, BR-7 | completed |
| LC-6 | Platform languages `en`/`pt`/`es`; tenant `enabledLanguages` (default `en`,`pt`) enforced on create (A-12) | LOC-1 | completed |

## 9. Dashboard & Audit Logs

| # | Task | Req | Status |
|---|---|---|---|
| DA-1 | Dashboard stats endpoint (tenant-scoped, optional language): draft, in_review, approved, scheduled, published, plus rejected and live (A-18) | DSH-1 | completed |
| DA-2 | Audit log schema: tenant, actor, action, target record, timestamp | AUD-2 | completed |
| DA-3 | Mandatory audit service called for all key actions (content changes, restoration, approval/rejection/revocation, scheduling, cancellation, skip, publishing, unpublishing, user/role/permission/settings changes), inside the same transaction as the state change | AUD-1 | completed |
| DA-4 | Tenant-scoped audit log read endpoint `GET /audit-logs` (`audit.read`) (A-19) | AUD-1 | completed |

## 10. Frontend

| # | Task | Req | Status |
|---|---|---|---|
| FE-T1 | Login screen with validation and error states | FE-1, Screen 1 | completed |
| FE-T2 | Auth handling: store token, attach to API calls, redirect to login on 401/expiry, protected routes | AUTH-5, AUTH-7 | completed |
| FE-T3 | Logout action | AUTH-7 | completed |
| FE-T4 | Super Admin tenant management (list/create tenants) | Screen 2 | completed |
| FE-T5 | Super Admin tenant selector/switcher; hidden for all tenant users | FE-1, FE-2, FE-3 | completed |
| FE-T6 | Tenant dashboard with content and workflow statistics | FE-4, Screen 3 | completed |
| FE-T7 | Content list with search, filters (status, language), pagination, status display | FE-5, Screen 4 | completed |
| FE-T8 | Content create/edit screen with language selection and field validation | FE-6, Screen 4 | completed |
| FE-T9 | Version history view with restore action | FE-7, Screen 5 | completed |
| FE-T10 | Approval queue with approve/reject and rejection reason input | FE-8, Screen 6 | completed |
| FE-T11 | Scheduling controls (schedule, cancel, publish, unpublish) and publication status/history | FE-9, Screen 7 | completed |
| FE-T12 | Tenant user and role management screen, visible only to authorized users (users list/create/role change; role-permission editor on Settings) | FE-10, Screen 8 | completed |
| FE-T13 | Permission-aware UI: hide/disable actions the user lacks permission for (backend still enforces) | FE-10, AUTH-6 | completed |
| FE-T14 | Responsive layout (Tailwind, wrapping toolbars, horizontally scrollable tables; mobile walkthrough done for auth/users screens only, not yet for the phase 5–6 screens) | FE-11 | in_progress |
| FE-T15 | Loading, empty, validation, and error states on every screen | FE-11 | completed |
| FE-T16 | Minimal read-only audit log table: optional extra (A-19). Deferred: core features took priority; `GET /audit-logs` API exists | AUD-1 | deferred |
| FE-T17 | Tenant settings form (self-approval toggle, enabled languages) for authorized users | APR-5, A-15 | completed |

## 11. Testing & Submission

| # | Task | Req | Status |
|---|---|---|---|
| TS-1 | Test: tenant isolation — another tenant's content ID returns 404/403 | BR-1 | completed |
| TS-2 | Test: tenant user cannot switch tenant via params/headers/body | BR-2 | completed |
| TS-3 | Test: editing published content creates a draft version; live version unchanged | BR-3, VER-5 | completed |
| TS-4 | Test: user without review permission cannot approve/reject; self-approval blocked by default | BR-4, APR-5 | completed |
| TS-5 | Test: rejection without reason fails | APR-2 | completed |
| TS-6 | Test: scheduler skips revoked/ineligible versions | BR-5, PUB-3 | completed |
| TS-7 | Test: two simultaneous publish attempts → one publication, consistent audit/history | BR-6, PUB-5 | completed |
| TS-8 | Test: publishing English does not publish Portuguese in review | BR-7, LOC-4 | completed |
| TS-9 | Test: restoring v1 at v3 creates v4 with v1's snapshot; v1–v3 unchanged | BR-8, VER-4 | completed |
| TS-10 | Test: only approved versions can be published or scheduled | APR-4 | completed |
| TS-11 | Test: duplicate slug in same tenant + language rejected | CNT-4 | completed |
| TS-12 | Test: unauthenticated, invalid/expired and post-logout token requests rejected; CSRF header/Origin enforced | AUTH-5, AUTH-7 | completed |
| TS-19 | Test: a failing audit write rolls back the business change (transaction) | AUD-1 | completed |
| TS-13 | README: setup instructions, environment variables, run commands | SUB-2 | completed |
| TS-14 | Swagger/OpenAPI docs reachable and documented in README | SUB-3 | completed |
| TS-15 | README: test login credentials for every seeded role and tenant | SUB-4 | completed |
| TS-16 | README: architecture, assumptions (summary + link to assumptions doc), key design decisions | SUB-5 | completed |
| TS-17 | README: completed features, known limitations, incomplete features | SUB-6 | completed |
| TS-18 | Final review against assignment-requirements.md before submission | All | completed |
| TS-20 | Security hardening verified by tests: helmet headers, API + login rate limiting (429), CORS allowlist, unknown-field / malformed / oversized body rejection, safe pagination, sanitized 500s, no password hashes | Objective (security) | completed |
| TS-22 | Review R-1: unexpected errors logged without message text (error id + route + class/code/frames); regression tests for HTTP 500 and scheduler failure logs | Security (no secrets in logs) | completed |
| TS-23 | Submission readiness (SUB-1…SUB-6) verified against the workspace: git contents and ignore rules, README commands/env vars/links, Swagger reachable and usable via the client origin (all endpoint groups asserted by test), seed credentials vs seed code, docs and limitations; repository committed (`250e26b`) with client and server source and no `.env` files | SUB-1–SUB-6 | completed |
| TS-21 | Test: scheduler publishes due schedules once (concurrent runs), skips revoked / already-published, cancel, stale-claim recovery, unpublish and per-language independence, dashboard counts | PUB-1–PUB-6, BR-5–BR-7, DSH-1 | completed |
