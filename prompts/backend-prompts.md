# Backend Prompts

## Prompt 1 — Requirements and planning documents

@"/Users/sahilthakur/Documents/Mern_Task_Sahil_Grewal (1) (1).pdf"
we are starting a neew aipxperts assignment: Advanced content delivery & publishing platform.

the original assignment pdf is attached. treat it as the auhorative specification. carefully read all four pages, including tables, business rules, frontend requirements. before any application implementation, prepare the project's permanent requirement and planning documents. first inspect the workspace. Do not modify or delete anything outside this project.

create the following:

1. docs/assignment-requirements.md

  document the complete assignment requirements from the pdf, preserving its terminology and meaning.

cover:
objective and preferred tech stack.
all 5 roles : super admin, tenant admin, editor, reviewer and publisher.
authentication and tenant access rules.
tenant and role management.
content managment fields and operations.
immutable content versioning and restoration.
approval and rejection workflow, including self-approval restrictions.
scheduled publishing, cancellation, idempotency and revalidation.
language variants and independent language workflows.
dashboard statistics and audit logs.
all frontend screens and expected UI states.
every important business rule anf edge case from page 4.
submission requirements.

do not silently omit requirements or replace them with assumptions. if any details is unclear, explicitly identify it as an ambiguity.

2. docs/implementation-checklist.md

  convert every requirement into actionable implementation tasks.

organize tasks into:
project foundation
authentication and tenant isolation
tenant and role management
content management
versioning and restoration
approval workflow
scheduled publishing
localization
dashboard and audit logs
frontend
testing and submission

add a status to each task: pending, in_progress, completed or deferred

initially mark all task pending. do not claim any feature is implemented.

3. agents.md

  create project-level instructions covering:
nextjs+typescript frontend.
nestjs+typescript backend.
mongodb+mongoose.
secure backend-enforced tenant isolation.
backend authorization and validation.
maintainable architecture without overengineering.
meaningful automated tests.
never expose secrets.
read the assignment requirements and checklist before implementation.
update the checklist as feature are completed.

some important rules:
pdf is the source of truth.
do not start coding or scaffold the application yet.
do not invent additional assignment requirements.
preserve all the original business rules.
keep the solution appropriate for the 3-4 hour assignment duration.
create only useful documents avoid unnecessary documentation files.

and append this entire prompt verbatim to prompts/backend-prompts.md.

at completion, confirm that all 3 documents exist and that the complete pdf requirements have been captured. implement these documents directly in the workspace.

## Prompt 2 — Resolve ambiguities and finalize architecture

now read :
agents.md
docs/assignment-requirements.md
docs/implementation-checklist.md

review all ambiguities identified in the requirements.

resolve every ambiguity yourself using these rules:

1. explicit pdf requirements always take priority.
2. preserve explicitly stated defaults, especially the default prohibition on self-approval.
3. for unspecified technical details, choose the simplest, secure and maintainable implementation suitable for a 3-4 hrs assignment.
4. for unspecified business behaviour, choose a reasonable assumption that doesn't contradict the pdf.
5. never weaken token isolation, backend authorization, version immutability, approval security or publishing integrity.
6. clearly distinguish pdf requirements fro our implementation assumptions.



create or update docs/assumption-and-clarifications.md with the final decisions and brief rationale. there must be no pending clarification question.

once decisions are documented. finalize docs/architecture.md covering project structure, nestjs modules, mongodb models and indexes, tenant context, authorization, api design, versioning, approval workflow , scheduled publishing, localization and testing.

update agents.md if necessary so implementation follow these decisions.
do not install pacakges or start application coding yet.

append this complete prompt verbatim to prompts/backend-prompts.md.

implement these documentation changes directly in the workspace. finish with a concise summary of the final architecture decisions and confirm that no clarification is pending.

## Prompt 3 — Architecture decisions (transactions, cookie auth, audit) and project foundation scaffolding

before scaffolding incorporate these 3 decisions from the finalized architecture:

1. mongodb transaction and audit consistency

use mongodb transaction for critical operations where business state changes and audit/history records must succeed or fail together.
ensure the local mongodb configuration supports transactions (replica set if required)
do not treat mandatory audit logging as optional.
if any operation can't use a transaction document the consistency limitation and safe fallback.

2. authentication and token storage

do not use localstorage for jwt storage.
prefer httponly cookies with appropriate samesite and secure settiings.
ensure frontend/backend cookie credentials, CORS and CSRF handling are compatible.
implement a proper logout flow consistent with the selected authentication design.
keep the solution practical for the assignment timeline.

