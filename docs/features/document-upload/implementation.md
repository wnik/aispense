---
feature: document-upload
stage: docs
status: DONE
---

# document-upload: as-built documentation

Sources: `architecture.md`, `verification.md` (PASS, fix iteration 4), `be-changes.md`, `fe-changes.md`, and the code (routes, storage and CLI checked directly).

Where the handoff (`handoffs/HANDOFF-document-upload-doc-writer-01.md`) and the code disagreed, the code won. The handoff said the sweep command takes an optional month *argument*. `SweepOrphanedFilesCommand.php:36-37` defines the options `--month=YYYY-MM` (repeatable) and `--limit` (default and maximum 500).

## Summary

A signed-in user selects many files (100 or more) by file picker or drag and drop. The browser uploads them in the background, and a progress panel stays visible while the user navigates. Each accepted file becomes a **draft document** with status `details_missing` and a kind (`receipt` by default, `invoice` or `bill`). The user later completes the details on the Documents page (amount, currency, expense date, vendor, category). A document with all five set has status `complete`, and only complete documents are expenses. A draft carries no expense details. Everything else is optional: line items, VAT breakdown, document number, dates, payment method, place of purchase and buyer.

- Accepted files: JPEG, PNG and PDF, at most 10 485 760 bytes. The type is decided by magic bytes (`MediaType::fromSignature`), not by file name.
- Uploads are idempotent: a retry with the same `Idempotency-Key` and the same file returns the same document.
- Files go through a storage port (`FileStorage`) to the shared host folder `DOCUMENTS_DIR`, mounted at `/app/var/documents`. In production nginx serves downloads through `X-Accel-Redirect`.
- Every user sees and changes only their own documents, vendors and categories. A foreign id gives the same 404 as an unknown id.
- Out of scope and not built: OCR, AI extraction, Messenger queue, worker. Statuses 3 and 4 are reserved for `document-ocr`.

Verification (`verification.md`): all 86 matrix IDs (FR-1..FR-47, NFR-1..NFR-39) PASS. Architecture tests 8/8, backend integration 242/242, e2e 141/141, production smoke 25/25, ScaleTest 1/1 (worst p95 19.7 ms for `PUT /lines` against a 300 ms budget, reads at most 5.8 ms). `composer qa` and `npm run qa` exit 0. Evidence is in `docs/features/document-upload/evidence/`.

## Architecture as-built

### Backend (`backend/src/Document/`, hexagonal, one bounded context)

- `Domain/`: `Document`, `ExpenseDetails`, `Money`, enums (kind, status, payment method, unit of measure) with explicit, never reused integer codes, and small value types (`BoundedText`, `CalendarDate`, `Clock`, `CodedEnum`, `IdGenerator`). `Document::completeDetails()` throws `ValidationFailed` unless all five details are set. `ExpenseDetails::pastExpenseDate()` is the single future-date rule. "Today" is `Europe/Warsaw` for everyone.
- `Domain/File/FileStorage`: the storage port. The adapter is `Infrastructure/Storage/LocalFileStorage.php`. It writes to a `.part` name, then renames, so a reader never sees half a file (`LocalFileStorage.php:38-46`). The key format is `yyyy/mm/<uuid>.<jpg|png|pdf>` (`KEY_PATTERN`, line 23). Folders are `0755` and files `0644` so nginx (uid 101) can read what PHP (uid 82) writes (lines 27-28).
- `Infrastructure/Http/`: one controller per route (`backend/config/routes.yaml`), 14 new routes (see the table below).
- `Infrastructure/Cli/SweepOrphanedFilesCommand.php`: `app:documents:sweep-orphans`.
- Database: one reversible migration, `Version20261206164545`. It creates `documents`, `vendors`, `categories`, `document_items`, `document_vat_lines` and `cache_items`, and seeds the 56 system categories (18 top-level and 38 subcategories). The document id is UUID v7 in `BINARY(16)`. `kind` and `status` are `TINYINT UNSIGNED` mapped from int-backed enums and documented in column comments. Money is `BIGINT` in minor units and quantity is `BIGINT` in thousandths. There is no float. The list is keyset-paginated by `id DESC`. Source: `architecture.md` "Database".
- Rate limiters (`be-changes.md`): `document_upload_user` (token bucket), `document_upload_ip`, `document_file_user` (sliding window, 600 per minute), `catalog_create_user` (60 per minute, vendors and categories). Their state is in MySQL (`cache_items`).

