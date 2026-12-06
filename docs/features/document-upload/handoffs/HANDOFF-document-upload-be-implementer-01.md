# HANDOFF-document-upload-be-implementer-01

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

## 1. Project goal

Implement the whole backend of `document-upload` in `backend/` per
`docs/features/document-upload/architecture.md` (959 lines), `plan.md` (BE tasks T-1..T-26,
T-41, T-42) and `correctness-matrix.md` (BE rows), plus `smoke/prod-smoke.sh` (T-24) and,
if an endpoint needs it, the backend healthcheck in `docker-compose.e2e.yml`. Prove every BE
matrix row with PHPUnit integration tests (`tests/Integration/<Context>/`, extending
`App\Tests\Integration\ApiTestCase`, no mocks of our code), make
`docker compose run --rm backend composer qa` exit 0, and write
`docs/features/document-upload/be-changes.md` (frontmatter `feature: document-upload`,
`stage: be`, `status: DONE|BLOCKED`; sections `## Summary`, `## Changed files`, `## Tests`,
`## Static analysis`, `## Task coverage`). Never commit.

## 2. Current implementation state

Nothing implemented yet. No file in `backend/`, `smoke/` or `docker-compose.e2e.yml` changed.
The first session spent its context reading the three artifacts in full (they are very large).
`backend/composer.json` was read: PHP >= 8.5, Symfony 7.3/7.4, Doctrine ORM 3.3, doctrine
migrations bundle, lexik JWT, zircote/swagger-php 5; dev: PHPUnit 12.5, PHPStan 2 (+strict,
symfony, doctrine, phpunit), PHPMD 3, php-cs-fixer, deptrac 4.7, systemsdk/phpcpd, browser-kit,
dama/doctrine-test-bundle, swagger-ui, opis/json-schema. Scripts: `qa` = psr4, cs, phpstan,
phpmd (src only), deptrac (deptrac.yaml + deptrac.contexts.yaml), cpd (`--min-lines=5
--min-tokens=50 src`), test.

The existing backend structure (src/, tests/, config/, migrations/) was NOT yet listed. Start by
`ls -R backend/src backend/tests backend/config backend/migrations` and read `ApiTestCase`,
an existing Identity controller + test, `OpenApiContractTest`, `DatabaseSchemaTest`,
`deptrac.contexts.yaml`, `config/packages/doctrine.yaml`, `config/services.yaml`,
`config/routes.yaml`, `ApiError`/`ApiExceptionSubscriber`, `ApiDefinition`, `backend/Dockerfile`,
`smoke/prod-smoke.sh`.

## 3. Completed tasks

None (only reading).

## 4. Changed files

Only this handoff file.

## 5. Important technical decisions (digest of architecture.md, so you need not re-read it all)

Context-saving advice: do NOT read architecture.md, plan.md and correctness-matrix.md in full
again (≈ 45% of the context). Use this digest and read only the line ranges named below.
Expect several handoffs; implement in vertical slices and write the handoff before 50%.

**Architecture.md line map**: backend components 92–256 (Document domain table 114–124,
use cases 139–165, infrastructure 167–196, contract 197–215, config 217–231, Identity 233–239,
Shared 241–255); data contracts 450–540 (fixed values 452–470, endpoints table 472–497,
JSON representations 499–539); database 541–599; hot paths/indexes 674–698; rate limits 727–736;
ADRs 750–932. plan.md BE tasks are lines 28–218. Matrix BE rows: correctness-matrix.md 15–152
(filter on `| BE |`).

**Contexts / deptrac**: new context `App\Document` (Domain, Application, Infrastructure,
Contract). `deptrac.contexts.yaml`: layers `Document` (`^App\\Document\\(?!Contract\\).*`),
`DocumentContract` (`^App\\Document\\Contract\\.*`); ruleset `Document: [DocumentContract,
IdentityContract, Shared]`, `DocumentContract: [Shared]` (copy the Identity entries; check
whether an `IdentityContract` layer exists, add it if not, as the architecture requires).
In `deptrac.yaml`: Contract and Domain depend on nothing; Application only on Domain, Contract,
PSR → transactions, ids, clock are ports. `doctrine.yaml`: mapping `Document` (xml,
`src/Document/Infrastructure/Persistence/Doctrine/mapping`, prefix `App\Document`); DBAL types
`uuid_binary` and `tinyint` (in `Shared\Infrastructure\Persistence\Doctrine\{UuidBinaryType,
TinyIntType}`), `mapping_types: { tinyint: tinyint }`.

