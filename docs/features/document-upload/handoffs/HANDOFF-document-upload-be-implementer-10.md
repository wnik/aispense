# HANDOFF-document-upload-be-implementer-10

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then handoff 08 in full (it lists which sections of handoffs 01–07 to read) and
handoff 09 section 5 (method renames, PHPMD facts).** Everything there still holds except where
section 5 below changes it. Do NOT re-read architecture.md / plan.md / matrix in full; endpoints
table + JSON shapes are architecture.md 472–539 (read them again only when writing OpenAPI
schemas). Sweeper spec: architecture.md 151 and 194.

THIS SESSION SPENT ~25 % OF CONTEXT RE-READING HANDOFFS 01–09. The next session should read only
08, 09 §5 and this file, and from 01 only §5 "Endpoints" (lines 177–186) if needed.

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 09 matched the code at the start of this session.
- Domain, mappings, migration, repositories, Application, read ports + DBAL adapters, Contract:
  DONE and now **clean on all static tools** (run this session after `composer cs:fix`):
  `composer phpmd` → no findings; `vendor/bin/phpstan analyse src migrations --no-progress
  --memory-limit=1G` → No errors; `composer deptrac` → 0 violations (both files); `composer cpd`
  → No code clones.
- NOT started: HTTP layer (no file under `src/Document/Infrastructure/Http/` yet), ApiDefinition
  shared responses, OpenAPI schemas, routes, CLI sweeper, Dockerfile ini, tests, smoke,
  be-changes.md.

## 3. Completed tasks (this session)

- `Application/DetailsInput::toDetails(DateTimeImmutable $today): ExpenseDetails` (validation moved
  here from `CompleteDocumentDetails`, which now calls `$input->toDetails($this->clock->today())`).
- New `Application/DraftStore` (ctor DocumentRepository, FileStorage, LoggerInterface;
  `store(DocumentUpload, FileContent, IncomingFile, DateTimeImmutable $now): ?Document` — accepts
  the file (logs `document.upload_rejected` on DomainRejection), `put`s it, `Document::upload`,
  `documents->add` (exception → delete file + rethrow; false → delete file, return null = lost race)).
- `UploadDocument` ctor is now `(DocumentRepository, DraftStore, IdGenerator, Clock, Logger)`;
  lost race with no winner found → `IdempotencyKeyConflict` (no RuntimeException).
