---
feature: document-upload
stage: be
status: DONE
---

# Backend changes: document-upload

## Summary

### Fix iteration 4 (verify FAIL)

This iteration fixes all ten items of the "BE fix list" in `verification.md`:

1. **[critical] Production download was 403.** `LocalFileStorage` created folders with mode `0770` and left files to the process umask. nginx is a different user with a read-only mount, so it could not read them. Folders are now `0755` and files `0644`, set explicitly with `chmod` so the umask cannot narrow them. Folder creation is race-safe: when concurrent uploads create the same month folder, the folder another request created is accepted. It uses `symfony/filesystem`'s `mkdir`, now back in `require` because production code uses it (iteration 1 had removed it while only tests used it). New test: `UploadDocumentTest::testStoredFilesAndTheirFoldersAreReadableByTheWebServer`. The production smoke test now passes, including the byte-for-byte download through nginx.
2. **NFR-33.** `DbalExpenseQuery` uses the index hints named by the architecture. The new `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries` covers `page`, `documentTotals`, `itemTotals` and `remainderTotals`. For each method it asserts the same query count with little and with more data, and `EXPLAIN` shows the named index for each alias and no full scan.
3. **NFR-30, 5. NFR-27 / NFR-28.** New `ScaleTest::testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets`, which can be re-run. Through the API it creates 3 owners with 700 documents each (half completed), 20 vendors each (half with a NIP), an own category, and the 10 newest documents of each owner with 200 items and a VAT line each (2141 documents and 6000 items in all). It then runs `EXPLAIN` on every SELECT, UPDATE and DELETE of each query path and asserts no full scan and the named index:
   - list: `idx_documents_owner_id`
   - drafts and summary: `idx_documents_owner_status_id`
   - detail and lines: `uniq_document_items_document_position`, `uniq_document_vat_lines_document_position`
   - idempotency replay: `uniq_documents_owner_idempotency`
   - vendor by tax id: `uniq_vendors_owner_tax_id`
   - vendor search: `idx_vendors_owner_name_key`
   - categories: `uniq_categories_owner_scope_name`

   It measures 40 runs per endpoint and asserts p95 ≤ 200 ms for reads and ≤ 300 ms for writes. The report goes to `SCALE_REPORT`, by default `backend/var/scale-report.txt`; see Tests. `DbalCategoryList` now forces `uniq_categories_owner_scope_name`. On a small table MySQL chose a full scan, while the architecture names this index (`ref_or_null`).
4. **NFR-32.** New `DocumentLinesTest::testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems`. `PUT …/lines` and `GET /api/documents/{id}` run the same number of queries with 5 and with 100 items, and the SELECTs on `document_items` and `document_vat_lines` are read by `document_id` through their `(document_id, position)` index. `ScaleTest` checks the DELETE plans on many documents.
6. **FR-12 / NFR-17 / FR-36.** New `ConcurrentWritesTest` with real concurrent clients: each runs in its own PHP process with its own MySQL connection (`Support/ClientProcess`, `ClientScript`). A second MySQL session (`Support/DatabaseLock`) holds both clients at the insert, so the race happens every run, in a known order.
   - Two uploads with the same key give one document (201 and a 200 replay) and one stored file.
   - Two creations of the same NIP give one vendor (201 and 200).
7. **NFR-16.**
   - In the concurrent upload test, the losing insert hits a real duplicate-key violation after its file was stored, and its file is removed.
   - `ConcurrentWritesTest::testAFailedLinesWriteLeavesThePreviousLines` kills the connection of a `PUT …/lines` in the middle of its transaction, after the items were deleted. The client gets a structured 500, and the earlier items and VAT lines are unchanged.
