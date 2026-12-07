# HANDOFF-document-upload-be-implementer-17

## 1. Project goal

Stage `be`, fix iteration 4 for feature `document-upload`. Gate "verify" FAILED (`docs/features/document-upload/verification.md`, section "BE fix list", items 1–10). The job:

- Fix every critical and high backend finding.
- Make `docker compose run --rm backend composer qa` exit 0.
- Run the production smoke test.
- Update `docs/features/document-upload/be-changes.md`:
  - frontmatter `status: DONE`;
  - describe the iteration-4 fixes under `## Summary`, `## Changed files`, `## Tests`, `## Static analysis` and `## Task coverage`;
  - correct the false T-23 line ("ExpenseQueryTest (constant query count, EXPLAIN)", around `be-changes.md:321`) so it lists what each test really asserts.

## 2. Current implementation state

- Fix-list items done and passing in targeted runs: 1 (permissions), 6 (concurrency), 7 (NFR-16), 2 (NFR-33).
- Item 4 (NFR-32) is written in `DocumentLinesTest`, but one edit is still to apply (section 8).
- Not started: items 3, 5, 8 and 9 (NFR-30 at scale, NFR-27/28 ScaleTest, NFR-10, NFR-11), item 10 (`be-changes.md`), `composer cs:fix`, `composer qa`, the smoke test.
- Not yet run in this iteration: the full suite, `composer qa`, the production smoke test.

## 3. Completed tasks

- **Fix 1, storage permissions (critical)** in `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php`:
  - `FOLDER_MODE = 0o755` and `FILE_MODE = 0o644`, set with `chmod` after creation, and on the `.part` file before the rename.
  - `createFolder()` recurses to the first existing parent. For each missing level it calls `(new Filesystem())->mkdir($dir, FOLDER_MODE)` (Symfony Filesystem), wraps an `IOException` in a `RuntimeException`, then calls `setMode()`.
  - Test: `UploadDocumentTest::testStoredFilesAndTheirFoldersAreReadableByTheWebServer` (umask 027; file 644, month and year folders 755). Passes.
- **Real bug found and fixed:** two concurrent uploads that create the same month folder made `mkdir()` warn "File exists". The debug error handler turns that warning into a 500. The old code `mkdir(..., 0o770, true)` had the same race. Symfony `Filesystem::mkdir` tolerates it.
  - `composer require symfony/filesystem:^7.3 --with-all-dependencies` added `"symfony/filesystem": "^7.3"` to `require`. It stays at v7.4.25. As a side effect, `symfony/polyfill-mbstring` went from 1.43.3 to 1.44.1 in `composer.lock`.
  - Earlier, a first `composer require` installed 8.2. It was reverted by the second command, so check that `composer.json` says `^7.3`.
- **`backend/tests/Integration/Support/DatabaseLock.php`** (new), as specified in handoff 16:
  - `open()`, `userId()`, `hold()`, `waitForBlocked()` (returns the blocked connection ids), `kill()`, `release()`.
  - It uses `DsnParser` and `DriverManager`, reads `$_SERVER`/`$_ENV['DATABASE_URL']`, polls every 20 ms with a 20 s timeout.
- **`backend/tests/Integration/Document/ConcurrentWritesTest.php`** (new, extends `DocumentTestCase`). 3 tests, passing and stable over 2 runs:
  - Upload race, same key: both files are on disk while both INSERTs are blocked. After the release the statuses are {200, 201}, the id is the same, and the replay has header `idempotent-replayed: true`. One file remains and the list has 1 item. This covers FR-12, NFR-17, and NFR-16 "a DB failure leaves no file" (a real duplicate-key violation).
  - Vendor race, NIP `7791011327`: statuses {200, 201}, same id, `GET /api/vendors` has 1 item (FR-36).
  - Killed lines write: the setup is details plus 1 item plus 1 VAT line 23%. The lock is held on `document_vat_lines`. The child `PUT lines` with 3 items is killed at `DELETE FROM document_vat_lines` and gets a structured 500. A later GET still shows `['Chleb']` and `['23']` (NFR-16 multi-step write).
  - Each test creates its own user with a random e-mail (`race-<hex>@example.com`) through `ClientProcess::run(createUser: true)`.
  - Debug code was removed from `ClientScript` (`catchExceptions(false)`) and from the test.
