# HANDOFF-document-upload-be-implementer-05

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file first, then section 5 of `HANDOFF-...-01.md` (architecture digest), section 5 of
`HANDOFF-...-02.md` (existing backend facts), sections 4–5 of `HANDOFF-...-03.md` and sections 3
and 5 of `HANDOFF-...-04.md` (domain written so far).** Do NOT re-read architecture.md / plan.md /
the matrix in full. Exact DB columns: architecture.md 541–599; endpoints + JSON shapes 450–540
(already summarised in section 5 below); infrastructure component list 167–231.
Context fills fast: avoid reading whole files, prefer `Grep` for signatures.

## 1. Project goal

Implement the backend of `document-upload` in `backend/` (architecture.md, plan.md BE tasks
T-1..T-26, T-41, T-42, matrix BE rows), update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 04 was partly out of date: the `MediaType.php` useless-cast fix was ALREADY applied, and
  `config/packages/doctrine.yaml` (types `uuid_binary`, `tinyint`, `mapping_types`, xml mapping
  `Document` → `src/Document/Infrastructure/Persistence/Doctrine/mapping`, prefix `App\Document`)
  and `deptrac.contexts.yaml` were ALREADY done.
- This session wrote: all XML mappings, the schema listener, service parameters, rate limiter
  config, and four infrastructure adapters (list in section 3). Nothing compiled/run yet in this
  session (the first `doctrine:migrations:diff` was blocked by the handoff).
- Still missing: Application layer (all use cases, `TransactionRunner` port, read ports),
  repositories, controllers, routes, migration, tests, OpenAPI, smoke, Dockerfile ini, be-changes.md.

## 3. Completed tasks (this session)

