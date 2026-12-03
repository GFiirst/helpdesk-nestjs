# Automated Tests

The project uses Jest for unit tests and Supertest for end-to-end HTTP tests.

## Commands

```bash
npm test
npm run test:watch
npm run test:cov
npm run test:e2e
```

## Unit test coverage

Tests under `src/**/*.spec.ts` currently verify:

- environment defaults, type conversion, and unsafe secret rejection;
- recursive audit-log redaction and circular-reference handling;
- allowed file signatures and spoofed-content rejection;
- AES-256-GCM encryption round trips and tamper detection.
- randomized field encryption and stable normalized email hashes.
- validated OpenTelemetry defaults and accepted OTLP protocols;
- entity/table/column alignment with DBML, including nullability and enum values;
- email lookup indexes, a single open SLA pause, and attachment/comment ownership mappings;
- request-scoped identity and current authorization, catalog rules and transactional ticket/SLA operations.

Unit tests do not require PostgreSQL or SMTP.

## End-to-end tests

Tests under `test/**/*.e2e-spec.ts` start the full NestJS application and require PostgreSQL. Set the application environment, apply migrations, and then run:

```bash
npm run build
npm run typeorm:run
npm run test:e2e
```

The CI workflow provisions a PostgreSQL service and performs these steps automatically.

`frontend-integration.e2e-spec.ts` covers fixed-role provisioning, branch restrictions and transaction rollback, encrypted-email user selection, pagination and directory cost limits, personal work queues, description boundaries, branch addresses/legacy edits, self-service profiles, recent authentication, immediate access/refresh token invalidation and password reset. It bypasses only the rate limiter inside its test application so repeated real login calls can run in one window; authentication and authorization guards remain active. The helpdesk workflow suite raises its default test request limit. Production limits are unchanged.

Tests insert fixtures with unique identifiers and must use a disposable database. Include the signed `authVersion` and original `authenticatedAt` claims when creating test access/refresh tokens; tokens without them are rejected. Set `ADMIN_BRANCH` for branch-administration tests. Use `FILE_PATH` under a temporary test directory. Destroy the disposable database after the run rather than loading the development environment.

## Isolation guidelines

- Create unique emails and entity names per test.
- Delete test-owned data in `afterEach` or roll back an explicit transaction.
- Never load the developer `.env` into tests that mutate shared infrastructure.
- Mock `EmailService` in authentication unit tests; do not send real messages.
- Use a temporary `FILE_PATH` and a random 32-byte Base64 KEK for storage tests.

## Coverage

```bash
npm run test:cov
```

HTML output is written to `coverage/lcov-report/index.html`. Prioritize security boundaries, invalid payloads, session revocation, authorization failures, transaction rollback, and encrypted-file corruption over line coverage alone.

## Troubleshooting

- `ECONNREFUSED` during e2e tests: verify PostgreSQL is running and the `DB_*` settings target it.
- Missing relation or table: build and run TypeORM migrations before the suite.
- Configuration error during bootstrap: compare the test environment with `.env.example`; access and refresh JWT secrets must differ.
- Open handles after tests: call `await app.close()` in `afterAll`.
