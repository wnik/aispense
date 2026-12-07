# Handoff: document-upload, doc-writer, 01

## 1. Project goal

Feature `document-upload` (aispense). This stage (`docs`, agent doc-writer) must write
`docs/features/document-upload/implementation.md` and nothing else. It is as-built documentation.

Frontmatter:

```yaml
---
feature: document-upload
stage: docs
status: DONE
---
```

Required level-2 sections: `## Summary`, `## Architecture as-built` (including differences from
`architecture.md`), `## Setup and usage` (request and response examples), `## Decisions` (links to
the ADRs in `architecture.md` plus decisions made during implementation), `## Known limitations`.
No placeholders (TODO, TBD, FIXME) outside code blocks. Every claim needs a file, artifact or test
reference. Write only inside `docs/features/document-upload/`. Do not commit.

## 2. Current implementation state

- Pipeline is at the `docs` stage. `verification.md` is **PASS** (fix iteration 4; 0 critical, 0 high,
  4 medium, 9 low). All 86 matrix IDs (FR-1..FR-47, NFR-1..NFR-39) PASS.
- Nothing is written yet for `implementation.md`. This session only read the artifacts.
- No contradiction between code and artifacts was found that would justify `BLOCKED`. The known
  differences are listed in section 5, to be recorded under "Architecture as-built".

## 3. Completed tasks

Read in full: `architecture.md` (all 959 lines), `verification.md`, `be-changes.md`, `fe-changes.md`,
`progress.md`. Not yet read: `research.md`, `plan.md`, `correctness-matrix.md`, `code-review-*.md`,
`security-review.md`, `quality-gate.md`, or the code. Reading the code to confirm the claims below
is optional (the artifacts are consistent). A few `Grep` checks are enough, for example the routes
in `backend/config/routes.yaml` and the FE module folders.

## 4. Changed files

Only this handoff file has been created. `implementation.md` still has to be written.

## 5. Important technical decisions (facts gathered, to put in the document)

### Facts for the Summary and Setup

- Bulk, background upload of JPEG/PNG/PDF (10 485 760 bytes max, type decided by magic bytes in
  `MediaType::fromSignature`). Each file becomes a draft (`details_missing`) with a kind (default
  receipt). The user completes the details later (amount, currency default PLN, expense date not in
  the future in `Europe/Warsaw`, vendor, category). Status `complete` ⇔ all five set.
- Endpoints (all `/api`, cookie `__Host-jwt`; `be-changes.md` table, `architecture.md` "Endpoints"):
  - `POST /documents`: multipart `file` + optional `kind`, required `Idempotency-Key` UUID header.
    201 + `Location`; replay of the same key and file gives 200 + `Idempotent-Replayed: true`; the
    same key with another file gives 409 `idempotency_key_conflict`. Also 413 `file_too_large`, 415
    `unsupported_media_type`, 422, 429 + `Retry-After`.
  - `GET /documents` (`status`, `limit` default 25 and max 100, `cursor`; keyset by `id DESC`, response
    `{items, nextCursor}`).
  - `GET /documents/summary` → `{draftCount, draftCountCapped}` (cap 10 000).
  - `GET /documents/{id}`.
  - `PATCH /documents/{id}` (merge-patch: kind, documentNumber, issueDate, saleDate, dueDate,
    billingPeriod, paymentMethod, placeOfPurchase, buyer; `null` clears, an absent field stays, a nested
    object replaces its group).
  - `PUT /documents/{id}/details` (`{amount, currency?, expenseDate, vendorId, categoryId}`).
  - `PUT /documents/{id}/lines` (`{items:[{description, quantity, unit?, unitPrice, discount?, lineTotal,
    vatRate?, categoryId?}], vatLines:[{rate, net, vat, gross}]}`; 409 `document_currency_missing`).
  - `GET /documents/{id}/file?disposition=inline|attachment`: prod gives an empty body +
    `X-Accel-Redirect: /_documents/<key>`; dev gives the bytes.
  - `DELETE /documents/{id}` → 204.
  - `GET|POST /categories` (two levels, 56 seeded system categories: 18 top-level + 38 sub; POST
    `{name, parentId?}` → 201, or 200 if the same own name already exists in that scope).
  - `GET|POST /vendors` (prefix search, keyset; find-or-create by NIP, else by name; the NIP checksum
    weights are 6,5,7,2,3,4,5,6,7 mod 11).
  - `GET /currencies`.
  - The routes are in `backend/config/routes.yaml` (14 new routes). Another user's resource gives a
    404 identical to an unknown id.
