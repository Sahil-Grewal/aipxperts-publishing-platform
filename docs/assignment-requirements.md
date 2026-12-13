# Assignment Requirements — Advanced Content Delivery & Publishing Platform

> **Source of truth:** the original assignment PDF ("Advanced Content Delivery & Publishing Platform — Project Requirements Specification", 4 pages).
> This document restates the PDF's requirements using its terminology. Where the PDF is silent or unclear, the gap is listed under **Ambiguities** (section 15) rather than filled with an assumption. If this document and the PDF ever disagree, the PDF wins.

- **Time duration:** 3–4 hours.
- **Section references** (e.g. `[PDF p.2 §2]`) point to the page and section of the PDF.

---

## 1. Objective `[PDF p.1]`

Build a **multi-tenant content management and publishing platform** where multiple organizations can independently manage:

- users,
- content,
- language variants,
- approval workflows, and
- publishing schedules.

The solution should demonstrate:

- secure tenant isolation,
- sound data modelling,
- reliable business logic, and
- a functional user interface.

## 2. Preferred Tech Stack `[PDF p.1]`

| Layer | Technology |
|---|---|
| Frontend | Next.js with TypeScript |
| Backend | NestJS with TypeScript and REST APIs |
| Database | MongoDB with Mongoose |
| Authentication | JWT-based authentication |
| Validation / UI | class-validator (or equivalent), Tailwind CSS or similar |

## 3. User Roles `[PDF p.1]`

| Role | Typical permissions |
|---|---|
| **Super Admin** | Manage tenants and platform-level configuration. Switch between tenants and access tenant data through authorized platform-level controls. |
| **Tenant Admin** | Manage members, roles, permissions, and content settings within their assigned tenant only. |
| **Editor** | Create and edit content, manage language variants, and submit versions for review within their assigned tenant. |
| **Reviewer** | Review submitted versions and approve or reject them with a reason within their assigned tenant. |
| **Publisher** | Publish approved versions, schedule publication, cancel schedules, and unpublish where permitted within their assigned tenant. |

Note: the PDF labels these "typical permissions" and separately requires permissions to be **configurable** per tenant (section 5).

## 4. Authentication & Tenant Access `[PDF p.1–2]`

- AUTH-1: Users log in using **email and password**; successful authentication returns a **JWT**.
- AUTH-2: **Only Super Admin** users can switch between tenants.
- AUTH-3: Tenant Admins, Editors, Reviewers, Publishers, and other tenant users must be associated with **only one tenant** and **cannot switch tenants**.
- AUTH-4: The **backend must derive and validate the active tenant context** for every tenant-scoped request.
- AUTH-5: Protect application **routes and APIs** from unauthenticated users.
- AUTH-6: Enforce **role and permission checks on the backend**; hiding frontend actions alone is not sufficient.
- AUTH-7: Provide **logout** functionality and handle **expired or invalid tokens**.

## 5. Core Feature 1 — Tenant & Role Management `[PDF p.2 §1]`

- TEN-1: Create or seed **at least two tenants** and users with **different tenant memberships**.
- TEN-2: Support **tenant-specific roles** and **configurable permissions** for content, approval, and publishing actions.
- TEN-3: A user's role and permissions must apply **only within their assigned tenant**. Super Admin has **platform-level access**.
- TEN-4: Prevent users from **reading or modifying records** belonging to a tenant they are not authorized to access.

## 6. Core Feature 2 — Content Management `[PDF p.2 §2]`

**Operations**

- CNT-1: **Create, view, update, search, filter, and delete** content **where permitted**.
- CNT-3: Support **pagination, sorting, and status/language filters**.

**Fields** — each content item should include:

- CNT-2: `title`, `slug`, `body/description`, `content type`, `category`, `tenant`, `creator`, `timestamps`, `status`.

**Validation**

- CNT-4: Validate **required fields** and **prevent duplicate slugs within the relevant tenant and language scope**.

## 7. Core Feature 3 — Content Versioning `[PDF p.2 §3]`

- VER-1: Create a **new immutable version** whenever an editor saves a **meaningful content update**.
- VER-2: Record **version number, content snapshot, author, and timestamp**.
- VER-3: **Display version history** and allow **authorized users** to **restore** an older version.
- VER-4: **Restoration must create a new version**; it must not overwrite or delete historical versions.
- VER-5: A **draft update must not silently change the currently published version**.

## 8. Core Feature 4 — Approval Workflow `[PDF p.2 §4]`

