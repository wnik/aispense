# HANDOFF-document-upload-be-implementer-18

## 1. Project goal

Stage `be`, fix iteration 4 for feature `document-upload`. Gate "verify" FAILED (`docs/features/document-upload/verification.md`, section "BE fix list", items 1–10). The job:

- Fix every critical and high backend finding (items 1–10).
- Make `docker compose run --rm backend composer qa` exit 0.
- Run the production smoke test.
- Update `docs/features/document-upload/be-changes.md`: frontmatter `status: DONE`; describe the iteration-4 fixes under `## Summary`, `## Changed files`, `## Tests`, `## Static analysis`, `## Task coverage`; correct the false T-23 line (around `be-changes.md:321`, "ExpenseQueryTest (constant query count, EXPLAIN)") so it lists what each test really asserts.

## 2. Current implementation state

- All 10 fix-list items have code and tests (items 1, 2, 4, 6, 7 from sessions 16–17; items 3, 5, 8, 9 in this session). Item 10 (`be-changes.md`) not started.
- Targeted runs passed this session: `DocumentLinesTest` (21/21), `ReadsChangeNothingTest` (1/1), `UploadSafetyTest` (3/3), `ScaleTest` (1/1, ~15 s).
- `composer cs:fix` was run once (fixed ClientProcess, ClientScript, UploadSafetyTest). After that, `composer qa` failed at **PHPStan with 36 errors** (all in tests; PSR-4 and CS passed). All 36 have been edited (section 3, "PHPStan fixes") but **PHPStan has not been re-run yet**.
- Not yet run in this iteration: the full suite, a passing `composer qa`, the production smoke test.

## 3. Completed tasks

From sessions 16–17 (see HANDOFF-…-17.md): fix 1 storage permissions (`LocalFileStorage`, 0755/0644, Symfony Filesystem mkdir race fix, `symfony/filesystem ^7.3` in `require`); fix 6 `ConcurrentWritesTest` (3 tests) with `ClientProcess`/`ClientScript`/`DatabaseLock`; fix 7 NFR-16; fix 2 NFR-33 (`DbalExpenseQuery` FORCE INDEX + `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries`).

This session:

