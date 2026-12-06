# HANDOFF-document-upload-be-implementer-07

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then section 5 of `HANDOFF-...-01.md` (architecture digest), section 5 of
`HANDOFF-...-02.md` (existing backend facts), sections 4–5 of `HANDOFF-...-03.md`, sections 3 and 5
of `HANDOFF-...-04.md`, section 5 of `HANDOFF-...-05.md` and sections 2–5 of `HANDOFF-...-06.md`.**
Do NOT re-read architecture.md / plan.md / the matrix in full. Endpoints + JSON shapes:
architecture.md 450–540 (summarised below in section 5); use cases 139–165; infrastructure
167–231. The matrix BE rows were read this session; key test demands are summarised in section 5.
Context fills fast (this session hit 71 % mostly by reading): Grep for signatures, avoid
whole-file reads, write code.

## 1. Project goal

Implement the backend of `document-upload` in `backend/` (architecture.md, plan.md BE tasks
T-1..T-26, T-41, T-42, matrix BE rows), update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 06 matched the code when this session started (verified).
- Domain, mappings, migration (DatabaseSchemaTest green), schema listener, config, clock/id/storage
  adapters: done (handoffs 03–06).
- Persistence adapters: ALL repositories done (section 3). PHPStan on `src migrations` was clean
  except `UniqueInsert` dead catch, which is fixed (re-run to confirm; not yet re-run after the
  Application files were added).
- Application layer: mostly written (section 3). Missing: `DeleteDocument` (content ready in
  section 7 task 1), `FindOrCreateVendor`, `CreateCategory`, read ports.
- Still missing: read-side queries, controllers, routes, rate limits, file response, CLI sweeper,
  Contract `ExpenseQuery`, tests, OpenAPI, smoke, Dockerfile ini, be-changes.md.

## 3. Completed tasks (this session)

- `DoctrineDocumentRepository::save()` now `persist()` + `flush()`.
- `UniqueInsert`: catches `\Throwable`, rethrows unless `UniqueConstraintViolationException`
  (PHPStan flagged a typed catch as dead because `flush()` declares no throws).
- `Persistence/Doctrine/DoctrineVendorRepository` (`addOrFindExisting`: findSame by
  (ownerId, taxId) or (ownerId, untaxedNameKey) → existing `[v,false]`; else UniqueInsert; lost race
  → re-read `[winner,false]`; `exists(id, owner)` with UuidFormat guard).
- `Persistence/Doctrine/DoctrineCategoryRepository` (`findVisible` system or own; `countVisible`
  DBAL `COUNT(*) … id IN (?) AND (owner_id = ? OR owner_id IS NULL)` with `Uuid::toBinary` +
  `ArrayParameterType::BINARY`, any invalid uuid → 0; `ownCount`; `findVisibleNamed` DQL ordered
  `ownerId ASC` (NULL = system first), param `scope` typed `uuid_binary`; `add` via UniqueInsert).
- `Persistence/Doctrine/DbalDocumentLinesRepository` (`replace`: DELETE per table + one multi-row
  INSERT per table; uuids as `Uuid::toBinary()` strings; column lists as consts).
- `Application/TransactionRunner` port (`run(callable(): T): T`, returns `mixed` with template) +
  `Persistence/Doctrine/DoctrineTransactionRunner` (`wrapInTransaction`).
- `Shared/Domain/ViolationCollector` (`attempt(callable): T|null` catching ValidationFailed,
  `add(Violation)`, `hasViolations()`, `failure(): ValidationFailed`). `DocumentLines::parse` was
  refactored to use it (nulls filtered; `duplicateRates` skips null lines).
- Application (`src/Document/Application/`):
  - `FileContent` port (`describe(): IncomingFile`, `stream(): resource`).
  - `UploadOutcome` (document, replayed).
  - `UploadDocument::upload(ownerId, DocumentKind, idempotencyKey, FileContent): UploadOutcome`
    (key via `UuidFormat::of(key, 'Idempotency-Key')`; existing key → replay (same sha256) or
    `IdempotencyKeyConflict`; `StoredFile::accept` (rejections logged `document.upload_rejected`);
    `FileStorage::put`; `DocumentRepository::add` — exception → delete file + rethrow; false →
    delete own file, re-read winner, replay/conflict; logs `document.uploaded`). 5 ctor params.
  - `OwnedDocuments::change(ownerId, documentId, callable(Document, now): void): Document`
    (tx → `lockOwned` ?? DocumentNotFound → change → save). Introduced to keep ctor params ≤ 5
    (PHPMD ExcessiveParameterList minimum 6 applies to constructors too) and DRY.
  - `DocumentRevision` (`?DocumentKind kind`, `list<\Closure(DocumentExtras): DocumentExtras>
    extrasChanges`) + `UpdateDocument::update(ownerId, id, DocumentRevision)` (reduces the
    closures over current extras → `reviseExtras`; `changeKind`; logs `document.updated`).
  - `DetailsInput` (nullable raw strings amount, currency, expenseDate, vendorId, categoryId) +
    `CompleteDocumentDetails::complete(ownerId, id, DetailsInput)` (parse with collector first:
    currency default PLN, `Money::positive`, `CalendarDate::required`, `UuidFormat::of`, "This field
    is required." for null/blank; then in `OwnedDocuments::change`: vendor exists else
    `VendorNotFound`, category visible else `CategoryNotFound`, `completeDetails`; logs).
  - `ReplaceDocumentLines::replace(ownerId, id, list<ItemInput>, list<VatLineInput>)`
    (in change: `DocumentLines::parse(…, currencyForLines(), ids)`, `countVisible` ≠ count →
    CategoryNotFound, `lines->replace`, `touch`; logs itemCount).

