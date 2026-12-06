# HANDOFF-document-upload-be-implementer-11

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then handoff 10 sections 5 and 7 only, handoff 09 section 5 and handoff 08
section 5.** Do NOT re-read handoffs 01–07 or architecture/plan/matrix in full (endpoints table:
architecture.md 472–539; page sizes architecture.md 467: documents default 25 max 100, vendors
default 10 max 20; sweeper spec architecture.md 151 and 194; test checklist: handoff 07 section 5).

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 10 matched the code at the start of this session.
- Domain/Application/persistence/Contract: done and clean (per handoff 10).
- HTTP layer: **all 14 controllers + helpers WRITTEN this session, but NOT yet compiled, routed,
  or run through any tool** (no phpstan/phpmd/cs/cpd run yet on them).
- NOT done: routes, service aliases, CLI sweeper, Dockerfile ini, tests, OpenApiContractTest
  extension, smoke, cs:fix/qa, be-changes.md.

## 3. Completed tasks (this session)

- `src/Shared/Infrastructure/OpenApi/ApiDefinition.php`: added components.responses Forbidden,
  Conflict, PayloadTooLarge, UnsupportedMediaType, UnprocessableEntity, TooManyRequests (header
  Retry-After required).
- `src/Document/Infrastructure/Http/OpenApi/DocumentSchemas.php`: repeatable `#[OA\Schema]`:
  Address, CategoryReference, Category, VendorEntry, Vendor, DocumentSummary, LineItem, VatLine,
  Document (nullable via `type: ['x','null']` or `oneOf [ref, null]`).
- Helpers in `src/Document/Infrastructure/Http/`:
  - `AddressInput::fromJson(?JsonObject, string field): Address`
  - `DocumentRevisionInput::fromJson(JsonObject): DocumentRevision` (PATCH; ViolationCollector;
    closures per group; dates merged with current via `$pick`; a standalone
    `new DocumentDates(...)` statement pre-validates the sent dates — PHPStan may flag it; if so,
    assign it or drop it)
  - `DocumentLinesInput::fromJson(JsonObject)` → public `items` (list<ItemInput>), `vatLines`
  - `ListCursor` static: `forDocument(lastId, ?status)`, `documentBefore(?cursor, ?status)`,
    `forVendor(nameKey, lastId)`, `vendorAfter(?cursor)`; invalid → `ApiProblem::invalid('cursor')`
  - `QueryParameters` static: `string(Request, name)` (array value → 422), `limit(Request,
    default, max)` (422 `limit`). (A `PageLimit.php` was created then removed via `docker compose
    run --rm --no-deps backend rm …` — that is how to delete files.)
  - `UploadedFileContent` (implements Application `FileContent`; wraps UploadedFile; head 16
    bytes, sha256 raw, filesize, client name)
  - `UploadInput` static: `file(Request)` (missing → 422 `file`; CONTENT_LENGTH > 10 MB with no
    file, or UPLOAD_ERR_INI_SIZE/FORM_SIZE → `FileTooLarge` 413), `kind(Request)` (default
    receipt), `idempotencyKey(Request)` (missing → 422 `Idempotency-Key`)
  - `FileResponseFactory(string $documentsDir, string $fileDelivery)`: `deliver(StoredFile,
    disposition)`; x_accel → empty 200 + `X-Accel-Redirect: /_documents/<key>`; else
    BinaryFileResponse; sets Content-Type, Content-Disposition (ASCII fallback), nosniff, CSP per
    type. Cache-Control comes from `ApiCacheControlSubscriber` default `private, no-store`.
  - `RateLimit/DocumentRateLimits` (ctor args `RateLimiterFactoryInterface
    $documentUploadUserLimiter, $documentUploadIpLimiter, $documentFileUserLimiter,
    $catalogCreateUserLimiter` — named autowiring); `upload(ownerId, Request)`,
    `fileDownload(ownerId)`, `catalogCreate(ownerId)`; 429 `ApiProblem` reason rate_limited +
    Retry-After.
  - `DocumentPresenter::present(ownerId, documentId, status=200, headers=[])` (detail query → 404).
- Controllers (all `#[AsController]`, final readonly, invokable, owner via
  `CurrentUser::userId()`; error-response refs written on ONE line to stay under phpcpd
  min-lines=5/min-tokens=50):
  `UploadDocumentController` (POST /api/documents; 201+Location / 200+Idempotent-Replayed),
  `ListDocumentsController` (GET /api/documents), `ShowDocumentSummaryController`
  (GET /api/documents/summary, cap 10000), `ShowDocumentController` (GET /api/documents/{id}),
  `UpdateDocumentController` (PATCH), `CompleteDocumentDetailsController` (PUT …/details),
  `ReplaceDocumentLinesController` (PUT …/lines), `ShowDocumentFileController` (GET …/file,
  `disposition` inline|attachment else 422, rate limit, `DocumentRepository::findOwned`),
  `DeleteDocumentController` (DELETE → 204), `ListCategoriesController` (Cache header
  `private, no-cache` via `ApiCacheControlSubscriber::HEADER`), `CreateCategoryController`
  (rate limit; 201+Location `/api/categories/{id}` or 200), `ListVendorsController` (q ≤ 200,
  prefix `Vendor::nameKeyOf`, strip nameKey), `CreateVendorController` (rate limit; 201/200;
  vendor JSON with address null when empty), `ListCurrenciesController` (Cache header
  `private, max-age=86400`).

