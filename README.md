# Helpdesk NestJS API

Backend for a helpdesk platform, built with NestJS 11, TypeORM, and PostgreSQL. It provides cookie-based authentication, refresh-token sessions, role and permission checks, branches, password recovery, database auditing, encrypted file storage utilities, health checks, ticket workflows, conversation, SLA tracking, and versioned technical documentation.

> Current scope: authentication, fixed-role account provisioning, self-service profiles, branches, support teams, categories, SLA policies, tickets, conversation, history and encrypted attachments are implemented. English is the default language for code, API descriptions, errors and documentation.

## Features

- JWT access and refresh tokens delivered only through HttpOnly cookies.
- Configurable token expiration and a five-session default limit.
- Refresh tokens stored as SHA-256 hashes and compared in constant time.
- Password recovery by email with single-use reset tokens.
- BCrypt password hashing, AES-256-GCM encrypted email addresses, and keyed email hashes for lookup and uniqueness.
- CASL-based role and permission checks.
- Automatic, sanitized audit logs for database mutations.
- Client IPs stored in audit logs only as SHA-256 hashes.
- AES-256-GCM envelope encryption for stored files.
- File validation by size, extension, MIME type, and byte signature.
- Global validation, error responses, rate limiting, CORS, Swagger, and database-aware health checks.
- Structured Pino request and application logs with daily file rotation, retention, redaction, and request IDs.
- Optional OpenTelemetry export for structured logs, traces, and metrics over OTLP.
- Validated environment configuration and versioned TypeORM migrations.
- Unit tests, Docker assets, CI workflow, OpenAPI contract, and DBML schema.

## Technology

- Node.js 22.15+ and NestJS 11
- TypeScript, TypeORM, and PostgreSQL
- JWT, BCrypt, CASL, Nodemailer, Pino, OpenTelemetry, and Node.js Crypto
- Jest, Supertest, Swagger/OpenAPI, Docker, and GitHub Actions

## Authentication model

| Cookie          | Purpose                          | Default lifetime |
| --------------- | -------------------------------- | ---------------: |
| `access_token`  | Authenticates protected requests |       15 minutes |
| `refresh_token` | Renews the access token          |          30 days |

Both cookies use `HttpOnly`, `SameSite=Strict`, and `Path=/`. Set `COOKIE_SECURE=true` in production. Browser clients must include credentials, for example `credentials: "include"` with `fetch`.

Tokens are not returned in response bodies. A successful login returns only the access-token expiration and basic user information.

## Requirements

- Node.js 22+
- npm 10+
- PostgreSQL 16+
- Docker with Compose for the container workflow

## Local configuration

Copy the example file and replace all placeholder secrets:

```bash
cp .env.example .env
```

Important settings:

```env
NODE_ENV=development
PORT=4321

LOG_LEVEL=info
LOG_PATH=logs
LOG_RETENTION_DAYS=15
LOG_FILE_ENABLED=true

OTEL_ENABLED=false
OTEL_SERVICE_NAME=helpdesk-nestjs
OTEL_SERVICE_VERSION=0.0.1
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317
OTEL_EXPORTER_OTLP_PROTOCOL=grpc
OTEL_METRIC_EXPORT_INTERVAL_MS=10000

DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=change-me
DB_NAME=helpdesk
DB_SYNC=false
APPLY_MIGRATIONS_ON_STARTUP=true
SEED_DATABASE_ON_STARTUP=true

ADMIN_EMAIL=admin@example.com
ADMIN_PASSWORD=replace-with-a-strong-admin-password
ADMIN_NAME=Admin
ADMIN_BRANCH=ALL

JWT_SECRET=use-a-long-random-access-secret
JWT_REFRESH_SECRET=use-a-different-long-random-refresh-secret
JWT_RESET_SECRET=use-a-different-long-random-reset-secret
JWT_ACCESS_EXPIRATION_MINUTES=15
JWT_REFRESH_EXPIRATION_DAYS=30
JWT_RESET_EXPIRATION_MINUTES=15

FIELD_ENCRYPTION_KEY=<32-byte-key-in-base64>

ORIGIN=http://localhost:3000
COOKIE_SECURE=false
FRONTEND_URL=http://localhost:3000

MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_SECURE=false
MAIL_USER=
MAIL_PASS=

FILE_PATH=uploads
FILE_MAX_BYTES=10485760
FILE_ENCRYPTION_KEK=
```

