# HANDOFF-document-upload-be-implementer-03

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then section 5 of `HANDOFF-document-upload-be-implementer-01.md` (architecture
digest) and section 5 of `HANDOFF-document-upload-be-implementer-02.md` (existing backend facts).**
Do NOT re-read architecture.md / plan.md / matrix in full. Exact DB columns: architecture.md
lines 541–599; endpoints + JSON shapes: lines 450–540 (only re-read when writing that part).
Keep writing code; write the next handoff before 50 %.

## 1. Project goal

Implement the backend of `document-upload` in `backend/` (architecture.md, plan.md BE tasks
T-1..T-26, T-41, T-42, matrix BE rows), update `smoke/prod-smoke.sh` and if needed the
`docker-compose.e2e.yml` healthcheck, prove every BE matrix row with integration tests, make
`docker compose run --rm backend composer qa` exit 0, write `docs/features/document-upload/be-changes.md`
(frontmatter feature/stage be/status; sections Summary, Changed files, Tests, Static analysis,
Task coverage). Never commit.

## 2. Current implementation state

Shared kernel, Identity contract, deptrac registration and part of the Document domain are
written (not yet compiled/tested: no `composer qa`/tests run yet). Nothing for Document
Application/Infrastructure, mapping, migration, config, routes, tests yet.

## 3. Completed tasks

- `composer require symfony/uid:^7.3 symfony/rate-limiter:^7.3` done (uid v7.4.21, rate-limiter
  v7.4.24, polyfill-uuid; composer.json/lock updated). DBAL is 4.x (BinaryType returns string).
- deptrac.contexts.yaml: layers `Document`, `DocumentContract` + ruleset added.
- Shared kernel and Identity contract (below).
- Document domain: Money, Vendor, Category, BoundedText (below).

## 4. Changed files

- `backend/composer.json`, `backend/composer.lock` (new packages)
- `backend/deptrac.contexts.yaml` (Document context)
- `backend/src/Shared/Domain/`: `Violation` (field, message), `RejectionKind` enum (Invalid,
  NotFound, Conflict, TooLarge, UnsupportedType), `DomainRejection` (abstract \DomainException:
  `kind`, `reason`, message, `violations` list<Violation>), `ValidationFailed` (Invalid,
  'validation_failed', 'The request is invalid.'; `ValidationFailed::of(field, message)`),
  `ResourceNotFound` (abstract, NotFound, 'not_found', 'Not Found'), `UuidFormat`
  (`isValid(string)` lower-case canonical regex; `of(value, field)` → lower-cased or 422).
- `backend/src/Shared/Infrastructure/Http/`: `ApiError` (rewritten: optional `reason` with enum
  of all reasons, optional `violations[{field,message}]`, closed schema; `toArray()` omits absent
  keys, so old endpoints keep `{code,message}`), `ApiExceptionSubscriber` (rewritten:
  DomainRejection → status by kind 422/404/409/413/415 with reason+violations; `ApiProblem` →
  its status/reason/violations/headers; other HttpException → `{code,message}`; others → logged
  500), `ApiProblem` (HttpException with `reason`, `violations`, headers;
  `ApiProblem::invalid(field,msg)` 422), `JsonBody::of(Request): JsonObject` (256 KiB → 413
  payload_too_large; depth 16; not an object → 422 field `body`), `JsonObject` (typed reader:
  `has`, `path`, `string` (required), `optionalString`, `object` (?JsonObject), `objects(field,
  max)` list; wrong type → ValidationFailed with JSON path like `items[3].quantity`),
  `SameOriginRequestSubscriber` (REQUEST priority 16; non-GET/HEAD/OPTIONS under `/api/`:
  Sec-Fetch-Site ≠ same-origin or Origin ≠ scheme+host → 403 cross_origin_request),
  `ApiCacheControlSubscriber` (RESPONSE priority -1024, `/api/`: sets `Cache-Control` to the
  value of the controller-set header `X-App-Cache-Control` (const `HEADER`, removed) or
  `private, no-store`).
- `backend/src/Shared/Infrastructure/Persistence/Doctrine/`: `UuidBinaryType` (name
  `uuid_binary`, BINARY(16) fixed, PHP canonical string via Symfony Uid), `TinyIntType` (name
  `tinyint`, `TINYINT` + ` UNSIGNED` when column option unsigned, PHP int). NOT yet registered
  in doctrine.yaml.
