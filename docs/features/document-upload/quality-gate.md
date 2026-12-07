---
feature: document-upload
stage: quality-gate
status: PASS
findings: { critical: 0, high: 0, medium: 4, low: 9 }
---

# Quality gate: document-upload (fix iteration 4)

## Metrics

Measured on the working tree of `feature/document-upload` (HEAD `99f1824`, code at `35ac468`). I ran both `qa` commands myself in this stage. Figures that I did not re-run are marked with their source.

**Requirements proven by integration/e2e tests**

- The matrix has 86 requirements (FR-1 to FR-47, NFR-1 to NFR-39). Every row has the test type `integration`, `e2e`, `architecture` or `static`.
- BE: 250 PHPUnit tests (architecture and integration), 15558 assertions, all pass (my run, 34.8 s). `TestStrategyTest` passes. A search of `backend/src` and `backend/tests` finds no `createMock`, `createStub`, `getMockBuilder` or `prophesize` outside the regex in `TestStrategyTest.php:25`.
- FE: 141 Playwright tests passed, 0 failed, 0 flaky, 0 skipped (`code-review-fe.md`, iteration 3; not re-run by me, and the FE has not changed since commit `9addca5`; the verifier runs the suite next). `frontend/src` has no `*.test.*` or `*.spec.*`.
- P0/P1 coverage: 86 of 86 requirements have a proving row (100%). Iteration 4 closes the nine evidence gaps from `verification.md`: FR-12, FR-36, NFR-10, NFR-11, NFR-16, NFR-17, NFR-27, NFR-28, NFR-30, NFR-32 and NFR-33 now have tests (`ConcurrentWritesTest`, `ReadsChangeNothingTest`, `UploadSafetyTest`, `ScaleTest`, `ExpenseQueryTest`, `DocumentLinesTest`). The critical download 403 (FR-22, FR-43, NFR-24) is fixed by the explicit file modes in `LocalFileStorage`, and I verified it only through the reviews (`UploadDocumentTest` asserts the modes). The verifier must re-run the production smoke test.

**Endpoints, commands and pages, success and failure paths**

- Surface: upload, list, count, detail, update, items and VAT lines, view and download, delete, categories, vendors, currencies, the sweep console command, the Documents page, the progress panel, the details form and the categories picker.
- BE integration tests prove 401, 403, 404, 409, 422 and 429, and `OpenApiContractTest` provokes every documented status except 500. The FE e2e tests cover the failure states (too large, wrong type, retry, 401, list error, delete race, validation).
- I did not count routes one by one. The matrix and the reviews map each endpoint to rows, and I found no endpoint or page without a failure-path test.

**Matrix coverage:** 86 of 86 requirements (100%).

**Open findings per review**

| Review | Critical | High | Medium | Low |
|---|---|---|---|---|
| BE code review (iteration 4, PASS) | 0 | 0 | 4 | 4 |
| FE code review (iteration 3, PASS) | 0 | 0 | 0 | 2 |
| Security review (iteration 4, PASS) | 0 | 0 | 1 | 3 |

**Static analysis** (my own runs, both exit 0)