## 4. Changed files (cumulative)

- `backend/composer.json`, `backend/composer.lock`, `backend/deptrac.contexts.yaml`,
  `backend/config/packages/doctrine.yaml`, `backend/config/packages/framework.yaml`,
  `backend/config/services.yaml`
- `backend/migrations/Version20261206164545.php`
- `backend/src/Shared/Domain/*` (incl. new `ViolationCollector.php`),
  `backend/src/Shared/Infrastructure/Http/{ApiError, ApiExceptionSubscriber, ApiProblem, JsonBody,
  JsonObject, SameOriginRequestSubscriber, ApiCacheControlSubscriber}.php`,
  `backend/src/Shared/Infrastructure/Persistence/Doctrine/{UuidBinaryType, TinyIntType}.php`
- `backend/src/Identity/Contract/CurrentUser.php`,
  `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php`
- `backend/src/Document/Domain/**`
- `backend/src/Document/Application/{TransactionRunner, FileContent, UploadOutcome, UploadDocument,
  OwnedDocuments, DocumentRevision, UpdateDocument, DetailsInput, CompleteDocumentDetails,
  ReplaceDocumentLines}.php`
- `backend/src/Document/Infrastructure/Persistence/Doctrine/{DocumentSchema, UniqueInsert,
  DoctrineDocumentRepository, DoctrineVendorRepository, DoctrineCategoryRepository,
  DbalDocumentLinesRepository, DoctrineTransactionRunner}.php`, `mapping/*.orm.xml`,
  `backend/src/Document/Infrastructure/{Id/SymfonyUuidV7Generator, Clock/SystemClock,
  Storage/LocalFileStorage}.php`

## 5. Important technical decisions (new)

- **PHPMD ExcessiveParameterList minimum 6** (so ≤ 5 params) applies to constructors: keep every
  service ctor ≤ 5 deps (use `OwnedDocuments` for lock/change/save).
- **PATCH = merge-patch at top level; nested objects (`billingPeriod`, `placeOfPurchase`,
  `buyer`) replace as a whole**, `null` clears. The Infrastructure mapper (planned
  `Http/DocumentInputMapper`) parses every present field with a `ViolationCollector`
  (`CalendarDate::optional`, `PaymentMethod::optionalFromCode`, `Address::of(..., 'placeOfPurchase')`,
  `Buyer::of`, `BoundedText::optional(…, 64, 'documentNumber')` or `withDocumentNumber`,
  `DocumentKind::fromCode`) and builds closures: one `withDocumentNumber`, ONE dates closure for
  all present date fields (`new DocumentDates(present ? new : $e->dates->x, …)` so the cross-check
  issue/due and period runs once on the final values), `withPaymentMethod`, `withPlaceOfPurchase`,
  `withBuyer`. Record this simplification in be-changes.md Summary.
- `LocalFileStorage::delete` throws `\RuntimeException` on unlink failure (is_file guard), `put`
  RuntimeException on failure, `pathOf` `\InvalidArgumentException` for a bad key.
