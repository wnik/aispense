# HANDOFF-document-upload-be-implementer-08

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then section 5 of `HANDOFF-...-01.md` (architecture digest; where it names domain
classes that differ from the code, the code wins), section 5 of `HANDOFF-...-02.md` (existing
backend facts), sections 4–5 of `HANDOFF-...-03.md`, sections 3 and 5 of `HANDOFF-...-04.md`,
section 5 of `HANDOFF-...-05.md`, sections 2–5 of `HANDOFF-...-06.md` and sections 3, 5 of
`HANDOFF-...-07.md` (matrix test demands list in 07 section 5 is the test checklist).**
Do NOT re-read architecture.md / plan.md / matrix in full. Endpoints table + JSON shapes:
architecture.md 472–539 (already reflected in the Application read-port shapes, section 5 below).
Context fills fast: Grep for signatures; vendor code only in the container
(`docker compose run --rm --no-deps backend sh -c "grep/sed …"`); docs are NOT mounted in the
container (use Read/Grep tools for docs).

## 1. Project goal

Implement the backend of `document-upload` in `backend/` (architecture.md, plan.md BE tasks
T-1..T-26, T-41, T-42, matrix BE rows), update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 07 matched the code at the start of this session (verified by listing).
- Domain, mappings, migration, repositories, all Application use cases, all read ports + DBAL
  adapters, Contract + adapter: DONE. `vendor/bin/phpstan analyse src migrations` → **No errors**
  (run after all files below were written).
- NOT started: HTTP layer (controllers, presenter, input mapper, cursor, incoming file, file
  response, rate limits, OpenAPI schemas/shared responses, routes), CLI sweeper, Dockerfile ini,
  tests, smoke, cs/qa, be-changes.md.

## 3. Completed tasks (this session)

- `Application/DeleteDocument` (findOwned ?? DocumentNotFound → remove → storage delete, catch
  RuntimeException → log error `document.file_delete_failed`; log `document.deleted`).
- `Application/FindOrCreateVendor::resolve(ownerId, VendorDraft): array{Vendor, bool created}`
  (log `vendor.resolved` outcome created/existing). Controller must build `VendorDraft::of(name,
  taxId, Address::of(street, postalCode, city, country, 'address'))` (collect violations).
- `Application/CreateCategory::create(ownerId, string name, ?string parentId): array{Category,
  bool created}` (parentId → `UuidFormat::of(…,'parentId')` → findVisible ?? CategoryNotFound;
  `CategoryCatalog::existingOrNull(findVisibleNamed, ownCount)`; `Category::own` → `add` false →
  re-read winner; log `category.resolved`).
- Read ports (Application, shapes as `@phpstan-type`):
  - `DocumentListQuery` (types `CategoryReference`, `DocumentSummary`): `page(ownerId, ?int status,
    ?string beforeId, int limit)` (caller passes limit+1 to detect next page), `countByStatus(owner,
    status, cap)`.
  - `DocumentDetailQuery` (types `AddressView`, `ItemView`, `VatLineView`, `DocumentView`):
    `find(ownerId, documentId): ?DocumentView` (null for invalid uuid / other owner / unknown).
    **Plan: every write endpoint renders its response through this query (one representation).**
  - `VendorSearch` (type `VendorEntry` {id,name,taxId,nameKey}): `page(ownerId, ?nameKeyPrefix,
    ?array{nameKey,id} after, limit)` — caller passes limit+1; prefix should be
    `Vendor::nameKeyOf(q)`; strip `nameKey` from the JSON.
  - `CategoryList::visible(ownerId): list<{id,name,parentId,system}>`.
- Adapters in `Infrastructure/Persistence/Doctrine/`: `DocumentRows` (SQL fragments
  `CATEGORY_COLUMNS`, `SUMMARY_SELECT`, `SUMMARY_JOINS`; static `summary(ResultRow)`,
  `category(ResultRow)`, `money(?minor, ?currency)`, `address(row, prefix)`),
  `DbalDocumentListQuery`, `DbalDocumentDetailQuery` (3 queries), `DbalVendorSearch` (LIKE with
  escaped prefix, keyset `(name_key, id) > (?, ?)`), `DbalCategoryList` (alias `is_system`).
- `Shared/Infrastructure/Persistence/Doctrine/ResultRow` (typed accessors string/nullableString/
  int/nullableInt/bool/uuid/nullableUuid/timestamp(ATOM UTC)).
