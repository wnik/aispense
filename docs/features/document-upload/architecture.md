---
feature: document-upload
stage: architecture
status: DONE
---

# Architecture: document-upload

Inputs: `research.md` (FR-1..FR-47, NFR-1..NFR-39, human decisions Q-1..Q-13), `plan.md`
(T-1..T-43), `correctness-matrix.md`, `README.md`, the repository as of commit `19ff942`.
This revision adds the human's decisions after the previous architecture review: a two-level
category hierarchy with a seeded taxonomy of 56 system categories (FR-35, FR-45, FR-47, NFR-39),
an optional discount per line item with the line total stored as printed (FR-46, Q-12 (b)) and
the unit of measure as a closed `TINYINT` enum (FR-46). Everything else (ids, money, storage,
keyset pagination, scale rules) is unchanged from the reviewed version.

## Overview

One new backend bounded context, **Document**, owns documents, their files, vendors, categories,
line items and VAT lines. Identity gains a small **Contract** so Document learns the signed-in
user's id without touching Identity's tables. The frontend gains four business modules:
`uploads` (background queue and panel), `documents` (list, detail, forms, delete),
`categories` and `vendors` (pickers used by the forms). nginx keeps streaming bodies to PHP-FPM
and now also serves stored files from the shared folder after the backend's access check.

```
browser ──HTTPS──► nginx (frontend service; prod)          Vite dev server (dev, e2e)
  │                 ├─ /            SPA (hashed assets)      └─ proxy /api → backend:8000
  │                 ├─ /api/        FastCGI → PHP-FPM replicas (client_max_body_size 11m)
  │                 └─ /_documents/ internal; alias /app/var/documents/ (read-only mount)
  │
  ▼
frontend/src/
  app/            routing (DOCUMENTS_PATH), APP_PAGES nav, AppLayout (+ UploadPanel slot),
                  pages/DocumentsPage (composes uploads + documents), store, rootSaga
  features/
    users/        (existing) session, sessionEnded
    uploads/      NEW  file selection, per-file checks, saga worker pool, retries, panel
    documents/    NEW  list (keyset, filter, count), detail, details/optional/lines forms, delete
    categories/   NEW  two-level tree (system + own), create own, searchable CategoryPicker
    vendors/      NEW  debounced search, find-or-create, VendorPicker
  shared/
    api/          client (axios), apiFailure (+ validation, tooLarge, rateLimited, isRetryable)
    ui/           + FileDropZone, ProgressBar, Select, ComboBox, DateField, Switch, ModalDialog,
                    StatusBadge, LiveRegion, VirtualList, ReorderableList

backend/src/
  Shared/         kernel: + Domain/{Violation,ValidationFailed,ResourceNotFound},
                  Infrastructure/Http/{ApiProblem,JsonBody,SameOriginRequestSubscriber},
                  Infrastructure/Persistence/Doctrine/{UuidBinaryType,TinyIntType}
  Identity/       + Contract/CurrentUser, Infrastructure/Security/SecurityCurrentUser
  Document/       NEW
    Domain/         Document aggregate, Money/Currency, Vendor, Category (two levels), lines
                    (items with unit, discount, VAT rate), ports
    Application/    use cases (upload, details, data, lines, delete, vendor, category), query ports
    Infrastructure/ Http controllers, Doctrine/DBAL adapters, LocalFileStorage, rate limits, CLI
    Contract/       ExpenseQuery (complete documents only; filter and sums by a category,
                    a top-level category including its subcategories) for expense-insights

MySQL 8.4                     users (Identity) | documents, vendors, categories, document_items,
                              document_vat_lines (Document) | cache_items (rate-limit store)
/app/var/documents            = host DOCUMENTS_DIR (./storage/documents); rw on backend,
                                ro on nginx; yyyy/mm/<document-uuid>.<jpg|png|pdf>
```

## Architecture diagram

`README.md` diagram updated (between the markers, with `Edit`):

- **Added** frontend nodes `src/features/uploads` (background queue and progress panel),
  `src/features/documents` (Documents page with status, filter, forms), and one node for
  `src/features/categories` + `src/features/vendors` (pickers) (NFR-25, FR-5..FR-23).
- **Added** backend context `Document` (documents with status, vendors, two-level categories,
  items, VAT lines; storage port) and its `Contract: ExpenseQuery` (FR-25, sums by a category
  including its subcategories, NFR-39), drawn with a dotted "implements" edge; the new node
  `Identity Contract: CurrentUser` (dotted "implements" from Identity) and the edge
  `Document → Identity Contract` (FR-24, NFR-1); `Document → Shared kernel` and `Document → MySQL`.
- **Added** frontend edges through public APIs: `app → uploads`, `app → documents`,
  `uploads → documents`, `documents → categories + vendors`, and each module → `src/shared`
  (ADR-17).
- **Added** data store "Shared documents folder `/app/var/documents`" with a write edge from
  the Document context's filesystem adapter and a read edge from nginx's internal location
  (FR-26, FR-27, FR-43).
- **Changed** the proxy label: nginx now streams uploads up to 11 MB to PHP-FPM and serves files
  by `X-Accel-Redirect`; the MySQL label lists the new tables and the rate-limit store (FR-44).
- **Changed** `src/app` label (Documents route and the persistent upload panel slot).
- Kept: the user, developer/Swagger, users module, shared FE, Identity, Shared kernel.
- The category hierarchy, item discount and unit enum are inside the Document context and the
  categories module, so they change node labels only, not the node set (the diagram stays at
  container and module level).

## Backend components

### Context map

| From | To | Through | Why |
|---|---|---|---|
| Document | Identity | `App\Identity\Contract\CurrentUser` (interface, `id(): int`) | owner of every request comes from the authenticated identity (FR-24, NFR-7) |
| Document | Shared | `Shared\Domain` carriers, `Shared\Infrastructure` HTTP/OpenAPI/Doctrine types | no business rules in Shared |
| Identity | Shared | unchanged | |
| expense-insights, chat (later) | Document | `App\Document\Contract\ExpenseQuery` | complete documents only; filter and sum by a category with its subcategories (FR-25, NFR-39) |

No integration events in this run. The `document-ocr` feature will add a `DocumentUploaded`
message dispatched by `UploadDocument` (see ADR-15); nothing for it is built now (T-25).

`deptrac.contexts.yaml`: add layers `Document` (`^App\\Document\\(?!Contract\\).*`) and
`DocumentContract` (`^App\\Document\\Contract\\.*`); ruleset `Document: [DocumentContract,
IdentityContract, Shared]`, `DocumentContract: [Shared]`. Identity is unchanged in the ruleset.
Note from `deptrac.yaml`: `Contract` and `Domain` depend on nothing, `Application` may use only
Domain, Contract and PSR; therefore transactions, ids and clocks are ports (below).

### Document context (`backend/src/Document/`) — new

**Domain (`Document/Domain/`)** — plain PHP, no Symfony/Doctrine (NFR-1, NFR-2):

