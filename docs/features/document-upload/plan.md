---
feature: document-upload
stage: plan
status: DONE
---

# Plan: document-upload

Revised on 2026-12-06 for the human reviewer's changes: bulk background upload, documents that start as drafts ("details missing"), idempotent upload requests, and a design that the later `document-ocr` feature can only add to.

## Scope summary

A signed-in user selects many receipts, invoices and bills at once (at least 100, by file picker or drag and drop). The files upload in the background, a few at a time, with per-file progress, automatic retry and a progress panel that stays visible across pages. Each file becomes a stored document in the status "details missing" (a draft) with only its kind. The user completes amount, currency, date, vendor and category later on a new Documents page, which lists the user's documents newest first with pagination, shows the status of each, filters the drafts and shows how many there are. The user can also view or download the file, change the kind, edit the details and delete a document with its file. Only complete documents are expenses.

- **Backend:** the first business bounded context (domain, application, infrastructure, `Contract/`), the first Doctrine XML mapping and migration (nullable detail columns, an extensible status, an owner-scoped idempotency key with a unique constraint), a storage port with a filesystem adapter, REST endpoints in the OpenAPI spec, upload limits, the production directory and the smoke test.
- **Frontend:** a new feature module with a background upload queue (Redux state and sagas, `File` objects outside the state), the progress panel in `AppLayout`, the Documents page and navigation entry, the details form, the missing shared UI components and the nginx body limit.
- **OCR-readiness (extension, human decision of 2026-12-06):** the document carries a status field with room for more states, the details sit in nullable fields that a later process can fill, and the page shows each document's status. No OCR, queue, worker, Symfony Messenger or model is built.
- **Out of scope:** AI or OCR extraction, the `document-ocr` queue and worker, `expense-insights` charts, replacing a stored file, resuming uploads after a reload, per-user quota, login throttling, content deduplication, any change to `docker-compose.yml` or `docker-compose.prod.yml`.

Items marked **extension** go beyond the requirement list of `research.md`. The matrix builder must give every extension task a row.

**For the architect to decide** (acceptance criteria follow `architecture.md` for these): context name, endpoint paths and update methods, status codes, the status values and their wire names, the field error shape, the owner key and `Identity/Contract/`, the idempotency key transport, lifetime and conflict behaviour, the file and database consistency strategy, the ISO 4217 source, content type detection, the amount upper bound, the vendor name maximum length, the page size and its maximum, the list order key, how the draft count is returned, the time zone that defines "today", the exact byte count of "10 MB", the file response headers, the client concurrency, retry attempts and delays, where `File` objects are kept, whether the original file name is stored as display metadata, and how list refreshes are batched.

## Tasks

Each task reads: ID | area | priority | agent | dependencies | requirements. "Integration" is a test in `backend/tests/Integration/`, "e2e" a Playwright test in `frontend/e2e/`, "static" a tool run or inspection.

### Backend

1. **T-1** | BE | P0 | `be-implementer` | deps: none | FR-4, FR-13, FR-14, NFR-1, NFR-2
   Document domain model and its context: the document, its kind, status, details and file reference.
   Acceptance:
   - Static: the context has `Domain/`, `Application/`, `Infrastructure/` and `Contract/`; it is listed in `deptrac.contexts.yaml`; both Deptrac runs and the architecture tests pass; `Domain/` depends on neither Symfony nor Doctrine; `Shared/` gains no business rule; `services.yaml` autowiring does not register domain objects as services.
   - Static: the domain enforces every invariant: amount greater than 0 with at most two fraction digits and within the bound, valid ISO 4217 code, date not in the future, kind one of three (default receipt), category one of nine, vendor non-blank and within the maximum. No money value is a float.
   - Static: the domain rejects a half-complete document: the five details are applied together or not at all, and the status follows from them (draft when none, complete when all five), never from the client.
   - Integration: the invariants are observed through the API in T-6 and T-9.

