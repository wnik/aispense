---
feature: document-upload
stage: plan
status: DONE
---

# Plan: document-upload

## Scope summary

A signed-in user uploads a receipt, invoice or bill (JPEG, PNG or PDF, at most 10 MB) with the expense details, then lists, views or downloads, edits and deletes their own expenses on a new Documents page.

- **Backend:** the first business bounded context (domain, application, infrastructure), the first Doctrine XML mapping and business migration, a storage port with a filesystem adapter, REST endpoints in the OpenAPI spec, upload limits and the production directory.
- **Frontend:** a new feature module, the missing shared UI components, the Documents page and navigation entry, the nginx body limit.
- **Out of scope:** AI or OCR extraction, expense insights, search and filters, replacing the file or changing the kind, per-user quota, login throttling, any change to `docker-compose.yml` or `docker-compose.prod.yml`.

Items marked **extension** go beyond what research requires.

**For the architect to decide** (acceptance criteria follow `architecture.md` for these): context name, endpoint paths and update method, status codes, field error shape, owner key and `Identity/Contract/`, idempotency mechanism, file and database consistency strategy, ISO 4217 source, content type detection, amount upper bound, vendor name maximum length and trimming, page size and its maximum, the time zone that defines "today", the exact byte count of "10 MB", and the file response headers.

## Tasks

Each task reads: ID | area | priority | agent | dependencies | requirements. "Integration" is a test in `backend/tests/Integration/`, "e2e" a Playwright test in `frontend/e2e/`, "static" a tool run or inspection.

### Backend

1. **T-1** | BE | P0 | `be-implementer` | deps: none | FR-4 to FR-9, NFR-1, NFR-2, NFR-18
   Expense domain model and its context.
   Acceptance:
   - Static: the context has `Domain/`, `Application/`, `Infrastructure/`; it is listed in `deptrac.contexts.yaml`; both Deptrac runs and the architecture tests pass; `Domain/` depends on neither Symfony nor Doctrine; `Shared/` gains no business rule.
   - Static: the domain enforces every invariant (amount greater than 0 with at most two fraction digits and within the bound, valid ISO 4217 code, date not in the future, kind one of three, category one of nine, vendor name non-blank and within the maximum). No money value is a float.
   - Static: autowiring in `services.yaml` does not register domain objects as services.
   - Integration: the invariants are observed through the API in T-6 and T-9.

2. **T-2** | BE | P0 | `be-implementer` | deps: T-1 | FR-18, NFR-2, NFR-17, NFR-18, NFR-24
   Persistence: repository port, Doctrine XML mapping and migration.
   Acceptance:
   - Integration: `DatabaseSchemaTest` passes (migrations match the mapping).
   - Static: the amount is stored as an exact decimal or integer type; the schema holds the owner, all expense fields and the file metadata, with an index that serves the owner's list order.
   - Static plus command run: the migration migrates up, down and up again on a database holding a user; the user row is unchanged. The commands and their output are recorded in `be-changes.md`.

3. **T-3** | BE | P0 | `be-implementer` | deps: T-1 | FR-18, FR-19, NFR-8, NFR-15
   Storage port and filesystem adapter.
   Acceptance:
   - Static: the port is declared inside the context without framework types; the adapter is in `Infrastructure/`; the location comes from configuration, with dev and prod using `/app/var/documents`, outside `public/`.
   - Integration: a stored file has a server-generated name; client names such as `../../x.pdf` or two identical names neither escape the storage location nor overwrite a file.
   - Integration: the test environment uses its own storage location, cleaned between tests; running the suite leaves `/app/var/documents` unchanged.

4. **T-4** | BE | P0 | `be-implementer` | deps: T-1 | FR-17, NFR-1, NFR-7
   Owner identity from the authenticated user.
   Acceptance:
   - Static: the context learns the owner only through `Identity/Contract/` (or the mechanism `architecture.md` chooses), never from request data and never through Identity's infrastructure.
   - Integration: a request that sends an owner field for another user does not create or move a record to that user.

5. **T-5** | BE | P0 | `be-implementer` | deps: none | NFR-10, NFR-12, FR-2
   Structured errors for the new cases.
   Acceptance:
   - Integration: validation errors, unsupported file type, oversized file, not found and rejected cross-site requests each answer their documented status with a JSON body matching the documented error schema; a validation error names every invalid field and reveals no internals.
   - Integration: the existing 401, 404, 405 and 500 shapes of the session and user endpoints are unchanged.