| Sub-namespace | Classes | Invariants enforced here |
|---|---|---|
| `Document\` | `Document` (aggregate root), `DocumentId`, `OwnerId` (int > 0), `DocumentKind` (int enum receipt=1, invoice=2, bill=3), `DocumentStatus` (int enum details_missing=1, complete=2), `IdempotencyKey` (UUID text), `ExpenseDetails` (embeddable), `DocumentExtras` (embeddable), `DocumentDates` (embeddable), `Buyer` (embeddable), `PaymentMethod` (int enum cash=1, card=2, transfer=3, other=4), `DocumentRepository` (port), `DocumentNotFound`, `DocumentCurrencyMissing` | status `complete` ⇔ all five details set and valid; status never comes from input; `completeDetails()` sets all five at once (FR-13, FR-14); kind changeable any time (FR-16); billing period `to ≥ from`, `dueDate ≥ issueDate` when both given (FR-39); lines accepted only when a currency is set (FR-34) |
| `File\` | `StoredFile` (embeddable: storage key, size, media type, sha256, display name), `StorageKey`, `MediaType` (enum jpeg/png/pdf with `fromSignature(string $head): ?self`, `extension()`, `mimeType()`), `FileStorage` (port), `FileTooLarge`, `UnsupportedMediaType` | `MAX_BYTES = 10_485_760` (one owner of "10 MB", FR-2); content decided by magic bytes, never by name or declared type (FR-3); storage key generated from the document id and the detected type only (NFR-8); display name sanitised (basename, no control chars, ≤ 255) |
| `Money\` | `Money` (minor int + `Currency`; `fromDecimal(string, Currency)`, `toDecimal(): string`), `Currency` (code + minor digits), `Iso4217` (the single code → minor-digits map, ISO 4217 list as of 2026) | amount > 0, ≤ `999_999_999_999` minor units (< 2^53, safe in JS and BIGINT), fraction digits ≤ the currency's (JPY 0, PLN 2, KWD 3); no float: parsing is string/int only (NFR-19) |
| `Lines\` | `DocumentLines` (items + VAT lines, validated together), `DocumentItem`, `VatLine`, `Quantity` (milli int, > 0, ≤ 3 digits, ≤ 999 999 999 999 milli), `UnitOfMeasure` (int enum pcs=1, kg=2, g=3, l=4, ml=5, kwh=6, m3=7, h=8, service=9, other=10; `apiValue()` "pcs","kg","g","l","ml","kWh","m3","h","service","other"), `LineAmountBound` (`of(Quantity, int $unitPriceMinor): int`), `VatRate` (int enum pl_23=1, pl_8=2, pl_5=3, pl_0=4, exempt=5, not_subject=6; `apiValue()` "23","8","5","0","zw","np"; `basisPoints(): ?int`) | ≤ 200 items, ≤ 10 VAT lines, one VAT line per rate; description 1–200; unit and VAT rate from their closed sets or null; unit price, line total, net, VAT, gross ≥ 0 in the document currency; discount absent ⇒ 0; `0 ≤ discount ≤ bound` and `0 ≤ lineTotal ≤ bound` where `bound = LineAmountBound::of(quantity, unitPrice)` = round half up of quantity × unit price, integer only: `whole = intdiv(q, 1000)`, `frac = q % 1000`, `bound = whole × p + intdiv(frac × p + 500, 1000)`, saturated at the `Money` maximum before the multiplication can overflow (`p > intdiv(MAX, whole)`); no equality check of line total against quantity × price − discount (FR-46, Q-12 (b), NFR-19); totals not forced to add up (FR-31, FR-42); no session/form assumption (FR-33) |
| `Vendor\` | `Vendor` (entity), `VendorId`, `VendorName` (1–200, `key()` = trimmed, collapsed spaces, `mb_strtolower`), `TaxId` (`fromInput()`: strips `PL` and dashes/spaces; 10 digits ⇒ NIP checksum weights 6,5,7,2,3,4,5,6,7 mod 11; otherwise free text ≤ 32), `Address` (street ≤ 200, postal code ≤ 16, city ≤ 100, country ISO 3166-1 alpha-2 pattern), `VendorRepository` (port), `VendorNotFound` | FR-36, FR-37, FR-41 (buyer reuses `TaxId` and `Address`) |
| `Category\` | `Category` (entity: id, `ownerId` null = system, `parentId` null = top-level, `name`, `siblingScope`), `CategoryId` (with `TOP_LEVEL_SCOPE` = the nil UUID), `CategoryName` (1–50, trimmed, inner spaces collapsed, no control characters), `CategoryCatalog` (domain service: `createOwn(OwnerId, CategoryName, ?Category $parent, int $ownCount, ?Category $sameNameSibling)`), `CategoryScope` (value object: a category id plus the ids of its subcategories; built by `CategoryRepository::scopeOf()`), `CategoryRepository` (port), `CategoryNotFound`, `CategoryLimitReached`, `CategoryTooDeep`, `CategoryNameTaken` | exactly two levels: `Category::subcategoryOf(parent)` rejects a parent whose `parentId` is set (`CategoryTooDeep`, 422 `parentId`); the parent must be visible (system or own) else `CategoryNotFound` (404, NFR-7); `siblingScope` = parent id or `TOP_LEVEL_SCOPE`, the level in which a name is unique; a name equal to a visible system category in the same scope ⇒ `CategoryNameTaken` (422 `name`, Q-13 (a)); the same own name in the same scope ⇒ the existing own category (idempotent, NFR-17); system categories immutable (no mutator exists) and categories are never moved, so depth cannot change after creation; ≤ 200 own categories per owner (NFR-12); FR-35 |
| root | `IdGenerator` (port: `next(): string` canonical UUID v7), `Clock` (port: `today(): DateTimeImmutable` in the business time zone) | ids generated before persistence (NFR-15) |

`Document` holds ten fields: id, ownerId, kind, status, file (`StoredFile`), idempotencyKey,
details (`ExpenseDetails`: nullable amountMinor, currency, expenseDate, vendorId, categoryId),
extras (`DocumentExtras`: document number ≤ 64, `DocumentDates`, payment method, place of
purchase `Address`, `Buyer`), createdAt, updatedAt. Methods: `upload(...)` (named constructor,
status details_missing), `changeKind()`, `completeDetails(ExpenseDetails $complete, DateTimeImmutable $today)`
(rejects an expense date after `today`), `updateExtras(DocumentExtras)`, `assertAcceptsLines()`,
`touch()`. Future statuses: `refreshStatus()` sets `complete` when details are complete and
otherwise leaves the current non-complete status untouched, so a later `reading`/`to_review`
value needs no change here (NFR-38, T-25).

Domain errors extend `Shared\Domain\ValidationFailed` (field violations, 422) or
`Shared\Domain\ResourceNotFound` (404).

**Application (`Document/Application/`)** — one use case class per write, plain command DTOs in,
results out; PSR logger only:

| Use case | Steps | Transaction | Idempotency |
|---|---|---|---|
| `UploadDocument` | find by (owner, key) → replay or conflict; detect `MediaType` from the first 8 bytes; size check; `IdGenerator`; `FileStorage::put()`; insert row; on unique violation of the key delete own file and re-read the winner | file first (outside), then one INSERT; on DB failure the file is deleted (compensation) | unique `(owner_id, idempotency_key)`; replay with the same sha256 → the original document; different sha256 → `IdempotencyKeyConflict` (FR-12, NFR-17) |
| `UpdateDocument` | load owned; `changeKind` and/or `updateExtras` (merge-patch semantics) | one UPDATE | same body ⇒ same state |
| `CompleteDocumentDetails` | load owned; `VendorRepository::getOwned`, `CategoryRepository::getAccessible` (either level; 404 otherwise); `completeDetails` | one transaction, one UPDATE | same body ⇒ same state |
| `ReplaceDocumentLines` | lock owned document (`SELECT … FOR UPDATE`); `assertAcceptsLines`; check all item categories accessible in one `IN` query; `DocumentLinesRepository::replace()` (delete + one multi-row insert per table); `touch()` | one transaction | full replacement: same body ⇒ same content (item ids are regenerated; they are only row keys) |
| `DeleteDocument` | load owned; delete row (items and VAT lines cascade); then `FileStorage::delete()`; a failed file delete is logged and left to the sweeper | DB delete commits first; file after | repeat ⇒ 404, nothing else changes |
| `FindOrCreateVendor` | normalise; `VendorRepository::findOrCreate()` (insert-ignore on the unique keys, then select) | single statement pair | same input ⇒ same vendor |
| `CreateCategory` | parent (if given) by `getAccessible` (404 otherwise); `CategoryRepository::ownCount(owner)`; `findInScope(owner, siblingScope, name)` (system or own, column collation); `CategoryCatalog::createOwn(...)` ⇒ existing own, `CategoryNameTaken`, `CategoryTooDeep`, `CategoryLimitReached` or a new `Category`; `insertIgnore` on `uniq_categories_owner_scope_name`, then select the winner | no transaction (single-row insert; the unique index settles races) | same parent + name ⇒ same category (201 first, 200 after) (NFR-17) |
| `SweepOrphanedFiles` | list ≤ 500 storage keys older than 1 h in the given month folders; `DocumentRepository::existingIds()` one `IN` query; delete unreferenced files and stale `.part` files | none | re-runnable |

Application ports: `TransactionRunner` (`run(callable)`), `IncomingFile` (`size()`, `head(int)`,
`sha256()`, `stream()` resource, `clientName(): ?string`), `DocumentLinesRepository`,
read ports `DocumentListQuery` (`page(OwnerId, ?DocumentStatus, ?DocumentId $after, int $limit)`,
`countByStatus(OwnerId, DocumentStatus, int $cap)`), `DocumentDetailQuery` (`get(OwnerId, DocumentId)`),
`VendorSearch` (`search(OwnerId, string $prefix, ?cursor, int $limit)`), `CategoryList`
(`accessible(OwnerId)`: system + own rows with `parentId`, ≤ 256 rows, one query). Reads return plain readonly DTOs (CQRS-lite: queries bypass the
aggregate, writes go through it).

Logging (NFR-11): `document.uploaded|upload_replayed|upload_conflict|upload_rejected|details_completed|updated|lines_replaced|deleted|file_delete_failed`,
`vendor.resolved`, `category.resolved`, `documents.orphans_swept`; context only
`documentId`, `ownerId` (internal numeric), `outcome`, `reason`, `sizeBytes`, `mediaType`,
`itemCount`, `durationMs`. Never names, tax ids, addresses, amounts, file names, keys, e-mails;
exceptions carry fixed messages.

**Infrastructure (`Document/Infrastructure/`)**:

- `Http/` — invokable `#[AsController]` classes with OpenAPI attributes, routes in
  `config/routes.yaml` with `{id}` requirement `[0-9a-f-]{36}` so `/api/documents/summary` matches first:
  `UploadDocumentController`, `ListDocumentsController`, `ShowDocumentsSummaryController`,
  `ShowDocumentController`, `UpdateDocumentController`, `PutDocumentDetailsController`,
  `PutDocumentLinesController`, `ShowDocumentFileController`, `DeleteDocumentController`,
  `ListCategoriesController`, `CreateCategoryController`, `ListVendorsController`,
  `CreateVendorController`, `ListCurrenciesController`. Helpers: `DocumentPresenter` and
  `DocumentListPresenter` (JSON, decimal strings via `Money::toDecimal`), `DocumentInputMapper`
  (JSON → commands, collecting all violations), `ListCursor` (opaque codec), `SymfonyIncomingFile`
  (wraps `UploadedFile`, maps `UPLOAD_ERR_INI_SIZE`/`FORM_SIZE` to `FileTooLarge`),
  `FileResponseFactory` (mode `x_accel` or `stream`, ADR-7).
- `Persistence/Doctrine/` — XML mappings for `Document` (with the four embeddables), `Vendor`,
  `Category`; schema-only mapped rows `DocumentItemRow`, `VatLineRow` (ADR-10);
  `DoctrineDocumentRepository`, `DoctrineVendorRepository`, `DoctrineCategoryRepository`,
  `DbalDocumentLinesRepository`, `DbalDocumentListQuery`, `DbalDocumentDetailQuery`,
  `DbalVendorSearch`, `DbalCategoryList`, `DoctrineTransactionRunner`. Enum columns use
  `enumType` on the `tinyint` type (ADR-3).
- `Storage/LocalFileStorage` — implements `FileStorage` on `%app.documents_dir%`: `put()` copies
  the source stream with `stream_copy_to_stream` in 8 KiB chunks to `<key>.part`, `fsync`, then
  `rename()` to `<key>` (atomic, so nginx never serves a partial file); `delete()`; `path()` never
  leaves the root (keys are server-generated; a `realpath` prefix check guards anyway).
- `Id/SymfonyUuidV7Generator` (new dependency `symfony/uid`), `Clock/SystemClock`
  (`%app.business_timezone%` = `Europe/Warsaw`).
- `RateLimit/DocumentRateLimits` — Symfony RateLimiter factories (ADR-12); throws `ApiProblem`
  429 `rate_limited` with `Retry-After`.
- `Cli/SweepOrphanedFilesCommand` — `app:documents:sweep-orphans [--month=YYYY-MM]... [--limit=500]`.
- `Contract/DbalExpenseQuery` — implements `Contract\ExpenseQuery`.

**Contract (`Document/Contract/`)** (FR-25, NFR-39), plain PHP types only:

- `ExpenseQuery::page(int $ownerId, ?string $categoryId, ?string $afterDocumentId, int $limit): ExpensePage`;
  `ExpensePage { list<ExpenseView> items; ?string nextAfter }`; `ExpenseView { documentId, expenseDate (Y-m-d),
  amountMinor int, currency, categoryId, categoryName, parentCategoryId, parentCategoryName, vendorId, vendorName }`.
- `ExpenseQuery::documentTotals(int $ownerId, string $categoryId): list<CurrencyTotal>` — sum of
  complete documents whose main category is in the scope.
- `ExpenseQuery::itemTotals(int $ownerId, string $categoryId): list<CurrencyTotal>` — sum of the
  line totals of items of complete documents whose effective category
  (`COALESCE(item.category_id, document.category_id)`) is in the scope.
- `CurrencyTotal { currency, amountMinor int }` (one per currency; never mixed).
- Scope resolution: `$categoryId` must be visible to the owner (else empty result); a top-level
  id expands to itself plus its subcategories by one query on `categories`
  (`WHERE id = ? OR parent_id = ?`, PK + `idx_categories_parent_id`, ≤ 1 + 200 + 38 ids), then
  `category_id IN (…)` — no recursion, because the depth is exactly two (NFR-39). The same
  `CategoryRepository::scopeOf()` serves the contract and nothing else, so the "top-level includes
  its subcategories" rule has one owner.