- Status values unknown to the code: `DocumentStatus::codeOf(int)` → `'unknown'`.
- **Matrix test demands to remember** (BE rows read this session): FR-1 stored bytes identical,
  details fields sent with upload ignored; FR-2 limit+1 → 413 no row/file, exactly limit → 201;
  FR-3 text named .pdf → 415, PNG named x.txt → 201; FR-11 aborted request (simulate e.g.
  UPLOAD_ERR_PARTIAL / storage failure) leaves no row/file; FR-12 same key twice → same id, one
  row/file; same key different file → 409; new key same file → 2nd doc; other user's same key
  independent; FR-13 client `status` ignored, partial details leave draft, unknown status number
  (DBAL UPDATE in test) lists as string; FR-14 `12.5` PLN → `12.50`, JPY `100.5` 422, KWD `1.234`;
  FR-17 walk all pages once, invalid cursor/limit 422, no OFFSET; FR-19 summary count; FR-22
  X-Accel-Redirect `/_documents/<key>`; FR-23 delete removes row/items/VAT/file, repeat 404;
  FR-24 other user's doc/vendor/category = 404 identical; FR-25 Contract ExpenseQuery via kernel
  service: only complete, sums by subcategory / top-level incl. children, item effective category,
  remainder never negative; FR-31/42/46 items/VAT/unit/discount/bounds (`0.333` half-up,
  `0.001`, discount = product with lineTotal 0 accepted); FR-34 lines without currency → 409
  `document_currency_missing` (matrix says 422 "documented field error" — architecture says 409;
  follow architecture); FR-35/45 categories (56 seeded, 18/38, own top-level + sub, same again 200,
  system name 422, sub-as-parent 422, other's 404, constant query count); FR-36/37 vendors (NIP
  checksum, `PL` + dashes normalised, dedupe, other's 404, paginated search); FR-38–41 extras
  round-trip; FR-43/NFR-36 10 MB upload peak memory assertion (`memory_reset_peak_usage()`);
  FR-44 429 + Retry-After, user limits independent; NFR-6 401 without cookie on every route;
  NFR-7 `owner`/`owner_id` in body/query ignored; NFR-8 two `../../x.pdf` uploads → distinct
  generated keys; NFR-9 file headers (nosniff, CSP, disposition injection-safe, private);
  NFR-10 GET changes nothing; cross-site marker (Sec-Fetch-Site: cross-site / foreign Origin) on
  POST/PUT/PATCH/DELETE incl. multipart → 403; NFR-11 RecordingLogger holds no PII; NFR-12 bounds
  (>200 items, >10 VAT, >200 own categories, body > 256 KiB → 413); NFR-16 storage failure (make
  test dir read-only / unwritable) → structured 500 no row; DB failure → no file; NFR-27/30/33
  EXPLAIN tests naming indexes; NFR-28 timing figures in be-changes.md; NFR-32 constant query
  count (counting DBAL middleware under `tests/Integration/Support/`, registered `when@test`);
  NFR-34 > post_max_size → JSON 413; NFR-35 Cache-Control private/no-store, categories
  `private, no-cache`, currencies `private, max-age=86400`; FR-45/NFR-18 migrate up/down/up record.

## 6. Known bugs

- None known in written code; PHPStan not yet re-run on the new Application files.

## 7. Next tasks (in order)

1. Create `Application/DeleteDocument.php` (the Write was blocked by the handoff): ctor
   (DocumentRepository, FileStorage, LoggerInterface); `delete(ownerId, id)`: `findOwned` ??
   DocumentNotFound; keep storageKey; `remove($document)`; try `storage->delete(key)` catch
   `\RuntimeException` → `logger->error('document.file_delete_failed', ctx)`; log `document.deleted`.
2. `Application/FindOrCreateVendor` (ctor VendorRepository, IdGenerator, Clock, Logger;
   `VendorDraft::of(name, taxId, Address)` → `Vendor::register` → `addOrFindExisting` → log
   `vendor.resolved` with outcome created/existing) and `Application/CreateCategory` (ctor
   CategoryRepository, IdGenerator, Clock, Logger; parent via `findVisible` ?? CategoryNotFound;
   `CategoryName::of`; `findVisibleNamed(owner, parent?->id() ?? Category::TOP_LEVEL_SCOPE, name)`;
   `CategoryCatalog::existingOrNull(sameName, ownCount)` → existing (created false) or
   `Category::own` → `add` false → re-read `findVisibleNamed` (created false); log
   `category.resolved`).
3. Read ports (Application) + DBAL adapters: `DocumentListQuery` (page/countByStatus capped 10 000),
   `DocumentDetailQuery` (detail incl. vendor, category+parent, items with category+parent,
   vat lines; constant query count), `VendorSearch`, `CategoryList`. Return JSON-ready typed
   views (shapes in handoff 05 section 5 and architecture 499–528); keyset by `id DESC`
   (`id < ?`), `LIMIT n+1`; cursor codec `Http/ListCursor`.
4. `docker compose run --rm --no-deps backend vendor/bin/phpstan analyse src migrations
   --no-progress --memory-limit=1G`.
5. Controllers (`#[AsController]`, OpenAPI attributes, invokable) + routes in
   `config/routes.yaml` (`{id}` requirement `[0-9a-f-]{36}`; summary route before `{id}`),
   `SymfonyIncomingFile` (implements FileContent; head 8 bytes, `hash_file('sha256', path, true)`,
   UPLOAD_ERR_INI_SIZE/FORM_SIZE → FileTooLarge, `CONTENT_LENGTH` > limit with empty `$_FILES` →
   JSON 413), `FileResponseFactory` (+ re-add `string $fileDelivery: '%app.file_delivery%'` to
   services.yaml `_defaults.bind`), `RateLimit/DocumentRateLimits`, `Cli/SweepOrphanedFilesCommand`,
   `Contract/ExpenseQuery` + `Infrastructure/Contract/DbalExpenseQuery`, `ListCurrencies`.
6. Integration tests per slice (`tests/Integration/Document/…`), ApiTestCase helpers (upload,
   `assertProblem`, empty `var/test-documents` in tearDown), counting DBAL middleware,
   OpenAPI contract test extension (every documented status except 500 provoked), smoke script,
   Dockerfile ini (`conf.d/zz-uploads.ini`, prod `var/documents` owned by www-data),
   `composer cs:fix`, `composer qa`, migrate up/down/up record, be-changes.md.

## 8. Exact place where work was interrupted

Was creating `backend/src/Document/Application/DeleteDocument.php` (section 7 task 1); the Write
was blocked by the handoff, so the file does NOT exist. Next action: create it, then task 2.