6. **T-6** | BE | P0 | `be-implementer` | deps: T-2, T-3, T-4, T-5 | FR-1, FR-3 to FR-9, FR-18, FR-20, NFR-2, NFR-6, NFR-8, NFR-15, NFR-18
   Upload endpoint (multipart `POST`) creating one expense.
   Acceptance (integration):
   - A valid JPEG, PNG and PDF each create one expense owned by the caller, with the success status and representation of the contract; the stored bytes equal the uploaded bytes.
   - An omitted currency is stored as `PLN`; `12.5` is returned as `12.50`; a large valid amount round-trips exactly.
   - Rejected, with no row and no file: amount `0`, negative, three decimals, non-numeric or above the bound; unknown currency; future date or impossible date; blank or too long vendor; unknown kind or category; missing file or field; empty file; two files.
   - Today's date (in the chosen time zone) is accepted.
   - Content decides the type: a text or HTML file named `.pdf` and declared `application/pdf` is rejected; a real PNG with a wrong name and declared type is accepted and served as PNG.
   - Without a cookie: 401 and nothing stored. Any required content detection extension is present in both images (static: `php -m` output in `be-changes.md`).
   - When storage fails (the configured location is not writable as a directory), the response is a structured 500 and no row remains. When the database write fails, no file remains (failure induced without test doubles; if it cannot be, the transaction boundary is proven statically and the reason recorded).

7. **T-7** | BE | P0 | `be-implementer` | deps: T-6 | NFR-16, NFR-15
   Idempotent upload.
   Acceptance (integration):
   - The same upload repeated with the same idempotency identity answers successfully and leaves exactly one expense and one file.
   - A second, distinct upload of the same file and details creates a second expense.
   - One user's idempotency identity never returns or blocks another user's record.
   - Static: a database constraint, not only a prior read, guards against concurrent duplicates.

8. **T-8** | BE | P0 | `be-implementer` | deps: T-6 | FR-11, FR-17, FR-20, NFR-14
   List and single-expense reads.
   Acceptance (integration):
   - The list returns only the caller's expenses, by expense date descending with a stable tie-breaker; walking all pages of records that share a date yields each exactly once.
   - Each item has date, vendor, category, amount, currency and kind; pagination data lets a client know the total or next page.
   - Default page size applies; a size above the maximum and invalid page values follow the contract and never return an unbounded list.
   - A user without expenses gets an empty page.
   - The number of database queries for a list does not grow with the number of items.
   - Reading one own expense returns it; another user's or an unknown identifier returns the same 404.

9. **T-9** | BE | P0 | `be-implementer` | deps: T-8 | FR-15, FR-17, NFR-2, NFR-10, NFR-16
   Edit the expense details.
   Acceptance (integration):
   - Amount, currency, date, vendor and category change and are returned by a later read; kind and file stay unchanged, whatever the request sends.
   - Every invalid value of T-6 is rejected and the record is unchanged.
   - Repeating the same update gives the same result.
   - Another user's or an unknown expense: 404, record unchanged. `GET` never changes state.

10. **T-10** | BE | P0 | `be-implementer` | deps: T-8 | FR-14, FR-17, NFR-6, NFR-9
    View and download the stored file.
    Acceptance (integration):
    - The owner receives the exact bytes with the content type detected at upload, in both inline and attachment use as the contract defines.
    - The response carries `X-Content-Type-Options: nosniff`, a safe `Content-Disposition` (no header injection from the client file name), a `Cache-Control` that forbids shared and persistent caching, and the other headers `architecture.md` requires.
    - Another user's or an unknown expense: 404 JSON. No cookie: 401. No token appears in the URL.

11. **T-11** | BE | P0 | `be-implementer` | deps: T-8 | FR-16, FR-17, NFR-15, NFR-16
    Delete the expense and its file.
    Acceptance (integration):
    - Success removes the row and the file; later read, download and list do not show it.
    - A repeated delete answers 404 and changes nothing else.
    - Another user's expense: 404, with row and file intact.
    - If the file cannot be removed or the database write fails, the outcome follows the consistency strategy: never a row without its file, and no file silently orphaned after a successful response.