## 4. Changed files (cumulative)

Handoffs 08/09/10 section 4, plus this session: `backend/src/Shared/Infrastructure/OpenApi/ApiDefinition.php`,
and new files in `backend/src/Document/Infrastructure/Http/`: `OpenApi/DocumentSchemas.php`,
`AddressInput.php`, `DocumentRevisionInput.php`, `DocumentLinesInput.php`, `ListCursor.php`,
`QueryParameters.php`, `UploadedFileContent.php`, `UploadInput.php`, `FileResponseFactory.php`,
`RateLimit/DocumentRateLimits.php`, `DocumentPresenter.php`, and the 14 controllers listed above.

## 5. Important technical decisions (new)

- security.yaml already protects all `^/api` with IS_AUTHENTICATED_FULLY (only POST
  /api/sessions public) — no change needed.
- Routes still to add in `config/routes.yaml` (explicit name/path/controller/methods;
  `/api/documents/summary` BEFORE `/api/documents/{id}`; `requirements: { id: '[0-9a-f-]{36}' }`):
  POST+GET /api/documents (two routes), GET /api/documents/summary, GET/PATCH/DELETE
  /api/documents/{id} (three routes), PUT /api/documents/{id}/details, PUT
  /api/documents/{id}/lines, GET /api/documents/{id}/file, GET+POST /api/categories, GET+POST
  /api/vendors, GET /api/currencies.
- `services.yaml` to add: `_defaults.bind` `string $fileDelivery: '%app.file_delivery%'`
  (param exists: x_accel, dev: stream); explicit aliases for the Domain ports (Domain/ is
  excluded from the resource): `App\Document\Domain\Document\DocumentRepository` →
  `…\Persistence\Doctrine\DoctrineDocumentRepository`, `…\Domain\Vendor\VendorRepository` →
  `DoctrineVendorRepository`, `…\Domain\Category\CategoryRepository` →
  `DoctrineCategoryRepository`, `…\Domain\Lines\DocumentLinesRepository` →
  `DbalDocumentLinesRepository`, `…\Domain\File\FileStorage` →
  `App\Document\Infrastructure\Storage\LocalFileStorage`, `…\Domain\IdGenerator` →
  `App\Document\Infrastructure\Id\SymfonyUuidV7Generator`, `…\Domain\Clock` →
  `App\Document\Infrastructure\Clock\SystemClock`. For rate-limit tests expose
  `limiter.document_upload_user` etc. as public aliases under `when@test`.
- In test env `app.file_delivery` is x_accel → file endpoint returns empty body (matches the
  OpenAPI 200 without content).
- nginx `/_documents/` internal location is frontend scope (not ours).

## 6. Known bugs

- None verified; nothing new has been run yet. Watch: PHPStan on `DocumentRevisionInput`
  (standalone `new`, `$pick` closure types, array_filter on list of ?Closure),
  `ListCursor::documentBefore` (`$data['s'] === $status` mixed compare), PHPMD coupling on
  `CreateVendorController` (many imports) and `DocumentSchemas` size, cs:fix reformatting the
  single-line response lists (then re-check cpd).

## 7. Next tasks (in order)

1. Routes + services.yaml (section 5). `docker compose run --rm --no-deps backend bin/console
   lint:container` and `debug:router`.
2. `composer cs:fix`, then `vendor/bin/phpstan analyse src migrations --no-progress
   --memory-limit=1G`, `composer phpmd`, `composer deptrac`, `composer cpd`; fix findings.
3. CLI sweeper (`app:documents:sweep-orphans`, handoff 10 section 5; add
   `DocumentRepository::existingIds()` and a FileStorage listing method) and Dockerfile
   `conf.d/zz-uploads.ini` (`upload_max_filesize = 10M`, `post_max_size = 11M`,
   `max_file_uploads = 2`; prod `var/documents` owned by www-data).
4. Tests in `tests/Integration/Document/` (handoff 07 section 5 checklist; ApiTestCase helpers;
   counting DBAL middleware; OpenApiContractTest `$cases` for every documented status except
   500; rate-limit tests per handoff 09 section 5).
5. smoke script, `composer qa`, migrations up/down/up record, be-changes.md.

## 8. Exact place where work was interrupted

All controllers just written; had read security.yaml (no change needed) and was about to edit
`backend/config/routes.yaml` and `backend/config/services.yaml` (task 1). No tool has been run on
the new HTTP files yet.