| Side | Tool | Errors |
|---|---|---|
| BE | PSR-4 (`dump-autoload --strict-psr`) | 0 (7533 classes) |
| BE | PHP-CS-Fixer (PSR-12, PER-CS, Symfony) | 0 (0 of 199 files fixable) |
| BE | PHPStan (level max, strict) | 0 |
| BE | PHPMD | 0 |
| BE | Deptrac layers | 0 violations, 0 uncovered (948 allowed) |
| BE | Deptrac contexts | 0 violations, 0 errors (175 allowed; 643 uncovered are classes outside the contexts' scope, not violations) |
| BE | phpcpd | 0 ("No code clones found") |
| BE | PHPUnit | OK, 250 tests |
| FE | Prettier | 0 |
| FE | ESLint (`--max-warnings=0`) | 0 errors, 0 warnings |
| FE | TypeScript strict (3 tsconfigs) | 0 |
| FE | jscpd | 0 clones |

**Duplication:** phpcpd found no clones. jscpd reports 0 clones, 0 duplicated lines (0.00%) over 171 files and 11 536 lines.

**Tool configs and suppressions**

- `git diff main` over `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml`, `phpunit.xml.dist`, `eslint.config.js`, `.prettierrc.json`, `.jscpd.json`, the frontend `package.json` and `tsconfig.json` shows no change. `deptrac.contexts.yaml` only adds the Document context (15 lines).
- A search of `backend/src`, `backend/tests`, `frontend/src` and `frontend/e2e` finds no `@phpstan-ignore`, `@SuppressWarnings`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error` or `jscpd:ignore`.

**Standards:** SOLID and hexagonal/DDD are enforced by Deptrac and the architecture tests (0 violations). OWASP: the security review has 0 critical and 0 high; `composer audit` and `npm audit` report no vulnerabilities. WCAG 2.1 AA: axe runs in the e2e tests with no violations in the reviewer's run. The advanced and scalability rules now have tests for constant query count, `EXPLAIN`, keyset pagination, idempotency under concurrency, transactions, rate limits, `X-Accel-Redirect` and p95 budgets.

## Findings

- [medium] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:27 — stored receipts, invoices and bills are world-readable (`0755` folders, `0644` files), so any local account on the host can read personal data — least privilege (OWASP A01/A05) — use a group shared by PHP-FPM and nginx with `0750`/`0640`. The group change needs `docker-compose.prod.yml` and `docker-compose.smoke.yml`, which are outside the BE write scope, so the human decides. Keep the smoke download check.
- [medium] backend/tests/Integration/Support/ClientProcess.php:9 — rows created by the client processes of `ConcurrentWritesTest` are committed outside the rolled-back test transaction and stay until the next bootstrap — test isolation ("each test rolled back") — delete them through the API at the end of the test, or record the exception in `architecture.md`.
- [medium] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:113 — the sweep stats every file of the month folder on each run, so its cost grows linearly with the files per month — scalability rules (work that grows with data; a background job) — record the cost in `architecture.md` or shard the folders in a later feature.
- [medium] docs/features/document-upload/correctness-matrix.md:36 — the FR-13 unknown-status clause (and NFR-38 at line 149) is typed `integration`, but the evidence is `DocumentStatusStorageTest` (architecture) and an FE e2e test — evidence must match the matrix type — the verifier cites those tests, or a later matrix pass retypes the clause as `architecture`.
- [low] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:163 — `createFolder` recurses with `dirname` up to `/` although `Filesystem::mkdir` creates parents — KISS — stop at `documentsDir` or `chmod` only the folders it created.
- [low] backend/tests/Integration/Support/ClientScript.php:47 — the `startAt` option is used by no test — YAGNI / no dead code — remove it.
- [low] backend/tests/Integration/Support/ClientProcess.php:70 — stdout is read to EOF before stderr, which can deadlock on a large stderr — robustness of test support — read both pipes with `stream_select`.
- [low] backend/migrations/Version20261206164545.php:36 — the docblock says 12 hex digits but the code formats 8, and `created_at`/`updated_at` are `DATETIME` while `architecture.md` says `DATETIME(6)` — accurate comments, conformance with the architecture — align `architecture.md` (the migration is committed).
- [low] frontend/src/features/documents/redux/reducer.ts:246 — `requestedKind` is cleared by any answer with the same kind — advanced rules — clear it only when no kind save is pending.
- [low] frontend/src/features/documents/redux/reducer.ts:132 — `pendingSaves` keeps an entry for every document saved in the session — KISS — delete the entry when its counts reach 0.
- [low] backend/src/Document/Infrastructure/Persistence/Doctrine/DoctrineDocumentRepository.php:35 — the row lock is taken before the owner check — OWASP A01 — put the owner in the locking query.
- [low] backend/src/Document/Domain/File/MediaType.php:17 — the content check compares only the signature bytes — OWASP A04 — document-ocr must treat stored files as hostile.
- [low] backend/src/Document/Infrastructure/Http/UploadDocumentController.php:30 — multipart is a CORS simple content type — OWASP A01 — never make `Idempotency-Key` optional.

## Decision

PASS. Backend and frontend `qa` both exit 0 with 0 errors per tool (BE: 250 tests, 15558 assertions; FE: 0 errors, 0 warnings, 0 clones). 86 of 86 requirements have a proving row (P0/P1: 100%), every row typed `integration`, `e2e`, `architecture` or `static`. Matrix coverage is 100%. The reviews show 0 critical and 0 high findings, and I found none. There is no weakened tool config and no new suppression. Duplication is 0 clones on both sides. Four medium and nine low findings remain and do not block the gate. The verifier must re-run the production smoke test (download with the new file modes), cite `DocumentStatusStorageTest` for FR-13 and NFR-38, and re-run the FE e2e suite.
