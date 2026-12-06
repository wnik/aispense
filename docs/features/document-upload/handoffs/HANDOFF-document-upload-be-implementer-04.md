# HANDOFF-document-upload-be-implementer-04

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then section 5 of `HANDOFF-...-01.md` (architecture digest), section 5 of
`HANDOFF-...-02.md` (existing backend facts) and sections 4–5 of `HANDOFF-...-03.md` (Shared kernel,
Identity contract, Money/Vendor/Category domain already written).** Do NOT re-read
architecture.md / plan.md / matrix in full. Exact DB columns: architecture.md lines 541–599;
endpoints + JSON shapes: 450–540; infrastructure component list 167–231.
Context is consumed fast: keep reads small, write code, write the next handoff before 50 %.

## 1. Project goal

Implement the backend of `document-upload` in `backend/` (architecture.md, plan.md BE tasks
T-1..T-26, T-41, T-42, matrix BE rows), update `smoke/prod-smoke.sh` and if needed the
`docker-compose.e2e.yml` healthcheck, prove every BE matrix row with integration tests, make
`docker compose run --rm backend composer qa` exit 0, write `docs/features/document-upload/be-changes.md`
(frontmatter feature/stage be/status; sections Summary, Changed files, Tests, Static analysis,
Task coverage). Never commit.

## 2. Current implementation state

The whole **Document domain** is now written. `vendor/bin/phpstan analyse src` (run as
`docker compose run --rm backend vendor/bin/phpstan analyse src --no-progress --memory-limit=1G`)
reports exactly 1 error: `src/Document/Domain/File/MediaType.php:26` useless `(string)` cast —
the fix (replace `$head, (string) $signature)` with `$head, $signature)`) was blocked by the
handoff and is NOT applied yet. Nothing in Document Application/Infrastructure, no mapping,
migration, config, routes or tests yet. PHPMD/cs not run yet.

## 3. Completed tasks