3. audit logging vs audit screen

backend audit recording for required business actions is mandatory.
record tenant, actor, action, target record and timestamp.
a dedicated audit log viewing screen is optional and must be deferred before compromising core features or the deadline.

update the architecture and assumptions docs only if these decisions are not already accurately recorded. don't create duplicate documentation or repeat completed work.




continue with the scaffolding and verification tasks in the below prompt

now initialize the actual application workspace using the finalized architecture.

before starting read:
agents.md
docs/assignment-requirements.md
docs/implementation-checklist.md
docs/assumptions-and-clarifications.md
docs/architecture.md

implement the project foundation:

1. create a clean root structure with:

     client/ - for next.js frontend.
     server/ - for nestjs backend.
    docs/, prompts/ and reviews/.

2. scaffold:

    next.js with typescript, app router and tailwind css.
nestjs with typescript and the architecture's selected testing configuration.
mongodb/mongoose integration dependencies only where needed.

3. set up:

 root .gitignore
root git repo if one does not already exist.
appropriate package scripts.
clean starter code without unnecessary demo components.
backend health endpoints.
basic frontend landing page confirming the application runs.

4. follow the architecture document's decisions exactly. do not introduce a different architecture or unnecessary dependencies.
5. verify:

frontend and backend dependencies install successfully.
frontend and backend production build passes.
existing test pass.

6. don't implement authentication, tenant management or business features yet.
7. do no modify anything outside this workspace.
8. do not create or populate real .env secrets. keep configuration examples aligned with actual code.

update the implementation checklist only for foundation tasks genuinely completed.

append this entire prompt verbatim to prompts/backend-prompts.md

implement directly in the workspace. at completion, provide the exact project structure, installed technology versions, build/test results and any blockers. don't stop at reccomendations.

## Prompt 4 — Authentication, tenant management and authorization foundation

now implement the authentication, tenant management and authorization foundation using the existing project architecture.

before coding, inspect the actual workspace and read:
agents.md
docs/assignment-requirements.md
docs/implementation-checklist.md
docs/assumptions-and-clarifications.md
docs/architecture.md
existing frontend and backend source files.

don't recreate or overwrite completed scaffolding. follow the existing architecture and actual configuration.

1. Authentication

implement:
user regisatration/login as appropriate for the assignment's roles and seed setup.
secure password hashing.
JWT authentication using httponly cookies never store JWTs in localstorage.
cookie settings appropriate for local development and production.
correct frontend/backend credential handling and CORS configuration.
logout by clearing the authentication cookie.
token expiry and invalid-token handling.
authenticated endpoint.

2. Tenant isolation

implement backend-enforced tenant context:
every tenant-scoped request must derive and validate the active tenant from the authenticated user/session context.
ordibnary tenant users must never be able to select or switch tenants.
only super admin may switch to an authorized tenant.
never trust a client-supplied tenant id without validating authorization.
enforce tenant filtering in every relevant database query.
prevent cross-tenant access even when a user guesses or changes another tenant's record id.

3. roles and permissions

implement the 5 roles defined in the assignment:
super admin, tenant admin, editor, reviewer, publisher

implement reusable backend guards/decorators or the equivalent selected in the architecture. enforce permissions at API level, not merely through frontend visibility.

support tenant-specific role/permission condiguration where required by the architecture. apply the documented self-approval default: editors can't approve their own submissions.

4. tenant and user management

implement the essential APIs/services for:
listing and managing tenants (Super Admin).
managing tenant users and their roles (tenant admin, within their own tenant).
assigning users to the correct tenant.
super admin tenant switching.
rejecting unauthorized croess-tenant operations.

5. seed and development access

create a safe development seed mechanism that provides:
atleast 2 tenants
super admin
tenant admin users for both tenants.
users covering editor, reviewer and publisher roles.
documented test credentials for each role.

keep seed credentials development-only and configurable. never commit real secrets.

6. audit and consistency

record mandatory audit events for relevant tenant, user, role and permission changes, including tenant, actor, action, target and timestamp.

use mongodb transactions for critical operations that require state changes and audit records to remain consistent, provided the configured mongodb deployment supports them. verify local transaction support before relying on it. don't silently claim transactional guarantees if unavailable.

7. frontend integration

implement the minimum functional authentication experience:
login page
authenticated session handling
protected application routes
role-aware navigation/access
super admin-only tenant switcher
clear loading, validation and error states.

do not build unrelated dashboard or content-management features in this phase

8. verification

