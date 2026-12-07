---
feature: document-upload
stage: be-review
status: PASS
findings: { critical: 0, high: 0, medium: 4, low: 4 }
---

# Backend code review: document-upload (fix iteration 4)

## Summary

**Verdict: PASS.** There are no critical or high findings. Fix commit `35ac468` addresses all 10 items of the verification "BE fix list" (`verification.md:196-207`), and every item has a test that observes the result from outside the application.

How each fix-list item is addressed:

1. **Storage permissions (was critical).**
   - `LocalFileStorage` creates folders as `0755` and files as `0644`. It sets the mode with an explicit `chmod` after `mkdir` and before the atomic rename, so the umask cannot narrow it (`LocalFileStorage.php:27-28, 45, 163-182`).
   - `symfony/filesystem` is back in `require`, and `composer.lock` is updated with it.
   - `UploadDocumentTest` asserts the modes that nginx can read.
   - `be-changes.md` reports the production smoke test as 25/25 PASS. The verifier will run it again.
2. **NFR-33.** `ExpenseQueryTest` (new) asserts a constant query count as the data grows. It also asserts that `EXPLAIN` uses the named index for `documentTotals`, `itemTotals`, `remainderTotals` and `page`. `DbalExpenseQuery` pins those indexes with `FORCE INDEX` (`idx_documents_category_owner_status`, `idx_documents_owner_status_id`).
3. **NFR-30.** `EXPLAIN` assertions now cover the idempotency lookup, vendor by tax id, categories by owner and parent (`DbalCategoryList` with `FORCE INDEX (uniq_categories_owner_scope_name)`), and items and VAT lines by `document_id`. They use `DocumentTestCase::plan` / `assertNoFullScan`.
4. **NFR-32.** `DocumentLinesTest` (new) asserts identical query counts for `PUT /api/documents/{id}/lines` and `GET /api/documents/{id}`, with 5 items and with 100 items.
5. **NFR-27 / NFR-28.** `ScaleTest` is a re-runnable measurement. It creates all its data through the API, asserts index use, and asserts p95 within the read and write budgets.
6. **FR-12 / NFR-17 / FR-36.**
   - `ConcurrentWritesTest` runs real parallel clients in separate PHP processes (`ClientProcess` / `ClientScript`). It shows that the same idempotency key gives one document and one file, and that concurrent creation of the same vendor gives one vendor.
   - `DatabaseLock` holds locks only through locking SELECTs and `KILL`. It never writes to a table.
7. **NFR-16.** Tests show that a real constraint violation after the file is stored leaves no file, and that a failed multi-step write of details and items leaves the previous state unchanged.
8. **NFR-10.** `ReadsChangeNothingTest` asserts that every GET endpoint leaves the database unchanged: detail, file, summary, categories, vendors and currencies.
9. **NFR-11.** `UploadSafetyTest` extends the log assertions to delete, vendor creation, category creation and the failure paths. It also asserts that none of these appear in the logs: vendor name, amount, address, document number, idempotency key and category name.
10. **`be-changes.md`** now lists what each test asserts.

**`docker compose run --rm backend composer qa`**: I ran it myself in this stage, on the code at `35ac468`. It exited 0.

| Tool | Result |
|---|---|
| PSR-4 (`dump-autoload --strict-psr`) | 7533 classes, no warnings |
| PHP-CS-Fixer (PSR-12 / PER-CS / Symfony) | 0 of 199 files fixable |
| PHPStan (level max, strict) | No errors |
| PHPMD | No violations (exit 0) |
| Deptrac layers | 0 violations, 0 uncovered (948 allowed) |
| Deptrac contexts | 0 violations (175 allowed) |
| phpcpd | No clones |
| PHPUnit (architecture + integration) | OK: 250 tests, 15558 assertions, 23.3 s, 102.5 MB |

**Tool configs and suppressions** (checked with `git diff main`):

- `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml`, `phpunit.xml.dist` and the composer `qa` scripts are unchanged.
- `deptrac.contexts.yaml` only registers the Document context, as `architecture.md` defines.
- There is no `@phpstan-ignore`, baseline, `@SuppressWarnings`, `@codeCoverageIgnore`, `createMock` or `createStub` in `backend/` (vendor excluded).
- The `composer.json` change is a runtime package in `require`, with an updated `composer.lock`.

**Smoke and healthcheck:** `smoke/prod-smoke.sh` and the healthcheck in `docker-compose.e2e.yml` are unchanged in this iteration, and iteration 0 reviewed both. The production failure came from file modes, not from the script.

**No regressions found:**

- Hexagonal layering is intact, with no framework imports in the domain.
- Keyset pagination is still in place, with constant query count and EXPLAIN tests.
- Idempotent upload still works through the unique key.
- Owned writes still run in transactions with `PESSIMISTIC_WRITE`.
- The remaining checks still hold: rate limits, X-Accel-Redirect downloads, the same-origin guard, and tests for the failure paths 401/403/404/409/422/429.

## Findings