- `UniqueInsert` rewritten: ctor (EntityManagerInterface, ManagerRegistry), catches
  `UniqueConstraintViolationException` directly (phpstan-doctrine stub declares it) → resetManager.
- Contract (`src/Document/Contract/`): `ExpenseQuery` (const MAX_PAGE_SIZE 100; `page(owner,
  ?categoryId, ?afterDocumentId, limit): ExpensePage`, `documentTotals`, `itemTotals`,
  **`remainderTotals`** (added beyond architecture for matrix FR-25 "remainder never negative":
  per document GREATEST(0, amount − items sum)), `ExpensePage(items, nextAfter)`,
  `ExpenseView(documentId, expenseDate, CurrencyTotal amount, ExpenseCategory category,
  ExpenseVendor vendor)` (grouped to keep ctor ≤ 5 params), `ExpenseCategory(id, name, parentId,
  parentName)`, `ExpenseVendor(id, name)`, `CurrencyTotal(currency, amountMinor)`.
  Adapter `Infrastructure/Contract/DbalExpenseQuery` (scope query: category + its subcategories
  visible to the owner; empty scope → nil-UUID placeholder).
- `config/services.yaml` `when@test`: public alias `App\Document\Contract\ExpenseQuery` →
  `DbalExpenseQuery` (tests get it via `static::getContainer()->get(ExpenseQuery::class)`).

## 4. Changed files (cumulative)

- `backend/composer.json`, `backend/composer.lock`, `backend/deptrac.contexts.yaml`,
  `backend/config/packages/doctrine.yaml`, `backend/config/packages/framework.yaml`,
  `backend/config/services.yaml`
- `backend/migrations/Version20261206164545.php`
- `backend/src/Shared/Domain/*`, `backend/src/Shared/Infrastructure/Http/{ApiError,
  ApiExceptionSubscriber, ApiProblem, JsonBody, JsonObject, SameOriginRequestSubscriber,
  ApiCacheControlSubscriber}.php`, `backend/src/Shared/Infrastructure/Persistence/Doctrine/{UuidBinaryType,
  TinyIntType, ResultRow}.php`
- `backend/src/Identity/Contract/CurrentUser.php`,
  `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php`
- `backend/src/Document/Domain/**`
- `backend/src/Document/Application/{TransactionRunner, FileContent, UploadOutcome, UploadDocument,
  OwnedDocuments, DocumentRevision, UpdateDocument, DetailsInput, CompleteDocumentDetails,
  ReplaceDocumentLines, DeleteDocument, FindOrCreateVendor, CreateCategory, DocumentListQuery,
  DocumentDetailQuery, VendorSearch, CategoryList}.php`
- `backend/src/Document/Contract/{ExpenseQuery, ExpensePage, ExpenseView, ExpenseCategory,
  ExpenseVendor, CurrencyTotal}.php`
- `backend/src/Document/Infrastructure/Contract/DbalExpenseQuery.php`
- `backend/src/Document/Infrastructure/Persistence/Doctrine/{DocumentSchema, UniqueInsert,
  DoctrineDocumentRepository, DoctrineVendorRepository, DoctrineCategoryRepository,
  DbalDocumentLinesRepository, DoctrineTransactionRunner, DocumentRows, DbalDocumentListQuery,
  DbalDocumentDetailQuery, DbalVendorSearch, DbalCategoryList}.php`, `mapping/*.orm.xml`,
  `backend/src/Document/Infrastructure/{Id/SymfonyUuidV7Generator, Clock/SystemClock,
  Storage/LocalFileStorage}.php`

## 5. Important technical decisions (new)

- Existing HTTP facts (read this session): `ApiProblem(status, reason, message, violations=[],
  headers=[])` + `ApiProblem::invalid(field, msg)`; `JsonBody::of(Request): JsonObject` (256 KiB →
  413 payload_too_large; non-object → 422 `body`); `JsonObject` (`has`, `path`, `string`,
  `optionalString`, `object(field): ?self`, `objects(field, max): list<self>`; violations via
  `ValidationFailed::of(path, msg)`). `ApiExceptionSubscriber` maps `DomainRejection` by
  `RejectionKind` (Invalid 422, NotFound 404, Conflict 409, TooLarge 413, UnsupportedType 415),
  `ApiProblem` with headers, other HttpException → `{code,message}`, else logged 500.
  `ApiError` OA schema already has `reason` enum + `violations`.
- **`ApiDefinition` (`src/Shared/Infrastructure/OpenApi/ApiDefinition.php`) still has only
  components.responses Unauthorized, NotFound, MethodNotAllowed (Allow header),
  InternalServerError** — add Forbidden (403), Conflict (409), PayloadTooLarge (413),
  UnsupportedMediaType (415), UnprocessableEntity (422), TooManyRequests (429, header
  `Retry-After` required) the same way (`content: new OA\JsonContent(ref: ApiError::class)`).
- Controller style (from `Identity/Infrastructure/Http/ShowCurrentUserController`):
  `#[AsController]` + `#[OA\Get(path:, operationId:, description:, summary:, security:
  [['sessionCookie' => []]], tags:, responses: [new OA\Response(response: 200, description:,
  content: new OA\JsonContent(...)), new OA\Response(ref: '#/components/responses/Unauthorized',
  response: 401), … 500])]`, invokable `__invoke`. OpenAPI generated by scanning `src/` (dev
  only, `OpenApiDocumentFactory`). Document schemas: was about to check whether `OA\Schema` is
  repeatable (`grep -n 'Attribute(' vendor/zircote/swagger-php/src/Attributes/Schema.php`); if
  not, one small class per schema under `Document/Infrastructure/Http/OpenApi/` (Document,
  DocumentSummary, Address, CategoryReference, Category, Vendor, LineItem, VatLine).
- Routes go in `config/routes.yaml` (explicit name/path/controller/methods; `requirements: { id:
  '[0-9a-f-]{36}' }`; `/api/documents/summary` before `{id}`).
- Owner id in controllers: inject `App\Identity\Contract\CurrentUser` and call `->id()`.
- Planned HTTP helpers (Infrastructure/Http): `DocumentPresenter` (wraps DocumentDetailQuery →
  JsonResponse, null → DocumentNotFound), `DocumentInputMapper` (PATCH closures per handoff 07
  section 5; details → `DetailsInput`; lines → `ItemInput`/`VatLineInput` lists),
  `ListCursor` (base64url JSON `{"v":1,"id":…,"s":…}` / vendors `{"v":1,"k":…,"id":…}`; bad →
  422 `cursor`), `SymfonyIncomingFile` (implements `FileContent`), `FileResponseFactory`
  (re-add `string $fileDelivery: '%app.file_delivery%'` bind), `RateLimit/DocumentRateLimits`
  (limiters `document_upload_user`, `document_upload_ip`, `document_file_user`,
  `catalog_create_user` in framework.yaml; 429 `rate_limited` + Retry-After),
  `Cli/SweepOrphanedFilesCommand`, `ListCurrenciesController` (from `Currency::MINOR_DIGITS`).
- `OpenApiContractTest` (tests/Integration/Shared/OpenApi/) must be extended: every documented
  status except 500 provoked (see handoff 02 section 5 for its mechanics); the file endpoint's 200
  documented WITHOUT content.

## 6. Known bugs

- None known; PHPStan clean on src + migrations. PHPMD/cs/deptrac not yet run on the new files
  (watch: `DbalDocumentDetailQuery` / `DbalExpenseQuery` method lengths, phpcpd between
  `DbalVendorSearch`/`DbalDocumentListQuery` dynamic-WHERE blocks).

## 7. Next tasks (in order)

1. ApiDefinition shared responses (section 5); OpenAPI schema classes; `DocumentPresenter`.
2. Controllers + routes (14 endpoints, architecture.md 472–489), helpers of section 5,
   CLI sweeper, Dockerfile `conf.d/zz-uploads.ini` (`upload_max_filesize = 10M`,
   `post_max_size = 11M`, `max_file_uploads = 2`; prod `var/documents` owned by www-data).
3. `docker compose run --rm --no-deps backend vendor/bin/phpstan analyse src migrations
   --no-progress --memory-limit=1G`, then `composer phpmd`, `deptrac`, `cpd`.
4. Tests per slice in `tests/Integration/Document/` (ApiTestCase helpers: upload, assertProblem,
   empty `var/test-documents` in tearDown; counting DBAL middleware under
   `tests/Integration/Support/` registered `when@test`), OpenApiContractTest extension, smoke
   script, `composer cs:fix`, `composer qa`, migrate up/down/up record, be-changes.md (record:
   DATETIME without precision, PATCH nested objects replace whole, `remainderTotals` added to the
   contract, ExpenseView grouped value objects, unknown-status test via DBAL UPDATE).

## 8. Exact place where work was interrupted

About to inspect swagger-php attribute repeatability and `OpenApiContractTest.php` before writing
the ApiDefinition responses and the first controllers. No HTTP-layer file exists yet.