add meaningful tests for:
successful and failed authentication.
invalid/expired tokens
role-based access restrictions
tenant isolation between 2 tenants
unauthorized tenant switching
cross-tenant record access using manipulated IDs
tenant user-management permissions

run the frontend and backend production builds and relevant tests. fix failures introduced by this implementation.

9. project tracking

update docs/implementation-checklist.md only for genuinely completed items
update assumptions/architecture doc only if implementation requires a real change.
save this entire prompt verbatim in prompts/backend-prompts.md

implement directly in the workspace. at completion, summarize the implemented functionality, important changed files, test/build results and any incomplete requirements. don't stop at recommendations.

## Prompt 5 — Content management, versioning, localization and approval workflow

continue implementing the application. 2 hrs of the assignment time have already elapsed, so prioritize completing the required working functionality efficiently.

before coding, imspect the existing implementation and read:
agents.md
docs/assignment-requirements.md
docs/implementation-checklist.md
docs/architecture.md
relevant existing frontend and backend source files.

preserve completed authentication, tenant isolation and RBAC. do not rewrite working functionality.

1. content management

implement tenant-scoped content management:
create, view, edit, search, filter and delete content according to permissions.
fields: title, slug, body/description, content type, category, tenant, creator, timestamps and status.
pagination, sorting, status and language filters.
slug uniqueness. within the appropriate tenant and language scope.
enforce permission and tenant isolation on every API operation.

2. immutable versioning

implement:
every meaningful content update creates a new immutable version.
store version number, content snapshot, author and timestamp.
version history retrieval.
restore an earlier version by creating a new version from its snapshot. never overwrite historical versions.
editing already-published content must create a draft without changing the currently published version.
ensure the published version remains independently identifiable.

3. localization

implement language variants:
link translations through a shared content/translation group.
each language has independent content versions, approval status and publication status.
support filtering by language.
publishing or approving one language must not affect another language.

4. approval workflow

implement:
editor submits a specific version for review.
reviewer can approve or reject that version.
rejection requires a reason.
store revirewer, decision, comments and timestamp.
only an approved version may be published or scheduled.
enforce the configured self-approval policy, editors must not approve their own submissions by default.
ensure approval applies to the exact submitted version not subsequently edited content.
record required audit events.

5. frontend

implement functional screens for:
content list with search, filters and pagination.
content create/edit form with language selection.
version history and restore.
approval queue with approve/reject actions and mandatory rejection reason.
role-aware actions and useful loading, empty, validation and error states.

reuse existing authentication and API infrastructure. don't build decorative placeholder screens.

6. tests and consistency

prioritize tests for:
tenant isolation on content operations.
content permissions.
version creation and immutability.
restoring an older version creates a new version.
published content remains unchanged when a draft is edited.
independent language versions and publication states.
approval/rejection permissions and self-approval prevention.
rejection reason validation.
only approved versions can proceed to publishing.

use transaction for critical multi-document operations when supported by the configured mongodb deployment. do not claim guarantees that are not implemented.

7. time and scope control

do not implement scheduled publishing in this phase it will be the next consolidated phase.
don't add optional features or unnecessary dependencies.
do not spend excessive time on exhaustive tests or refactoring unrelated working code.
fix build-breaking issues and critical security/data-integrity problems first.
keep the implementation aligned with the original assignment pdf.

8. tracking and verification

update docs/implementation-checklist.md for genuinely completed items.
save this entire prompt verbatim in prompts/backend-prompts.md
run relevant test and frontend/backend production builds. fix failures introduced by this phase.
don't modify anything outside this workspace.

implement directly in workspace. at completion, report implemented features, build/test results and remaining incomplete requirements. don't stop at recommendations.

## Prompt 6 — Scheduled publishing, dashboard, frontend completion, security hardening and submission readiness

keep implementing the application. this is the final major implementation phase. preserve all completed functionality and inspect the actual implementation before making changes.

read the existing requirements, architecture, implementation checklist and relevant source files.

time is limited but do not compromise mandatory functionality , security or data integrity.

1. scheduled publishing

implement:
publishers can schedule only approved content versions for a future date/time.
store the exact version and language variant being scheduled.
implement a nestjs background worker using the existing architecture.
revalidate approval and version eligibility immediately before publishing.
support schedule cancellation and publication history.
ensure idempotency and concurrency protection so duplicate worker runs can't publish the same version twice.
ensure one language's publication never changes another language's state.
record scheduling, cancellation and publishing audit events.

avoid unnecessary infrastructure such as redis or external queues.

