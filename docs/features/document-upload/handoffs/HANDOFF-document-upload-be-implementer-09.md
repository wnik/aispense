# HANDOFF-document-upload-be-implementer-09

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then handoff 08 in full (it lists which sections of handoffs 01–07 to read).**
Everything in handoff 08 still holds, EXCEPT the renames in section 5 below (method names changed).
Do NOT re-read architecture.md / plan.md / matrix in full (endpoints + JSON shapes: architecture.md
472–539; this session read them, handoff 01 section 5 and handoff 05 section 5 are accurate).

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 08 matched the code at the start of this session (verified by listing).
- Domain, mappings, migration, repositories, Application, read ports + DBAL adapters, Contract: DONE.
- This session: started fixing **PHPMD** findings (first PHPMD run ever, 52 findings) — partly done
  (section 3). PHPStan was NOT re-run after the renames: run it next.
- NOT started: HTTP layer (controllers, OpenAPI, routes, helpers), CLI sweeper, Dockerfile ini,
  tests, smoke, cs/qa, be-changes.md.

## 3. Completed tasks (this session)

- **Renames (PHPMD ShortMethodName, min length 3)** via sed over `src/` (all call sites updated,
  grep for `::of(`/`->id()`/`function of(`/`function id(` in src is empty):
  `ValidationFailed::of` → `forField`; `UuidFormat::of` → `canonical`; `Currency::of` →
  `fromCode`; `Address::of`, `Buyer::of`, `VendorDraft::of`, `CategoryName::of` → `fromInput`;
  `LineAmountBound::of` → `compute`; `JsonBody::of` → `decode`; `Document::id()` →
  `documentId()`; `Category::id()` → `categoryId()`; `Vendor::id()` → `vendorId()`;
  `CurrentUser::id()` (+ `SecurityCurrentUser`) → `userId()`. Use these names in all new code.
- `Document` aggregate: removed unused getters kind/status/idempotencyKey/details/createdAt/
  updatedAt (TooManyPublicMethods 12). Remaining public: upload, changeKind, completeDetails,
  reviseExtras, currencyForLines, touch, documentId, ownerId, file, extras.
- `Vendor`: ctor now `(id, ownerId, VendorDraft $draft, createdAt)` (ExcessiveParameterList ≥ 6
  is flagged, so every method/ctor must have ≤ 5 params); getters now only vendorId, ownerId,
  taxId, untaxedNameKey (+ static nameKeyOf).
- `Lines/ItemInput` is now `(description, quantity, ?unit, ItemPriceInput $price, ?categoryId)`;
  new `Lines/ItemPriceInput(unitPrice, ?discount, lineTotal, ?vatRate)`. `DocumentItem` keeps the
  same public readonly properties (id, position, description, quantityMilli, unit, amounts,
  vatRate, categoryId) but its private ctor is `(id, position, ItemInput, Currency, field)` doing
  the parsing; `DocumentItem::parse(...)` unchanged signature.
- `composer require symfony/filesystem:^7.3` (done; lock updated, filesystem 7.4.25).
  `LocalFileStorage` rewritten without `@` (ErrorControlOperator): Filesystem mkdir/rename/remove
  (IOException extends RuntimeException), plain `fopen(…,'x')` + false check, `finally fclose`.
- `UuidBinaryType`/`TinyIntType`: `#[\Override]` on getSQLDeclaration/convertToPHPValue/
  convertToDatabaseValue (PHPMD UnusedFormalParameter honours `#[\Override]`).

## 4. Changed files (cumulative)

Handoff 08 section 4, plus: `backend/src/Document/Domain/Lines/ItemPriceInput.php` (new),
`backend/src/Document/Domain/Lines/{ItemInput,DocumentItem}.php`, `Domain/Vendor/Vendor.php`,
`Domain/Document/Document.php`, `Infrastructure/Storage/LocalFileStorage.php`, the two DBAL types,
and every file touched by the rename sed (most of src/Document, Shared/Domain, JsonBody/JsonObject,
Identity Contract + SecurityCurrentUser).

## 5. Important technical decisions (new)

