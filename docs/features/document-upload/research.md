---
feature: document-upload
stage: research
status: DONE
open_questions: 0
---

# Research: document-upload

Revised on 2026-12-06 after the human reviewer's changes: bulk background upload with drafts and
idempotent requests; a status field with room for `document-ocr`; schema decisions (UUID v7,
int-backed enums, money in minor units); line items and a categories table; the data real Polish
receipts, invoices and bills carry (vendors, buyer, dates, VAT breakdown, payment method); design
for scale (shared host folder, streaming, `X-Accel-Redirect`, keyset pagination, capacity NFRs);
and the answers to the questions: the `frontend` (nginx) service now mounts the documents folder
read-only (Q-1), line items get an optional unit and an optional VAT rate (Q-2), sorting by expense
date is a later feature (Q-8), and the recommended defaults of Q-3 to Q-7, Q-9 and Q-10 are
accepted.

## Goal

A signed-in user selects many receipts, invoices and bills at once (at least 100 in one
selection, by file picker or drag and drop). The files upload in the background, a few at a time,
while the user keeps using the app, and a progress panel shows each file. Every uploaded file
becomes a stored document in the status "details missing" (a draft) with only its kind (receipt,
invoice or bill; default receipt; changeable later). The user completes the expense details later
from the new Documents page (total amount, currency, expense date, vendor, category), and may add
optional data that real documents carry: document number, other dates, place of purchase, buyer,
payment method, VAT breakdown and line items. The page lists the user's documents newest first
with keyset pagination, filters the drafts and shows how many there are. The user can view or
download the file, edit the document and delete it with its file. Each user sees only their own
documents and categories. Only complete documents are expenses for the later `expense-insights`
feature. The document is designed so that the next feature, `document-ocr` (a Messenger queue and
a worker with a local vision model that fills empty fields and items as suggestions), only adds to
it. No OCR, queue or worker is built in this run. The design must serve 100 000 users, 1 000
API requests/s at peak and millions of documents.

## Domain model

Sources: general knowledge of Polish practice (paragon fiskalny from a cash register, faktura VAT
under the VAT Act, utility and telecom bills) and the human reviewer's decisions of 2026-12-06. It
is not from repository code (the repository has no document code yet).

### Real-world documents

- **Receipt (paragon fiskalny, also non-fiscal till slips and card terminal slips)**: seller name
  and often NIP; the point-of-sale address, which often differs from the seller's registered
  address (a chain's shop versus its company); a receipt number and a date and time of sale;
  line items (name, quantity, unit price, line total, each with a VAT rate letter A/B/C/D/E);
  a VAT summary per rate; a total ("SUMA PLN"); a payment method (cash, card); a cash register
  unique number and, for e-receipts, a fiscal sign. The buyer is usually absent; a receipt with
  the buyer's NIP (paragon z NIP) exists but an invoice replaces it.
- **VAT invoice (faktura VAT)**: a number (for example `FV/2026/12/0123`); the issue date, the
  sale or delivery date (data sprzedaży) and the payment due date; the seller (name, NIP,
  registered address); the buyer (name, NIP, address); line items with unit, quantity, net unit
  price, net value, VAT rate, VAT amount and gross value; a VAT breakdown per rate; the total
  gross; the payment method and bank account; and a currency (foreign-currency invoices exist and
  carry an exchange rate, decided: not stored). Variants: proforma, correction invoice (faktura
  korygująca, with negative amounts), simplified invoice, and an invoice issued from a receipt.
- **Bill (rachunek, for example electricity, gas, water, telecom, rent)**: a document number; the
  issuer (the utility, with a NIP and a registered address); the customer (name, address, a
  customer or contract number); a billing period from-to; the issue date and the payment due date;
  consumption and charges as line items (fixed fee, energy by kWh, VAT); the amount due and
  sometimes the previous balance or an overpayment; the payment by transfer to a bank account with
  a transfer title.

### Entities and their data

- **Document** (aggregate root): `id` (UUID v7, `BINARY(16)`, generated in the domain); owner;
  `kind` (receipt=1, invoice=2, bill=3); `status` (details_missing=1, complete=2; `document-ocr`
  will add for example reading=3 and to_review=4, and the column stays a `TINYINT UNSIGNED`);
  the stored file (a server-generated storage key, size in bytes, detected content type);
  the optional display name of the file as uploaded (personal data, never a path, never logged);
  the idempotency key; created and updated times. Required for "complete": total amount, currency,
  expense date, vendor, category. Optional: document number; issue date, sale date, payment due
  date, billing period from and to; payment method (cash=1, card=2, transfer=3, other=4,
  `TINYINT UNSIGNED`); place of purchase (street, postal code, city, country); buyer name, tax id
  and address.
- **Money**: a value object of a minor-unit integer (`BIGINT amount_minor`) and an ISO 4217
  currency; the fraction digits come from the currency (JPY 0, PLN and EUR 2, KWD and BHD 3). The
  amount is greater than 0 and has at most that many fraction digits. The API sends and receives
  a decimal string with the currency's digits. No float anywhere. A correction invoice (negative
  total) is rejected (decided, Q-4).
