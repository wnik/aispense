---
feature: document-upload
stage: architecture
status: DONE
---

# Architecture: document-upload

Designed from `research.md`, `plan.md` and `correctness-matrix.md` as revised on 2026-12-06:
bulk background upload, documents that start as drafts, idempotent uploads, and a status that the
later `document-ocr` feature only adds to. Requirement IDs (FR-n, NFR-n, FP-n) and task IDs (T-n)
refer to those artifacts. Every value the matrix calls "the contract" or "the architect's limit" is
fixed here; the table "Fixed values" in `## Data contracts` lists them in one place.

## Overview

```
aispense/
├── backend/                                   PHP 8.5 / Symfony 7 / Doctrine / MySQL
│   ├── Dockerfile                             dev: upload ini + PHP_CLI_SERVER_WORKERS=4
│   │                                          prod: upload ini + /app/var/documents owned by www-data
│   ├── config/
│   │   ├── routes.yaml                        + 7 document routes (id = UUID requirement)
│   │   ├── services.yaml                      + app.documents_dir, app.business_timezone,
│   │   │                                        test override; exclude */Domain/ and */Contract/
│   │   └── packages/doctrine.yaml             + XML mapping "Document"
│   ├── deptrac.contexts.yaml                  + layers Document, DocumentContract
│   ├── migrations/Version2026120xxxxxxx.php   + table documents (reversible)
│   └── src/
│       ├── Document/                          NEW bounded context
│       │   ├── Domain/                        Document aggregate, value objects, ports
│       │   ├── Application/                   use cases (upload, complete details, change kind,
│       │   │                                    delete, get, list, open file), FileStorage port
│       │   ├── Infrastructure/
│       │   │   ├── Http/                      7 invokable controllers + OpenAPI attributes
│       │   │   ├── Persistence/Doctrine/      DoctrineDocumentRepository, Document.orm.xml
│       │   │   ├── Storage/                   FilesystemFileStorage
│       │   │   ├── Clock/                     SystemClock
│       │   │   └── Contract/                  DoctrineExpenseQuery (implements the Contract)
│       │   └── Contract/                      ExpenseQuery, Expense (for expense-insights)
│       ├── Identity/
│       │   ├── Contract/                      NEW CurrentUser (id of the signed-in user)
│       │   └── Infrastructure/Security/       + SecurityCurrentUser implements CurrentUser
│       └── Shared/
│           ├── Domain/                        NEW ValidationFailed, Violation, ResourceNotFound
│           └── Infrastructure/Http/           ApiError (+ reason, violations), ApiProblem,
│                                                ApiExceptionSubscriber (+ new mappings),
│                                                SameOriginRequestSubscriber (CSRF)
├── frontend/                                  React 19 / RTK / typed-redux-saga / Vite
│   ├── nginx.conf                             client_max_body_size 11m, JSON 413
│   └── src/
│       ├── app/                               store.ts, rootSaga.ts, appPages.ts (+Documents),
│       │                                        paths.ts (+DOCUMENTS_PATH), AppLayout (+UploadPanel)
│       ├── features/
│       │   ├── users/                         unchanged; exports sessionEnded
│       │   └── documents/                     NEW: page, list, details dialog, upload queue, panel
│       └── shared/
│           ├── api/apiFailure.ts              + kinds, reason, violations, isRetryable
│           └── ui/                            + drop zone, progress bar, select, date field,
│                                                switch, pagination, modal dialog, status badge,
│                                                live region; Button danger; EmptyState action
├── smoke/prod-smoke.sh                        + multipart upload, replay, download, details, delete
└── docker-compose*.yml                        unchanged (the documents volume already exists)
```

Runtime view:

```
Browser ──HTTPS /api + __Host-jwt──▶ nginx (prod, 11m) / Vite proxy (dev)
   │  documents module: upload queue (3 workers)         │
   │  one multipart POST per file + Idempotency-Key      ▼
   │                                          Symfony API ── Document context ──▶ MySQL (documents)
   │                                                 │            │
   │                                                 │            └─FileStorage─▶ /app/var/documents
   │                                                 └─ Identity Contract (CurrentUser → users.id)
```

## Architecture diagram

Changed in `README.md` between the `architecture-diagram` markers (NFR-25):

- Added the frontend module `src/features/documents` (Documents page with the needs-details
  filter and count, details form, background upload queue with 3 parallel transfers, retries and
  the `Idempotency-Key`, and the progress panel shown by the app layout).
- Added the bounded context `Document` (draft and complete documents, idempotent upload, owner-only
  access, its Contract: complete documents as expenses).
- Added the data store `documents` volume (`/app/var/documents`) reached through the storage port.
- Added the edges: `app → documents` (public API), `documents → users` (the `sessionEnded` action
  through the users public API), `documents → src/shared`, `Document → Identity` (through the new
  `Identity/Contract` `CurrentUser`), `Document → Shared`, `Document → MySQL` and
  `Document → documents volume`.
- Updated the labels: the proxy now states the 11 MB body limit; the app node names the Documents
  navigation entry; the Shared kernel names the field-level errors and the same-origin check.

Kept: the user, the developer and Swagger UI, `src/app`, `src/features/users`, `src/shared`, the
proxy, Identity, Shared and MySQL. Nothing was removed.

## Backend components

### Context map

| Context | Status | Uses | Through |
|---|---|---|---|
| `Document` | **new** (register `Document` and `DocumentContract` in `deptrac.contexts.yaml`; ruleset `Document: [DocumentContract, IdentityContract, Shared]`, `DocumentContract: [Shared]`) | Identity | `App\Identity\Contract\CurrentUser` |
| `Document` | | Shared | `Shared\Domain` exceptions, `Shared\Infrastructure\Http` error rendering and OpenAPI components |
| `Identity` | existing; gains `Contract/` | Shared | unchanged |
| (later) expense-insights context | not built | Document | `App\Document\Contract\ExpenseQuery` |

No integration events are introduced. No context reads another's tables (FP-24, NFR-1).

### Document context (`backend/src/Document/`)

**Domain** (`App\Document\Domain`, no Symfony or Doctrine; PHP core only):

