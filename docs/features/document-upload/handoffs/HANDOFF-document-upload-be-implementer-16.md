# HANDOFF-document-upload-be-implementer-16

## 1. Project goal

Stage `be`, fix iteration 4 for feature `document-upload`. Gate "verify" FAILED (`docs/features/document-upload/verification.md`, section "BE fix list", items 1–10). Fix every critical and high finding concerning the backend, run `docker compose run --rm backend composer qa` (must exit 0) and the production smoke test, then update `docs/features/document-upload/be-changes.md` (frontmatter `status: DONE`; describe the iteration-4 fixes under `## Summary`, `## Changed files`, `## Tests`, `## Static analysis`, `## Task coverage`; correct the false line T-23 "ExpenseQueryTest (constant query count, EXPLAIN)" so it lists what each test really asserts).

## 2. Current implementation state

- Fix 1 (critical, storage permissions) is **coded, not yet run**.
- Concurrency test support is half written (2 of 3 support classes exist).
- Nothing else of the fix list is started. No test or `composer qa` has been run in this session.

## 3. Completed tasks

- `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php`:
  - New constants `FOLDER_MODE = 0o755` and `FILE_MODE = 0o644`.
  - `createFolder()` now recurses to the first existing parent, creates each level with `mkdir($dir, FOLDER_MODE)`, then `chmod`s it (the umask can't narrow it).
  - The `.part` file is `chmod`ed to `0o644` before the rename.
  - New private method `setMode()` throws a `RuntimeException` when `chmod` fails.
- `backend/tests/Integration/Document/UploadDocumentTest.php`:
  - New test `testStoredFilesAndTheirFoldersAreReadableByTheWebServer`: it sets `umask(0o027)` during the upload, then asserts file 644, month 755 and year 755.
  - New private helper `mode()`.
- `backend/tests/Integration/Support/ClientScript.php` (new): the child-process program. It boots its own `new Kernel('test', true)` (outside DAMA, so it commits), creates the user (`app:users:create`) if asked, signs in, waits until `startAt`, sends requests (JSON or multipart upload), and prints a JSON list of `{status, headers, body}`.
- `backend/tests/Integration/Support/ClientProcess.php` (new): the parent handle.
  - `start(script)` runs `proc_open` of `php -r 'require "vendor/autoload.php"; …ClientScript::run();'` with cwd at the backend root and env = `getenv()` + `APP_ENV`, `APP_DEBUG`, `APP_SECRET`, `DATABASE_URL`, `APP_CACHE_DIR`, `JWT_*` and `SHELL_VERBOSITY` from `$_SERVER`.
  - `responses()` waits and asserts exit code 0. `run(script)` is start plus responses.
  - `upload(content, name, key)` builds an upload request entry.
  - Committed rows are fine: `tests/bootstrap.php` drops and re-migrates the test DB every run, and `mysql-test` is tmpfs. Use unique e-mails per test (e.g. with a random suffix).

## 4. Changed files

- `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php` (modified)
- `backend/tests/Integration/Document/UploadDocumentTest.php` (modified)
- `backend/tests/Integration/Support/ClientScript.php` (new)
- `backend/tests/Integration/Support/ClientProcess.php` (new)

## 5. Important technical decisions

- **Permissions:** 0755 folders and 0644 files, set explicitly with `chmod`. No shared group. Record this in `be-changes.md`.
- **Concurrency tests (FR-12, NFR-17, FR-36, NFR-16a) are deterministic** through a row/gap lock held by a second MySQL session (`DatabaseLock`, still to be written; full code below). The flow:
  1. A setup `ClientProcess::run` creates the user (committed).
  2. `DatabaseLock::open()`, `userId(email)`, then `hold('SELECT id FROM documents WHERE owner_id = ? AND idempotency_key = ? FOR UPDATE', [ownerId, Uuid::fromString(key)->toBinary()])`. This takes a gap lock on `uniq_documents_owner_idempotency`; `idempotency_key` is `BINARY(16)`.
  3. Start 2 `ClientProcess` with the same upload (same key, same file).
  4. `waitForBlocked('INSERT INTO documents', 2)`. At that moment assert **2 files on disk** (both stored, both inserts blocked).
  5. `release()`, then collect the responses: one 201, one 200 with header `Idempotent-Replayed`, same id.
  6. Assert exactly **1 file** remains (the loser's insert hit a real duplicate-key violation, and `DraftStore` deleted its file, which is the NFR-16 "DB failure leaves no file" proof). A list via `ClientProcess` returns 1 item.
  7. Do the same for vendors: `SELECT id FROM vendors WHERE owner_id = ? AND tax_id = ? FOR UPDATE` with the normalised NIP `5261040828`, 2 concurrent `POST /api/vendors` `{name, taxId}`, `waitForBlocked('INSERT INTO vendors', 2)`. Expect the same id and statuses {201, 200}; `GET /api/vendors` returns 1.
- **NFR-16b (failed multi-step lines write keeps the previous state):**
  1. Through `ClientProcess`: upload, create a vendor, get categories, `PUT details`, then `PUT lines` with 1 item and 1 VAT line.
  2. `DatabaseLock::hold('SELECT id FROM document_vat_lines WHERE document_id = ? FOR UPDATE', [binary doc id])`.
  3. Start a child doing `PUT lines` with 3 new items. `DbalDocumentLinesRepository::replace` deletes items first, then blocks on `DELETE FROM document_vat_lines`.
  4. `waitForBlocked('DELETE FROM document_vat_lines', 1)`, then `kill(id)`, then `release()`.
  5. The child gets a structured 500. A later child `GET /api/documents/{id}` still shows the original 1 item and 1 VAT line.
- `DatabaseLock` code to create at `backend/tests/Integration/Support/DatabaseLock.php` (it was blocked by the handoff, write it exactly):
  - `final readonly class` with a private constructor taking a `Doctrine\DBAL\Connection`.
  - `open()`: `DriverManager::getConnection((new DsnParser(['mysql' => 'pdo_mysql']))->parse($_SERVER['DATABASE_URL']))`.
  - `userId(email)`: `SELECT id FROM users WHERE email = ?`.
  - `hold(sql, params)`: asserts the SQL ends with `FOR UPDATE`, then `beginTransaction` and runs it.
  - `waitForBlocked(prefix, count)`: polls `SELECT ID FROM information_schema.PROCESSLIST WHERE INFO LIKE ? AND ID <> CONNECTION_ID()` every 20 ms for up to 20 s; `Assert::fail` on timeout.
  - `kill(int id)`: `KILL <id>`.
  - `release()`: rollback if a transaction is active, then close.
  - Docblock: it plays a concurrent transaction with locking reads only and never writes.
- **Other fix-list items, as planned:**
  - **NFR-33** (`ExpenseQueryTest`): a new test that calls `page` (without and with a category), `documentTotals`, `itemTotals` and `remainderTotals` with `QueryLog::reset()`, counts the statements, adds 2 more expenses, and asserts the same count. Then EXPLAIN each statement: keys `idx_documents_owner_status_id` / `idx_documents_category_owner_status` / `uniq_document_items_document_position`, and no type `ALL` on `d` and `i`.
    - If the optimizer picks another index for `page` without a category, add `FORCE INDEX (idx_documents_owner_status_id)` in `DbalExpenseQuery` (the same approach as `DbalDocumentListQuery`).
    - `DocumentTestCase::explain()` returns only `table => key`. Add a helper that also returns the `type`.
  - **NFR-32** (`DocumentLinesTest`): the same query count for `PUT /api/documents/{id}/lines` and `GET /api/documents/{id}` with 5 and with 100 items. Generalise `DocumentTestCase::queriesOf()` with a method and a body (`jsonRequest` for non-GET).
  - **NFR-30 / NFR-27 / NFR-28:** a new `tests/Integration/Document/ScaleTest.php`.
    - Data through the API: about 3 owners and about 2 700 uploads. Give each owner its own `REMOTE_ADDR` (the IP limiter allows 1 000), and call `resetUserLimit('document_upload_user', email)` every 200 uploads. Complete part of the documents, and give about 10 documents 200 items each through `PUT lines`.
    - EXPLAIN: list, filtered list, summary count, the idempotency lookup (from a replayed upload), vendor by tax id (`POST` of an existing NIP; `uniq_vendors_owner_tax_id`), vendor name search, categories (`uniq_categories_owner_scope_name`), items and VAT lines by `document_id` (detail GET and the lines DELETEs; `uniq_document_items_document_position` / `uniq_document_vat_lines_document_position`).
    - Timing: measure about 40 runs per endpoint with `hrtime` around `$client->request`. Assert p95 ≤ 200 ms for reads and ≤ 300 ms for writes. Write a report table to `getenv('SCALE_REPORT') ?: var/scale-report.txt`, and copy the figures into `be-changes.md`.
  - **NFR-10:** a new test asserting that every GET (detail, file, summary, list, categories, vendors, currencies) sends no `INSERT`/`UPDATE`/`DELETE` except on `cache_items` (rate limiter), using `QueryLog`, and that the detail is unchanged.
  - **NFR-11:** extend `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` (or add a test).
    - Collect records of all levels per request (add an `all()` method to `RecordingLogger`; the logger is per kernel boot, so read it after each request).
    - Cover delete, vendor creation (`vendor.resolved`), category creation (`category.resolved`), lines, 404/409/422 failures.
    - Assert that the vendor name, amount, address, document number, idempotency key, category name, e-mail and password never appear.
- **Production smoke** (after `composer qa` passes): `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke`, then `... down -v`. Every check must PASS, including the download. Record the result in `be-changes.md`. `smoke/prod-smoke.sh` may need no change.

## 6. Known bugs

- None found yet. A possible risk to watch in the concurrency test: after `resetManager()`, `DoctrineVendorRepository::findSame` uses the injected `$this->entityManager`. That should be the lazy proxy that gets reset; confirm with the test.

## 7. Next tasks

1. Write `DatabaseLock.php` (section 5).
2. Write `tests/Integration/Document/ConcurrentWritesTest.php` (upload race, vendor race, killed lines write), extending `DocumentTestCase`.
3. Write the NFR-33, NFR-32, NFR-10 and NFR-11 tests and `ScaleTest`.
4. Run `docker compose run --rm backend composer cs:fix`, then `docker compose run --rm backend composer qa`, and fix until it exits 0.
5. Run the production smoke test and `down -v`.
6. Update `be-changes.md`.

## 8. Exact place where work was interrupted

I was about to create `backend/tests/Integration/Support/DatabaseLock.php` (the Write call was blocked by the handoff). Nothing after it is started.
