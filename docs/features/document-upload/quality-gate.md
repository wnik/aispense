---
feature: document-upload
stage: quality-gate
status: PASS
findings: { critical: 0, high: 0, medium: 2, low: 4 }
---

# Quality gate: document-upload (fix iteration 3)

## Metrics

Measured on HEAD of `feature/document-upload`. I ran both `qa` commands myself in this stage. Test and review figures that I did not re-run are marked with their source.

**Requirements proven by integration/e2e tests**

- The matrix has 152 rows for 86 requirements (FR-1 to FR-47, NFR-1 to NFR-39). Every row has the test type `integration`, `e2e`, `architecture` or `static`. No other type occurs.
- BE: 242 PHPUnit tests (architecture and integration), 6683 assertions, all pass. `tests/Integration/Document/` holds 92 test methods in 14 classes. `tests/Architecture/` holds `BoundedContextsTest`, `DocumentStatusStorageTest` and `TestStrategyTest`. `TestStrategyTest` passes, so there is no unit test and no `createMock`, `createStub`, `getMockBuilder` or `prophesize`.
- FE: 141 Playwright tests passed, with 0 failed, 0 flaky and 0 skipped (`code-review-fe.md`, reviewer run on `9addca5`; I did not re-run it, because the verifier runs the e2e suite next). The specs are in `frontend/e2e/`. `frontend/src` has no `*.test.*` or `*.spec.*`; the ESLint run is clean.
- P0/P1 coverage: every P0 and P1 requirement has at least one proving row, 86 of 86 requirements (100%). No P2 requirement exists. Each requirement with a BE and a user-visible side has both an `integration` and an `e2e` row.

**Endpoints, commands and pages, success and failure paths**

- Surface: upload, list, count, detail, update, items and VAT lines, view and download, delete, categories (list, create), vendors (search, create), the sweep console command, the Documents page, the progress panel, the details form and the categories picker.
- Success and failure paths are covered by the BE integration tests, which prove 401, 403, 404, 409, 422 and 429. `OpenApiContractTest` provokes every documented status except 500. The FE e2e tests cover the failure states (too large, wrong type, retry, 401 and sign-out, list error, delete race, validation).
- I did not count the routes one by one: the matrix and the reviews map each endpoint to rows, and I found no uncovered one. Result: no endpoint or page without a failure-path test.

**Matrix coverage:** 86 of 86 requirements have a row (100%). 43 of 43 tasks appear in at least one row. No row lacks a task.

**Open findings per review**

| Review | Critical | High | Medium | Low |
|---|---|---|---|---|
| BE code review (iteration 1, PASS) | 0 | 0 | 2 | 2 |
| FE code review (iteration 3, PASS) | 0 | 0 | 0 | 2 |
| Security review (iteration 3, PASS) | 0 | 0 | 0 | 3 |

**Static analysis** (my own runs, both exit 0)

| Side | Tool | Errors |
|---|---|---|
| BE | PSR-4 (`dump-autoload --strict-psr`) | 0 (7527 classes) |
| BE | PHP-CS-Fixer (PSR-12, PER-CS, Symfony) | 0 (0 of 193 files fixable) |
| BE | PHPStan (level max, strict) | 0 |
| BE | PHPMD | 0 (exit 0) |
| BE | Deptrac layers | 0 violations, 0 uncovered (946 allowed) |
| BE | Deptrac contexts | 0 violations (175 allowed) |
| BE | phpcpd | 0 ("No code clones found") |
| BE | PHPUnit | OK, 242 tests |
| FE | Prettier | 0 |
| FE | ESLint (`--max-warnings=0`) | 0 errors, 0 warnings |
| FE | TypeScript strict (`tsconfig.json`, `tsconfig.node.json`, `e2e/tsconfig.json`) | 0 |
| FE | jscpd | 0 clones |

**Duplication:** phpcpd found no clones. jscpd reports 0 clones and 0 duplicated lines (0.00%) over 171 files and 11 536 lines (scss 35, tsx 72, typescript 64).