- `backend/src/Identity/Contract/CurrentUser.php` (interface `id(): int`),
  `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php` (implements it +
  ResetInterface; e-mail from `Security::getUser()` → `SELECT id FROM users WHERE email = ?`,
  memoised; none → UnauthorizedHttpException).
- `backend/src/Document/Domain/BoundedText.php`: `optional(?string, max, field): ?string`
  (rejects invalid UTF-8 / `\p{Cc}\p{Cf}` → 422, collapses whitespace, trims, empty → null,
  length via mb_strlen), `required(string, max, field)`.
- `backend/src/Document/Domain/Money/Currency.php` (`DEFAULT='PLN'`, `MINOR_DIGITS` const map of
  ISO 4217 codes → digits — the single currency list, use it for GET /currencies;
  `Currency::of(code, field='currency')`; public `code`, `minorDigits`),
  `Money.php` (`MAX_MINOR`, `positive(decimal, Currency, field)` (> 0), `fromDecimal(decimal,
  Currency, field)` (≥ 0, regex `^(\d{1,13})(?:\.(\d{1,3}))?$`, digits ≤ currency, ≤ 12 digits
  minor), `ofMinor(int, Currency)`, static `format(int minor, int digits): string`,
  `toDecimal()`; public `minor`, `currency`).
- `backend/src/Document/Domain/Vendor/`: `Address` (readonly street/postalCode/city/country;
  `Address::of(street, postalCode, city, country, fieldPrefix)` validates 200/16/100 and
  `^[A-Z]{2}$`; `isEmpty()`; constructor public with nullable defaults → usable as Doctrine
  embeddable), `TaxId` (`optional(?string, field): ?TaxId`; strips spaces/dashes, upper-case,
  `PL` + 10 digits → digits; `^[A-Z0-9]{1,32}$`; 10 digits must pass NIP checksum; public `value`),
  `Vendor` entity (private readonly id, ownerId, name, nameKey, taxId, Address address,
  createdAt, untaxedNameKey = nameKey when taxId null; `Vendor::register(id, ownerId,
  VendorDraft, now)`; getters; static `nameKeyOf(name)` = mb_strtolower(BoundedText)),
  `VendorDraft` (name, ?TaxId, Address; `VendorDraft::of(name, ?taxId, Address)` fields
  `name`, `taxId`; `nameKey()`), `VendorRepository` port (`addOrFindExisting(Vendor):
  array{Vendor,bool created}`, `exists(id, ownerId): bool`), `VendorNotFound`.
- `backend/src/Document/Domain/Category/`: `Category` entity (TOP_LEVEL_SCOPE nil UUID; private
  readonly id, ?ownerId, ?parentId, name, createdAt, siblingScope = parentId ?? nil;
  `Category::own(id, ownerId, CategoryName, ?Category parent, now)` (parent must be top-level
  else 422 `parentId`); getters id/ownerId/parentId/name/isSystem/siblingScope/createdAt),
  `CategoryName::of(name)` (1–50 via BoundedText, field `name`), `CategoryNotFound`,
  `CategoryRepository` port (`findVisible(id, owner): ?Category`, `countVisible(list ids, owner):
  int`, `ownCount(owner)`, `findVisibleNamed(owner, siblingScope, name): ?Category`,
  `add(Category)`), `CategoryCatalog::existingOrNull(?Category sameName, int ownCount): ?Category`
  (system same name → 422 `name`; own same name → return it (200); ≥ 200 own → 422 `name`;
  else null = create).

## 5. Important technical decisions

- **PHPMD TooManyFields (15)** applies → Document must use Doctrine **embeddables** (readonly
  value objects, XML-mapped): `Document` fields: id, ownerId, kind (DocumentKind enum-type),
  status (plain **int**, so an unknown number loads/lists without error; API: `DocumentStatus::
  tryFrom` → string, unknown → `"unknown"`; OpenAPI `status` is a plain string, no enum),
  idempotencyKey, file (StoredFile, use-column-prefix false), details (ExpenseDetails, prefix
  false: amount_minor, currency, expense_date, vendor_id, category_id), extras (DocumentExtras,
  prefix false: document_number, dates (DocumentDates prefix false: issue_date, sale_date,
  due_date, period_from, period_to), payment_method (PaymentMethod enum-type, tinyint),
  placeOfPurchase (Address, column-prefix `pos_`), buyer (Buyer, column-prefix `buyer_`: name,
  tax_id, address (Address, use-column-prefix false → buyer_street …))), createdAt, updatedAt.
  Vendor's address: Address embeddable use-column-prefix false. Address mapping uses
  column `postal_code`.