- Only status `complete`. Served by `idx_documents_owner_status_id` (page without category) and
  `idx_documents_category_owner_status` (page and sums with a category). No endpoint uses it in this run.

**Configuration**

- `services.yaml`: `app.documents_dir: '%kernel.project_dir%/var/documents'` (= `/app/var/documents`,
  the container mount of the host folder `DOCUMENTS_DIR`, FR-27); `when@test`: `%kernel.project_dir%/var/test-documents`,
  emptied by `ApiTestCase` after each test; `app.business_timezone: Europe/Warsaw`;
  `app.file_delivery: x_accel` (prod and test), `stream` in `when@dev` (ADR-7); exclude
  `src/*/Domain/` and `src/*/Contract/` from service registration except ports' implementations.
- `doctrine.yaml`: mapping `Document` (xml, `src/Document/Infrastructure/Persistence/Doctrine/mapping`,
  prefix `App\Document`); DBAL types `uuid_binary`, `tinyint`; `mapping_types: { tinyint: tinyint }`.
- `framework.yaml`: rate limiters (ADR-12), cache pool `cache.rate_limiter` on
  `cache.adapter.doctrine_dbal`.
- `backend/Dockerfile` (both stages): `conf.d/zz-uploads.ini` `upload_max_filesize = 10M`,
  `post_max_size = 11M`, `max_file_uploads = 2`; prod: `mkdir -p var/documents && chown www-data:www-data var/documents` (FR-29).
  No `ext-fileinfo` needed (ADR-5).
- New Composer packages: `symfony/uid` (UUID v7), `symfony/rate-limiter` (FR-44). Nothing else.

### Identity context (changes)

- New `App\Identity\Contract\CurrentUser` (interface): `id(): int`.
- New `App\Identity\Infrastructure\Security\SecurityCurrentUser`: reads the user identifier
  (e-mail claim) from Symfony `Security`, loads `users.id` by the unique e-mail index (one
  PK-size query, memoised for the request); no user ⇒ `AuthenticationCredentialsNotFoundException` ⇒ 401.
- Nothing else changes (NFR-26).

### Shared kernel (changes; no business rule)

- `Shared\Domain\Violation` (`field`, `message`), `Shared\Domain\ValidationFailed` (exception with
  `list<Violation>`), `Shared\Domain\ResourceNotFound` (abstract).
- `Shared\Infrastructure\Http\ApiProblem` (HttpException + `reason`, safe message, violations,
  extra headers such as `Retry-After`).
- `ApiError`: optional `reason` (string) and `violations` (`{field, message}[]`); existing
  responses unchanged (NFR-26). `ApiExceptionSubscriber`: `ValidationFailed` → 422,
  `ResourceNotFound` → 404, `ApiProblem` → its status.
- `JsonBody` — decodes a JSON request body with a 256 KiB limit (413 `payload_too_large`) and
  depth limit; one owner of JSON input parsing (NFR-12).
- `SameOriginRequestSubscriber` (ADR-13) — 403 `cross_origin_request`.
- `Persistence\Doctrine\UuidBinaryType` (BINARY(16) ⇄ canonical text; uses `symfony/uid`) and
  `TinyIntType` (`TINYINT UNSIGNED`).
- `ApiDefinition`: shared responses 413, 415, 422, 409, 429, 403.

## Frontend components

Module dependencies (only through `@/features/<module>` `index.ts`):

```
app ──► uploads ──► documents ──► categories
  │        │            └───────► vendors
  │        └──► users (sessionEnded)     documents, categories, vendors ──► users (sessionEnded)
  └──► documents, users                 all ──► @/shared/api, @/shared/ui
```

### `src/features/uploads/` — new (FR-5..FR-12, FR-30, NFR-22)

- `index.ts`: `UploadDropZone`, `UploadPanel`, `uploadsReducer`, `uploadsSaga`, type `UploadsState`.
- `types.ts`: `UploadState = 'waiting' | 'uploading' | 'done' | 'failed' | 'rejected'`;
  `UploadRejectReason = 'too_large' | 'unsupported_type' | 'invalid' | 'rate_limited_exhausted' | 'retries_exhausted'`;
  `UploadItem { id /* = Idempotency-Key */; fileName; sizeBytes; kind: DocumentKind; state; percent; attempt; reason: UploadRejectReason | null }`;
  `UploadsState { items: EntityState<UploadItem, string>; batchKind: DocumentKind }`; constants
  `MAX_FILE_BYTES = 10_485_760`, `UPLOAD_CONCURRENCY = 3`, `UPLOAD_MAX_ATTEMPTS = 5`,
  `RETRY_DELAYS_MS = [1000, 2000, 4000, 8000]` (+ up to 20 % jitter; `Retry-After` honoured, capped at 60 s),
  `UPLOAD_TIMEOUT_MS = 120_000`, `PROGRESS_STEP_PERCENT = 5`, `DOCUMENTS_REFRESH_THROTTLE_MS = 2000`,
  `PANEL_ROW_LIMIT = 50`.
- `fileRegistry.ts`: `Map<string, File>` outside Redux (ADR-16): `register(files)` → descriptors
  with `crypto.randomUUID()`; `get`, `remove`, `clear`.
- `fileCheck.ts`: size > `MAX_FILE_BYTES` → `too_large`; first 8 bytes not JPEG/PNG/PDF →
  `unsupported_type` (convenience only; the server decides, FR-3).
- `api.ts`: `uploadDocument({ file, kind, key }, { signal, onProgress })` — multipart, header
  `Idempotency-Key`, axios `onUploadProgress`, `timeout`.
- `redux/actions.ts`: `filesSelected`, `uploadRejected`, `uploadQueued`, `uploadStarted`,
  `uploadProgressed`, `uploadSucceeded`, `uploadFailed`, `uploadRetryRequested`,
  `finishedDismissed`, `batchKindChanged`.
- `redux/reducer.ts`: `createSlice` + `createEntityAdapter` (O(1) per file); progress only
  increases; `sessionEnded` resets the state (FR-30).
- `redux/selectors.ts`: `selectUploadSummary` (memoised counts; live-region text source),
  `selectPanelRows(limit)` (memoised: rejected, failed, uploading, waiting, done; first `limit`),
  `selectHasUploads`.
- `redux/sagas.ts` (typed-redux-saga):

| Watcher | Effect | Behaviour |
|---|---|---|
| selection | `takeEvery(filesSelected)` | `call(checkFile)` per descriptor → `uploadRejected` or `uploadQueued` + `put(queueChannel, id)` |
| pool | `fork` × 3 workers on one `channel(buffers.expanding())` | each `take`s an id and `call(transferWithRetry, id)` (FR-7) |
| transfer | `transferWithRetry` | `uploadStarted`; upload through an `eventChannel` emitting progress every 5 % and the result; transient (no response, timeout, 408, 429, 5xx, per `isRetryable`) → `delay` then retry with the **same key** (FR-9, FR-12); 413 → `too_large`, 415 → `unsupported_type`, other 4xx → `invalid` (no retry); 401 → stop (client interceptor dispatches `sessionEnded`); `cancelled()` in `finally` aborts the request; success → `uploadSucceeded`, `fileRegistry.remove` |
| refresh | `throttle(2000, uploadSucceeded)` | `put(documentsChanged())` from `@/features/documents` — one list + count refresh per 2 s, not per file (FR-21) |
| manual retry | `takeEvery(uploadRetryRequested)` | requeue the id (same key) |
| session | root loop `fork(pool)` → `take(sessionEnded)` → `cancel(pool)` → `fileRegistry.clear()` | nothing sent under another session (FR-30) |

- `components/`: `UploadDropZone` (kind `Select`, default receipt; `FileDropZone` with keyboard
  "Choose files" and drop target, `multiple`, `accept`), `UploadPanel` (labelled region, total
  `ProgressBar`, up to 50 `UploadPanelRow`s + "n more" text, "Dismiss finished", polite
  `LiveRegion` with the summary at most every 5 s and at batch end), `UploadPanelRow` (name,
  state text, named `ProgressBar`, reason, "Retry").

### `src/features/documents/` — new (FR-13..FR-23, FR-31..FR-34, FR-38..FR-42, NFR-38)

- `index.ts`: `DocumentsView`, `documentsReducer`, `documentsSaga`, `documentsChanged`, types
  `DocumentKind`, `DocumentsState`.
- `types.ts`: `DocumentKind = 'receipt' | 'invoice' | 'bill'`; `DocumentStatus = 'details_missing' | 'complete' | (string & {})`;
  `STATUS_LABELS` + `statusLabel(status)` (unknown → "Processing", NFR-38); `PaymentMethod`, `VatRate`
  string unions; `UnitOfMeasure = 'pcs' | 'kg' | 'g' | 'l' | 'ml' | 'kWh' | 'm3' | 'h' | 'service' | 'other'`
  with `UNIT_LABELS` (Polish display labels: "szt.", "kg", "g", "l", "ml", "kWh", "m³", "godz.",
  "usł.", "inne"; the API value is the key, FR-46); DTOs exactly as `## Data contracts` (`DocumentSummaryDto`, `DocumentDto`,
  `DocumentPageDto`, `SummaryDto`, `CurrencyDto`, `ItemDto`, `VatLineDto`); money and quantities
  are `string`, never `number` (NFR-19); inputs `DetailsInput`, `ExtrasInput`, `LinesInput`;
  `LIST_PAGE_SIZE = 25`.
- `api.ts`: `fetchDocuments({ status, cursor }, signal)`, `fetchSummary(signal)`,
  `fetchDocument(id, signal)`, `putDetails`, `patchDocument`, `putLines`, `deleteDocument`,
  `fetchCurrencies`, `fileUrl(id, disposition)` (builds a same-origin link; cookie only).
- `redux/actions.ts`: list (`listRequested({ draftsOnly })`, `moreRequested`, `listLoaded`,
  `listFailed`), `summaryLoaded`, `documentsChanged`, detail (`detailOpened`, `detailLoaded`,
  `detailFailed`, `detailClosed`), `detailsSubmitted`/`Saved`/`Rejected`/`Failed`,
  `extrasSubmitted`/…, `linesSubmitted`/…, `kindChangeRequested`/`kindChanged`,
  `deleteRequested`, `deleteCancelled`, `deleteConfirmed`, `deleted`, `deleteFailed`,
  `currenciesLoaded`.
- `redux/reducer.ts`: `list { status, draftsOnly, items: EntityState<DocumentSummaryDto>, nextCursor, error }`,
  `summary { draftCount, capped }`, `detail { id, status, document, error }`,
  `editor { section, status, fieldErrors, error }`, `deletion`, `currencies`; resets on `sessionEnded`.