Generate both 32-byte encryption keys with:

```bash
openssl rand -base64 32
```

Do not rotate `FIELD_ENCRYPTION_KEY` or `FILE_ENCRYPTION_KEK` without migrating the encrypted data. Losing `FIELD_ENCRYPTION_KEY` makes email addresses unreadable and changes their lookup hashes. In production, all JWT secrets must contain at least 32 characters and the reset secret must differ from the access and refresh secrets.

## Install and run

```bash
npm ci
npm run build
npm run start:dev
```

The API listens on `http://localhost:4321` by default.

- Swagger UI: `/docs` in development
- Health check: `/health`

When `APPLY_MIGRATIONS_ON_STARTUP=true`, committed migrations are applied while Nest initializes TypeORM. The application then runs the idempotent database seed before opening the HTTP port when `SEED_DATABASE_ON_STARTUP=true`. The seed creates the configured admin branch, missing roles, synchronizes permissions and role assignments, and creates the initial administrator when all `ADMIN_*` values are configured.

## Frontend integration

[docs/openapi.yaml](docs/openapi.yaml) contains the implemented HTTP contract. [docs/frontend-integration.md](docs/frontend-integration.md) documents provisioning, authorized user selection, assigned work, branch editing, validation and profile/session behavior. [docs/system-flow.md](docs/system-flow.md) explains the complete support workflow.

The backend includes `GET /tickets/my-pending`, fixed-role `POST /user/requester|agent|manager|admin`, authorized team/requester searches, full branch addresses and `PATCH /branches/:branchId`, plus `GET/PATCH /users/me`. Ticket descriptions are limited to 5,000 characters; team/category descriptions to 1,000. User searches decrypt only authorized candidates in memory before matching and pagination, capped at 10,000 candidates per request; larger directories return 422 and require indexed search.

Apply `AddBranchAddressAndAuthVersion1796313600000` before starting the updated API. It adds nullable branch addresses (legacy rows retain null) and credential `authVersion`. Previously issued tokens lack the new claims and require login. Email/password changes require authentication within five minutes, revoke all refresh sessions, increment the version checked by both guards and clear authentication cookies. Refresh preserves the original login timestamp. Name-only profile changes preserve the session.

## Database migrations

Create a migration after changing entities:

```bash
npm run migration:generate -- src/database/migrations/DescribeChange
```

Apply committed migrations:

```bash
npm run typeorm:run
```

`DB_SYNC` should remain `false` outside disposable local databases.

The helpdesk entity migration merges profile fields into `user`, creates the ticket/support/SLA tables, and renames join tables while retaining their memberships. Legacy profiles are kept in `_legacy_profile` for rollback, including records with no user link. Existing users without a name receive `User <uuid>` until their name is updated. Nonempty department names are trimmed and consolidated into the global catalog.

The migration rejects users or sessions without credentials, oversized legacy profile names/departments, and duplicate roles/permissions before converting data. User creation now requires `name` (up to 200 characters). Ticket, catalog, conversation and SLA controllers and workflow services are implemented.

## API endpoints

| Method         | Route                                    | Authentication                             | Description                                  |
| -------------- | ---------------------------------------- | ------------------------------------------ | -------------------------------------------- |
| `POST`         | `/auth/sign-up`                          | Manager/admin with `user.create`           | Create a requester account (compatibility)   |
| `POST`         | `/auth/login`                            | Public                                     | Authenticate and create a session            |
| `POST`         | `/auth/refresh`                          | Refresh cookie                             | Renew the access token                       |
| `POST`         | `/auth/logout`                           | Public                                     | Revoke the current session and clear cookies |
| `GET`          | `/auth/validate`                         | Access cookie                              | Return the authenticated user                |
| `POST`         | `/auth/forgot-password`                  | Public                                     | Request password recovery                    |
| `POST`         | `/auth/reset-password`                   | Public                                     | Reset a password and revoke active sessions  |
| `POST`         | `/branches/create`                       | Manage permission and admin branch         | Create a branch                              |
| `GET`          | `/branches`                              | Public                                     | List non-administrative branches             |
| `GET`          | `/branches/all`                          | Manage permission and admin branch         | List every branch                            |
| `PATCH`        | `/branches/:branchId`                    | Manage permission and admin branch         | Update branch name/address                   |
| `POST`         | `/user/requester`, `/user/agent`         | Manager/admin with `user.create`           | Provision a fixed-role account               |
| `POST`         | `/user/manager`, `/user/admin`           | Admin with `user.create`                   | Provision a privileged account               |
| `GET`, `PATCH` | `/users/me`                              | Access cookie, every role                  | Read/update own profile                      |
| `GET`          | `/users/requesters`                      | `ticket_on_behalf.create` and branch scope | Search requesters                            |
| `GET`          | `/support-teams/:teamId/available-users` | `support_team.update`                      | Search eligible nonmembers                   |
| `GET`          | `/tickets/my-pending`                    | `ticket_support.update` and support scope  | List own active assignments                  |
| `GET`          | `/health`                                | Public                                     | Check API and database availability          |

