---
feature: rest-api
stage: matrix
status: DONE
---

# Correctness matrix: rest-api

How to read the table:

- A requirement has one row per way of proving it. Rows with the same ID must all pass before that ID passes.
- `integration` rows are backend tests in `backend/tests/Integration/` over real HTTP, or checks of the production smoke test (marked "smoke", evidence `evidence/prod-smoke.txt`).
- `e2e` rows are Playwright tests in `frontend/e2e/` against the dev stack. `architecture` rows are tests in `backend/tests/Architecture/`.
- `static` rows are linter and analyser runs, or an inspection of named files with the result recorded as evidence.
- Status codes are those of the plan (204, 204, 200). If `architecture.md` changes one, it replaces the value here. "Spec path" and "asset path" are the paths `architecture.md` chooses under `/api`.
- "Session cookie" means `__Host-jwt`. "Error JSON" means a JSON body of the shape `{code, message}` whose `code` equals the HTTP status.

## Matrix

| ID | requirement | priority | component (BE/FE) | task | test type | verification criterion |
|---|---|---|---|---|---|---|
| FR-1 | Sign in with `POST /api/sessions` | P0 | BE | T-1 | integration | Correct JSON `email` and `password`: 204, empty body, `Set-Cookie` for the session cookie; a following `GET /api/users/me` answers 200 for that user |
| FR-1 | Rejected sign-in input | P0 | BE | T-1 | integration | Wrong password and unknown email: 401 `{"code":401,"message":"Invalid credentials."}`. Non-JSON content type, form-encoded body, malformed JSON and each missing field: a 4xx error JSON, never 500 or HTML. None of these sets a cookie |
| FR-1 | Sign in from the browser | P0 | FE | T-13 | e2e | Submitting the form sends exactly one `POST /api/sessions` and lands on the dashboard with the heading focused |
| FR-2 | Sign out with `DELETE /api/sessions/current` | P0 | BE | T-2 | integration | With a session: 204, empty body, session cookie cleared with HttpOnly, Secure, SameSite=Strict; a following `GET /api/users/me` answers 401 |
| FR-2 | Sign out without a session | P0 | BE | T-2 | integration | `DELETE /api/sessions/current` with no cookie or an invalid token answers 401 error JSON |
| FR-2 | Sign out from the browser | P0 | FE | T-13 | e2e | On desktop and mobile, "Sign out" sends exactly one `DELETE /api/sessions/current`, shows `/login`, removes the cookie, and a reload stays on `/login` |
| FR-3 | Signed-in user at `GET /api/users/me` | P0 | BE | T-3 | integration | With the cookie: 200 JSON with exactly the keys `email` and `roles` and the signed-in user's values; with two users, each cookie returns only its own user |
| FR-3 | Session required for the user resource | P0 | BE | T-3 | integration | No cookie, a tampered token, an expired token, and a valid token sent only as `Authorization: Bearer`: each answers 401 error JSON |
| FR-3 | The UI shows the signed-in user | P0 | FE | T-13 | e2e | The user menu reads "Signed in as" followed by the account email; a `GET /api/users/me` from a context without a session answers 401 with `code` 401 |
| FR-4 | Old endpoints removed | P0 | BE | T-4 | integration | `POST /api/login_check` (with valid credentials), `GET /api/me` and `POST /api/logout`, each with and without a session: 404 error JSON, no `Set-Cookie`; a session held before the `POST /api/logout` call still works afterwards |
| FR-5 | Structured errors with correct status codes | P0 | BE | T-4 | integration | Wrong password 401 with message `Invalid credentials.`; missing session 401; unknown route 404; wrong method 405; failure route 500 with no exception message, class or trace. All are `application/json` error JSON |
| FR-5 | The server's error reaches the user | P0 | FE | T-13 | e2e | A wrong password shows an alert reading `Invalid credentials.`, stays on `/login`, sets no cookie, and a corrected password then signs in |
| FR-6 | Frontend uses the new endpoints | P0 | FE | T-12 | e2e | Sign-in, session check and sign-out succeed with counted requests `POST /api/sessions`, `GET /api/users/me` and `DELETE /api/sessions/current`; the delay and block helpers intercept `**/api/users/me` and take effect |
| FR-6 | No old path in the frontend | P0 | FE | T-12 | static | A search of `frontend/src` and `frontend/e2e` finds no `login_check`, `/logout` API path or `/api/me`, and no relative `/me` request path; `api.ts` names `/sessions`, `/sessions/current` and `/users/me` |
| FR-7 | UI behaviour unchanged | P0 | FE | T-13 | e2e | Existing tests pass with only path changes: pending state with one request, empty or malformed input not sent, unreachable server alert and retry, session survives reload, failed session check offers retry, signed-out guards, failed sign-out keeps the user signed in and a retry works |
| FR-7 | A 401 on sign-in or sign-out is not an expired session | P0 | FE | T-12, T-13 | e2e | A wrong password keeps the form usable with only the `Invalid credentials.` alert; signing out after the cookie was cleared ends on `/login` with no alert |
| FR-7 | No change to components, text or state flow | P0 | FE | T-12 | static | `git diff main -- frontend/src` shows no change to components, user-visible strings, actions, reducers or selectors beyond endpoint paths and comments |
| FR-8 | Smoke test on the new endpoints | P0 | BE | T-10 | integration | Smoke, PASS line each: `GET /api/users/me` 401 without a session; wrong password 401; sign-in 204 with Secure, HttpOnly, SameSite=Strict, Path=/, no Domain, empty body; user 200 with the email; unknown route 404; sign-out 204 then 401. The run ends with "All production smoke checks passed." |
| FR-9 | OpenAPI 3.1 spec generated from code: every endpoint, body and status | P0 | BE | T-5 | integration | In `test`, the generated document has `openapi` 3.1.x, validates against the 3.1 schema, and lists the three operations with every status each can return; sign-in has a request body requiring `email` and `password`; `GET /api/users/me` 200 requires `email` and `roles`; sign-in and sign-out document `Set-Cookie`; object schemas forbid extra properties; one error schema covers 401, sign-in 4xx, 404, 405 and 500 |
| FR-9 | Spec comes from the code and excludes non-API routes | P0 | BE | T-5 | static | Operation descriptions sit in the owning context's `Infrastructure/`; no hand-written full spec file is the source; the generated document has no `/api/test/failure` and no docs path |
| FR-10 | Spec describes cookie authentication | P0 | BE | T-5 | integration | The document has a security scheme of type `apiKey`, `in: cookie`, name `__Host-jwt`, and no bearer scheme; it applies to `GET /api/users/me` and `DELETE /api/sessions/current`; `POST /api/sessions` has no security requirement |
| FR-10 | Documented security matches real behaviour | P0 | BE | T-6 | integration | Each operation marked secured answers 401 without a cookie; `POST /api/sessions` without a cookie answers 204 for valid credentials |
| FR-11 | Test proves the spec matches the routes | P0 | BE | T-6 | integration | The set of application path and method pairs under `/api` equals the set of spec operations, in both directions, with only the test-only and docs routes excluded by an explicit list |
| FR-11 | Test proves the spec matches real responses | P0 | BE | T-6 | integration | Every operation and every documented status except 500 is provoked over HTTP; no undocumented status occurs; status, content type, documented headers and body (empty where none is documented) validate; the sign-in request validates against the request schema; real 404, 405 and 500 validate against the error schema |
| FR-12 | Spec and Swagger UI served in dev | P1 | BE | T-7 | integration | Kernel booted in `dev`, anonymous: `GET` spec path 200 with the same document the test environment generates; `GET /api/docs` 200 HTML loading that spec; every referenced asset is under `/api` and answers 200; `POST`, `PUT` and `DELETE` on docs paths do not succeed |
| FR-12 | Swagger UI works in a browser | P1 | FE | T-14 | e2e | `api-docs.spec.ts`: `/api/docs` renders and lists `POST /api/sessions`, `DELETE /api/sessions/current` and `GET /api/users/me`; no asset request fails and no request goes to another origin |
| FR-12 | Swagger UI assets are self-hosted | P1 | BE | T-7 | static | The docs page source and configuration reference no third-party origin and no online validator |
| FR-13 | Docs do not exist outside dev | P0 | BE | T-8 | integration | Kernel booted outside `dev`: `GET` of `/api/docs`, the spec path and an asset path answers 404 error JSON, with and without a session |
| FR-13 | Docs do not exist in the production stack | P0 | BE | T-10 | integration | Smoke: the production images build with `composer install --no-dev`, start, and answer 404 for `/api/docs`, the spec path and an asset path |
| FR-14 | Backend tests moved with their guarantees | P0 | BE | T-4 | integration | `docker compose run --rm backend composer test` passes; `SessionTest` and `ApiErrorsTest` use the new paths and still assert every previous guarantee (cookie flags, Max-Age 3600, empty body, 401 cases, ignored `Authorization`, `GET` sign-out 405, 500 logging) |
| FR-14 | End-to-end tests moved with their guarantees | P0 | FE | T-13 | e2e | The full e2e suite passes; the report shows no skipped test, and every test present on `main` still exists |
| FR-14 | No assertion loosened | P0 | FE | T-13 | static | `git diff main -- backend/tests frontend/e2e` shows path changes and added checks, with no removed or weakened assertion, `skip`, `fixme` or `only` |
| FR-15 | Smoke test checks the docs are absent | P0 | BE | T-10 | integration | Smoke: PASS lines for 404 on `/api/docs`, the spec path and one asset path, both before sign-in and with the session; any other status makes the script exit non-zero |
| FR-16 | E2e health check uses the new endpoint | P1 | BE | T-9 | static | The backend health check in `docker-compose.e2e.yml` requests `/api/users/me` and no longer `/api/me` |
| FR-16 | E2e stack still starts | P1 | BE | T-9 | e2e | `docker compose -f docker-compose.e2e.yml run --rm --build e2e` reaches a healthy backend and runs the suite |
| NFR-1 | Token only in the session cookie, with all attributes | P0 | BE | T-1, T-2, T-3 | integration | Sign-in cookie is HttpOnly, Secure, SameSite=Strict, Path `/`, no Domain, Max-Age 3600; the token value occurs in no response body, no other header and no redirect URL of sign-in, `GET /api/users/me` or sign-out; `Authorization: Bearer` gives 401 |
| NFR-1 | Token out of reach of the browser code | P0 | FE | T-13 | e2e | After sign-in the cookie is HttpOnly, Secure, SameSite=Strict, Path `/`; its value is absent from `document.cookie`, the URL and web storage |
| NFR-1 | Frontend never handles the token | P0 | FE | T-12 | static | `frontend/src` reads, stores and sends no token: no `document.cookie`, `Authorization` header or token storage |
| NFR-1 | Cookie attributes in production | P0 | BE | T-10 | integration | Smoke: the sign-in `Set-Cookie` has `__Host-jwt` with Secure, HttpOnly, SameSite=Strict, Path=/ and no Domain; the body is empty |
| NFR-2 | No state change on `GET`; one method per mutation | P0 | BE | T-1, T-2 | integration | `GET` (also with a valid JSON credentials body), `PUT` and `DELETE /api/sessions`: 405 error JSON, no `Set-Cookie`. `GET` and `POST /api/sessions/current` with a session: 405, no `Set-Cookie`, and `GET /api/users/me` still answers 200 |
| NFR-3 | Least public access (OWASP) | P0 | BE | T-1, T-4, T-7 | integration | A sweep over every router route and method, without a cookie, finds that only `POST /api/sessions` (and docs routes in `dev`) is served anonymously; all others, the failure route and `/api/sessions/current` included, answer 401; in `dev`, a non-docs path sharing the docs prefix (such as `/api/docsx`) is not served |
| NFR-3 | Public patterns are anchored | P0 | BE | T-1, T-7 | static | In `security.yaml` and related config, the sign-in and docs firewall and access rules match exact, anchored paths |
| NFR-4 | Docs closed by default outside dev | P0 | BE | T-8 | integration | A kernel booted in a non-`dev` environment has no docs route in its router and answers 404 on docs paths from the application itself, with no web server involved |
| NFR-4 | Dev-only allow-list and production default | P0 | BE | T-8 | static | Docs routes, public access rules and docs-only bundles are enabled by an explicit `dev` condition (`test` only as far as spec generation needs); the `prod` stage of `backend/Dockerfile` sets `APP_ENV=prod` |
| NFR-5 | Mutations are safe to repeat | P0 | BE | T-1, T-2 | integration | Two sign-ins in a row both answer 204 with a cookie; a second sign-out answers 401, and signing in again afterwards works |
| NFR-5 | Repeated clicks send one mutation | P0 | FE | T-13 | e2e | Repeated submit while signing in sends one `POST /api/sessions`; repeated "Sign out" while pending sends one `DELETE /api/sessions/current` |
| NFR-6 | Logs hold no secrets or PII | P0 | BE | T-11 | integration | With the test logger, after a successful sign-in, a wrong password, a malformed body, `GET /api/users/me`, sign-out and a 500: no record at warning level or above contains the password, token, cookie or email |
| NFR-6 | New or changed logging is clean | P0 | BE | T-11 | static | Every logging call added or changed in `git diff main -- backend/src` passes no password, token, cookie or email |
| NFR-7 | Hexagonal structure and bounded contexts | P0 | BE | T-1, T-5 | architecture | `tests/Architecture/BoundedContextsTest` passes: `Shared` depends on no context and contexts meet only through `Contract/` |
| NFR-7 | Layers, PSR-4 and coding style | P0 | BE | T-1, T-5, T-11 | static | In `composer qa`, Deptrac (layers and contexts), `dump-autoload --strict-psr` and PHP-CS-Fixer report zero errors; HTTP concerns are in `<Context>/Infrastructure/` |
| NFR-8 | Backend static analysis | P0 | BE | T-11 | static | `docker compose run --rm backend composer qa` reports zero errors; `git diff main` shows no change to tool configs or scripts that weakens a rule and no new suppression or baseline |
| NFR-8 | Frontend static analysis | P0 | FE | T-15 | static | `docker compose run --rm frontend npm run qa` reports zero errors and zero warnings; no config change or suppression |
| NFR-9 | Frontend standards | P0 | FE | T-12, T-15 | static | `npm run qa` (TypeScript strict, ESLint module rules) passes; no `any`, unchecked cast or plain `.css`; endpoint paths stay in `api.ts` and side effects in sagas |
| NFR-10 | WCAG 2.1 AA kept | P0 | FE | T-13 | e2e | The axe checks in `accessibility.spec.ts` and `users.spec.ts` report no violation; the keyboard tests pass |
| NFR-11 | Only application-level tests, no doubles of own code | P0 | BE | T-6, T-16 | architecture | `tests/Architecture/TestStrategyTest` passes: tests only under `Architecture/` and `Integration/`, no mocks or stubs |
| NFR-11 | Every requirement has evidence | P0 | BE | T-16 | static | `verification.md` has a PASS line for every ID in this table, linking files under `evidence/`; no unit test file exists in `frontend/src` |
| NFR-12 | New dependencies work on PHP 8.5 and Symfony 7.3 | P0 | BE | T-5, T-7, T-8, T-11 | static | `composer validate` and `composer check-platform-reqs` succeed in the backend container; runtime and dev-only packages are placed in `require` and `require-dev` accordingly; `be-changes.md` gives a reason for each |
| NFR-12 | Production install without dev packages | P0 | BE | T-8, T-10 | integration | Smoke: the production image builds with `composer install --no-dev`, boots and passes every check |
| NFR-13 | No dead code from the old endpoints | P0 | BE | T-4, T-11 | static | A search of `backend/src`, `backend/config`, `backend/tests`, `smoke/` and `docker-compose.e2e.yml` finds no `login_check`, `api_me`, `api_logout`, `/api/me` or `/api/logout`, except in the tests that prove removal; no unused controller, constant or comment remains |
| NFR-13 | No dead code in the frontend | P0 | FE | T-12 | static | `frontend/src` has no old path constant, unused export or comment naming a removed endpoint |

