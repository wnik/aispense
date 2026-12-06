---
feature: document-upload
stage: plan
status: DONE
---

# Plan: document-upload

Revised on 2026-12-06 against the latest `research.md` (status DONE, no open questions). It covers: bulk background upload with drafts and idempotent requests; a status field with room for `document-ocr`; the schema decisions (UUID v7 `BINARY(16)`, `TINYINT UNSIGNED` enums, money in minor units); vendors, line items and the optional data groups; design for scale; and the decisions made after the architecture review: a two-level category hierarchy with 56 seeded system categories (Q-11 (b)), the sibling-name rule (Q-13 (a)), a closed unit-of-measure enum, an item discount, and the line total stored as printed (Q-12 (b)).

## Scope summary

A signed-in user selects many receipts, invoices and bills at once (at least 100, by picker or drag and drop). The files upload in the background, a few at a time, with per-file progress, automatic retry and a progress panel that stays visible across pages. Each file becomes a stored document in the status "details missing" (a draft) with only its kind. On a new Documents page the user completes total amount, currency, expense date, vendor and category (all-or-nothing), and may add optional data: document number, extra dates, place of purchase, buyer, payment method, VAT breakdown and line items (unit, discount, VAT rate, category). Categories form two levels (a top-level category and its subcategories); the system taxonomy of 56 categories is seeded and users add their own. The page lists documents newest first by id with keyset pagination, shows each status, filters the drafts and shows their count. The user can view or download the file, change the kind, edit the document and delete it with its file. Only complete documents are expenses.