- APR-1: **Editors** can **submit a content version for review**.
- APR-2: **Reviewers** can **approve or reject** a submitted version; **rejection requires a reason**.
- APR-3: Track **reviewer, decision, comments/reason, and decision timestamp**.
- APR-4: **Only an approved version** may be **published or scheduled** for publishing.
- APR-5: Apply the **configured self-approval rule** (**default: an editor cannot approve their own submission**).

## 9. Core Feature 5 — Scheduled Publishing `[PDF p.3 §5]`

- PUB-1: **Publishers** can **schedule an approved version** for a **future date and time**.
- PUB-2: Provide a **background scheduling mechanism** (for example, a NestJS scheduled worker or queue).
- PUB-3: **Revalidate approval and version state immediately before publishing.**
- PUB-4: Support **cancellation** and record **publication history**.
- PUB-5: Make publishing **idempotent** so **duplicate worker runs or simultaneous requests** do not publish the same version twice.
- PUB-6 (from Roles table): Publishers can also **publish** approved versions directly and **unpublish where permitted**.

## 10. Core Feature 6 — Localization `[PDF p.3 §6]`

- LOC-1: Allow **language variants** to be **linked to a common content item or translation group**.
- LOC-2: Track **content versions, approval status, and publication status independently for each language**.
- LOC-3: Allow users to **filter and view content by language**.
- LOC-4: **Publishing one language must not automatically publish another language.**

## 11. Core Feature 7 — Dashboard & Audit Logs `[PDF p.3 §7]`

- DSH-1: Show **totals** for **drafts, pending approvals, approved, published, and scheduled** content.
- AUD-1: Record key actions such as **content changes, restoration, approval/rejection, scheduling, publishing, and role/permission changes**.
- AUD-2: Audit records should identify the **tenant, actor, action, target record, and timestamp**.

## 12. Frontend Requirements `[PDF p.3–4]`

### 12.1 General frontend requirements `[PDF p.3]`

- FE-1: **Login page** and **tenant selection/switching experience for Super Admin users only**.
- FE-2: Super Admin can switch between tenants using a **tenant selector** and access the selected tenant's **authorized management views**.
- FE-3: Tenant Admins, Editors, Reviewers, Publishers, and all other tenant users must have access to **only their assigned tenant**. **Do not show a tenant-switching option** to these users.
- FE-4: **Dashboard** with content and workflow summary.
- FE-5: **Content list** with search, filters, pagination, and status.
- FE-6: **Content create/edit screen** with language selection.
- FE-7: **Version history view** and **restore action**.
- FE-8: **Approval queue** with approve/reject actions and rejection reason.
- FE-9: **Scheduling controls** and **publication status/history**.
- FE-10: **User/role management screen** or a clearly demonstrated **permission-aware interface**.
- FE-11: **Responsive layout** with **loading, empty, validation, and error states**.

### 12.2 Expected screens `[PDF p.4]`

1. Login screen.
2. Super Admin tenant management and tenant-switching interface.
3. Tenant dashboard showing content and workflow statistics.
4. Content listing and content editor.
5. Version history and restore interface.
6. Approval queue and review interface.
7. Scheduling and publication history interface.
8. Tenant user and role management interface, **visible only to authorized users**.

## 13. Important Business Rules & Edge Cases `[PDF p.3–4]`

The table starts at the bottom of page 3 and continues on page 4 (the header row is repeated after the first row because of the page break). All eight rules:

| # | Rule | Expected behaviour |
|---|---|---|
| BR-1 | **Tenant isolation** | Changing a content ID in a request must not allow access to another tenant's record. |
| BR-2 | **Tenant switching** | Only Super Admin can switch tenants. A tenant user must remain within their single assigned tenant, even if they manipulate request parameters or frontend state. |
| BR-3 | **Published version protection** | Editing a published article creates a draft version while the live version remains unchanged until the new version is approved and published. |
| BR-4 | **Approval security** | Users without review permission cannot approve or reject; self-approval is blocked by default. |
| BR-5 | **Revoked approval** | If approval is revoked or the scheduled version is no longer eligible, the scheduler must skip publication. |
| BR-6 | **Concurrent publishing** | Two simultaneous publish attempts must result in one effective publication and consistent audit/history records. |
| BR-7 | **Translation independence** | An approved English version may be published while its Portuguese translation remains in review. |
| BR-8 | **Version restoration** | Restoring version 1 when version 3 is current creates version 4 containing version 1's snapshot. |

