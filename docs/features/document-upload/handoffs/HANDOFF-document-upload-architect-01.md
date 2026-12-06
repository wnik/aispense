# Handoff: document-upload, architect, 01 (second architecture run, 2026-12-06)

## 1. Project goal

Run the "architecture" stage for `document-upload` against the **revised** `research.md`
(FR-1..FR-44, NFR-1..NFR-38), `plan.md` (T-1..T-40) and `correctness-matrix.md`. Output:
`docs/features/document-upload/architecture.md` (frontmatter `feature/stage: architecture/status: DONE`,
sections Overview, Architecture diagram, Backend components, Frontend components, Data contracts,
Data flow, Scalability and performance, Architectural decisions, Risks and mitigations) plus the
Mermaid diagram in `README.md` between `<!-- architecture-diagram:start -->` / `:end -->`
(Edit only, never Write; one `flowchart TB`; quoted labels).

## 2. Current implementation state

- The existing `architecture.md` is **OUTDATED** (from the first research version: CHAR(36) UUID v4,
  VARCHAR enums, DECIMAL amount, OFFSET pagination, no vendors/categories/items/VAT, no scale
  section). It must be **fully rewritten** with Write. Reusable from it (still valid): Shared kernel
  additions (Violation, ValidationFailed, ResourceNotFound, ApiProblem, ApiError `reason`+`violations`,
  SameOriginRequestSubscriber for CSRF), Identity `Contract/CurrentUser::id(): int` (users.id by email
  lookup), magic-byte `MediaType::fromSignature`, file-first-then-row consistency, sanitised
  display file name + `HeaderUtils::makeDisposition`, FE fileRegistry (Map outside Redux), saga
  worker pool over a `channel()`, retry with the same key, `sessionEnded` cancels the pool,
  `throttle` list refresh, `apiFailure` `isRetryable`, test storage dir override, Europe/Warsaw "today".
- `README.md` diagram is NOT updated yet (still app-shell/rest-api version, lines 53-84).

## 3. Completed tasks

- Read research.md, plan.md, correctness-matrix.md, README.md, old architecture.md (lines 1-535),
  frontend/nginx.conf, file lists of backend/src and frontend/src.

## 4. Changed files

- Only this handoff file.

## 5. Important technical decisions (intended; write them into architecture.md as ADRs)

Repo facts: backend has only `src/Identity/Infrastructure/*`, `src/Shared/Infrastructure/{Http,OpenApi,ApiDocs}`;
frontend has `features/users`, `shared/ui/*` (alert, app-shell, button, card, empty-state,
loading-status, nav-list, page, popover-dialog, text-field, text-link…), `shared/api/{client,apiFailure}.ts`.
nginx.conf has only `/api/` fastcgi + SPA fallback.

Backend
- One new context `Document` (`backend/src/Document/`) owning Document aggregate, Vendor, Category,
  items, VAT lines; `Document/Contract/ExpenseQuery` (complete docs only, minor units). Register
  `Document` and `DocumentContract` in `deptrac.contexts.yaml`. Identity gains `Contract/CurrentUser`.
- Ids: domain VOs (`DocumentId`, `VendorId`, `CategoryId`, `DocumentItemId`) wrap canonical text UUID;
  generated through domain port `IdGenerator` implemented by `Infrastructure/Id/SymfonyUuidV7Generator`
  (new dep `symfony/uid`); Doctrine custom type `uuid_v7_binary` (BINARY(16)) in
  `Shared/Infrastructure/Persistence/Doctrine`. Category id also UUID v7 BINARY(16) (own categories grow
  per user), the nine system rows seeded with fixed UUID v7 literals.
- Enums TINYINT UNSIGNED + COMMENT: kind receipt=1 invoice=2 bill=3; status details_missing=1
  complete=2 (ocr: reading=3, to_review=4); payment_method cash=1 card=2 transfer=3 other=4;
  vat_rate pl_23=1 pl_8=2 pl_5=3 pl_0=4 exempt=5 not_subject=6 (enum `VatRate` with `basisPoints(): ?int`,
  API strings `23`,`8`,`5`,`0`,`zw`,`np`), shared by items and VAT lines.
- Money VO (minor int + Currency); `Currency` VO holds the single ISO 4217 code→minor-digits map.
  Amount bound: ≤ 999 999 999 999 minor units (fits BIGINT, < 2^53 for JS). Quantity BIGINT milli.