Catalog CRUD, ticket workflow, conversation, history, attachment and SLA routes are detailed in [docs/openapi.yaml](docs/openapi.yaml).

Public authentication routes are limited to five requests per five minutes. The global limiter allows five requests per minute by default.

### Login example

```bash
curl -c cookies.txt \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"strong-password"}' \
  http://localhost:4321/auth/login

curl -b cookies.txt http://localhost:4321/auth/validate

curl -b cookies.txt -c cookies.txt -X POST \
  http://localhost:4321/auth/refresh
```

### Password recovery

`POST /auth/forgot-password` uses a generic success response when email delivery is available, whether or not the account exists. The reset token is tied to the current password hash and credential version; changing email/password invalidates previously issued reset links. After one successful use, the same token no longer works. Resetting a password revokes all active refresh sessions and increments the version checked by access/refresh guards.

## Roles and permissions

The startup seed creates `admin`, `manager`, `agent`, and `user` roles. CASL policies are declared in `src/permissions/permissions.map.ts`. The `manage.manage` permission bypasses endpoint-specific checks.

All new endpoints are protected by default. Apply `@Public()` only when anonymous access is intentional, and use `@CheckPolicies(...)` for authorization rules.

## Auditing

TypeORM inserts, updates, and deletes are written to `audit_log`. Passwords, tokens, secrets, authorization data, cookies, credentials, hashes, encrypted values, and keys are recursively redacted. Cyclic structures are handled safely. Request IP addresses are hashed before persistence.

Apply the migrations before enabling writes after upgrading to this version.

## Logs

Pino replaces the default NestJS logger while using the same readable output convention as the base ASP.NET application: `[timestamp level] [trace/span] context message`. When `LOG_FILE_ENABLED=true`, events are written as text under `LOG_PATH` in daily `log.<date>.<number>.txt` files. At most `LOG_RETENTION_DAYS` matching files are retained, including files created before an application restart. Informational NestJS bootstrap events are suppressed, exception stacks are written below their messages, HTTP requests receive an `x-request-id`, and `/health` is excluded from automatic request logs.

Authentication, user, branch, email, encrypted-file, and scheduled-service operations log their relevant start, success, warning, and failure events. These messages use internal identifiers only when needed for diagnostics and never include email addresses, passwords, cookies, or tokens.

Authorization headers, cookies, passwords, tokens, plaintext request emails, encrypted emails, and email hashes are redacted when those properties are present in a log record. Application code must still avoid logging whole DTOs or other personal data.

## OpenTelemetry

Set `OTEL_ENABLED=true` to send Pino logs, traces, and metrics to any OTLP-compatible collector or backend. The instrumentation covers inbound and outbound HTTP, NestJS, PostgreSQL, and the Node.js runtime. `/health` is omitted from traces to reduce noise, and request-scoped Pino events include `trace_id` and `span_id` for correlation.

Both `grpc` and `http/protobuf` are accepted through `OTEL_EXPORTER_OTLP_PROTOCOL`. Use port `4317` for gRPC or `4318` for HTTP/protobuf unless your collector specifies another endpoint. Standard `OTEL_EXPORTER_OTLP_HEADERS` can be used when the remote backend requires authentication.

No Grafana, collector, or telemetry backend is embedded in this repository. Point `OTEL_EXPORTER_OTLP_ENDPOINT` to your existing OpenTelemetry Collector, Grafana Alloy, Grafana Cloud, or another compatible service.