- `redux/selectors.ts`: `selectListView`, `selectDraftCount`, `selectDetail`,
  `selectItemsDifference` (total minus items' sum, computed on minor-unit `bigint`s parsed from
  strings, FR-32), `selectEditor`, `selectDeletion`, `selectCurrencies`.
- `redux/sagas.ts`:

| Watcher | Effect | Behaviour |
|---|---|---|
| list | `takeLatest(listRequested)` | first page + `fetchSummary` in `all`; `AbortController` aborted in `finally` when cancelled (NFR-21) |
| more | `takeLeading(moreRequested)` | next page with `nextCursor` |
| changed | `takeLatest(documentsChanged)` | reload first page and summary if the list is loaded |
| detail | `takeLatest(detailOpened)` | `fetchDocument`; 404 → message + `documentsChanged` |
| details / extras / lines | `takeLeading` each | `call(put…)`; 422 → field errors; 409 `document_currency_missing` → message; success → update detail and list entry, `documentsChanged` (count) |
| kind | `takeEvery(kindChangeRequested)` | `patchDocument({ kind })` |
| delete | `takeLeading(deleteConfirmed)` | 204 or 404 → `deleted`, `documentsChanged` |
| currencies | `takeLeading(detailOpened)` once | cached in state for the session |

- `components/`: `DocumentsView` (filter `Switch` "Only documents needing details (n)", list,
  "Load more", loading/empty/filtered-empty/error states, `uploadArea` slot), `DocumentList`
  (`VirtualList` over react-aria `GridList` + `Virtualizer`, NFR-37), `DocumentListItem`
  (status badge text; complete: date, vendor, category, amount + currency, kind; draft: "Details
  missing", kind, file name, upload time, "Complete details"), `DocumentDetail` (dialog/page
  with file view/download links, kind select, sections below, delete), `DetailsForm` (amount
  `TextField inputMode="decimal"`, currency `ComboBox` default PLN, `DateField max=today`,
  `VendorPicker`, `CategoryPicker`), `ExtrasForm` (collapsed disclosure: number, dates, period,
  payment method, place, buyer), `LinesEditor` (`ReorderableList` with Move up/down buttons;
  per item: description, quantity `TextField inputMode="decimal"`, unit `Select` over
  `UNIT_LABELS` with "None", unit price, discount (optional, empty = 0), line total as printed,
  VAT rate `Select`, `CategoryPicker` with the placeholder "Document category" (empty = the
  document's category); client hints use the same round-half-up bound as the server on `bigint`
  minor units (`0 ≤ discount ≤ bound`, `0 ≤ line total ≤ bound`), never an equality check;
  VAT lines table; difference text), `DeleteDocumentDialog` (names the document).
  Forms: client checks mirror the server for messages; server violations shown on fields; focus
  to the first error; submit disabled while saving (NFR-20, NFR-21).

### `src/features/categories/` — new (FR-35, FR-45, FR-47, NFR-20)

- `index.ts`: `CategoryPicker`, `categoriesReducer`, `categoriesSaga`, type `CategoryRef`
  (`{ id, name, system, parent: { id, name } | null }`, the shape inside document DTOs).
- `types.ts`: `CategoryDto { id; name; parentId: string | null; system: boolean }` (exactly
  `GET /categories`); `CategoryNode { category: CategoryDto; children: CategoryDto[] }`;
  `CategoriesState { items: EntityState<CategoryDto, string>; status; error; create { status, fieldErrors, error } }`.
- `categoryLabels.ts`: `SYSTEM_CATEGORY_LABELS` — the 56 system names (stable keys) → Polish
  labels (e.g. `fuel` → "Paliwo", `transport` → "Transport", `taxes and fees` → "Podatki i
  opłaty"); `categoryLabel(dto)` uses the map for system rows and falls back to the name, own
  categories show their own name. The one owner of category display text.
- `api.ts`: `fetchCategories(signal)`, `createCategory({ name, parentId })` (returns the DTO and
  whether it was created, 201, or already existed, 200).
- `redux/actions.ts`: `categoriesRequested`, `categoriesLoaded`, `categoriesFailed`,
  `categoryCreateRequested({ name, parentId })`, `categoryCreated`, `categoryCreateRejected`,
  `categoryCreateFailed`.
- `redux/reducer.ts`: `createSlice` + `createEntityAdapter` (`upsertOne` on create, so a 200
  "already existed" does not duplicate); resets on `sessionEnded`.
- `redux/selectors.ts` (memoised): `selectCategoryTree` (`CategoryNode[]`: system top-level in
  seed order, then own top-level by label; children system first, then own), `selectTopLevelCategories`
  (for the parent select), `selectCategoryLabel(id)` ("Paliwo — Transport" for a subcategory, the
  label for a top-level one).
- `redux/sagas.ts`: `takeLeading(categoriesRequested)` loads once per session (skips when loaded);
  `takeLeading(categoryCreateRequested)` → 201/200 `categoryCreated` (the picker selects it), 422 →
  field errors on `name` / `parentId`, 404 → "The parent category no longer exists" and reload.
- `components/CategoryPicker`: react-aria `ComboBox` with one `Section` per top-level category
  (the top-level itself selectable as the section's first option, subcategories shown as
  "label — parent"); `aria-label` of each option names its level ("Transport, main category",
  "Paliwo, subcategory of Transport"); in-memory "contains" filter on the label and the parent
  label (≤ 256 options, no request per keystroke); "Add category" opens `AddCategoryForm`.
- `components/AddCategoryForm`: name `TextField` (1–50) and an optional parent `Select` over the
  top-level categories with "None: top-level" first; server errors on their fields; focus to the
  first error.

### `src/features/vendors/` — new (FR-36, FR-37)

`index.ts`: `VendorPicker`, `vendorsReducer`, `vendorsSaga`. `api.ts`: `searchVendors(q, signal)`,
`createVendor({ name, taxId, address })`. Sagas: `debounce(300, vendorQueryChanged)` + abort of
the previous request in `finally` (NFR-21); `takeLeading(vendorCreateRequested)`. `VendorPicker`:
`ComboBox` with suggestions and a "Create vendor …" option opening name / tax id / address fields;
NIP errors from the server on their fields.

### App layer (`src/app/`)

- `routing/paths.ts`: `DOCUMENTS_PATH = '/documents'`; `navigation/appPages.ts`: Documents entry (FR-17).
- `pages/DocumentsPage.tsx`: `<DocumentsView uploadArea={<UploadDropZone />} />`.
- `layout/AppLayout.tsx`: `<UploadPanel />` in the new `AppShell` `status` slot (FR-10).
- `store.ts`: reducers `uploads`, `documents`, `categories`, `vendors`; `rootSaga.ts` forks the four sagas.

### Shared (`src/shared/`)

- `api/apiFailure.ts`: kinds + `validation`, `notFound`, `conflict`, `tooLarge`,
  `unsupportedType`, `rateLimited`, `forbidden`, `rejected`; fields `status`, `reason`,
  `violations`, `retryAfterMs`; `isRetryable(failure)` (unreachable, timeout, 408, 429, 5xx) —
  the single owner of retry-or-report.
- `ui/` (react-aria-components, SCSS with tokens, one component per folder): `file-drop-zone`,
  `progress-bar`, `select`, `combo-box`, `date-field`, `switch`, `modal-dialog`, `status-badge`
  (text + icon, not colour alone), `live-region`, `virtual-list`, `reorderable-list`; `Button`
  `danger` variant; `EmptyState` optional action; `TextField` `inputMode`/`description`;
  `AppShell` optional `status` slot. No new npm dependency.

### nginx (`frontend/nginx.conf`, FE implementer, T-27)

```nginx
# top of the file = http context (copied to /etc/nginx/conf.d/default.conf)
map $uri $document_csp {
    ~*\.pdf$ "default-src 'none'; frame-ancestors 'none'";                     # sandbox would block the PDF viewer
    default  "default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox";
}
client_max_body_size 11m;                 # 10 MB file + form fields; nginx 413 is mapped by the client
client_body_buffer_size 128k;             # bodies above spool to nginx temp disk, not memory
location /api/ { ... fastcgi_request_buffering on (default); fastcgi_read_timeout 60s; }
location /_documents/ {
    internal;                             # a direct request answers 404
    alias /app/var/documents/;
    add_header X-Content-Type-Options nosniff always;
    add_header Content-Security-Policy $document_csp always;
    add_header Cache-Control "private, no-store" always;
}
location /assets/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
```

## Data contracts

### Fixed values

| Item | Value |
|---|---|
| File size | 10 MB = **10 485 760 bytes** (`StoredFile::MAX_BYTES`, `MAX_FILE_BYTES`); PHP `upload_max_filesize 10M`, `post_max_size 11M`; nginx `client_max_body_size 11m` |
| Content | JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, PDF `25 50 44 46 2D` |
| kind | receipt=1, invoice=2, bill=3 (API strings) |
| status | details_missing=1, complete=2 (reserved by document-ocr: reading=3, to_review=4) |
| payment_method | cash=1, card=2, transfer=3, other=4 |
| vat_rate | 23→1, 8→2, 5→3, 0→4, zw→5, np→6 |
| unit (item, optional) | pcs=1, kg=2, g=3, l=4, ml=5, kWh=6, m3=7, h=8, service=9, other=10; API strings exactly as written (`"kWh"` case-sensitive); any other string → 422 `items[i].unit` |
| Amount | decimal string `^\d{1,13}(\.\d{1,3})?$`, > 0, digits ≤ currency minor unit, ≤ 999 999 999 999 minor |
| Quantity | decimal string, > 0, ≤ 3 digits, ≤ 999 999 999.999 |
| Item amounts | `unitPrice`, `lineTotal`, `discount` (optional, absent = `"0"`): decimal strings ≥ 0 in the document currency's digits; `bound` = round half up of quantity × unit price in minor units (integer arithmetic, `LineAmountBound`); `0 ≤ discount ≤ bound`, `0 ≤ lineTotal ≤ bound`; the line total is stored as printed, never recomputed (FR-46, Q-12 (b)) |
| Categories | exactly two levels; 56 system categories (18 top-level, 38 subcategories, list in research.md "System taxonomy"); name unique among siblings of the same owner, case- and accent-insensitive (`utf8mb4_0900_ai_ci`); an own name may not repeat a visible system name in the same scope (Q-13) |
| Page size | `limit` default 25, max 100 (documents); vendors default 10, max 20 |
| Text bounds | vendor/buyer name 200, tax id 32, document number 64, street 200, postal code 16, city 100, country 2, item description 1–200, category 1–50, file display name 255 |
| Bounds | 200 items, 10 VAT lines per document; 200 own categories per user (`GET /categories` ≤ 256 rows); JSON body 256 KiB |
| "Today" | `Europe/Warsaw` |

### Endpoints (all under `/api`, cookie `__Host-jwt`, JSON unless noted)

| Method & path | Request | Success | Errors |
|---|---|---|---|
| `POST /documents` | multipart `file` (one), `kind` (optional, default receipt); header `Idempotency-Key` (UUID, required) | 201 `Document` + `Location`; replay 200 + `Idempotent-Replayed: true` | 401, 403, 409 `idempotency_key_conflict`, 413 `file_too_large`, 415 `unsupported_media_type`, 422 `validation_failed` (kind, key, missing file), 429 `rate_limited` |
| `GET /documents` | `status` (optional, a status string), `limit`, `cursor` | 200 `{ items: DocumentSummary[], nextCursor: string \| null }` | 401, 422 (`cursor`, `limit`, `status`) |
| `GET /documents/summary` | — | 200 `{ draftCount: int, draftCountCapped: bool }` (cap 10 000) | 401 |
| `GET /documents/{id}` | — | 200 `Document` (with `items`, `vatLines`) | 401, 404 |
| `PATCH /documents/{id}` | merge-patch: `kind`, `documentNumber`, `issueDate`, `saleDate`, `dueDate`, `billingPeriod {from,to}`, `paymentMethod`, `placeOfPurchase Address`, `buyer {name,taxId,address}` (null clears) | 200 `Document` | 401, 403, 404, 413, 422 |
| `PUT /documents/{id}/details` | `{ amount, currency? (default "PLN"), expenseDate, vendorId, categoryId }` all required except currency | 200 `Document` (status `complete`) | 401, 403, 404 (document, vendor, category), 413, 422 |
| `PUT /documents/{id}/lines` | `{ items: [{description, quantity, unit? (enum above), unitPrice, discount?, lineTotal, vatRate?, categoryId? (either level)}], vatLines: [{rate, net, vat, gross}] }` | 200 `Document` | 401, 403, 404 (document; any item category not visible), 409 `document_currency_missing`, 413, 422 (incl. `items[i].discount`, `items[i].lineTotal` above the bound, `items[i].unit`) |
| `GET /documents/{id}/file` | `disposition=inline\|attachment` (default inline) | 200, empty body + `X-Accel-Redirect: /_documents/<key>` (prod/test) or the bytes (dev); headers below | 401, 404, 422, 429 |
| `DELETE /documents/{id}` | — | 204 | 401, 403, 404 |
| `GET /categories` | — | 200 `{ items: [{id, name, parentId: string\|null, system}] }` (system first in seed order, parents before children; then own by name; ≤ 256) | 401 |
| `POST /categories` | `{ name, parentId? }` (absent/null = top-level) | 201 `{id, name, parentId, system: false}` + `Location`; the same own name in the same scope 200 with the existing one | 401, 403, 404 (`parentId` not visible), 413, 422 (`name`: taken by a system category in that scope; `parentId`: parent is a subcategory (too deep); limit of 200 reached), 429 |
| `GET /vendors` | `q` (prefix, ≤ 200), `limit`, `cursor` | 200 `{ items: [{id, name, taxId}], nextCursor }` | 401, 422 |
| `POST /vendors` | `{ name, taxId?, address? }` | 201 `Vendor`; existing (same tax id, or same name without tax id) 200 | 401, 403, 413, 422, 429 |
| `GET /currencies` | — | 200 `{ items: [{code, minorDigits}] }`, `Cache-Control: private, max-age=86400` | 401 |

File response headers: `Content-Type` from the stored media type, `Content-Disposition`
(`HeaderUtils::makeDisposition` with an ASCII fallback of the sanitised display name, else
`document.<ext>`), `X-Content-Type-Options: nosniff`, `Content-Security-Policy` per type
(images: `default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox`; PDF:
`default-src 'none'; frame-ancestors 'none'`, because browsers refuse to render a sandboxed PDF),
`Cache-Control: private, no-store`; nginx repeats the last three in the internal location with the
same values (NFR-9). `FileResponseFactory` owns the PHP side of this rule (one method per media type).

### Representations

```json
// DocumentSummary (list)
{ "id": "0193a…", "status": "complete", "kind": "receipt", "uploadedAt": "2026-12-06T10:15:00+00:00",
  "fileName": "IMG_0012.jpg", "contentType": "image/jpeg",
  "expenseDate": "2026-12-05", "amount": "123.45", "currency": "PLN",
  "vendor": { "id": "…", "name": "Biedronka" },
  "category": { "id": "…", "name": "groceries", "system": true, "parent": { "id": "…", "name": "food" } } }
// drafts: expenseDate, amount, currency, vendor, category are null; a top-level category has "parent": null

// Document (detail) = DocumentSummary fields +
{ "updatedAt": "…", "sizeBytes": 183344,
  "vendor": { "id": "…", "name": "…", "taxId": "5261040828", "address": Address|null },
  "documentNumber": "FV/2026/12/0123"|null, "issueDate": null, "saleDate": null, "dueDate": null,
  "billingPeriod": { "from": "2026-11-01", "to": "2026-11-30" }|null, "paymentMethod": "card"|null,
  "placeOfPurchase": Address|null, "buyer": { "name": "…", "taxId": "…"|null, "address": Address|null }|null,
  "items": [ { "id": "…", "position": 1, "description": "Mleko 2%", "quantity": "2", "unit": "pcs"|null,
               "unitPrice": "3.49", "discount": "0.50", "lineTotal": "6.48", "vatRate": "5"|null,
               "category": { "id": "…", "name": "…", "system": true, "parent": { "id": "…", "name": "…" }|null }|null } ],
  "vatLines": [ { "rate": "23", "net": "100.00", "vat": "23.00", "gross": "123.00" } ] }

// Address
{ "street": "…"|null, "postalCode": "00-950"|null, "city": "…"|null, "country": "PL"|null }

// ApiError (extended, additive; closed schema)
{ "code": 422, "message": "The request is invalid.", "reason": "validation_failed",
  "violations": [ { "field": "amount", "message": "Use at most 2 decimal places for PLN." },
                  { "field": "items[3].quantity", "message": "Must be greater than 0." } ] }
```

`reason` values: `validation_failed`, `file_too_large`, `unsupported_media_type`,
`idempotency_key_conflict`, `document_currency_missing`, `rate_limited` (+ `Retry-After` seconds),
`payload_too_large`, `cross_origin_request`, `not_found`. 401/404/405/500 of existing endpoints
keep `{code, message}`. A 404 for another user's resource is identical to an unknown id (FR-24).
An nginx 413 (HTML) and PHP's dropped body (`post_max_size`) both reach the client as status
413; the backend answers the latter with the JSON 413 (`CONTENT_LENGTH` > limit and empty `$_FILES`).

Cursor: base64url of `{"v":1,"id":"<uuid>","s":<status int|null>}`; a cursor whose `s` differs
from the request's `status` or that does not decode is 422 field `cursor`. Vendors cursor:
base64url of `{"v":1,"k":"<name_key>","id":"<uuid>"}`.

### Database (one reversible migration, NFR-18)

All tables `ENGINE=InnoDB DEFAULT CHARSET utf8mb4 COLLATE utf8mb4_0900_ai_ci`.

**categories** (two levels, ADR-18): `id BINARY(16) PK`, `owner_id INT NULL` (NULL = system),
`parent_id BINARY(16) NULL` (NULL = top-level), `sibling_scope BINARY(16) NOT NULL` (= `parent_id`,
or the nil UUID `0x000…0` for a top-level category; written by the domain, never by input),
`name VARCHAR(50) NOT NULL`, `created_at DATETIME(6) NOT NULL`.
`uniq_categories_owner_scope_name (owner_id, sibling_scope, name)` (sibling rule for own
categories; `ref_or_null` for the visible-categories list), `idx_categories_parent_id (parent_id)`
(FK and scope expansion). FK `parent_id → categories(id) ON DELETE RESTRICT`. Depth is enforced in
the domain (a parent must have `parent_id IS NULL`; categories are never moved). Seed: the 56
system rows (18 top-level, 38 subcategories, research.md "System taxonomy") with fixed UUID v7
literals, all top-level rows first, then the subcategories with their parent's literal;
`down()` deletes the subcategories, then the top-level rows, then drops the table.

**vendors**: `id BINARY(16) PK`, `owner_id INT NOT NULL`, `name VARCHAR(200)`, `name_key VARCHAR(200)`,
`untaxed_name_key VARCHAR(200) NULL` (= `name_key` only when `tax_id` IS NULL), `tax_id VARCHAR(32) NULL`,
`street`, `postal_code`, `city`, `country CHAR(2)` (all NULL), `created_at`.
`uniq_vendors_owner_tax_id (owner_id, tax_id)`, `uniq_vendors_owner_untaxed_name (owner_id, untaxed_name_key)`,
`idx_vendors_owner_name_key (owner_id, name_key, id)`.

**documents**: `id BINARY(16) PK`, `owner_id INT NOT NULL`,
`kind TINYINT UNSIGNED NOT NULL COMMENT 'receipt=1, invoice=2, bill=3'`,
`status TINYINT UNSIGNED NOT NULL COMMENT 'details_missing=1, complete=2 (reserved: reading=3, to_review=4)'`,
`idempotency_key BINARY(16) NOT NULL`, `storage_key VARCHAR(64) NOT NULL`, `size_bytes INT UNSIGNED`,
`media_type TINYINT UNSIGNED COMMENT 'jpeg=1, png=2, pdf=3'`, `content_sha256 BINARY(32)`,
`original_name VARCHAR(255) NULL`, `amount_minor BIGINT NULL`, `currency CHAR(3) NULL`,
`expense_date DATE NULL`, `vendor_id BINARY(16) NULL`, `category_id BINARY(16) NULL`,
`document_number VARCHAR(64) NULL`, `issue_date`, `sale_date`, `due_date`, `period_from`, `period_to` (DATE NULL),
`payment_method TINYINT UNSIGNED NULL COMMENT 'cash=1, card=2, transfer=3, other=4'`,
`pos_street`, `pos_postal_code`, `pos_city`, `pos_country` (NULL), `buyer_name VARCHAR(200) NULL`,
`buyer_tax_id VARCHAR(32) NULL`, `buyer_street`, `buyer_postal_code`, `buyer_city`, `buyer_country` (NULL),
`created_at DATETIME(6)`, `updated_at DATETIME(6)`.
Indexes: `idx_documents_owner_id (owner_id, id)`, `idx_documents_owner_status_id (owner_id, status, id)`,
`uniq_documents_owner_idempotency (owner_id, idempotency_key)`, `idx_documents_vendor_id (vendor_id)`,
`idx_documents_category_owner_status (category_id, owner_id, status)` (serves the FK and the
contract's `owner_id = ? AND status = 2 AND category_id IN (…)`, one range per id). FKs: `vendor_id → vendors(id) ON DELETE RESTRICT`,
`category_id → categories(id) ON DELETE RESTRICT`. No FK to `users` (another context's table; ADR-9).

**document_items**: `id BINARY(16) PK`, `document_id BINARY(16) NOT NULL`, `position SMALLINT UNSIGNED`,
`description VARCHAR(200)`, `quantity_milli BIGINT`,
`unit TINYINT UNSIGNED NULL COMMENT 'pcs=1, kg=2, g=3, l=4, ml=5, kWh=6, m3=7, h=8, service=9, other=10'`,
`unit_price_minor BIGINT`, `discount_minor BIGINT NOT NULL DEFAULT 0`,
`line_total_minor BIGINT` (as printed), `vat_rate TINYINT UNSIGNED NULL COMMENT '23=1, 8=2, 5=3, 0=4, zw=5, np=6'`,
`category_id BINARY(16) NULL`. `uniq_document_items_document_position (document_id, position)`,
`idx_document_items_category_id (category_id)`; FKs `document_id → documents ON DELETE CASCADE`,
`category_id → categories ON DELETE RESTRICT`.

**document_vat_lines**: `id BINARY(16) PK`, `document_id BINARY(16)`, `position TINYINT UNSIGNED`,
`vat_rate TINYINT UNSIGNED NOT NULL COMMENT '…same mapping…'`, `net_minor`, `vat_minor`, `gross_minor` (BIGINT).
`uniq_document_vat_lines_document_position (document_id, position)`,
`uniq_document_vat_lines_document_rate (document_id, vat_rate)`; FK `document_id → documents ON DELETE CASCADE`.

**cache_items** (Symfony `DoctrineDbalAdapter` schema, rate-limiter state; PK `item_id`).

Existing rows: `users` is not touched; the new tables start empty except the seeded categories;
`down()` drops the five new tables and `cache_items` in reverse FK order. `DatabaseSchemaTest`
proves migrations = mapping.

## Data flow

**Bulk upload (FR-5..FR-12, FR-21, FR-30)**

```
User selects 100 files ─► UploadDropZone: fileRegistry.register → filesSelected(descriptors, kind)
 saga selection: checkFile each → uploadRejected (named reason, live summary) | uploadQueued + channel
 3 workers: POST /api/documents (multipart, Idempotency-Key=id) ── nginx spools body ──► PHP-FPM
   BE: CurrentUser.id → rate limits (user, IP) → JsonBody n/a → SymfonyIncomingFile
       → DocumentRepository.findByKey(owner,key)?  yes: sha256 equal → 200 replay | ≠ → 409
       → MediaType.fromSignature(head 8) | 415 ; size ≤ MAX | 413
       → id = IdGenerator.next(); key = yyyy/mm/<id>.<ext>; FileStorage.put (chunked .part → rename)
       → INSERT documents (status=1) ─ unique violation on key → delete own file, re-read → replay/409
                                      ─ other DB error → delete file → 500
       → 201 Document
   FE: progress (5 % steps) → uploadSucceeded → throttle 2 s → documentsChanged → list + summary reload
   transient failure → delay(1/2/4/8 s or Retry-After) → same key again; 4 failures → failed (Retry button)
 sessionEnded (sign-out / 401) → cancel pool (aborts XHRs) → clear registry and state
```

**Documents list and filter (FR-17..FR-20)**: `listRequested({draftsOnly})` →
`GET /api/documents?status=details_missing&limit=25` and `GET /api/documents/summary` in parallel
→ one keyset query each → `{items, nextCursor}` → "Load more" sends `cursor`; focus moves to the
first new row; the `VirtualList` keeps the DOM bounded.

**Complete details (FR-14..FR-16, FR-35..FR-37, FR-45, FR-47)**: open detail →
`GET /api/documents/{id}`, `GET /api/categories` (once per session; flat rows with `parentId`,
built into the tree by `selectCategoryTree`), `GET /api/currencies` (once) → vendor typing →
debounced `GET /api/vendors?q=` (previous aborted) → category typing filters the tree in memory
(no request) → optional `POST /api/vendors` / `POST /api/categories {name, parentId}` (BE: parent
visible and top-level? → own count → same name in scope? → insert ignore → 201 new / 200 existing;
422 name taken by a system category or too deep; 404 parent) → the picker selects the result →
`PUT /api/documents/{id}/details` → BE: transaction { load owned, vendor owned, category
accessible (either level), completeDetails(today Europe/Warsaw), UPDATE } → 200 `Document`
(category with its parent) → list entry and count update. 422 → field errors, focus to the first.

**Optional data and lines**: `PATCH /api/documents/{id}` (extras, kind) and
`PUT /api/documents/{id}/lines` (domain: units from the enum, discount and line total within
`LineAmountBound`; transaction: lock row, categories `IN` check (either level, visible), delete +
batch insert items and VAT lines, touch) → 200 `Document`; the UI shows the items' difference
(total minus the sum of the printed line totals).

**Category sums for later features (NFR-39, contract only)**: `ExpenseQuery::documentTotals` /
`itemTotals(owner, categoryId)` → `CategoryRepository::scopeOf()` (one query: the id and, for a
top-level id, its subcategories) → one aggregate query `… status = 2 AND category_id IN (scope)
GROUP BY currency` → `list<CurrencyTotal>`. No endpoint calls it in this run.

**View / download (FR-22, FR-43)**: link `/api/documents/{id}/file?disposition=attachment`
(cookie sent by the browser) → BE: owner check (one PK query), rate limit → prod: empty 200 with
`X-Accel-Redirect: /_documents/2026/12/<id>.pdf` + headers → nginx serves the file from the
read-only mount with `sendfile`; dev: `BinaryFileResponse` streams from PHP.

**Delete (FR-23)**: dialog confirm → `DELETE /api/documents/{id}` → BE: delete row (cascade
lines) commit → unlink file (failure logged; the sweeper removes it) → 204 → list/count refresh.

**Orphan reconciliation (NFR-16)**: cron/operator runs `bin/console app:documents:sweep-orphans`
(default: current and previous month folders, ≤ 500 files per run, files older than 1 h) → one
`SELECT id FROM documents WHERE id IN (…)` per batch → unlinks unreferenced files and `.part` leftovers.

## Scalability and performance

### Load model (NFR-27)

Peak 1 000 req/s across the API. Assumed mix: list 30 % (300/s), summary 15 % (150/s), detail
10 % (100/s), uploads 15 % (150/s), file views 10 % (100/s), details/patch/lines/delete 12 %
(120/s), vendors/categories/currencies 8 % (80/s). Upload payload median 1.5 MB, max 10 MB →
~225 MB/s ingress at peak. Growth: 100 000 users × ~20 documents/month ≈ 2 M documents/month
(24 M/year, ~600 B/row + indexes ≈ 25 GB/year), items ≈ 5 per document (≈ 120 M rows/year,
≈ 20 GB), VAT lines ≈ 1.5 per document, vendors ≈ 50 per user (5 M), categories 56 system rows
plus ≤ 200 own per user (realistically < 20, ≈ 2 M rows at most); files ≈ 3 TB/year in the shared
folder. The hierarchy, unit enum and discount add 3 columns and one index, no extra rows or queries
per request (the list adds one `eq_ref` join).

### Hot paths (every query has its index; p95 server budget)

Every authenticated request first runs `SELECT id FROM users WHERE email = ?` (`UNIQ_1483A5E9E7927C74`).

| Path | Queries (after the user lookup) | Index | Budget / expected |
|---|---|---|---|
| `GET /documents` | 1: `SELECT d.…, v.name, c.name, c.owner_id, p.id, p.name FROM documents d LEFT JOIN vendors v ON v.id=d.vendor_id LEFT JOIN categories c ON c.id=d.category_id LEFT JOIN categories p ON p.id=c.parent_id WHERE d.owner_id=? [AND d.status=?] [AND d.id<?] ORDER BY d.id DESC LIMIT n+1` | `idx_documents_owner_id` / `idx_documents_owner_status_id` (range, backward), joins on PKs (`eq_ref`) | 200 ms / < 15 ms |
| `GET /documents/summary` | 1: `SELECT COUNT(*) FROM (SELECT 1 FROM documents WHERE owner_id=? AND status=1 LIMIT 10001) t` | `idx_documents_owner_status_id` covering, ≤ 10 001 entries | 200 ms / < 10 ms |
| `GET /documents/{id}` | 3: document + vendor + category + parent category by PK; items `WHERE document_id=? ORDER BY position` (+ category and parent joins by PK); VAT lines same | PK; `uniq_document_items_document_position`; `uniq_document_vat_lines_document_position` | 200 ms / < 15 ms |
| `POST /documents` | limiter state 2 × (select + upsert) on `cache_items`; `SELECT … WHERE owner_id=? AND idempotency_key=?`; `INSERT` | `cache_items` PK; `uniq_documents_owner_idempotency` | 300 ms after the last byte / sha256 + copy of 10 MB ≈ 60 ms, DB < 10 ms |
| `PUT …/details` | document by PK + owner; vendor by PK + owner; category by PK (owner or NULL); `UPDATE` | PKs | 300 ms / < 20 ms |
| `PUT …/lines` | `SELECT … FOR UPDATE` by PK; categories `WHERE id IN (≤200)`; 2 `DELETE … WHERE document_id=?`; 2 multi-row `INSERT`; `UPDATE` — 7 queries for 1 or 200 items | PK, `uniq_*_document_position` | 300 ms / < 40 ms |
| `DELETE /documents/{id}` | select by PK; `DELETE` (cascade via indexed FKs) | PK, `uniq_*_document_position` | 300 ms / < 20 ms |
| `GET …/file` | limiter (2 queries); document by PK + owner | PK | 200 ms / < 10 ms (bytes by nginx `sendfile`) |
| `GET /vendors?q=` | `WHERE owner_id=? AND name_key LIKE 'q%' [AND (name_key,id) > (?,?)] ORDER BY name_key, id LIMIT n+1` | `idx_vendors_owner_name_key` | 200 ms / < 10 ms |
| `POST /vendors` | `INSERT IGNORE`; select by `(owner_id, tax_id)` or `(owner_id, untaxed_name_key)` | the two unique indexes | 300 ms / < 10 ms |
| `GET /categories` | 1: `WHERE owner_id=? OR owner_id IS NULL ORDER BY owner_id IS NOT NULL, parent_id IS NOT NULL, …` (≤ 256 rows; final order in PHP: seed order for system rows) | `uniq_categories_owner_scope_name` (`ref_or_null` on the `owner_id` prefix) | 200 ms / < 5 ms |
| `POST /categories` | parent by PK (visible: `owner_id IS NULL OR owner_id=?`); `SELECT COUNT(*) WHERE owner_id=?` (≤ 200, covering prefix); `findInScope`: `WHERE (owner_id=? OR owner_id IS NULL) AND sibling_scope=? AND name=?`; `INSERT IGNORE`; select the winner | PK; `uniq_categories_owner_scope_name` (all three) | 300 ms / < 10 ms |
| `ExpenseQuery::page` | without category: `WHERE owner_id=? AND status=2 [AND id<?] ORDER BY id DESC LIMIT n`; with category: scope query, then `… AND category_id IN (scope)` | `idx_documents_owner_status_id`; `idx_documents_category_owner_status` | contract |
| `ExpenseQuery::documentTotals` | scope: `SELECT id FROM categories WHERE id=? OR parent_id=?` (+ visibility); `SELECT currency, SUM(amount_minor) FROM documents WHERE owner_id=? AND status=2 AND category_id IN (…) GROUP BY currency` | PK + `idx_categories_parent_id` (index merge); `idx_documents_category_owner_status` (range per id) | contract |
| `ExpenseQuery::itemTotals` | scope as above; `SELECT d.currency, SUM(i.line_total_minor) FROM documents d JOIN document_items i ON i.document_id=d.id WHERE d.owner_id=? AND d.status=2 AND COALESCE(i.category_id, d.category_id) IN (…) GROUP BY d.currency` | `idx_documents_owner_status_id`, then `uniq_document_items_document_position` (`ref`); work ∝ the owner's complete documents (Risks) | contract |

Integration tests (T-9, T-23) assert constant query counts for 1 and many rows and `EXPLAIN`
with these keys and no `ALL` access type (NFR-33), for the list (including the parent join), the
categories list and `ExpenseQuery::documentTotals` (`idx_documents_category_owner_status`).

### Scale-out

- Backend: stateless PHP-FPM replicas behind nginx (no session, no local state; JWT in a
  cookie; files only in the shared folder; rate-limit state in MySQL). The only per-request
  local disk is PHP's own upload temp file, discarded at request end (NFR-29).
- nginx spools upload bodies to its temp disk and hands them to FPM at LAN speed, so a slow
  client holds an nginx connection, not an FPM worker (ADR-6): at 150 uploads/s × ~0.1 s of PHP
  work ≈ 15 busy workers.
- Downloads never touch PHP after the check: nginx `sendfile` from the read-only mount (FR-43).
- Uploads per user are bounded by the client (3 concurrent) and the server (rate limits).
- Slow or retryable work: none in this run. The orphan sweep is a bounded CLI job; OCR,
  thumbnails and content scanning go to Symfony Messenger in later features (ADR-15).

### Large payloads

Upload: nginx (disk spool, 11 MB cap) → PHP temp file → `stream_copy_to_stream` 8 KiB chunks →
`.part` → `rename`; sha256 by `hash_file` (streamed); PHP memory stays O(chunk) (NFR-36, a test
asserts peak memory < 4 MB over baseline for 10 MB). Download: `X-Accel-Redirect` (prod), a
streamed `BinaryFileResponse` (dev).

### Caching

Hashed Vite assets `immutable` for a year; `GET /currencies` `private, max-age=86400`;
categories `private, no-cache` (own categories change); every other API response
`private, no-store` by default; file responses `private, no-store`. No shared cache of user data
(NFR-35). The FE caches categories and currencies in Redux for the session.

### Rate limits (FR-44, NFR-34)

| Limiter | Key | Policy |
|---|---|---|
| `document_upload_user` | user id | token bucket 200, refill 120/min — a 100-file burst with retries passes |
| `document_upload_ip` | client IP (`REMOTE_ADDR` from nginx FastCGI) | token bucket 1 000, refill 600/min |
| `document_file_user` | user id | sliding window 600/min |
| `catalog_create_user` (vendors, categories) | user id | sliding window 60/min |

429 `rate_limited` with `Retry-After`; the client retries uploads after it.

### First bottleneck at 10× (10 000 req/s, 1 500 uploads/s, ~2.3 GB/s ingress)

1. **The shared host folder**: one host's disk/bind mount cannot absorb ~2 GB/s and cannot be
   shared by replicas on several hosts. Remedy: an S3-compatible `FileStorage` adapter (the port
   already isolates it) and downloads through a presigned URL or an nginx proxy to the bucket;
   no domain change.
2. **MySQL primary**: per-request user lookup and rate-limiter writes (~3 000 writes/s). Remedy:
   put the numeric user id into the JWT claim (drops the lookup), move the limiter store to
   Redis, route list/summary/detail reads to replicas, and later partition `documents` by
   `owner_id` hash.
3. PHP-FPM worker count: scale replicas horizontally (stateless).

## Architectural decisions

```
ADR-1 | Status: accepted | Context: documents, vendors, categories, items and VAT lines share one
      language (a user's expense documents) and one consistency boundary; expense-insights must
      read complete documents (NFR-1, FR-25) | Decision: one bounded context `Document` with a
      `Contract/ExpenseQuery`; Identity exposes `Contract/CurrentUser`
      | Alternatives: separate Vendor/Category contexts (rejected: they exist only to describe a
      document; cross-context foreign keys and contracts for one feature add cost, no value);
      reading Identity's User entity (rejected: breaks context isolation) | Consequences: one
      larger context; a later split is possible along the Vendor/Category sub-namespaces.

ADR-2 | Status: accepted | Context: UUID v7 BINARY(16) ids generated in the domain, but the
      domain must not import Symfony (NFR-1, NFR-15) | Decision: domain id value objects wrap the
      canonical text UUID; a domain port `IdGenerator` is implemented by `SymfonyUuidV7Generator`
      (`symfony/uid`); Doctrine type `uuid_binary` converts to BINARY(16). Category ids are UUID v7
      too; the 56 system rows (FR-47) are seeded with fixed literals, the 18 top-level rows first,
      then the 38 subcategories; `down()` deletes children before parents, then drops |
      Alternatives: SMALLINT ids for categories (rejected: own categories grow per user without
      bound and need a second id type for `parent_id`, document and item references, mapping and
      API rule); ids by the database (rejected by the human) | Consequences: one id type
      everywhere; the seed is readable and reversible by its fixed ids.

ADR-3 | Status: accepted | Context: TINYINT UNSIGNED int-backed enums with comments (NFR-15,
      FR-13, FR-40, FR-46) | Decision: DBAL type `tinyint` (`TINYINT UNSIGNED`) registered as the
      `tinyint` mapping type so introspection round-trips; ORM `enumType` to PHP int enums
      (kind, status, payment method, media type, VAT rate, and the item unit of measure
      pcs=1 … other=10); column comments listing the mapping; API strings from the enums'
      `apiValue()` (so `"kWh"` keeps its case while the PHP case is `Kwh`) | Alternatives: SMALLINT
      (rejected: the human chose TINYINT); VARCHAR enums (rejected: decided) | Consequences: a
      future boolean column would need its own type (none planned).

ADR-4 | Status: accepted | Context: exact money with per-currency digits (FR-14, NFR-19) |
      Decision: `Money` (BIGINT minor + `Currency`); one `Iso4217` map in the domain is the only
      source of minor digits; exposed by `GET /currencies` so the FE does not keep a second copy;
      upper bound 999 999 999 999 minor units | Alternatives: `ext-intl` / CLDR digits (rejected:
      not installed, CLDR differs from ISO for some currencies); moneyphp (rejected: a dependency
      for one map) | Consequences: the map is updated by hand when ISO 4217 changes.

ADR-5 | Status: accepted | Context: type checked by content (FR-3, NFR-8) | Decision: magic-byte
      detection of the first 8 bytes in `MediaType::fromSignature`; storage extension from the
      detected type | Alternatives: `ext-fileinfo` (rejected: not in the images and it accepts
      many more types than the three); trusting the client type (rejected: OWASP) |
      Consequences: a polyglot can pass; mitigated by serving with `nosniff`, a per-type CSP
      (`default-src 'none'` for every file, plus `sandbox` for images; PDFs without `sandbox`
      because browsers refuse to render a sandboxed PDF, and PDF scripts run only inside the
      browser's isolated PDF viewer) and `Content-Disposition` (NFR-9).

ADR-6 | Status: accepted | Context: 100+ concurrent uploads per user, streaming, PHP-FPM is the
      scarce resource (FR-43, NFR-27, NFR-36) | Decision: nginx keeps `fastcgi_request_buffering on`
      (spool to its temp disk, 128 KiB memory buffer), PHP copies the temp file to the shared
      folder in 8 KiB chunks | Alternatives: `fastcgi_request_buffering off` (rejected: an FPM
      worker would be held for the whole client transfer, so slow clients exhaust the pool); a
      direct-to-storage presigned upload (rejected: no object store in this stack) |
      Consequences: an extra local disk write in nginx; neither nginx nor PHP buffers in memory.

ADR-7 | Status: accepted | Context: downloads must not pass through PHP in production, but dev and
      e2e run Vite, which ignores `X-Accel-Redirect` (FR-22, FR-43) | Decision:
      `FileResponseFactory` with `app.file_delivery`: `x_accel` in prod and test (integration
      tests assert the header and target), `stream` (`BinaryFileResponse`) in dev (e2e asserts
      the bytes); the internal location `/_documents/` aliases the read-only mount; the target is
      built from the stored key only | Alternatives: always stream (rejected: PHP workers held per
      download); nginx in dev (rejected: compose files are outside the pipeline scope) |
      Consequences: the prod path is proven by the smoke test (NFR-24).

ADR-8 | Status: accepted | Context: idempotent uploads under retries and races (FR-12, NFR-17) |
      Decision: client UUID per file in `Idempotency-Key`; unique `(owner_id, idempotency_key)`;
      sha256 of the content stored; same key + same content → 200 with the original and
      `Idempotent-Replayed: true`; same key + other content → 409; keys kept for the document's
      life | Alternatives: a separate idempotency table with TTL (rejected: one more write and a
      purge job for no gain); content-hash dedup (rejected: the same file uploaded twice on
      purpose must create two documents) | Consequences: a key becomes reusable after its
      document is deleted.

ADR-9 | Status: accepted | Context: files and rows must stay consistent (NFR-16) | Decision: upload
      writes the file first (atomic rename) then the row, deleting the file on a failed insert;
      delete removes the row first, then the file; leftovers are removed by the bounded
      `app:documents:sweep-orphans` command (looks up file names = document ids by PK); no FK
      from `documents.owner_id` to Identity's `users` | Alternatives: row first with a "pending"
      state (rejected: an extra update per upload and a visible half state); a cross-context FK
      (rejected: context owns its data) | Consequences: a crash may leave a file for ≤ one sweep
      interval; never a row without a file.

ADR-10 | Status: accepted | Context: replacing up to 200 items in a constant number of queries
      (NFR-32, T-14) while `DatabaseSchemaTest` checks migrations against the mapping | Decision:
      items and VAT lines are domain value objects inside `DocumentLines`, written by
      `DbalDocumentLinesRepository` (delete + one multi-row insert per table, in a transaction
      with a row lock on the document); the tables are described to Doctrine by schema-only
      mapped rows `DocumentItemRow` and `VatLineRow` in Infrastructure | Alternatives: ORM
      collections (rejected: one INSERT per item); a schema filter (rejected: hides tables from
      the schema test) | Consequences: two mapped classes that are never hydrated.

ADR-11 | Status: accepted | Context: list newest first over millions of rows, filter, count
      (FR-17, FR-19, NFR-30, NFR-31) | Decision: keyset by `id DESC` (UUID v7 = creation order)
      on `(owner_id, id)` and `(owner_id, status, id)`; opaque versioned cursor carrying id and
      filter; page 25/max 100; draft count capped at 10 000 by a covering-index subquery
      (`draftCountCapped`, UI shows "10 000+"); summary on its own endpoint | Alternatives: OFFSET
      (rejected: deep scans); a maintained counter table (rejected: a hot row per user updated by
      every upload and completion, drift on failures); exact unbounded COUNT (rejected: unbounded
      work for heavy users) | Consequences: no "page n of m"; the count is exact up to 10 000.

ADR-12 | Status: accepted | Context: per-user and per-IP limits on a stateless tier (FR-44) |
      Decision: `symfony/rate-limiter` with the `cache.adapter.doctrine_dbal` pool (MySQL,
      `cache_items`), limits in the table above | Alternatives: Redis (rejected for now: no Redis
      service and compose files are outside the pipeline scope; the 10× remedy); APCu/local
      (rejected: per replica, not shared) | Consequences: two small MySQL writes per limited
      request; limits are approximate under races (no lock).

ADR-13 | Status: accepted | Context: CSRF of cookie-authenticated mutations, including multipart,
      which is a "simple" request (NFR-10) | Decision: `SameSite=Strict` cookie plus
      `SameOriginRequestSubscriber`: for POST/PUT/PATCH/DELETE under `/api`, reject when
      `Sec-Fetch-Site` is present and not `same-origin`, or `Origin` is present and not the
      request origin → 403 `cross_origin_request` | Alternatives: synchroniser tokens (rejected:
      stateful, a token in JavaScript); SameSite alone (rejected: same-site subdomain attacks and
      old browsers) | Consequences: non-browser clients without these headers pass (they hold no
      victim cookie).

ADR-14 | Status: accepted | Context: vendor dedup by tax id else name, concurrent creation (FR-36,
      FR-37) | Decision: `POST /vendors` find-or-create by `INSERT IGNORE` on
      `uniq_vendors_owner_tax_id` and `uniq_vendors_owner_untaxed_name` (name key only for
      vendors without a tax id, so two shops of a chain with different NIPs coexist); details
      reference a vendor by id only | Alternatives: vendor fields inside `PUT …/details`
      (rejected: two input shapes and find-or-create logic in two places); a generated column
      (rejected: does not round-trip through the schema test) | Consequences: one extra request
      when the user creates a vendor.

ADR-15 | Status: accepted | Context: document-ocr follows and must only add (NFR-38, FR-33) |
      Decision: status TINYINT with reserved numbers 3, 4; `refreshStatus()` only promotes to
      complete; the list/filter/count take any status; detail fields nullable; `ReplaceDocumentLines`
      and `CompleteDocumentDetails` are HTTP-free use cases; the FE label map falls back for
      unknown statuses. document-ocr adds `symfony/messenger`, a `DocumentUploaded` message
      dispatched after the insert in `UploadDocument`, a worker and suggestion fields |
      Alternatives: building a queue now (rejected: out of scope by the human) | Consequences:
      none for this run.

ADR-16 | Status: accepted | Context: 100+ `File` objects in a background queue with Redux's
      serialisability checks (FR-7, NFR-22) | Decision: a module-level `fileRegistry` Map keyed by
      the per-file UUID (also the idempotency key); Redux holds descriptors in an entity adapter;
      a 3-worker saga pool over a channel; progress throttled to 5 % steps; list refresh throttled
      to 2 s | Alternatives: `File` in the store (rejected: non-serialisable); Web Worker / Service
      Worker uploads surviving reloads (rejected: not required, FR-11) | Consequences: a reload
      drops unsent files, as accepted.

ADR-17 | Status: accepted | Context: frontend modules and file-size limits (NFR-3, NFR-4) |
      Decision: four business modules (`uploads → documents → categories, vendors`), the app layer
      composes `DocumentsPage`; dependency one-way | Alternatives: one `documents` module
      (rejected: reducers and sagas exceed 300 lines and mix concerns); documents depending on
      uploads (rejected: cycle with the kind type) | Consequences: `uploads` imports
      `DocumentKind` and `documentsChanged` from `@/features/documents`.

ADR-18 | Status: accepted | Context: a two-level category hierarchy with a seeded taxonomy, own
      categories at either level, names unique among siblings, sums by a top-level category
      including its subcategories (FR-35, FR-45, FR-47, NFR-39, Q-13) | Decision: adjacency list
      `categories.parent_id` (FK, RESTRICT) plus `sibling_scope BINARY(16) NOT NULL` (= parent id
      or the nil UUID) because MySQL unique indexes treat NULL `parent_id` values as distinct;
      unique `uniq_categories_owner_scope_name (owner_id, sibling_scope, name)` with the
      `utf8mb4_0900_ai_ci` collation (case- and accent-insensitive siblings; system rows, owner
      NULL, are kept unique by the seed); `idx_categories_parent_id`; depth checked in the
      domain (`CategoryTooDeep`), categories immutable and never moved so depth cannot change;
      a top-level scope expands by one `WHERE id = ? OR parent_id = ?` query in
      `CategoryRepository::scopeOf()`, the single owner of the "includes subcategories" rule;
      the frontend gets flat rows with `parentId` and builds the tree in a selector |
      Alternatives: a generated column for the scope (rejected: does not round-trip through the
      schema test, as in ADR-14); a closure table or recursive CTE (rejected: YAGNI for a fixed
      depth of two); a nested-set model (rejected: costly inserts, no benefit at two levels);
      SMALLINT ids for the seeded dictionary (rejected, ADR-2); a separate `parent_name` copy on
      documents (rejected: denormalised, the join is an `eq_ref`) | Consequences: one extra
      column the domain must fill correctly (a mapping test covers it); deeper trees would need
      a new design (not requested).

ADR-19 | Status: accepted | Context: item discount and line total as printed with only bound
      checks (FR-46, Q-12 (b)), exact integers only (NFR-19), quantity in thousandths |
      Decision: `LineAmountBound::of(Quantity, unitPriceMinor)` computes round-half-up of
      quantity × unit price with integer arithmetic (`whole × p + intdiv(frac × p + 500, 1000)`),
      saturating at the `Money` maximum before an overflow; the domain checks
      `0 ≤ discount ≤ bound` and `0 ≤ lineTotal ≤ bound`; `discount_minor` defaults to 0; the
      line total is stored as entered, never recomputed; the frontend mirrors the bound on
      `bigint` for hints only | Alternatives: `bcmath`/`brick/math` (rejected: a new dependency
      for one multiplication that fits in 64-bit after the split); an equality check
      `lineTotal = q × p − discount` (rejected by the human: shops round per line differently);
      float (rejected: NFR-19) | Consequences: inconsistent but plausible lines are accepted; the
      document total stays authoritative and the UI shows the difference.
```

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Polyglot or active PDF served from the app origin (NFR-9) | magic-byte check; `nosniff`, CSP `default-src 'none'` on every file (+ `sandbox` for images; not for PDFs, which browsers would refuse to render), `private, no-store`, set by PHP and repeated in the nginx internal location; PDF scripts run only inside the browser's isolated PDF viewer, without access to the app origin's DOM or cookies; downloads default to `attachment` in the list |
| System category names are permanent keys (FR-47) | the API returns the stable English key; Polish labels live only in `SYSTEM_CATEGORY_LABELS` (FE), so wording changes need no migration; renaming or removing a key later needs a reviewed data migration |
| Collation vs. normalisation of category names (Q-13) | the domain trims and collapses spaces; `utf8mb4_0900_ai_ci` makes case and accent variants (e.g. "Kawa", "kawa", "KÁWA") collide among siblings, so the unique index and `findInScope` agree; a collision returns the existing own category (200) or 422 for a system name, never a duplicate |
| Look-alike own categories (e.g. own "fuel " under transport, or "Fuel" top-level) | sibling uniqueness covers the same scope; a same name at another level is allowed by decision; the picker shows the parent next to every subcategory so the user sees the difference |
| `ExpenseQuery::itemTotals` cost grows with the owner's complete documents | no endpoint uses it in this run; expense-insights adds a time range (served by `(owner_id, status, id)` with UUID v7 time order) or a per-month rollup if its budget requires |
| Taxonomy depth assumed to be two everywhere (scope query, picker) | the domain rejects a third level (`CategoryTooDeep`); categories are never moved; an integration test proves the rejection |
| `X-Accel-Redirect` drops PHP headers | headers repeated in `location /_documents/`; smoke test asserts them (T-24) |
| Retry races create duplicates (NFR-17) | DB unique constraint + sha256 replay check; loser deletes its own file |
| Orphaned files after crashes (NFR-16) | file-first/row-second; delete row-first; bounded sweeper by PK lookup |
| `post_max_size` overflow yields an empty request, nginx 413 is HTML | backend detects `CONTENT_LENGTH` > limit → JSON 413; client maps any 413 to "file too large" |
| Shared folder not writable by `www-data` in prod (FR-29) | prod image creates and chowns the mount point; host folder permissions documented in `be-changes.md` |
| Integration tests pollute the dev folder | test env storage `var/test-documents`, cleaned per test |
| Disk exhaustion by a compromised account (no quota, Q-7) | upload rate limits per user and IP; 10 MB cap; monitoring of the folder size is an ops task |
| Rate-limit writes load MySQL | small PK upserts; Redis is the documented 10× step |
| Large draft counts | capped count (10 000) on a covering index |
| Time zone of "today" differs for users abroad | Europe/Warsaw by decision; documented in the API description |
| UUID v7 ties within one millisecond reorder the list slightly | accepted (research); the cursor still yields each row once |
| PII in logs (NFR-11) | fixed event names and id-only context; a test greps the log of a 100-upload run |
| Re-render storms with 100 files (NFR-22) | entity adapter, 5 % progress steps, bounded panel rows, throttled refresh |
| `tinyint` mapping type captures any future boolean column | documented in ADR-3; no boolean columns exist |
| Single nginx upstream `backend:9000` resolves one replica | scaling replicas needs an nginx `upstream` with a resolver; a deployment change noted for ops |