**Identity**: add `App\Identity\Contract\CurrentUser` (interface `id(): int`) and
`App\Identity\Infrastructure\Security\SecurityCurrentUser` (user identifier = e-mail from
Security → `SELECT id FROM users WHERE email=?`, memoised; none → 401).

**Shared kernel additions**: `Shared\Domain\{Violation(field,message), ValidationFailed
(list<Violation>, → 422 reason validation_failed), ResourceNotFound (abstract, → 404 reason
not_found)}`; `Shared\Infrastructure\Http\{ApiProblem (status, reason, safe message, violations,
headers e.g. Retry-After), JsonBody (256 KiB limit → 413 payload_too_large, depth limit),
SameOriginRequestSubscriber (POST/PUT/PATCH/DELETE under /api: Sec-Fetch-Site present and not
same-origin, or Origin present and ≠ request origin → 403 cross_origin_request)}`; `ApiError`
gets optional `reason` and `violations[{field,message}]` (existing 401/404/405/500 shapes
unchanged); `ApiExceptionSubscriber` maps the above; `ApiDefinition` adds shared responses
409, 413, 415, 422, 429, 403.

**Domain (`Document/Domain/`, no Symfony/Doctrine)**:
- `Document\`: `Document` aggregate (id, ownerId, kind, status, file StoredFile, idempotencyKey,
  details ExpenseDetails, extras DocumentExtras, createdAt, updatedAt); `upload(...)` named
  ctor (status details_missing), `changeKind()`, `completeDetails(ExpenseDetails, today)`
  (rejects expense date > today), `updateExtras()`, `assertAcceptsLines()` (currency required →
  409 `document_currency_missing`), `touch()`, `refreshStatus()` only promotes to complete.
  `DocumentId`, `OwnerId` (int > 0), `DocumentKind` (receipt=1, invoice=2, bill=3),
  `DocumentStatus` (details_missing=1, complete=2; reserved 3 reading, 4 to_review),
  `IdempotencyKey` (UUID text), embeddables `ExpenseDetails` (amountMinor, currency,
  expenseDate, vendorId, categoryId, all nullable), `DocumentExtras` (documentNumber ≤ 64,
  `DocumentDates` issue/sale/due/periodFrom/periodTo with to ≥ from and due ≥ issue,
  `PaymentMethod` cash=1 card=2 transfer=3 other=4, placeOfPurchase `Address`, `Buyer`
  name ≤ 200/taxId/address), `DocumentRepository` port, `DocumentNotFound`,
  `DocumentCurrencyMissing`.
- `File\`: `StoredFile` (storage key, size, media type, sha256, display name sanitised:
  basename, no control chars, ≤ 255), `StorageKey` (`yyyy/mm/<document-uuid>.<ext>`),
  `MediaType` (jpeg=1, png=2, pdf=3; `fromSignature(head)`: JPEG FF D8 FF, PNG 89 50 4E 47 0D
  0A 1A 0A, PDF 25 50 44 46 2D; `extension()`, `mimeType()`), `FileStorage` port,
  `FileTooLarge` (MAX_BYTES = 10_485_760), `UnsupportedMediaType`.
- `Money\`: `Money` (minor int + Currency, `fromDecimal(string, Currency)`, `toDecimal()`;
  > 0, ≤ 999_999_999_999 minor; regex `^\d{1,13}(\.\d{1,3})?$`; fraction digits ≤ currency's;
  no float), `Currency`, `Iso4217` (single code → minor digits map; JPY 0, PLN/EUR 2, KWD/BHD 3).
- `Lines\`: `DocumentLines` (≤ 200 items, ≤ 10 VAT lines, one VAT line per rate),
  `DocumentItem` (description 1–200, Quantity, ?UnitOfMeasure, unitPrice, discount default 0,
  lineTotal, ?VatRate, ?categoryId), `VatLine` (rate, net, vat, gross ≥ 0), `Quantity` (milli
  int > 0, ≤ 3 digits, ≤ 999_999_999_999 milli), `UnitOfMeasure` (pcs=1 kg=2 g=3 l=4 ml=5 kwh=6
  m3=7 h=8 service=9 other=10, `apiValue()` "kWh" case-sensitive), `VatRate` (pl_23=1 pl_8=2
  pl_5=3 pl_0=4 exempt=5 not_subject=6; apiValue "23","8","5","0","zw","np"),
  `LineAmountBound::of(Quantity, unitPriceMinor)`: whole = intdiv(q,1000), frac = q % 1000,
  bound = whole*p + intdiv(frac*p + 500, 1000), saturate at Money max if p > intdiv(MAX, whole).
  Check 0 ≤ discount ≤ bound, 0 ≤ lineTotal ≤ bound; no equality check; totals not forced.
- `Vendor\`: `Vendor`, `VendorId`, `VendorName` (1–200, `key()` = trimmed, collapsed spaces,
  mb_strtolower), `TaxId::fromInput()` (strip `PL`, dashes, spaces; 10 digits ⇒ NIP checksum
  weights 6,5,7,2,3,4,5,6,7 mod 11; else free text ≤ 32), `Address` (street ≤ 200, postalCode
  ≤ 16, city ≤ 100, country `^[A-Z]{2}$`), `VendorRepository`, `VendorNotFound`.
- `Category\`: `Category` (id, ownerId null=system, parentId null=top, name, siblingScope =
  parent id or nil UUID `CategoryId::TOP_LEVEL_SCOPE`), `CategoryName` (1–50, trimmed, spaces
  collapsed, no control chars), `CategoryCatalog::createOwn(OwnerId, CategoryName, ?Category
  parent, int ownCount, ?Category sameNameSibling)` → existing own (200) / `CategoryNameTaken`
  (422 `name`, if sibling is system) / `CategoryTooDeep` (422 `parentId`) /
  `CategoryLimitReached` (422, 200 own max) / new; `CategoryScope`; `CategoryRepository`
  (`getAccessible`, `ownCount`, `findInScope`, `insertIgnore`, `scopeOf`), `CategoryNotFound`.
- root: `IdGenerator` port (`next(): string` UUID v7), `Clock` port (`today()` Europe/Warsaw).

**Application**: use cases `UploadDocument` (find by (owner,key) → same sha256 ⇒ replay 200
`Idempotent-Replayed: true`, else 409 `idempotency_key_conflict`; MediaType from first 8 bytes
→ 415; size → 413; IdGenerator; FileStorage::put; INSERT; on unique violation delete own file
and re-read winner; other DB error → delete file → 500), `UpdateDocument` (merge-patch kind +
extras), `CompleteDocumentDetails` (tx; vendor owned, category accessible either level, else
404), `ReplaceDocumentLines` (tx; SELECT … FOR UPDATE; categories IN check; delete + one
multi-row insert per table; touch), `DeleteDocument` (row delete commits first, then file;
failure logged), `FindOrCreateVendor` (INSERT IGNORE on uniq keys, then select),
`CreateCategory`, `SweepOrphanedFiles`. Ports: `TransactionRunner`, `IncomingFile` (size, head,
sha256, stream, clientName), `DocumentLinesRepository`, read ports `DocumentListQuery`
(`page(owner, ?status, ?afterId, limit)`, `countByStatus(owner, status, cap 10000)`),
`DocumentDetailQuery`, `VendorSearch`, `CategoryList` (≤ 256 rows, one query). Log events
(ids/outcome only, never PII): `document.uploaded|upload_replayed|upload_conflict|
upload_rejected|details_completed|updated|lines_replaced|deleted|file_delete_failed`,
`vendor.resolved`, `category.resolved`, `documents.orphans_swept`.

**Infrastructure**: invokable `#[AsController]` controllers with OpenAPI attributes, routes in
`config/routes.yaml` with `{id}` requirement `[0-9a-f-]{36}`: UploadDocument, ListDocuments,
ShowDocumentsSummary, ShowDocument, UpdateDocument, PutDocumentDetails, PutDocumentLines,
ShowDocumentFile, DeleteDocument, ListCategories, CreateCategory, ListVendors, CreateVendor,
ListCurrencies. Helpers `DocumentPresenter`, `DocumentListPresenter`, `DocumentInputMapper`,
`ListCursor` (base64url of `{"v":1,"id":"<uuid>","s":<status int|null>}`; mismatch/undecodable
→ 422 `cursor`; vendors `{"v":1,"k":"<name_key>","id":"<uuid>"}`), `SymfonyIncomingFile`,
`FileResponseFactory` (`app.file_delivery`: `x_accel` in prod and test → empty 200 +
`X-Accel-Redirect: /_documents/<key>`; `stream` in dev → BinaryFileResponse; headers
Content-Type, Content-Disposition via `HeaderUtils::makeDisposition` with ASCII fallback else
`document.<ext>`, `X-Content-Type-Options: nosniff`, CSP images `default-src 'none'; img-src
'self'; frame-ancestors 'none'; sandbox`, PDF `default-src 'none'; frame-ancestors 'none'`,
`Cache-Control: private, no-store`). Doctrine XML mappings for Document (+ embeddables),
Vendor, Category; schema-only rows `DocumentItemRow`, `VatLineRow`; DBAL queries
`DbalDocumentLinesRepository`, `DbalDocumentListQuery`, `DbalDocumentDetailQuery`,
`DbalVendorSearch`, `DbalCategoryList`, `DoctrineTransactionRunner`. `Storage/LocalFileStorage`
on `%app.documents_dir%` (`.part` + fsync + rename; realpath prefix guard).
`Id/SymfonyUuidV7Generator`, `Clock/SystemClock`. `RateLimit/DocumentRateLimits`
(upload_user token bucket 200 refill 120/min; upload_ip 1000 refill 600/min; file_user sliding
600/min; catalog_create_user sliding 60/min; 429 `rate_limited` + Retry-After; storage pool
`cache.rate_limiter` on `cache.adapter.doctrine_dbal`, table `cache_items`).
`Cli/SweepOrphanedFilesCommand` `app:documents:sweep-orphans [--month=YYYY-MM]... [--limit=500]`.
`Contract/` `ExpenseQuery` (page, documentTotals, itemTotals with `COALESCE(item.category_id,
document.category_id)`), `ExpensePage`, `ExpenseView`, `CurrencyTotal`; implemented by
`Infrastructure/Contract/DbalExpenseQuery`; only status complete.