## 14. Submission Requirements `[PDF p.4]`

- SUB-1: **Git repository** containing frontend and backend source code.
- SUB-2: **README** with setup instructions, environment variables, and run commands.
- SUB-3: **API documentation** (Swagger/OpenAPI preferred).
- SUB-4: **Test login credentials** for the roles and tenant access implemented.
- SUB-5: Brief explanation of **architecture, assumptions, and key design decisions**.
- SUB-6: List of **completed features, known limitations, and features left incomplete**.

## 15. Ambiguities (not specified by the PDF)

These points are unclear or unstated in the PDF. **All of them are resolved** in [assumption-and-clarifications.md](assumption-and-clarifications.md). Those resolutions are implementation assumptions, not PDF requirements, and the README (SUB-5) summarises them as such.

| # | Area | What is unclear |
|---|---|---|
| A-1 | Content status values | The PDF uses "draft", "pending approval/in review", "approved", "rejected", "scheduled", "published", and "unpublish", but never defines the full status set or which transitions are allowed. |
| A-2 | Status level | It is not stated whether `status` lives on the content item, on each version, or both. LOC-2 says approval/publication status is tracked per language; versions are what get submitted/approved/published. |
| A-3 | "Meaningful content update" | VER-1 does not define what counts as meaningful (e.g. whether a save with no field changes creates a version). |
| A-4 | Configurable permissions | TEN-2 requires "configurable permissions" but does not define permission granularity, the permission list, or whether custom roles can be created vs. only reconfiguring the five roles. |
| A-5 | Self-approval rule configuration | APR-5 refers to a "configured" rule with a default, but not where it is configured (per tenant, platform-wide) or who may change it. |
| A-6 | Revoking approval | BR-5 mentions approval being "revoked", but no revoke operation, actor, or UI is specified elsewhere. |
| A-7 | Unpublish | Publishers may "unpublish where permitted"; the permission condition and resulting state are not defined. |
| A-8 | "No longer eligible" | BR-5 does not enumerate what makes a scheduled version ineligible (e.g. a newer version published, content deleted, schedule cancelled). |
| A-9 | Delete semantics | CNT-1 allows deletion "where permitted" but does not specify hard vs. soft delete, who may delete, or the effect on versions, schedules, and audit history (which VER-4 says must not be deleted by restoration). |
| A-10 | Roles per user | Not stated whether a tenant user may hold more than one role (e.g. Editor + Reviewer) within their tenant. |
| A-11 | Super Admin in-tenant actions | Super Admin accesses tenant data "through authorized platform-level controls"; whether that includes performing editor/reviewer/publisher actions is not stated. |
| A-12 | Supported languages | Only English and Portuguese appear (as an example in BR-7). The full language list and how it is configured are not specified. |
| A-13 | Translation group model | LOC-1 allows linking variants to "a common content item **or** translation group" — either model is acceptable; the choice is left open. |
| A-14 | Slug uniqueness scope | CNT-4 says "within the relevant tenant and language scope" — interpreted as tenant + language, but whether two languages in the same translation group may share a slug is not stated. |
| A-15 | Content settings / platform configuration | Tenant Admin manages "content settings" and Super Admin manages "platform-level configuration"; neither is defined. |
| A-16 | Search / sort fields | Which fields are searchable and sortable is not specified. |
| A-17 | Content type & category | Allowed values (free text vs. fixed list vs. tenant-configured) are not specified. |
| A-18 | Dashboard counting unit | Whether totals count content items, language variants, or versions — and whether they are per tenant (implied by "tenant dashboard") — is not specified. |
| A-19 | Audit log UI | Audit logs must be recorded, but no audit-log viewing screen is listed among the expected screens. |
| A-20 | Who can restore | VER-3 says "authorized users" without naming roles. |
| A-21 | Rejected versions | What happens after rejection (resubmit the same version vs. edit to create a new version) is not specified. |
| A-22 | Token handling | Expired/invalid tokens must be handled; token lifetime and whether refresh tokens are needed are not specified. |
| A-23 | Scheduling time zone | Time zone handling for "future date and time" is not specified. |
| A-24 | User creation | Tenant Admin "manages members"; whether members are created, invited, or only seeded is not specified. TEN-1 permits seeding. |
| A-25 | Scheduler mechanism | "NestJS scheduled worker or queue" is given as an example; polling interval and technology are open. |
| A-26 | Multiple schedules | Whether more than one pending schedule may exist per content/language at once is not specified. |