| Element | Kind | Invariants and behaviour | Requirements |
|---|---|---|---|
| `Document` | aggregate root (entity) | Created only by `Document::upload(DocumentId, OwnerId, DocumentKind, StoredFileMetadata, IdempotencyKey, DateTimeImmutable $uploadedAt)` with status `DetailsMissing` and all five detail fields null. `completeDetails(ExpenseDetails)` sets all five fields at once and status `Complete` (works for a draft and for a complete document: edit). `changeKind(DocumentKind)`. Owner, file metadata, id, idempotency key and upload time have no setters. `details(): ?ExpenseDetails` returns the value object only when status is `Complete`. `isOwnedBy(OwnerId)`. | FR-1, FR-4, FR-13, FR-14, FR-16, NFR-2 |
| `DocumentId` | value object | UUID v4 string generated with `random_bytes` (`DocumentId::generate()`), validated by `fromString`. Also the storage key (no client input in paths). | NFR-8, FR-24 |
| `OwnerId` | value object | positive int (the `users.id` from `Identity/Contract`). | FR-24, NFR-7 |
| `DocumentKind` | backed enum | `receipt`, `invoice`, `bill`; `DocumentKind::default()` = `receipt`. | FR-4 |
| `DocumentStatus` | backed enum | `details_missing`, `complete`. Only `Document` changes it; never read from a request. `isExpense()` is `true` only for `Complete`. Values are added by `document-ocr`, never renamed. | FR-13, FR-25, T-18 |
| `ExpenseDetails` | value object | Built by `ExpenseDetails::fromInput(?string amount, ?string currency, ?string date, ?string vendor, ?string category, DateTimeImmutable $today)`: validates all five, collects **every** violation and throws one `Shared\Domain\ValidationFailed`; a missing field is a violation (all-or-nothing, FP-10). Omitted currency becomes `PLN`. | FR-14, NFR-2, FP-9, FP-10 |
| `Amount` | value object | string matching `^\d{1,10}(\.\d{1,2})?$`, greater than 0, normalised to two decimals (`12.5` → `12.50`); upper bound `9999999999.99`; no float anywhere. | FR-14, NFR-19 |
| `CurrencyCode` | value object | three upper-case letters contained in the list of active ISO 4217 alphabetic codes held as a constant in this class (the single owner of the list). | FR-14 |
| `ExpenseDate` | value object | strict `Y-m-d`, a real calendar date (`2026-02-30` rejected), not after `$today` (the business time zone, ADR-17). | FR-14 |
| `VendorName` | value object | trimmed, 1–120 characters (multibyte), no control characters. | FR-14 |
| `ExpenseCategory` | backed enum | `groceries`, `restaurants`, `transport`, `utilities`, `housing`, `health`, `entertainment`, `shopping`, `other`. | FR-14 |
| `StoredFileMetadata` | value object | `MediaType`, byte size (1 … `MAX_BYTES`), SHA-256 of the content, original file name (display only). Factory `fromUpload(int $size, string $head, string $sha256, string $clientName)` throws `FileTooLarge` (size > `MAX_BYTES` = 10 485 760) or `UnsupportedFileType`, and a `ValidationFailed` on field `file` for an empty file. The client name is sanitised: base name only, control characters removed, cut to 255 bytes, `document` when empty. | FR-2, FR-3, FR-6, NFR-8 |
| `MediaType` | backed enum | `image/jpeg`, `image/png`, `application/pdf`; `fromSignature(string $head)` decides by magic bytes only: JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, PDF `25 50 44 46 2D` (`%PDF-`). `extension()` gives `jpg`, `png`, `pdf` for download names. | FR-3 |
| `IdempotencyKey` | value object | 16–64 characters of `[A-Za-z0-9_-]` (the client sends a UUID). | FR-12, NFR-17 |
| `FileTooLarge`, `UnsupportedFileType` | domain exceptions | mapped to 413 and 415 in Infrastructure. | FR-2, FR-3, NFR-13 |
| `DocumentNotFound` | domain exception | extends `Shared\Domain\ResourceNotFound` (404). Thrown for an unknown id **and** for another owner's document: the same exception, so the same response. | FR-24, FP-5 |
| `DuplicateIdempotencyKey` | domain exception | thrown by the repository adapter when the unique constraint `(owner_id, idempotency_key)` rejects an insert. | NFR-17 |
| `DocumentRepository` | port | `save(Document)` (persist and flush, one transaction), `remove(Document)` (remove and flush), `ofId(DocumentId, OwnerId): ?Document`, `ofIdempotencyKey(OwnerId, IdempotencyKey): ?Document`, `page(OwnerId, PageRequest, bool $needsDetailsOnly): DocumentPage`. | NFR-15, NFR-17 |
| `PageRequest`, `DocumentPage` | value objects | `PageRequest(page ≥ 1, perPage 1–100)`; `DocumentPage(list<Document> items, int totalItems, int needsDetailsCount)`. | FR-17, FR-19 |
| `Clock` | port | `today(): DateTimeImmutable` (date in the business time zone) and `now(): DateTimeImmutable` (UTC). | FR-14 |

**Application** (`App\Document\Application`, may use `Psr\Log`; each use case one invokable class):

| Use case | Input → output | Transaction and idempotency | Requirements |
|---|---|---|---|
| `UploadDocument` | `UploadDocumentCommand(OwnerId, ?string kind, string idempotencyKey, IncomingFile)` → `UploadResult(Document, bool replayed)` | Sequence in ADR-5. Idempotent by `(owner, key)`: an existing document with the same SHA-256 is returned with `replayed = true`; a different SHA-256 throws `IdempotencyKeyReused`. | FR-1–FR-4, FR-6, FR-11, FR-12, NFR-16, NFR-17 |
| `CompleteDocumentDetails` | `CompleteDocumentDetailsCommand(OwnerId, DocumentId, ?string amount, ?string currency, ?string date, ?string vendor, ?string category)` → `Document` | load → `ExpenseDetails::fromInput` → `Document::completeDetails` → `save` (one UPDATE). Same input → same state (idempotent). Callable without HTTP: the entry point `document-ocr`'s confirm step reuses. | FR-13, FR-14, FR-16, T-18, FP-15 |
| `ChangeDocumentKind` | `(OwnerId, DocumentId, string kind)` → `Document` | one UPDATE; idempotent. | FR-16 |
| `DeleteDocument` | `(OwnerId, DocumentId)` → void | `remove` (row first, committed), then `FileStorage::delete`; a failure of the file delete is logged as `document.file_orphaned` and the call still succeeds. A second delete → `DocumentNotFound` (404). | FR-23, NFR-16, FP-6 |
| `GetDocument` | `(OwnerId, DocumentId)` → `Document` | read only. | FR-24 |
| `ListDocuments` | `(OwnerId, PageRequest, bool needsDetailsOnly)` → `DocumentPage` | read only; two queries (ADR-10). | FR-17, FR-19, NFR-15 |
| `OpenDocumentFile` | `(OwnerId, DocumentId)` → `OpenedFile(Document, resource stream)` | read only. | FR-22 |
| `FileStorage` (port) | `store(DocumentId, string $sourcePath): void`, `open(DocumentId): resource`, `delete(DocumentId): void`; throws `StorageFailed` | — | FR-26 |
| `IncomingFile` (DTO) | `path`, `size`, `head` (first 8 bytes), `sha256`, `clientName`, `uploadError` (bool: PHP rejected it as too large) | — | FR-3 |
| `IdempotencyKeyReused` | application exception → 422 `idempotency_key_reused` | — | FP-4 |

Logging (NFR-11): use cases log through `Psr\Log\LoggerInterface` with only generated identifiers
and outcomes: `document.uploaded` `{document_id, outcome: created|replayed}`,
`document.upload_rejected` `{reason: file_too_large|unsupported_media_type|validation_failed|idempotency_key_reused}`,
`document.details_completed` `{document_id}`, `document.kind_changed` `{document_id}`,
`document.deleted` `{document_id}`, `document.file_orphaned` `{document_id}`,
`document.storage_failed` `{document_id}`. Never the owner email, file name, file bytes, vendor,
amount or idempotency key; exception messages carry none of them either.

**Infrastructure** (`App\Document\Infrastructure`):