- **Fix 4, NFR-32** (`DocumentLinesTest::testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems`): only SELECTs `FROM document_` are EXPLAINed (count 4: one read per table per answered detail, PUT and GET), with a comment that the DELETE plans are checked in ScaleTest; docblock says "read by document_id"; `lineIndexOf()` moved to the end of the class.
- **Fix 8, NFR-10**: new `tests/Integration/Document/ReadsChangeNothingTest.php` — `testEveryReadLeavesTheDataUnchanged`: setup (2 uploads, details, 1 item, own category), then GET detail, file, summary, list, list?status=details_missing, categories, vendors, vendors?q=Bied, currencies via `queriesOf`; every statement must start with SELECT or touch `cache_items` (rate limiter); detail + list + summary + categories + vendors JSON identical before and after.
- **Fix 9, NFR-11**: `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` rewritten. Property `private array $records`; `logged(Response): Response` appends every non-debug record of the last request (logger lives per kernel boot); `encoded(array)` normalises with `asWritten()` (enum→name, Throwable→class+message, Stringable→string, object→class) and JSON-encodes. Covers upload, replay, 409 conflict, PATCH (doc number, place, buyer), vendor create (NIP 7791011327), category create, 422 details, details 200, lines, delete, 404 delete. Asserts all event names + id present; entered data (`Kowalski`, PESEL, NIPs, `Zofii`, `Tajemnicza`, `02-777`, `Zakopane`, `SECRET`, `987.65`, `Pierścionek`, idempotency key, password) absent from all info+ records; minor units 98765 absent by regex; e-mail absent from the app's own events (`/^[a-z]+\.[a-z_]+$/` messages) and warning+ records. `RecordingLogger::all()` added.
- **Fixes 3 + 5, NFR-30 / NFR-27 / NFR-28**: new `tests/Integration/Document/ScaleTest.php` — `testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets`. 3 owners (`scale-2`,`scale-1`,`scale-0@example.com`, REMOTE_ADDR 10.0.0.N), 700 uploads each (upload limit reset every 150), every 2nd completed by direct `PUT details` (NOT `completeDetails()`: its default array eagerly POSTs a vendor and would hit the 60/min catalog limit), 20 vendors (half with generated valid NIPs, `taxId()`), 1 own category, the 10 newest even-index docs get 200 items + 1 VAT line. EXPLAIN check per request (SELECT/UPDATE/DELETE, `assertNoFullScan` + named index present): list & next page `idx_documents_owner_id`, drafts & summary `idx_documents_owner_status_id`, detail & lines PUT `uniq_document_items_document_position` + `uniq_document_vat_lines_document_position`, replay `uniq_documents_owner_idempotency`, vendor POST by NIP `uniq_vendors_owner_tax_id`, vendor search `idx_vendors_owner_name_key`, categories `uniq_categories_owner_scope_name`. Latency 40 runs each, p95 ≤ 200 ms reads / ≤ 300 ms writes; report written to `SCALE_REPORT` or `var/scale-report.txt`.
- **Last measured report** (`backend/var/scale-report.txt`, before PHPStan edits): rows documents=2141, items=6000, vendors=60, categories=59. p50/p95 ms: GET list 2.1/2.7; list next page 2.2/3.3; drafts 2.1/2.2; summary 2.0/2.2; detail (200 items) 2.8/3.9; file 2.5/2.7; categories 2.1/2.8; vendors search 1.9/2.0; POST upload 4.4/5.6; PATCH 3.0/3.1; PUT details 3.3/4.3; PUT lines (200 items) 16.0/19.9. All indexes found.
- **Production code change**: `src/Document/Infrastructure/Persistence/Doctrine/DbalCategoryList.php` SQL now `FROM categories FORCE INDEX (uniq_categories_owner_scope_name)` (docblock explains: on a small table MySQL chose a full scan; the architecture, line 690, names this index with `ref_or_null`).
- **`DocumentTestCase::assertNoFullScan`** now skips tables whose name starts with `<` (`<derived2>` of the summary's capped COUNT is the query's bounded intermediate result, not a stored table).
- `ExpenseQueryTest`: `array_walk(..., assertNoFullScan)` replaced by `foreach`.
- **PHPStan fixes (edited, not yet verified)**:
  - `ConcurrentWritesTest`: new private `nth(list $responses, int $index): array` (`?? self::fail(...)`), all `$responses[i]`/`$setup[i]`/`[0]` accesses go through it; `$blocked[0] ?? self::fail('No blocked session.')`; failure message `implode('', array_column($written, 'body'))`.
  - `ClientProcess`: private `pipe(int $number)` (`$this->pipes[$number] ?? Assert::fail(...)`, `@return resource`); `start()` builds `$client = new self(...)` first and writes via `$client->pipe(0)`; `responses()` uses `pipe(1)`/`pipe(2)`.
  - `ClientScript::response()`: `$headers[(string) $name]`.
  - `DatabaseLock::waitForBlocked`: `array_map(static fn (mixed $id): int => is_numeric($id) ? (int) $id : 0, $ids)`.
  - `ExpenseQueryTest`: loop now `foreach ($expected as $method => $indexes) { $statements = $queries[$method] ?? []; ... }`.
  - `ScaleTest`: helpers `newest(int $fromEnd)` and `pick(list $ids, int $index)` (both `?? self::fail`); `array_filter` with explicit `null !== $index` callback; p50/p95 offsets `?? self::fail`; report path without short ternary (`getenv` → if not non-empty string, `kernel.project_dir` asserted string + `/var/scale-report.txt`).

## 4. Changed files