12. **T-12** | BE | P0 | `be-implementer` | deps: T-6, T-7, T-9, T-10, T-11 | NFR-10, NFR-6
    Cross-site request forgery protection.
    Acceptance:
    - `architecture.md` records the assessment and the chosen control; integration tests show that a cross-origin or cross-site-marked state-changing request with a valid cookie is rejected and changes nothing, while the app's own requests succeed.
    - If the architect concludes no extra control is needed, static: the written justification covers the multipart `POST` and same-site origins, and an integration test asserts the cookie attributes.

13. **T-13** | BE/test | P0 | `be-implementer` | deps: T-6 to T-12 | FR-20, NFR-13, NFR-12
    OpenAPI description and contract test.
    Acceptance (integration):
    - Every new route and method is in the generated 3.1 spec with parameters, multipart request body, response schemas, headers, cookie security and every status.
    - `OpenApiContractTest` accepts the documented binary media types only for the file operation, still requires JSON elsewhere, and provokes each documented status except 500 of every operation.
    - The spec and Swagger UI remain absent outside dev (existing tests pass).

14. **T-14** | BE | P0 | `be-implementer` | deps: T-6 | FR-2, FR-19, FR-21, NFR-24
    Upload limits and the production image.
    Acceptance:
    - PHP `upload_max_filesize` and `post_max_size` in both the `dev` and `prod` stages let a file of exactly the limit plus the form fields through.
    - Integration: a file of exactly the limit is accepted; one byte over is rejected with the documented error; nothing is stored.
    - Command run against the dev server (`php -S`, after rebuild): a request beyond `post_max_size` gets the documented structured error, not a PHP warning page or a misleading "field missing" error. Output recorded in `be-changes.md`.
    - Static: the `prod` stage creates `/app/var/documents` owned by `www-data`. No compose file other than the e2e one is touched.

15. **T-15** | BE | P1 | `be-implementer` | deps: T-6 to T-11 | NFR-11
    Structured logging.
    Acceptance:
    - Integration: upload, update, delete and failure paths log structured events whose records contain no vendor name, file name, file content, amount or email address.
    - Static: no new log call or exception message passes those values to the log.

16. **T-16** | BE/test | P0 | `be-implementer` | deps: T-10, T-11, T-14 | NFR-22, FR-19, FR-21
    Production smoke test.
    Acceptance (`smoke/prod-smoke.sh` through `docker-compose.smoke.yml`):
    - Existing checks stay. With a session it uploads a small sample file (generated by the script or kept in `smoke/`) as multipart, lists it, downloads identical bytes with the safety headers, edits it and deletes it; without a session upload and download are 401.
    - A file larger than 2 MB and within the limit uploads through nginx and PHP-FPM, and a file over the limit is refused. These two checks depend on T-24 and pass only after the FE stage.
    - Static: the volume write is proven by the upload succeeding on the production image, where `/app/var/documents` is the mounted volume.
    - Each check prints a PASS line to `$SMOKE_REPORT`.