**Config**: `app.documents_dir: '%kernel.project_dir%/var/documents'`, `when@test`:
`var/test-documents` cleaned by `ApiTestCase` after each test; `app.business_timezone:
Europe/Warsaw`; `app.file_delivery: x_accel` (prod, test), `stream` (dev). Dockerfile (both
stages) `conf.d/zz-uploads.ini`: `upload_max_filesize = 10M`, `post_max_size = 11M`,
`max_file_uploads = 2`; prod `mkdir -p var/documents && chown www-data:www-data var/documents`.
New packages (via `composer require`): `symfony/uid`, `symfony/rate-limiter` (plus
`symfony/lock` only if the limiter needs it). Backend answers `CONTENT_LENGTH` > limit with
empty `$_FILES` as JSON 413.

**Endpoints** (all `/api`, cookie): `POST /documents` (multipart `file`, `kind` default
receipt, header `Idempotency-Key` UUID required; 201 + Location; replay 200; errors 401 403 409
413 415 422 429), `GET /documents?status&limit(25, max 100)&cursor` → `{items, nextCursor}`,
`GET /documents/summary` → `{draftCount, draftCountCapped}` (cap 10 000), `GET/PATCH/DELETE
/documents/{id}`, `PUT /documents/{id}/details` `{amount, currency? = PLN, expenseDate,
vendorId, categoryId}`, `PUT /documents/{id}/lines` `{items[], vatLines[]}`,
`GET /documents/{id}/file?disposition=inline|attachment`, `GET/POST /categories` (POST 201
new / 200 existing), `GET /vendors?q&limit(10, max 20)&cursor`, `POST /vendors` (201 / 200),
`GET /currencies` (`Cache-Control: private, max-age=86400`). JSON shapes: architecture.md
499–528.