### Frontend (`frontend/src/features/`)

Four modules, each with the standard layout: `uploads`, `documents`, `categories`, `vendors`.

- `uploads`: the queue and the progress panel in the `AppShell` `status` slot, so it survives navigation. Concurrency is 3, up to 5 attempts, the same `Idempotency-Key` on every retry, `Retry-After` is honoured, and other 4xx responses are not retried.
- `documents`: the Documents page at `/documents` and the detail page at `/documents/:id`. The list is virtualized with the React Aria `Virtualizer` in `components/DocumentList.tsx`.
- `categories`, `vendors`: pickers fed by `GET /categories` and `GET /vendors`.

### Differences from `architecture.md`

Taken from `fe-changes.md` and `be-changes.md`.

| # | architecture.md said | As built |
|---|---|---|
| 1 | Separate `fileRegistry.ts` and `fileCheck.ts`; `UploadDropZone` registers files | `fileRegistry` and `checkFile` are in `uploads/api.ts`. `registerFiles` runs in the `prepare` callback of `filesSelected`, because the ESLint layer rule forbids components importing `api.ts`. `filesSelected` is not exported from `uploads/index.ts`. |
| 2 | `takeLeading` per section and `takeEvery(kind)` for saves | One ordered `actionChannel` (`saveInOrder` in `documents/redux/sagas.ts`). The editor state is per section (`Record<EditorSection, SectionState>`) with a `pendingSaves` counter. `loadDetail` waits for pending saves. The queue is cancelled on `sessionEnded`. |
| 3 | React Aria `ComboBox` with `Section`s for categories and vendors | A modal searchable select (`shared/ui/search-select-field/`: `SearchSelectField`, `SearchSelectPopover`, `SearchSelectOption`) with an `Autocomplete`. The ComboBox gave an axe `aria-hidden-focus` violation, and filtered sections crashed React 19 in dev. The category list is flat, with indented subcategories that name their parent. |
| 4 | A larger `shared/ui` set (`ModalDialog`, `Switch`, `virtual-list`, `reorderable-list`, `date-field`, `combo-box`) | `select-field`, `search-select-field`, `confirm-dialog`, `toggle-switch`, `form-group`, `field-messages`, `live-region`, `progress-bar`, `status-badge`, `file-drop-zone`. Reordering uses Move up/down buttons (`RowActions.tsx`, `LinesEditor.tsx`). The date input is a date-typed `TextField`. `shared/lib/` holds `date.ts`, `decimal.ts`, `text.ts`, `useDraft.ts`, `useEditableList.ts`. `shared/api/` has the new `callAbortable.ts` and `failureMessage.ts`. Category labels live in `categories/types.ts`. |
| 5 | n/a | `vite.config.ts` proxies with `changeOrigin: false`, so the backend same-origin check sees the browser's Origin. With `DEV_TLS_DIR` (HTTPS dev), writes return 403 in dev only. |
| 6 | Timestamps `DATETIME(6)` | `DATETIME`. Ordering uses the UUID v7 id. A committed migration is not edited. |
| 7 | Sweep lists at most 500 keys | `FileStorage::nextKeysChangedBefore()` with a `.sweep-position` marker per month folder and a bounded-memory `SweepWindow` (`LocalFileStorage.php:25,68-80`). |
| 8 | n/a | `DbalExpenseQuery` adds `remainderTotals` (total minus items' sum, never negative) next to `documentTotals` and `itemTotals`. The list queries and `DbalCategoryList` use `FORCE INDEX`, because MySQL otherwise chose the idempotency index plus a filesort on small tables. |
| 9 | n/a | `symfony/filesystem` is in `require` again (iteration 4) for race-safe folder creation. `backend/docker/php/zz-uploads.ini` also sets `display_errors=Off` and `log_errors=On`. A test-only alias `test.limiter.catalog_create_user` exists in `when@test`. |
| 10 | n/a | An unknown status code is returned as the string `unknown` (`DocumentStatus::codeOf()` falls back to `UNKNOWN_CODE`) and the FE shows a neutral label. FR-13 and NFR-38 are proven by the architecture test `DocumentStatusStorageTest` plus an e2e test that rewrites a real list response. |

## Setup and usage

### Setup

```bash
# mount point: DOCUMENTS_DIR (default ./storage/documents) -> /app/var/documents
# (read-write on the backend, read-only on nginx)
docker compose up -d --build backend
docker compose run --rm backend bin/console doctrine:migrations:migrate
```

The migration is reversible (`migrate prev`). Running `migrate prev` in dev dropped the dev `users` table (`be-changes.md`), so re-create dev users with `app:users:create`.

Sweep files that no document refers to:

```bash
docker compose run --rm backend bin/console app:documents:sweep-orphans --month=2026-12 --limit=500
```

Checks:

```bash
docker compose run --rm backend composer qa
docker compose run --rm frontend npm run qa
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v
```

The production smoke test is `smoke/prod-smoke.sh`, run through `docker-compose.smoke.yml`.

### API

All paths are under `/api` and authenticated by the `__Host-jwt` cookie. The OpenAPI 3.1 spec and Swagger UI are served in dev at `/api/docs` and `/api/docs/openapi.json`. The shapes below are from `architecture.md` "Endpoints" and "Representations".

| Method and path | Purpose |
|---|---|
| `POST /documents` | Upload one file (multipart `file`, optional `kind`, required `Idempotency-Key` header) |
| `GET /documents` | List (`status`, `limit` default 25 and max 100, `cursor`) |
| `GET /documents/summary` | `{draftCount, draftCountCapped}` (cap 10 000) |
| `GET /documents/{id}` | Detail with `items` and `vatLines` |
| `PATCH /documents/{id}` | Merge-patch of kind, numbers, dates, payment method, place of purchase, buyer. `null` clears, an absent field stays, a nested object replaces its group. |
| `PUT /documents/{id}/details` | Complete the five details |
| `PUT /documents/{id}/lines` | Replace line items and VAT lines |
| `GET /documents/{id}/file` | View or download (`disposition=inline\|attachment`) |
| `DELETE /documents/{id}` | Delete the document and its file (204) |
| `GET`, `POST /categories` | Two-level categories |
| `GET`, `POST /vendors` | Vendors (prefix search, keyset) |
| `GET /currencies` | `{items: [{code, minorDigits}]}` |

#### Upload (201, then an idempotent replay)

```bash
curl -b cookies.txt -X POST https://localhost/api/documents \
  -H "Idempotency-Key: 0193a7c2-5d3e-7a10-8f21-4b6c9d0e1f23" \
  -F "kind=receipt" -F "file=@IMG_0012.jpg;type=image/jpeg"
```

```http
HTTP/1.1 201 Created
Location: /api/documents/0193a7c2-6a01-7c3e-9b52-1d4e8f7a0b19
```

```json
{ "id": "0193a7c2-6a01-7c3e-9b52-1d4e8f7a0b19", "status": "details_missing", "kind": "receipt",
  "uploadedAt": "2026-12-06T10:15:00+00:00", "fileName": "IMG_0012.jpg", "contentType": "image/jpeg",
  "expenseDate": null, "amount": null, "currency": null, "vendor": null, "category": null }
```

Sending the same key and the same file again returns `200` with the header `Idempotent-Replayed: true` and the same document. The same key with a different file returns `409` with `reason: idempotency_key_conflict`. Other errors: `413 file_too_large`, `415 unsupported_media_type`, `422 validation_failed`, `429 rate_limited` with `Retry-After`.

#### Complete the details

```http
PUT /api/documents/0193a7c2-6a01-7c3e-9b52-1d4e8f7a0b19/details
Content-Type: application/json

{ "amount": "123.45", "currency": "PLN", "expenseDate": "2026-12-05",
  "vendorId": "0193a7b0-1c22-7d00-8a11-0f2e3d4c5b6a", "categoryId": "0193a000-0000-7000-8000-000000000011" }
```

The response is `200` with the `Document`, status `complete`. `currency` is optional and defaults to `PLN`. The amount must be greater than 0 and have at most the currency's minor digits (JPY 0, PLN and EUR 2, KWD and BHD 3). The expense date must not be in the future. An unknown or foreign vendor or category gives 404.

#### Replace line items and VAT lines

```http
PUT /api/documents/0193a7c2-6a01-7c3e-9b52-1d4e8f7a0b19/lines
Content-Type: application/json

{ "items": [ { "description": "Mleko 2%", "quantity": "2", "unit": "pcs", "unitPrice": "3.49",
               "discount": "0.50", "lineTotal": "6.48", "vatRate": "5", "categoryId": null } ],
  "vatLines": [ { "rate": "5", "net": "6.17", "vat": "0.31", "gross": "6.48" } ] }
```

The response is `200` with the `Document`. The line total is stored as printed. Only `0 <= discount <= round(quantity x unitPrice)` and `0 <= lineTotal <= round(quantity x unitPrice)` are checked. If the document has no currency yet, the answer is `409 document_currency_missing`. The document total stays authoritative, and a difference from the items' sum is shown but not blocked.

#### List drafts (keyset)

```http
GET /api/documents?status=details_missing&limit=25
```

```json
{ "items": [ { "id": "0193a7c2-6a01-7c3e-9b52-1d4e8f7a0b19", "status": "details_missing", "kind": "receipt",
               "uploadedAt": "2026-12-06T10:15:00+00:00", "fileName": "IMG_0012.jpg",
               "contentType": "image/jpeg", "expenseDate": null, "amount": null, "currency": null,
               "vendor": null, "category": null } ],
  "nextCursor": "eyJ2IjoxLCJpZCI6IjAxOTNhN2MyLTZhMDEtLi4uIiwicyI6MX0" }
```

Pass `nextCursor` back as `cursor` for the next page. A cursor that does not decode, or whose status differs from the request, gives `422` on the field `cursor`.

#### Download

```http
GET /api/documents/0193a7c2-6a01-7c3e-9b52-1d4e8f7a0b19/file?disposition=attachment
```

In production the response is `200` with an empty body and `X-Accel-Redirect: /_documents/<key>`, and nginx serves the file from the read-only mount. In dev the backend returns the bytes. Headers: `Content-Type` from the stored type, `Content-Disposition`, `X-Content-Type-Options: nosniff`, a per-type `Content-Security-Policy`, and `Cache-Control: private, no-store`.

#### Error body (422)

```json
{ "code": 422, "message": "The request is invalid.", "reason": "validation_failed",
  "violations": [ { "field": "amount", "message": "Use at most 2 decimal places for PLN." } ] }
```

Reasons: `validation_failed`, `file_too_large`, `unsupported_media_type`, `idempotency_key_conflict`, `document_currency_missing`, `rate_limited`, `payload_too_large`, `cross_origin_request`, `not_found`.

### Using the UI

1. Open Documents. Select or drop files. The progress panel shows each file, and invalid files are reported one by one.
2. Filter by "details missing" (the count is shown, exact up to 10 000, then "10 000+").
3. Open a document to complete the details, add items and VAT lines, view or download the file, or delete it after confirming.

## Decisions

The ADRs are in `architecture.md` (ADR-1 to ADR-19), including ADR-16 (a reload or closed tab drops unsent files) and ADR-18 (two-level categories). Decisions made during implementation:

- **Storage key** `yyyy/mm/<uuid>.<ext>` and write-then-rename (`LocalFileStorage.php:23,38-46`), which keeps month folders small and sweepable.
- **File modes** `0644` and `0755`, so nginx can read PHP's files across two uids (`LocalFileStorage.php:27-28`).
- **Ordered save queue** in the frontend instead of per-section `takeLeading` (`documents/redux/sagas.ts`). Saves of one document never overtake each other.
- **Modal searchable select** instead of the React Aria `ComboBox` (`fe-changes.md`), because of the axe violation and the React 19 crash.
- **Move up/down buttons** instead of drag-to-reorder, which is keyboard-accessible (`RowActions.tsx`, `LinesEditor.tsx`).
- **`FORCE INDEX`** on the list and category queries (`be-changes.md`).
- **Timestamps as `DATETIME`**, because ordering relies on the UUID v7 id.
- **Bounded sweep** with a per-month position marker (`SweepWindow`).
- **Unknown status** is returned as `unknown` so that `document-ocr` can add statuses without a schema change.

## Known limitations

From `verification.md` (4 medium and 9 low findings, none blocking):

- Medium: stored files and folders are world-readable (`LocalFileStorage.php:27-28`). A shared group in the compose files would be tighter, but those files belong to the human.
- Medium: concurrency tests commit rows outside the rolled-back transaction (`ClientProcess.php:9`) and clean up after themselves.
- Medium: the orphan sweep looks at up to 500 files per month folder per run (`LocalFileStorage.php:113`).
- Medium: the matrix rows FR-13 and NFR-38 say `integration`, but an architecture test plus an e2e test prove them.
- Low: `createFolder` can recurse above `documentsDir` (`LocalFileStorage.php:163`). `ClientScript.php:47` has an unused `startAt`. `ClientProcess.php:70` reads stdout before stderr. The migration docblock says 12 hex digits where the code uses 8, and the tables mix `DATETIME` and `DATETIME(6)`. `requestedKind` is kept after use (`documents/redux/reducer.ts:246`). `pendingSaves` is unbounded (`reducer.ts:132`). `DoctrineDocumentRepository.php:35` takes the row lock before the owner check. The media type check is signature-only (`MediaType.php:17`). Multipart CSRF relies on `SameSite=Strict` plus `SameOriginRequestSubscriber`.

From the other artifacts:

- Reloading or closing the tab drops files not yet sent. Files already uploaded stay stored (FR-11, ADR-16).
- Keyset pagination has no page numbers. Sorting by expense date is a later feature (Q-8).
- "Today" is `Europe/Warsaw` for every user.
- No OCR, queue, worker or Messenger. Statuses 3 and 4 are reserved for `document-ocr`.
- Own categories cannot be renamed or deleted, with a maximum of 200 per user.
- `ExpenseQuery::itemTotals` costs more as an owner's complete documents grow. No endpoint uses it yet.
- Rate-limit state lives in MySQL (`cache_items`). Redis is the documented 10x step.
- The 10x bottleneck is the shared host folder. An S3 adapter behind the storage port is the remedy.
- The single nginx upstream `backend:9000` resolves one replica. Scaling replicas needs an upstream with a resolver (a deployment change).
- Frontend test limits (`fe-changes.md`): the 120 s transfer timeout is not waited for in e2e. An nginx 413 is simulated in e2e (nginx itself is covered by the smoke test). A 401 during a batch is forced by fulfilling a 401 response. The cross-user 404 is covered by backend integration tests only.