- Everything listed in handoff 03 sections 3–4 (packages, deptrac, Shared kernel, Identity
  contract, BoundedText, Money/Currency, Vendor/*, Category/*).
- File domain (`src/Document/Domain/File/`): `MediaType` (int enum Jpeg=1 Png=2 Pdf=3,
  `fromSignature(head)`, `extension()`, `mimeType()`), `UnsupportedMediaType` (415),
  `FileTooLarge` (413), `IncomingFile` (sizeBytes, head, sha256 raw, ?clientName), `FileStorage`
  port (`put(key, resource)`, `delete`, `exists`), `StoredFile` (public ctor for Doctrine:
  storageKey, sizeBytes, mediaType, contentSha256, ?originalName; `MAX_BYTES`;
  `accept(documentId, now, IncomingFile)`; `sameContentAs(IncomingFile)` hash_equals).
- `src/Document/Domain/CodedEnum.php` trait: abstract `code()`, static `fromCode(code, field)`
  (422 "Use one of: …"), `optionalFromCode(?code, field)`, `codes()`.
- `src/Document/Domain/CalendarDate.php`: `optional(?string, field)`, `required(string, field)`
  (`YYYY-MM-DD` + checkdate, UTC midnight), `format(?date)`, const FORMAT.
- `src/Document/Domain/IdGenerator.php` (`next(): string`), `Clock.php` (`now()`, `today()`).
- `src/Document/Domain/Document/`: `DocumentKind` (Receipt=1 Invoice=2 Bill=3; code = lower name),
  `DocumentStatus` (DetailsMissing=1 'details_missing', Complete=2 'complete';
  `codeOf(int)` → code or `UNKNOWN_CODE`='unknown'), `PaymentMethod` (Cash=1 Card=2 Transfer=3
  Other=4), `ExpenseDetails` (public nullable ctor amountMinor, currency, expenseDate, vendorId,
  categoryId; `complete(Money, date, vendorId, categoryId, today)` rejects future date 422
  `expenseDate`; `isComplete()`), `DocumentDates` (issueDate, saleDate, dueDate, periodFrom,
  periodTo; ctor validates to ≥ from (`billingPeriod.to`) and due ≥ issue (`dueDate`)), `Buyer`
  (name, taxId, Address address = new Address(); `of(name, taxId, Address)` fields `buyer.name`,
  `buyer.taxId`; `isEmpty()`), `DocumentExtras` (documentNumber, DocumentDates dates,
  ?PaymentMethod, Address placeOfPurchase, Buyer buyer; `withDocumentNumber` (BoundedText 64),
  `withDates`, `withPaymentMethod`, `withPlaceOfPurchase`, `withBuyer`), `DocumentUpload`
  (documentId, ownerId, kind, idempotencyKey), `Document` aggregate (fields id, ownerId, kind,
  status INT, idempotencyKey, file StoredFile, details, extras, createdAt, updatedAt;
  `upload(DocumentUpload, StoredFile, now)`, `changeKind(kind, now)`,
  `completeDetails(ExpenseDetails, now)` (→ status Complete when complete), `reviseExtras(extras,
  now)`, `currencyForLines(): Currency` (throws DocumentCurrencyMissing 409), `touch(now)`,
  getters), `DocumentCurrencyMissing`, `IdempotencyKeyConflict` (409), `DocumentNotFound`,
  `DocumentRepository` port (`add(Document): bool` false on idempotency unique violation,
  `findOwned(id, owner)`, `lockOwned(id, owner)` (pessimistic write in tx),
  `findByIdempotencyKey(owner, key)`, `save`, `remove`).
- `src/Document/Domain/Lines/`: `UnitOfMeasure` (1..10, codes pcs kg g l ml kWh m3 h service
  other), `VatRate` (Standard23=1 '23', Reduced8=2, Reduced5=3, Zero=4 '0', Exempt=5 'zw',
  NotSubject=6 'np'), `Quantity` (`fromDecimal(dec, field)` → milli > 0; static `format(milli)`),
  `LineAmountBound::of(Quantity, unitPriceMinor)`, `ItemInput` (raw strings: description,
  quantity, ?unit, unitPrice, ?discount, lineTotal, ?vatRate, ?categoryId), `VatLineInput` (rate,
  net, vat, gross), `LineAmounts` (unitPriceMinor, discountMinor, lineTotalMinor), `DocumentItem`
  (id, position, description, quantityMilli, ?unit, LineAmounts amounts, ?vatRate, ?categoryId;
  `parse(id, position, ItemInput, Currency, field)`; discount/lineTotal ≤ bound else 422),
  `VatLine` (id, position, rate, net/vat/grossMinor; `parse(...)`), `DocumentLines` (`parse(list
  ItemInput, list VatLineInput, Currency, IdGenerator)` collects all violations, ≤ 200 items,
  ≤ 10 VAT lines, duplicate rate → `vatLines[i].rate`; `categoryIds()`),
  `DocumentLinesRepository` port (`replace(documentId, DocumentLines)`).

## 4. Changed files (cumulative)

- `backend/composer.json`, `backend/composer.lock`, `backend/deptrac.contexts.yaml`
- `backend/src/Shared/Domain/*`, `backend/src/Shared/Infrastructure/Http/{ApiError,
  ApiExceptionSubscriber, ApiProblem, JsonBody, JsonObject, SameOriginRequestSubscriber,
  ApiCacheControlSubscriber}.php`, `backend/src/Shared/Infrastructure/Persistence/Doctrine/{UuidBinaryType,
  TinyIntType}.php`
- `backend/src/Identity/Contract/CurrentUser.php`,
  `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php`
- `backend/src/Document/Domain/**` (all files listed in section 3 and handoff 03)

## 5. Important technical decisions (new in this session)

- **Foreign keys without ORM associations**: the domain entities hold ids as strings, so the
  FKs (`documents.vendor_id → vendors`, `documents.category_id → categories`,
  `categories.parent_id → categories`, `document_items.document_id → documents CASCADE`,
  `document_items.category_id → categories`, `document_vat_lines.document_id → documents CASCADE`)
  are added by an Infrastructure Doctrine listener on `ToolEvents::postGenerateSchemaTable`
  (e.g. `Document/Infrastructure/Persistence/Doctrine/DocumentForeignKeys`, one const map of FKs,
  with the architecture's names/ON DELETE). Schema-only rows `DocumentItemRow`/`VatLineRow` have
  plain fields (no associations) too. This keeps `doctrine:schema:validate` = migration.
- DBAL 4 comparator compares column declaration SQL, so custom types need no type comments.
- `cache_items`: Symfony's `DoctrineDbalCacheAdapterSchemaListener` should add it when the
  `cache.rate_limiter` pool uses `cache.adapter.doctrine_dbal`; verify it appears in
  `doctrine:migrations:diff`.
- doctrine.yaml has no naming strategy configured → give every column name explicitly in XML
  (e.g. `postal_code`, `amount_minor`, `created_at`). Embeddables: `file` StoredFile
  use-column-prefix=false; `details` ExpenseDetails prefix false; `extras` DocumentExtras prefix
  false containing `dates` DocumentDates (prefix false), `paymentMethod` (enum-type PaymentMethod,
  type tinyint, options unsigned + comment), `placeOfPurchase` Address (column-prefix `pos_`),
  `buyer` Buyer (column-prefix `buyer_`, its `address` Address use-column-prefix=false → buyer_street…).
  Vendor `address` Address prefix false. `Document.status` is type `tinyint` with NO enum-type.
- Upload idempotency: `DoctrineDocumentRepository::add` persists+flushes, catches
  `UniqueConstraintViolationException` → `ManagerRegistry::resetManager()` and returns false; the
  use case then deletes its own file and re-reads the winner (so get the EM from the registry per
  call in that adapter).
- Vendors and categories are inserted with DBAL `INSERT IGNORE`, then re-read (race-safe);
  change `CategoryRepository::add(Category): void` to return bool (false = existed) if useful.
- `TransactionRunner` port (Application) implemented with `EntityManager::wrapInTransaction`;
  `ReplaceDocumentLines`: tx { `lockOwned` → `currencyForLines` → `DocumentLines::parse` →
  `CategoryRepository::countVisible(categoryIds)` ≠ count → CategoryNotFound 404 →
  `DocumentLinesRepository::replace` (2 DELETE + ≤ 2 multi-row INSERT) → `touch` + save }.
- `DocumentLines::parse` might exceed PHPMD cyclomatic 8 — split the two loops into private
  helpers if PHPMD complains.

## 6. Known bugs

- `MediaType.php:26` useless cast (PHPStan) — fix first.

## 7. Next tasks (in order)

1. Fix MediaType cast; rerun phpstan on src.
2. Infrastructure persistence: XML mappings (Document + embeddables StoredFile, ExpenseDetails,
   DocumentExtras, DocumentDates, Buyer, Address; Vendor; Category; rows DocumentItemRow,
   VatLineRow), FK listener, `doctrine.yaml` (types `uuid_binary`, `tinyint`,
   `mapping_types: {tinyint: tinyint}`, mapping `Document` xml dir
   `%kernel.project_dir%/src/Document/Infrastructure/Persistence/Doctrine/mapping` prefix
   `App\Document`), repositories, `SymfonyUuidV7Generator`, `SystemClock`, `LocalFileStorage`,
   `DoctrineTransactionRunner`; `services.yaml` parameters (`app.documents_dir`,
   `when@test` `var/test-documents`, `app.business_timezone`, `app.file_delivery`) and exclusion
   of `src/*/Domain/` value objects; `framework.yaml` rate_limiter + `cache.rate_limiter` pool.
3. Migration via `docker compose run --rm backend bin/console doctrine:migrations:diff`, add
   description, comments, 56-category seed (taxonomy in handoff 02 section 5), `down()`,
   `isTransactional(): false`; run DatabaseSchemaTest.
4. Application use cases + controllers + routes + integration tests per slice (handoff 01 item 5),
   OpenAPI contract test, smoke script, Dockerfile ini, `composer cs:fix`, `composer qa`,
   migrate up/down/up record, be-changes.md.

## 8. Exact place where work was interrupted

Just ran the first PHPStan on `src` (1 error above) and was applying the MediaType fix when the
handoff was required. Next action: that one-line edit, then task 2.
