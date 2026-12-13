perform one independent final review of the whole application against the original assiment reuirements.


first inspect:

original assignment pdf

agents.md

docs/assignment-requirements.md\
docs/implementation-checklist.md\
docs/architecture.md

docs/assumption-and-clarification.md\
relevant existing frontend and backend source files.\
existing tests and readme.


don't modify application code during this review.


review priorities

1. assignment completeness

verify every mandatory pdf requirement against actual implementation.

identify missing, incomplete or placeholder functionality.


2. security

JWT authentication and httponly cookie handling.

helmet and rate limiting.

DTO validation pipes and safe input handling.

authenntication and authorization guards.

role/permission decorators and enforcement.

tenant context derivation and cross-tenant isolation.

super admin-only tenant switching.

password hashing, CORS, CSRF and safe exception handling.

secrets and configuration safety.


3. nestjs architecture

appropriate modules, controllers and services.

guards, pipes, decorators, interceptors and exception filters where applicable.

proper dependency injection and separation of concerns.

avoid unnecessary abstractions.


4. business logic and data integrity

immutable versioning and restoration.

approval of exact versions and self-approval prevention.

independent language variants.

published-version protection.

scheduled publishing, cancellation. revalidation and idempotency.

audit logging anf transaction consistency where supported.


5. database and performance

mongodb schemas and indexes.

tenant-scoped queries.

pagination limits, sorting and filtering.

race conditions and duplicate operations.


6. testing and submission

meaningful positive, negative, edge-cases and integration coverage.

frontend/backend production build status.

readme accuracy, swagger, seed credentials and setup instructions.


findings format

create or update one shared review/task-board file in reviews/

for every genuine finding include:

priority: critical, high, low, medium

exact file and affected functionality

what is wrong and why it matters

recommend fix

status: open

don't report speculative issues as confirmed findings. distinguish verified defects from requirements that couldn't be verified.


don't modify source code, automatically fix findings or start another review cycle.


save this review pronmpt verbatim in the appropriate prompt-history file.


at completion summarize the overall assessment critical/high findings, remaining requirements and build/test results. be thorough but avoid unnecessary commentary.