## Sensitive database fields

Credential email addresses are normalized and encrypted with AES-256-GCM before persistence. A separate HMAC-SHA-256 value supports indexed login, uniqueness checks, and password recovery without decrypting every row. Plaintext email addresses are produced at authorized response/email-delivery boundaries and during bounded authorized user searches in memory. They are not included in JWT claims.

## Encrypted file storage

`FileStorageService` and `FileValidatorService` are exported by `UploadModule`. Supported formats are PDF, PNG, JPG/JPEG, GIF, WebP, DOCX, XLSX, and TXT.

Each file receives a random data encryption key. File data and that key are authenticated with AES-256-GCM; the data key is encrypted by `FILE_ENCRYPTION_KEK`. Stored filenames are random UUIDs and files are created with restrictive permissions.

Ticket attachments use `POST /tickets/:ticketId/attachments` and authorized metadata/download routes. The controller enforces request-level upload limits; the service checks ticket/comment visibility, file signatures and ownership, sets safe download headers, and removes newly written files after transaction rollback.

## Tests

```bash
npm test
npm run test:cov
npm run test:e2e
```

The unit suite covers configuration validation, audit sanitization, file signatures, and authenticated encryption. See [TESTS.md](TESTS.md) for test architecture and troubleshooting.

## Docker

```bash
docker compose up --build
docker compose down
```

Compose exposes the API on port `4321` and PostgreSQL on host port `5433`. See [DOCKER.md](DOCKER.md) for configuration and operational notes.

## Technical documentation

- [System workflow](docs/system-flow.md)
- [OpenAPI contract](docs/openapi.yaml)
- [Database reference model](docs/helpdesk.dbml)
- [Testing guide](TESTS.md)
- [Docker guide](DOCKER.md)

## Database model

[docs/helpdesk.dbml](docs/helpdesk.dbml) documents the implemented entity model, grouped by responsibility. Database changes are applied through versioned migrations.

- **People and access:** `user` contains personal data, `credential` contains authentication data, and `refresh_token` represents sessions. Roles grant permissions through `user_role` and `role_permission`.
- **Organization:** branches are units linked to users through `user_branch`. Departments are a global catalog: Finance is registered once and shared by users from different branches. Support teams group people who handle requests and are separate from departments and access roles.
- **Tickets:** each ticket identifies its requester, branch and optional team, current assignee and category. Comments, attachments and an immutable event history describe the service interaction. Optional SLA uses a policy and a copied resolution deadline on the ticket.
- **Audit:** `audit_log` records technical data changes; `ticket_history` describes the ticket timeline.

Catalog entities share a single `BaseEntity` with `id`, `createdAt`, `updatedAt` and nullable `deletedAt`. `isActive` controls availability for new use, while `deletedAt` controls soft deletion. Historical records and join tables retain their own documented fields.

Personal fields are consolidated into `user`; there is no separate `profile` in the reference model. Credential email uniqueness applies only to rows where `deletedAt IS NULL`. Join tables use explicit, readable names rather than names generated by the ORM.

Notes in the diagram identify rules that need enforcement beyond basic foreign keys. The workflow below defines the intended behavior; it does not add implemented API endpoints.

### Ticket ownership and routing

The requester is the person needing help. The branch records the unit receiving the service and remains unchanged when the requester changes branches. The department describes the requester’s organizational sector; it does not determine access or the support team.

A category may suggest a default support team when opening the ticket. The selected team is stored on the ticket; changing the category default later does not move existing tickets. Selecting a different category on an existing ticket does not change its team automatically; an operator may explicitly transfer it.

A ticket can wait in a team queue without an assignee. Starting work requires a team and an authorized assignee who belongs to it. Transferring to another team clears the assignee if they are not a member of the destination team. Removing a team member requires transferring or unassigning their active tickets first; an unassigned ticket in progress or pending returns to `open` and clears its pending reason, ending any active SLA pause. Assignment changes, resulting status changes and history events are committed in one transaction.

### Ticket lifecycle