- **Backend:** the first business bounded context (`Domain/`, `Application/`, `Infrastructure/`, `Contract/`) with `Document`, `Money`, `Vendor`, a two-level `Category`, items and VAT lines; first Doctrine XML mappings and one reversible migration set (UUID v7 `BINARY(16)` or the architect's justified category id type, int-backed enums with column comments, `BIGINT` minor units, the seeded taxonomy, an index per query path); a storage port with a filesystem adapter on `/app/var/documents`; streamed upload; download through `X-Accel-Redirect`; rate limits; REST endpoints in the OpenAPI spec; a `Contract/` query of expenses and category sums; the smoke test.
- **Frontend:** a feature module with a background upload queue (Redux state, typed-redux-saga worker pool, `File` objects outside the state), the progress panel in `AppLayout`, the Documents page and navigation entry, the details, optional-data and item forms, a searchable two-level category picker, the missing shared UI components, and the nginx configuration (body limit, no request buffering, `internal` location, security headers).
- **OCR-readiness (extension, human decision of 2026-12-06):** NFR-38 and NFR-39 tasks make `document-ocr` and the later insights and chat purely additive. No OCR, Messenger, queue, worker or model is built.
- **Out of scope:** OCR, `document-ocr`, `expense-insights` charts and the chat, sorting by expense date, a category filter on the Documents page, foreign-currency fields, correction invoices, other kinds, storage quota, multi-file documents, renaming, deleting, moving or deeper nesting of own categories, payment tracking, fiscal data, any change to compose files (already updated by the human).

Tasks marked **extension** go beyond the requirement list of `research.md`; the matrix builder gives each a row.

**For the architect to decide** (acceptance criteria follow `architecture.md` for these): the context name, endpoint paths and update methods, the id value object and how the domain avoids Symfony, the owner key and `Identity/Contract/`, the ISO 4217 source, the VAT rate representation, the category id type (UUID v7 or a small integer for the seeded dictionary), how the two-level rule, sibling uniqueness (MySQL NULL pitfall) and the system-name clash rule stay true in MySQL, the category-sum query shape and the remainder when items exceed the total, the maximum number of own categories, text maximum lengths, the amount upper bound, the page size and maximum, the cursor format, the draft count method, the idempotency key transport, retention and conflict behaviour, the file and database consistency strategy, the content detection method, the time zone of "today", the exact byte count of 10 MB, the file response headers and the dev and e2e download behaviour, client concurrency, retry limits, rate limit values, where `File` objects are kept, and how list refreshes are batched.

## Tasks

Format: ID | area | priority | acceptance | deps | agent. "Integration" is a test in `backend/tests/Integration/`, "architecture" one in `backend/tests/Architecture/`, "e2e" a Playwright test in `frontend/e2e/`, "static" a tool run or inspection recorded in `be-changes.md` or `fe-changes.md`.

### Backend

**T-1** | BE | P0 | Domain core: `Document` aggregate, int-backed `DocumentKind` (receipt=1, invoice=2, bill=3), `DocumentStatus` (details_missing=1, complete=2), `Money` value object, ISO 4217 currency with fraction digits, id generated in the domain as UUID v7. Reqs: FR-4, FR-13, FR-14, NFR-1, NFR-2, NFR-15, NFR-19.
Acceptance:
- Architecture: the context has `Domain/`, `Application/`, `Infrastructure/`, `Contract/`; it is in `deptrac.contexts.yaml`; `Domain/` depends on neither Symfony nor Doctrine; `Shared/` gains no business rule.
- Integration (through T-10): amount greater than 0 with at most the currency's digits (JPY 0, PLN and EUR 2, KWD and BHD 3), an unknown currency, a future date and an unknown kind are rejected; `12.5` PLN returns `12.50`; JPY `100.5` is rejected; a large valid amount round-trips exactly.
- Static: no float for money or quantity anywhere; the five details are applied together or not at all and the status follows from them, never from the client.
| deps: none | agent: be-implementer

**T-2** | BE | P0 | Domain for the other concepts: `Vendor` (name, optional tax id, address), NIP value object with checksum (weights 6,5,7,2,3,4,5,6,7 modulo 11, optional `PL` prefix and dashes stripped; other tax ids free text), `PaymentMethod` enum (cash=1, card=2, transfer=3, other=4), VAT rate set, `DocumentItem`, `VatLine`, place of purchase, buyer, dates with order rules. Reqs: FR-31, FR-33, FR-36 to FR-42, NFR-2, NFR-12.
Acceptance:
- Architecture and static: invariants live in the domain (period `to` not before `from`; quantity greater than 0 with at most 3 digits stored in thousandths; description 1 to 200 characters; every text field bounded; VAT rate from the closed set; bounded count of items and VAT lines); nothing in the item rules assumes a session or a form (FR-33).
- Integration (through T-12 to T-14): an invalid NIP checksum is rejected for vendor and buyer; a 10-digit valid NIP with `PL` and dashes is accepted and normalised; a non-NIP tax id is accepted.
| deps: T-1 | agent: be-implementer

**T-3** | BE | P0 | Persistence: repository ports, Doctrine XML mappings, a custom type for `BINARY(16)` ids with conversion to the canonical text UUID at the HTTP boundary, and one reversible migration set creating `documents`, `vendors`, `categories`, `document_items`, `document_vat_lines`. Reqs: NFR-15, NFR-17, NFR-18, NFR-26, NFR-30, FR-13.
Acceptance:
- Integration: `DatabaseSchemaTest` passes (migrations match the mapping).
- Static: ids `BINARY(16)` (the category id type as the architect justifies it, applied equally to `parent_id` and to the references from documents and items); `kind`, `status`, `payment_method` and the item `unit` are `TINYINT UNSIGNED` with a column `COMMENT` listing the mapping; money, discount and line total `BIGINT`; quantity `BIGINT` thousandths; detail columns nullable; no float, no bit flags.
- Static: indexes named in the migration: `documents (owner_id, id)`, `(owner_id, status, id)`, unique `(owner_id, idempotency_key)`; `vendors` unique `(owner_id, tax_id)` and `(owner_id, name)`; `categories` by owner and parent and by `parent_id`; document and item category references indexed; `document_items` and `document_vat_lines` on `(document_id, position)`; every foreign key indexed.
- Command run: migrate up, down, up on a database holding a user; the user row is unchanged; output in `be-changes.md`.
| deps: T-1, T-2 | agent: be-implementer

**T-4** | BE | P0 | Storage port and filesystem adapter on `DOCUMENTS_DIR` mounted at `/app/var/documents`. Reqs: FR-26, FR-27, NFR-8, NFR-16, NFR-29.
Acceptance:
- Static: the port is in the context without framework types; the adapter is in `Infrastructure/`; the location is configuration; no use of a container-local path.
- Integration: the storage key is server-generated (UUID v7 and a fixed extension from the detected type); client names such as `../../x.pdf` or two equal names neither escape the folder nor overwrite; the test environment uses its own location cleaned between tests, and the suite leaves `/app/var/documents` unchanged.
| deps: T-1 | agent: be-implementer

**T-5** | BE | P0 | Owner identity from the authenticated user through the mechanism of `architecture.md` (for example `Identity/Contract/`). Reqs: FR-24, NFR-1, NFR-7.
Acceptance:
- Architecture: the context does not read Identity's infrastructure.
- Integration: a request body or query with an owner field for another user neither creates nor moves a document; the idempotency key is scoped to the owner.
| deps: T-1 | agent: be-implementer

**T-6** | BE | P0 | Structured errors: field-level validation errors, per-file machine-readable codes (too large, wrong type, invalid field, rate limited, key conflict) and `Retry-After` on 429. Reqs: FR-6, FR-15, FR-44, NFR-13.
Acceptance:
- Integration: each case answers its documented status with a JSON body matching the documented schema; a validation error names every invalid field and reveals no internals; "retry" and "report" outcomes have distinct codes.
- Integration: the 401, 404, 405 and 500 shapes of the session and user endpoints are unchanged (NFR-26).
| deps: none | agent: be-implementer

**T-7** | BE | P0 | Upload endpoint: multipart `POST`, one file per request, streamed to the storage folder, creating one draft. Reqs: FR-1, FR-2, FR-3, FR-4, FR-6, FR-26, FR-43, NFR-6, NFR-8, NFR-16, NFR-36.
Acceptance (integration):
- A valid JPEG, PNG and PDF each create one document owned by the caller, status `details_missing`, kind default receipt (each of three accepted, unknown rejected), stored bytes identical, no detail fields set; details sent with the upload never complete it.
- Rejected with no row and no file: missing, empty or second file, a file over 10 MB, a file whose content is not JPEG, PNG or PDF (a text file named `.pdf` and declared `application/pdf`); a real PNG with a wrong name and declared type is accepted.
- No cookie: 401, nothing stored. Storage failure: structured 500, no row; database failure: no file (induced through a real constraint; if impossible, the transaction boundary is shown statically and the reason recorded).
- A 10 MB upload keeps PHP memory far below the file size (peak memory asserted; NFR-36).
- Any content detection extension is present in both images (`php -m` in `be-changes.md`).
| deps: T-3, T-4, T-5, T-6 | agent: be-implementer

**T-8** | BE | P0 | Idempotent upload. Reqs: FR-12, FR-11, NFR-7, NFR-16, NFR-17.
Acceptance (integration):
- The same request with the same key returns the document the first created; exactly one document and one file remain.
- Two concurrent requests with the same key give one document and one file; the loser leaves no orphan.
- The same key with a different file follows the documented conflict behaviour and changes nothing; a new key for the same file creates a second document; one user's key never returns or blocks another user's document.
- Static: a database unique constraint guards the duplicate, not only a read.
| deps: T-7 | agent: be-implementer

**T-9** | BE | P0 | List with keyset pagination, draft filter, draft count, single read. Reqs: FR-17, FR-19, FR-24, NFR-30, NFR-31, NFR-32, NFR-33.
Acceptance (integration):
- Only the caller's documents, `ORDER BY id DESC`; walking every page of mixed drafts and complete documents yields each exactly once; the cursor is opaque; the page size has a default and a maximum; an invalid cursor or size follows the contract; no `OFFSET`.
- Each entry has id, status, kind, upload time, file display name and, when complete, date, vendor, category (with its parent for context), amount with currency; drafts show null details. The filter returns only drafts; the count covers all the caller's drafts and changes as documents are uploaded and completed; an empty user gets an empty page and 0.
- The query count is constant for 1 and for many entries (vendor and category loaded in one query or a batch); `EXPLAIN` of the list, filtered list and count queries shows the indexes of T-3.
- Reading one own document returns it with its optional data, items and VAT lines; another user's or an unknown id gives the same 404.
| deps: T-3, T-5, T-7, T-41 | agent: be-implementer

**T-10** | BE | P0 | Complete or edit the five required details, and change the kind. Reqs: FR-13, FR-14, FR-16, NFR-2, NFR-10, NFR-16.
Acceptance (integration):
- All five valid details make a draft complete; read, list and draft count reflect it. Editing a complete document uses the same validation.
- A partial set is rejected and the record is unchanged (never half complete). Rejected: amount `0`, negative, too many fraction digits for the currency, non-numeric or above the bound; unknown currency; future or impossible date; blank or too long vendor; an unknown category or another user's category (404). A category of either level is accepted. An omitted currency is stored as `PLN`; today's date in the chosen time zone is accepted.
- The kind changes on draft and complete documents; the file, owner, id and status never change from the request. Repeating the update gives the same state. Another user's or unknown document: 404, unchanged. `GET` never changes state.
| deps: T-9, T-11, T-12 | agent: be-implementer

**T-11** | BE | P0 | Categories as a two-level tree: list (system plus own, with parents) and create own, top-level or under a visible top-level category. Reqs: FR-35, FR-24, FR-44, FR-45, NFR-2, NFR-12, NFR-17, NFR-30.
Acceptance (integration):
- The list returns the 56 seeded system categories plus the caller's own, each with its parent, none of another user's, in one bounded response with a constant query count; the response is `private`-cached.
- Creating an own top-level category and an own subcategory under a visible top-level category (system or own) works; the same parent and name again returns the existing one or the documented conflict, never a duplicate; a name equal to a visible system category at the same level, or to an own sibling, is a validation or conflict error, not 404.
- A parent that is itself a subcategory is rejected (never deeper than two levels); another user's category or a parent the caller cannot see is 404; the bounded count of own categories is enforced; system categories cannot be changed; no rename, delete or move route exists.
- Static and architecture: the two-level rule, the parent visibility and the sibling-name rule are enforced in the domain, and the data design keeps them true as the architect states (generated column or sentinel for the NULL pitfall; a re-check in the transaction for the system-name clash race).
- Using another user's category on a document or item is 404. The list query uses the index of T-3.
| deps: T-3, T-5, T-6, T-41 | agent: be-implementer

**T-12** | BE | P0 | Vendors: find-or-create by tax id, otherwise by name, within the owner; search for the form. Reqs: FR-36, FR-37, FR-24, NFR-30.
Acceptance (integration):
- The same tax id returns the same vendor, whatever the name; without a tax id the same name returns the same vendor; two concurrent creations give one vendor (unique constraints); vendors of two users never mix; another user's vendor is 404.
- NIP rules of T-2 are observed through the API; the search is bounded and paginated and uses an index.
| deps: T-3, T-5, T-6 | agent: be-implementer

**T-13** | BE | P1 | Optional data on the document: document number, place of purchase, issue, sale, due dates, billing period, payment method, buyer (name, tax id, address), saved on drafts too. Reqs: FR-38, FR-39, FR-40, FR-41, NFR-12.
Acceptance (integration):
- Each field round-trips; they can be saved on a draft without completing it; period `to` before `from` is rejected; an unknown payment method is rejected and the API shows strings (`cash`, `card`, `transfer`, `other`); an invalid buyer NIP is rejected; over-long values are rejected with field errors.
| deps: T-10 | agent: be-implementer

**T-14** | BE | P1 | Items and VAT lines replaced together with the document currency; batch write. Reqs: FR-31, FR-33, FR-34, FR-42, NFR-17, NFR-32.
Acceptance (integration):
- Items (description, quantity up to 3 digits, optional unit, unit price, optional discount, line total in minor units, optional VAT rate, optional category of either level, position) and VAT lines (rate, net, VAT, gross) are saved, reordered and removed; sending the same body twice gives the same state; the totals are not forced to match (a differing sum is saved). The amount rules of T-42 apply.
- A document without a currency rejects them (FR-34); invalid quantity, rate outside the closed set, over-long description, too many items, and another user's item category (404) are rejected with field errors.
- The write uses a constant number of queries for 5 and for 100 items and runs in one transaction; the detail read loads items (with their categories) and lines in a constant number of queries.
- Static: an application use case, not tied to HTTP, can add items (FR-33).
| deps: T-10, T-42 | agent: be-implementer

**T-15** | BE | P0 | View and download through `X-Accel-Redirect`. Reqs: FR-22, FR-43, NFR-6, NFR-7, NFR-9, NFR-35.
Acceptance (integration):
- The owner's response is empty-bodied with `X-Accel-Redirect` to an internal path built from the stored key (never from client input) plus `X-Content-Type-Options: nosniff`, a safe `Content-Disposition` (no header injection from the file name), `Content-Security-Policy` restrictive for files and `Cache-Control: private`; inline and attachment uses follow the contract.
- In the dev and test environment the documented fallback streams the exact bytes from PHP (architect's choice); another user's or unknown document is 404 JSON; no cookie is 401; no token in the URL.
- Static: the headers survive the hand-off or are set in the internal location (T-27).
| deps: T-9 | agent: be-implementer

**T-16** | BE | P0 | Delete a document with its file and items. Reqs: FR-23, FR-24, NFR-16.
Acceptance (integration):
- Success removes row, items, VAT lines and file; read, download, list and draft count no longer show it; a repeat is 404 and changes nothing else; another user's document is 404 with row and file intact.
- If the file or the database write fails, never a row without its file and no silent orphan after a success; the bounded asynchronous reconciliation of leftovers is documented in `architecture.md`.
| deps: T-9, T-14 | agent: be-implementer

**T-17** | BE | P0 | Cross-site request forgery assessment and control for state-changing requests, including multipart upload. Reqs: NFR-10.
Acceptance:
- Integration: a state-changing request with a valid cookie and a cross-site marker is rejected and changes nothing, while the app's own requests succeed; or, if the architect concludes no control is needed, the written justification covers multipart and an integration test asserts the cookie attributes.
| deps: T-7, T-10, T-16 | agent: be-implementer

**T-18** | BE | P0 | `Contract/` query of expenses and category sums for `expense-insights` and the chat. Reqs: FR-25, NFR-1, NFR-39, NFR-30, NFR-32, NFR-33.
Acceptance:
- Integration: through a real kernel service, the query returns only the caller's complete documents, never drafts, with money as minor units and currency.
- Integration: the sum or filter by a subcategory counts that subcategory only; by a top-level category it counts the top-level category itself and all its subcategories, for documents (their main category) and for items (their own category, or the document's when the item has none), each document or item counted once, with the remainder attribution (total minus items' sum) defined by the architect and never negative; the caller never sees another user's data and drafts never count.
- Integration: the query count is constant as data grows and `EXPLAIN` shows the category indexes with no recursive query (subcategory ids come from the small category set).
- Architecture: no other context reads the document tables. No insights endpoint, chart or chat is added.
| deps: T-10, T-14, T-41 | agent: be-implementer

**T-19** | BE | P1 | Rate limits per user and IP on upload, download, vendor and category creation. Reqs: FR-44, NFR-34.
Acceptance (integration):
- Exceeding the limit gives a structured 429 with `Retry-After`; a burst of 100 uploads at the client concurrency passes; one user's limit does not block another user.
| deps: T-7, T-11, T-12, T-15 | agent: be-implementer

**T-20** | BE | P0 | OpenAPI 3.1 description and contract test. Reqs: FR-28, NFR-13, NFR-14.
Acceptance (integration):
- Every new route is in the generated spec with parameters, multipart body, idempotency key, cursor and filter, schemas (including category parent, item unit and discount), headers, cookie security and every status; status, kind, payment method and unit are documented as string sets that can grow.
- `OpenApiContractTest` allows non-JSON media only for the file operation, requires JSON elsewhere, and provokes each documented status except 500 for every operation; the spec and Swagger UI stay dev-only.
| deps: T-7 to T-19, T-41, T-42 | agent: be-implementer

**T-21** | BE | P0 | Upload limits and the production image. Reqs: FR-2, FR-29, NFR-12, NFR-34.
Acceptance:
- PHP `upload_max_filesize` and `post_max_size` in `dev` and `prod` stages let exactly 10 MB plus form fields through; the `prod` stage creates `/app/var/documents` writable by `www-data`; host folder permissions are documented in `be-changes.md`.
- Integration: exactly the limit is accepted, one byte over is rejected with the documented error and nothing is stored. Command run on the dev server: a request beyond `post_max_size` gets the structured non-retryable error, not a PHP warning page; output in `be-changes.md`.
- No compose file other than the e2e healthcheck is touched.
| deps: T-7 | agent: be-implementer

**T-22** | BE | P1 | Structured logging without PII. Reqs: NFR-11.
Acceptance:
- Integration: upload (new and repeated), update, vendor and category creation, delete and failure paths log only generated identifiers and the outcome; no vendor, buyer, address, NIP, document number, file name, amount, idempotency key, own category name or e-mail, including when 100 uploads are logged.
- Static: no log call or exception message passes those values.
| deps: T-7 to T-16 | agent: be-implementer

**T-23** | BE/test | P0 | Scale proof. Reqs: NFR-27, NFR-28, NFR-30, NFR-32, NFR-33, NFR-36.
Acceptance (integration):
- With generated data (thousands of documents and items for one owner and several owners), the list, filtered list, count, vendor, category and category-sum queries keep a constant query count and `EXPLAIN` shows an index and no full scan; the server time of a list request and of a details write is recorded against the 200 ms and 300 ms budgets in `be-changes.md`.
- Static: the architecture's ADR names each index and the draft count method.
| deps: T-9, T-11, T-12, T-14, T-18 | agent: be-implementer

**T-24** | BE | P0 | Production smoke test in `smoke/prod-smoke.sh`. Reqs: FR-12, FR-22, FR-26, FR-27, FR-43, NFR-24.
Acceptance:
- Existing checks stay. With a session the script uploads a sample file as multipart and gets a draft, uploads it again with the same key and the list still holds one document, downloads identical bytes through `X-Accel-Redirect` with the safety headers, completes the details with a system subcategory, deletes; without a session upload and download are 401.
- A file above 2 MB and within the limit uploads through nginx and PHP-FPM onto the `smoke_documents` volume, and an over-limit file is refused. These two checks need T-27 and pass only after the FE stage; the script places them last.
- Each check prints a PASS line to `$SMOKE_REPORT`.
| deps: T-15, T-21 | agent: be-implementer

**T-25** | BE | P0 | **Extension** (OCR-readiness, NFR-38): the document can only be added to by `document-ocr`. Reqs: NFR-38, FR-13.
Acceptance:
- Static and architecture: statuses are an int-backed enum stored in `TINYINT UNSIGNED`; no code treats "any other status" in a way a new value breaks; list, filter and count need no change for a new status; applying details is an application use case that a later process can call without HTTP; detail fields, items (with unit, discount, VAT rate and category) and VAT lines are nullable or optional and fillable by it; a later process can choose categories only from the visible set (system and the owner's); no Messenger, worker, queue, OCR or model dependency is added to `composer.json` or the images.
- Integration: an unknown stored status number is returned as a string without error by the list (the client label map tolerates it).
- `architecture.md` records the additive path for `document-ocr`.
| deps: T-1, T-3, T-9, T-10, T-14 | agent: be-implementer

**T-26** | BE/docs | P1 | Backend quality and notes. Reqs: NFR-3, NFR-5, NFR-23, NFR-26.
Acceptance:
- `composer qa` has zero errors with unchanged tool configs (only added Deptrac rules that tighten) and no suppression; no unit test or test double of our code.
- `be-changes.md` lists endpoints, new dependencies with reasons (for example `symfony/uid`, rate limiter, `fileinfo`), configuration, the dev image rebuild, and each tool result; the e2e stack starts healthy (a second user in `docker-compose.e2e.yml` only if needed).
| deps: T-1 to T-25, T-41, T-42 | agent: be-implementer

**T-41** | BE | P0 | Seeded system taxonomy and category storage rules. Reqs: FR-45, NFR-18, NFR-39, NFR-15.
Acceptance:
- Integration: after migration the system categories (owner NULL) are exactly 56: 18 top-level and 38 subcategories, with the names and parent links of the table in `research.md`; each subcategory has a top-level parent, no subcategory has children, names are unique among siblings; a name that exists in two places would be rejected by the data design.
- Command run: migrate up, down, up with a user, a document and an item referencing a seeded category present on the way up; the down path removes children before parents and the foreign keys hold at every step; output in `be-changes.md`. If the down path would break existing references, the migration states how existing data is kept.
- Static: seeded ids are stable (fixed or deterministic, as the architect decides) and names are language-independent keys; the UI labels are not stored.
- Integration: the same system categories are returned to every user and none can be changed through the API.
| deps: T-3 | agent: be-implementer

**T-42** | BE | P1 | Item amount and unit rules. Reqs: FR-46, FR-31, NFR-2, NFR-19, NFR-15.
Acceptance:
- Integration (through T-14): the unit accepts exactly pcs, kg, g, l, ml, kWh, m3, h, service, other as strings, is optional (null when unknown), and an unknown unit is rejected with a field error; it is stored as `TINYINT UNSIGNED` with the mapping pcs=1 to other=10.
- Integration: an absent discount means 0; a negative discount, a discount above round(quantity x unit price), a negative line total and a line total above round(quantity x unit price) are rejected with field errors; a line total that differs from round(quantity x unit price) minus the discount, within the bounds, is accepted and stored exactly as sent (Q-12 (b)); edge cases: quantity `0.333` with a unit price whose product is a half minor unit rounds half up; quantity `0.001`; a discount equal to the product with a line total of 0.
- Static: one stated rounding (half up, integer arithmetic only), no float; the checks are in the domain.
| deps: T-2 | agent: be-implementer

### Frontend

**T-27** | FE | P0 | `frontend/nginx.conf`: body limit for 10 MB plus fields, request streaming (no whole-body buffering), `internal` location with `alias /app/var/documents/`, security headers. Reqs: FR-2, FR-43, NFR-9, NFR-34.
Acceptance:
- A limit-sized upload reaches PHP; an oversized request returns a response the app turns into the "file too large" message; a direct request to the internal location is refused; the file response keeps the headers of T-15.
- The two size checks of T-24 and the whole smoke test pass.
| deps: T-15, T-21 | agent: fe-implementer

**T-28** | FE | P0 | Shared UI: file input and drop zone, progress bar, select or combobox, date, amount and text fields, modal confirmation dialog, list or virtualised list, "load more", toggle, destructive button, status badge, live region, sortable (keyboard reorder) list. Reqs: FR-5, FR-8, FR-15, FR-20, NFR-4, NFR-20, NFR-37.
Acceptance:
- Static: only what the pages need, in SCSS with shared tokens, reusing `react-aria-components` where it fits; one component per file; status shown as text, not colour alone.
- E2e (through T-38): labels and errors are associated, controls work by keyboard, the dialog traps focus, restores it and closes on Escape, axe reports no violation.
| deps: none | agent: fe-implementer

**T-29** | FE | P0 | Feature module `src/features/documents/` (types, `api.ts`, redux files, `index.ts`), store and root saga wiring, API failure mapping. Reqs: FR-1, FR-30, NFR-4, NFR-6, NFR-13.
Acceptance:
- Static: files and dependency directions match `AGENTS.md`; no `any`, casts or non-null assertions; `File` objects outside the state; default serialisability checks raise no warning with 100 files queued; `apiFailure` distinguishes validation with field errors, not found, too large, wrong type, rate limited with wait time, and retryable versus not.
- Static: the status type accepts the known values and a future string; a label map falls back to a neutral text.
- E2e (through T-38): sign-out and a 401 clear the module data.
| deps: T-20, T-28 | agent: fe-implementer

**T-30** | FE | P0 | Background upload queue (sagas): bounded concurrency, per-file key, retries, cancellation, throttled progress. Reqs: FR-7, FR-8, FR-9, FR-11, FR-12, FR-30, NFR-4, NFR-12, NFR-22.
Acceptance (e2e through T-38):
- At most the architect's concurrency runs at once with 100 queued; a key is generated per file and reused on every attempt; a dropped response retried leaves one document.
- Network error, timeout, 5xx and 429 (honouring `Retry-After`) are retried with growing delay up to the limit, then failed; other 4xx and "too large" are not retried and are reported on the file.
- A 401 or sign-out cancels in-flight and waiting transfers, and no file is sent under another session.
- Static: every effect is a typed-redux-saga; per-file updates are cheap for 100 files.
| deps: T-29 | agent: fe-implementer

**T-31** | FE | P0 | File selection by picker and drag and drop with per-file checks and kind choice. Reqs: FR-3, FR-4, FR-5, FR-6, NFR-20.
Acceptance (e2e):
- 100 valid files by picker and by a synthesised drop are all queued; the picker works by keyboard.
- A mixed selection with a file over 10 MB and a text file named `.png` reports each invalid file by name and reason and uploads the others; reports are summarised in one live region.
- The default kind is receipt, the user can pick another before starting, and each kind reaches the server.
| deps: T-30, T-28 | agent: fe-implementer

**T-32** | FE | P0 | Progress panel in `AppLayout`. Reqs: FR-8, FR-10, FR-11, NFR-20, NFR-22.
Acceptance (e2e):
- Each file shows waiting, uploading with percentage, done, failed or rejected, plus a total; progress bars have names; the file list is virtualised or bounded for 100 files.
- The panel stays visible and running across route changes, is keyboard reachable and politely announced; a failed file can be retried and a finished batch dismissed; files already uploaded are on the Documents page after a reload.
| deps: T-30, T-31 | agent: fe-implementer

**T-33** | FE | P0 | Documents page, route, navigation entry, status display, draft filter and count. Reqs: FR-17, FR-18, FR-19, FR-20, FR-21, NFR-21, NFR-37, NFR-38.
Acceptance (e2e):
- Desktop and mobile navigation have a Documents link marked current. A complete entry shows date, vendor, category (with its parent for a subcategory), amount with currency, kind and status; a draft shows "details missing" as text, kind, file name, upload time and a way to complete it; an unknown status shows its neutral label.
- A toggle filters drafts and shows the count of all drafts; loading, empty, filtered-empty and error (with retry) states are visible and announced; newest first; "load more" with focus management reaches every entry; the DOM stays bounded after many pages; stale list requests are cancelled. There is no category filter (out of scope).
- The list and count refresh as uploads finish in batched refreshes, not one request per file (list requests counted with 100 files).
| deps: T-29, T-28 | agent: fe-implementer

**T-34** | FE | P0 | Required-details form: amount, currency (default PLN), date, vendor (debounced, cancelled search; find-or-create), category (system plus own, add own via the picker of T-43), kind change. Reqs: FR-14, FR-15, FR-16, FR-35, FR-36, FR-37, NFR-19, NFR-20, NFR-21.
Acceptance (e2e):
- A valid form completes a draft: the entry, the draft count and the status text change; the amount accepts the currency's digits (for example JPY none, KWD three) and shows the formatted string; each invalid value shows a message tied to its field, focus moves to the first error, values are kept, server field errors appear on their fields.
- Adding an own category (top-level or under a top-level one) from the form makes it selectable; a name clash is shown as a field error; a NIP with a bad checksum shows an error; editing a complete document prefills and validates the same; no double submission; a failure allows retry; the file is not replaceable.
- Vendor search issues one request after the debounce and cancels the previous.
| deps: T-33, T-43 | agent: fe-implementer

**T-35** | FE | P1 | Optional data section: document number, place of purchase, issue, sale, due dates, billing period, payment method, buyer. Reqs: FR-38, FR-39, FR-40, FR-41, NFR-20.
Acceptance (e2e):
- Values save on a draft and on a complete document and show again after reload; invalid period or buyer NIP shows a field error; the section is optional and collapsed by default but keyboard reachable; axe reports no violation.
| deps: T-34 | agent: fe-implementer

**T-36** | FE | P1 | Items and VAT breakdown editor. Reqs: FR-31, FR-32, FR-42, FR-46, NFR-20, NFR-21.
Acceptance (e2e):
- The user adds, edits, removes and reorders items by mouse and by keyboard, with description, quantity (3 digits), unit from the closed set, unit price, discount, line total, VAT rate and category; items need a currency, and a draft without one explains why; VAT lines per rate are editable.
- An item with a discount above the product or a line total above the product shows a field error; a line total that differs from the product minus the discount (rounding) saves without error; the difference between the items' sum and the total is shown as text and never blocks saving; a category-less item shows the document's category as its default.
| deps: T-34, T-43 | agent: fe-implementer

**T-37** | FE | P0 | View, download and delete with confirmation. Reqs: FR-22, FR-23, NFR-6, NFR-9, NFR-20.
Acceptance (e2e):
- View opens the file and download saves identical bytes with the cookie only and no token in the URL; delete asks for confirmation naming the document, cancel changes nothing, confirm removes it, announces it and updates the count; deleting the last entry of a page leads to a valid page; a document deleted elsewhere gives a clear message and a refreshed list.
| deps: T-33 | agent: fe-implementer

**T-43** | FE | P0 | Category picker as a searchable two-level tree, used by the details form and the item editor. Reqs: FR-47, FR-35, NFR-20, NFR-21.
Acceptance (e2e):
- The picker lists the 18 top-level groups with their subcategories (and the user's own), is a labelled, keyboard operable combobox or tree that announces the level, and shows a subcategory with its parent's name (for example "fuel, transport"); typing filters with a debounced, cancelled input; either level can be chosen.
- "Add category" offers a name and an optional top-level parent; the new category is selectable at once; a clash with a visible name at the same level shows a field error; axe reports no violation in the open, filtered, empty-result and error states; no horizontal scroll at 320px.
- Static: the labels shown for system categories come from a front-end map keyed by the stable names and fall back to the name for an unknown key (the Polish labels are not stored by the backend).
| deps: T-28, T-29 | agent: fe-implementer

**T-38** | FE/test | P0 | End-to-end tests `frontend/e2e/documents.spec.ts` and changes to existing ones. Reqs: FR-1 to FR-47 (user-facing ones), NFR-20 to NFR-23, NFR-37.
Acceptance:
- Covers T-28 to T-37 and T-43 against the real API, including a 100-file selection with generated fixtures and a file above 2 MB; a dropped response retry shows one document; a navigation test shows the panel surviving; a sign-out test shows the queue stopped; cross-user 404 is covered by integration tests unless a second user is added.
- Tests create their own data and do not rely on an empty database or folder; axe checks page and panel in loading, empty, error, populated, filtered, form-error and dialog states; 320px has no horizontal page scroll.
- `layout.spec.ts` expects Dashboard and Documents and no other assertion is loosened or skipped; the full suite passes.
| deps: T-27, T-31 to T-37, T-43 | agent: fe-implementer

**T-39** | FE/docs | P1 | Frontend quality and notes. Reqs: NFR-3, NFR-4, NFR-5.
Acceptance: `npm run qa` has zero errors and warnings with unchanged configs and no suppression; `fe-changes.md` lists files, tool results and the smoke result after T-27.
| deps: T-27 to T-38, T-43 | agent: fe-implementer

### Verification

**T-40** | Verify | P0 | Prove every matrix row. Reqs: all FR and NFR; NFR-25 and NFR-24 included.
Acceptance:
- `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass; `evidence/` holds backend JUnit XML, the Playwright report, JUnit XML, screenshots and a passed `prod-smoke.txt`.
- `verification.md` has a PASS line per matrix ID linking the evidence; NFR-25 is shown by the README diagram (upload queue and panel, documents with status, vendors, categories in two levels, items, storage port and shared folder, nginx serving after the backend check).
| deps: T-1 to T-39, T-41 to T-43 | agent: verifier

### Standards and rules coverage

| Rule | Covered by |
|---|---|
| Hexagonal/DDD, bounded contexts, SOLID, PSR, domain invariants | T-1, T-2, T-5, T-11, T-18, T-25, T-26, T-42 |
| REST, structured errors, OpenAPI contract, dev-only docs | T-6, T-7, T-9 to T-16, T-20 |
| Schema conventions, reversible migration keeping data, seeded taxonomy | T-3, T-41 |
| Pagination (keyset), no N+1, indexed query paths, bounded work | T-9, T-11, T-12, T-14, T-18, T-23, T-33 |
| Transaction boundaries | T-7, T-8, T-10, T-14, T-16 |
| Idempotent mutations | T-8, T-10, T-11, T-14, T-30 |
| Cookie-only JWT, no state change on `GET`, CSRF | T-10, T-15, T-17, T-29, T-37 |
| OWASP: access control, upload validation, safe file serving, limits | T-4 to T-8, T-11, T-15, T-17, T-19, T-21, T-27 |
| Streaming and shared storage, stateless tier | T-4, T-7, T-15, T-27 |
| Rate limits | T-19 |
| Logging without PII | T-22 |
| Frontend structure, TypeScript, SCSS, Redux and saga | T-28 to T-30, T-39 |
| Loading, error, empty states; cancellation; debounce; virtualisation | T-33, T-34, T-32, T-43 |
| WCAG 2.1 AA | T-28, T-31 to T-38, T-43 |
| Linters and static analysis | T-26, T-39 |
| Integration and e2e only, no test doubles | T-7, T-18, T-23, T-38, T-40 |
| OCR-readiness and insights readiness (extension) | T-18, T-25, T-33, T-41 |
| Architecture diagram | Architecture stage, checked by T-40 |

## Execution sequence

1. **BE** (`be-implementer`): T-1 → T-2 → T-3 → T-41 → T-4, T-5, T-6 → T-7 → T-8 → T-9 → T-11, T-12 → T-10 → T-42 → T-13, T-14 → T-15 → T-16 → T-17, T-18 → T-19 → T-21 → T-25 → T-20 → T-22 → T-23 → T-24 → T-26.
2. **BE review**.
3. **FE** (`fe-implementer`): T-27 → T-28 → T-29 → T-30 → T-31 → T-32 → T-33 → T-43 → T-34 → T-35 → T-36 → T-37 → T-38 → T-39.
4. **FE review**.
5. **Security review**: object-level access (documents, vendors, categories and parents), key scope, upload validation and limits, file headers and `X-Accel-Redirect` target, storage paths, CSRF, queue stop on session end, logging, rate limits.
6. **Quality gate**.
7. **Verify** (T-40), then docs.

The two size checks of T-24 need the nginx change of T-27, which only `fe-implementer` may write. The BE stage and BE review expect exactly those two checks to fail until T-27; the script puts them last so every other check runs. All checks must pass at verification.

## Completion criteria

- A user selects at least 100 files by picker or drag and drop; they upload in the background with limited concurrency, per-file progress and automatic retry while the panel stays visible across pages; invalid files are reported one by one without stopping the others.
- Every upload becomes a draft with only its kind; a retry with the same key creates no second document.
- The Documents page lists documents newest first with keyset pagination, shows each status, filters and counts drafts, and offers complete, edit, kind change, view, download and delete after confirmation.
- Money, discounts and line totals are `BIGINT` minor units with the currency's digits, ids are UUID v7 `BINARY(16)` (or the justified category id type), enums (kind, status, payment method, unit) are `TINYINT UNSIGNED` with comments, and no float exists anywhere.
- Categories have two levels with 56 seeded system categories (18 top-level, 38 subcategories); users add their own top-level or under a top-level category; a document or item may use either level; a name clash at the same level is an error; no category is nested deeper than two levels.
- Vendors, optional data groups, items with unit, discount, VAT rate and category, and VAT lines work as specified; the line total is stored as printed with only upper-bound checks; only the five required details complete a document.
- Only complete documents are expenses through the `Contract/` query, which sums by a category with a top-level category including its subcategories, counting each document or item once.
- Another user's document, vendor or category is 404 for every operation; invalid or oversized uploads store nothing.
- Files live in the shared folder at `/app/var/documents` behind the storage port, uploads stream, downloads are served by nginx after the backend check, and rows and files stay consistent.
- List and category queries keep a constant query count and use their named indexes; rate limits answer 429 with `Retry-After`.
- Statuses can grow without a schema change and no OCR, queue or worker exists.
- The OpenAPI spec matches the API; `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass with no weakened config or suppression; no open critical or high finding; every matrix row has PASS evidence.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| PHP and nginx defaults are below 10 MB; small fixtures hide it | Boundary tests (T-21), a file above 2 MB in smoke and e2e (T-24, T-38) |
| The smoke size checks fail in the BE stage because nginx changes later | Stated expectation and last position of those checks; T-27 opens the FE stage |
| nginx buffers whole bodies, or PHP buffers 10 MB in memory | `fastcgi_request_buffering off` (T-27), memory assertion (T-7) |
| Dev server (Vite) ignores `X-Accel-Redirect` | Documented dev and test fallback decided by the architect (T-15) |
| Tests write into the dev documents folder | Separate test storage location (T-4) |
| Retry race duplicates a document or orphans a file | Unique `(owner_id, idempotency_key)`; loser cleans up (T-3, T-8) |
| Row and file diverge on a crash | Transaction plus compensation and a bounded reconciliation (T-7, T-16) |
| UUID v7 mapping to `BINARY(16)` trips Doctrine, autowiring or domain purity | Custom type and id value object at the boundary; Deptrac and architecture tests (T-1, T-3) |
| ISO 4217 digits and no money library | Architect picks the source; tests per currency (T-1) |
| Draft count scans millions of rows for a heavy user | `(owner_id, status)` index, architect's method, `EXPLAIN` proof (T-23) |
| N+1 on the list through vendor and category | Single-query or batched load, query count test (T-9, T-23) |
| Vendor and category creation races | Unique constraints and idempotent find-or-create (T-11, T-12) |
| MySQL unique indexes treat NULL as distinct, so sibling-name uniqueness fails for system and top-level categories | Generated column or sentinel named by the architect; integration test creating duplicates concurrently (T-3, T-11, T-41) |
| The rule "an own name may not repeat a visible system name" spans two owners, so an index alone cannot hold it | Domain check plus a re-check in the transaction or a sentinel-owner index, tested with a concurrent create (T-11) |
| A parent could be a subcategory, or another owner's category, breaking the two-level rule | Domain enforces depth and parent visibility; data design keeps it true; integration tests (T-11, T-41) |
| Seeded names are permanent keys; a wrong name needs a later migration | Names reviewed at requirements approval; UI labels in a front-end map, not stored (T-41, T-43) |
| Down migration breaks references to seeded categories, or parents are removed before children | Children before parents on the way down; migrate up, down, up run with referencing data (T-41) |
| Category sums double count a document and its items, or the remainder goes negative when printed line totals exceed the total | `COALESCE` over item and document category in one query; remainder defined by the architect and never negative; tests with items above the total (T-18) |
| Sums by a top-level category become slow or recursive | Subcategory ids come from the small category set; index named in the ADR; `EXPLAIN` test (T-18, T-23) |
| Line totals as printed hide a typing error, and rounding makes sums differ | Upper-bound checks only (T-42); the document total stays authoritative and the UI shows the difference (T-36) |
| Category picker with 56 system plus own categories is hard to use or to make accessible | Searchable two-level combobox with level announced, axe in all states (T-43) |
| Look-alike own categories split later sums | Bounded count, sibling-unique names; merging and renaming are out of scope and recorded for the security and verify stages |
| 100 parallel uploads exhaust workers or the rate limit | Fixed small client concurrency, limit sized for a bulk (T-19, T-30) |
| Re-render storm and memory with 100 `File` objects | Files outside Redux, throttled progress, virtualised panel (T-29, T-30, T-32) |
| Queue keeps sending after sign-out | Cancel on `sessionEnded`, e2e sign-out test (T-30, T-38) |
| A refresh per finished file floods the API | Batched refresh, request count test (T-33) |
| Half-complete or draft document counted as an expense | All-or-nothing domain rule, contract query tested against drafts (T-10, T-18) |
| Active content in an uploaded file | Content-based type, nosniff, CSP and private cache headers (T-7, T-15) |
| Cross-site forged upload | Assessment and control (T-17) |
| PII (NIP, address, vendor, own category names) in logs | Identifier-only logging, tests (T-22) |
| Binary download breaks the JSON-only contract test | Narrow extension for the file operation (T-20) |
| The status design blocks `document-ocr` | Int-backed enum with spare numbers, tolerant label map, use case callable without HTTP (T-25, T-29) |
| Items, VAT lines and totals disagree | Totals authoritative; difference shown, never blocking (T-14, T-36) |
| Dev images keep old PHP limits | Rebuild with `--build`, recorded in `be-changes.md` (T-21, T-26) |
| Accepted limits: no quota, no login throttling, open dev port, drafts accumulate | Recorded for the security review and `implementation.md` |
