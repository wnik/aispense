# Handoff 01: researcher, document-upload

## 1. Project goal

Run the `research` stage of feature `document-upload` (project aispense, branch
`feature/document-upload`). The only deliverable is `docs/features/document-upload/research.md`,
following the artifact contract: frontmatter (`feature`, `stage: research`, `status`,
`open_questions`; if BLOCKED also `escalate_to`, `blocked_reason`) and the sections `## Goal`,
`## Functional requirements` (e.g. `FR-1: ... — P0 — BE`), `## Non-functional requirements`
(`NFR-1`), `## Constraints and risks`, `## Code context` (each claim with a file reference),
`## Open questions` ("None" when there are none). No placeholders. Write only in
`docs/features/document-upload/`. Do not plan the implementation. Roles and rules: `AGENTS.md`.

Task description (verbatim from the orchestrator):

> Let a signed-in user upload receipts, invoices and bills and record each as an expense.
> (1) Upload: a document file (JPEG, PNG or PDF, at most 10 MB, type checked by content, not only
> by name) with its kind (receipt, invoice or bill). (2) Expense details entered by the user in an
> accessible form: amount (decimal, greater than 0, two decimal places), currency (ISO 4217 code,
> default PLN), date of the expense (not in the future), vendor name, and a category from a fixed
> list (for example groceries, restaurants, transport, utilities, housing, health, entertainment,
> shopping, other). (3) A Documents page, added to the app navigation, listing the user's expenses
> newest first with pagination, with loading, empty and error states; each entry shows date,
> vendor, category, amount with currency, and the document kind. (4) View or download the stored
> file, edit the expense details, and delete an expense with its file (with confirmation).
> (5) Users only ever see and change their own documents (an attempt on another user's document is
> 404). Files are stored outside the web root behind a storage port, with a filesystem adapter on a
> Docker volume in dev and prod; the database keeps the metadata. REST endpoints described in the
> OpenAPI spec, as AGENTS.md requires. AI or OCR extraction is out of scope.