| State         | Meaning                                                              | Allowed next states                            |
| ------------- | -------------------------------------------------------------------- | ---------------------------------------------- |
| `open`        | Received; work has not started or it is waiting for a new assignee   | `in_progress`, `cancelled`                     |
| `in_progress` | An assignee is working on the request                                | `pending`, `resolved`, `open`, `cancelled`     |
| `pending`     | Work is waiting for the requester, a supplier or scheduled work      | `in_progress`, `resolved`, `open`, `cancelled` |
| `resolved`    | Support has recorded and communicated a solution                     | `in_progress` through reopening, `closed`      |
| `closed`      | The requester confirmed the solution or the closing deadline elapsed | None                                           |
| `cancelled`   | The request was cancelled with a reason                              | None                                           |

Returning to `open` from an active state is reserved for reassignment that clears the assignee. Resolving from `pending` clears the pending reason and settles any active SLA pause. Changing a waiting reason while staying `pending` is recorded as a `status_changed` event with both old and new reason values.

- Support operators with the relevant permissions route, assign, start, put on hold and resolve tickets. Queue visibility and state changes always require authorization; team membership alone does not grant access.
- Entering `pending` requires `pendingReason`: `awaiting_requester`, `awaiting_supplier` or `scheduled_work`. Other states must have no pending reason. A public reply from the requester while awaiting them returns the ticket to `in_progress` and clears the pending reason atomically, ending the SLA pause and extending the deadline by the suspended interval.
- Resolving requires nonempty `resolution`, sets `resolvedAt`, and publishes the solution as a public support message. An optional `autoCloseAt` is computed from a configured number of elapsed hours, independently of the resolution deadline.
- The requester can confirm closure or reopen a resolved ticket with a reason. Authorized support can reopen on the requester’s behalf. Reopening clears the current resolution, `resolvedAt` and `autoCloseAt`, preserves their old values in history, and returns to `in_progress` with a valid team and assignee. If the previous assignee is unavailable, support must select a valid assignee before reopening.
- The system may close a resolved ticket when `autoCloseAt` is reached. With no automatic closing deadline, confirmation is required. Closed and cancelled tickets are read-only; further work uses a new ticket with optional `relatedTicketId` referencing the previous one.
- The requester or authorized support can cancel an open, active or pending ticket with a justification. Cancellation sets `cancelledAt`, clears the pending reason, closes any active pause without extending the deadline and stops SLA evaluation. Administrative audit remains available for maintenance outside the normal workflow.

### Conversation, attachments and history

`ticket_comment` stores public conversation and internal support notes. An attachment linked to a comment must reference the same ticket and inherits that comment’s visibility. Direct ticket attachments are visible to authorized participants; internal files must belong to an internal comment. Attachments inherit `BaseEntity`, including soft deletion, and store the normalized extension without a leading dot. Deleted attachments are excluded from normal listing and download. Neither knowing a storage key nor belonging to a team is sufficient to download a file.

`ticket_history` stores automatic, immutable events using the `ticket_event_type` enum. Events include creation, routing, assignment, category/priority/status changes, resolution, reopening, closure, cancellation and SLA operations. A status transition has one specific event: resolving uses `resolved`, reopening uses `reopened`, closing uses `closed`, cancelling uses `cancelled`; other state changes use `status_changed`. This avoids recording the same transition twice.

Each event stores the actor, time, optional justification and relevant old/new fields. A null actor identifies an automated action. Reopening, cancellation and priority changes require a justification. Internal events are filtered from requester responses, including their payloads. History visibility follows the event content: internal routing and notes stay internal; public status changes and communicated solutions can be shown to the requester.

There is no separate `ticket_assignment` table: the ticket stores its current team/assignee, and history records previous values. This is sufficient to explain handovers without maintaining a second assignment timeline.

### SLA: a simple resolution deadline

SLA means Service Level Agreement. Here it represents just the deadline to resolve a ticket. For example, a high-priority policy can allow 480 minutes (8 elapsed hours). A ticket opened at 09:00 is due at 17:00 that day, including weekends and holidays.

| Where                         | What is stored                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------- |
| `sla_policy`                  | Name, priority, resolution time in minutes and active/inactive status              |
| `ticket.slaPolicyId`          | The optional policy selected at opening                                            |
| `ticket.slaResolutionMinutes` | A copy of the policy’s duration at opening                                         |
| `ticket.slaDueAt`             | Opening time plus the copied duration and suspended time compensated on resumption |
| `ticket_sla_pause`            | One row per pause: ticket, reason, start and end                                   |