- Upload: `POST /api/documents` multipart `file`,`kind`; header `Idempotency-Key` (UUID); unique
  `(owner_id, idempotency_key)` BINARY(16); `content_sha256` fingerprint; replay → 200
  `Idempotent-Replayed: true`; same key other content → 409 `idempotency_key_conflict`.
  Storage key `yyyy/mm/<uuid>.<ext>`; adapter copies PHP tmp upload with `stream_copy_to_stream`
  (8 KiB chunks) to `<key>.part` then `rename`. nginx `client_max_body_size 11m`,
  `fastcgi_request_buffering off`; PHP `upload_max_filesize=10M`, `post_max_size=11M`; 10 MB = 10 485 760 B.
- Download: `GET /api/documents/{id}/file?disposition=inline|attachment`; prod `X-Accel-Redirect:
  /_documents/<key>` with nginx `location /_documents/ { internal; alias /app/var/documents/; }` and
  the safety headers repeated there; dev/test fallback by param `app.file_delivery`
  (`x_accel` prod, `stream` dev/test → `BinaryFileResponse`).
- Orphans: `bin/console app:documents:sweep-orphans` (batch of 500, `.part` and unreferenced files
  older than 1 h), run by cron / manually; documented as bounded async reconciliation.
- Endpoints: POST/GET `/api/documents`; GET `/api/documents/summary` (`draftCount`, capped 10 000 with
  `draftCountCapped`); GET/PATCH(kind + optional data)/DELETE `/api/documents/{id}`;
  PUT `/api/documents/{id}/details` (5 required, vendor by id or `{name,taxId}`); PUT
  `/api/documents/{id}/lines` (items + vatLines together, max 200 items, 10 VAT lines); GET file;
  GET/POST `/api/categories`; GET `/api/vendors?q=&limit=` + POST `/api/vendors` (find-or-create).
- List: keyset `ORDER BY id DESC`, `limit` default 25 max 100, opaque base64url cursor of last id
  (+filter); response `{items, nextCursor}`; one DBAL read-model query with LEFT JOIN vendors,
  categories; indexes `idx_documents_owner_id (owner_id,id)`, `idx_documents_owner_status_id
  (owner_id,status,id)`, `uniq_documents_owner_idempotency`, vendors `uniq_vendors_owner_tax_id`,
  `uniq_vendors_owner_name_key` (normalised lower-case name), categories `uniq_categories_owner_name`
  (system list via UNION of owner_id IS NULL / = ?), items/vat lines `uniq_*_document_position`.
- Rate limits: `symfony/rate-limiter` with storage on a `cache.adapter.doctrine_dbal` pool in MySQL
  (no Redis: compose files are off-limits); upload 120/min per user + 600/min per IP, download
  300/min, vendor/category create 60/min; 429 `rate_limited` + `Retry-After`.
- Errors: ApiError + `reason`, `violations`; 413 file_too_large, 415 unsupported_media_type,
  422 validation_failed, 409 idempotency_key_conflict, 429 rate_limited, 403 cross_origin_request.

Frontend
- One module `src/features/documents/` (page, list, details/optional/lines forms, upload queue,
  `UploadPanel` in AppLayout via AppShell slot). Concurrency 3, retries 4 (1/2/4/8 s, honour
  Retry-After), timeout 120 s, progress step 5 %, list refresh throttle 2 s, panel virtualised
  (render ≤ 50 rows), list "load more" with DOM bounded (keep last 200 rows).
- New shared UI listed in old doc + combobox, sortable list, virtual list.

## 6. Known bugs

None.

## 7. Next tasks

1. Quickly check `backend/composer.json`, `backend/deptrac.contexts.yaml`, `backend/Dockerfile`
   (only if needed for exact names).
2. Write the full new `architecture.md` (all 9 sections, ADRs referencing FR/NFR ids, the scale section
   with load model, per-hot-path queries + index + budget, 10× bottleneck = MySQL primary writes /
   PHP-FPM workers on upload; remedy read replicas, more FPM replicas, S3 adapter).
3. Edit README diagram: add `documents` FE module, `Document` context (documents, vendors,
   categories, items, VAT lines; Contract ExpenseQuery), Identity Contract edge, shared host folder
   `/app/var/documents` (backend writes, nginx reads via internal location), proxy label with
   X-Accel-Redirect and 11 MB limit, rate-limit storage in MySQL.
4. End with a short summary.

## 8. Exact place where work was interrupted

After reading inputs and listing source files; nothing of the new architecture.md written yet.
