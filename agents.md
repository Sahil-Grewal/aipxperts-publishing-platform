# Agent Instructions — Advanced Content Delivery & Publishing Platform

Project-level instructions for any AI agent or developer working in this repository.

## 1. Before writing any code

1. Read [docs/assignment-requirements.md](docs/assignment-requirements.md) — the full requirements restated from the assignment PDF.
2. Read [docs/assumption-and-clarifications.md](docs/assumption-and-clarifications.md) — final decisions for every ambiguity (A-1 … A-26). These are binding for implementation.
3. Read [docs/architecture.md](docs/architecture.md) — project structure, modules, models/indexes, guards, API, workflows, tests.
4. Read [docs/implementation-checklist.md](docs/implementation-checklist.md) — the task list and current status.
5. Pick tasks from the checklist; mark them `in_progress` while working.

## 2. Source of truth

- The **assignment PDF is the source of truth**. `docs/assignment-requirements.md` restates it; if the two ever disagree, the PDF wins and the requirements doc must be corrected.
- **Do not invent additional assignment requirements.** Do not add features the PDF does not ask for.
- **Preserve all original business rules** (BR-1 … BR-8 and every numbered requirement). Never weaken one to make implementation easier.
- All ambiguities are resolved in `docs/assumption-and-clarifications.md`. Implement those decisions as written. Do not reopen them or invent alternatives.
- If a new gap appears during implementation, apply the same decision rules (PDF first, keep stated defaults, simplest secure option, never weaken isolation, authorization, immutability, approval security or publishing integrity). Add the decision to that file under a new ID, and keep it marked as **our assumption**, never as a PDF requirement.
- Keep PDF requirements and our assumptions clearly separate in code comments, the README and docs.

## 3. Scope and time budget

- The assignment is sized for **3–4 hours**. Favour a working, correct, well-tested core over breadth.
- Prioritise: tenant isolation → auth/permissions → content + versioning → approval → publishing/scheduling → localization → dashboard/audit → UI polish.
- If something cannot be finished, mark it `deferred` in the checklist with a reason and list it in the README (SUB-6). Do not claim unfinished work as done.

## 4. Tech stack

| Layer | Choice |
|---|---|
| Frontend | Next.js + TypeScript, Tailwind CSS |
| Backend | NestJS + TypeScript, REST APIs, Swagger/OpenAPI |
| Database | MongoDB + Mongoose |
| Auth | JWT in an **httpOnly cookie** (never `localStorage`), email + password login, bcrypt hashes, `tokenVersion` logout, CSRF header + Origin check |
| Validation | class-validator / class-transformer DTOs with a global `ValidationPipe` (`whitelist: true`) |
| Scheduling | `@nestjs/schedule` worker (or equivalent) |
| Testing | Vitest + supertest; `MongoMemoryReplSet` |
| Module system | Server is ESM (NestJS 12): relative imports end in `.js` |

Layout: one Git repository with `server/` (NestJS), `client/` (Next.js), `docs/`, `prompts/` and `reviews/` at the root. MongoDB must be a **replica set** (transactions).

## 5. Security — tenant isolation (non-negotiable)

- The **backend derives the active tenant**; the frontend never decides it. Guard order: `JwtAuthGuard` → `TenantContextGuard` → `PermissionsGuard` (see architecture §4).
  - Tenant users: the tenant comes **only** from the user record, which is reloaded from the DB on every request. An `X-Tenant-Id` header for a different tenant gives `403`. Tenant IDs in params, query or body are never read.
  - Super Admin: selects a tenant with the `X-Tenant-Id` header (required on tenant-scoped routes, `400` if missing). The backend validates that the tenant exists and that the caller is a Super Admin.
- **Every tenant-scoped query must filter by `tenantId`.** Fetch by `{ _id, tenantId }`, never by `_id` alone. A record from another tenant must look like "not found".
- Never trust client-supplied `tenantId`, `createdBy`, `authorId`, `reviewerId`, or role values — set them server-side from the authenticated context.

## 6. Authorization and validation