| Adapter | Responsibility | Requirements |
|---|---|---|
| `Http\UploadDocumentController` | `POST /api/documents`; reads the `Idempotency-Key` header and the parts `file`, `kind`; rejects any other part and more than one file (422); detects a body dropped by `post_max_size` (empty request with `CONTENT_LENGTH` above the ini value) → 413; maps `FileTooLarge` → 413, `UnsupportedFileType` → 415, `IdempotencyKeyReused` → 422 by throwing `ApiProblem`; answers 201 + `Location`, or 200 + `Idempotent-Replayed: true`. | FR-1–FR-4, FR-12, NFR-12, NFR-13 |
| `Http\UploadedFileReader` | turns a Symfony `UploadedFile` into `IncomingFile` (`hash_file('sha256')`, first 8 bytes via `fopen`/`fread`, PHP upload error → `uploadError`). Keeps the controller within 40 lines per method. | FR-3 |
| `Http\ListDocumentsController` | `GET /api/documents?page&perPage&needsDetails`; strict parsing (422 on bad values). | FR-17, FR-19, FP-7 |
| `Http\ShowDocumentController` | `GET /api/documents/{id}` | FR-24 |
| `Http\CompleteDocumentDetailsController` | `PUT /api/documents/{id}/details` | FR-14, FR-16 |
| `Http\ChangeDocumentKindController` | `PATCH /api/documents/{id}` (body `{kind}` only) | FR-16 |
| `Http\DeleteDocumentController` | `DELETE /api/documents/{id}` → 204 | FR-23 |
| `Http\DownloadDocumentFileController` | `GET /api/documents/{id}/file?disposition=inline|attachment`; `StreamedResponse` with the headers of ADR-11. | FR-22, NFR-9 |
| `Http\JsonBody` | decodes a JSON object body and rejects unknown properties (one helper for PUT and PATCH, DRY). | FP-12, NFR-13 |
| `Http\DocumentRepresentation` | the one serializer of `Document` → JSON (`Document` schema) and of `DocumentPage` → `DocumentPage` schema; also holds the OpenAPI `#[OA\Schema]` attributes. | FR-18, FR-28 |
| `Persistence\Doctrine\DoctrineDocumentRepository` | implements `DocumentRepository` with the `ManagerRegistry`; `save` catches `UniqueConstraintViolationException`, calls `resetManager()` (the ORM closes the manager on a failed flush) and throws `DuplicateIdempotencyKey`; `page` runs one aggregate count query and one item query (ADR-10). | NFR-15, NFR-17 |
| `Persistence\Doctrine\Document.orm.xml` (+ embedded fields mapped as columns) | XML mapping of the aggregate: enums through `enum-type`, `amount` as `decimal(12,2)` (PHP string), `expense_date` as `date_immutable`, `uploaded_at` as `datetime_immutable`. | NFR-18, NFR-19 |
| `Storage\FilesystemFileStorage` | implements `FileStorage` under `%app.documents_dir%`: writes `<id>.part` then `rename()` to `<id>` (atomic), mode `0640`, creates the directory if missing; the path is built from `DocumentId` only. | FR-26, FR-27, NFR-8 |
| `Clock\SystemClock` | implements `Clock` with `%app.business_timezone%`. | FR-14 |
| `Contract\DoctrineExpenseQuery` | implements `App\Document\Contract\ExpenseQuery` with one DQL query `status = complete` on the owner and date range. | FR-25 |