## Gap analysis

None

## Coverage summary

- Requirements in `research.md`: 29 (FR-1 to FR-16, NFR-1 to NFR-13). With a test: 29. Without a test: 0.
- Every plan task (T-1 to T-16) maps to at least one requirement, and every row names a task. T-16 runs all rows.
- API requirements (FR-1 to FR-5, FR-9 to FR-13) have `integration` rows. User-visible requirements (FR-1 to FR-3, FR-5 to FR-7, FR-12, NFR-1, NFR-5, NFR-10) have `e2e` rows. FR-13 concerns production only, which the dev-based e2e stack cannot show, so the smoke test proves it.
- Failure paths have rows: invalid input (FR-1), missing, invalid or expired session (FR-2, FR-3), wrong method (NFR-2), removed routes (FR-4), server error (FR-5), unreachable server and failed sign-out (FR-7). Another user's data: the API has no resource addressed by another user's identifier, so the FR-3 two-user check covers it.
- Not applicable, so no rows: pagination (no list endpoint), N+1 queries, transaction boundaries, migrations (no schema change), domain invariants (no domain rule added), debounced inputs (no new input).
- Added beyond the plan's acceptance criteria, within the named task: the two-user check (T-3), the `/api/docsx` anchoring check (T-7) and the log-record test (T-11, NFR-6).
- Timing: `e2e` rows are expected to pass only after the FE stage (T-13). The BE stage is judged by `composer qa` and the smoke test.