2. **T-2** | BE | P0 | `be-implementer` | deps: T-1 | FR-13, FR-19, NFR-15, NFR-17, NFR-18, NFR-19, NFR-26
   Persistence: repository port, Doctrine XML mapping and one reversible migration.
   Acceptance:
   - Integration: `DatabaseSchemaTest` passes (migrations match the mapping).
   - Static: amount stored as an exact decimal or integer type; the five detail columns are nullable; the status is a string column (not a database enum) so that a later feature adds states without a type change; the schema holds the owner, kind, file metadata, upload time and the idempotency key.
   - Static: a unique constraint on owner and idempotency key; indexes that serve the owner's list order, the owner's draft filter and the owner's draft count.
   - Static plus command run: the migration migrates up, down and up again on a database holding a user; the user row is unchanged. Commands and output are recorded in `be-changes.md`.

3. **T-3** | BE | P0 | `be-implementer` | deps: T-1 | FR-26, FR-27, NFR-8, NFR-16
   Storage port and filesystem adapter.
   Acceptance:
   - Static: the port is declared in the context without framework types; the adapter is in `Infrastructure/`; the location comes from configuration, `/app/var/documents` in dev and prod, outside `public/`.
   - Integration: a stored file has a server-generated name; client names such as `../../x.pdf` or two identical names neither escape the storage location nor overwrite a file.
   - Integration: the test environment uses its own storage location, cleaned between tests; running the suite leaves `/app/var/documents` unchanged.

4. **T-4** | BE | P0 | `be-implementer` | deps: T-1 | FR-24, NFR-1, NFR-7
   Owner identity from the authenticated user.
   Acceptance:
   - Static: the context learns the owner only through `Identity/Contract/` (or the mechanism `architecture.md` chooses), never from request data and never through Identity's infrastructure.
   - Integration: a request that sends an owner field for another user does not create or move a document to that user.

5. **T-5** | BE | P0 | `be-implementer` | deps: none | FR-2, FR-6, FR-15, NFR-13
   Structured errors for the new cases, with machine-readable per-file outcomes.
   Acceptance:
   - Integration: validation errors, unsupported file type, oversized file, not found and rejected cross-site requests each answer their documented status with a JSON body matching the documented error schema. The oversized, wrong-type and invalid-field outcomes have distinct codes, so a client can tell "retry" from "report".
   - Integration: a validation error names every invalid field and reveals no internals.
   - Integration: the existing 401, 404, 405 and 500 shapes of the session and user endpoints are unchanged (NFR-26).

6. **T-6** | BE | P0 | `be-implementer` | deps: T-2, T-3, T-4, T-5 | FR-1 to FR-4, FR-6, FR-13, FR-26, NFR-6, NFR-8, NFR-16
   Upload endpoint (multipart `POST`, one file per request) creating one draft document.
   Acceptance (integration):
   - A valid JPEG, PNG and PDF each create one document owned by the caller in the status "details missing", with the contract's success status and representation; the stored bytes equal the uploaded bytes; no detail fields are set.
   - The kind defaults to receipt when omitted; each of the three kinds is accepted; an unknown kind is rejected.
   - Rejected, with no row and no file: missing file, empty file, two files, a file over the limit, and a file whose content is not JPEG, PNG or PDF.
   - Content decides the type: a text or HTML file named `.pdf` and declared `application/pdf` is rejected; a real PNG with a wrong name and declared type is accepted and served as PNG.
   - Detail fields sent with the upload are ignored or rejected as the contract defines, and never complete the document.
   - Without a cookie: 401 and nothing stored. Any required content detection extension is present in both images (static: `php -m` output in `be-changes.md`).
   - When storage fails (the configured location is not writable), the response is a structured 500 and no row remains. When the database write fails, no file remains (induced without test doubles; if that cannot be done, the transaction boundary is proven statically and the reason recorded).