2. dashboard and frontend completion 

implement:
tenant-scoped counts for drafts, pending approval, approved, published and scheduled content.
functional scheduling and cancellation screens.
publication history.
complete the required content and approval workflows.
role-aware actions and navigation.
loading, empty, validation and error states.
super admin tenant switching must continue working.

don't create decorative placeholder functionality

3. security hardening

inspect the actual backend and implement or fix any missing requirements.
helmet security headers.
rate limiting, especially login and authentication endpoints.
correct CORS configuration.
DTO validation and rejection of unexpeected fields.
safe input handling and centralized exception handling without exposing stack traces or internal details.
secure password hashing and httponly JWT cookies, never store tokens in localstorage.
correct authentication, authorization and tenant isolation on every protected API.
safe pagination limits and effiecient database queries.
appropriate mongodb indexes.
protect sensitive configuration and ensure secrets are not committed.
correct cookies, CSRF and logout handling for the selected authentication design.

do not merely add dependencies. verify that each protection is actually configured and effective.

4. data integrity and business rules

verify and fix:
immutable content versions.
editing published content does not alter its ;live version.
restoring a historical version crates a new version.
approval applies to the exact submitted version.
editors can't approve their own submissions by default.
only eligible approved versions can be published.
scheduled publishing is atomic and idempotent.
audit records are maintained for mandatory business actions.
critical state changes and audit/history records use transactions where supported by the actual mongodb deployment.

don't claim guarantees that are not implemented.

5. tests

prioritize meaningful tests for:
authentication, rate limiting and authorization.
cross-tenant access prevention.
content versioning and approval rules.
localization independence.
scheduling, cancellation and duplicate publishing.
rejection of invalid or unauthorized requests.
critical integration flows.

fix critical failures rather than spending time on unrelated refactoring.

6. submission readiness

complete the required readme and doc
exact setup, env variables and run commands.
development seed instructions and test credentials for all required roles and 2 tenants.
swagger/API doc if selected in the architecture
architecture, assumptions, implemented features, limitations and incomplete requirements.
ensure no real secrets are committed.

7. verification and tracking

run frontend and backend production builds.
run relevant frontend and backend tests.
fix buold-breaking and critical security/ data-integrity failures.
updates docs/implementation-checklist.md only for genuinely completed requirements.
save this prompt verbatim in prompts/backend-prompts.md
don't start another review cycle yet.
don't modify anything outside this workspace.

implement directly in workspace. at completion provide actual build/test results, completed and incomplete requirements, setup instructions, seed credential location and git status. don't stop at recommendations.

## Prompt 7 — Fix independent review findings

codex has completed its independent review of this project against the original pdf of assignment.

read the review findings directly from the existing files in reviews/. Also inspect the implementation checklist and relevant source code.

fix process:

1. verify each open finding against the actual source code and assignment requirements.
2. fix all genuine critical and high priority findings first.
3. fix genuine medium findings wherever they affect mandatory requirements , security, data integrity and core functionality.
4. don't waste time fixing false positives or already-resolved findings.
5. preserve all working features and avoid unnecessary rewrites.
6. pay particular attention to authentication, guards, pipes, decoartors, tenant isolation, helmet, rate limiting, validation, versioning, approval, scheduling, audit logging and sb consistency.
7. add or update regression tests for important fixes.
8. after fixing each finding, update its status in the shared review/task-board file to fixed only after verifying the fix.
9. update the implementation checklist accurately.


final verification
run backend tests, frontend tests where available and both production builds.

don't claim success for checks that were not actually run.

save this entire prompt verbatim in prompts/backend-prompts.md

don't start another review cycle automatically.
don't modify anything outside workspace.
implement fixes directly. at completion summarize fixed findings open findings, test/build results and any submission blocking issues

## Prompt 8 — Final submission-readiness check

Perform a final submission-readiness check against all six submission requirements in the assignment.
Inspect the actual workspace and verify:

1. Git repository contains frontend and backend source code.
2. README has complete setup, environment variables, and run commands.
3. Swagger/OpenAPI documentation is implemented and accessible.
4. Test credentials cover all implemented roles and tenant access.
5. Architecture, assumptions, and key design decisions are documented.
6. Completed features, known limitations, and incomplete features are clearly listed.

Fix any missing documentation or submission-related gaps without changing working business logic unnecessarily. Never include actual secrets in documentation. Verify all links, commands, credentials, and documentation against the real implementation. Save this prompt in the appropriate prompt-history file and report any remaining gaps.