- Example JSON shapes for requests and responses are in `architecture.md` "Representations" (lines
  ~499-528). Re-use them. Money is a decimal string formatted with the currency's digits (JPY 0,
  PLN/EUR 2, KWD/BHD 3). Quantity is a decimal string with at most 3 digits. Everything is stored as
  BIGINT minor units, with no float anywhere.
- Error body: `{code, message, reason, violations:[{field, message}]}`. Reasons: `validation_failed`,
  `file_too_large`, `unsupported_media_type`, `idempotency_key_conflict`, `document_currency_missing`,
  `rate_limited`, `payload_too_large`, `cross_origin_request`, `not_found`.
- Rate limiters (`be-changes.md`): `document_upload_user` token bucket 200 / 120 per min;
  `document_upload_ip` 1000 / 600 per min; `document_file_user` sliding window 600/min;
  `catalog_create_user` 60/min (vendors and categories).
- Frontend: modules `uploads`, `documents`, `categories`, `vendors` in `frontend/src/features/`. The
  Documents page is at `/documents` (the detail page is at `/documents/:id`). The upload panel sits in
  the `AppShell` `status` slot. Upload concurrency is 3, max 5 attempts, same Idempotency-Key on every
  retry, `Retry-After` honoured, no retry for other 4xx.
- Operational setup:
  - `DOCUMENTS_DIR` (the Mac default `./storage/documents`) is mounted at `/app/var/documents`,
    read-write on the backend and read-only on nginx.
  - After the change, the dev image must be rebuilt: `docker compose up -d --build backend`.
  - Migration `Version20261206164545` (reversible; creates `documents`, `vendors`, `categories`,
    `document_items`, `document_vat_lines`, `cache_items`; seeds the 56 categories).
  - Orphan sweep: `bin/console app:documents:sweep-orphans [--month=YYYY-MM]... [--limit=500]`
    (verify the exact argument or option signature in `SweepOrphanedFilesCommand.php`;
    `be-changes.md` says "optional month argument", `architecture.md` says `--month`).
  - Commands: `docker compose run --rm backend composer qa`, `docker compose run --rm frontend npm run qa`,
    `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then `... down -v`. Production
    smoke: `smoke/prod-smoke.sh` via `docker-compose.smoke.yml`.
  - Host folder permissions: files are `0644` and folders `0755` (`LocalFileStorage.php:27-28`), so
    that nginx (uid 101) can read what `www-data` (uid 82) writes.
- Test results (`verification.md`): architecture 8/8, integration 242/242 (250 tests, 15 558
  assertions), e2e 141/141, production smoke 25/25, ScaleTest 1/1 (worst p95 19.7 ms for PUT lines vs
  300 ms budget; reads ≤ 5.8 ms). `composer qa` and `npm run qa` both exit 0. Evidence is in
  `docs/features/document-upload/evidence/` (`backend-junit.xml`, `e2e/`, `prod-smoke.txt`,
  `scale-report.txt`).

### Differences between architecture.md and the code as built (for "Architecture as-built")

All come from `fe-changes.md` and `be-changes.md`. Check each against the code before stating it.

1. FE `fileRegistry` and `checkFile` live in `uploads/api.ts`, not in separate `fileRegistry.ts` and
   `fileCheck.ts` files. `registerFiles` is called from the `prepare` callback of `filesSelected`,
   because the ESLint layer rule forbids components from importing `api.ts`. The architecture said
   `UploadDropZone` registers the files. `filesSelected` is not exported from `uploads/index.ts`.
2. FE saves of a document use one ordered `actionChannel` (`saveInOrder` in `documents/redux/sagas.ts`)
   instead of `takeLeading` per section and `takeEvery(kind)`. The state is per section
   (`editor: Record<EditorSection, SectionState>`), with `pendingSaves` counting saves in flight.
   `loadDetail` waits for pending saves (`afterPendingSaves`). The queue is cancelled on `sessionEnded`.
3. FE: `CategoryPicker` and `VendorPicker` are a modal searchable `Select` (`shared/ui/search-select-field/`:
   `SearchSelectField`, `SearchSelectPopover`, `SearchSelectOption`) with an `Autocomplete`, not the
   react-aria `ComboBox` with `Section`s. React Aria ComboBox gave axe `aria-hidden-focus`, and filtered
   sections crashed React 19 dev. The category list is flat, with indented subcategories that show their
   parent ("Paliwo — Transport (subcategory)"). Tree-building selectors may differ from the
   architecture; verify in `categories/redux/selectors.ts`.
4. FE: `shared/ui` component names differ from the architecture's list. As built: `select-field`,
   `search-select-field`, `confirm-dialog` (instead of `ModalDialog`), `toggle-switch` (instead of
   `Switch`), `form-group`, `field-messages`, `live-region`, `progress-bar`, `status-badge`,
   `file-drop-zone`. There is no shared `virtual-list`, `reorderable-list`, `date-field` or `combo-box`.
   The RAC `Virtualizer` is used directly in `documents/components/DocumentList.tsx`, keyed by the newest
   entry's id, with `useFocusKeptAcrossLayouts`. Reordering uses Move up/down buttons (`RowActions.tsx`,
   `LinesEditor.tsx`). Date input is a `TextField` of date type. `shared/lib/` holds `date.ts`,
   `decimal.ts`, `text.ts`, `useDraft.ts` and `useEditableList.ts`. `shared/api/callAbortable.ts` and
   `failureMessage.ts` are new. Category labels live in `categories/types.ts`, not `categoryLabels.ts`.
   The FE does not fetch `/currencies` through a dedicated saga unless the code shows it (verify in
   `documents/api.ts`).
5. FE dev proxy: `vite.config.ts` uses `changeOrigin: false` so the backend same-origin check sees the
   browser's Origin. Limitation: with `DEV_TLS_DIR` (HTTPS dev), writes return 403 in dev only.
6. BE: the `DocumentRepository` and Domain layout differs in small ways. Domain files sit in
   `Document/Domain/` with `BoundedText`, `CalendarDate`, `Clock`, `CodedEnum` and `IdGenerator` at the
   root (see the `be-changes.md` "Document domain" list). `Document::completeDetails()` throws
   `ValidationFailed` unless all five details are set. `ExpenseDetails::pastExpenseDate()` is the one
   future-date rule. `DbalExpenseQuery` adds `remainderTotals` (total minus items' sum, never negative)
   next to `documentTotals` and `itemTotals`. `ExpenseView` is grouped into `ExpenseVendor`,
   `ExpenseCategory` and `CurrencyTotal`. The list queries and `DbalCategoryList` use `FORCE INDEX`
   (MySQL otherwise picks the idempotency index plus a filesort on small tables).
7. BE: timestamps are `DATETIME` (not `DATETIME(6)`; ordering uses the UUID v7 id). A committed migration
   is not edited. The docblock in the migration says 12 hex digits where the code uses 8.
8. BE: `FileStorage` has `nextKeysChangedBefore()` with a `.sweep-position` marker per month folder
   (`SweepWindow` keeps bounded memory), instead of the `list ≤ 500 keys` described in the architecture.
9. BE: `symfony/filesystem` is in `require` again (iteration 4) for race-safe folder creation.
10. BE: `backend/docker/php/zz-uploads.ini` also sets `display_errors=Off` and `log_errors=On`. A test-only
    alias `test.limiter.catalog_create_user` exists in `when@test`. `ApiTestCase::tearDown()` restarts the
    client and resets `QueryLog` to bound memory.
11. FE/BE: unknown statuses are returned by the BE as the string `unknown` (`DocumentStatus::codeOf()`
    falls back to `UNKNOWN_CODE`). The FE shows a neutral label. FR-13 and NFR-38 are proven by the
    architecture test `DocumentStatusStorageTest` plus an e2e that rewrites a real list response (matrix
    row says `integration`; verification notes this as a medium finding).

### Decisions made during implementation (for "## Decisions")

Link ADR-1..ADR-19 in `architecture.md`. Implementation decisions are in `be-changes.md` "Decisions taken
during implementation" and `fe-changes.md` "Notes and deviations". Include:

- Files stored at `yyyy/mm/<uuid>.<ext>` (check the exact key in `LocalFileStorage`).
- Ordered save queue on the FE.
- Modal searchable select.
- `FORCE INDEX`.
- Files `0644` / folders `0755`.
- Move up/down buttons instead of drag reorder.

## 6. Known bugs and limitations (for "## Known limitations")

From `verification.md` "Code review" (the 4 medium and 9 low findings, all non-blocking):

- Medium:
  1. Stored files and folders are world-readable (`LocalFileStorage.php:27-28`). A shared group in the
     compose files would be tighter; the compose files belong to the human.
  2. Concurrency tests commit rows outside the rolled-back test transaction (`ClientProcess.php:9`) and
     clean up after themselves.
  3. The orphan sweep checks up to 500 files per month folder per run (linear growth,
     `LocalFileStorage.php:113`).
  4. FR-13 and NFR-38 matrix rows say `integration`, but an architecture test plus e2e prove them.
- Low:
  - `createFolder` can recurse above `documentsDir` (`LocalFileStorage.php:163`).
  - Unused `startAt` in `ClientScript.php:47`.
  - `ClientProcess.php:70` reads stdout before stderr.
  - The migration docblock says 12 hex digits where the code uses 8, and the tables mix DATETIME and DATETIME(6).
  - `requestedKind` is kept after use (`frontend/src/features/documents/redux/reducer.ts:246`).
  - `pendingSaves` is unbounded (`reducer.ts:132`).
  - `DoctrineDocumentRepository.php:35` takes the row lock before the owner check.
  - The media type check is signature-only (`MediaType.php:17`).
  - Multipart CSRF relies on SameSite=Strict plus `SameOriginRequestSubscriber` only.

From the other artifacts:

- Reload or tab close drops files not yet sent (FR-11, ADR-16). Files already uploaded stay.
- No page numbers: keyset pagination. The draft count is exact up to 10 000 ("10 000+").
- "Today" is `Europe/Warsaw` for every user.
- No OCR, queue, worker or Messenger (out of scope; document-ocr comes next). Statuses 3 and 4 are reserved.
- Sorting by expense date is a later feature (Q-8).
- Own categories can't be renamed or deleted (out of scope). Max 200 own categories per user.
- `ExpenseQuery::itemTotals` cost grows with the owner's complete documents. No endpoint uses it yet.
- Rate-limit state is in MySQL (`cache_items`). Redis is the documented 10× step.
- 10× bottleneck: the shared host folder (S3 adapter behind the storage port is the remedy).
- Single nginx upstream `backend:9000` resolves one replica; scaling replicas needs an upstream with a
  resolver (deployment change).
- FE test limits (`fe-changes.md`): the 120 s transfer timeout is not waited for in e2e; nginx 413 is
  simulated in e2e (the e2e stack uses Vite, nginx is covered by the smoke test); a 401 during a batch
  is forced by fulfilling a 401 response; the cross-user 404 is covered by backend integration tests only.
- Dev DB side effect (`be-changes.md`): a `migrate prev` dropped the dev `users` table; dev users must be
  re-created with `app:users:create`.

## 7. Next tasks

1. Read the handoff, then check it against the artifacts. Optional cheap checks (Grep/Glob):
   - `backend/config/routes.yaml` (14 routes)
   - `backend/src/Document/Infrastructure/Cli/SweepOrphanedFilesCommand.php` (argument and options)
   - `frontend/src/features/*` folder listing
   - `frontend/src/shared/ui/*` folder listing
   - `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php` (key format)
2. Optionally skim `research.md` for the NFR and FR text (only to cite IDs).
3. Write `docs/features/document-upload/implementation.md` with the frontmatter and the five sections from
   section 1. Use `architecture.md` for the endpoint tables and JSON examples, and section 5 for the
   as-built differences. Include a request and response example for each of: `POST /api/documents`
   (curl multipart with `Idempotency-Key`, 201 body, replay 200), `PUT /api/documents/{id}/details`,
   `PUT /api/documents/{id}/lines`, `GET /api/documents?status=details_missing&limit=25`, the file
   download, and an error body (422).
4. Do not use the words TODO, TBD or FIXME outside code blocks. No code changes. Do not edit other artifacts.
5. End by saying the stage is done.

## 8. Exact place where work was interrupted

After reading all five artifacts (`architecture.md`, `verification.md`, `be-changes.md`, `fe-changes.md`,
`progress.md`) and before writing anything to `implementation.md`. The next step is task 1 above.