- [medium] backend/tests/Integration/Support/ClientProcess.php:9-14 (used by `ConcurrentWritesTest`) — The client processes commit their rows outside the test's rolled-back transaction. Users, documents and vendors with random e-mails stay in the test database until the bootstrap empties it at the next run. That breaks "each test rolled back" isolation within a run. — Verification rules (test isolation) — At the end of the test, delete the committed documents through the API (`DELETE /api/documents/{id}`), or record this exception in `architecture.md` / `be-changes.md`.
- [medium] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:27-28 — Files that hold document PII are `0644` and folders are `0755`, so any user on the host can read them. A group-based `0640`/`0750`, with a group shared with nginx, would be least privilege. `architecture.md:948` specifies no modes. — OWASP least privilege — The architect or the security reviewer decides. Otherwise, record the reason for world-readable modes in `architecture.md`. The security stage should look at this.
- [medium] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:113-120 — `filesChangedBefore` `stat`s every file in the month folder on every sweep run, so each run does O(files in month) I/O. This is carried over from iteration 1. — Scalability rules (work that grows with data; a background job, hence medium) — Use a cheaper progression, for example candidates from the database or sharded sub-folders, or record the linear cost in `architecture.md`.
- [medium] docs/features/document-upload/correctness-matrix.md:36 (FR-13; also NFR-38 for the FE) — The unknown-status clause is typed `integration`, but the evidence is the architecture test `DocumentStatusStorageTest`. This is carried over from iteration 1. — Verification rules (evidence matches the matrix test type) — The matrix stage should record the `architecture` evidence for this clause. No backend code change is needed.
- [low] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:163-175 — `createFolder` recurses with `dirname` past `documentsDir` up to `/`, but `Filesystem::mkdir` already creates parent folders. — KISS — Stop the recursion at `documentsDir`, or `chmod` only the folders it actually created.
- [low] backend/tests/Integration/Support/ClientScript.php:47-50 and ClientProcess.php:32,54 — No test uses the `startAt` option. — YAGNI / no dead code — Remove the option.
- [low] backend/tests/Integration/Support/ClientProcess.php:70-71 — The process reads stdout to EOF before it reads stderr. A child that writes more than the pipe buffer to stderr would deadlock the test. — Robustness of test support — Read both pipes with `stream_select`, or redirect stderr to a file.
- [low] backend/migrations/Version20261206164545.php:36, 49-51 — The docblock says 12 hex digits, but the code formats 8 (`%08x`). `created_at`/`updated_at` are `DATETIME`, while `architecture.md` specifies `DATETIME(6)`. This is carried over and left unchanged because the migration is committed. — Clean code (accurate comments) / conformance with the architecture — The architect should align `architecture.md` with second precision, or a later migration should add precision 6.

## Task coverage

| Task | Implemented | Tested | Notes |
|---|---|---|---|
| T-1 Domain core | yes | yes | `completeDetails` invariant; `CompleteDocumentDetailsTest` |
| T-2 Other concepts (vendor, NIP, dates, buyer, lines) | yes | yes | |
| T-3 Persistence and migration | yes | yes | `DatabaseSchemaTest`; EXPLAIN on every lookup path (NFR-30) |
| T-4 Storage port and adapter | yes | yes | Explicit file modes; resumable listing |
| T-5 Owner identity through IdentityContract | yes | yes | |
| T-6 Structured errors | yes | yes | |
| T-7 Upload | yes | yes | `UploadDocumentTest`, including the modes nginx can read |
| T-8 Idempotent upload | yes | yes | Replay and conflict; concurrent same-key upload in `ConcurrentWritesTest` |
| T-9 List, filter, count, read | yes | yes | Keyset pagination, constant query count, EXPLAIN |
| T-10 Details and kind | yes | yes | |
| T-11 Categories | yes | yes | EXPLAIN on categories by owner and parent |
| T-12 Vendors | yes | yes | Concurrent creation of the same vendor gives one vendor; EXPLAIN on lookup by tax id |
| T-13 Optional data | yes | yes | |
| T-14 Items and VAT lines | yes | yes | `DocumentLinesTest`: same query count with 5 and 100 items |
| T-15 View and download | yes | yes | Files readable by nginx; smoke download reported 25/25 |
| T-16 Delete and orphan sweep | yes | yes | NFR-16: no file left after a database failure; failed multi-step write leaves the previous state |
| T-17 CSRF / same-origin | yes | yes | |
| T-18 Expense contract | yes | yes | `ExpenseQueryTest`: constant query count and named indexes (NFR-33) |
| T-19 Rate limits | yes | yes | |
| T-20 OpenAPI | yes | yes | |
| T-21 Upload limits and image | yes | yes | |
| T-22 Logging without PII | yes | yes | `UploadSafetyTest` extended to delete, vendor, category and failure paths |
| T-23 Scale proof | yes | yes | `ScaleTest` (p95 budgets, index use), `ReadsChangeNothingTest` (NFR-10) |
| T-24 Production smoke | yes | yes | Implementer reports 25/25 PASS; the verifier runs it again |
| T-25 OCR readiness | yes | yes | Architecture test `DocumentStatusStorageTest`; see the matrix medium |
| T-26 Quality | yes | yes | `composer qa` green (run by this reviewer) |
| T-41 Seeded taxonomy | yes | yes | 56 = 18 + 38 |
| T-42 Item amounts and unit | yes | yes | |