- XML mappings in `backend/src/Document/Infrastructure/Persistence/Doctrine/mapping/`
  (SimplifiedXmlDriver naming = class name minus `App\Document\`, dots, `.orm.xml`):
  `Domain.Document.Document.orm.xml` (table `documents`, indexes `idx_documents_owner_id (owner_id,id)`,
  `idx_documents_owner_status_id`, `idx_documents_vendor_id`, `idx_documents_category_owner_status`,
  unique `uniq_documents_owner_idempotency`; `kind` tinyint enum-type DocumentKind with unsigned +
  comment; `status` tinyint plain int unsigned + comment; embedded file/details/extras with
  use-column-prefix false; created_at/updated_at datetime_immutable precision 6),
  `Domain.File.StoredFile.orm.xml` (storage_key 64, size_bytes int unsigned, media_type tinyint enum,
  content_sha256 binary 32 fixed, original_name 255 null), `Domain.Document.ExpenseDetails.orm.xml`
  (amount_minor bigint, currency char 3 fixed, expense_date date_immutable, vendor_id/category_id
  uuid_binary, all nullable), `Domain.Document.DocumentExtras.orm.xml` (document_number 64, dates
  embedded no prefix, payment_method tinyint enum PaymentMethod, placeOfPurchase Address prefix
  `pos_`, buyer Buyer prefix `buyer_`), `Domain.Document.DocumentDates.orm.xml`,
  `Domain.Document.Buyer.orm.xml` (name 200, tax_id 32, address Address no prefix → buyer_street…),
  `Domain.Vendor.Address.orm.xml` (street 200, postal_code 16, city 100, country char 2 fixed),
  `Domain.Vendor.Vendor.orm.xml` (table `vendors`, uniques `uniq_vendors_owner_tax_id`,
  `uniq_vendors_owner_untaxed_name`, index `idx_vendors_owner_name_key (owner_id,name_key,id)`),
  `Domain.Category.Category.orm.xml` (table `categories`, unique `uniq_categories_owner_scope_name`,
  index `idx_categories_parent_id`).
- `Infrastructure/Persistence/Doctrine/DocumentSchema.php`: `#[AsDoctrineListener(ToolEvents::
  postGenerateSchema)]`; creates tables `document_items` and `document_vat_lines` (consts
  `ITEMS_TABLE`, `VAT_LINES_TABLE`) with every column/index of the architecture, and adds the six
  FKs (`fk_categories_parent_id`, `fk_documents_vendor_id`, `fk_documents_category_id` RESTRICT;
  `fk_document_items_document_id` CASCADE, `fk_document_items_category_id` RESTRICT,
  `fk_document_vat_lines_document_id` CASCADE). This REPLACES the schema-only row entities
  (`DocumentItemRow`/`VatLineRow`) planned earlier — do not create them.
- `config/services.yaml`: parameters `app.documents_dir` (`%kernel.project_dir%/var/documents`;
  `when@test`: `var/test-documents`), `app.business_timezone: Europe/Warsaw`,
  `app.file_delivery: x_accel` (`when@dev`: `stream`); `_defaults.bind` for `string $documentsDir`,
  `string $businessTimezone`, `string $fileDelivery`; exclusion `../src/*/Domain/`.
- `config/packages/framework.yaml`: cache pool `cache.rate_limiter` (adapter
  `cache.adapter.doctrine_dbal`) and rate limiters `document_upload_user` (token_bucket 200, 120/1
  minute), `document_upload_ip` (token_bucket 1000, 600/1 minute), `document_file_user`
  (sliding_window 600/1 minute), `catalog_create_user` (sliding_window 60/1 minute). Not verified
  yet that this boots without `symfony/lock` (if the container fails, set `lock_factory: null` on
  each limiter).
- `Infrastructure/Id/SymfonyUuidV7Generator` (IdGenerator), `Infrastructure/Clock/SystemClock`
  (ctor `string $businessTimezone`; `now()` UTC, `today()` = business-zone day at UTC midnight,
  matching `CalendarDate`), `Infrastructure/Storage/LocalFileStorage` (ctor `string $documentsDir`;
  key regex guard `^\d{4}/\d{2}/<uuid>\.(jpg|png|pdf)$`; `.part` + fflush + fsync + rename;
  RuntimeException on failure).

## 4. Changed files (cumulative)

- `backend/composer.json`, `backend/composer.lock`, `backend/deptrac.contexts.yaml`,
  `backend/config/packages/doctrine.yaml`, `backend/config/packages/framework.yaml`,
  `backend/config/services.yaml`
- `backend/src/Shared/Domain/*`, `backend/src/Shared/Infrastructure/Http/{ApiError,
  ApiExceptionSubscriber, ApiProblem, JsonBody, JsonObject, SameOriginRequestSubscriber,
  ApiCacheControlSubscriber}.php`, `backend/src/Shared/Infrastructure/Persistence/Doctrine/{UuidBinaryType,
  TinyIntType}.php`
- `backend/src/Identity/Contract/CurrentUser.php`,
  `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php`
- `backend/src/Document/Domain/**`
- `backend/src/Document/Infrastructure/Persistence/Doctrine/{DocumentSchema.php, mapping/*.orm.xml}`,
  `backend/src/Document/Infrastructure/{Id/SymfonyUuidV7Generator, Clock/SystemClock,
  Storage/LocalFileStorage}.php`

## 5. Important technical decisions

- Domain facts needed for the next code (verified this session): `Document` (private ctor;
  `upload(DocumentUpload, StoredFile, now)`, `changeKind`, `completeDetails(ExpenseDetails, now)`,
  `reviseExtras(DocumentExtras, now)`, `currencyForLines()`, `touch`, getters `id ownerId kind
  status(int) idempotencyKey file details extras createdAt updatedAt`). `DocumentRepository`:
  `add(Document): bool`, `findOwned(id, owner)`, `lockOwned(id, owner)`, `findByIdempotencyKey(owner,
  key)`, `save`, `remove`. `CategoryRepository`: `findVisible(id, owner)`, `countVisible(list ids,
  owner)`, `ownCount(owner)`, `findVisibleNamed(owner, scope, name)`, `add(Category): void` (plan:
  change to `bool` and implement with DBAL `INSERT IGNORE`, then re-read on false).
  `VendorRepository`: `addOrFindExisting(Vendor): array{Vendor, bool}`, `exists(id, owner)`.
  `DocumentLinesRepository::replace(documentId, DocumentLines)`; `DocumentLines` public `items`
  (list<DocumentItem>: id, position, description, quantityMilli, ?unit UnitOfMeasure, amounts
  LineAmounts{unitPriceMinor, discountMinor, lineTotalMinor}, ?vatRate VatRate, ?categoryId) and
  `vatLines` (list<VatLine>: id, position, rate VatRate, netMinor, vatMinor, grossMinor).
  `FileStorage::put(key, resource)`, `delete`, `exists`. `Category` getters id ownerId parentId name
  isSystem siblingScope createdAt; `Category::own(id, owner, CategoryName, ?parent, now)`;
  `CategoryCatalog::existingOrNull(?sameName, ownCount)`. `Vendor::register(id, owner, VendorDraft,
  now)`, getters id ownerId name nameKey taxId untaxedNameKey address createdAt.
- Repository plan: `DoctrineDocumentRepository` takes `ManagerRegistry`, gets the EM per call;
  `add` persist+flush, catch `UniqueConstraintViolationException` → `resetManager()` → false;
  `lockOwned` = `find(Document::class, id, LockMode::PESSIMISTIC_WRITE)` + owner check. IN lists of
  uuids: convert with `Symfony\Component\Uid\Uuid::fromString($id)->toBinary()` and
  `ArrayParameterType::BINARY`; single uuid params via DBAL type name `'uuid_binary'`. Category name
  comparisons rely on the `utf8mb4_0900_ai_ci` collation. A small shared `InsertIgnore` helper in
  `Document/Infrastructure/Persistence/Doctrine/` for vendors + categories (DRY, phpcpd).
- `TransactionRunner` port goes in `Document/Application/` (`run(callable(): T): T`), adapter
  `Infrastructure/Persistence/Doctrine/DoctrineTransactionRunner` (`wrapInTransaction`).
- API representations (architecture 499–539): `DocumentSummary` {id, status (string; unknown
  number → `"unknown"` via `DocumentStatus::codeOf`), kind, uploadedAt (ATOM), fileName,
  contentType, expenseDate, amount (decimal string by currency digits), currency, vendor {id,name}
  |null, category {id,name,system,parent {id,name}|null}|null}; `Document` detail adds updatedAt,
  sizeBytes, vendor {id,name,taxId,address|null}, documentNumber, issueDate, saleDate, dueDate,
  billingPeriod {from,to}|null, paymentMethod, placeOfPurchase Address|null, buyer
  {name,taxId,address|null}|null, items[{id,position,description,quantity,unit,unitPrice,discount,
  lineTotal,vatRate,category|null}], vatLines[{rate,net,vat,gross}]. Address {street,postalCode,
  city,country}. Endpoint table in handoff 01 section 5 "Endpoints" is accurate (summary
  `{draftCount, draftCountCapped}` cap 10 000; categories list `{items:[{id,name,parentId,system}]}`;
  vendors list `{items:[{id,name,taxId}], nextCursor}`; currencies `{items:[{code,minorDigits}]}`).

## 6. Known bugs

None known; nothing in this session was compiled. Run phpstan on `src` and the migration diff early.

## 7. Next tasks (in order)

1. `docker compose run --rm backend bin/console doctrine:migrations:diff --no-interaction` (needs the
   dev DB migrated; if it fails, run `doctrine:migrations:migrate -n` first). Check the diff contains
   the five tables + `cache_items` with the exact index/FK names; fix mapping/listener if not.
   Then edit the generated migration: `getDescription()`, `isTransactional(): false`, seed the 56
   categories (taxonomy in handoff 02 section 5; fixed UUID v7 literals, top-level first, in seed
   order; `created_at` fixed), `down()` deleting subcategories, then top-level rows, then dropping
   tables in reverse FK order. Run `docker compose run --rm backend vendor/bin/phpunit
   tests/Integration/Shared/DatabaseSchemaTest.php`.
2. `docker compose run --rm backend vendor/bin/phpstan analyse src --no-progress --memory-limit=1G`.
3. Repositories + `InsertIgnore` + `DbalDocumentLinesRepository` + `DoctrineTransactionRunner`
   (section 5).
4. Application use cases, controllers (`#[AsController]`, OpenAPI attributes), routes
   (`config/routes.yaml`, `{id}` requirement `[0-9a-f-]{36}`), integration tests per slice
   (handoff 01 section 7 item 5), OpenAPI contract test extension, smoke script, Dockerfile ini,
   `composer cs:fix`, `composer qa`, migrate up/down/up record, be-changes.md.

## 8. Exact place where work was interrupted

About to run the first `doctrine:migrations:diff` (task 7.1); it was not run. No migration file
exists yet for this feature.