- **`ClientScript.php` / `ClientProcess.php`** (from session 16) are unchanged and work.
- **NFR-33** in `backend/src/Document/Infrastructure/Contract/DbalExpenseQuery.php`:
  - Index hints, as `DbalDocumentListQuery` already does:
    - `BY_CATEGORY = ' FORCE INDEX (idx_documents_category_owner_status)'` for `DOCUMENT_TOTALS_SQL`, `REMAINDER_TOTALS_SQL` and `page` with a category.
    - `PAGE_SQL` has a `%s` after `FROM documents d`, filled by `\sprintf`: `' FORCE INDEX (idx_documents_owner_status_id)'` without a category, `BY_CATEGORY` with one.
    - `ITEM_TOTALS_SQL` is now `FROM documents d FORCE INDEX (idx_documents_owner_status_id) JOIN document_items i ON i.document_id = d.id`.
  - The class docblock is updated.
  - Why: MySQL picked `idx_documents_owner_status_id` for the category queries on small tables, while `architecture.md` (lines 692–694) names the category index.
  - Test: `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries` plus a private `expenseQueries()`.
    - Counts per method: page 1, page in a category 2, documentTotals 2, itemTotals 2, remainderTotals 2. The counts stay the same after 2 more expenses.
    - It checks the named index per alias (`d`, and `i` = `uniq_document_items_document_position`).
    - `assertNoFullScan` passes on every statement, including the categories scope query.
  - All 6 tests in `ExpenseQueryTest` pass.
- **`DocumentTestCase`**:
  - `queriesOf(string $uri, string $method = 'GET', array $body = [])`: `jsonRequest` for other methods than GET, and it asserts 200.
  - New `plan()` returns `table => {key, type}`. `explain()` is now built on `plan()`.
  - New `assertNoFullScan(statement)`.

## 4. Changed files

- `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php` (modified)
- `backend/src/Document/Infrastructure/Contract/DbalExpenseQuery.php` (modified)
- `backend/composer.json`, `backend/composer.lock` (symfony/filesystem `^7.3` in `require`)
- `backend/tests/Integration/Document/UploadDocumentTest.php` (modified)
- `backend/tests/Integration/Document/DocumentTestCase.php` (modified)
- `backend/tests/Integration/Document/ExpenseQueryTest.php` (modified)
- `backend/tests/Integration/Document/DocumentLinesTest.php` (modified; one edit still pending, see section 8)
- `backend/tests/Integration/Document/ConcurrentWritesTest.php` (new)
- `backend/tests/Integration/Support/ClientScript.php`, `ClientProcess.php`, `DatabaseLock.php` (new)

## 5. Important technical decisions

- **Permissions:** 0755 folders and 0644 files, set explicitly with `chmod`. No shared group. Record this in `be-changes.md`.
- **Concurrency tests are deterministic:** a second MySQL session (`DatabaseLock`) holds gap or row locks with `SELECT … FOR UPDATE`. `waitForBlocked` sees the children in `information_schema.PROCESSLIST` because they connect as the same MySQL user. The parent's DAMA connection did not show them in a debug run; always use the `DatabaseLock` connection for that.
- **Index hints in `DbalExpenseQuery`** follow the architecture's named plans (see section 3).
- **NFR-32:** the `PUT lines` response re-reads the detail. Per request, `document_items` and `document_vat_lines` are each read once per answered detail and deleted once.
  - In `DocumentLinesTest` the DELETEs show type ALL, because every row belongs to the one document, so the optimizer rightly scans.
  - Therefore: check index use of the reads only in `DocumentLinesTest`, and check the DELETE plans in `ScaleTest` (many documents).