- `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php` — permissions 0755/0644, race-safe folder creation (session 17).
- `backend/src/Document/Infrastructure/Contract/DbalExpenseQuery.php` — FORCE INDEX per architecture (session 17).
- `backend/src/Document/Infrastructure/Persistence/Doctrine/DbalCategoryList.php` — FORCE INDEX (uniq_categories_owner_scope_name) (this session).
- `backend/composer.json`, `backend/composer.lock` — `symfony/filesystem ^7.3` in `require` (polyfill-mbstring 1.43.3→1.44.1 side effect).
- `backend/tests/Integration/Document/UploadDocumentTest.php` — permissions test (session 17).
- `backend/tests/Integration/Document/DocumentTestCase.php` — `queriesOf` methods/body, `plan()`, `assertNoFullScan()` (skips derived tables).
- `backend/tests/Integration/Document/ExpenseQueryTest.php` — NFR-33 test; foreach fixes.
- `backend/tests/Integration/Document/DocumentLinesTest.php` — NFR-32 test.
- `backend/tests/Integration/Document/ConcurrentWritesTest.php` (new) — FR-12/NFR-17/FR-36/NFR-16 races; `nth()`.
- `backend/tests/Integration/Document/ReadsChangeNothingTest.php` (new) — NFR-10.
- `backend/tests/Integration/Document/UploadSafetyTest.php` — NFR-11 log test.
- `backend/tests/Integration/Document/ScaleTest.php` (new) — NFR-27/28/30.
- `backend/tests/Integration/Support/RecordingLogger.php` — `all()`.
- `backend/tests/Integration/Support/ClientProcess.php`, `ClientScript.php`, `DatabaseLock.php` (new, session 16–17; PHPStan edits this session).

## 5. Important technical decisions

- Permissions 0755 folders / 0644 files, explicit chmod, no shared group (nginx reads them read-only).
- Concurrency tests are deterministic via a second MySQL session holding locks (`DatabaseLock`).
- Index hints (FORCE INDEX) follow the architecture's named plans, as `DbalDocumentListQuery` already did; now also `DbalExpenseQuery` and `DbalCategoryList`.
- NFR-11: production uses Symfony's default `Logger` (no Monolog) which writes only `error`+ to stderr (default min level when output is stderr, verified in `HttpKernel\Log\Logger::__construct`). Debug records are Doctrine SQL logging (DoctrineBundle `logging: %kernel.debug%`), excluded. Symfony Security logs "Authenticator successful!" with the user's e-mail at info — not written in production; the test follows the precedent of `Identity/SessionLoggingTest` (e-mail checked at warning+) plus the app's own events. Mention this in `be-changes.md`.
- ScaleTest timings are taken in the test kernel (debug, query log, DAMA transaction, reboot per request) → an upper bound; documented in the class docblock.
- NFR-32 DELETE plans: in a one-document test MySQL rightly scans; ScaleTest checks them with many documents.

## 6. Known bugs

- None known in the code. PHPStan errors (36) are edited but unverified.
- PHPMD/Deptrac/phpcpd not yet run this iteration (phpmd and phpcpd check `src` only; the only `src` change this session is a SQL string).

## 7. Next tasks

1. `docker compose run --rm backend vendor/bin/phpstan analyse --no-progress --memory-limit=1G --error-format=raw`; fix any remaining errors (do not add ignores or touch `phpstan.dist.neon`).
2. `docker compose run --rm backend composer cs:fix`, then `docker compose run --rm backend composer qa` until exit 0. Record each tool's result (PSR-4, PHP-CS-Fixer, PHPStan, PHPMD, Deptrac layers + contexts, phpcpd, PHPUnit counts). Re-read `backend/var/scale-report.txt` afterwards for final figures.
3. Production smoke test: `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke`, then `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml down -v`. Every check must PASS, including the download (fix 1). Record the result.
4. Update `docs/features/document-upload/be-changes.md` (read it first): status DONE; iteration-4 section in Summary; Changed files (section 4 above); Tests (commands + counts); Static analysis; Task coverage — add ConcurrentWritesTest, ReadsChangeNothingTest, ScaleTest, the NFR-11 test, the NFR-32/33 tests; correct the T-23 line (~321) to: `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries` (constant query count per method as data grows, named index per alias via EXPLAIN, no full scan) plus the 5 behavioural ExpenseQueryTest tests; include the scale figures table and the NFR-11 logging note (section 5).

## 8. Exact place where work was interrupted

All PHPStan edits listed in section 3 were applied. The next command, not yet run, was:
`docker compose run --rm backend vendor/bin/phpstan analyse --no-progress --memory-limit=1G --error-format=raw`