- PHPMD facts: ExcessiveParameterList flags ≥ 6 params (ctors too); TooManyPublicMethods 12
  (getters not prefixed get/is/has/with count); CouplingBetweenObjects max 13; MissingImport
  (`new \Foo`) is fixed by `composer cs:fix` (cs config has `global_namespace_import`
  import_classes true) — run cs:fix before phpmd; `#[\Override]` silences UnusedFormalParameter
  on overrides legitimately.
- `ShortVariable` exceptions are only id, em, i → `$to` in `DbalDocumentDetailQuery.php:105` must
  be renamed (e.g. `$periodTo`).
- Rate-limit 429 tests: consume the limiter state through the app's limiter factory (expose
  `limiter.document_upload_user` etc. as public aliases in `services.yaml` `when@test`) and then
  send one request → 429 with Retry-After; `catalog_create_user` (60/min) can be exhausted with 61
  real POSTs. The limiter's `cache_items` writes run in the DAMA transaction (rolled back).
- OpenAPI: `OA\Schema` and `OA\Response` attributes are **repeatable** → one class
  (e.g. `Document/Infrastructure/Http/OpenApi/DocumentSchemas.php`) may carry several named
  `#[OA\Schema(schema: 'Document', …)]` blocks. `OpenApiContractTest` mechanics: test 1 compares
  router `/api` routes (METHOD path) with documented operations; test 2 needs a `$cases` entry
  `'METHOD /documented/path STATUS' => fn () => Response` for every documented status except 500
  (closure sends the real URL), validates documented headers + body; a response without `content`
  must have an empty body; errors must `$ref` ApiError. ApiTestCase: `createUser`, `signIn`,
  `assertErrorJson` (only `{code,message}`), `json()`; add upload/assertProblem helpers and
  emptying `var/test-documents` in tearDown.

## 6. Known bugs (remaining PHPMD findings, all must be fixed)

- **CompleteDocumentDetails CouplingBetweenObjects 17**: planned fix (edits were blocked by the
  handoff, NOT applied): move its private `parse()` + `required()` into a new method
  `DetailsInput::toDetails(\DateTimeImmutable $today): ExpenseDetails` (closures use `$this->…`;
  `if (null === $amount || null === $date || null === $vendorId || null === $categoryId) throw
  $collector->failure();` then `ExpenseDetails::complete($amount, $date, $vendorId, $categoryId,
  $today)`), make `complete()` call `$input->toDetails($this->clock->today())`, drop the now
  unused imports (CalendarDate, ExpenseDetails, Currency, Money, UuidFormat, ValidationFailed,
  ViolationCollector).
- **UploadDocument CouplingBetweenObjects 18**: reduce (e.g. move `replay()`'s conflict check
  into the domain: `Document::replayFor(IncomingFile)` throwing IdempotencyKeyConflict, or move
  the add-or-drop-file logic into a small Application collaborator) — keep ctor ≤ 5 params.
- MissingImport (CreateCategory:70, UploadDocument:53, CalendarDate:28, SystemClock,
  DoctrineVendorRepository:31, LocalFileStorage, ResultRow) → `composer cs:fix`.
- `DbalDocumentDetailQuery.php:105` ShortVariable `$to`.
- Not yet run on new code: cs, deptrac, cpd (watch DbalVendorSearch/DbalDocumentListQuery
  clones).

## 7. Next tasks (in order)

1. Apply the CompleteDocumentDetails/DetailsInput fix and an UploadDocument coupling fix; rename
   `$to`; `composer cs:fix`; `composer phpmd` until clean; `vendor/bin/phpstan analyse src
   migrations --no-progress --memory-limit=1G`; deptrac; cpd.
2. Handoff 08 section 7 tasks 1–4 (ApiDefinition shared responses 403/409/413/415/422/429 with
   Retry-After header; OpenAPI schema classes; DocumentPresenter; 14 controllers + routes; helpers;
   CLI sweeper; Dockerfile `conf.d/zz-uploads.ini`; tests; OpenApiContractTest extension; smoke;
   qa; be-changes.md). Mapper builds `new ItemInput(description, quantity, unit, new
   ItemPriceInput(unitPrice, discount, lineTotal, vatRate), categoryId)`.

## 8. Exact place where work was interrupted

About to replace `backend/src/Document/Application/DetailsInput.php` with the version holding
`toDetails()` and to strip `parse()`/`required()` from `CompleteDocumentDetails.php` (both files
are still unchanged). No HTTP-layer file exists yet.