7. **T-7** | BE | P0 | `be-implementer` | deps: T-6 | FR-11, FR-12, NFR-7, NFR-16, NFR-17
   Idempotent upload.
   Acceptance (integration):
   - The same upload repeated with the same idempotency key answers as the contract defines, returns the document the first request created, and leaves exactly one document and one file.
   - Two concurrent requests with the same key produce one document and one file; the loser leaves no orphaned file.
   - The same key with a different file follows the contract's documented conflict behaviour and changes nothing.
   - A second upload of the same file with a new key creates a second document.
   - One user's key never returns or blocks another user's document.
   - Static: a database unique constraint, not only a prior read, guards against concurrent duplicates.

8. **T-8** | BE | P0 | `be-implementer` | deps: T-6 | FR-17, FR-19, FR-24, NFR-15
   List, draft filter, draft count and single-document read.
   Acceptance (integration):
   - The list returns only the caller's documents, newest first by the architect's key, with a stable tie-breaker; walking all pages of documents that share a key yields each exactly once, for drafts and complete documents mixed.
   - Each item has id, status, kind, upload time and, when complete, date, vendor, category, amount and currency; a draft shows null details.
   - The draft filter returns only drafts; the draft count covers all the caller's drafts, not the page, and changes as documents are uploaded and completed.
   - Default page size applies; a size above the maximum and invalid page values follow the contract and never return an unbounded list; a user without documents gets an empty page and a count of 0.
   - The number of database queries for a list does not grow with the number of items (asserted with 1 and with many).
   - Reading one own document returns it; another user's or an unknown identifier returns the same 404.

9. **T-9** | BE | P0 | `be-implementer` | deps: T-8 | FR-13, FR-14, FR-16, NFR-2, NFR-10, NFR-16
   Complete or edit the details, and change the kind.
   Acceptance (integration):
   - Sending all five valid details to a draft makes it complete; a later read and list show it complete, and the draft count drops by one.
   - Editing a complete document changes the details with the same validation.
   - A partial set of details is rejected and the document stays unchanged: a document is never half complete.
   - Rejected, record unchanged: amount `0`, negative, three decimals, non-numeric or above the bound; unknown currency; future or impossible date; blank or too long vendor; unknown category. An omitted currency is stored as `PLN`; `12.5` is returned as `12.50`; a large valid amount round-trips exactly; today's date (in the chosen time zone) is accepted.
   - The kind of a draft and of a complete document can be changed; the file and the owner never change, whatever the request sends; the status is never taken from the request.
   - Repeating the same update gives the same result.
   - Another user's or an unknown document: 404, record unchanged. `GET` never changes state.

10. **T-10** | BE | P0 | `be-implementer` | deps: T-8 | FR-22, NFR-6, NFR-9
    View and download the stored file.
    Acceptance (integration):
    - The owner receives the exact bytes with the content type detected at upload, for a draft and for a complete document, in the inline and attachment uses the contract defines.
    - The response carries `X-Content-Type-Options: nosniff`, a safe `Content-Disposition` (no header injection from a client file name), a `Cache-Control` that forbids shared and persistent caching, and the other headers `architecture.md` requires.
    - Another user's or an unknown document: 404 JSON. No cookie: 401. No token appears in the URL.

11. **T-11** | BE | P0 | `be-implementer` | deps: T-8 | FR-23, FR-24, NFR-16
    Delete a document and its file.
    Acceptance (integration):
    - Success removes the row and the file; later read, download, list and draft count no longer show it.
    - A repeated delete answers 404 and changes nothing else.
    - Another user's document: 404, row and file intact.
    - If the file cannot be removed or the database write fails, the outcome follows the consistency strategy: never a row without its file, and no file silently orphaned after a successful response.

12. **T-12** | BE | P0 | `be-implementer` | deps: T-6, T-7, T-9, T-10, T-11 | NFR-6, NFR-10
    Cross-site request forgery protection of the state-changing requests, including the multipart upload.
    Acceptance:
    - `architecture.md` records the assessment and the chosen control; integration tests show that a cross-origin or cross-site-marked state-changing request with a valid cookie is rejected and changes nothing, while the app's own requests succeed.
    - If the architect concludes no extra control is needed, static: the written justification covers the multipart `POST` and same-site origins, and an integration test asserts the cookie attributes.