At opening, an authorized caller may select an active policy matching the initial priority. Omitting it creates a ticket without SLA. The policy, copied duration and deadline are either all null or all filled. Tickets without SLA have no pause records. The applied duration is fixed at opening; only suspended time extends the deadline. There is no separate application or manual recalculation operation.

- Time counts elapsed minutes, including nights, weekends and holidays. Waiting for the requester pauses it; waiting for a supplier or scheduled work does not.
- Editing or deactivating a policy affects only new applications. Existing tickets keep the copied duration and deadline. Referenced policies are retained rather than deleted.
- Changing priority does not change the applied policy, copied duration or deadline, even if the policy priority now differs from the ticket priority.
- Resolving stops evaluation at `resolvedAt`. A resolved or closed ticket is late if its resolution occurred after `slaDueAt`; time spent awaiting confirmation does not make a timely solution late.
- Reopening closes the `awaiting_closure` pause and extends `slaDueAt` by its duration before clearing `resolvedAt`. This resumes the remaining budget without resetting it. Previous solutions remain in history.
- Active tickets without a pause are late when the current time is greater than `slaDueAt`. During an open pause, compare its `startedAt` with `slaDueAt` instead: an on-time ticket stays on time, and an already late ticket stays late. Tickets without SLA and cancelled tickets have `isOverdue=false`.

`isOverdue` is a calculated API field, not a stored database flag. Missing a deadline only displays an overdue indicator; it never blocks attendance. There is no first-response target, business calendar or policy versioning. Pauses use one small table, without a separate SLA tracking table.

### Simple SLA pause control

The existing workflow controls pauses. `ticket_sla_pause` has only `id`, `ticketId`, `reason`, `startedAt` and nullable `endedAt`. An empty end means the pause is still open. The API exposes a read-only list; clients do not insert or edit intervals directly.

1. Entering `pending/awaiting_requester` opens a pause with reason `awaiting_requester`. Remaining in that same waiting reason keeps the original start. Waiting for a supplier or scheduled work does not pause SLA.
2. Resuming work, receiving the requester’s reply, changing to another waiting reason or returning to `open` ends the pause and extends the deadline by exactly its duration. Resolve from requester waiting settles that pause before recording the solution.
3. Resolving opens a new pause with reason `awaiting_closure`, starting at `resolvedAt`. Reopening closes it and extends the deadline by the time spent resolved. Closing or cancelling simply ends any open pause without moving the deadline; cancelled tickets are not evaluated for lateness, and closed tickets keep evaluation at `resolvedAt`.

There can be at most one open pause per ticket, and intervals cannot overlap. A partial unique database index enforces the open-pause limit. Save the interval, ticket transition, deadline adjustment and history atomically; never count an interval twice. Closed intervals are immutable. Extend timestamps by the exact elapsed interval, without rounding to whole minutes.

The history records `sla_paused` when a pause opens and `sla_resumed` when work resumes or requester waiting is settled. Terminal transitions close the interval through their `closed`/`cancelled` event, without pretending the clock restarted. Events include the pause identifier and old/new deadline; visibility follows the triggering action.

For example, a ticket due at 17:00 pauses at 11:00 while awaiting the requester. They reply at 13:00: fill `endedAt`, extend the deadline to 19:00 and keep the completed row as the record of those two hours. No accumulated counter or pause-start field is needed on the ticket.

### Example service flow

A Finance user at the Centro branch reports a network problem. The category suggests Infrastructure, so the ticket enters that team’s queue as `open`. Maria takes responsibility and starts work, moving it to `in_progress`. The selected policy allows eight elapsed hours from opening.

If Maria needs information, she selects `pending` with `awaiting_requester`, pausing the SLA at that instant. The requester’s reply resumes work and extends the deadline by the time spent waiting. Maria publishes a solution and marks the ticket `resolved`. The requester either confirms closure or explains why the issue persists and reopens it. Reopening extends the deadline only by time spent resolved and preserves the previous solution and handovers in history.

## Security notes

- Keep `.env`, SMTP credentials, JWT secrets, and encryption keys outside version control.
- Use HTTPS and `COOKIE_SECURE=true` in production.
- Restrict trusted proxies at the infrastructure layer; the application trusts one proxy hop.
- Review `npm audit` findings in the context of production dependency paths before deployment.
- Back up the database and file KEK together; losing the KEK makes encrypted files unrecoverable.