- **Plan for the remaining items** (unchanged from handoff 16):
  - **ScaleTest** (`tests/Integration/Document/ScaleTest.php`), NFR-27/28/30:
    - Data through the API: about 3 owners, each with its own `REMOTE_ADDR` (the IP limiter allows 1 000), about 2 700 uploads. Call `resetUserLimit('document_upload_user', email)` every 200 uploads. Complete part of the documents, and give about 10 documents 200 items each.
    - EXPLAIN: list, filtered list, summary count, the idempotency lookup (from a replayed upload; `uniq_documents_owner_idempotency`), vendor by tax id (`POST` of an existing NIP; `uniq_vendors_owner_tax_id`), vendor name search (`idx_vendors_owner_name_key`), categories (`uniq_categories_owner_scope_name`), items and VAT lines by `document_id` (detail GET plus the lines DELETEs; `uniq_document_items_document_position` / `uniq_document_vat_lines_document_position`). Use `assertNoFullScan` too.
    - Timing: about 40 runs per endpoint with `hrtime` around `$client->request`. Assert p95 ≤ 200 ms for reads and ≤ 300 ms for writes (details PUT, lines PUT, upload). Write a report table to `getenv('SCALE_REPORT') ?: var/scale-report.txt`, and copy the figures into `be-changes.md`.
  - **NFR-10:** a new test (for example in `ListDocumentsTest` or a new `ReadsChangeNothingTest`).
    - Every GET (detail, file, summary, list, categories, vendors, currencies) runs no `INSERT`/`UPDATE`/`DELETE`, except on `cache_items` (rate limiter), checked through `QueryLog::reset()` and `QueryLog::statements()`.
    - The detail is unchanged afterwards.
  - **NFR-11:** extend `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` (or add a test).
    - Add `all()` to `RecordingLogger`. The logger is per kernel boot, so read it after each request through `static::getContainer()`.
    - Cover delete, vendor creation (`vendor.resolved`), category creation (`category.resolved`), lines, and the 404/409/422 failures.
    - Assert that none of these appear in any message or context (JSON-encode them): the vendor name, amount, address, NIP, document number, idempotency key, own category name, e-mail, password, file name.

## 6. Known bugs

- None open. The mkdir race is fixed (section 3).

## 7. Next tasks

1. Apply the pending `DocumentLinesTest` edit (section 8) and run `docker compose run --rm backend composer test -- tests/Integration/Document/DocumentLinesTest.php`.
2. Write the NFR-10 and NFR-11 tests.
3. Write `ScaleTest`. Keep its runtime reasonable; the suite runs it every time.
4. Run `docker compose run --rm backend composer cs:fix`, then `docker compose run --rm backend composer qa`, and fix until it exits 0. Watch for these:
   - PHPStan: `array_walk($statements, $this->assertNoFullScan(...))` in `ExpenseQueryTest` (the callback's by-ref parameter and key argument); replace it with a `foreach` if PHPStan complains.
   - phpcpd on the tests: phpcpd checks `src` only (see `composer.json`). Check that.
   - Deptrac: Symfony Filesystem used in Infrastructure.
5. Run the production smoke test: `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke`, then `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml down -v`. Every check must PASS, including the download. Record the result.
6. Update `be-changes.md`. Correct the T-23 line, add the new tests to Task coverage, and include the qa tool results and the scale figures.

## 8. Exact place where work was interrupted

In `backend/tests/Integration/Document/DocumentLinesTest.php`, test `testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems`, the last run failed with "Full scan of document_items in: DELETE FROM document_items WHERE document_id = ?" (see section 5). The pending edit, which was not applied:

1. Replace the block

   ```php
   $byDocument = array_values(array_filter(
       [...$manyReads, ...$manyWrites],
       static fn (array $query): bool => str_contains($query['sql'], 'FROM document_'),
   ));
   self::assertCount(6, $byDocument, ...);
   foreach ($byDocument as $statement) {
   ```

   with a filter that keeps only statements where `str_starts_with($query['sql'], 'SELECT') && str_contains($query['sql'], 'FROM document_')`, assert a count of **4** (one read per table per answered detail, PUT and GET), and add a comment that the DELETE plans are checked in `ScaleTest`.
2. Change the docblock "found by document_id" to "read by document_id".
3. The private `lineIndexOf()` helper sits between that test and `testAnItemCategoryOfAnotherUserIsNotFound`. Move it below the other private helpers (style).