13. **T-13** | BE | P0 | `be-implementer` | deps: T-8 | FR-25, NFR-1
    Expense query for the later `expense-insights` feature through the context's `Contract/`.
    Acceptance:
    - Integration: the contract query returns only the caller's complete documents and never a draft (a test sets up drafts and complete documents through the API and reads the query through a real kernel service, no test double).
    - Static: no other context reads the document table; the architecture tests and the context Deptrac rules pass.
    - No endpoint or chart is added for insights.

14. **T-14** | BE | P0 | `be-implementer` | deps: T-6 to T-13 | FR-28, NFR-13, NFR-14
    OpenAPI description and contract test.
    Acceptance (integration):
    - Every new route and method is in the generated 3.1 spec with parameters, the multipart request body, the idempotency key, response schemas, headers, cookie security and every status.
    - The status values are documented as an extensible set so that a later value is an additive change.
    - `OpenApiContractTest` accepts the documented binary media types only for the file operation, still requires JSON elsewhere, and provokes each documented status except 500 of every operation, including the repeated-key response.
    - The spec and Swagger UI remain absent outside dev (existing tests pass).

15. **T-15** | BE | P0 | `be-implementer` | deps: T-6 | FR-2, FR-29, NFR-12, NFR-24
    Upload limits and the production image.
    Acceptance:
    - PHP `upload_max_filesize` and `post_max_size` in both the `dev` and `prod` stages let a file of exactly the limit plus the form fields through.
    - Integration: a file of exactly the limit is accepted; one byte over is rejected with the documented error; nothing is stored.
    - Command run against the dev server (`php -S`, after rebuild): a request beyond `post_max_size` gets the documented structured error, not a PHP warning page or a misleading "field missing" error; the client can tell it must not retry. Output recorded in `be-changes.md`.
    - Static: the `prod` stage creates `/app/var/documents` owned by `www-data`. No compose file other than the e2e one is touched.

16. **T-16** | BE | P1 | `be-implementer` | deps: T-6 to T-11 | NFR-11
    Structured logging.
    Acceptance:
    - Integration: upload (new and repeated), update, delete and failure paths log structured events carrying only generated identifiers and the outcome; no vendor name, file name, file content, amount, idempotency key or email address, including when 100 uploads are logged.
    - Static: no new log call or exception message passes those values to the log.

17. **T-17** | BE/test | P0 | `be-implementer` | deps: T-10, T-11, T-15 | FR-12, FR-22, FR-26, FR-27, NFR-24
    Production smoke test.
    Acceptance (`smoke/prod-smoke.sh` through `docker-compose.smoke.yml`):
    - Existing checks stay. With a session the script uploads a small sample file as multipart (generated by the script or kept in `smoke/`) and gets a draft, uploads it again with the same key and the list still holds one document, lists it, downloads identical bytes with the safety headers, completes its details, and deletes it; without a session upload and download are 401.
    - A file larger than 2 MB and within the limit uploads through nginx and PHP-FPM, and a file over the limit is refused. These two checks depend on T-20 and pass only after the FE stage.
    - Static: the volume write is proven by the upload succeeding on the production image, where `/app/var/documents` is the mounted volume.
    - Each check prints a PASS line to `$SMOKE_REPORT`.

18. **T-18** | BE | P0 | `be-implementer` | deps: T-1, T-2, T-8, T-9, T-14 | FR-13, FR-18, NFR-2, NFR-18 — **extension** (OCR-readiness)
    The document can only be added to by `document-ocr`.
    Acceptance:
    - Static: the status is one backed enumeration in the domain whose values are `details missing` and `complete` today; it is stored as a string; no code branches on "any status other than these two" in a way that breaks when a value is added; the Documents list, filter and count are written so that a new status needs no change to existing queries or migrations.
    - Static: applying details is one application use case, separate from the HTTP controller, that fills all five fields and moves the status; a later background process can call it without HTTP. It is not wired to any queue.
    - Static: the five detail columns and the status are the only places a later process fills; nothing in the schema assumes the details are entered by a user.
    - Integration: the API returns the status as a documented string for every document; a document is "complete" and counts as an expense only in the status `complete` (shown by T-8, T-9 and T-13).
    - Static: no Symfony Messenger, worker, queue, OCR or model dependency is added to `composer.json` or the images.
    - The architect records the intended additive path for `document-ocr` in `architecture.md`.

