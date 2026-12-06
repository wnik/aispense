---
feature: document-upload
stage: be
status: DONE
---

# Backend changes: document-upload

## Summary

The backend of `document-upload` lives in a new bounded context `Document` (`backend/src/Document/`). It has `Domain/`, `Application/`, `Infrastructure/` and `Contract/` layers and is registered in `deptrac.contexts.yaml`. The owner comes from the new `Identity/Contract/CurrentUser` port, so the context never reads Identity's infrastructure.

### Endpoints (all under `/api` and in the generated OpenAPI 3.1 spec; every one needs the `__Host-jwt` cookie)

| Method and path | Purpose |
|---|---|
| `POST /api/documents` | Multipart upload of one file (JPEG/PNG/PDF, at most 10 MB, type detected from content by `fileinfo`) with an optional `kind` and a required `Idempotency-Key`. Creates a `details_missing` draft (201). A retry with the same key and file returns the same document (200). The same key with another file is 409. |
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
  - `symfony/filesystem` for the storage adapter
  - `fileinfo` (a bundled extension, loaded in both images) for content-type detection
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
- The `smoke/prod-smoke.sh` additions were **not run**. The download checks need the frontend nginx `internal` location `/_documents/` (T-27, FE stage), so they can only pass after the FE stage.
- Throwaway check scripts remain in the git-ignored `backend/var/`: `nullsafe.php`, `migration-data-check.php`, `post-max-size-check.php`, `post-max-size-kernel.php`, `timing-check.php`. They are not part of the code.

## Changed files

Configuration, images and checks outside the code:

- `backend/Dockerfile`: copies `docker/php/zz-uploads.ini` into the dev and prod stages. Prod creates `/app/var/documents` owned by `www-data`.
- `backend/docker/php/zz-uploads.ini`: upload limits (10 MB file, 11 MB post, 2 files), `display_errors=Off`, `log_errors=On`.
- `backend/composer.json`, `backend/composer.lock`: add `symfony/uid`, `symfony/rate-limiter`, `symfony/filesystem` to `require`.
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

Command: `docker compose run --rm -T backend composer qa` (which ends with `composer test`), run on 2026-12-06 after the last code change.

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

Command: `docker compose run --rm -T backend composer qa` (exit 0).

| Tool | Result | Errors |
|---|---|---|
| PSR-4 check (`composer dump-autoload --strict-psr`) | "Generated optimized autoload files containing 7525 classes", no PSR-4 warnings | 0 |
| PHP-CS-Fixer (PSR-12, PER-CS, Symfony) | "Found 0 of 191 files that can be fixed" | 0 |
| PHPStan (level max, strict, Symfony, Doctrine, PHPUnit) | "[OK] No errors" | 0 |
| PHPMD | passed, no output | 0 |
| Deptrac layers (`deptrac.yaml`) | Violations 0, Skipped 0, Uncovered 0, Allowed 947, Warnings 0, Errors 0 | 0 |
| Deptrac contexts (`deptrac.contexts.yaml`) | Violations 0, Skipped 0, Uncovered 643, Allowed 174, Warnings 0, Errors 0 | 0 |
| phpcpd | "No code clones found." | 0 |
| PHPUnit | OK (238 tests, 6350 assertions) | 0 |

There are no approved exceptions and no suppressions (`@phpstan-ignore`, baseline, `@SuppressWarnings`). No tool configuration was changed. The only change to `deptrac.contexts.yaml` is registering the `Document` context.

## Task coverage

Test files are in `backend/tests/Integration/Document/` unless a path is given.

