---
feature: document-upload
stage: research
status: DONE
open_questions: 0
---

# Research: document-upload

Revised on 2026-12-06 after the human reviewer changed the requirements: bulk upload in the
background, documents that start as drafts ("details missing"), and idempotent upload requests.

## Goal

A signed-in user selects many receipts, invoices and bills at once (at least 100 in one
selection, by file picker or drag and drop). The files upload in the background, a few at a time,
while the user keeps using and navigating the app, and a progress panel shows each file. Every
uploaded file becomes a stored document in the state "details missing" (a draft) with only its
kind (receipt, invoice or bill; default receipt; changeable later). The user completes the
expense details later (amount, currency, date, vendor, category) from the new Documents page,
which lists the user's documents newest first with pagination, can filter the documents that
still need details and shows how many there are. The user can also view or download the file,
change the kind, edit the details and delete a document with its file. Each user sees and changes
only their own documents. Only documents with complete details are expenses for the later
`expense-insights` feature, which is not part of this run. AI and OCR extraction are out of scope.

## Functional requirements

Upload (one file per request; a bulk upload is many requests):

- FR-1: Upload one document file (JPEG, PNG or PDF) with its kind, creating one stored document owned by the signed-in user in the state "details missing"; no expense details are sent with the upload — P0 — BE+FE
- FR-2: Reject a file larger than 10 MB with a structured error and a message the user can understand — P0 — BE+FE
- FR-3: Accept a file only if its content is JPEG, PNG or PDF; the file name and the client-declared type do not decide — P0 — BE
- FR-4: Record the document kind, one of receipt, invoice or bill, defaulting to receipt when none is sent — P0 — BE+FE
- FR-5: The user can select many files at once, at least 100 in one selection, by file picker and by drag and drop — P0 — FE
- FR-6: Each selected file is checked on its own against the same limits (type, 10 MB); an invalid file is reported individually, with its name and the reason, and does not stop or remove the valid files of the selection — P0 — BE+FE
- FR-7: Uploads run in the background with limited concurrency (a few files at a time); the user never has to wait on the page that started them — P0 — FE
- FR-8: Progress is shown per file (waiting, uploading with a percentage, done, failed, rejected) and as a total — P0 — FE
- FR-9: A failed transfer is retried automatically (a transient failure such as a network error, a timeout or a 5xx response); a rejection that retrying cannot fix (a 4xx other than a timeout) is not retried and is reported on that file; when automatic retries are used up the file is shown as failed — P0 — FE
- FR-10: A progress panel stays visible while the user keeps using the app and navigating between pages, and survives route changes; it can be reached with the keyboard and by assistive technology — P0 — FE
- FR-11: Reloading or closing the tab may cancel the files not yet sent; files already uploaded stay stored — P0 — FE+BE
- FR-12: Every upload request is idempotent: a retry of the same file in the same batch does not create a second document and returns the document the first request created — P0 — BE+FE
- FR-13: A document is either a draft ("details missing") or complete; a document becomes complete when all five details (amount, currency, date, vendor, category) are present and valid, and the state is derived from the data, not set by the client — P0 — BE
- FR-14: Complete a document's details later: amount (decimal greater than 0, two decimal places), currency (ISO 4217 code, default PLN), date (not in the future), vendor name, and category from the fixed list groceries, restaurants, transport, utilities, housing, health, entertainment, shopping, other; the rules are the same as in the original task — P0 — BE+FE
- FR-15: The details can be completed in an accessible form that tells the user what is invalid — P0 — FE
- FR-16: Edit the details of a complete document with the same validation, and change the kind of any document (draft or complete) — P0 — BE+FE

Documents page:

- FR-17: A Documents page, reachable from the app navigation, lists the user's documents newest first with pagination — P0 — BE+FE
- FR-18: A complete entry shows date, vendor, category, amount with currency and the document kind; a draft entry shows that its details are missing, its kind and when it was uploaded, and offers a way to complete them — P0 — FE
- FR-19: The page can filter the documents that still need details, and shows how many there are (the count is of all the user's drafts, not of the current page) — P0 — BE+FE
- FR-20: The page has loading, empty and error states, including an empty state for a filter that matches nothing — P0 — FE
- FR-21: The list and the draft count update as background uploads finish, without the user reloading, and without a request per file for the 100-file case — P1 — FE
- FR-22: View or download the stored file of a document — P0 — BE+FE
- FR-23: Delete a document together with its stored file, only after the user confirms — P0 — BE+FE
- FR-24: Reading, listing, counting, downloading, editing and deleting are limited to the owner; an attempt on another user's document returns 404 — P0 — BE
- FR-25: Only documents with complete details are available to the later `expense-insights` feature as expenses; drafts are excluded — P0 — BE

Storage and API:

- FR-26: Store files outside the web root behind a storage port with a filesystem adapter; the database holds the metadata — P0 — BE
- FR-27: In dev and prod, keep the files on the `documents` Docker volume at `/app/var/documents`, so they survive container recreation; the storage location is configuration, not hard-coded — P0 — BE
- FR-28: Expose the operations as REST endpoints under `/api`, described in the generated OpenAPI 3.1 spec — P0 — BE
- FR-29: The production image creates `/app/var/documents` owned by `www-data`, so that PHP-FPM can write to the new volume — P0 — BE
- FR-30: Signing out, or an expired session (401), stops the background queue: files not yet sent are not uploaded under another session, and the panel does not keep personal data of the ended session — P0 — FE

## Non-functional requirements

Architecture and code quality (from `AGENTS.md`):

- NFR-1: SOLID, and a hexagonal backend with DDD: a bounded context in `src/<Context>/` with `Domain/`, `Application/`, `Infrastructure/` and optional `Contract/`; the domain depends on neither Symfony nor Doctrine; other contexts are used only through `Contract/` or integration events; `Shared/` holds no business rules.
- NFR-2: Domain invariants are enforced in the domain layer: allowed kind and category, positive two-decimal amount, valid currency, date not in the future, vendor name, and the rule that the draft and complete states are consistent (a document is never half complete).
- NFR-3: Clean code (DRY, KISS, YAGNI), PSR-4 and PSR-12 / PER-CS in the backend, `.editorconfig` on both sides, and the tool limits (complexity 8, backend methods 40 lines and 5 parameters; frontend functions 60 lines, 4 parameters, cognitive complexity 10, files 300 lines).
- NFR-4: Frontend in strict TypeScript (no `any`, no non-null assertions or unchecked casts) with SCSS only, a module in `src/features/<module>/` with the prescribed files, Redux Toolkit, typed-redux-saga for every side effect (the upload queue, the concurrency limit, the retries and the cancellation are sagas), and the dependency directions and file naming of `AGENTS.md`.
- NFR-5: `composer qa` and `npm run qa` report zero errors (ESLint zero warnings), with no config weakening and no suppressions.

Security (OWASP):

- NFR-6: Every document endpoint requires authentication through the `__Host-jwt` cookie; no token in JavaScript, bodies, headers or URLs, including on file view and download.
- NFR-7: Object-level access control is applied to every document operation (see FR-24), and the owner is taken from the authenticated identity, never from the request. The idempotency key is scoped to the owner, so one user's key can neither read nor collide with another user's document.
- NFR-8: Uploads are validated server-side (size, content type, field values); storage names are generated by the server so that client file names cannot cause path traversal or overwrite another file.
- NFR-9: A served file cannot run as active content in the app origin: type from the validated content, no MIME sniffing, safe `Content-Disposition`, and no shared or persistent caching of personal data.
- NFR-10: State changes never happen on `GET`; the cross-site request forgery protection of the upload request is assessed (see Constraints and risks).
- NFR-11: Structured logging without PII or secrets: no vendor name, file name, file content, amount linked to a person, idempotency key or email address. With 100 files per batch, per-file log lines carry only generated identifiers and the outcome.
- NFR-12: The bulk upload cannot exhaust server resources through one user's selection: the per-request limit stays 10 MB, and the number of simultaneous requests from the client is bounded (see the concurrency risk below).

API and data:

- NFR-13: REST with plural nouns, standard methods and status codes, JSON bodies for data; errors are structured and match the shared `ApiError` schema. Per-file failures (too large, wrong type, invalid field) have distinct, machine-readable outcomes so the client can tell "retry" from "report".
- NFR-14: An integration test proves the OpenAPI spec matches the API; Swagger UI and the spec stay dev-only.
- NFR-15: The list endpoint is paginated with a bounded page size and a stable order, without N+1 queries; the draft filter and the draft count are answered by indexed queries on the owner, not by loading rows.
- NFR-16: Multi-step writes have transaction boundaries, and database rows and files stay consistent when either side fails (no row without a file, no orphaned file after delete or after a failed or duplicate upload).
- NFR-17: Mutations are idempotent. For upload, the idempotency is enforced by the database (a unique constraint on the owner and the key), so two concurrent requests with the same key also produce one document, and a retry after a lost response returns the same document.
- NFR-18: Schema changes are a reviewed, reversible Doctrine migration that keeps existing data and matches the mapping; the expense detail columns are nullable for drafts.
- NFR-19: Money is handled with exact decimal arithmetic and storage, never floating point.

Frontend quality:

- NFR-20: WCAG 2.1 AA for the file selection (a keyboard-operable picker as well as drag and drop), the per-file reports, the progress panel, the list, pagination, the filter, the form, states and the delete confirmation: labels, error association, keyboard use, focus management, status announcements through live regions that summarise (not one announcement per file), progress exposed as progress bars with names, 320px reflow, no information by colour alone; checked with axe.
- NFR-21: Loading, error and empty states; stale list requests are cancelled; a form cannot be submitted twice while a request is running; refreshes caused by finishing uploads are debounced or batched (see FR-21). The draft filter is a toggle, not a text input.
- NFR-22: The upload queue handles at least 100 files without freezing the page: per-file state updates are cheap, the panel list is virtualised or bounded, and progress updates are throttled so that 100 files do not cause a re-render storm.

Verification and delivery:

- NFR-23: Only integration, end-to-end, architecture and static verification; no unit tests and no test doubles of our own code. Every requirement gets a `correctness-matrix.md` row.
- NFR-24: The production smoke test (`smoke/prod-smoke.sh` with the production images and compose file) passes and proves that an upload works through nginx and PHP-FPM onto the volume, and that a retried upload with the same key does not create a second document.
- NFR-25: The architecture diagram in `README.md` is updated in the architecture stage; this revision adds a bulk upload queue and progress panel in the frontend, draft and complete documents, and an idempotency key in the backend, so the diagram must show them.
- NFR-26: Compatibility: the existing session and current-user endpoints keep their behaviour, and existing data survives the migration.

## Constraints and risks

### Decided by the human (resolves OQ-1)

- A human added a named volume `documents`, mounted at `/app/var/documents` on the `backend` service, to `docker-compose.yml` (lines 60-61 and 91) and `docker-compose.prod.yml` (lines 70-72 and 96).
- The filesystem adapter uses that path, through configuration.
- The compose files stay outside the pipeline's write scope. Later stages must not plan changes to `docker-compose.yml` or `docker-compose.prod.yml`.
- The `prod` stage of `backend/Dockerfile` must create `/app/var/documents` owned by `www-data`, so that the empty volume inherits the ownership. Today it only runs `mkdir -p var && chown -R www-data:www-data var` (line 41).
- The production smoke test must prove that an upload works.
- The e2e stack has no volume: files land in the bind-mounted `backend/var/documents`, which `.gitignore` covers through `backend/var/` (line 9).

### Decided by the human on 2026-12-06 (the revision)

- Details are not entered before the upload. Every uploaded file is a draft with only its kind; the user completes the details later.
- The bulk upload is background work with limited concurrency, per-file progress, automatic retry and a progress panel visible across pages.
- Reload or tab close may cancel files not yet sent. No upload resumption after a reload is required.
- Upload requests are idempotent for a retry of the same file in the same batch.

### Bulk upload constraints

- Where a persistent panel can live: `AppLayout` is one layout route that wraps every signed-in page through `<Outlet />` (`frontend/src/app/layout/AppLayout.tsx`, `frontend/src/app/routing/AppRoutes.tsx:21-26`), so a panel rendered by the layout, and a queue held in the Redux store and sagas rather than in a page component, survive navigation. The store and root saga are created once (`frontend/src/app/store.ts`, `frontend/src/app/rootSaga.ts`). A page-local upload would stop on navigation and fails FR-10.
- `File` objects are not serialisable. `frontend/src/app/store.ts` uses `getDefaultMiddleware` with the default checks, which warn about non-serialisable values in state and actions in development (general knowledge of Redux Toolkit). The queue therefore needs the `File` kept outside the Redux state (for example a registry keyed by a generated id) or a reviewed middleware setting; changing the lint or tool configs is not allowed, but the store setup is application code. This is an architecture decision.
- Cancellation and progress: the API client is axios (`frontend/src/shared/api/client.ts`), which gives upload progress events and `AbortSignal` cancellation (general knowledge of axios); no existing code uses either. Sagas in the repository use `takeLatest` and `takeLeading` only (`frontend/src/features/users/redux/sagas.ts`); a bounded worker pool is a new pattern here.
- Session end: a 401 anywhere ends the session through `connectSession` (`frontend/src/shared/api/client.ts:21-35`, `frontend/src/main.tsx:13-15`) by dispatching `sessionEnded`, and sign-out dispatches the same action (`frontend/src/features/users/redux/sagas.ts:79`). The queue must react to it (FR-30); the users module exports `sessionEnded` through its `index.ts`, so the new module can listen without a cross-module import of internals.
- One file per request is implied by per-file progress, per-file retry and per-file idempotency. It also keeps each request within the 10 MB limit, and avoids the PHP limit on the number of files per request (`max_file_uploads`, default 20, general knowledge).
- Concurrency on the server: nothing in the repository configures PHP-FPM workers (no `pm.*` setting, no pool file) or the dev server workers (no `PHP_CLI_SERVER_WORKERS` in any compose file). From general knowledge, the PHP built-in server used in dev (`backend/Dockerfile:19`) handles requests one at a time unless that variable is set, and the default FPM pool of the base image has a small number of children. Requests beyond that wait, so a client concurrency of a few (for example 3) is safe; a large one would only queue and time out. The exact client limit is for the architect.
- Retries: only transient failures are retried, with a bounded number of attempts and a growing delay, and a 401 stops the queue instead of retrying. The retry reuses the same idempotency key, so a retry after a lost response cannot create a duplicate (FR-12).
- Idempotency key: the task says "the same file in the same batch". The client generates a key per file when the batch is selected and reuses it for every attempt of that file. Whether the key travels as a header or a form field, how long keys are kept, what the server answers to a repeated key (the original document with its original status, or a distinct status), and what happens when the same key arrives with a different file are decisions for the architect. Selecting the same file again in a new batch is a new upload; deduplicating by content is not required.
- Concurrency of duplicates: a retry can arrive while the first request is still running (a client timeout shorter than the server's work). The unique constraint of NFR-17 makes one of them lose; the loser must answer with the existing document or a defined conflict, and must not leave an orphaned file (NFR-16).
- Reload and tab close: the browser cancels in-flight requests; a request that the server already received may still complete, so a document may exist whose response the client never saw. Those files "already uploaded stay stored". Nothing requires warning the user; a `beforeunload` confirmation while uploads are active is optional and would need to be accessible.
- Disk and database growth: 100 files of 10 MB are 1 GB for one selection, and the task sets only a per-file limit, with no quota and no cap on the number of documents.
- Client pre-checks are a convenience: size and type can be checked in the browser before sending, including the first bytes of the file for a content check (a `File` can be sliced), but the server stays the authority (FR-3). Invalid files are reported without a request or by the server's answer, one by one.

### Draft and expense constraints

- Draft state: the original design stored a complete expense. The new rule has nullable detail columns and a state derived from them, with the invariants in the domain (NFR-2). A document is never "half" complete: partial details are either rejected or kept as a draft, which is a decision for the architect (FR-13 requires all five to complete it).
- The "expense" meaning for the later `expense-insights` feature: only complete documents. The new context should expose that through a `Contract/` query, not by letting other contexts read the table (NFR-1, `backend/tests/Architecture/BoundedContextsTest.php`).
- Listing order: "newest first" originally meant by expense date. A draft has no expense date, so the order of a list that mixes drafts and complete documents needs a defined key (see the interpretations below).
- What identifies a draft in the list: it has no vendor or amount. The original file name is the natural label for a user with 100 drafts, but it is personal data, it must never decide the storage path (NFR-8) and must not be logged (NFR-11). Whether to store it as display metadata is for the architect.

### Storage and test environments

- Integration tests run as `docker compose run --rm backend composer test`, which uses the dev `backend` service and therefore mounts the dev `documents` volume. A test environment that keeps the default location would write test files among the dev documents, and any cleanup there could delete them. Tests need their own storage location.
- Database changes are rolled back per test (`backend/config/packages/dama_doctrine_test.yaml`), but files written to disk are not, so the test location needs cleanup.
- In the e2e stack, `down -v` does not remove files in the bind mount (`docker-compose.e2e.yml:55-56`), so they accumulate between runs while the database is recreated. End-to-end tests must not depend on that folder being empty, and the 100-file test adds a lot of them.
- `backend/.dockerignore` excludes `var/`, so local files are not copied into the production image.
- The `migrate` service of `docker-compose.prod.yml` does not mount the volume (lines 56-57), so any storage step run there would not reach it.

### Technical constraints

- Upload limits: no `upload_max_filesize`, `post_max_size` or `client_max_body_size` setting was found in the repository. From general knowledge of the tools (not from the repository), PHP defaults are 2M and 8M and nginx's is 1m, all below 10 MB. `frontend/nginx.conf:22-29` sets no body limit, the dev server is `php -S` without a `php.ini` (`backend/Dockerfile:19`), and prod copies `php.ini-production` (`backend/Dockerfile:27`).
- Oversized requests: an nginx 413 would not use the `ApiError` shape, and PHP discards the body fields when `post_max_size` is exceeded (general knowledge). The limits must let a 10 MB file plus form fields through, and still answer larger ones in a defined way; with the idempotency key in the body, a discarded body would also lose the key, so the client must not retry such a failure as transient.
- Web server paths: nginx sends `/api/` to PHP-FPM (`frontend/nginx.conf:22-29`) and the web root is `/app/public`, so `/app/var/documents` is outside it.
- Security headers: `frontend/nginx.conf` sets none (no `nosniff`, no CSP), so file responses must carry their own.
- Owner identity: the `api` firewall uses a database-less `lexik_jwt` provider (`backend/config/packages/security.yaml:10-11,27-31`) and `user_id_claim` is the email (`backend/config/packages/lexik_jwt_authentication.yaml`). A request knows the email, not `users.id`. The owner reference is an architecture decision, and access to Identity from another context must go through `Identity/Contract/`, which does not exist yet.
- No domain or application layer exists yet: this feature creates the first one, and the first Doctrine XML mapping (comment in `backend/config/packages/doctrine.yaml`). `backend/config/services.yaml` autowires all of `App\`, so its excludes need checking against domain classes.
- A new bounded context must be added to `backend/deptrac.contexts.yaml`, or `backend/tests/Architecture/BoundedContextsTest.php` fails.
- Libraries: `backend/composer.json` has no validator, MIME, intl, UID or money library, and `backend/Dockerfile` installs only `pdo_mysql` on top of the base images. The source of ISO 4217 codes and the method of content-based type detection need a decision. Whether the `fileinfo` extension is present in the images was not checked by running them.
- Errors: `backend/src/Shared/Infrastructure/Http/ApiError.php` and `ApiExceptionSubscriber.php` give only `{code, message}`, with the message being the status text and a closed schema. There is no field-level validation error, which the accessible completion form (FR-15) and per-file rejection reasons (FR-6) may need.
- Client errors: `frontend/src/shared/api/apiFailure.ts` distinguishes only unauthorized, unreachable and server, so validation, not-found, too-large and unsupported-type cases are not recognised today, and neither is the retry-or-report decision of FR-9.
- OpenAPI contract test: `backend/tests/Integration/Shared/OpenApi/OpenApiContractTest.php:133-134` requires every response with content to be `application/json` only, so a binary file response needs the test extended. Every router `/api` operation must be documented, and each documented status except 500 needs a provoked case; a repeated-key upload adds a status or response to provoke.
- End-to-end ownership: `docker-compose.e2e.yml` creates one user (line 53), so cross-user 404 is proven by integration tests unless the BE stage adds a second user there.
- Existing end-to-end test: `frontend/e2e/layout.spec.ts:29-34` asserts exactly one navigation link and no Documents link, and the same helper is used again later in the file. It must change with FR-17.
- End-to-end test of 100 files: Playwright can attach many files to a file input; the 100 fixtures must be generated by the test, since each must be a valid JPEG, PNG or PDF. Drag and drop needs a synthesised drop event. Runs are slow against a real API, so the test design should keep the volume realistic but small in bytes.
- Smoke script: the `request` helper in `smoke/prod-smoke.sh` (lines 18-25) sends only JSON or empty requests, so the upload check needs a multipart request and a sample file, and the retry check sends it twice with the same key. The smoke stack mounts only `./smoke` and `./docs` into the smoke container (`docker-compose.smoke.yml:57-59`).
- UI components: `frontend/src/shared/ui/` has no select, file input, drop zone, date field, modal confirmation dialog, table or list, pagination, progress bar, toggle or live-region component. `TextField` covers only email, password and text. `Button` has no destructive variant and `EmptyState` has no action slot. `react-aria-components` is already a dependency (`frontend/package.json`) and covers several of these.

### Risks

- Cross-site request forgery: `session` and `csrf_protection` are enabled in `backend/config/packages/framework.yaml`, but the API is stateless. A multipart `POST` needs no preflight (general knowledge), so protection rests on the `SameSite=Strict` cookie, which does not stop other origins on the same site. Bulk upload does not change this, but it raises the impact of a forged upload.
- Network exposure: the dev backend is published on all host interfaces (`docker-compose.yml:62-63`, noted in `docs/features/rest-api/security-review.md`). This matters more once it holds financial documents.
- No login throttling (accepted limitation, `docs/features/rest-api/implementation.md`): an account compromise now exposes documents, and an attacker can fill the disk quickly with bulk requests because there is no quota.
- Active content: an uploaded PDF or a polyglot image can pass a signature check, which is why NFR-9 applies in addition to FR-3.
- Duplicates: without enforcement in the database, a retry race creates two documents and two files (see NFR-17).
- Re-render storms and memory: 100 `File` objects, per-file progress events and a long list in the panel can make the page slow (NFR-22).
- Unfinished drafts accumulate: nothing expires a draft, and the user may leave many. The draft count and filter (FR-19) are the only remedy in scope.

### Interpretations adopted

These are not blocking; the human can revise them at architecture approval.

- The category list is exactly the nine named values.
- The kind can be changed later, as the task now says; the file itself cannot be replaced. This reverses the earlier interpretation that the kind is not editable.
- Completing details is all-or-nothing: the five details are saved together and valid together. Clearing the details of a complete document, which would turn it back into a draft, is not a requirement.
- Amount input with up to two fraction digits is accepted and shown with two; more digits are rejected. Two decimals apply to every currency, as the task states, including currencies whose ISO 4217 minor unit differs.
- "Newest first" is by a single document date: the expense date for a complete document and the upload date for a draft, descending, with a stable tie-breaker. The architect may choose another documented key, for example the upload time for all documents.
- "At least 100 in one selection" is a minimum for the client queue. A selection above that is not rejected by a fixed number unless the architect sets a documented cap.
- "A few at a time" means a small fixed client concurrency chosen by the architect; "progress per file" means a percentage of bytes sent, not of server processing.
- A retried upload "in the same batch" is recognised by a key the client generates per file for that selection; a new selection of the same file is a new upload.
- "10 MB" is the per-file limit; the architecture states the exact byte count and uses it in both the backend and the frontend.

### Left to later stages

Amount upper bound, vendor name maximum length, page size, ISO 4217 source, the time zone that defines "today", the idempotency key transport, lifetime and conflict behaviour, the owner key, the field error shape, the file and database consistency strategy, the file response headers, the client concurrency and retry limits (attempts and delays), where the `File` objects are kept, whether the original file name is stored, the list order key, how the draft count is returned (a field of the list response or its own endpoint), and how the list refresh on upload completion is batched.

## Code context

Backend:

- Contexts present: `backend/src/Identity/` and `backend/src/Shared/`, infrastructure only.
- Routes: explicit YAML with methods in `backend/config/routes.yaml`; invokable `#[AsController]` classes with OpenAPI attributes, as in `backend/src/Identity/Infrastructure/Http/ShowCurrentUserController.php`.
- Authentication and access: `backend/config/packages/security.yaml` (`^/api` requires full authentication).
- User entity and creation: `backend/src/Identity/Infrastructure/Security/User.php` (integer id, unique email, table `users`); `backend/src/Identity/Infrastructure/Cli/CreateUserCommand.php`.
- Errors: `backend/src/Shared/Infrastructure/Http/ApiError.php`, `backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php`.
- Shared OpenAPI responses (Unauthorized, NotFound, MethodNotAllowed, InternalServerError): `backend/src/Shared/Infrastructure/OpenApi/ApiDefinition.php`.
- Layer rules: `backend/deptrac.yaml` (Domain depends on nothing), `backend/deptrac.contexts.yaml`.
- Persistence and wiring: `backend/config/packages/doctrine.yaml`, `backend/config/services.yaml`.
- Migrations: `backend/migrations/Version20261205143302.php` (users); `backend/tests/Integration/Shared/DatabaseSchemaTest.php` requires migrations to match the mapping.
- Tests: `backend/tests/Integration/ApiTestCase.php`, `backend/tests/Integration/Support/OpenApiSpec.php`, `backend/tests/Architecture/TestStrategyTest.php`.
- No existing pattern for pagination, transactions, file upload, idempotency keys or ownership checks was found.

Runtime:

- Files to change within the pipeline scope: `backend/Dockerfile` (FR-29, upload limits), `frontend/nginx.conf` (upload limit), `smoke/prod-smoke.sh` (NFR-24).
- Read only for the pipeline: `docker-compose.yml`, `docker-compose.prod.yml` (volume already declared).
- Related: `docker-compose.e2e.yml`, `docker-compose.smoke.yml`, `.gitignore`, `backend/.dockerignore`, `README.md` (architecture diagram between the `architecture-diagram` markers, lines 53-84, which today shows only the `users` module and the Identity and Shared contexts).
- Write scopes: `orchestrator/src/pipeline.ts` (the backend implementer cannot write `frontend/nginx.conf`, which belongs to the frontend implementer).

Frontend:

- Navigation and routing: `frontend/src/app/navigation/appPages.ts` (only Dashboard) drives `frontend/src/app/routing/AppRoutes.tsx` and `frontend/src/app/layout/AppLayout.tsx`; paths in `frontend/src/app/routing/paths.ts`.
- Persistent placement: `frontend/src/app/layout/AppLayout.tsx` renders `AppShell` with the navigation, the account menu and `<Outlet />`; it stays mounted across signed-in pages, so it is where an always-visible panel can be placed (`frontend/src/shared/ui/app-shell/AppShell.tsx` is the shell it uses). The app layer may depend on feature modules only through their `index.ts` (as it does for `UserMenu`).
- Page pattern: `frontend/src/app/pages/DashboardPage.tsx` with `frontend/src/shared/ui/page/Page.tsx` and `frontend/src/shared/ui/empty-state/EmptyState.tsx`.
- State wiring: `frontend/src/app/store.ts` (combined reducers, thunk off, saga middleware, default serialisability checks), `frontend/src/app/rootSaga.ts`.
- Module pattern: `frontend/src/features/users/` (`index.ts`, `types.ts`, `api.ts`, `components/`, `redux/`); its sagas use `takeLatest` and `takeLeading` (`redux/sagas.ts`) and it exports `sessionEnded` for other modules (`index.ts`).
- API client: `frontend/src/shared/api/client.ts` (axios, base URL `/api`, handles 401), `frontend/src/shared/api/apiFailure.ts`.
- Shared UI: `frontend/src/shared/ui/`; `react-aria-components` is already a dependency (`frontend/package.json`).
- Dev proxy: `frontend/vite.config.ts` sends `/api` to `backend:8000`.
- Lint rules: `frontend/eslint.config.js`.
- End-to-end tests: `frontend/e2e/` with `helpers.ts`, and `frontend/playwright.config.ts`.

## Open questions

None