- **Vendor** (the seller; per user): `id` (UUID v7), owner, name, optional tax id (Polish NIP,
  10 digits, checksum `weights 6,5,7,2,3,4,5,6,7` modulo 11; unique per owner when present),
  optional registered address. Deduplicated by tax id, otherwise by name within the owner. The
  document references its vendor, so a later chart can sum spending per seller. The "vendor name"
  of the task becomes: a vendor chosen or created from the details form.
- **Category**: `categories` table with `id`, `owner_id` (NULL for system categories), `name`,
  unique per owner. The migration seeds the nine system categories. A user sees the system plus
  their own, and adds their own from the details form; system categories are immutable; renaming
  and deleting own ones are out of scope. Another user's category is "not found". Id type: UUID
  v7 `BINARY(16)` by the convention, or a small integer if the architect justifies it for a seeded
  dictionary (the nine are seeded and shared, so fixed ids make the seed reversible and
  readable).
- **Document item** (a line, `document_items`): `id` (UUID v7), `document_id`, `position`,
  `description` (1-200 characters), `quantity_milli` (`BIGINT`, quantity in thousandths, greater
  than 0), an optional `unit` of measure (free text such as szt., kg, kWh, bounded length), unit
  price and line total in the document currency's minor units (`BIGINT`), an optional VAT rate
  (from the same closed set as the document's VAT breakdown) and an optional category (the
  document's category applies when empty). Items are optional and are added by the user now and
  by `document-ocr` later. The document total stays authoritative; the UI shows the difference
  between the items' sum and the total and does not block. Charts later sum the items by category
  and attribute the rest (total minus items) to the document's category.
- **VAT rate** (shared by the VAT lines and the items): a closed set stored as data, not as
  hard-coded logic: 23%, 8%, 5%, 0%, exempt ("zw") and not subject ("np"). One representation
  serves both tables (a code or a basis-point integer with the two non-numeric values; the
  architect decides), so the set can grow without a schema change in either table.
- **VAT line** (`document_vat_lines`): per document and per tax rate, net, VAT and gross amounts
  in minor units. The totals stay authoritative; the breakdown is informational and is not forced
  to add up, and it is not forced to match the items' VAT rates either.
- **Buyer**: stored as three optional columns on the document (name, tax id, address), not as an
  entity, because it is the user or the user's company and is only recorded for invoices.

### Lifecycle

`details_missing` (set by the upload) to `complete` (when the five required details are saved
valid together; derived by the domain, never sent by the client). `document-ocr` will add states
before and between these two without a schema change. Clearing the details to return to a draft is
not required.

### Coverage of parts the task does not state

| Domain part | Decision |
|---|---|
| Line items | In scope (FR-31 to FR-34). |
| Unit of measure and VAT rate per line item | In scope as optional item fields (FR-31, human decision Q-2). |
| Categories as a table, own categories | In scope (FR-14, FR-35). |
| Vendors as an entity with NIP | In scope (FR-36, FR-37). |
| Place of purchase, document number, extra dates, payment method, buyer, VAT breakdown | In scope as optional data (FR-38 to FR-42). |
| Time of day of the sale (receipts carry it) | Out of scope: the expense date is a date; the time adds no use for the reports. |
| Fiscal data (cash register number, fiscal sign, KSeF number) | Out of scope: not needed for expense reports; they can be added later as columns. |
| Customer or contract number, bank account, consumption units of a bill | Out of scope: no feature uses them; the file keeps them. |
| Foreign currency, exchange rate, amount in PLN | Out of scope (decided, Q-3): only the document currency is stored. |
| Correction invoices and negative amounts | Out of scope (decided, Q-4): rejected; the user records the corrected total as a new expense. |
| Proforma invoice, simplified invoice, other kinds | Out of scope (decided, Q-5): the three kinds; the enum values leave room for more. |
| Tax identifiers other than NIP (EU VAT numbers) | Decided (Q-6): checksum only for a 10-digit NIP; other values are free text (FR-37). |
| Paid or unpaid state of an invoice or bill | Out of scope: payment tracking is another feature; the due date is recorded. |
| Multiple files for one document (a multi-page scan) | Out of scope: one file per document, as the task states. |
| Duplicate detection by file content | Out of scope: the idempotency key covers a retry only (see Interpretations). |
| Per-user storage quota | Out of scope (decided, Q-7): rate limits and the 10 MB limit only. |
| Sorting by expense date | Out of scope (decided, Q-8): a later feature; the list is by id descending only. |

## Functional requirements

Upload (one file per request; a bulk upload is many requests):

- FR-1: Upload one document file (JPEG, PNG or PDF) with its kind, creating one stored document owned by the signed-in user with the status "details missing"; no expense details are sent with the upload — P0 — BE+FE
- FR-2: Reject a file larger than 10 MB with a structured error and a message the user can understand — P0 — BE+FE
- FR-3: Accept a file only if its content is JPEG, PNG or PDF; the file name and the client-declared type do not decide — P0 — BE
- FR-4: Record the document kind (receipt, invoice or bill), defaulting to receipt when none is sent — P0 — BE+FE
- FR-5: The user can select many files at once, at least 100 in one selection, by file picker and by drag and drop — P0 — FE
- FR-6: Each selected file is checked on its own against the same limits (type, 10 MB); an invalid file is reported individually with its name and the reason, and does not stop or remove the valid files — P0 — BE+FE
- FR-7: Uploads run in the background with limited concurrency (a few files at a time); the user never waits on the page that started them — P0 — FE
- FR-8: Progress is shown per file (waiting, uploading with a percentage, done, failed, rejected) and as a total — P0 — FE
- FR-9: A failed transfer is retried automatically when the failure is transient (a network error, a timeout, a 5xx or a 429 answer, honouring its wait time); a rejection that retrying cannot fix (another 4xx) is not retried and is reported on that file; when the retries are used up the file is shown as failed — P0 — FE
- FR-10: A progress panel stays visible while the user keeps using the app and navigating between pages, and is reachable with the keyboard and by assistive technology — P0 — FE
- FR-11: Reloading or closing the tab may cancel the files not yet sent; files already uploaded stay stored — P0 — FE+BE
- FR-12: Every upload request is idempotent: a retry of the same file in the same batch does not create a second document and returns the document the first request created — P0 — BE+FE
- FR-30: Signing out, or an expired session (401), stops the background queue: files not yet sent are not uploaded under another session and the panel keeps no personal data of the ended session — P0 — FE

Document status and details:

- FR-13: A document has a status stored as an int-backed enum with explicit, never reused values (details_missing=1, complete=2; the column is `TINYINT UNSIGNED` with a `COMMENT` listing the mapping), exposed in the API as strings; a document becomes complete when total amount, currency, expense date, vendor and category are all present and valid, and the status is derived by the domain, not set by the client; the design leaves room for more statuses without a schema change — P0 — BE
- FR-14: Complete or edit the details: total amount (greater than 0, at most the fraction digits of the currency's ISO 4217 minor unit; sent and returned as a decimal string formatted with those digits), currency (ISO 4217 code, default PLN), expense date (not in the future), vendor, and a category (a system or the user's own) — P0 — BE+FE
- FR-15: The details are completed in an accessible form that tells the user what is invalid, field by field — P0 — FE
- FR-16: Change the kind of any document (draft or complete) and edit the details of a complete document with the same validation — P0 — BE+FE
- FR-35: The user sees the nine system categories plus their own and can add their own category (a name, unique per owner) from the details form; system categories cannot be changed; using another user's category is answered as not found; renaming and deleting own categories are out of scope — P0 — BE+FE
- FR-36: A vendor is a per-user record (name, optional tax id, optional registered address); choosing or entering a vendor on a document finds an existing one by tax id, otherwise by name, within the owner, and creates one when none matches — P0 — BE+FE
- FR-37: A tax id given as a Polish NIP (10 digits; an optional `PL` prefix and dashes are stripped) is validated with its checksum; any other non-empty tax id is accepted as free text up to a maximum length without a checksum; a tax id is unique per owner when present — P0 — BE+FE
- FR-38: Optional place of purchase on the document (street, postal code, city, country) and optional document number — P1 — BE+FE
- FR-39: Optional dates beyond the expense date: issue date, sale date, payment due date and billing period from-to (to not before from) — P1 — BE+FE
- FR-40: Optional payment method (cash, card, transfer, other), stored as an int-backed enum with explicit values — P1 — BE+FE
- FR-41: Optional buyer (name, tax id, address) for invoices; a given NIP is validated with its checksum — P1 — BE+FE
- FR-42: Optional VAT breakdown: per tax rate, net, VAT and gross amounts in minor units, in their own table; rates are data from one closed set (23, 8, 5, 0 percent, exempt, not subject) shared with the line items; the totals stay authoritative and the breakdown is not forced to add up — P1 — BE+FE
- FR-31: Optional line items: add, edit, reorder and remove items by hand on a document (description 1-200 characters, quantity greater than 0 with up to 3 fraction digits, optional unit of measure as free text of bounded length, unit price and line total in the currency's minor units, optional VAT rate from the closed set of FR-42, optional category); an item without a category uses the document's — P1 — BE+FE
- FR-32: The UI shows the difference between the items' sum and the document total and does not block saving — P1 — FE
- FR-33: Items can be added by a later process without changing the schema (nothing in the item rules assumes a user session or a form) — P1 — BE
- FR-34: Items and VAT lines are saved only on a document that has a currency (they are edited together with the details form); a draft without a currency cannot hold them (decided, Q-10) — P1 — BE
- FR-24: Reading, listing, counting, downloading, editing, deleting, and using categories and vendors are limited to the owner; an attempt on another user's document, vendor or category returns 404 — P0 — BE
- FR-25: Only complete documents are available to the later `expense-insights` feature as expenses, through a `Contract/` query of the new context; drafts are excluded — P0 — BE

Documents page:

- FR-17: A Documents page, reachable from the app navigation, lists the user's documents newest first (by id descending, which is creation order) with keyset (cursor) pagination — P0 — BE+FE
- FR-18: Each entry shows its status; a complete entry shows date, vendor, category, amount with currency and kind; a draft entry shows that its details are missing, its kind, its file name and when it was uploaded, and offers a way to complete them — P0 — FE
- FR-19: The page can filter the drafts and shows how many there are (the count is of all the user's drafts, not of the loaded page) — P0 — BE+FE
- FR-20: The page has loading, empty and error states, including an empty state for a filter that matches nothing — P0 — FE
- FR-21: The list and the draft count update as background uploads finish, without a reload and without a request per file for the 100-file case — P1 — FE
- FR-22: View or download the stored file of a document; the backend checks access and nginx serves the bytes — P0 — BE+FE
- FR-23: Delete a document together with its stored file and items, only after the user confirms — P0 — BE+FE

Storage and API:

- FR-26: Store files outside the web root behind a storage port; the database holds the metadata; the adapter is replaceable without changing the domain — P0 — BE
- FR-27: The filesystem adapter writes to the shared host folder mounted at `/app/var/documents` (`DOCUMENTS_DIR`, default `./storage/documents`), the same for every replica and worker, never to a container's own filesystem; the location is configuration — P0 — BE
- FR-28: Expose the operations as REST endpoints under `/api` (plural nouns, standard methods and status codes), described in the generated OpenAPI 3.1 spec — P0 — BE
- FR-29: The production image's `/app/var/documents` mount point is writable by PHP-FPM (`www-data`), and the host folder permissions are documented — P0 — BE
- FR-43: Uploads are streamed to the storage folder and downloads are served by nginx through `X-Accel-Redirect` to an `internal` location (an `alias` of the read-only `/app/var/documents` mount in the nginx container) after the backend's access check; neither is buffered whole in PHP memory — P0 — BE
- FR-44: Expensive and shared endpoints (upload, download, vendor and category creation) are rate limited per user and IP, with a structured 429 and a `Retry-After`; the limit lets a bulk upload of 100 files through at the client's bounded concurrency — P1 — BE

## Non-functional requirements

Architecture and code quality (from `AGENTS.md`):

- NFR-1: SOLID, and a hexagonal backend with DDD: a bounded context in `src/<Context>/` with `Domain/`, `Application/`, `Infrastructure/` and optional `Contract/`; the domain depends on neither Symfony nor Doctrine; other contexts are used only through `Contract/` or integration events; `Shared/` holds no business rules. The Symfony Uid component is used for ids, but the domain must still not depend on Symfony (the architect decides how, for example an id value object produced by an adapter).
- NFR-2: Domain invariants are enforced in the domain layer: kind, status and payment method values, `Money` (positive, digits by currency), currency validity, date not in the future, NIP checksum, date order (period, due date), item rules (including the VAT rate set and the unit length), and the rule that a document is never half complete.
- NFR-3: Clean code (DRY, KISS, YAGNI), PSR-4 and PSR-12 / PER-CS, `.editorconfig`, and the tool limits (complexity 8, backend methods 40 lines and 5 parameters; frontend functions 60 lines, 4 parameters, cognitive complexity 10, files 300 lines).
- NFR-4: Frontend in strict TypeScript with SCSS only, a module in `src/features/<module>/` with the prescribed files, Redux Toolkit, typed-redux-saga for every side effect (the upload queue, concurrency limit, retries and cancellation are sagas), and the dependency directions and file naming of `AGENTS.md`.
- NFR-5: `composer qa` and `npm run qa` report zero errors (ESLint zero warnings), with no config weakening and no suppressions.

Security (OWASP):

- NFR-6: Every document endpoint requires authentication through the `__Host-jwt` cookie; no token in JavaScript, bodies, headers or URLs, including file view and download.
- NFR-7: Object-level access control on every operation (FR-24); the owner comes from the authenticated identity, never from the request; the idempotency key is scoped to the owner. The `X-Accel-Redirect` target is built by the server from the stored key, never from client input, and the internal location is not reachable directly.
- NFR-8: Uploads are validated server-side (size, content, field values); storage keys are generated by the server (the UUID v7 and a fixed extension from the detected type), so client names cannot cause path traversal or overwrite.
- NFR-9: A served file cannot run as active content in the app origin: type from the validated content, `X-Content-Type-Options: nosniff`, a safe `Content-Disposition`, a restrictive `Content-Security-Policy` for the file response, and `Cache-Control: private` (no shared cache of personal data). Headers set by PHP must survive the `X-Accel-Redirect` hand-off or be set in the internal location.
- NFR-10: No state change on `GET`; the cross-site request forgery protection of the upload and other mutations is assessed (see Risks).
- NFR-11: Structured logging without PII or secrets: no vendor, buyer, address, NIP, document number, file name, amount linked to a person, idempotency key or e-mail. Per-file log lines carry only generated identifiers and the outcome.
- NFR-12: Input bounds: maximum lengths for every text field (including the item unit), a bounded number of items and VAT lines per document, a bounded request body, and a bounded number of simultaneous client requests.

API and data:

- NFR-13: REST with plural nouns and structured errors matching the shared `ApiError` schema; field-level validation errors are possible; per-file failures (too large, wrong type, invalid field, rate limited) have distinct machine-readable outcomes so the client can tell "retry" from "report".
- NFR-14: An integration test proves the OpenAPI spec matches the API; Swagger UI and the spec stay dev-only.
- NFR-15: Schema (decided by the human): ids are UUID v7 `BINARY(16)`; `kind`, `status`, `payment_method` are `TINYINT UNSIGNED` with a column `COMMENT` listing the mapping and explicitly assigned values; money is `BIGINT` minor units; quantity is `BIGINT` thousandths; no float, no bit flags. Detail columns are nullable for drafts. The VAT rate of items and VAT lines uses one representation.
- NFR-16: Multi-step writes have transaction boundaries, and database rows and files stay consistent when either side fails (no row without a file, no orphaned file after a failed, duplicate or deleted upload; a reconciliation of leftovers is bounded and asynchronous).
- NFR-17: Mutations are idempotent. Upload idempotency is enforced by the database (a unique constraint on the owner and the key), so concurrent requests with the same key produce one document and a retry after a lost response returns the same document. Item and VAT replacement is idempotent (the same body twice gives the same state).
- NFR-18: Schema changes are one reviewed, reversible Doctrine migration set that keeps existing data and matches the mapping, seeds the nine system categories (reversibly), and `BINARY(16)` ids convert at the boundary to the canonical text UUID in API and code.
- NFR-19: No floating point anywhere: amounts, quantities and VAT in integers; the currency's fraction digits come from ISO 4217 (source: the architect decides; the repository has no library for it).

Capacity and performance (starting from the `AGENTS.md` defaults, raised where the domain needs it):

- NFR-27: Load: 100 000 active users; 1 000 API requests/s at peak; a burst of 100+ concurrent uploads per user (queued by the client at a bounded concurrency, but the server must tolerate 100 files arriving within a minute); data growing without bound: at least 10 000 000 documents, about 50 000 000 items and VAT lines, in the per-user `vendors` and `categories` tables, with no table scan on a user path.
- NFR-28: Latency at p95 server time at peak: reads (list, detail, count, vendors, categories) at most 200 ms; writes (upload request recording, details, items, delete) at most 300 ms. The upload request itself streams up to 10 MB, so its latency budget is for the server's work after the last byte (content check, storage commit, row insert); anything slower (a content scan, thumbnails, later OCR) runs asynchronously.
- NFR-29: Stateless app tier: any number of backend replicas behind the proxy; no local disk, memory or session state another replica would need. The only file location is the shared host folder (FR-27).
- NFR-30: Every query path is served by an index named in the architecture: the list `WHERE owner_id [AND status] ORDER BY id DESC` by `(owner_id, id)` and `(owner_id, status, id)`; the draft count by `(owner_id, status)` (bounded or approximated for very large owners is the architect's call, within the latency budget); the idempotency lookup by a unique `(owner_id, idempotency_key)`; vendors by unique `(owner_id, tax_id)` and `(owner_id, name)`; categories by `(owner_id, name)`; items and VAT lines by `document_id` with `position`; foreign keys are indexed.
- NFR-31: Keyset pagination with a bounded page size (a maximum fixed in the architecture); no `OFFSET`; the cursor is opaque and carries the last id (and the filter).
- NFR-32: Bounded work per request: a constant number of queries independent of data size (no N+1; the list loads vendor and category in one query or a batch, items only on the detail), batch writes for items and VAT lines, bounded request and response sizes, no unbounded loop over user data.
- NFR-33: Integration tests prove it where it is observable: the list keeps a constant query count as the data grows and its queries use an index (`EXPLAIN`).
- NFR-34: Shared resources are protected: rate limits (FR-44), timeouts and limits on every outbound call (there are none in this run), and connection reuse; the upload size and `post_max_size`-style limits in nginx and PHP let exactly 10 MB plus form fields through.
- NFR-35: Cache what is safe: the system categories and the static assets may be cached; no response with one user's data is shared-cached; file responses are `private`.
- NFR-36: Large payloads are streamed: the upload from the request stream to the storage folder in chunks, the download through nginx (FR-43). A test with a 10 MB file asserts that PHP memory stays far below the file size.

Frontend quality:

- NFR-20: WCAG 2.1 AA for the file selection (keyboard picker as well as drag and drop), per-file reports, the progress panel, the list, pagination ("load more" with focus management), the filter, the details form, the item editor with reordering by keyboard, the confirmation dialog and all states: labels, error association, focus, live-region summaries (not one announcement per file), progress bars with names, 320px reflow, no information by colour alone; checked with axe.
- NFR-21: Loading, error and empty states; stale list requests are cancelled; inputs (vendor and category search) are debounced and cancelled; a form cannot be submitted twice while a request runs; refreshes caused by finishing uploads are debounced or batched. The draft filter is a toggle.
- NFR-22: The upload queue handles at least 100 files without freezing the page: cheap per-file state updates, a bounded or virtualised panel list, and throttled progress updates.
- NFR-37: The list is virtualised or bounded in the DOM so that many loaded pages do not slow the page.

Verification and delivery:

- NFR-23: Only integration, end-to-end, architecture and static verification; no unit tests and no test doubles of our own code. Every requirement gets a `correctness-matrix.md` row.
- NFR-24: The production smoke test passes and proves that an upload works through nginx and PHP-FPM onto the shared documents folder, that a retried upload with the same key creates no second document, and that a download is served through `X-Accel-Redirect` (the smoke stack mounts the throwaway `smoke_documents` volume on both backend and frontend).
- NFR-25: The architecture diagram in `README.md` is updated in the architecture stage: the upload queue and panel, documents with status, vendors, categories, items, the storage port and the shared folder, nginx serving files after the backend's check.
- NFR-26: Compatibility: the session and current-user endpoints keep their behaviour; existing data survives the migrations.
- NFR-38: Extension for `document-ocr`: new statuses are new numbers; detail fields are nullable and fillable by a later process; a document is created without a user form; items (with unit and VAT rate) and VAT lines can be added later; the Documents page shows each document's status from a label map that tolerates unknown values.

## Constraints and risks

### Decided by the human

- Files are in the host folder `DOCUMENTS_DIR` (default `./storage/documents`, ignored by git through `/storage/` in `.gitignore`), mounted at `/app/var/documents` on the `backend` service: `docker-compose.yml:60-62` and `docker-compose.prod.yml:70-72`. This replaces the earlier named Docker volume. Not S3, not a container volume.
- The `frontend` (nginx) service mounts the same folder read-only at `/app/var/documents` (`docker-compose.prod.yml:89-91`); `docker-compose.smoke.yml` mounts the throwaway volume `smoke_documents` at `/app/var/documents` on the backend (line 42) and read-only on the frontend (line 50), declared at line 70 (Q-1, option a). Compose files stay outside the pipeline's write scope.
- Details are not entered before the upload; the bulk upload is background work; reload may cancel unsent files; upload requests are idempotent.
- The schema conventions: UUID v7 `BINARY(16)`, `TINYINT UNSIGNED` enums with comments, money as `BIGINT` minor units.
- Line items (with an optional unit and an optional VAT rate, Q-2), categories table, vendors, and the optional data groups, as listed in the domain model. `document-ocr` follows and is not built.
- Accepted defaults: only the document currency is stored (Q-3); correction invoices with negative amounts are rejected (Q-4); only the three kinds (Q-5); NIP checksum only for a 10-digit NIP and other tax ids as free text (Q-6); no storage quota (Q-7); the list order is id descending only and sorting by expense date is a later feature (Q-8); the original file name is stored as display metadata (Q-9); items and VAT lines need a currency (Q-10).

### X-Accel-Redirect in each environment

nginx runs in the `frontend` service (`frontend/nginx.conf`, `docker-compose.prod.yml`). The read-only mount of the documents folder is now in place in production and smoke, so `frontend/nginx.conf` (in the frontend implementer's scope) needs an `internal` location with an `alias` to `/app/var/documents`, and the backend implements the `X-Accel-Redirect` response. In dev the Vite server (`frontend/vite.config.ts`, proxy to `backend:8000`) is not nginx and ignores `X-Accel-Redirect`, so dev and e2e need a documented behaviour (the architect decides, for example a fallback that streams from PHP in the non-production environment).

### Bulk upload constraints

- A persistent panel: `AppLayout` wraps every signed-in page through `<Outlet />` (`frontend/src/app/layout/AppLayout.tsx`, `frontend/src/app/routing/AppRoutes.tsx:21-26`), and the store and root saga are created once (`frontend/src/app/store.ts`, `frontend/src/app/rootSaga.ts`), so a panel rendered by the layout and a queue held in the store and sagas survive navigation.
- `File` objects are not serialisable; `store.ts` uses the default serialisability checks (general knowledge of Redux Toolkit), so the queue keeps the `File` outside the state (a registry keyed by a generated id). An architecture decision.
- The API client is axios (`frontend/src/shared/api/client.ts`), with upload progress and `AbortSignal` (general knowledge). Existing sagas use `takeLatest` and `takeLeading` only (`frontend/src/features/users/redux/sagas.ts`); a bounded worker pool is a new pattern.
- Session end: a 401 dispatches `sessionEnded` (`frontend/src/shared/api/client.ts:21-35`, `frontend/src/main.tsx:13-15`); sign-out too (`frontend/src/features/users/redux/sagas.ts:79`); `users/index.ts` exports it.
- One file per request: per-file progress, retry and idempotency, within 10 MB and PHP's `max_file_uploads`.
- Server concurrency: nothing configures PHP-FPM workers or `PHP_CLI_SERVER_WORKERS` (`backend/Dockerfile:19` runs `php -S` in dev). A client concurrency of a few (for example 3) is safe; with 1 000 requests/s the production replica count is a deployment matter.
- Retries: bounded attempts, a growing delay, the same idempotency key; 401 stops the queue. The key transport, retention, the answer to a repeated key (the original document) and the same key with a different file (a conflict) are the architect's decisions.
- 100 files of 10 MB are 1 GB for one selection; there is no quota (decided, Q-7).
- Client pre-checks (size, first bytes) are a convenience; the server decides.

### Schema and data constraints

- Ids as `BINARY(16)` need a Doctrine type for UUID v7 and a conversion to text at the HTTP boundary; the architect chooses the mapping. The Symfony Uid component is not in `backend/composer.json`; neither are a validator, MIME, intl or money library, and `backend/Dockerfile` installs only `pdo_mysql`. The ISO 4217 minor-unit source and the content-detection method (`fileinfo`) need a decision; whether `fileinfo` is in the images was not checked by running them.
- Ordering by id descending is creation order because UUID v7 starts with a millisecond timestamp (general knowledge of RFC 9562); ties within the same millisecond are ordered by the random part, which is stable but not strictly creation order. The list shows the upload order, not the expense date (decided, Q-8).
- The draft count over millions of rows for one owner is bounded by the `(owner_id, status)` index but is still a range scan for a heavy user; a maintained counter is an alternative (the architect).
- Vendor deduplication: by tax id when present, otherwise by name; normalisation of names (case, spaces) and concurrent creation of the same vendor need the unique constraints of NFR-30 and an idempotent "find or create".
- The item VAT rate and the VAT line rate share one closed set; the representation must hold the numeric rates and the two non-numeric values (exempt, not subject) in one column type.
- `docker-compose.e2e.yml` creates one user (line 53), so cross-user 404 is proven by integration tests unless the BE stage adds a second user.

### Storage and test environments

- Integration tests (`composer test`) use the dev `backend` service and therefore the dev folder, so tests need their own storage location and cleanup (database changes roll back per test through `backend/config/packages/dama_doctrine_test.yaml`, files do not).
- In the e2e stack (`docker-compose.e2e.yml:55-56`) files land in the bind-mounted `backend/var/documents`, covered by `.gitignore` (`backend/var/`); `down -v` does not remove them. Tests must not depend on it being empty.
- `backend/.dockerignore` excludes `var/`; the `migrate` service of `docker-compose.prod.yml` does not mount the folder.
- The host folder's owner and mode must let `www-data` write (prod) and the dev user write (dev); this is a documented prerequisite.

### Technical constraints

- Upload limits: no `upload_max_filesize`, `post_max_size` or `client_max_body_size` is set in the repository. From general knowledge, PHP defaults are 2M and 8M and nginx's is 1m. `frontend/nginx.conf:22-29` sets no body limit and no `X-Accel` location, and does not stream request bodies (`fastcgi_request_buffering` is on by default, general knowledge: nginx buffers the whole body to disk before PHP; with `off` it streams). An nginx 413 is not an `ApiError`, and PHP drops the body when `post_max_size` is exceeded.
- Security headers: `frontend/nginx.conf` sets none; file responses must carry their own (NFR-9).
- Owner identity: the `api` firewall uses a database-less `lexik_jwt` provider (`backend/config/packages/security.yaml:10-11,27-31`) with the e-mail as the user id claim (`backend/config/packages/lexik_jwt_authentication.yaml`). A request knows the e-mail, not `users.id`; the owner reference and the access through `Identity/Contract/` (which does not exist) are architecture decisions.
- No domain or application layer exists; this feature creates the first, and the first Doctrine XML mapping (`backend/config/packages/doctrine.yaml`). `backend/config/services.yaml` autowires all of `App\`.
- A new context must be added to `backend/deptrac.contexts.yaml`, or `backend/tests/Architecture/BoundedContextsTest.php` fails.
- Errors: `ApiError.php` and `ApiExceptionSubscriber.php` give only `{code, message}` with a closed schema; no field-level errors and no `Retry-After` (FR-15, FR-44).
- Client errors: `frontend/src/shared/api/apiFailure.ts` knows only unauthorized, unreachable and server.
- OpenAPI contract test: `backend/tests/Integration/Shared/OpenApi/OpenApiContractTest.php:133-134` requires every response with content to be `application/json`; a file response needs it extended. Each documented status except 500 needs a provoked case.
- Existing e2e test `frontend/e2e/layout.spec.ts:29-34` asserts exactly one navigation link and must change with FR-17.
- Smoke script: `smoke/prod-smoke.sh` (lines 18-25) sends only JSON or empty requests; it needs a multipart upload, a repeat with the same key and a download. `docker-compose.smoke.yml` mounts `./smoke` and `./docs` and now also `smoke_documents` on backend and frontend (lines 42 and 50).
- UI components: `frontend/src/shared/ui/` has no select, combobox, file input, drop zone, date field, modal dialog, table or list, pagination, progress bar, toggle, live region or sortable list; `react-aria-components` is a dependency (`frontend/package.json`).

### Risks

- Cross-site request forgery: the API is stateless and `SameSite=Strict` is the protection (`backend/config/packages/framework.yaml` enables `csrf_protection` but the API does not use it); a forged upload is more costly with bulk and no quota.
- Network exposure: the dev backend is published on all interfaces (`docker-compose.yml:63-64`, noted in `docs/features/rest-api/security-review.md`); it now holds financial documents.
- No login throttling (accepted earlier, `docs/features/rest-api/implementation.md`): a compromised account can fill the disk without a quota.
- Active content: a PDF or a polyglot image can pass a signature check (NFR-9).
- Duplicates: without a database constraint a retry race creates two documents (NFR-17).
- Orphaned files: a crash between the file write and the row insert leaves a file; NFR-16 requires a bounded reconciliation.
- Re-render storms and memory with 100 files (NFR-22).
- Unfinished drafts accumulate; the count and the filter are the only remedy in scope.
- Hot index on `id` ascending for new rows: UUID v7 is time-ordered, so inserts append at the end of each owner's range of `(owner_id, id)`; this is good for the B-tree but concentrates writes of one user. Acceptable.
- NIP privacy: tax ids and addresses are personal data (sole traders); they follow NFR-11.
- Item VAT rates and the document VAT breakdown can disagree (the user types both); the totals stay authoritative and nothing blocks (FR-42).

### Interpretations adopted

The human can revise these at architecture approval.

- The nine categories are the system categories; the user can add their own (FR-35).
- The kind can be changed later; the file cannot be replaced.
- Completing the details is all-or-nothing for the five required details. The optional groups can be saved at any time, on drafts too, except the items and VAT lines, which need the currency (FR-34).
- The old "two decimal places" rule is replaced by the currency's ISO 4217 digits.
- "Newest first" is by id descending (the upload order, the human's decision), for drafts and complete documents alike.
- "At least 100" is a minimum for the client queue; no fixed cap unless the architect documents one.
- "A few at a time" is a small fixed client concurrency chosen by the architect; progress per file is the percentage of bytes sent.
- A retried upload "in the same batch" is recognised by a client-generated key per file for that selection; selecting the same file again is a new upload.
- "10 MB" is a byte count the architecture states once and uses in both the backend and the frontend.
- The buyer is stored as optional columns on the document, the place of purchase too; only the vendor is an entity.

### Left to later stages

Amount upper bound, text maximum lengths (including the item unit), the page size maximum, the ISO 4217 source, the time zone that defines "today", the idempotency key transport, retention and conflict behaviour, the owner key, the field error shape, the file and database consistency strategy, the response headers of files, client concurrency and retry limits, where the `File` objects are kept, the cursor format, the draft count method, the category id type, the VAT rate representation, the nginx upload buffering setting, the dev fallback for downloads, and the rate limit values.

## Code context

Backend:

- Contexts present: `backend/src/Identity/` and `backend/src/Shared/`, infrastructure only.
- Routes: explicit YAML with methods in `backend/config/routes.yaml`; invokable `#[AsController]` classes with OpenAPI attributes, as in `backend/src/Identity/Infrastructure/Http/ShowCurrentUserController.php`.
- Authentication: `backend/config/packages/security.yaml` (`^/api` requires full authentication).
- User entity: `backend/src/Identity/Infrastructure/Security/User.php` (integer id, unique e-mail, table `users`); `backend/src/Identity/Infrastructure/Cli/CreateUserCommand.php`.
- Errors: `backend/src/Shared/Infrastructure/Http/ApiError.php`, `backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php`.
- Shared OpenAPI responses: `backend/src/Shared/Infrastructure/OpenApi/ApiDefinition.php`.
- Layer rules: `backend/deptrac.yaml`, `backend/deptrac.contexts.yaml`.
- Persistence and wiring: `backend/config/packages/doctrine.yaml`, `backend/config/services.yaml`.
- Migrations: `backend/migrations/Version20261205143302.php` (users); `backend/tests/Integration/Shared/DatabaseSchemaTest.php` requires migrations to match the mapping.
- Tests: `backend/tests/Integration/ApiTestCase.php`, `backend/tests/Integration/Support/OpenApiSpec.php`, `backend/tests/Architecture/TestStrategyTest.php`.
- No existing pattern for pagination, transactions, file upload, idempotency, ownership checks, rate limiting or Messenger was found (`backend/composer.json` has `ext-pdo` and `ext-json` only).

Runtime:

- Files to change within the pipeline scope: `backend/Dockerfile` (the mount point, upload limits), `frontend/nginx.conf` (upload limit and streaming, the `internal` location for `X-Accel-Redirect`, security headers), `smoke/prod-smoke.sh`, `docker-compose.e2e.yml` (only the healthcheck is in the backend scope).
- Read only, already updated by the human: `docker-compose.yml` (host folder on `backend`), `docker-compose.prod.yml` (host folder on `backend` at lines 70-72 and read-only on `frontend` at lines 89-91), `docker-compose.smoke.yml` (`smoke_documents` volume on both).
- Related: `.gitignore` (`/storage/`, `backend/var/`), `backend/.dockerignore`, `README.md` (architecture diagram between the markers).

Frontend:

- Navigation and routing: `frontend/src/app/navigation/appPages.ts` (only Dashboard), `frontend/src/app/routing/AppRoutes.tsx`, `frontend/src/app/layout/AppLayout.tsx`, `frontend/src/app/routing/paths.ts`.
- Persistent placement: `AppLayout.tsx` with `frontend/src/shared/ui/app-shell/AppShell.tsx`; the app layer reaches a feature only through its `index.ts`.
- Page pattern: `frontend/src/app/pages/DashboardPage.tsx`, `frontend/src/shared/ui/page/Page.tsx`, `frontend/src/shared/ui/empty-state/EmptyState.tsx`.
- State wiring: `frontend/src/app/store.ts`, `frontend/src/app/rootSaga.ts`.
- Module pattern: `frontend/src/features/users/` (`index.ts`, `types.ts`, `api.ts`, `components/`, `redux/`).
- API client: `frontend/src/shared/api/client.ts`, `frontend/src/shared/api/apiFailure.ts`.
- Shared UI: `frontend/src/shared/ui/`; `react-aria-components` in `frontend/package.json`.
- Dev proxy: `frontend/vite.config.ts`; lint rules: `frontend/eslint.config.js`; e2e: `frontend/e2e/` with `helpers.ts`, `frontend/playwright.config.ts`.
- Write scopes: `orchestrator/src/pipeline.ts`.

## Questions for the human

None. The human answered every earlier question (Q-1 to Q-10); the answers are recorded under "Decided by the human" and in the requirements. The README architecture diagram does not change in this research stage.

## Open questions

None