- `Document` aggregate: new `replays(string $idempotencyKey, IncomingFile): bool` (used by
  UploadDocument replay check); `changeKind` is a no-op when the kind is unchanged; `completeDetails`
  promotes status only when not already complete; `touch` uses `max($this->updatedAt, $now)`.
  (These make PHPStan's property.onlyWritten pass without getters; Document has 11 public methods.)
- `Vendor`: added getters `name()`, `address()`, `createdAt()` (for the vendor representation;
  same pattern as `Category::createdAt()`).
- `DbalDocumentDetailQuery::billingPeriod` `$to` → `$until`.
- `composer cs:fix` applied (imports global classes: `use DateTimeImmutable;`, `use Throwable;` …).

## 4. Changed files (cumulative)

Handoff 08 section 4 + handoff 09 section 4, plus this session:
`backend/src/Document/Application/{DetailsInput, CompleteDocumentDetails, DraftStore (new),
UploadDocument}.php`, `backend/src/Document/Domain/Document/Document.php`,
`backend/src/Document/Domain/Vendor/Vendor.php`,
`backend/src/Document/Infrastructure/Persistence/Doctrine/DbalDocumentDetailQuery.php`, and the
29 files reformatted by cs:fix (all inside src/Document, src/Shared, migrations).

## 5. Important technical decisions (new)

- **PHPStan has no Doctrine objectManagerLoader** (`phpstan.dist.neon` must not change): every
  mapped private property must be read somewhere in its class, or PHPStan reports
  `property.onlyWritten`.
- **Service wiring risk**: `services.yaml` excludes `../src/*/Domain/`, so domain port interfaces
  (DocumentRepository, VendorRepository, CategoryRepository, DocumentLinesRepository, FileStorage,
  IdGenerator, Clock) may NOT get autowiring aliases. When the first controller makes the container
  compile them, add explicit aliases in `services.yaml` (e.g.
  `App\Document\Domain\Document\DocumentRepository: '@App\Document\Infrastructure\Persistence\Doctrine\DoctrineDocumentRepository'`)
  if the container complains. Application ports (TransactionRunner, read ports, FileContent) are
  under src/Document/Application and are autoaliased.
- `services.yaml` `_defaults.bind` currently has only `$documentsDir`, `$businessTimezone`; add
  `string $fileDelivery: '%app.file_delivery%'` together with `FileResponseFactory`.
- Existing helpers (signatures verified this session):
  `JsonObject(array data, string path)`: `has`, `path`, `string` (required, "This field is
  required."), `optionalString`, `object(field): ?self`, `objects(field, max): list<self>`;
  `JsonBody::decode(Request): JsonObject` (`MAX_BYTES` 262_144); `ApiProblem(status, reason,
  message, violations=[], headers=[])`, `ApiProblem::invalid(field, msg)`;
  `ApiCacheControlSubscriber::HEADER = 'X-App-Cache-Control'` (controller sets it to
  `private, max-age=86400` for currencies, `private, no-cache` for categories);
  `CurrentUser::userId(): int` (App\Identity\Contract).
  Application: `UploadDocument::upload(ownerId, DocumentKind, key, FileContent): UploadOutcome
  (document, replayed)`; `UpdateDocument::update(ownerId, id, DocumentRevision(?kind,
  list<Closure(DocumentExtras): DocumentExtras>))`; `CompleteDocumentDetails::complete(ownerId,
  id, DetailsInput(amount, currency, expenseDate, vendorId, categoryId))`;
  `ReplaceDocumentLines::replace(ownerId, id, list<ItemInput>, list<VatLineInput>)`;
  `DeleteDocument::delete(ownerId, id)`; `FindOrCreateVendor::resolve(ownerId, VendorDraft):
  array{Vendor, bool}`; `CreateCategory::create(ownerId, name, ?parentId): array{Category,
  bool}`; read ports `DocumentListQuery::page(owner, ?int status, ?beforeId, limit)` /
  `countByStatus(owner, status, cap)`, `DocumentDetailQuery::find(owner, id): ?DocumentView`,
  `VendorSearch::page(owner, ?nameKeyPrefix, ?{nameKey,id} after, limit)` (strip `nameKey`),
  `CategoryList::visible(owner)`. FileContent port: `describe(): IncomingFile`, `stream(): resource`.
  Domain inputs: `Address::fromInput(street, postalCode, city, country, field)`,
  `Buyer::fromInput(name, taxId, Address)`, `VendorDraft::fromInput(name, ?taxId, Address)`,
  `new DocumentDates(issue, sale, due, periodFrom, periodTo)`, `DocumentExtras::with*`,
  `CalendarDate::optional(?string, field)`, `BoundedText::optional(?string, max, field)`,
  CodedEnum `fromCode/optionalFromCode/codes()` on DocumentKind, PaymentMethod, UnitOfMeasure,
  VatRate; `DocumentStatus::codeOf(int)`, `DocumentStatus::fromCode` (for `?status=` filter);
  `Currency::MINOR_DIGITS` (code → digits, for GET /currencies); `StoredFile::MAX_BYTES`;
  `MediaType::extension()/mimeType()`; `DocumentLines::MAX_ITEMS/MAX_VAT_LINES`;
  `new ItemInput(description, quantity, ?unit, new ItemPriceInput(unitPrice, ?discount,
  lineTotal, ?vatRate), ?categoryId)`, `new VatLineInput(rate, net, vat, gross)`.
- Sweeper (architecture 151/194): `app:documents:sweep-orphans [--month=YYYY-MM]... [--limit=500]`;
  lists ≤ 500 storage keys older than 1 h in the month folders, one `IN` query for existing ids
  (`DocumentRepository::existingIds()` — not yet in the port; add it), deletes unreferenced files
  and stale `.part` files; logs `documents.orphans_swept`. FileStorage port currently has only
  `put/delete/exists` → needs a listing method (e.g. `staleKeys(string $month, DateTimeImmutable
  $olderThan, int $limit): list<string>`); keep it simple.

## 6. Known bugs

None known. All static tools clean on the current code.

## 7. Next tasks (in order)

1. `ApiDefinition` (`src/Shared/Infrastructure/OpenApi/ApiDefinition.php`) add components.responses
   Forbidden 403, Conflict 409, PayloadTooLarge 413, UnsupportedMediaType 415,
   UnprocessableEntity 422, TooManyRequests 429 (header `Retry-After` required, schema string)
   — same style as the existing ones (`content: new OA\JsonContent(ref: ApiError::class)`).
2. `src/Document/Infrastructure/Http/OpenApi/DocumentSchemas.php` (repeatable `#[OA\Schema]`:
   Document, DocumentSummary, Address, CategoryReference, Category, Vendor {id,name,taxId,address},
   VendorEntry {id,name,taxId}, LineItem, VatLine).
3. Http helpers: `DocumentPresenter` (DocumentDetailQuery → JsonResponse; null → DocumentNotFound),
   `DocumentInputMapper`, `ListCursor`, `SymfonyIncomingFile`, `FileResponseFactory`,
   `RateLimit/DocumentRateLimits`; 14 controllers (architecture 476–489) + `config/routes.yaml`
   (summary route before `{id}`, requirement `[0-9a-f-]{36}`); service aliases if needed.
4. CLI sweeper; Dockerfile `conf.d/zz-uploads.ini` (both stages; prod `var/documents` www-data).
5. Tests in `tests/Integration/Document/` (checklist: handoff 07 section 5), ApiTestCase helpers
   (upload, assertProblem, empty `var/test-documents` in tearDown), counting DBAL middleware in
   `tests/Integration/Support/` (when@test), OpenApiContractTest `$cases` for every new documented
   status; rate-limit tests per handoff 09 §5.
6. smoke script, `composer cs:fix`, `composer qa`, migrate up/down/up record, be-changes.md.

## 8. Exact place where work was interrupted

Had just grepped the sweeper spec (architecture 151/194) and was about to write the
`ApiDefinition` responses (task 1). No HTTP-layer file exists yet.