**Database** (one reversible migration; architecture.md 541–599 has every column): tables
`categories` (with `sibling_scope`, seed 56 rows: 18 top-level then 38 subcategories with fixed
UUID v7 literals; names from research.md section "System taxonomy"), `vendors`, `documents`,
`document_items`, `document_vat_lines`, `cache_items`; index names as listed there.

## 6. Known bugs

None (no code yet).

## 7. Next tasks (in order)

1. Inspect the existing backend (list in section 2), research.md "System taxonomy" (Grep for it).
2. `composer require symfony/uid symfony/rate-limiter` via `docker compose run --rm backend`.
3. Shared kernel + Identity contract (T-5, T-6), deptrac/doctrine registration.
4. Domain (T-1, T-2, T-42), persistence + migration with seed (T-3, T-41), storage (T-4).
5. Upload + idempotency (T-7, T-8, T-21), list/summary/detail (T-9), categories (T-11),
   vendors (T-12), details (T-10), extras (T-13), lines (T-14), file (T-15), delete (T-16),
   CSRF (T-17), contract (T-18), rate limits (T-19), status extensibility (T-25),
   OpenAPI (T-20), logging (T-22), scale tests (T-23), smoke (T-24), qa + be-changes.md (T-26).
   Write integration tests per slice; run `docker compose run --rm backend composer test`.
6. Run migrate up/down/up with a user, a document and an item (record output for T-3/T-41).

## 8. Exact place where work was interrupted

After reading architecture.md, plan.md, correctness-matrix.md and composer.json; the next step
was the first command `ls -R backend/src backend/tests backend/config backend/migrations`
(not run). No code was written.