8. **NFR-10.** New `ReadsChangeNothingTest::testEveryReadLeavesTheDataUnchanged`. It covers detail, file, summary, list, list of drafts, categories, vendors, vendor search and currencies. Every statement is a SELECT (or the rate limiter's `cache_items`), and detail, list, summary, categories and vendors return identical JSON before and after.
9. **NFR-11.** `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` now also covers the idempotent replay, the 409 conflict, PATCH (document number, place, buyer), vendor and category creation, the 422 details, lines, delete and the 404 delete. It asserts that every event name and the ids appear in the logs. It also asserts that none of the entered data appears in any info-or-higher record: vendor name, NIPs, buyer, address, postal code, city, document number, amount (as a decimal and in minor units), category name, item description, idempotency key and password. The e-mail must be absent from the application's own events and from warning-or-higher records. The one exception is Symfony Security's "Authenticator successful!" info record, which contains the e-mail. Production writes only `error` and above to stderr (Symfony's default `Logger`), so that record is never written. The test follows the existing `Identity/SessionLoggingTest`.
10. **T-23 line corrected.** Task coverage now lists what each test really asserts.

Also: the full suite ran out of PHP memory (128 MB), because PHPUnit keeps finished test objects and each one held its client's request history. `ScaleTest` alone sends thousands of requests. `ApiTestCase::tearDown()` now restarts the client and resets the static `QueryLog`. Peak memory is 100.5 MB.

### Fix iteration 1 (be-review FAIL)

This iteration fixes every high finding of `code-review-be.md`, its medium finding and three of its five low findings:

- **[high] Orphan sweep stalled after the first 500 files of a month.** The storage port now has `nextKeysChangedBefore()`: it returns the next `limit` keys **in name order after the previous run's last key** and wraps round at the end of the folder. The position is kept in a `.sweep-position` file in the month folder, so it is shared by every replica. `SweepWindow` keeps only `limit` names in memory, using two bounded max-heaps (names after the position, and names from the start for the wrap-round), however many files the folder holds. A run still checks at most 500 files and makes one `IN` query, and successive runs reach every file. New test: `SweepOrphanedFilesTest::testSuccessiveRunsReachAnOrphanBeyondTheLimit` (limit 2, three referenced files plus an orphan that sorts last: run 1 keeps it, run 2 removes it, run 3 wraps round).
- **[high] `Document::completeDetails()` accepted partial details.** It now throws `ValidationFailed` (`details`) unless all five details are set, then sets the details and the status `complete`. No sequence of domain calls can leave a complete document without its required fields.
- **[high] Table write in `ListDocumentsTest`.** I removed `testAStatusUnknownToThisVersionIsListedAsUnknown`, which ran `UPDATE documents SET status = 9`. As the reviewer recommended, the new architecture test `tests/Architecture/DocumentStatusStorageTest` proves forward compatibility structurally, without running domain logic:
  - the status is an int-backed enum with values 1 and 2
  - `Document::$status` is a plain `int`, so any stored number hydrates
  - `DocumentStatus::codeOf()` is `tryFrom(...)?->code() ?? UNKNOWN_CODE`
  - no file in `src/` maps a stored status with the strict `DocumentStatus::from()` or `tryFrom()`

  **Note for the matrix:** FR-13 lists "a document stored with an unknown status number is returned by the list as a string without error" as `integration`. Without a table write, a client cannot create that state. It is now covered by the architecture test above, and the e2e row NFR-38 (frontend) is unchanged.
- **[medium] `symfony/filesystem`.** I removed it from `require` with `composer remove`. `symfony/filesystem` and `symfony/polyfill-mbstring` were then pinned back to their previous versions, so only the lock's content hash changed. `LocalFileStorage` now uses native `mkdir`, `rename` and `unlink`, with failures raised as `RuntimeException`. The package stays installed as a dependency of `symfony/framework-bundle`, and only the test support code uses it.
- **[low] Fixed:**
  - `DraftStore` closes the upload stream in a `finally`.
  - The future-date rule (`ExpenseDetails::pastExpenseDate()`, still the one domain rule that `complete()` also uses) now runs inside the violation collector, so a future date is reported together with the other violations. New test: `CompleteDocumentDetailsTest::testAFutureDateIsReportedTogetherWithTheOtherViolations`.
  - The `fileinfo` statement below is corrected: the content type is decided by magic bytes (`MediaType::fromSignature`).
- **[low] Not changed:** the migration docblock comment and `DATETIME` versus `DATETIME(6)`. `Version20261206164545` is already committed (`d7f8fe5`), and committed migrations are never edited. Both findings are harmless: the comment does not affect behaviour, and ordering uses the UUID v7 id.

### Original implementation

The backend of `document-upload` lives in a new bounded context `Document` (`backend/src/Document/`). It has `Domain/`, `Application/`, `Infrastructure/` and `Contract/` layers and is registered in `deptrac.contexts.yaml`. The owner comes from the new `Identity/Contract/CurrentUser` port, so the context never reads Identity's infrastructure.

### Endpoints (all under `/api` and in the generated OpenAPI 3.1 spec; every one needs the `__Host-jwt` cookie)

| Method and path | Purpose |
|---|---|
| `POST /api/documents` | Multipart upload of one file (JPEG/PNG/PDF, at most 10 MB, type detected from the content's magic bytes by `MediaType::fromSignature`) with an optional `kind` and a required `Idempotency-Key`. Creates a `details_missing` draft (201). A retry with the same key and file returns the same document (200). The same key with another file is 409. |
| `GET /api/documents` | Keyset-paginated list, newest first (`ORDER BY id DESC`), with an opaque cursor, `limit` (default and maximum) and `status=details_missing` filter. No `OFFSET`. |
| `GET /api/documents/summary` | Count of the caller's drafts, using index `(owner_id, status, id)`. |
| `GET /api/documents/{id}` | One document with optional data, vendor, category with parent, items and VAT lines. |
| `PATCH /api/documents/{id}` | Changes the kind and the optional data groups (document number, dates, billing period, payment method, place of purchase, buyer). Allowed on drafts and complete documents. |
| `PUT /api/documents/{id}/details` | Applies the five required details (amount, currency (default PLN), expense date, vendor, category) together, or rejects them all. The status follows from the details and never from the client. |
| `PUT /api/documents/{id}/lines` | Replaces items and VAT lines together in one transaction with batch inserts. Requires a document currency. |
| `GET /api/documents/{id}/file` | Access check, then an empty body with `X-Accel-Redirect` to `/_documents/<key>`, `nosniff`, a safe `Content-Disposition` (inline/attachment), a restrictive CSP and `Cache-Control: private`. |
| `DELETE /api/documents/{id}` | Deletes the row, items, VAT lines and the file (204). A repeat returns 404. |
| `GET /api/categories`, `POST /api/categories` | Two-level taxonomy: the 56 seeded system categories (18 top-level, 38 subcategories) plus the user's own. Users can create their own top-level categories or subcategories. |
| `GET /api/vendors`, `POST /api/vendors` | Name-prefix search with keyset pagination. Find-or-create by NIP/tax id, otherwise by name, within the owner. The NIP checksum is validated and the NIP normalised. |
| `GET /api/currencies` | ISO 4217 currencies with their minor digits (cacheable). |

Another user's document, vendor or category gets the same 404 as an unknown id. Every state-changing request carrying a cross-site marker (`Sec-Fetch-Site: cross-site` / a foreign `Origin`) is refused by `SameOriginRequestSubscriber`.

### Schema (migration `Version20261206164545`)

- New tables: `documents`, `vendors`, `categories`, `document_items`, `document_vat_lines`, plus `cache_items` (rate-limiter state shared by replicas).
- Ids are UUID v7 `BINARY(16)` (custom type `uuid_binary`).
- `kind`, `status`, `payment_method` and item `unit` are `TINYINT UNSIGNED` (custom type `tinyint`) with column `COMMENT` mappings.
- Money, discount and line total are `BIGINT` minor units. Quantity is `BIGINT` thousandths. No float anywhere.
- Named indexes:
  - `documents`: `(owner_id, id)`, `(owner_id, status, id)` and unique `uniq_documents_owner_idempotency`
  - `vendors`: unique `(owner_id, tax_id)` and the name key
  - `categories`: by owner/parent
  - `document_items` and `document_vat_lines`: `(document_id, position)`
  - an index on every foreign key
- The 56 system categories are seeded with stable ids.

### Decisions taken during implementation

- Timestamps are `DATETIME` without fractional precision. Ordering uses the UUID v7 id, so precision is not needed.
- In `PATCH`, an absent field stays as it is and `null` clears it. A nested object (place of purchase, buyer, billing period) replaces the whole group.
- `Contract/ExpenseQuery` (for expense-insights and chat) returns only complete documents of the caller. `ExpenseView` is grouped into value objects (`ExpenseVendor`, `ExpenseCategory`, `CurrencyTotal`). It adds `remainderTotals`: total minus items' sum, attributed to the document's category and never negative. A top-level category includes its subcategories, resolved from the small category set with no recursive query.
- Orphaned or unfinished files are reconciled by the console command `app:documents:sweep-orphans` (optional month argument), which uses the storage port's listing and removal methods.
- The list queries use `FORCE INDEX` hints. With few rows, MySQL otherwise picks `uniq_documents_owner_idempotency` plus a filesort. The `EXPLAIN` tests prove the intended indexes.
- Own categories are listed after system categories, ordered by parent and then name.
- A test alias `test.limiter.catalog_create_user` (`when@test` in `services.yaml`) lets the rate-limit test reset the limiter state.
- `tests/Integration/Support/OpenApiSpec.php`: JSON-pointer references are now percent-decoded, which the new `{id}` paths needed.
- `backend/docker/php/zz-uploads.ini` sets `upload_max_filesize=10M`, `post_max_size=11M`, `max_file_uploads=2`, `display_errors=Off` and `log_errors=On` in both images. Before this, a body beyond `post_max_size` on the dev server printed a PHP warning ahead of the JSON. **The dev image must be rebuilt** (`docker compose up -d --build backend`).
- New runtime dependencies (`require`):
  - `symfony/uid` for UUID v7 ids
  - `symfony/rate-limiter` for per-user and per-IP limits
  - `symfony/filesystem`: added at first, removed in fix iteration 1, and added back in fix iteration 4 for race-safe folder creation in `LocalFileStorage`. The content type comes from magic bytes, not from `fileinfo`.
- Rate limiters (`framework.yaml`, stored in pool `cache.rate_limiter` on Doctrine DBAL):
  - `document_upload_user`: token bucket 200, 120/min
  - `document_upload_ip`: token bucket 1000, 600/min
  - `document_file_user`: sliding window, 600/min
  - `catalog_create_user`: sliding window, 60/min, for vendor and category creation

  A burst of 100 uploads passes. A 429 carries `Retry-After`.
- Storage: `LocalFileStorage` writes to `DOCUMENTS_DIR` mounted at `/app/var/documents`. The storage key is a server-generated UUID v7 plus an extension from the detected type. Uploads are streamed with constant memory, and the test environment uses its own folder.
  - **Host folder permissions:** in production the host folder (`./storage/documents` by default on the Mac) must be writable by the container's `www-data` (uid 82 on Alpine). The prod image creates `/app/var/documents` owned by `www-data`. The dev server runs as root.
- No Messenger, queue, worker or OCR dependency was added. Statuses are an int-backed enum, and a stored number unknown to this version is listed as `unknown` without error (NFR-38).

### Things to know

- **Dev database side effect:** while checking migrations, a first `doctrine:migrations:migrate prev` ran when the dev DB had only `Version20261205143302` applied. It rolled that migration back and dropped the dev `users` table, which `migrate latest` re-created empty. Dev users have to be re-created with `app:users:create`. The test database is not affected.
- The `smoke/prod-smoke.sh` additions were first run in fix iteration 4, and every check passed (see Tests).
- Throwaway check scripts remain in the git-ignored `backend/var/`: `nullsafe.php`, `migration-data-check.php`, `post-max-size-check.php`, `post-max-size-kernel.php`, `timing-check.php`. They are not part of the code.

## Changed files

Fix iteration 4:

- `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php`: folders `0755` and files `0644` set explicitly, so nginx can serve them (fix 1). Race-safe recursive folder creation with Symfony Filesystem.
- `backend/composer.json`, `backend/composer.lock`: `symfony/filesystem ^7.3` added back to `require` with `composer require`, because production code now uses it. Side effect: `symfony/polyfill-mbstring` 1.43.3 → 1.44.1.
- `backend/src/Document/Infrastructure/Contract/DbalExpenseQuery.php`: `FORCE INDEX` on the architecture's named indexes for the page and the category sums (NFR-33).
- `backend/src/Document/Infrastructure/Persistence/Doctrine/DbalCategoryList.php`: `FORCE INDEX (uniq_categories_owner_scope_name)`, the plan the architecture names (NFR-30).
- `backend/tests/Integration/ApiTestCase.php`: `tearDown()` restarts the client and resets `QueryLog`, which keeps memory bounded across the suite.
- `backend/tests/Integration/Document/DocumentTestCase.php`: `queriesOf()` with method and body, `plan()`/`explain()`, `assertNoFullScan()` (derived tables such as `<derived2>` are skipped, because they are a query's bounded intermediate result).
- `backend/tests/Integration/Document/UploadDocumentTest.php`: new `testStoredFilesAndTheirFoldersAreReadableByTheWebServer` (fix 1).
- `backend/tests/Integration/Document/ExpenseQueryTest.php`: new NFR-33 test.
- `backend/tests/Integration/Document/DocumentLinesTest.php`: new NFR-32 test.
- `backend/tests/Integration/Document/ConcurrentWritesTest.php` (new): FR-12, NFR-17, FR-36 and NFR-16 races.
- `backend/tests/Integration/Document/ReadsChangeNothingTest.php` (new): NFR-10.
- `backend/tests/Integration/Document/ScaleTest.php` (new): NFR-27, NFR-28 and NFR-30, and writes the scale report.
- `backend/tests/Integration/Document/UploadSafetyTest.php`: the extended NFR-11 log test.
- `backend/tests/Integration/Support/RecordingLogger.php`: `all()` returns the records of every level.
- `backend/tests/Integration/Support/ClientProcess.php`, `ClientScript.php` (new): run a sequence of requests through the real kernel in a separate PHP process with its own connection, as a concurrent client.
- `backend/tests/Integration/Support/DatabaseLock.php` (new): a second MySQL session that holds row locks, waits until clients block on a statement, and can kill a client's connection.
- `smoke/prod-smoke.sh`, `docker-compose.e2e.yml`: unchanged (no endpoint changed). The smoke test was run and passed (see Tests).

Fix iteration 1:

- `backend/src/Document/Domain/Document/Document.php`: `completeDetails()` rejects incomplete details (domain invariant "complete ⇔ five details set").
- `backend/src/Document/Domain/Document/ExpenseDetails.php`: the future-date rule extracted to `pastExpenseDate()` (one implementation, used by `complete()` and by the input validation).
- `backend/src/Document/Application/DetailsInput.php`: checks the future date inside the violation collector.
- `backend/src/Document/Application/DraftStore.php`: closes the upload stream after `put` (`finally`).
- `backend/src/Document/Domain/File/FileStorage.php`: port method `keysChangedBefore()` → `nextKeysChangedBefore()`, which continues after the previous call and wraps round.
- `backend/src/Document/Application/SweepOrphanedFiles.php`: uses `nextKeysChangedBefore()`; docblock updated.
- `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php`: native file functions instead of `symfony/filesystem`; resumable key listing with a `.sweep-position` marker per month folder; `.part` removal bounded by the limit.
- `backend/src/Document/Infrastructure/Storage/SweepWindow.php` (new): the next `limit` names after a position in name order, with wrap-round and bounded memory.
- `backend/composer.json`, `backend/composer.lock`: `symfony/filesystem` removed from `require` (lock: content hash only).
- `backend/tests/Integration/Document/SweepOrphanedFilesTest.php`: new `testSuccessiveRunsReachAnOrphanBeyondTheLimit`.
- `backend/tests/Integration/Document/ListDocumentsTest.php`: removed the test that wrote to `documents`.
- `backend/tests/Architecture/DocumentStatusStorageTest.php` (new): the structural proof that an unknown stored status number loads and maps to `unknown`.
- `backend/tests/Integration/Document/CompleteDocumentDetailsTest.php`: new `testAFutureDateIsReportedTogetherWithTheOtherViolations`.
- `smoke/prod-smoke.sh`, `docker-compose.e2e.yml`: unchanged (no endpoint changed).

Original implementation:

Configuration, images and checks outside the code:

- `backend/Dockerfile`: copies `docker/php/zz-uploads.ini` into the dev and prod stages. Prod creates `/app/var/documents` owned by `www-data`.
- `backend/docker/php/zz-uploads.ini`: upload limits (10 MB file, 11 MB post, 2 files), `display_errors=Off`, `log_errors=On`.
- `backend/composer.json`, `backend/composer.lock`: add `symfony/uid` and `symfony/rate-limiter` to `require` (`symfony/filesystem` was removed again in fix iteration 1).
- `backend/config/packages/doctrine.yaml`: types `uuid_binary` and `tinyint`, and the `Document` XML mapping.
- `backend/config/packages/framework.yaml`: rate-limiter cache pool on DBAL and four limiters.
- `backend/config/routes.yaml`: 14 new API routes (summary before `{id}`, `id` requirement).
- `backend/config/services.yaml`: `Document` ports bound to adapters, the `DOCUMENTS_DIR` storage location, and the limiter test alias.
- `backend/deptrac.contexts.yaml`: registers `Document` and `DocumentContract` (Document → DocumentContract, IdentityContract, Shared).
- `backend/migrations/Version20261206164545.php`: creates the five document tables and `cache_items`, seeds the 56 system categories, with a reversible `down()`.
- `smoke/prod-smoke.sh`:
  - upload with a retry, list, vendor, categories, completing the details with `fuel`
  - download through `X-Accel-Redirect` with the safety headers
  - delete, 401 without a session
  - a 3 MB upload round-trip and an over-limit 413
- `docker-compose.e2e.yml`: unchanged (its `/api/users/me` healthcheck is still valid).

Shared kernel and Identity:

- `backend/src/Identity/Contract/CurrentUser.php`: port giving other contexts the signed-in user's id.
- `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php`: adapter on Symfony Security.
- `backend/src/Shared/Domain/DomainRejection.php`, `RejectionKind.php`, `ResourceNotFound.php`, `ValidationFailed.php`, `Violation.php`, `ViolationCollector.php`: generic domain rejection types (no business rules) mapped to structured errors.
- `backend/src/Shared/Domain/UuidFormat.php`: canonical UUID text check.
- `backend/src/Shared/Infrastructure/Http/ApiError.php`, `ApiExceptionSubscriber.php`, `ApiProblem.php`: structured errors with field violations, machine-readable `reason`, and `Retry-After`.
- `backend/src/Shared/Infrastructure/Http/ApiCacheControlSubscriber.php`: `private, no-store` by default for API responses.
- `backend/src/Shared/Infrastructure/Http/JsonBody.php`, `JsonObject.php`: bounded JSON body parsing into typed accessors.
- `backend/src/Shared/Infrastructure/Http/SameOriginRequestSubscriber.php`: CSRF control for state-changing requests.
- `backend/src/Shared/Infrastructure/OpenApi/ApiDefinition.php`: includes the Document schemas and operations.
- `backend/src/Shared/Infrastructure/Persistence/Doctrine/ResultRow.php`: typed reads of DBAL rows.
- `backend/src/Shared/Infrastructure/Persistence/Doctrine/TinyIntType.php`, `UuidBinaryType.php`: Doctrine types for `TINYINT UNSIGNED` and `BINARY(16)` UUIDs.

Document domain (`backend/src/Document/Domain/`):

- `BoundedText.php`, `CalendarDate.php`, `Clock.php`, `CodedEnum.php`, `IdGenerator.php`: bounded text, dates, time and id ports, and the int-backed enum contract.
- `Document/Document.php`: aggregate. Draft creation, details applied all-or-nothing, status derived, kind and optional data changes.
- `Document/DocumentKind.php`, `DocumentStatus.php`, `PaymentMethod.php`: int-backed enums with explicit values.
- `Document/ExpenseDetails.php`, `DocumentDates.php`, `DocumentExtras.php`, `Buyer.php`, `DocumentUpload.php`: embedded value objects and the upload description.
- `Document/DocumentRepository.php`, `DocumentNotFound.php`, `DocumentCurrencyMissing.php`, `IdempotencyKeyConflict.php`: port and rejections.
- `File/FileStorage.php`, `IncomingFile.php`, `StoredFile.php`, `MediaType.php`, `FileTooLarge.php`, `UnsupportedMediaType.php`: storage port and file rules.
- `Lines/DocumentItem.php`, `DocumentLines.php`, `ItemInput.php`, `ItemPriceInput.php`, `LineAmountBound.php`, `LineAmounts.php`, `Quantity.php`, `UnitOfMeasure.php`, `VatLine.php`, `VatLineInput.php`, `VatRate.php`, `DocumentLinesRepository.php`: item and VAT line rules (half-up integer rounding, discount and line total bounds, the closed unit and rate sets).
- `Money/Currency.php`, `Money.php`: ISO 4217 currencies with minor digits; money in minor units.
- `Category/Category.php`, `CategoryCatalog.php`, `CategoryName.php`, `CategoryNotFound.php`, `CategoryRepository.php`: two-level taxonomy, visibility, sibling-name rule, own-category limit.
- `Vendor/Vendor.php`, `VendorDraft.php`, `TaxId.php`, `Address.php`, `VendorNotFound.php`, `VendorRepository.php`: vendor with NIP checksum and address.

Document application (`backend/src/Document/Application/`):

- `UploadDocument.php`, `UploadOutcome.php`, `DraftStore.php`: idempotent upload. The file is stored, the row inserted, and the file removed if the insert fails.
- `CompleteDocumentDetails.php`, `DetailsInput.php`: apply the five details. Also callable by a later process.
- `UpdateDocument.php`, `DocumentRevision.php`: kind and optional data.
- `ReplaceDocumentLines.php`: items and VAT lines in one transaction. Usable without HTTP (FR-33).
- `DeleteDocument.php`: row, lines and file.
- `CreateCategory.php`, `CategoryList.php`, `FindOrCreateVendor.php`, `VendorSearch.php`: catalog use cases and query ports.
- `DocumentListQuery.php`, `DocumentDetailQuery.php`, `OwnedDocuments.php`, `FileContent.php`: read ports and the owner-scoped lookup.
- `SweepOrphanedFiles.php`, `TransactionRunner.php`: orphan reconciliation and the transaction port.

Document contract (`backend/src/Document/Contract/`):

- `ExpenseQuery.php`, `ExpensePage.php`, `ExpenseView.php`, `ExpenseVendor.php`, `ExpenseCategory.php`, `CurrencyTotal.php`: expense query for expense-insights and chat.

Document infrastructure (`backend/src/Document/Infrastructure/`):

- `Http/*Controller.php` (14): one controller per route.
- `Http/UploadInput.php`, `UploadedFileContent.php`, `DocumentRevisionInput.php`, `DocumentLinesInput.php`, `AddressInput.php`, `QueryParameters.php`, `ListCursor.php`: input mapping into typed values and the opaque cursor.
- `Http/DocumentPresenter.php`, `FileResponseFactory.php`: JSON views and the `X-Accel-Redirect` response (PHP streaming fallback in dev and test).
- `Http/RateLimit/DocumentRateLimits.php`: limiter use and 429 mapping.
- `Http/OpenApi/DocumentSchemas.php`: OpenAPI schemas and operations of the context.
- `Persistence/Doctrine/Doctrine*Repository.php`, `DbalDocumentLinesRepository.php`, `DoctrineTransactionRunner.php`: repository adapters (batch line inserts).
- `Persistence/Doctrine/DbalDocumentListQuery.php`, `DbalDocumentDetailQuery.php`, `DbalCategoryList.php`, `DbalVendorSearch.php`, `DocumentRows.php`, `DocumentSchema.php`: read models with constant query counts and indexed paths.
- `Persistence/Doctrine/UniqueInsert.php`: catches a duplicate-key violation and re-reads the winner (idempotency, vendor dedup).
- `Persistence/Doctrine/mapping/*.orm.xml` (9): XML mappings.
- `Storage/LocalFileStorage.php`: filesystem adapter on `DOCUMENTS_DIR` with streaming writes.
- `Contract/DbalExpenseQuery.php`: implementation of `ExpenseQuery`.
- `Cli/SweepOrphanedFilesCommand.php`: `app:documents:sweep-orphans`.
- `Clock/SystemClock.php`, `Id/SymfonyUuidV7Generator.php`: clock and UUID v7 adapters.

Tests:

- `backend/tests/Integration/ApiTestCase.php`: multipart upload helpers and a test documents folder cleaned between tests.
- `backend/tests/Integration/Support/SampleFiles.php`: real JPEG/PNG/PDF and sized samples.
- `backend/tests/Integration/Support/QueryLog.php`, `QueryLogConnection.php`, `QueryLogDriver.php`, `QueryLogStatement.php`: DBAL driver middleware recording the queries of a request, for query counts and `EXPLAIN`.
- `backend/tests/Integration/Support/OpenApiSpec.php`: percent-decoding of JSON pointers.
- `backend/tests/Integration/Shared/AccessControlTest.php`: route sweep with a concrete id, including the new routes.
- `backend/tests/Integration/Shared/OpenApi/OpenApiDocumentTest.php`: all 17 operations and 12 paths.
- `backend/tests/Integration/Shared/OpenApi/OpenApiContractTest.php`: provokes every documented status of the new operations; non-JSON only for the file operation.
- `backend/tests/Integration/Document/DocumentTestCase.php`: shared setup through the API (users, uploads, details), plus the `EXPLAIN` helper.
- `backend/tests/Integration/Document/DocumentContractCases.php`: the contract cases per Document operation.
- `backend/tests/Integration/Document/*Test.php` (14): behaviour tests listed under Task coverage.

## Tests

**Fix iteration 4.** Command: `docker compose run --rm backend composer qa` (which ends with `composer test`), run on 2026-12-07 after the last code change. Exit code 0.

```
PHPUnit 12.5.47 by Sebastian Bergmann and contributors.
Runtime:       PHP 8.5.13
Configuration: /app/phpunit.xml.dist
...............................................................  63 / 250 ( 25%)
............................................................... 126 / 250 ( 50%)
............................................................... 189 / 250 ( 75%)
.............................................................   250 / 250 (100%)
Time: 00:24.904, Memory: 100.50 MB
OK (250 tests, 15558 assertions)
```

Result: **250 passed, 0 failed**, 0 skipped. There are 8 new tests:

- `UploadDocumentTest::testStoredFilesAndTheirFoldersAreReadableByTheWebServer`
- `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries`
- `DocumentLinesTest::testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems`
- `ConcurrentWritesTest` (3 tests)
- `ReadsChangeNothingTest::testEveryReadLeavesTheDataUnchanged`
- `ScaleTest::testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets`

`UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` was extended.

The first full run failed with a fatal "Allowed memory size of 134217728 bytes exhausted" in `UploadDocumentTest`, after `ScaleTest`. The cause and the fix (`ApiTestCase::tearDown()`) are in the Summary. The run above was made after that fix.

**Scale report (NFR-27, NFR-28, NFR-30)**, written by `ScaleTest` to `backend/var/scale-report.txt` (re-run with `docker compose run --rm backend vendor/bin/phpunit --filter ScaleTest`). Rows: documents 2141, items 6000, vendors 60, categories 59, across 3 owners. Every path used the index the test requires, with no full scan. The timings are taken in the test kernel (debug mode, query log, a rolled-back transaction, a kernel reboot per request), so they are an upper bound.

| Request (40 runs each) | p50 ms | p95 ms | Budget ms |
|---|---|---|---|
| GET list | 2.2 | 2.9 | 200 |
| GET list, next page | 2.0 | 2.2 | 200 |
| GET list of drafts | 1.9 | 2.1 | 200 |
| GET summary | 2.2 | 2.7 | 200 |
| GET detail (200 items) | 2.8 | 3.1 | 200 |
| GET file | 2.5 | 3.3 | 200 |
| GET categories | 2.1 | 2.6 | 200 |
| GET vendors search | 1.9 | 2.1 | 200 |
| POST upload | 4.5 | 5.5 | 300 |
| PATCH document | 2.9 | 3.3 | 300 |
| PUT details | 3.5 | 4.4 | 300 |
| PUT lines (200 items) | 16.3 | 19.2 | 300 |

**Production smoke test.** Command: `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke`, followed by `… down -v`. Result: **25 of 25 checks PASS**, "All production smoke checks passed". These include:

- "GET /api/documents/{id}/file serves the stored file byte for byte through nginx (200, image/png, nosniff, inline, private)": the critical fix 1
- "the storage folder is internal to nginx (GET /_documents/ is 404)"
- the 3 MB round trip
- the 413 for a file over 10 MB

**Fix iteration 1.** Command: `docker compose run --rm backend composer qa` (which ends with `composer test`), run on 2026-12-06 after the last code change.

```
PHPUnit 12.5.47 by Sebastian Bergmann and contributors.
Runtime:       PHP 8.5.13
Configuration: /app/phpunit.xml.dist
...............................................................  63 / 242 ( 26%)
............................................................... 126 / 242 ( 52%)
............................................................... 189 / 242 ( 78%)
.....................................................           242 / 242 (100%)
Time: 00:08.469, Memory: 74.50 MB
OK (242 tests, 6683 assertions)
```

Result: **242 passed, 0 failed**, 0 skipped. Compared with iteration 0, there are 4 new tests and 1 removed one:

- `SweepOrphanedFilesTest::testSuccessiveRunsReachAnOrphanBeyondTheLimit`
- `CompleteDocumentDetailsTest::testAFutureDateIsReportedTogetherWithTheOtherViolations`
- `DocumentStatusStorageTest` (3 architecture tests)
- removed: `ListDocumentsTest::testAStatusUnknownToThisVersionIsListedAsUnknown`

The `smoke/prod-smoke.sh` and the timing runs were not repeated, because no endpoint or query changed.

**Iteration 0** (kept for the record). Command: `docker compose run --rm -T backend composer qa` (which ends with `composer test`), run on 2026-12-06 after the last code change.

```
PHPUnit 12.5.47 by Sebastian Bergmann and contributors.
Runtime:       PHP 8.5.13
Configuration: /app/phpunit.xml.dist
...............................................................  63 / 238 ( 26%)
............................................................... 126 / 238 ( 52%)
............................................................... 189 / 238 ( 79%)
.................................................               238 / 238 (100%)
Time: 00:07.873, Memory: 74.50 MB
OK (238 tests, 6350 assertions)
```

Result: **238 passed, 0 failed**, 0 skipped. These are architecture and integration tests only, with no test doubles.

Command runs recorded for the plan:

- **Migrations up/down/up with data (T-3, T-41)** on the dev database through the running dev server:
  - Setup: user `migration-check@example.com` created with `app:users:create`, a PNG uploaded (201), a vendor created (201), details completed with top-level `transport` (200), lines with an item (unit `l`) in the subcategory `fuel` (200).
  - Before: users 1, documents 1, items 1, vendors 1, categories 56.
  - `bin/console doctrine:migrations:migrate prev`: "Migrating down to Version20261205143302 … 1 migrations executed, 7 sql queries". The users row (id 1, same e-mail) was unchanged.
  - `down()` order: drop `document_vat_lines`, `document_items`, `documents`, `vendors`, then `DELETE FROM categories WHERE parent_id IS NOT NULL` (children before parents), drop `categories`, drop `cache_items`. The foreign keys held at every step. Document data is dropped, as reverting a create-table migration implies, and users are kept.
  - `bin/console doctrine:migrations:migrate latest`: "1 migrations executed, 68 sql queries". After: users 1 (same e-mail), documents 0, system categories 56 (18 top-level).
- **Images (T-7, T-21)**: dev (`docker compose build backend`) and prod (`docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml build backend`) both report `fileinfo=loaded upload_max_filesize=10M post_max_size=11M max_file_uploads=2`. In prod, `/app/var/documents` is owned by `www-data`. The smoke stack was removed with `down -v`.
- **Body beyond `post_max_size` on the dev server (T-21)**: a 12 583 055-byte request gets `HTTP/1.1 413 Content Too Large`, `Content-Type: application/json`, `{"code":413,"message":"The file is larger than 10 MB.","reason":"file_too_large"}`. Before the `display_errors=Off` fix it returned a PHP warning followed by JSON.
- **Timing (T-23, NFR-28)**:
  - Setup: prod mode (`APP_ENV=prod APP_DEBUG=0`) inside the dev container with local MySQL. 10 000 generated documents (two owners × 5000, half of owner 1 complete). 10 warm-up requests, then 50 measured requests per endpoint, timed at the client.

  | Request | p50 | p95 | max |
  |---|---|---|---|
  | `GET /api/documents?limit=50` | 8.5 ms | 12.1 ms | 16.2 ms |
  | `GET /api/documents?status=details_missing&limit=50` | 9.0 ms | 12.4 ms | 13.4 ms |
  | `GET /api/documents/summary` | 7.8 ms | 8.7 ms | 9.3 ms |
  | `PUT /api/documents/{id}/details` | 10.7 ms | 13.7 ms | 16.9 ms |

  The budgets (reads ≤ 200 ms, writes ≤ 300 ms) are met. The generated rows were deleted afterwards.
- **Smoke script (T-24)**: extended but not run, because it needs the FE nginx `/_documents/` location (FE stage). The verifier runs it.

## Static analysis

**Fix iteration 4.** Command: `docker compose run --rm backend composer qa` (exit 0), run on 2026-12-07 after the last code change. `composer cs:fix` was run before it.

| Tool | Result | Errors |
|---|---|---|
| PSR-4 check (`composer dump-autoload --strict-psr`) | "Generated optimized autoload files containing 7533 classes", no PSR-4 warnings | 0 |
| PHP-CS-Fixer (PSR-12, PER-CS, Symfony) | "Found 0 of 199 files that can be fixed" | 0 |
| PHPStan (level max, strict, Symfony, Doctrine, PHPUnit) | "[OK] No errors" | 0 |
| PHPMD | passed, no output | 0 |
| Deptrac layers (`deptrac.yaml`) | Violations 0, Skipped 0, Uncovered 0, Allowed 948, Warnings 0, Errors 0 | 0 |
| Deptrac contexts (`deptrac.contexts.yaml`) | Violations 0, Skipped 0, Uncovered 643, Allowed 175, Warnings 0, Errors 0 | 0 |
| phpcpd | "No code clones found." | 0 |
| PHPUnit | OK (250 tests, 15558 assertions) | 0 |

In this iteration, PHPStan first reported 36 errors in the new tests (offset access on lists, `mixed` from pipes and headers) and one "Cannot unset property … might have hooks" in `ApiTestCase`. All were fixed in the code, with no suppression. No approved exceptions. No tool configuration, `tests/Architecture/` file or `qa` script was changed.

**Fix iteration 1.** Command: `docker compose run --rm backend composer qa` (exit 0), after the last code change.

| Tool | Result | Errors |
|---|---|---|
| PSR-4 check (`composer dump-autoload --strict-psr`) | "Generated optimized autoload files containing 7527 classes", no PSR-4 warnings | 0 |
| PHP-CS-Fixer (PSR-12, PER-CS, Symfony) | "Found 0 of 193 files that can be fixed" | 0 |
| PHPStan (level max, strict, Symfony, Doctrine, PHPUnit) | "[OK] No errors" | 0 |
| PHPMD | passed, no output | 0 |
| Deptrac layers (`deptrac.yaml`) | Violations 0, Skipped 0, Uncovered 0, Allowed 946, Warnings 0, Errors 0 | 0 |
| Deptrac contexts (`deptrac.contexts.yaml`) | Violations 0, Skipped 0, Uncovered 641, Allowed 175, Warnings 0, Errors 0 | 0 |
| phpcpd | "No code clones found." | 0 |
| PHPUnit | OK (242 tests, 6683 assertions) | 0 |

The only addition to `tests/Architecture/` is the new `DocumentStatusStorageTest`. The existing architecture tests are unchanged.

There are no approved exceptions and no suppressions (`@phpstan-ignore`, baseline, `@SuppressWarnings`). No tool configuration was changed. The only change to `deptrac.contexts.yaml` is registering the `Document` context.

## Task coverage

Test files are in `backend/tests/Integration/Document/` unless a path is given.

| Task | Tests / evidence |
|---|---|
| T-1 Domain core | `CompleteDocumentDetailsTest::testTheAmountFollowsTheMinorDigitsOfTheCurrency` (JPY 0, PLN/EUR 2, KWD/BHD 3, `12.5` → `12.50`, large amount exact), `testInvalidDetailsAreRefusedAndTheDocumentStaysADraft`, `testTheExpenseDateIsNotInTheFutureOfTheBusinessTimeZone`, `testAStatusSentByTheClientIsIgnored`, `testAFutureDateIsReportedTogetherWithTheOtherViolations`; `UploadDocumentTest::testTheFileAndTheIdempotencyKeyAreRequiredAndTheKindMustBeKnown`. `Document::completeDetails()` refuses partial details. A client cannot reach this path, because the input is validated first, so it is enforced in the domain and is not observable over HTTP; `tests/Architecture/` (layers, no framework in Domain); Deptrac contexts |
| T-2 Other concepts | `VendorsTest::testAVendorIsCreatedWithANormalisedNip`, `testAWrongNipCheckDigitIsRefused`, `testInvalidVendorsAreRefused`; `UpdateDocumentTest::testTheBuyerTaxIdIsNormalisedAndChecked`, `testInvalidChangesAreRefusedAndNothingChanges` (period order, bounds); `DocumentLinesTest::testInvalidItemsAreRefused`, `testInvalidVatLinesAreRefused`, `testTheNumberOfLinesIsBounded` |
| T-3 Persistence | `tests/Integration/Shared/DatabaseSchemaTest` (mapping = migrations); migration up/down/up command run (Tests); index names in `Version20261206164545` |
| T-4 Storage | `UploadDocumentTest::testClientFileNamesNeverChooseTheStoragePath`, `testAnUploadedFileBecomesADraftAndIsStoredByteForByte`; `ApiTestCase` uses its own documents folder; `UploadSafetyTest::testAStorageFailureIsAStructuredErrorAndLeavesNoDocument` |
| T-5 Owner identity | `AccessControlTest::testOwnerFieldsSentByTheClientAreIgnored`; `UploadDocumentTest::testIdempotencyKeysOfDifferentUsersAreIndependent`; Deptrac contexts (Document uses only `IdentityContract`) |
| T-6 Structured errors | `CompleteDocumentDetailsTest::testAllViolationsAreReportedAtOnce`; every `testInvalid…AreRefused` data provider; `UploadSafetyTest::testUploadsAreLimitedPerUser` (429 + `Retry-After`); `UploadDocumentTest::testTheSameKeyWithAnotherFileIsAConflict`; `tests/Integration/Shared/OpenApi/OpenApiContractTest`; the existing session/user error tests are unchanged and green (NFR-26) |
| T-7 Upload | `UploadDocumentTest::testAnUploadedFileBecomesADraftAndIsStoredByteForByte` (JPEG, PNG, PDF; details sent with the upload ignored), `testTheKindDefaultsToReceipt`, `testTheTypeIsDecidedByTheContentNotTheName`, `testAnEmptyFileIsRefused`, `testTheFileAndTheIdempotencyKeyAreRequiredAndTheKindMustBeKnown`, `testAnUploadThatDidNotArriveCompletelyLeavesNothing`, `testAFileOfExactlyTenMegabytesIsAcceptedAndOneByteMoreIsNot` (peak memory asserted, NFR-36); `AccessControlTest::testEveryRouteNeedsASession`; `UploadSafetyTest::testAStorageFailureIsAStructuredErrorAndLeavesNoDocument`; `fileinfo` in both images (Tests). Database failure leaving no file: shown statically. `DraftStore` removes the stored file when the insert throws. A real constraint failure cannot be provoked through the API without the idempotency path, which re-reads instead of failing. |
| T-8 Idempotent upload | `UploadDocumentTest::testARetryWithTheSameKeyAndFileReturnsTheSameDocument`, `testTheSameKeyWithAnotherFileIsAConflict`, `testTheSameFileWithANewKeyIsANewDocument`, `testIdempotencyKeysOfDifferentUsersAreIndependent`; concurrent requests: `ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile` (two processes, one document, one file, 201 + 200 replay) |
| T-9 List, filter, count, read | `ListDocumentsTest::testAnEmptyListHasNoNextPage`, `testEveryDocumentIsListedOnceNewestFirst`, `testASummaryShowsWhatTheListNeeds`, `testDocumentsThatNeedDetailsCanBeFilteredAndCounted`, `testInvalidParametersAreRefused`, `testAPageCostsTheSameNumberOfQueriesWhateverTheDataAndUsesTheIndexes` (`EXPLAIN`), `testTheDraftCountUsesTheStatusIndex`; `AccessControlTest::testAnotherUsersDocumentIsNotFoundLikeAnUnknownOne` |
| T-10 Details and kind | `CompleteDocumentDetailsTest` (all methods); `UpdateDocumentTest::testTheKindCanBeChanged`; `ListDocumentsTest::testListingChangesNothing` |
| T-11 Categories | `CategoriesTest::testAUserAddsOwnTopLevelAndSubcategories`, `testTheSameOwnNameAgainReturnsTheExistingCategory`, `testASystemSubcategoryNameIsTakenUnderItsParentOnly`, `testASubcategoryCannotHaveChildren`, `testAnUnknownParentIsNotFound`, `testAUserHasAtMost200OwnCategories`, `testInvalidCategoriesAreRefused`, `testTheListCostsTheSameQueriesWithManyOwnCategories`; `AccessControlTest::testAnotherUsersVendorAndCategoryCannotBeUsed` |
| T-12 Vendors | `VendorsTest::testTheSameTaxIdOrTheSameNameWithoutOneIsTheSameVendor`, `testAnotherUsersVendorsAreNeitherListedNorMerged`, `testVendorsAreSearchedByNamePrefixInPages`, `testInvalidSearchesAreRefused`, `testTheSearchUsesTheNameIndexWithAConstantQueryCount`, plus the NIP tests of T-2; concurrent creation: `ConcurrentWritesTest::testConcurrentCreationOfTheSameVendorGivesOneVendor` |
| T-13 Optional data | `UpdateDocumentTest::testEveryOptionalGroupRoundTrips`, `testNullClearsAFieldAndAbsentFieldsStay`, `testANestedObjectReplacesTheWholeGroup`, `testTheBuyerTaxIdIsNormalisedAndChecked`, `testInvalidChangesAreRefusedAndNothingChanges`, `testABodyThatIsNotAJsonObjectIsRefused`, `testABodyLargerThanTheLimitIsRefused` |
| T-14 Items and VAT lines | `DocumentLinesTest::testLinesNeedTheDocumentCurrencyFirst`, `testItemsAndVatLinesAreStoredAsPrinted`, `testReplacingTheLinesReordersAndRemovesItems`, `testInvalidItemsAreRefused`, `testInvalidVatLinesAreRefused`, `testTheNumberOfLinesIsBounded`, `testExactly200ItemsAreAccepted` (constant write and read query count), `testAnItemCategoryOfAnotherUserIsNotFound`; `ReplaceDocumentLines` is an application use case not tied to HTTP (FR-33) |
| T-15 View and download | `DocumentFileTest::testAnImageIsHandedToNginxInlineWithProtectiveHeaders`, `testAPdfCanBeDownloadedAsAnAttachment`, `testAFileNameCannotInjectHeaders`, `testAnUnknownDispositionIsRefused`; `AccessControlTest` (401, 404) |
| T-16 Delete | `DeleteDocumentTest::testADocumentIsDeletedWithItsLinesAndFile`, `testDeletingAgainIsNotFound`, `testOtherDocumentsStay`; `SweepOrphanedFilesTest::testOldOrphansAndUnfinishedUploadsAreRemovedAndReferencedFilesKept`, `testSuccessiveRunsReachAnOrphanBeyondTheLimit`, `testAMonthCanBeChosenAndAMalformedOneIsRefused` |
| T-17 CSRF | `AccessControlTest::testCrossSiteWritesAreRefused` (cross-site markers on upload, PATCH, PUT, DELETE, POST), `testSameOriginRequestsAreAccepted` |
| T-18 Expense contract | `ExpenseQueryTest::testOnlyCompleteDocumentsOfTheOwnerAreExpensesNewestFirst`, `testATopLevelCategoryIncludesItsSubcategories`, `testItemsCountUnderTheirEffectiveCategory`, `testTheRemainderOfATotalIsNeverNegative`, `testACategoryTheOwnerCannotSeeIsAnEmptyScope`; Deptrac contexts (no other context reads Document) |
| T-19 Rate limits | `UploadSafetyTest::testUploadsAreLimitedPerUser` (100-upload burst passes, 429 + `Retry-After`, another user unaffected); `DocumentFileTest::testTooManyFileRequestsAreLimitedPerUser`; `CategoriesTest::testCreatingCategoriesIsRateLimited` (the vendor and category limiter) |
| T-20 OpenAPI | `tests/Integration/Shared/OpenApi/OpenApiContractTest` with `DocumentContractCases` (every documented status except 500 provoked for each operation; non-JSON only for the file operation); `tests/Integration/Shared/OpenApi/OpenApiDocumentTest` (17 operations, cookie security, dev-only spec) |
| T-21 Upload limits and image | `UploadDocumentTest::testAFileOfExactlyTenMegabytesIsAcceptedAndOneByteMoreIsNot`, `testABodyLargerThanPhpAcceptsIsAJsonPayloadTooLarge`; image and dev-server command runs (Tests); no compose file touched |
| T-22 Logging without PII | `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` (`RecordingLogger` over upload, replay, 409 conflict, PATCH, vendor, category, 422 details, details, lines, delete, 404 delete: event names and ids present; vendor name, NIPs, buyer, address, document number, amount, category name, item description, idempotency key and password absent) |
| T-23 Scale proof | `ScaleTest::testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets`: 2141 documents, 6000 items and 3 owners created through the API. `EXPLAIN` of every SELECT, UPDATE and DELETE shows no full scan and the named index for list, next page, drafts, summary, detail, lines, idempotency replay, vendor by tax id, vendor search and categories. p95 ≤ 200 ms for reads and ≤ 300 ms for writes over 40 runs; report in Tests (NFR-27, NFR-28, NFR-30). `ListDocumentsTest::testAPageCostsTheSameNumberOfQueriesWhateverTheDataAndUsesTheIndexes`: same query count as data grows, and `EXPLAIN` shows `idx_documents_owner_id` / `idx_documents_owner_status_id`. `testTheDraftCountUsesTheStatusIndex`: `EXPLAIN` of the summary count. `VendorsTest::testTheSearchUsesTheNameIndexWithAConstantQueryCount`. `CategoriesTest::testTheListCostsTheSameQueriesWithManyOwnCategories`: same query count with many own categories. `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries`: same query count per method (`page`, `documentTotals`, `itemTotals`, `remainderTotals`) as data grows, the named index per table alias in `EXPLAIN`, no full scan (NFR-33). The five behavioural `ExpenseQueryTest` tests (T-18) assert results only, not queries. `DocumentLinesTest::testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems`: same query count for `PUT …/lines` and `GET` detail with 5 and 100 items, and line reads by `document_id` through the `(document_id, position)` indexes (NFR-32). Iteration 0 timing run with 10 000 documents (Tests) |
| Fix iteration 4 evidence | Download readable by nginx: `UploadDocumentTest::testStoredFilesAndTheirFoldersAreReadableByTheWebServer` (folders `0755`, files `0644`) and the production smoke test (download PASS). FR-12, NFR-17: `ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile`. FR-36: `testConcurrentCreationOfTheSameVendorGivesOneVendor`. NFR-16: the losing upload's file is removed after a real duplicate-key violation, and `testAFailedLinesWriteLeavesThePreviousLines`. NFR-10: `ReadsChangeNothingTest::testEveryReadLeavesTheDataUnchanged`. NFR-11: `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` (upload, replay, conflict, PATCH, vendor, category, 422, details, lines, delete, 404) |
| T-24 Smoke | `smoke/prod-smoke.sh`, run in fix iteration 4: 25/25 PASS, including the download through nginx (Tests) |
| T-25 OCR readiness | `tests/Architecture/DocumentStatusStorageTest` (int-backed enum with values 1 and 2, raw `int` on the aggregate, tolerant `codeOf()` fallback to `unknown`, no strict mapping of stored statuses in `src/`); statuses as an int-backed `TINYINT UNSIGNED` enum; `CompleteDocumentDetails` and `ReplaceDocumentLines` are application use cases; no Messenger, queue or OCR dependency in `composer.json` or the images |
| T-26 Quality | `composer qa` green (Static analysis); `tests/Architecture/TestStrategyTest` (no test doubles); `tests/Architecture/` and Deptrac; e2e healthcheck unchanged |
| T-41 Seeded taxonomy | `CategoriesTest::testTheSeededSystemTaxonomyHasTwoLevels` (56 = 18 + 38, parents, unique sibling names, same for every user, not changeable); migration up/down/up with a document and an item referencing seeded categories (Tests) |
| T-42 Item amounts and unit | `DocumentLinesTest::testTheBoundIsQuantityTimesUnitPriceRoundedHalfUp` (`0.333` half up, `0.001`, discount equal to the product with total 0), `testItemsAndVatLinesAreStoredAsPrinted` (line total stored as sent, unit strings), `testInvalidItemsAreRefused` (negative or too-large discount and line total, unknown unit) |