Repository context: roadmap 1) app-shell (done), 2) rest-api (done), 3) document-upload (this run),
4) expense-insights (dashboard charts built later on this feature's data; do NOT build it now). UI
name is aispense.

## 2. Current implementation state

The investigation is essentially complete. `research.md` has NOT been written yet. No code changed.

## 3. Completed tasks

Facts gathered (use them in `research.md`):

**Backend** (`backend/`)
- Only contexts: `src/Identity/` (Infrastructure only) and `src/Shared/` (Infrastructure only).
  No Domain/Application layer exists anywhere yet, so this feature creates the first one.
- Routes are explicit YAML with `methods` in `config/routes.yaml`; controllers are invokable
  `#[AsController]` classes with `#[OA\...]` attributes (`Identity/Infrastructure/Http/ShowCurrentUserController.php`).
- Security (`config/packages/security.yaml`): `api` firewall stateless JWT with a database-less
  `lexik_jwt` provider; `user_id_claim: email` (`lexik_jwt_authentication.yaml`). So an
  authenticated request knows only the email, not `users.id`. Ownership needs a decision
  (architect), and cross-context access only via `Identity/Contract/` (does not exist yet).
  `^/api` requires IS_AUTHENTICATED_FULLY.
- `User` entity: `Identity/Infrastructure/Security/User.php` (int id, unique email, table `users`).
  Users are created by `Identity/Infrastructure/Cli/CreateUserCommand.php`; no sign-up/delete.
- Errors: `Shared/Infrastructure/Http/ApiExceptionSubscriber.php` + `ApiError.php`: body is only
  `{code, message}`, message = status text, schema `additionalProperties: false`. No field-level
  validation errors exist (needed or not for the accessible form is a design point). Only
  non-HTTP exceptions are logged.
- Shared OpenAPI responses Unauthorized/NotFound/MethodNotAllowed/InternalServerError:
  `Shared/Infrastructure/OpenApi/ApiDefinition.php`. Docs are dev-only (`routes.yaml`,
  `services.yaml`, `security.yaml`).
- Doctrine: `config/packages/doctrine.yaml` has one attribute mapping (IdentitySecurity); its
  comment says domain entities are mapped with XML in
  `src/<Context>/Infrastructure/Persistence/Doctrine/`. `enable_native_lazy_objects`.
- Migrations: only `migrations/Version20261205143302.php` (users; `isTransactional()` false).
  `tests/Integration/Shared/DatabaseSchemaTest.php` requires migrations == mapping.
- `config/services.yaml` autowires all of `App\` from `src/` (check excludes for domain classes).
- `deptrac.yaml`: Domain depends on nothing; Application may use Domain, Contract, Psr only;
  Framework = Symfony|Doctrine|Lexik|OpenApi.
- `deptrac.contexts.yaml`: a new context MUST be added (the file's own comment instructs it);
  `tests/Architecture/BoundedContextsTest.php` fails otherwise; allowed layer folders
  Domain/Application/Infrastructure/Contract.
- `framework.yaml`: `session: true`, `csrf_protection: true`; the API is stateless, so CSRF
  protection for multipart POST rests on the SameSite=Strict cookie (a multipart POST is a CORS
  "simple" request; same-site other origins are not blocked by SameSite).
- Dependencies (`composer.json`; checked `composer.lock`): no symfony/validator, mime, intl, uid
  or money library installed (symfony/http-foundation and filesystem v8 are present in the lock).
  Dockerfile (`backend/Dockerfile`) installs only `pdo_mysql`: no `intl`, `gd` extension. So ISO
  4217 validation and MIME detection by content need a decision (fileinfo availability in the
  image not verified; verify or state as something to verify).
- Tests: `tests/Integration/ApiTestCase.php` (real kernel, MySQL `mysql-test`, DAMA rollback:
  rollback does not undo files written to disk), `tests/bootstrap.php`, `phpunit.xml.dist`
  (suites architecture, integration). `TestStrategyTest` forbids unit tests and mocks.
- `tests/Integration/Shared/OpenApi/OpenApiContractTest.php`: every router /api operation must be
  documented and vice versa; every documented status except 500 needs a provoked case in the
  `$cases` array; line ~133 asserts every response with content is ONLY `application/json`, so a
  binary file response will fail it and the test must be extended; error responses must `$ref`
  ApiError. `tests/Integration/Support/OpenApiSpec.php` validates with opis/json-schema.
- No pagination, transaction, file upload or ownership pattern exists yet in the repo.

**Runtime / infrastructure**
- No upload limit configured anywhere (grep for post_max_size, upload_max_filesize,
  client_max_body_size, memory_limit found nothing). PHP defaults (upload_max_filesize 2M,
  post_max_size 8M; prod copies php.ini-production) and nginx default client_max_body_size 1m are
  all below 10 MB (these defaults are external knowledge, not from the repo: say so).
- `frontend/nginx.conf`: `location /api/` fastcgi to `backend:9000`; no client_max_body_size, no
  security headers (no nosniff/CSP). An nginx 413 would be HTML, not ApiError. When PHP exceeds
  post_max_size, `$_POST`/`$_FILES` arrive empty (external knowledge).
- Dev backend is `php -S` (`backend/Dockerfile` dev CMD) with no php.ini.
- Prod: FPM runs as www-data; Dockerfile only chowns `var` (`chown -R www-data:www-data var`), so a
  new storage volume needs correct ownership. Web root is `/app/public`. Volumes in
  `docker-compose.prod.yml`: mysql_data, jwt_keys, tls_certs (no document volume).
  `docker-compose.yml` (dev): mysql_data, backend_vendor, frontend_node_modules; `./backend:/app`.
  `.gitignore` and `backend/.dockerignore` ignore `var/` but no other storage folder.
- `docker-compose.e2e.yml` (backend dev target, in-memory MySQL, creates ONE e2e user): testing
  "another user's document is 404" in the browser would need a second user;
  integration tests can create several. `docker-compose.smoke.yml` + `smoke/prod-smoke.sh` is the
  production check (request() sends only JSON; no upload check). `README.md` documents prod run.
- IMPORTANT CONSTRAINT (write scopes): `orchestrator/src/pipeline.ts` lines 22-36 and 81-105:
  be-implementer may write only feature docs, `backend/`, `smoke/`, `docker-compose.e2e.yml`;
  fe-implementer only feature docs and `frontend/`; architect only feature docs + `README.md`
  diagram. **No pipeline stage may write `docker-compose.yml` or `docker-compose.prod.yml`**
  (AGENTS.md "Write only where your role allows" says the same). The requirement "filesystem
  adapter on a Docker volume in dev and prod" needs a named volume declared in those compose files
  (at least prod: backend service mounts only jwt_keys:ro; without a volume, files are lost when
  the container is recreated; in dev `./backend:/app` is a bind mount, not a Docker volume).
  Also `orchestrator/src/git.ts:40` commits only `docs/features/<f>`, backend, frontend, smoke,
  docker-compose.e2e.yml, README.md, diagram image: a human edit to the compose files would not
  be committed by the orchestrator. Not yet checked: `orchestrator/src/runner.ts` ~line 65-130
  (scope enforcement); pipeline.ts evidence is enough.

**Frontend** (`frontend/`)
- Navigation: `src/app/navigation/appPages.ts` APP_PAGES (only Dashboard) drives routes
  (`app/routing/AppRoutes.tsx`) and `app/layout/AppLayout.tsx`; paths in `app/routing/paths.ts`;
  lucide-react icons. `shared/ui/nav-list/NavList.tsx` uses NavLink `end`.
  `app/pages/DashboardPage.tsx` uses `shared/ui/page/Page` (title, focuses h1) and `EmptyState`.
- Store: register reducer in `app/store.ts` (thunk off), saga in `app/rootSaga.ts`.
- Only module is `features/users/` (index.ts, types.ts, api.ts, components/, redux/
  actions/reducer/sagas/selectors); sagas use typed-redux-saga takeLatest/takeLeading
  (`features/users/redux/sagas.ts`).
- API client `shared/api/client.ts` (axios baseURL `/api`, 401 → onUnauthorized);
  `shared/api/apiFailure.ts` kinds only unauthorized/unreachable/server (no validation, not-found
  or too-large kinds, no status exposed).
- Shared UI: app-shell, brand, button (variants primary/secondary/ghost; no destructive variant),
  card, empty-state (no action slot), alert, loading-status, nav-list, page, popover-dialog,
  public-shell, skip-link, text-field (types email|password|text only, native validation),
  text-link, styles (SCSS partials). There is NO select, file input, date field, modal/confirm
  dialog, table/list or pagination component. react-aria-components is a dependency.
- Vite proxy `/api` → `backend:8000` (`vite.config.ts`). UI is English.
- `eslint.config.js`: module layout and layer rules, no `react/no-danger`, jsx-a11y strict,
  limits (complexity 8, 60 lines/function, 300 lines/file, max-params 4).
- E2E: `e2e/` (app, users, layout, accessibility, keyboard, responsive, design-system, api-docs
  specs; `helpers.ts` with signIn, expectNoWcagViolations, 320px etc.), `playwright.config.ts`.
  **`e2e/layout.spec.ts` lines 29-34 (`expectOnlyDashboardDestination`, used at ~56-60 and
  ~154-160) asserts the navigation has exactly 1 link and no Documents link**; it must change.
  Lines 63-73: dashboard main has no buttons/links (unaffected if dashboard unchanged).

**Previous known limitations** (`docs/features/rest-api/implementation.md`): no login throttling
(accepted), stateless sign-out, dev backend port published on all interfaces (matters more now that
documents are personal/financial data), `.claude/agents` files name old endpoints.

Memory: `MEMORY.md` lists roadmap and "orchestrator runs on subscription"; nothing to add.

## 4. Changed files

Only this handoff file.

## 5. Important technical decisions

My assessment (record in research.md under Constraints and risks as "Interpretations adopted", so
the human can revise at architecture approval); I did not consider these blocking:
- Category list = exactly the nine named: groceries, restaurants, transport, utilities, housing,
  health, entertainment, shopping, other.
- Edit covers the five expense details of item (2) (amount, currency, date, vendor, category);
  kind and file are not editable.
- Amount: input with 0-2 fraction digits accepted, stored and shown with 2; more than 2 rejected;
  exact decimal arithmetic/storage, never float. Currency: 2 decimals for every code, as the task
  says (even JPY/KWD).
- "Newest first" = by expense date descending (with a stable tie-breaker). Check wording: the task
  says "listing the user's expenses newest first"; entries show the expense date. State as
  interpretation.
- Left to later stages (not human questions): amount upper bound, vendor max length, page size,
  ISO 4217 source, how "today" is determined across time zones for "not in the future",
  idempotency mechanism for create (advanced rule "Idempotent mutations"; delete idempotency),
  owner key (email vs user id), error shape for field errors, file/DB consistency on
  upload/delete (orphans, transaction boundary), file response headers (Content-Type from
  detected type, nosniff, Content-Disposition with sanitised name, no execution of PDF/image as
  active content in app origin, Cache-Control private/no-store), server-generated storage names
  (path traversal), no PII in logs (vendor, filename, email).

Open decision for the next session: whether the compose write-scope constraint BLOCKS research.
My leaning: it is a real conflict ("Docker volume in dev and prod" required, but no pipeline role
may write `docker-compose.yml` / `docker-compose.prod.yml`), which per the researcher role
("requirements conflict ... or information is missing → do not guess") means
`status: BLOCKED`, `escalate_to: human`, `open_questions: 1`, with a blocked_reason such as: "FR
requires a Docker volume for document storage in dev and prod, but no pipeline role may write
docker-compose.yml or docker-compose.prod.yml (AGENTS.md write scopes,
orchestrator/src/pipeline.ts). Choose: (a) you add the volumes yourself before resuming (name the
mount path, e.g. a path under the backend outside public/), or (b) extend a role's write scope (and
the orchestrator's commit paths in orchestrator/src/git.ts) to those files." Blocking now is cheap
(nothing has been built; the answer is needed before the be stage). This matches my reading of the
rules; recommend BLOCKED with that single question. Check first whether
`docs/features/*/questions-answered-*.md` from earlier features already settled how compose changes
are handled (app-shell added TLS to the compose files; e.g. grep "docker-compose.prod" in
`docs/features/app-shell/` and `docs/features/rest-api/`). Also check whether a
`docs/features/document-upload/questions-answered-*.md` exists (a human may have answered).

## 6. Known bugs

None found. Not run: no commands, tests or QA were executed in this stage.

## 7. Next tasks

1. Optionally grep earlier features' docs for how compose-file changes were handled (see section 5).
2. Write `docs/features/document-upload/research.md` from sections 3 and 5. Include NFRs from
   AGENTS.md: SOLID, OWASP (access control, upload validation, path traversal, stored XSS),
   hexagonal/DDD, WCAG 2.1 AA, TypeScript strict, SCSS, clean code limits, QA commands zero
   errors, no suppressions, integration + e2e only (no unit tests), OpenAPI contract proof, no
   N+1, pagination, transaction boundaries, reversible migrations, idempotent mutations, JWT
   cookie rules, no state change on GET, structured errors, structured logging without PII,
   domain invariants in domain layer, loading/error/empty states, pagination, debounced/cancelled
   inputs (no search input here; cancel stale list requests with takeLatest), architecture diagram
   update by architect, production smoke test still passing.
3. End the stage.

## 8. Exact place where work was interrupted

Just after reading `orchestrator/src/pipeline.ts` (lines 1-180) and grepping `writeScope` in
`orchestrator/src/`, which confirmed no stage can write the dev/prod compose files. The very next
step was writing `research.md`.