- IDs are canonical strings in PHP; Doctrine type `uuid_binary`; enums with `enum-type` on
  `tinyint` columns (`options unsigned=true`, `comment`).
- Domain may not use Symfony (deptrac): UUID generation is the `IdGenerator` port
  (`Document/Domain/IdGenerator`, adapter `Infrastructure/Id/SymfonyUuidV7Generator`), `Clock`
  port (`now(): DateTimeImmutable`, `today()` in Europe/Warsaw).
- Domain refusals: subclasses of `Shared\Domain\DomainRejection` (planned:
  `IdempotencyKeyConflict` Conflict 'idempotency_key_conflict', `DocumentCurrencyMissing`
  Conflict 'document_currency_missing', `DocumentNotFound` extends ResourceNotFound). Category
  name/limit/depth errors are plain `ValidationFailed` (no extra classes).
- `cache_items`: Symfony's DoctrineDbalAdapter schema listener should add it to the ORM schema
  so `doctrine:migrations:diff` emits it; verify; otherwise create it in the migration and
  check `doctrine:schema:validate`.
- Paths with an id that is not a valid UUID → 404 (check with `UuidFormat::isValid` before
  querying; UuidBinaryType would otherwise throw → 500).

## 6. Known bugs

None known; nothing compiled yet. Run `docker compose run --rm backend composer phpstan` early.

## 7. Next tasks (in order)

1. Write the File domain (the Write calls were blocked by the handoff; content was ready):
   `Document/Domain/File/MediaType` (int enum Jpeg=1 Png=2 Pdf=3; `fromSignature(head)` via
   const SIGNATURES `"\xFF\xD8\xFF"`, `"\x89PNG\r\n\x1A\n"`, `'%PDF-'`, else throw
   `UnsupportedMediaType`; `extension()` jpg/png/pdf; `mimeType()`), `UnsupportedMediaType`
   (DomainRejection UnsupportedType 'unsupported_media_type' 'Upload a JPEG, PNG or PDF file.'),
   `FileTooLarge` (TooLarge 'file_too_large' 'The file is larger than 10 MB.'), `IncomingFile`
   (readonly sizeBytes, head, sha256 raw, ?clientName), `StoredFile` (readonly embeddable:
   storageKey, sizeBytes, MediaType mediaType, contentSha256, ?originalName; MAX_BYTES
   10_485_760; `accept(documentId, now, IncomingFile)`: > MAX → FileTooLarge, 0 → 422 `file`,
   type by signature, key `Y/m/<id>.<ext>`, display name = basename after `\`→`/`, strip
   `\p{Cc}\p{Cf}`, trim, `.`/`..`/empty → null, mb_substr 255), `FileStorage` port (`put(key,
   resource)`, `delete(key)`, `exists(key)`).
2. Document domain: `Document`, `DocumentKind`, `DocumentStatus`, `PaymentMethod`,
   `ExpenseDetails`, `DocumentDates`, `Buyer`, `DocumentExtras`, `DocumentRepository`,
   `DocumentNotFound`, `IdempotencyKeyConflict`, `DocumentCurrencyMissing`, `IdGenerator`,
   `Clock`; Lines (`DocumentLines`, `DocumentItem`, `VatLine`, `Quantity`, `UnitOfMeasure`,
   `VatRate`, `LineAmountBound`, `DocumentLinesRepository`) per handoff 01 digest.
3. Config: doctrine.yaml (types `uuid_binary`, `tinyint`; `mapping_types: {tinyint: tinyint}`;
   mapping `Document` xml dir `src/Document/Infrastructure/Persistence/Doctrine/mapping` prefix
   `App\Document`), XML mappings, schema-only row classes for `document_items` and
   `document_vat_lines`, services/parameters, framework rate_limiter, routes.
4. Migration via `docker compose run --rm backend bin/console doctrine:migrations:diff`, then add
   description, comments, 56-row category seed (fixed UUID v7 literals), `down()`,
   `isTransactional(): false`; run `DatabaseSchemaTest`.
5. Then handoff 01 "Next tasks" item 5 slices with integration tests, OpenAPI contract test
   extension, smoke script, Dockerfile ini, `composer cs:fix`, `composer qa`, migrate up/down/up
   record, be-changes.md.

## 8. Exact place where work was interrupted

About to create the File domain files (task 1 above); those Write calls were blocked and
nothing of `Document/Domain/File/` exists yet.