- Enforce **role and permission checks on the backend** for every action (guards + service checks). Hiding a button on the frontend is UX only, never security.
- Permissions are tenant-specific and configurable: they come from the fixed catalog and the per-tenant `rolePermissions` map, and are resolved from the DB on every request. The JWT carries only `sub`. Each user has one role in one tenant, and Super Admin gets every tenant permission in the selected tenant.
- Self-approval is **blocked by default** (`allowSelfApproval: false`). When blocked, the version's author or submitter cannot approve or reject it, and this applies to Super Admins too.
- State transitions (submit, approve, reject, revoke, cancel, publish) use conditional `findOneAndUpdate` on the expected current state. A transition that does not match returns `409`.
- Business-rule checks (self-approval, only-approved-can-publish, immutable versions, revalidation before publish) live in **services**, not controllers or the frontend.
- Validate all input with DTOs. Return clear status codes: 400 validation, 401 unauthenticated/expired, 403 forbidden, 404 not found / other tenant, 409 conflicts (duplicate slug, invalid state transition).
- Publishing must be **idempotent**. Manual publish and the scheduler both go through one `publishVersion()`, which:
  1. revalidates state (approved, not revoked, not deleted, newer than the live version);
  2. publishes with a single atomic conditional update on the content document;
  3. writes history and audit records **only for the winner**.
  Schedules are claimed atomically (`pending` → `processing`), and ineligible ones become `skipped` with a reason.
- Versions are **immutable**: snapshot fields are `immutable: true`, delete hooks throw, and there are no update or delete endpoints. Restore creates a new `draft` version. Edits never touch `publishedVersionId`.
- Deletion is a soft delete, blocked while the content is live or scheduled. History is never removed.
- **Transactions are mandatory** for every operation that changes business state and writes audit or history records. Use `runInTransaction()` and pass the `session` to every write, including `AuditService.record()`. Audit recording is never optional. The only exceptions are listed in architecture §7.
- The audit **viewing** screen is optional and is deferred before any core feature. Audit **recording** is not.

## 7. Architecture — maintainable, not overengineered

- Backend: one NestJS module per domain (auth, tenants, users/roles, content, versions, reviews, publishing, audit, dashboard). Controllers stay thin; logic lives in services.
- Shared cross-cutting pieces (tenant context, permission guard, audit service) are written once and reused.
- No microservices, CQRS, event buses, repository-pattern layers over Mongoose, or generic frameworks the assignment does not need.
- Frontend: a small typed API client, an auth/session context, and one page per expected screen. Keep components simple; every screen handles loading, empty, validation, and error states.

## 8. Tests

- Write **meaningful automated tests** that prove business rules, not trivial getters. At minimum cover the checklist's TS-1 … TS-12 (tenant isolation, tenant switching, published-version protection, approval security, rejection reason, scheduler revalidation, concurrent publishing, translation independence, version restoration, only-approved publishing, duplicate slugs, auth failures).
- Use Vitest (Jest-compatible API; the NestJS 12 default) + supertest e2e tests against the real `AppModule` with `MongoMemoryReplSet` (so transactions run for real), plus small unit tests for status derivation and permission resolution. Call `SchedulerService.processDueSchedules()` directly in scheduler tests. Concurrency tests use `Promise.all`.
- The frontend is verified by type-check, lint and a manual walkthrough with the seeded accounts. There are no frontend automated tests.
- Run tests before marking any task `completed`.

## 9. Secrets

- **Never expose secrets.** No real credentials, JWT secrets, or connection strings in source, logs, commits, or docs.
- Configuration comes from environment variables; commit only `.env.example` with placeholder values. `.env` files are git-ignored.
- Never return password hashes or secrets from any API response.
- Seeded test credentials (required by SUB-4) are demo-only values documented in the README.

## 10. Keeping the checklist current

- Update [docs/implementation-checklist.md](docs/implementation-checklist.md) as you work: `pending` → `in_progress` → `completed` (only when implemented **and** verified) or `deferred` (with a reason).
- Never mark a task `completed` that is not actually implemented and verified.
- If an implementation decision changes, update `docs/assumption-and-clarifications.md` and `docs/architecture.md` in the same change.
- Do not create extra documentation files beyond what the submission requires (README, Swagger) and the existing docs (requirements, assumptions, architecture, checklist). The README summarises assumptions and links to the assumptions doc.