17. **T-17** | BE/docs | P1 | `be-implementer` | deps: T-1 to T-16 | NFR-3, NFR-5, NFR-21, NFR-23
    Backend quality and notes.
    Acceptance:
    - `composer qa` reports zero errors with unchanged tool configs (adding the new context's Deptrac rules is allowed and must only tighten) and no suppressions.
    - `be-changes.md` records endpoints, new dependencies with reasons, configuration, the need to rebuild the dev image, and each tool result.
    - The e2e stack starts healthy; `docker-compose.e2e.yml` changes only if needed.

### Frontend

18. **T-18** | FE | P0 | `fe-implementer` | deps: T-13 | FR-1, FR-11, FR-14 to FR-16, NFR-4, NFR-6, NFR-20
    Feature module `src/features/<module>/` (types, API, actions, reducer, sagas, selectors, public `index.ts`) and API failure mapping.
    Acceptance:
    - Static: files and dependency directions match `AGENTS.md`; every side effect is a typed-redux-saga; no `any`, casts or non-null assertions; the module is wired in `store.ts` and `rootSaga.ts`.
    - Static: `apiFailure` distinguishes validation (with field errors), not found and too large, besides the existing kinds.
    - E2e (through T-20 to T-22): a newer list request cancels the stale one; a double submit sends one request; a retried upload reuses the same idempotency identity; an expired session behaves as today.
    - Static: sign-out clears the expense data from the store, so a second user cannot see it.

19. **T-19** | FE | P0 | `fe-implementer` | deps: none | FR-10, FR-16, NFR-4, NFR-19
    Shared UI: select, file input, date and amount fields, text input for the vendor, confirmation dialog, list or table, pagination, destructive button, empty-state action.
    Acceptance:
    - Static: only what the page needs, in SCSS with shared tokens, reusing `react-aria-components` where it fits; one component per file.
    - E2e (through T-23): labels and errors are programmatically associated, all controls work by keyboard, the dialog traps and restores focus and closes on Escape, axe reports no violation.

20. **T-20** | FE | P0 | `fe-implementer` | deps: T-18, T-19 | FR-11 to FR-13, NFR-14, NFR-20
    Documents page, route and navigation entry.
    Acceptance (e2e):
    - The navigation (desktop and mobile) has a Documents link that opens the page and is marked current.
    - Entries show date, vendor, category, amount with currency and kind, newest first.
    - Pagination reaches every entry; deleting the last entry of a page leads to a valid page.
    - Loading, empty and error (with retry) states are visible and announced; the empty state offers upload.

21. **T-21** | FE | P0 | `fe-implementer` | deps: T-18, T-19, T-20 | FR-1, FR-2, FR-4 to FR-10, NFR-19, NFR-20
    Upload form.
    Acceptance (e2e):
    - A valid submission of each kind adds the entry to the list and announces success; currency starts as PLN; the categories are the nine values.
    - Each invalid value (missing file, over 10 MB, wrong type, amount, currency, date, vendor, kind, category) shows an understandable message tied to its field; focus moves to the first error; entered values are kept.
    - A server rejection (a text file named `.pdf`) and a server or network failure show a message and allow retry.
    - While sending, the form cannot be submitted again.

22. **T-22** | FE | P0 | `fe-implementer` | deps: T-18, T-19, T-20, T-21 | FR-14 to FR-16, NFR-6, NFR-9, NFR-19
    View, download, edit and delete.
    Acceptance (e2e):
    - View opens the stored file and download saves it with identical bytes, using the cookie only; no token in the URL.
    - Edit prefills the five details, validates as on creation, and shows the new values in the correct order; kind and file are not editable.
    - Delete asks for confirmation naming the entry; cancel changes nothing; confirm removes it and announces it.
    - An entry already deleted elsewhere gives an understandable message and a refreshed list.

23. **T-23** | FE/test | P0 | `fe-implementer` | deps: T-20 to T-22, T-24 | FR-1, FR-2, FR-10 to FR-16, NFR-19, NFR-20, NFR-21
    End-to-end tests `frontend/e2e/<module>.spec.ts` and updates to existing ones.
    Acceptance:
    - Covers the criteria of T-18 to T-22 against the real API, including a file between 2 MB and the limit.
    - Tests create their own data and do not depend on an empty database or storage folder; the empty state is reached deterministically (by removing the test user's entries through the app).
    - axe checks the page in its loading, empty, error, populated, form-error and dialog states; a 320px viewport has no horizontal page scrolling.
    - `layout.spec.ts` expects Dashboard and Documents, and still no Insights link; no other existing assertion is loosened or skipped. The full suite passes.

24. **T-24** | FE | P0 | `fe-implementer` | deps: T-14 | FR-2, NFR-8, NFR-22
    nginx body limit in `frontend/nginx.conf`.
    Acceptance:
    - `client_max_body_size` lets a limit-sized upload through to PHP; an oversized request gets a response the app turns into the "file too large" message (matching `architecture.md`).
    - The smoke test passes in full, including the two size checks of T-16.

25. **T-25** | FE/docs | P1 | `fe-implementer` | deps: T-18 to T-24 | NFR-3, NFR-4, NFR-5
    Frontend quality and notes.
    Acceptance: `npm run qa` reports zero errors and warnings with unchanged configs and no suppressions; `fe-changes.md` records changed files, tool results and the smoke result after T-24.

### Verification

26. **T-26** | Verify | P0 | `verifier` | deps: T-1 to T-25 | FR-1 to FR-21, NFR-1 to NFR-24
    Prove every matrix row.
    Acceptance:
    - `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass.
    - `evidence/` holds the backend JUnit XML, the Playwright report, JUnit XML and screenshots, and a passed `prod-smoke.txt`.
    - `verification.md` has a PASS line per matrix ID linking the evidence; NFR-23 is shown by the README diagram.

### Standards and advanced rules coverage

| Rule | Covered by |
|---|---|
| Hexagonal/DDD, bounded contexts, SOLID, PSR, domain invariants | T-1 to T-4, T-17 |
| REST, structured errors, OpenAPI contract, dev-only docs | T-5, T-6, T-8 to T-11, T-13 |
| Pagination, no N+1 | T-8, T-20 |
| Transaction boundaries, idempotent mutations | T-6, T-7, T-9, T-11 |
| Reversible migration | T-2 |
| Cookie-only JWT, no state change on `GET` | T-9, T-10, T-12, T-18, T-22 |
| OWASP: access control, upload validation, safe file serving | T-3, T-4, T-6, T-8 to T-12, T-14 |
| Logging without PII | T-15 |
| Frontend structure, TypeScript, SCSS, Redux and saga | T-18, T-19, T-25 |
| Loading, error, empty states; cancellation; debounce | T-18, T-20, T-21 (no debounced input: there is no search or filter) |
| WCAG 2.1 AA | T-19 to T-23 |
| Linters and static analysis | T-17, T-25 |
| Integration and e2e only, no test doubles | T-6, T-23, T-26 |
| Architecture diagram | Architecture stage (`architect`), checked by T-26 |

## Execution sequence

1. **BE** (`be-implementer`): T-1 → T-2, T-3, T-4, T-5 → T-6 → T-7 → T-8 → T-9, T-10, T-11 → T-12 → T-13 → T-14 → T-15 → T-16 → T-17.
2. **BE review**.
3. **FE** (`fe-implementer`): T-24 → T-19 → T-18 → T-20 → T-21 → T-22 → T-23 → T-25.
4. **FE review**.
5. **Security review**: object-level access, upload validation and limits, file response headers, storage paths, CSRF, logging.
6. **Quality gate**.
7. **Verify** (T-26), then docs.

The two size checks of T-16 need the nginx limit of T-24, which only `fe-implementer` may write. The BE stage and BE review therefore expect exactly those two smoke checks to fail until T-24; the script places them after the other checks so that all others are still exercised. Every check must pass at verification.

## Completion criteria

- A signed-in user can upload, list, view, download, edit and delete expenses on the Documents page; every FR-1 to FR-21 behaves as accepted above.
- Another user's document is 404 for every operation, and invalid or oversized uploads store nothing.
- Files live outside the web root on the configured location, survive container recreation, and rows and files stay consistent.
- The OpenAPI spec describes every endpoint and the contract test passes.
- `composer qa`, `npm run qa`, the e2e suite and the production smoke test pass with no weakened configs or suppressions.
- No open critical or high finding; every matrix row has PASS evidence.
- Volume persistence (FR-19) is shown statically from the compose files and the configured path, plus the smoke upload.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| PHP and nginx defaults are below 10 MB, so small test files hide the problem | Boundary tests (T-14), a file above 2 MB in e2e and smoke (T-16, T-23) |
| The smoke test fails in the BE stage because nginx is changed later | Stated order of checks and expectation in the execution sequence; T-24 comes first in the FE stage |
| Tests write into, or delete from, the dev documents volume | Separate test storage location (T-3) |
| A database failure is hard to induce without test doubles | Induce it through a real constraint or database state where possible; otherwise record the static proof (T-6); the architect states the method |
| Rows and files drift apart on partial failure | Consistency strategy decided by the architect, failure cases in T-6 and T-11 |
| A malicious PDF or polyglot runs in the app origin | Content type check plus safe response headers (T-6, T-10) |
| Same-site request forgery on the multipart upload | Assessment and control (T-12), security review |
| The binary response breaks the JSON-only contract test | Narrow extension for the file operation only (T-13) |
| First domain layer and XML mapping trip autowiring or static tools | T-1 checks wiring and Deptrac; no suppressions; a wrong rule goes to a human |
| Dev images keep old PHP limits | Rebuild with `--build`, recorded in `be-changes.md` (T-14, T-17) |
| Money or dates lose precision between PHP, MySQL, JSON and the browser | Exact types, string amounts as the contract defines, round-trip and "today" cases (T-6) |
| Financial documents raise the impact of the open dev port, missing login throttling and no disk quota | Accepted limitations outside this scope; the security review and `implementation.md` record them |