**Tool configs and suppressions**

- `git diff main --stat` over `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml`, `eslint.config.js`, `.prettierrc.json`, `.jscpd.json`, the frontend `package.json` and `tsconfig.json` shows no change.
- The only changed file in that set is `backend/composer.json`, which adds `symfony/uid` and `symfony/rate-limiter` to `require`, with an updated lock file.
- `deptrac.contexts.yaml` is not in my diff list. The BE review confirms it only registers the new `Document` contexts.
- A search of the repository finds no `@phpstan-ignore`, `@SuppressWarnings`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error` or `jscpd:ignore`. The only hit is the warning comment in `frontend/eslint.config.js:2`.

**Standards:** SOLID and hexagonal/DDD are enforced by Deptrac and the architecture tests (0 violations). OWASP is covered by the security review (0 critical, high or medium; `composer audit` and `npm audit` found no vulnerabilities). WCAG 2.1 AA is covered by axe in the e2e tests with no violations reported by the reviewer's run. The advanced and scalability rules are covered by tests for constant query count, `EXPLAIN`, keyset pagination, the idempotency key, transactions, rate limits and `X-Accel-Redirect`.

## Findings

- [medium] docs/features/document-upload/correctness-matrix.md:36 — the FR-13 criterion "a document stored with an unknown status number is returned by the list as a string without error" is typed `integration`, but outside code it can only be observed by seeding the table, which the test rules forbid; the BE proves it in `backend/tests/Architecture/DocumentStatusStorageTest.php`, so the row type and the evidence disagree (same issue for NFR-38 at line 149, FE) — verification rules (every requirement evidenced with its matrix test type) — the verifier must cite `DocumentStatusStorageTest` and the FE unknown-status e2e test as evidence for these two rows, or a later matrix pass should retype the clause as `architecture`.
- [medium] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:62 — `nextKeysChangedBefore` lists and stats every file of the month folder on each sweep run, so the cost of that background job grows linearly with the files per month — scalability rules (work that grows with data; a cron job, not a request) — record the linear cost in `architecture.md` or shard the folder in a later feature.
- [low] backend/migrations/Version20261206164545.php:36 — the docblock says "last 12 hex digits" but the code formats 8 — clean code (accurate comments) — leave as is, because the migration is committed.
- [low] backend/migrations/Version20261206164545.php:49 — `created_at` and `updated_at` are `DATETIME`, while `architecture.md` says `DATETIME(6)` — conformance with the architecture — align `architecture.md` with second precision.
- [low] frontend/src/features/documents/redux/reducer.ts:246 — `requestedKind` is cleared by any answer with the same kind, not only by the newest change — advanced rules (loading state shows the newest change) — clear it only when no kind save is pending.
- [low] frontend/src/features/documents/redux/reducer.ts:132 — `countSave` keeps an entry in `pendingSaves` for every document saved in the session — clean code / KISS — delete the entry when all counts reach 0.

Three low findings from the security review (`DoctrineDocumentRepository.php:35` lock before owner check, `MediaType.php:17` signature-only check for document-ocr, `UploadDocumentController.php:30` multipart CSRF note) are hardening notes with negligible impact. They are tracked in `security-review.md` and not repeated here.

## Decision

PASS. Backend and frontend `qa` both exit 0 with 0 errors per tool. 86 of 86 requirements have a proving row (P0/P1: 100%, every row typed `integration`, `e2e`, `architecture` or `static`). BE: 242 of 242 tests pass. FE: 141 of 141 e2e tests pass (reviewer's run). Matrix coverage is 100%. No endpoint or page lacks a failure-path test. The reviews show 0 critical and 0 high findings, and I found none. There is no weakened tool config and no new suppression. Duplication is 0 clones on both sides. Two medium and four low findings remain and do not block the gate. The verifier must resolve the evidence type of FR-13 and NFR-38 as described in the first finding.