Routes (`config/routes.yaml`, `id` requirement = UUID regex, so a malformed id is the router's 404, FP-7):

| Name | Method and path | Controller |
|---|---|---|
| `api_documents_upload` | `POST /api/documents` | `UploadDocumentController` |
| `api_documents_list` | `GET /api/documents` | `ListDocumentsController` |
| `api_documents_show` | `GET /api/documents/{id}` | `ShowDocumentController` |
| `api_documents_change_kind` | `PATCH /api/documents/{id}` | `ChangeDocumentKindController` |
| `api_documents_delete` | `DELETE /api/documents/{id}` | `DeleteDocumentController` |
| `api_documents_details_put` | `PUT /api/documents/{id}/details` | `CompleteDocumentDetailsController` |
| `api_documents_file` | `GET /api/documents/{id}/file` | `DownloadDocumentFileController` |

**Contract** (`App\Document\Contract`, plain PHP):

- `ExpenseQuery` (interface): `completeExpensesOf(int $ownerId, DateTimeImmutable $from, DateTimeImmutable $to): list<Expense>` (bounded by a date range, so it never loads a whole history).
- `Expense` (readonly DTO): `documentId`, `date` (`Y-m-d`), `amount` (string, two decimals), `currency`, `vendor`, `category`, `kind`.
- Only documents with status `complete` are expenses (FR-25). No endpoint uses it in this run;
  T-13 proves it through the kernel service in an integration test.

**Configuration**

- `services.yaml`: parameters `app.documents_dir: '%kernel.project_dir%/var/documents'` (= `/app/var/documents`, the `documents` volume, FR-27) and `app.business_timezone: 'Europe/Warsaw'`; `when@test`: `app.documents_dir: '%kernel.project_dir%/var/test-documents'`, emptied by `ApiTestCase` after each test (T-3). Exclude `../src/*/Domain/` and `../src/*/Contract/` from service registration (value objects are not services; the ports are interfaces bound to their adapters by autowiring aliases).
- `doctrine.yaml`: mapping `Document` (`type: xml`, `dir: src/Document/Infrastructure/Persistence/Doctrine`, `prefix: App\Document\Domain`).
- `backend/Dockerfile` both stages: `conf.d/zz-uploads.ini` with `upload_max_filesize = 10M`, `post_max_size = 11M`; dev stage `ENV PHP_CLI_SERVER_WORKERS=4`; prod stage `mkdir -p var/documents && chown -R www-data:www-data var` (FR-29). `ext-fileinfo` is not needed (ADR-6).
- No new Composer package.

### Identity context (changes)

- **New** `App\Identity\Contract\CurrentUser` (interface): `id(): int`, the `users.id` of the authenticated user.
- **New** `App\Identity\Infrastructure\Security\SecurityCurrentUser implements CurrentUser`: reads the user identifier (email claim) from Symfony `Security` and loads `users.id` by the unique email (one indexed query per request). No authenticated user, or a token whose user no longer exists → `AuthenticationCredentialsNotFoundException` → 401.
- Nothing else in Identity changes (NFR-26).

### Shared kernel (changes; no business rule)

- **New** `App\Shared\Domain\Violation` (`field`, `message`) and `App\Shared\Domain\ValidationFailed` (exception holding `list<Violation>`), `App\Shared\Domain\ResourceNotFound` (abstract exception). Generic carriers that any context's domain may throw.
- **New** `App\Shared\Infrastructure\Http\ApiProblem` (extends `HttpException`; adds `reason`, a safe human `message` and optional violations).
- `ApiError`: two optional properties, `reason` (string) and `violations` (array of `{field, message}`). Existing responses do not carry them, so their shape is unchanged (NFR-26).
- `ApiExceptionSubscriber`: renders `ApiProblem`; maps `ValidationFailed` → 422 `validation_failed` with violations and `ResourceNotFound` → the existing 404 body.
- **New** `SameOriginRequestSubscriber` (ADR-12): for `POST`, `PUT`, `PATCH`, `DELETE` under `/api`, rejects a request whose `Sec-Fetch-Site` is present and not `same-origin`, or (without `Sec-Fetch-Site`) whose `Origin` is present and differs from the request's scheme, host and port → 403 `cross_origin_request`.
- `ApiDefinition`: new shared responses `ValidationFailed` (422), `PayloadTooLarge` (413), `UnsupportedMediaType` (415), `Forbidden` (403, cross-origin).

## Frontend components

### Module `frontend/src/features/documents/` (new)

**Public API (`index.ts`)**: `DocumentsPage`, `UploadPanel`, `documentsReducer`, `documentsSaga`,
types `DocumentsState`. Nothing else is imported from outside the module.

**`types.ts`**

- Contract types: `DocumentKind = 'receipt' | 'invoice' | 'bill'`; `KnownDocumentStatus = 'details_missing' | 'complete'`; `DocumentStatus = KnownDocumentStatus | (string & {})` (an unknown future status renders as text, FP-16); `ExpenseCategory` (nine values); `DocumentDto` and `DocumentPageDto` (exactly the JSON of `## Data contracts`, `amount` a `string | null`, never a number, NFR-19); `DetailsInput`; `ListQuery { page: number; needsDetailsOnly: boolean }`.
- Constants: `MAX_FILE_BYTES = 10_485_760`, `PAGE_SIZE = 20`, `UPLOAD_CONCURRENCY = 3`, `UPLOAD_RETRY_DELAYS_MS = [1000, 2000, 4000]`, `UPLOAD_TIMEOUT_MS = 120_000`, `PROGRESS_STEP_PERCENT = 5`, `LIST_REFRESH_THROTTLE_MS = 2000`, `PANEL_ROW_LIMIT = 50`.
- State types: `ListState { status: 'idle' | 'loading' | 'loaded' | 'failed'; query: ListQuery; page: DocumentPageDto | null; error: string | null }`; `EditorState { documentId: string | null; status: 'idle' | 'saving' | 'failed'; fieldErrors: Partial<Record<keyof DetailsInput, string>>; error: string | null }`; `DeletionState { documentId: string | null; status: 'idle' | 'deleting' | 'failed'; error: string | null }`; `UploadItem { id: string /* also the Idempotency-Key */; fileName: string; size: number; kind: DocumentKind; state: 'waiting' | 'uploading' | 'done' | 'failed' | 'rejected'; percent: number; attempt: number; reason: UploadRejectReason | null }`; `UploadRejectReason = 'too_large' | 'unsupported_type' | 'invalid' | 'retries_exhausted'`; `DocumentsState { list; editor; deletion; uploads: EntityState<UploadItem, string> }`.

**`fileRegistry.ts`** (module service, ADR-14): a `Map<string, File>` outside the store with `register(files: readonly File[]): FileDescriptor[]` (generates `crypto.randomUUID()` per file), `get(id)`, `remove(id)`, `clear()`. Components call `register` and dispatch only the serialisable descriptors.

**`fileCheck.ts`** (pure functions, used by the saga): `checkFile(file): Promise<UploadRejectReason | null>`: size > `MAX_FILE_BYTES` → `too_large`; the first 8 bytes (`file.slice(0, 8).arrayBuffer()`) not a JPEG, PNG or PDF signature → `unsupported_type`. A convenience only; the server decides (FR-3).

**`api.ts`** (all through `@/shared/api/client`, cookie only, NFR-6):
`fetchDocuments(query, signal)`, `uploadDocument({ file, kind, key }, { signal, onProgress })` (multipart, header `Idempotency-Key`, `timeout: UPLOAD_TIMEOUT_MS`, axios `onUploadProgress`), `putDetails(id, input)`, `patchKind(id, kind)`, `deleteDocument(id)`, and `fileUrl(id, disposition)` which only builds `/api/documents/{id}/file?disposition=…` for links.

**`redux/actions.ts`**: `listRequested(ListQuery)`, `listLoaded(DocumentPageDto)`, `listFailed(message)`;
`editorOpened(id)`, `editorClosed()`, `detailsSubmitted({ id, input })`, `detailsSaved(DocumentDto)`, `detailsRejected(fieldErrors)`, `detailsFailed(message)`;
`kindChangeRequested({ id, kind })`, `kindChanged(DocumentDto)`, `kindChangeFailed({ id, message })`;
`deleteRequested(id)`, `deleteCancelled()`, `deleteConfirmed()`, `deleted(id)`, `deleteFailed(message)`;
`filesSelected({ files: FileDescriptor[]; kind })`, `uploadRejected({ id, reason })`, `uploadQueued(id)`, `uploadStarted({ id, attempt })`, `uploadProgressed({ id, percent })`, `uploadSucceeded({ id, document })`, `uploadFailed({ id })`, `uploadRetryRequested(id)`, `uploadsDismissed()`.

**`redux/reducer.ts`** (`createSlice`): the four sub-states above; `uploads` uses `createEntityAdapter` (O(1) per-file updates, NFR-22); `uploadProgressed` ignores a value that is not higher than the stored one; `kindChanged` and `detailsSaved` replace the item in the loaded page; `extraReducers` on `sessionEnded` (from `@/features/users`) resets the whole module state (FR-30).

**`redux/selectors.ts`**: `selectListState`, `selectPageItems`, `selectNeedsDetailsCount`, `selectEditor`, `selectDeletion`, `selectUploadSummary` (memoised counts per state and total, the panel's live-region text source), `selectPanelRows` (memoised; ordered rejected, failed, uploading, waiting, done; first `limit` rows), `selectHasUploads`.

**`redux/sagas.ts`** (`documentsSaga`, typed-redux-saga only):

| Watcher | Effect | Behaviour | Requirements |
|---|---|---|---|
| list | `takeLatest(listRequested)` | `call(fetchDocuments)` with an `AbortController`; on cancel (`cancelled()` in `finally`) aborts the stale request; if the page is beyond `totalPages` and > 1, `put(listRequested(page - 1))` (FP-19). | FR-17, FR-20, NFR-21 |
| refresh | `throttle(LIST_REFRESH_THROTTLE_MS, uploadSucceeded)` | re-issues the current query only when the list has been loaded; at most one list request per 2 s while 100 files finish, plus the trailing one. | FR-21 |
| details | `takeLeading(detailsSubmitted)` | `call(putDetails)`; 422 → `detailsRejected` with violations by field; 404 → message and list refresh; ends with a list refresh so the count changes. | FR-14–FR-16, NFR-21 |
| kind | `takeEvery(kindChangeRequested)` | `call(patchKind)`. | FR-16 |
| delete | `takeLeading(deleteConfirmed)` | `call(deleteDocument)`; 204 or 404 (FP-20 message) → `deleted` and list refresh. | FR-23 |
| selection | `takeEvery(filesSelected)` | for each descriptor `call(checkFile)` → `uploadRejected` or `uploadQueued` + `put(channel, id)`. | FR-5, FR-6 |
| pool | `fork` × `UPLOAD_CONCURRENCY` workers reading one `channel()` (expanding buffer) | each worker `take`s an id and `call(uploadWithRetry, id)`. | FR-7, NFR-12 |
| transfer | `uploadWithRetry` | `uploadStarted` → `call` of the upload through an `eventChannel` that emits progress (only every `PROGRESS_STEP_PERCENT`, NFR-22) and the result; transient failure (no response, timeout, 408, 429, 5xx) → `delay(UPLOAD_RETRY_DELAYS_MS[n])` and retry with the **same key**, then `uploadFailed`; 413 → `too_large`, 415 → `unsupported_type`, other 4xx → `invalid` (one request, no retry); 401 → stop (the client interceptor dispatches `sessionEnded`); on cancel aborts the request. Success → `uploadSucceeded` and `fileRegistry.remove`. | FR-8, FR-9, FR-12, FP-17 |
| manual retry | `takeEvery(uploadRetryRequested)` | `put(channel, id)` again (same key: a transfer that did land is replayed, not duplicated). | FP-18 |
| session | root loop: `fork(pool)` → `take(sessionEnded)` → `cancel(pool)` → `call(fileRegistry.clear)` → loop | cancels in-flight and waiting transfers so nothing is sent under another session. | FR-30 |

**`components/`** (function components; SCSS modules):

- `DocumentsPage`: `Page` titled "Documents"; `UploadDropZone`; `NeedsDetailsSwitch` (toggle with the count "n need details"); `DocumentList`; `Pagination`; loading (`LoadingStatus`), error (`Alert` with retry), empty (`EmptyState` with "Upload documents" action) and filter-empty states; dispatches `listRequested` on mount and on page or filter change.
- `UploadDropZone`: kind `Select` (default receipt) + `FileDropZone` (`accept="image/jpeg,image/png,application/pdf"`, `multiple`; a keyboard-operable "Choose files" button and a drop target) → `fileRegistry.register` + `filesSelected`.
- `DocumentList` / `DocumentListItem`: a list of articles; complete: date, vendor, category, amount with currency (`Intl.NumberFormat` on the string), kind, `StatusBadge`; draft: file name, "Details missing", kind, upload time, "Complete details" button; each item: view link (`fileUrl(id, 'inline')`, new tab), download link (`fileUrl(id, 'attachment')`), kind select, "Edit details", "Delete".
- `DocumentDetailsDialog`: modal form (amount text with `inputMode="decimal"`, currency text prefilled `PLN`, `DateField` with `max` = today, vendor `TextField`, category `Select`); client checks mirror the server rules for messages; server violations shown on their fields; focus to the first error; submit disabled while saving.
- `DeleteDocumentDialog`: confirmation naming the document (vendor and date, or the file name of a draft).
- `UploadPanel`: rendered by `AppLayout`; `null` when there are no uploads; a labelled `region` ("Uploads") with a summary (`n of N uploaded, x failed, y rejected`), a `ProgressBar` for the total, up to `PANEL_ROW_LIMIT` `UploadPanelRow`s and "Show more"; "Dismiss finished"; a `LiveRegion` (polite) announcing the summary at most every 5 s and at batch end (NFR-20).
- `UploadPanelRow`: file name, state text, `ProgressBar` named by the file name while uploading, reason text when rejected or failed, "Retry" when failed.

Dependencies of the module: `@/features/users` (`sessionEnded` only, public API), `@/shared/api`,
`@/shared/ui`. The users module does not depend on documents. Inside: `components → redux → api.ts → types.ts`; `fileRegistry.ts` and `fileCheck.ts` depend only on `types.ts`.

### App layer (`frontend/src/app/`)

- `routing/paths.ts`: `DOCUMENTS_PATH = '/documents'`.
- `navigation/appPages.ts`: `{ to: DOCUMENTS_PATH, label: 'Documents', icon: FileText, Page: DocumentsPage }` (FR-17).
- `layout/AppLayout.tsx`: passes `<UploadPanel />` to the new `AppShell` slot (FR-10).
- `store.ts`: `documents: documentsReducer`; default middleware checks kept (NFR-22). `rootSaga.ts`: forks `documentsSaga`.

### Shared (`frontend/src/shared/`)

- `api/apiFailure.ts`: `ApiFailureKind` gains `'tooLarge' | 'unsupportedType' | 'validation' | 'notFound' | 'forbidden' | 'rejected'`; `ApiFailure` gains `status: number | null`, `reason: string | null` and `violations: readonly { field: string; message: string }[]`; new `isRetryable(failure)` (unreachable, 408, 429, 5xx). The single owner of the retry-or-report decision. Existing callers keep working (`server` now means 5xx and unknown errors).
- `ui/`: `file-drop-zone/FileDropZone` (react-aria `DropZone` + `FileTrigger`), `progress-bar/ProgressBar` (react-aria `ProgressBar`), `select/Select`, `date-field/DateField` (native `input type="date"` with label and error association), `switch/Switch`, `pagination/Pagination` (nav landmark, `aria-current`), `modal-dialog/ModalDialog` (react-aria `Modal` + `Dialog`: focus trap, Escape, focus return), `status-badge/StatusBadge` (text, not colour only), `live-region/LiveRegion`; `Button` gains a `danger` variant; `EmptyState` gains an optional `action`; `TextField` gains `inputMode` and `description`; `AppShell` gains an optional `status` slot rendered after `main`. No new npm dependency.

## Data contracts

### Fixed values

| Item | Value |
|---|---|
| File size limit | 10 MB = **10 485 760 bytes** per file (domain `StoredFileMetadata::MAX_BYTES`, frontend `MAX_FILE_BYTES`); PHP `upload_max_filesize = 10M`, `post_max_size = 11M`; nginx `client_max_body_size 11m` |
| Accepted content | JPEG, PNG, PDF by magic bytes |
| Page size | default 20, maximum 100, `page` ≥ 1 |
| List order | `uploaded_at DESC, id DESC` |
| Status wire values | `details_missing`, `complete` (open set) |
| Amount | string `^\d{1,10}(\.\d{1,2})?$`, > 0, ≤ `9999999999.99`, returned with two decimals |
| Vendor | 1–120 characters after trimming |
| "Today" | the date in `Europe/Warsaw` (`app.business_timezone`) |
| Idempotency key | header `Idempotency-Key`, required, 16–64 of `[A-Za-z0-9_-]`, kept as long as the document exists |
| Client concurrency | 3 transfers at a time |
| Retries | 3 automatic retries after 1 s, 2 s, 4 s (4 attempts), then failed; timeout 120 s per attempt |
| List refresh during uploads | at most one list request per 2 s |

### Document representation (`Document` schema)

```json
{
  "id": "0b8f2a3e-5c1d-4f6a-9e2b-7d4c1a0f9e3b",
  "kind": "receipt",
  "status": "details_missing",
  "fileName": "IMG_0412.jpg",
  "mediaType": "image/jpeg",
  "byteSize": 482113,
  "uploadedAt": "2026-12-06T10:15:30+00:00",
  "amount": null,
  "currency": null,
  "date": null,
  "vendor": null,
  "category": null
}
```

A complete document has `"status": "complete"`, `"amount": "12.50"`, `"currency": "PLN"`,
`"date": "2026-12-01"`, `"vendor": "Biedronka"`, `"category": "groceries"`. `status` is documented
as `type: string` with the known values in the description, not an `enum`, so a new value is an
additive change (FP-14); `kind`, `category` and `mediaType` are closed enums. Clients must decide
"is an expense" by `status == "complete"` only, never by non-null details (ADR-3).

### Endpoints

All require the `__Host-jwt` cookie (`security: sessionCookie`); 401 `Unauthorized` and 500 apply to every one. Unsafe methods also answer 403 `cross_origin_request` (ADR-12).

| Operation | Request | Success | Errors |
|---|---|---|---|
| `POST /api/documents` (`uploadDocument`) | `multipart/form-data`: `file` (binary, exactly one), `kind` (optional, default `receipt`); header `Idempotency-Key` (required). Any other part → 422. | **201** `Document`, header `Location: /api/documents/{id}`; **200** `Document` + header `Idempotent-Replayed: true` for a repeated key with the same file | 413 `file_too_large`; 415 `unsupported_media_type`; 422 `validation_failed` (fields `file`, `kind`, `idempotencyKey`, unknown parts); 422 `idempotency_key_reused` (same key, different file: nothing changes) |
| `GET /api/documents` (`listDocuments`) | query `page` (int ≥ 1, default 1), `perPage` (1–100, default 20), `needsDetails` (`true`/`false`, default `false`) | **200** `DocumentPage` | 422 `validation_failed` (fields `page`, `perPage`, `needsDetails`) |
| `GET /api/documents/{id}` (`showDocument`) | — | **200** `Document` | 404 |
| `PATCH /api/documents/{id}` (`changeDocumentKind`) | `application/json` `{"kind": "invoice"}`; unknown properties → 422 | **200** `Document` | 404; 422 |
| `PUT /api/documents/{id}/details` (`completeDocumentDetails`) | `application/json` `{"amount": "12.5", "currency": "PLN", "date": "2026-12-01", "vendor": "Biedronka", "category": "groceries"}`; `currency` optional (`PLN`); all others required; unknown properties (e.g. `status`, `owner`) → 422 | **200** `Document` (status `complete`) | 404; 422 `validation_failed` naming every invalid field |
| `DELETE /api/documents/{id}` (`deleteDocument`) | — | **204** | 404 (also on a repeated delete) |
| `GET /api/documents/{id}/file` (`downloadDocumentFile`) | query `disposition` = `inline` (default) or `attachment` | **200** binary, `Content-Type` `image/jpeg`, `image/png` or `application/pdf` (the only non-JSON success in the spec; `OpenApiContractTest` allows those media types for this operation only) | 404 JSON; 422 for another `disposition` |

`{id}` must be a UUID (route requirement); anything else is the router's 404. Another user's
document and an unknown id give the identical 404 body `{"code":404,"message":"Not Found"}` (FR-24).

`DocumentPage` schema:

```json
{
  "items": [ { "...": "Document" } ],
  "page": 1,
  "perPage": 20,
  "totalItems": 137,
  "totalPages": 7,
  "needsDetailsCount": 98
}
```

`totalItems` counts the filtered set; `needsDetailsCount` always counts all the caller's documents
whose status is not `complete`, independent of filter and page (FR-19). A page beyond the last
returns `items: []` with the totals (200).

File response headers (NFR-9): `Content-Type` (stored detected type), `Content-Length`,
`X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`,
`Cross-Origin-Resource-Policy: same-origin`, `Content-Disposition` built with Symfony
`HeaderUtils::makeDisposition` (`inline` or `attachment`, `filename="document.<ext>"` ASCII
fallback and `filename*=UTF-8''…` of the sanitised original name, so quotes and CR/LF cannot inject),
and for images `Content-Security-Policy: sandbox` (see ADR-11 for PDFs).

### Error shape (`ApiError`, extended, additive)

```json
{
  "code": 422,
  "message": "The request is not valid.",
  "reason": "validation_failed",
  "violations": [
    { "field": "amount", "message": "Enter an amount greater than 0 with at most two decimals." },
    { "field": "date", "message": "The date cannot be in the future." }
  ]
}
```

`code` stays the HTTP status (integer) and `message` a safe sentence or status text. `reason` is
present on every new error: `validation_failed`, `idempotency_key_reused`, `file_too_large`,
`unsupported_media_type`, `cross_origin_request`. `violations` appears only with
`validation_failed`. The 401, 404, 405 and 500 bodies are unchanged (NFR-26). nginx answers a body
over 11 MB with the same JSON (`{"code":413,"message":"Payload Too Large","reason":"file_too_large"}`)
through `error_page 413` (FP-23).

### Database (one reversible migration, NFR-18)

Table `documents` (InnoDB, `utf8mb4`):

| Column | Type | Null | Notes |
|---|---|---|---|
| `id` | `CHAR(36)` | no | PK, UUID v4; also the storage file name |
| `owner_id` | `INT` | no | `users.id`; no foreign key (ADR-2) |
| `kind` | `VARCHAR(16)` | no | `receipt`/`invoice`/`bill` |
| `status` | `VARCHAR(32)` | no | `details_missing`/`complete`; string, not a database enum |
| `media_type` | `VARCHAR(32)` | no | detected type |
| `byte_size` | `INT UNSIGNED` | no | |
| `content_sha256` | `CHAR(64)` | no | idempotency fingerprint |
| `original_filename` | `VARCHAR(255)` | no | sanitised display name; never a path, never logged |
| `idempotency_key` | `VARCHAR(64)` | no | |
| `uploaded_at` | `DATETIME` | no | UTC (`datetime_immutable`) |
| `amount` | `DECIMAL(12,2)` | yes | |
| `currency` | `CHAR(3)` | yes | |
| `expense_date` | `DATE` | yes | |
| `vendor` | `VARCHAR(120)` | yes | |
| `category` | `VARCHAR(32)` | yes | |

Constraints and indexes:

- `UNIQUE uniq_documents_owner_idempotency_key (owner_id, idempotency_key)` (NFR-17).
- `INDEX idx_documents_owner_uploaded (owner_id, uploaded_at, id)`: the list order.
- `INDEX idx_documents_owner_status_uploaded (owner_id, status, uploaded_at, id)`: the needs-details filter, the count and the expense query.
- No `CHECK` on the details (ADR-3).

Existing rows: the migration only creates a table; `users` is untouched, so existing data survives
and `down()` drops `documents` only (NFR-26). The `DatabaseSchemaTest` proves mapping and migration
match.

Queries (NFR-15): list = (1) `SELECT COUNT(*), SUM(status <> 'complete') FROM documents WHERE owner_id = ?`
(when filtering, `totalItems` = the second value) and (2)
`SELECT … WHERE owner_id = ? [AND status <> 'complete'] ORDER BY uploaded_at DESC, id DESC LIMIT ? OFFSET ?`.
Two queries for any page size; no relations, so no N+1.

## Data flow

**Bulk upload (FR-5–FR-12, FR-21, FR-30)**

```
User picks/drops 100 files + kind
  UploadDropZone ─ fileRegistry.register(files) → 100 descriptors {id = uuid, name, size}
                ─ dispatch filesSelected({files, kind})
  saga selection: per file checkFile → uploadRejected(reason)            (no request)
                                     → uploadQueued(id) + put(channel,id)
  saga pool (3 workers): take(channel) → uploadWithRetry(id)
     POST /api/documents  multipart{file, kind}  Idempotency-Key: <id>   (cookie)
        ── SameOriginRequestSubscriber ── firewall (JWT cookie) ──▶ UploadDocumentController
             CurrentUser.id() (Identity Contract) → OwnerId
             UploadDocument:
               1 ofIdempotencyKey(owner,key) found? same sha256 → 200 replayed | else 422
               2 StoredFileMetadata::fromUpload → 413/415/422 (nothing stored)
               3 FileStorage.store(<id>.part → <id>)          fails → 500, no row
               4 repository.save (INSERT, one transaction)
                   duplicate key → delete own file, load winner → 200 replayed | 422
                   other failure → delete own file → 500
        ◀── 201 Document (or 200 Idempotent-Replayed)
     progress events (every 5 %) → uploadProgressed ; success → uploadSucceeded
     transient failure → delay 1/2/4 s → same request, same key ; then uploadFailed
  throttle(2 s, uploadSucceeded) → listRequested(current query) → GET /api/documents
  UploadPanel (in AppLayout) re-renders from selectors on any page
  sessionEnded (sign-out or any 401) → cancel pool (abort in-flight), clear registry, reset state
  Reload/close: in-flight requests abort; documents already saved stay (server finishes a request
  it fully received: the work happens before any output is sent).
```

**Documents page (FR-17–FR-20)**

```
DocumentsPage mount / page / toggle → listRequested({page, needsDetailsOnly})
  takeLatest → GET /api/documents?page=&perPage=20&needsDetails=  (stale request aborted)
  ← 200 DocumentPage → list.loaded → items, totalPages, needsDetailsCount
  ← 5xx/unreachable → list.failed → Alert + Retry
  page > totalPages → listRequested(page − 1)
```

**Complete or edit details (FR-13–FR-16)**

```
"Complete details" → editorOpened(id) → DocumentDetailsDialog
submit → detailsSubmitted → takeLeading → PUT /api/documents/{id}/details
  → CompleteDocumentDetails: load(owner,id) or 404 → ExpenseDetails::fromInput (all violations)
    → Document.completeDetails → status complete → UPDATE → 200 Document
  ← 422 violations → fieldErrors, focus first error ; ← 200 → detailsSaved, dialog closes,
    list refresh (count drops)
Kind select → kindChangeRequested → PATCH /api/documents/{id} {"kind"} → 200 → kindChanged
```

**View, download, delete (FR-22–FR-23)**

```
View:     <a href="/api/documents/{id}/file" target="_blank" rel="noopener"> (cookie only)
Download: <a href="/api/documents/{id}/file?disposition=attachment" download>
Delete:   deleteRequested → DeleteDocumentDialog → deleteConfirmed → DELETE /api/documents/{id}
          → DeleteDocument: load or 404 → DELETE row (commit) → FileStorage.delete
            (failure → log document.file_orphaned) → 204 → deleted + list refresh
```

**Expense read for later features (FR-25)**: expense-insights context →
`Document\Contract\ExpenseQuery::completeExpensesOf(ownerId, from, to)` → `DoctrineExpenseQuery`
(`status = 'complete'`) → `list<Expense>`.

## Architectural decisions

```
ADR-1 | Status: accepted | Context: First business context; documents start as drafts and only complete ones are expenses (FR-1, FR-13, FR-25, NFR-1).
      | Decision: One bounded context `Document` with the aggregate `Document`; "expense" is the role of a complete document, exposed to other contexts only by `Document\Contract\ExpenseQuery`.
      | Alternatives: separate `Expense` and `Document` contexts (a draft has no expense, so the split would need cross-context sync for one lifecycle); context named `Expense` (the uploaded thing is a document first).
      | Consequences: expense-insights depends on `DocumentContract` only; if expenses gain their own lifecycle later, a context can be split out behind the same contract.

ADR-2 | Status: accepted | Context: The JWT carries only the email; documents need a stable owner key; Identity must be reached through its Contract (FR-24, NFR-7, T-4).
      | Decision: `Identity\Contract\CurrentUser::id(): int` implemented in Identity by a lookup of `users.id` by email (one indexed query per request). `documents.owner_id` stores that id without a foreign key.
      | Alternatives: store the email (PII duplicated, breaks on an email change); add an id claim to the JWT (changes token issuing, existing tokens lack it); a cross-context FK (couples the schemas; a cascading delete would orphan files, user deletion does not exist and will need an integration event that also deletes files).
      | Consequences: one extra cheap query per document request; a deleted user's token gets 401.

ADR-3 | Status: accepted | Context: Draft/complete must be derived from data, and document-ocr will add states such as `reading` and `to_review` and fill details as suggestions (FR-13, FR-19, FR-25, T-18).
      | Decision: `DocumentStatus` string-backed enum stored in `VARCHAR(32)`, changed only by aggregate methods. "Needs details" means `status <> 'complete'`; "expense" means `status = 'complete'`. The five detail columns are nullable and filled only by `Document::completeDetails` (use case `CompleteDocumentDetails`). No DB CHECK ties nulls to status. The API documents `status` as an open string.
      | Alternatives: derive the status from non-null columns (breaks when OCR fills suggestions before confirmation); a MySQL ENUM or CHECK (every new state needs a schema change); a boolean `complete` (no room for states).
      | Consequences: the all-or-nothing rule lives in the domain only (NFR-2); OCR's additive path: add enum cases `reading`/`to_review`, a method `Document::suggestDetails()` that may fill details partially in those states, a Messenger worker calling an application use case, and later the user confirms through `CompleteDocumentDetails`. The list, filter, count, expense query, schema of this run and the frontend (unknown status rendered as text) need no change.

ADR-4 | Status: accepted | Context: Bulk upload must be retry-safe per file, including concurrent duplicates and lost responses (FR-12, NFR-17, FP-4).
      | Decision: One file per multipart request; required header `Idempotency-Key` (client UUID per file, reused on every attempt); `UNIQUE(owner_id, idempotency_key)`; a repeat with the same SHA-256 returns the original with 200 and `Idempotent-Replayed: true`; the same key with other content → 422 `idempotency_key_reused`; keys live as long as their document.
      | Alternatives: key as a form field (lost when PHP drops an oversized body); dedupe by content hash (would block a deliberate re-upload, not required); a separate keys table with expiry (YAGNI, one more write).
      | Consequences: after a delete, the same key can create a new document (acceptable: a new user action); kind is not part of the fingerprint, so a replay keeps the first kind.

ADR-5 | Status: accepted | Context: A row and a file must never disagree (NFR-16), and there is no distributed transaction between disk and MySQL.
      | Decision: Upload: write the file first (temp name + atomic rename), then insert the row in its own transaction; on any insert failure delete the file (and for a duplicate key return the winner). Delete: delete the row first (committed), then the file; a failed file delete is logged as `document.file_orphaned` with the id. Update: a single UPDATE.
      | Alternatives: row first then file (a crash leaves a row without a file, which breaks downloads); a transaction manager port (YAGNI: each write is one statement plus a compensation).
      | Consequences: a process crash between file write and insert can leave an unreferenced file (never a dangling row); a sweep is out of scope and recorded as a limitation. The repository resets the entity manager after a unique violation because Doctrine closes it.

ADR-6 | Status: accepted | Context: Type must be decided by content (FR-3); no MIME library is installed.
      | Decision: `MediaType::fromSignature()` in the Domain checks the magic bytes of JPEG, PNG and PDF on the first 8 bytes.
      | Alternatives: `finfo` / `symfony/mime` (an extra extension or package, and still a signature check for these three types); trusting the extension or declared type (rejected by FR-3).
      | Consequences: no dependency; polyglot files can pass, so serving is hardened (ADR-11).

ADR-7 | Status: accepted | Context: Currency must be ISO 4217 (FR-14); no intl library.
      | Decision: The active ISO 4217 alphabetic codes as a constant in `CurrencyCode` (single owner). The frontend validates only the format (three letters) and shows the server's field error for an unknown code.
      | Alternatives: `symfony/intl` (large dependency for one list); a currencies endpoint (YAGNI); `Intl.supportedValuesOf` in the browser (a second, different list).
      | Consequences: the list is updated by hand when ISO 4217 changes (rare).

ADR-8 | Status: accepted | Context: The error shape has only `{code, message}`; the form and per-file reports need field errors and distinct machine-readable reasons (FR-6, FR-15, NFR-13), without breaking existing errors (NFR-26).
      | Decision: Add optional `reason` and `violations` to `ApiError`; `Shared\Domain\ValidationFailed` / `ResourceNotFound` and `Shared\Infrastructure\Http\ApiProblem` are mapped by the one `ApiExceptionSubscriber`. Statuses: 413 too large, 415 unsupported type, 422 validation and key reuse, 403 cross-origin, 404 not found or not yours.
      | Alternatives: RFC 9457 problem details (a second error format beside ApiError); per-controller try/catch (duplicated mapping).
      | Consequences: the OpenAPI schema stays one `ApiError`; the frontend classifies failures in one place (`apiFailure.ts`).

ADR-9 | Status: accepted | Context: Complete/edit details and change kind are different operations with different rules (FR-14, FR-16, T-18).
      | Decision: `PUT /api/documents/{id}/details` replaces all five details (naturally idempotent; maps to the reusable use case); `PATCH /api/documents/{id}` changes only `kind`. Both reject unknown properties.
      | Alternatives: one PATCH for everything (mixes all-or-nothing details with partial updates); ignoring unknown fields (silent mass-assignment risk, FP-12).
      | Consequences: two small controllers; a body with `status` or `owner` is a 422 and changes nothing.

ADR-10 | Status: accepted | Context: "Newest first" with drafts that have no expense date; pagination stable; count of all drafts (FR-17, FR-19, NFR-15).
      | Decision: Order by `uploaded_at DESC, id DESC` for all documents; offset pagination `page`/`perPage` (20, max 100, values outside → 422); `needsDetailsCount` and `totalItems` returned in every list response from one aggregate query; items in a second query.
      | Alternatives: order by expense date with upload date for drafts (a document jumps pages when the user completes it, which breaks working through 100 drafts); cursor pagination (no page numbers for the UI); a separate count endpoint (one more request per refresh).
      | Consequences: expense-date ordering is left to expense-insights; uploads during browsing can shift pages (acceptable, refresh shows the new state).

ADR-11 | Status: accepted | Context: Served files must not run as active content and must not be cached; no token in URLs (FR-22, NFR-6, NFR-9).
      | Decision: Same-origin links to `GET /api/documents/{id}/file` (cookie only), streamed with `nosniff`, `Cache-Control: private, no-store`, `Cross-Origin-Resource-Policy: same-origin`, `Content-Disposition` from `HeaderUtils::makeDisposition` with an ASCII fallback; images also get `Content-Security-Policy: sandbox`. PDFs get no `sandbox`, because Chromium refuses to render a PDF in a sandboxed document; the browser's PDF viewer runs outside the app origin.
      | Alternatives: blob URLs fetched by JavaScript (memory for large files, more code); signed URLs (a token in the URL); `attachment` only (no in-browser view, FR-22).
      | Consequences: the security review checks the PDF case; the e2e test opens a PDF inline.

ADR-12 | Status: accepted | Context: The multipart POST needs no preflight; SameSite=Strict does not stop same-site origins (NFR-10, T-12).
      | Decision: `Shared\Infrastructure\Http\SameOriginRequestSubscriber` on every unsafe `/api` method: `Sec-Fetch-Site` present and not `same-origin` → 403 `cross_origin_request`; otherwise an `Origin` present and different from the request origin → 403. Requests without both headers (non-browser clients, smoke test) pass; they carry no ambient browser cookie.
      | Alternatives: synchronizer CSRF tokens (needs a token readable by JavaScript or a session); relying on SameSite only (fails for sibling subdomains).
      | Consequences: also protects `POST /api/sessions` and `DELETE /api/sessions/current`; their OpenAPI entries gain a 403 response that the contract test provokes. The cookie attributes stay as they are and a test asserts them.

ADR-13 | Status: accepted | Context: 10 MB must pass PHP and nginx, and anything larger must give a defined, non-retryable error (FR-2, NFR-12, T-15, T-20).
      | Decision: Limit 10 485 760 bytes per file. PHP `upload_max_filesize=10M`, `post_max_size=11M` in both Docker stages; the upload controller turns a PHP size error or a dropped body into 413 `file_too_large`; nginx `client_max_body_size 11m` with a JSON 413. Dev server `PHP_CLI_SERVER_WORKERS=4`, client concurrency 3.
      | Alternatives: raising limits far above 10 MB (more resource abuse); chunked uploads (YAGNI at 10 MB).
      | Consequences: the dev image must be rebuilt; the Vite proxy has no limit, so the server check is the authority in dev.

ADR-14 | Status: accepted | Context: 100 non-serialisable `File` objects, background work across pages, limited concurrency, retries and cancellation (FR-7–FR-10, FR-30, NFR-4, NFR-22).
      | Decision: Module `documents` with the queue in sagas: a `channel` fed by `filesSelected` and `uploadRetryRequested`, 3 forked workers, `eventChannel` for axios progress (emitted every 5 %), `delay`-based retries (1/2/4 s, same key), a root loop that cancels the pool on `sessionEnded`. `File` objects live in `fileRegistry.ts` (a module `Map`), the store holds only ids and metadata in an entity adapter; default serialisability checks stay on.
      | Alternatives: a Web Worker or Service Worker (survives reloads, which is not required, and more complexity); ignoring the serialisability check for one action (weakens a default); `Promise.all` with a semaphore in a component (not a saga, stops on navigation).
      | Consequences: reloading loses unsent files (allowed by FR-11); the registry is cleared on session end and on dismiss.

ADR-15 | Status: accepted | Context: The panel must survive navigation and be accessible without re-render storms (FR-8, FR-10, NFR-20, NFR-22).
      | Decision: `UploadPanel` from the module's public API rendered by `AppLayout` in a new `AppShell` `status` slot; rows ordered by attention and capped at 50 with "Show more"; one polite live region with a throttled summary.
      | Alternatives: a virtualised list library (new dependency); a toast per file (100 announcements).
      | Consequences: `AppShell` gets one optional prop; per-file detail beyond the cap is one click away.

ADR-16 | Status: accepted | Context: The details form must be accessible and keep the list context (FR-15, FR-18, NFR-20).
      | Decision: A modal dialog (`ModalDialog` on react-aria) opened from the list item; no extra route.
      | Alternatives: a detail route per document (extra routing outside `APP_PAGES`, loses the list position).
      | Consequences: focus management comes from react-aria; deep links to one document are not offered.

ADR-17 | Status: accepted | Context: "Not in the future" needs a definition of today (FR-14).
      | Decision: The server's `Clock::today()` in `Europe/Warsaw` (`app.business_timezone`); the date picker's `max` uses the browser's local date, the server decides.
      | Alternatives: UTC (rejects a valid date for Polish users after midnight); the client's zone (untrusted input).
      | Consequences: a user far east of Warsaw may be refused "today" for a few hours after midnight; the parameter can be changed.

ADR-18 | Status: accepted | Context: 100 drafts need a recognisable label, but file names are personal data and must not affect paths (FR-18, NFR-8, NFR-11).
      | Decision: Store the sanitised original name in `original_filename` for display and as the download name; the storage path is the document id only; never logged.
      | Alternatives: no name (100 indistinguishable drafts).
      | Consequences: the name is returned only to the owner.

ADR-19 | Status: accepted | Context: Tests must not write into the dev documents volume (FR-27, T-3).
      | Decision: `app.documents_dir` parameter: `%kernel.project_dir%/var/documents` (dev and prod, the volume) and `%kernel.project_dir%/var/test-documents` under `when@test`, emptied after each test by `ApiTestCase`.
      | Alternatives: an environment variable in `.env` (out of the agents' scope).
      | Consequences: e2e files accumulate in the bind-mounted folder; e2e tests do not depend on it being empty.
```

SOLID exceptions: none. `DoctrineDocumentRepository::save` both persists and translates the
unique violation; that is one responsibility (the persistence boundary of the port).

### Performance budgets

- API (local MySQL and disk): list p95 ≤ 150 ms with 10 000 documents per user (2 queries, indexed);
  show, PATCH, PUT, DELETE p95 ≤ 100 ms; upload p95 ≤ 500 ms of server time for a 10 MB file
  (hash + copy), excluding transfer.
- Frontend: with 100 queued files, at most `100 × 20` progress actions (one per 5 %), at most
  one list request per 2 s, panel rows ≤ 50 rendered, no long task over 200 ms on selection
  (the 100 signature checks run as async calls).

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| A retry race creates two documents or an orphan file (FR-12) | Unique constraint; the loser deletes its file and returns the winner (ADR-4, ADR-5); smoke test sends the same key twice |
| Doctrine closes the entity manager after the unique violation | Repository resets the manager through `ManagerRegistry` before the use case loads the winner (ADR-5); integration test of the repeated key |
| A crash between file write and insert leaves an unreferenced file | Never a row without a file; recorded as a limitation; the `.part` rename keeps partial files distinguishable |
| PHP or nginx limits below 10 MB in an image | Ini file in both Docker stages, nginx 11m, boundary tests at exactly the limit and one byte over (ADR-13) |
| A dropped body loses the form fields | The key travels in a header; the controller answers 413 for a body over `post_max_size`; the client never retries 413 |
| A polyglot file runs in the app origin | Content check plus nosniff, sandbox CSP for images, no-store, CORP; PDFs rendered by the browser viewer (ADR-11) |
| CSRF from same-site origins | `SameOriginRequestSubscriber` (ADR-12), integration tests with `Sec-Fetch-Site: cross-site` and `same-site` |
| The Sec-Fetch/Origin check rejects the app's own requests behind the Vite proxy | Browsers send `Sec-Fetch-Site: same-origin` for the SPA, which decides before `Origin`; e2e runs through the proxy |
| 100 parallel requests exhaust the dev server or FPM | Client concurrency 3; dev server 4 workers; FPM default pool of 5 children |
| Re-render storm or memory with 100 files | Files outside the store, entity adapter, progress every 5 %, capped panel rows, throttled refresh and live region (ADR-14, ADR-15) |
| The queue keeps sending after sign-out | Root saga cancels the pool on `sessionEnded`; the reducer resets; e2e sign-out test |
| A future status breaks the UI or queries | Open string status, filter by `<> 'complete'`, unknown status rendered as text (ADR-3, FP-16) |
| Integration tests delete dev documents | Separate test directory (ADR-19) |
| Adding 403 to the session endpoints breaks the OpenAPI contract test | Documented as a shared `Forbidden` response and provoked in their tests (ADR-12) |
| Offset pagination shifts while uploads land | Throttled refresh; acceptable for this feature (ADR-10) |
| "Today" differs by time zone | Configurable business time zone; the server decides (ADR-17) |
| Drafts and files accumulate without quota | Needs-details filter and count; no quota is an accepted limitation recorded for `implementation.md` |
| Financial documents raise the impact of the open dev port and missing login throttling | Out of scope; recorded for the security review |