| Task | Tests / evidence |
|---|---|
| T-1 Domain core | `CompleteDocumentDetailsTest::testTheAmountFollowsTheMinorDigitsOfTheCurrency` (JPY 0, PLN/EUR 2, KWD/BHD 3, `12.5` → `12.50`, large amount exact), `testInvalidDetailsAreRefusedAndTheDocumentStaysADraft`, `testTheExpenseDateIsNotInTheFutureOfTheBusinessTimeZone`, `testAStatusSentByTheClientIsIgnored`; `UploadDocumentTest::testTheFileAndTheIdempotencyKeyAreRequiredAndTheKindMustBeKnown`; `tests/Architecture/` (layers, no framework in Domain); Deptrac contexts |
| T-2 Other concepts | `VendorsTest::testAVendorIsCreatedWithANormalisedNip`, `testAWrongNipCheckDigitIsRefused`, `testInvalidVendorsAreRefused`; `UpdateDocumentTest::testTheBuyerTaxIdIsNormalisedAndChecked`, `testInvalidChangesAreRefusedAndNothingChanges` (period order, bounds); `DocumentLinesTest::testInvalidItemsAreRefused`, `testInvalidVatLinesAreRefused`, `testTheNumberOfLinesIsBounded` |
| T-3 Persistence | `tests/Integration/Shared/DatabaseSchemaTest` (mapping = migrations); migration up/down/up command run (Tests); index names in `Version20261206164545` |
| T-4 Storage | `UploadDocumentTest::testClientFileNamesNeverChooseTheStoragePath`, `testAnUploadedFileBecomesADraftAndIsStoredByteForByte`; `ApiTestCase` uses its own documents folder; `UploadSafetyTest::testAStorageFailureIsAStructuredErrorAndLeavesNoDocument` |
| T-5 Owner identity | `AccessControlTest::testOwnerFieldsSentByTheClientAreIgnored`; `UploadDocumentTest::testIdempotencyKeysOfDifferentUsersAreIndependent`; Deptrac contexts (Document uses only `IdentityContract`) |
| T-6 Structured errors | `CompleteDocumentDetailsTest::testAllViolationsAreReportedAtOnce`; every `testInvalid…AreRefused` data provider; `UploadSafetyTest::testUploadsAreLimitedPerUser` (429 + `Retry-After`); `UploadDocumentTest::testTheSameKeyWithAnotherFileIsAConflict`; `tests/Integration/Shared/OpenApi/OpenApiContractTest`; the existing session/user error tests are unchanged and green (NFR-26) |
| T-7 Upload | `UploadDocumentTest::testAnUploadedFileBecomesADraftAndIsStoredByteForByte` (JPEG, PNG, PDF; details sent with the upload ignored), `testTheKindDefaultsToReceipt`, `testTheTypeIsDecidedByTheContentNotTheName`, `testAnEmptyFileIsRefused`, `testTheFileAndTheIdempotencyKeyAreRequiredAndTheKindMustBeKnown`, `testAnUploadThatDidNotArriveCompletelyLeavesNothing`, `testAFileOfExactlyTenMegabytesIsAcceptedAndOneByteMoreIsNot` (peak memory asserted, NFR-36); `AccessControlTest::testEveryRouteNeedsASession`; `UploadSafetyTest::testAStorageFailureIsAStructuredErrorAndLeavesNoDocument`; `fileinfo` in both images (Tests). Database failure leaving no file: shown statically. `DraftStore` removes the stored file when the insert throws. A real constraint failure cannot be provoked through the API without the idempotency path, which re-reads instead of failing. |
| T-8 Idempotent upload | `UploadDocumentTest::testARetryWithTheSameKeyAndFileReturnsTheSameDocument`, `testTheSameKeyWithAnotherFileIsAConflict`, `testTheSameFileWithANewKeyIsANewDocument`, `testIdempotencyKeysOfDifferentUsersAreIndependent`. **Gap:** truly concurrent requests with the same key are not tested because PHPUnit runs a single process. They are guarded by the unique constraint `uniq_documents_owner_idempotency` and by `UniqueInsert`, which catches the duplicate-key violation. `DraftStore::store` then deletes the loser's stored file, and `UploadDocument` returns the winner's document. |
| T-9 List, filter, count, read | `ListDocumentsTest::testAnEmptyListHasNoNextPage`, `testEveryDocumentIsListedOnceNewestFirst`, `testASummaryShowsWhatTheListNeeds`, `testDocumentsThatNeedDetailsCanBeFilteredAndCounted`, `testInvalidParametersAreRefused`, `testAPageCostsTheSameNumberOfQueriesWhateverTheDataAndUsesTheIndexes` (`EXPLAIN`), `testTheDraftCountUsesTheStatusIndex`; `AccessControlTest::testAnotherUsersDocumentIsNotFoundLikeAnUnknownOne` |
| T-10 Details and kind | `CompleteDocumentDetailsTest` (all methods); `UpdateDocumentTest::testTheKindCanBeChanged`; `ListDocumentsTest::testListingChangesNothing` |
| T-11 Categories | `CategoriesTest::testAUserAddsOwnTopLevelAndSubcategories`, `testTheSameOwnNameAgainReturnsTheExistingCategory`, `testASystemSubcategoryNameIsTakenUnderItsParentOnly`, `testASubcategoryCannotHaveChildren`, `testAnUnknownParentIsNotFound`, `testAUserHasAtMost200OwnCategories`, `testInvalidCategoriesAreRefused`, `testTheListCostsTheSameQueriesWithManyOwnCategories`; `AccessControlTest::testAnotherUsersVendorAndCategoryCannotBeUsed` |
| T-12 Vendors | `VendorsTest::testTheSameTaxIdOrTheSameNameWithoutOneIsTheSameVendor`, `testAnotherUsersVendorsAreNeitherListedNorMerged`, `testVendorsAreSearchedByNamePrefixInPages`, `testInvalidSearchesAreRefused`, `testTheSearchUsesTheNameIndexWithAConstantQueryCount`, plus the NIP tests of T-2. **Gap:** concurrent creation is not tested because PHPUnit runs a single process. It is guarded by the unique keys on `vendors` (`owner_id, tax_id` and the name key) and by `UniqueInsert` (re-read on duplicate). |
| T-13 Optional data | `UpdateDocumentTest::testEveryOptionalGroupRoundTrips`, `testNullClearsAFieldAndAbsentFieldsStay`, `testANestedObjectReplacesTheWholeGroup`, `testTheBuyerTaxIdIsNormalisedAndChecked`, `testInvalidChangesAreRefusedAndNothingChanges`, `testABodyThatIsNotAJsonObjectIsRefused`, `testABodyLargerThanTheLimitIsRefused` |
| T-14 Items and VAT lines | `DocumentLinesTest::testLinesNeedTheDocumentCurrencyFirst`, `testItemsAndVatLinesAreStoredAsPrinted`, `testReplacingTheLinesReordersAndRemovesItems`, `testInvalidItemsAreRefused`, `testInvalidVatLinesAreRefused`, `testTheNumberOfLinesIsBounded`, `testExactly200ItemsAreAccepted` (constant write and read query count), `testAnItemCategoryOfAnotherUserIsNotFound`; `ReplaceDocumentLines` is an application use case not tied to HTTP (FR-33) |
| T-15 View and download | `DocumentFileTest::testAnImageIsHandedToNginxInlineWithProtectiveHeaders`, `testAPdfCanBeDownloadedAsAnAttachment`, `testAFileNameCannotInjectHeaders`, `testAnUnknownDispositionIsRefused`; `AccessControlTest` (401, 404) |
| T-16 Delete | `DeleteDocumentTest::testADocumentIsDeletedWithItsLinesAndFile`, `testDeletingAgainIsNotFound`, `testOtherDocumentsStay`; `SweepOrphanedFilesTest::testOldOrphansAndUnfinishedUploadsAreRemovedAndReferencedFilesKept`, `testAMonthCanBeChosenAndAMalformedOneIsRefused` |
| T-17 CSRF | `AccessControlTest::testCrossSiteWritesAreRefused` (cross-site markers on upload, PATCH, PUT, DELETE, POST), `testSameOriginRequestsAreAccepted` |
| T-18 Expense contract | `ExpenseQueryTest::testOnlyCompleteDocumentsOfTheOwnerAreExpensesNewestFirst`, `testATopLevelCategoryIncludesItsSubcategories`, `testItemsCountUnderTheirEffectiveCategory`, `testTheRemainderOfATotalIsNeverNegative`, `testACategoryTheOwnerCannotSeeIsAnEmptyScope`; Deptrac contexts (no other context reads Document) |
| T-19 Rate limits | `UploadSafetyTest::testUploadsAreLimitedPerUser` (100-upload burst passes, 429 + `Retry-After`, another user unaffected); `DocumentFileTest::testTooManyFileRequestsAreLimitedPerUser`; `CategoriesTest::testCreatingCategoriesIsRateLimited` (the vendor and category limiter) |
| T-20 OpenAPI | `tests/Integration/Shared/OpenApi/OpenApiContractTest` with `DocumentContractCases` (every documented status except 500 provoked for each operation; non-JSON only for the file operation); `tests/Integration/Shared/OpenApi/OpenApiDocumentTest` (17 operations, cookie security, dev-only spec) |
| T-21 Upload limits and image | `UploadDocumentTest::testAFileOfExactlyTenMegabytesIsAcceptedAndOneByteMoreIsNot`, `testABodyLargerThanPhpAcceptsIsAJsonPayloadTooLarge`; image and dev-server command runs (Tests); no compose file touched |
| T-22 Logging without PII | `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` (`RecordingLogger` over uploads, retries, update, vendor, category, delete, failures) |
| T-23 Scale proof | `ListDocumentsTest::testAPageCostsTheSameNumberOfQueriesWhateverTheDataAndUsesTheIndexes`, `testTheDraftCountUsesTheStatusIndex`; `VendorsTest::testTheSearchUsesTheNameIndexWithAConstantQueryCount`; `CategoriesTest::testTheListCostsTheSameQueriesWithManyOwnCategories`; `ExpenseQueryTest` (constant query count, `EXPLAIN`); timing run with 10 000 documents (Tests) |
| T-24 Smoke | `smoke/prod-smoke.sh` extended. Not run: it needs the FE nginx `/_documents/` location (T-27), so the verifier runs it after the FE stage. |
| T-25 OCR readiness | `ListDocumentsTest::testAStatusUnknownToThisVersionIsListedAsUnknown`; statuses as an int-backed `TINYINT UNSIGNED` enum; `CompleteDocumentDetails` and `ReplaceDocumentLines` are application use cases; no Messenger, queue or OCR dependency in `composer.json` or the images |
| T-26 Quality | `composer qa` green (Static analysis); `tests/Architecture/TestStrategyTest` (no test doubles); `tests/Architecture/` and Deptrac; e2e healthcheck unchanged |
| T-41 Seeded taxonomy | `CategoriesTest::testTheSeededSystemTaxonomyHasTwoLevels` (56 = 18 + 38, parents, unique sibling names, same for every user, not changeable); migration up/down/up with a document and an item referencing seeded categories (Tests) |
| T-42 Item amounts and unit | `DocumentLinesTest::testTheBoundIsQuantityTimesUnitPriceRoundedHalfUp` (`0.333` half up, `0.001`, discount equal to the product with total 0), `testItemsAndVatLinesAreStoredAsPrinted` (line total stored as sent, unit strings), `testInvalidItemsAreRefused` (negative or too-large discount and line total, unknown unit) |