19. **T-19** | BE/docs | P1 | `be-implementer` | deps: T-1 to T-18 | NFR-3, NFR-5, NFR-23, NFR-26
    Backend quality and notes.
    Acceptance:
    - `composer qa` reports zero errors with unchanged tool configs (adding the new context's Deptrac rules is allowed and must only tighten) and no suppressions.
    - `be-changes.md` records endpoints, new dependencies with reasons, configuration, the need to rebuild the dev image, and each tool result.
    - The e2e stack starts healthy; `docker-compose.e2e.yml` changes only if needed, for example a second user for ownership checks.

### Frontend

20. **T-20** | FE | P0 | `fe-implementer` | deps: T-15 | FR-2, NFR-8, NFR-12
    nginx body limit in `frontend/nginx.conf`.
    Acceptance:
    - `client_max_body_size` lets a limit-sized upload through to PHP; an oversized request gets a response the app turns into the "file too large" message (matching `architecture.md`).
    - The smoke test passes in full, including the two size checks of T-17.

21. **T-21** | FE | P0 | `fe-implementer` | deps: none | FR-5, FR-8, FR-10, FR-15, FR-20, NFR-4, NFR-20
    Shared UI: file input and drop zone, progress bar, select, date and amount fields, vendor text input, confirmation dialog, list or table, pagination, toggle, destructive button, empty-state action, status badge and live region.
    Acceptance:
    - Static: only what the pages need, in SCSS with shared tokens, reusing `react-aria-components` where it fits; one component per file; a status is shown as text, never by colour alone.
    - E2e (through T-29): labels and errors are programmatically associated, every control works by keyboard, the dialog traps and restores focus and closes on Escape, axe reports no violation.

22. **T-22** | FE | P0 | `fe-implementer` | deps: T-14, T-21 | FR-1, FR-12, FR-30, NFR-4, NFR-6
    Feature module `src/features/<module>/`: types, API, actions, reducer, selectors, public `index.ts`, store and root saga wiring, and API failure mapping.
    Acceptance:
    - Static: files and dependency directions match `AGENTS.md`; no `any`, casts or non-null assertions; the module is wired in `store.ts` and `rootSaga.ts`; other modules use it only through `index.ts`.
    - Static: `File` objects are kept outside the Redux state (a registry keyed by a generated id, or the architect's choice); the store keeps its default serialisability checks and they raise no warning with 100 files queued.
    - Static: `apiFailure` distinguishes validation (with field errors), not found, too large, unsupported type and the retryable and non-retryable kinds, besides the existing ones.
    - Static: the status type accepts the two known values and a future string without a crash.
    - E2e (through T-29): sign-out and a 401 clear the module's data from the store, so a second user cannot see it.

23. **T-23** | FE | P0 | `fe-implementer` | deps: T-22 | FR-7 to FR-12, FR-30, NFR-4, NFR-12, NFR-22
    Background upload queue: sagas for concurrency, retries, cancellation and idempotency keys.
    Acceptance (e2e through T-29):
    - At most the architect's number of uploads run at once with 100 files queued; the rest wait.
    - A key is generated per file when the selection is made and reused on every attempt of that file; a retried transfer after a dropped response leaves one document.
    - A transient failure (network error, timeout, 5xx) is retried with a growing delay up to the limit and then shown as failed; a 4xx rejection other than a timeout is not retried and is reported on that file; a "file too large" answer is not retried.
    - A 401 or sign-out cancels in-flight and waiting transfers; no waiting file is sent under another session and the queue state is cleared.
    - Static: every effect is a typed-redux-saga; progress updates are throttled; per-file updates are cheap enough for 100 files.

24. **T-24** | FE | P0 | `fe-implementer` | deps: T-23, T-21 | FR-3, FR-4, FR-5, FR-6, FR-15, NFR-20
    File selection by picker and by drag and drop, with per-file checks and the kind choice.
    Acceptance (e2e):
    - Selecting 100 valid files by picker, and by a synthesised drop, queues all 100; the keyboard operates the picker.
    - A selection mixing valid files with a file over 10 MB and a file of a wrong type (by content, for example a text file named `.png`) reports each invalid file by name with its reason, and uploads the valid ones.
    - The default kind is receipt and the user can choose another kind for the selection before it starts; each kind reaches the server.
    - Invalid files never block or remove the valid ones; reports are announced by a summarising live region, not one announcement per file.

25. **T-25** | FE | P0 | `fe-implementer` | deps: T-23, T-24 | FR-8, FR-10, FR-11, NFR-20, NFR-22
    Progress panel in `AppLayout`.
    Acceptance (e2e):
    - The panel shows each file as waiting, uploading with a percentage, done, failed or rejected, and a total; progress bars have names; the list is virtualised or bounded for 100 files.
    - The panel stays visible and keeps running while the user navigates between pages; it is reachable by keyboard and announced politely and summarised.
    - A failed file offers a retry; a finished batch can be dismissed.
    - Closing or reloading the page may cancel unsent files; files already uploaded are on the Documents page afterwards.

26. **T-26** | FE | P0 | `fe-implementer` | deps: T-22, T-21 | FR-17 to FR-21, NFR-15, NFR-20, NFR-21 and the OCR-readiness extension of T-18
    Documents page, route, navigation entry, status display and draft filter.
    Acceptance (e2e):
    - The navigation (desktop and mobile) has a Documents link that opens the page and is marked current.
    - A complete entry shows date, vendor, category, amount with currency, kind and its status; a draft shows "details missing" as text, its kind, when it was uploaded, and a way to complete it.
    - A toggle filters the drafts, shows the count of all drafts (not the page) and an empty state for a filter that matches nothing.
    - Newest first; pagination reaches every entry; deleting the last entry of a page leads to a valid page.
    - Loading, empty and error (with retry) states are visible and announced; the empty state offers upload; a stale list request is cancelled.
    - The list and the draft count update as uploads finish, in batched refreshes, not one request per file (shown with 100 files by counting list requests).

27. **T-27** | FE | P0 | `fe-implementer` | deps: T-26 | FR-14, FR-15, FR-16, NFR-19, NFR-20, NFR-21
    Details form (complete or edit) and kind change.
    Acceptance (e2e):
    - Completing a draft with valid values makes it complete: the entry shows the details, the draft count drops and the status text changes; currency starts as PLN and the categories are the nine values.
    - Each invalid value (amount, currency, date, vendor, category) shows an understandable message tied to its field; focus moves to the first error; entered values are kept; a server validation error is shown on its field.
    - Editing a complete document prefills the five details and validates as when completing; the form cannot be submitted twice while a request runs; a failure shows a message and allows retry.
    - The kind of a draft and of a complete document can be changed; the file is not replaceable.

28. **T-28** | FE | P0 | `fe-implementer` | deps: T-26 | FR-22, FR-23, NFR-6, NFR-9, NFR-20
    View, download and delete.
    Acceptance (e2e):
    - View opens the stored file and download saves it with identical bytes, using the cookie only; no token in the URL.
    - Delete asks for confirmation naming the document; cancel changes nothing; confirm removes it and announces it; the draft count is updated.
    - A document already deleted elsewhere gives an understandable message and a refreshed list.

29. **T-29** | FE/test | P0 | `fe-implementer` | deps: T-20, T-24 to T-28 | FR-1 to FR-30, NFR-20 to NFR-23
    End-to-end tests `frontend/e2e/<module>.spec.ts` and updates to existing ones.
    Acceptance:
    - Covers the criteria of T-22 to T-28 against the real API, including a 100-file selection with generated valid fixtures and a file between 2 MB and the limit.
    - A retry test drops a response at the network boundary and shows one document; a navigation test shows the panel surviving route changes; a sign-out test shows the queue stopped.
    - Tests create their own data and do not depend on an empty database or storage folder; the empty state is reached deterministically by removing the test user's documents through the app.
    - axe checks the page and panel in loading, empty, error, populated, filtered, form-error and dialog states; a 320px viewport has no horizontal page scrolling.
    - `layout.spec.ts` expects Dashboard and Documents, and still no Insights link; no other existing assertion is loosened or skipped. The full suite passes.

30. **T-30** | FE/docs | P1 | `fe-implementer` | deps: T-20 to T-29 | NFR-3, NFR-4, NFR-5
    Frontend quality and notes.
    Acceptance: `npm run qa` reports zero errors and warnings with unchanged configs and no suppressions; `fe-changes.md` records changed files, tool results and the smoke result after T-20.

### Verification

31. **T-31** | Verify | P0 | `verifier` | deps: T-1 to T-30 | FR-1 to FR-30, NFR-1 to NFR-26
    Prove every matrix row.
    Acceptance:
    - `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass.
    - `evidence/` holds the backend JUnit XML, the Playwright report, JUnit XML and screenshots, and a passed `prod-smoke.txt`.
    - `verification.md` has a PASS line per matrix ID linking the evidence; NFR-25 is shown by the README diagram, which must show the bulk upload queue and progress panel, draft and complete documents and the idempotency key.

### Standards and advanced rules coverage

| Rule | Covered by |
|---|---|
| Hexagonal/DDD, bounded contexts, SOLID, PSR, domain invariants | T-1 to T-4, T-13, T-18, T-19 |
| REST, structured errors, OpenAPI contract, dev-only docs | T-5, T-6, T-8 to T-11, T-14 |
| Pagination, no N+1 | T-8, T-26 |
| Transaction boundaries | T-6, T-7, T-9, T-11 |
| Idempotent mutations | T-7, T-9, T-17, T-23 |
| Reversible migration keeping data | T-2 |
| Cookie-only JWT, no state change on `GET` | T-9, T-10, T-12, T-22, T-28 |
| OWASP: access control, upload validation, safe file serving, resource limits | T-3, T-4, T-6 to T-12, T-15, T-23 |
| Logging without PII | T-16 |
| Frontend structure, TypeScript, SCSS, Redux and saga | T-21 to T-23, T-30 |
| Loading, error and empty states; cancellation; debounced and batched refresh | T-22, T-23, T-26, T-27 (the draft filter is a toggle, so there is no debounced text input) |
| WCAG 2.1 AA | T-21, T-24 to T-29 |
| Linters and static analysis | T-19, T-30 |
| Integration and e2e only, no test doubles | T-6, T-13, T-29, T-31 |
| OCR-readiness (extension) | T-18, T-26 |
| Architecture diagram | Architecture stage (`architect`), checked by T-31 |

## Execution sequence

1. **BE** (`be-implementer`): T-1 → T-2, T-3, T-4, T-5 → T-6 → T-7 → T-8 → T-9, T-10, T-11, T-13 → T-12 → T-18 → T-14 → T-15 → T-16 → T-17 → T-19.
2. **BE review**.
3. **FE** (`fe-implementer`): T-20 → T-21 → T-22 → T-23 → T-24 → T-25 → T-26 → T-27 → T-28 → T-29 → T-30.
4. **FE review**.
5. **Security review**: object-level access, idempotency key scope, upload validation and limits, file response headers, storage paths, CSRF, session end of the queue, logging.
6. **Quality gate**.
7. **Verify** (T-31), then docs.

The two size checks of T-17 need the nginx limit of T-20, which only `fe-implementer` may write. The BE stage and BE review therefore expect exactly those two smoke checks to fail until T-20; the script places them after the other checks so that all others are still exercised. Every check must pass at verification.

## Completion criteria

- A signed-in user can select at least 100 files by picker or drag and drop; they upload in the background with limited concurrency, per-file progress and automatic retry, while a progress panel stays visible across pages; invalid files are reported one by one without stopping the others (FR-1 to FR-12, FR-30).
- Every uploaded file is a draft with only its kind; a retried upload with the same key creates no second document.
- On the Documents page the user sees every document with its status, filters and counts the drafts, completes or edits the details, changes the kind, views or downloads the file and deletes a document after confirmation (FR-13 to FR-23).
- Only complete documents are expenses: the `Contract/` query returns no draft (FR-25).
- The status field holds the two states of this run as an extensible string, the details are nullable fields that an application use case fills, and no OCR, queue or worker exists (T-18).
- Another user's document is 404 for every operation, and invalid or oversized uploads store nothing.
- Files live outside the web root on the configured location, survive container recreation, and rows and files stay consistent.
- The OpenAPI spec describes every endpoint and the contract test passes.
- `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass with no weakened configs or suppressions.
- No open critical or high finding; every matrix row has PASS evidence.
- Volume persistence (FR-27) is shown statically from the compose files and the configured path, plus the smoke upload.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| PHP and nginx defaults are below 10 MB, so small test files hide the problem | Boundary tests (T-15), a file above 2 MB in e2e and smoke (T-17, T-29) |
| The smoke test fails in the BE stage because nginx is changed later | Stated order of checks and expectation in the execution sequence; T-20 comes first in the FE stage |
| Tests write into, or delete from, the dev documents volume | Separate test storage location (T-3) |
| A retry race creates two documents or an orphaned file | Database unique constraint on owner and key, loser cleans up (T-2, T-7) |
| 100 parallel requests exhaust PHP workers or the disk | Small fixed client concurrency, per-file 10 MB limit (T-23, T-15); no quota is an accepted limitation recorded in `implementation.md` |
| Re-render storm or memory growth with 100 `File` objects and progress events | Files outside Redux state, throttled progress, virtualised or bounded panel (T-22, T-23, T-25) |
| Non-serialisable `File` objects trigger Redux checks | Registry outside the store; default checks stay on (T-22) |
| The queue keeps sending after sign-out | The queue listens to `sessionEnded`, cancels and clears (T-23), e2e sign-out test (T-29) |
| An oversized request loses its body and key, and a retry loops | The structured oversized error is not retried (T-5, T-15, T-23) |
| A list refresh per finished file floods the API | Batched refresh, request count asserted with 100 files (T-26) |
| The status design blocks `document-ocr` and forces a rewrite | String status, tolerant clients, a use case that fills details, no assumptions about who fills them (T-18, T-22) |
| A half-complete document leaks into expenses | Domain invariant, all-or-nothing details, contract query tested against drafts (T-1, T-9, T-13) |
| A database failure is hard to induce without test doubles | Induce it through a real constraint or database state where possible; otherwise record the static proof (T-6) |
| A malicious PDF or polyglot runs in the app origin | Content type check plus safe response headers (T-6, T-10) |
| Same-site request forgery on the multipart upload, with higher impact for bulk | Assessment and control (T-12), security review |
| The binary response breaks the JSON-only contract test | Narrow extension for the file operation only (T-14) |
| First domain layer and XML mapping trip autowiring or static tools | T-1 checks wiring and Deptrac; no suppressions; a wrong rule goes to a human |
| Dev images keep old PHP limits | Rebuild with `--build`, recorded in `be-changes.md` (T-15, T-19) |
| Money or dates lose precision between PHP, MySQL, JSON and the browser | Exact types, string amounts as the contract defines, round-trip and "today" cases (T-9) |
| Drafts accumulate with no expiry | The filter and the count (T-8, T-26) are the remedy in scope; recorded as a limitation |
| Financial documents raise the impact of the open dev port, missing login throttling and no disk quota | Accepted limitations outside this scope; the security review and `implementation.md` record them |
