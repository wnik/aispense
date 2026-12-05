---
feature: app-shell
stage: matrix
status: DONE
---

# Correctness matrix: app-shell

## Conventions

- A requirement can have several rows. It passes only when every one of its rows passes.
- "Desktop" is 1280×800 and "mobile" is 360×740. Mobile specs set the viewport themselves.
- E2E runs use the real stack. Slow and failing states come only from browser network conditions (throttling, offline, blocked request). No response is fulfilled or invented.
- E2E spec files are `frontend/e2e/<module>.spec.ts`. `SessionTest` and `ApiErrorsTest` rows name existing backend tests, which must keep passing unchanged.
- Static rows are proven by saved output (tool run, search or diff) under `docs/features/app-shell/evidence/`.
- FR priorities come from `research.md`. NFRs have none there, so theirs follow the implementing tasks in `plan.md`.

## Matrix

| ID | requirement | priority | component (BE/FE) | task | test type | verification criterion |
|---|---|---|---|---|---|---|
| FR-1 | Tokens defined in one place | P0 | FE | T-3 | static | A search of `frontend/src` finds colour (hex, rgb, hsl, named), spacing, font, radius and shadow literals only in the token and theme definition under `src/shared/` |
| FR-1 | The UI takes its values from the tokens | P0 | FE | T-3, T-15 | e2e | On sign-in and dashboard, the computed page background, text colour and font family equal the values the page resolves for the corresponding tokens |
| FR-1 | Tokens are documented | P0 | FE | T-18 | static | `fe-changes.md` states where the tokens and themes are defined |
| FR-2 | Light and dark themes follow the operating system | P0 | FE | T-3, T-15 | e2e | With the colour scheme emulated light, then dark, sign-in and dashboard show different background and text colours, each matching that theme's token values; switching the emulation updates an open page |
| FR-2 | Every screen and state works in both themes | P0 | FE | T-16 | e2e | In light and in dark, axe reports no violation for each state listed in NFR-1, and a screenshot of each state is in the report |
| FR-2 | No stored theme (D-1) | P0 | FE | T-3, T-15 | e2e | After sign-in, navigation and a colour scheme change, `localStorage.length + sessionStorage.length` is 0 |
| FR-3 | Shared accessible components are used by sign-in, layout and dashboard | P0 | FE | T-2, T-4 | static | Those views import controls from `src/shared/` (or library primitives through it); `src/shared/` imports nothing from `features` or `app`; every shared component has an importer |
| FR-3 | Shared components are operable | P0 | FE | T-4, T-15 | e2e | Text fields, submit button, menu button, user menu and `Try again` are reached with Tab and activated with the keyboard, each showing a visible focus style, in both themes |
| FR-3 | Components are available to later features | P0 | FE | T-18 | static | `fe-changes.md` lists the shared components and new dependencies with the install command for the Docker `node_modules` volume |
| FR-4 | Labelled, required sign-in fields | P0 | FE | T-7, T-15 | e2e | On `/login`, fields labelled `Email` and `Password` have `required` and `autocomplete` values `email` and `current-password` |
| FR-4 | Sign-in with valid credentials | P0 | FE | T-7, T-15 | e2e | Submitting by Enter sends one `POST /api/login_check` and ends on `/` showing the dashboard heading |
| FR-4 | Invalid input is not submitted | P0 | FE | T-7, T-15 | e2e | Submitting with an empty field, or a malformed email, sends no `POST /api/login_check`, keeps `/login` and marks the field invalid |
| FR-4 | Existing sign-in endpoint accepts the credentials | P0 | BE | T-1 | integration | `SessionTest::signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken`: `POST /api/login_check` returns 204, an empty body and the `__Host-jwt` cookie |
| FR-5 | Loading state and single submit | P0 | FE | T-7, T-15 | e2e | With a throttled network, the submit button is disabled and a `role="status"` loading message is shown; a second click and Enter leave the count of `POST /api/login_check` requests at 1 |
| FR-6 | Wrong credentials | P0 | FE | T-7, T-15 | e2e | A wrong password shows `role="alert"` with `Invalid credentials.`, keeps `/login`, sets no cookie, leaves fields and button enabled, and a corrected retry signs in |
| FR-6 | Server unreachable | P0 | FE | T-7, T-15 | e2e | With the browser offline, an alert reads `Cannot reach the server. Check your connection and try again.`, `/login` stays; back online, a retry signs in |
| FR-6 | Server error (any other status) | P0 | FE | T-7 | static | The sign-in error mapping has three branches: 401 gives the server message, no response gives the network message of D-4, every other status gives `Something went wrong on our side. Please try again.`; the server's status text is not shown |
| FR-6 | Wrong credentials response contract | P0 | BE | T-1 | integration | `SessionTest::aWrongPasswordIsRejectedWithoutACookie`: 401 `{"code":401,"message":"Invalid credentials."}`, no cookie |
| FR-6 | Server error response contract | P0 | BE | T-1 | integration | `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails`: 500 `{"code":500,"message":"Internal Server Error"}` with no details |
| FR-7 | Loading state during the session check | P0 | FE | T-5, T-15 | e2e | With `GET /api/me` delayed by throttling on a reload of `/` (signed in) and a visit to `/` (signed out), a `role="status"` message is visible, the URL stays `/` and neither dashboard nor sign-in form is rendered until the check ends |
| FR-7 | Failed session check is not shown as signed out (D-6) | P1 | FE | T-6, T-15 | e2e | With `GET /api/me` blocked, an alert with a `Try again` button appears, the URL is unchanged and no protected content is rendered; after unblocking, `Try again` shows the page for that URL |
| FR-7 | A 401 session check is signed out, not an error | P0 | FE | T-6, T-15 | e2e | Visiting `/` without a cookie ends on `/login` with no alert |
| FR-8 | Own URLs, deep links and reload | P0 | FE | T-5, T-15 | e2e | Signed out, a direct visit to `/login` shows sign-in; signed in, a direct visit to `/` and a reload show the dashboard at `/` |
| FR-8 | Browser back and forward | P0 | FE | T-5, T-15 | e2e | After visiting `/` and then an unknown URL, back shows the dashboard and forward shows not-found, each with the matching URL |
| FR-9 | Signed-out users cannot open protected routes | P0 | FE | T-5, T-15 | e2e | Signed out, opening `/` ends on `/login`; no main navigation, user email or dashboard heading is rendered at any point |
| FR-9 | No protected content after sign-out | P0 | FE | T-5, T-15 | e2e | After sign-out, browser back shows no navigation, email or dashboard content and ends on `/login` |
| FR-9 | The API refuses requests without a session | P0 | BE | T-1 | integration | `SessionTest::withoutACookieTheApiAnswers401`: `GET /api/me` returns 401 JSON |
| FR-10 | Signed-in users are sent away from sign-in | P0 | FE | T-5, T-15 | e2e | Signed in, opening `/login` ends on `/`; browser back right after sign-in shows no usable sign-in form |
| FR-10 | No redirect to a foreign target | P0 | FE | T-5, T-15 | e2e | Signed in, opening `/login?redirect=https://example.com` ends on `/` of the app's own origin |
| FR-11 | Sign-out leads to sign-in | P0 | FE | T-9, T-15 | e2e | `Sign out` ends on `/login`, and a reload stays there |
| FR-11 | A 401 from a non-public path leads to sign-in | P0 | FE | T-5, T-15 | e2e | Signed in, the cookie is removed, then `Sign out` receives 401 and the app shows `/login` with no sign-out error |
| FR-11 | Reload with an ended session | P0 | FE | T-5, T-15 | e2e | Signed in, the cookie is removed and the page reloaded: ends on `/login` |
| FR-12 | Unknown URL, signed in | P2 | FE | T-11, T-15 | e2e | `/no-such-page` shows the level-1 heading `Page not found` and a link to `/` that ends on the dashboard |
| FR-12 | Unknown URL, signed out | P2 | FE | T-11, T-15 | e2e | `/no-such-page` shows the same heading and link, no protected content; the link ends on `/login` |
| FR-13 | Sidebar navigation on desktop | P0 | FE | T-8, T-15 | e2e | At desktop width the navigation landmark with `Dashboard` is visible as a sidebar beside the main content, and no menu button is shown |
| FR-14 | Collapsible mobile menu | P0 | FE | T-8, T-15 | e2e | At mobile width the navigation is hidden; the menu button has `aria-expanded="false"`, opens it (`true`) and closes it again |
| FR-14 | Menu closes after choosing a destination | P0 | FE | T-8, T-15 | e2e | With the menu open on `/`, choosing `Dashboard` (the current page) closes the menu and `/` stays shown |
| FR-15 | Current page is indicated | P1 | FE | T-8, T-15 | e2e | On `/` the `Dashboard` link has `aria-current="page"` and a visible active style, in the sidebar and in the mobile menu |
| FR-16 | User menu shows the signed-in user | P0 | FE | T-9, T-15 | e2e | At desktop and mobile widths, opening the user menu shows the email that `GET /api/me` returned |
| FR-16 | The API identifies the signed-in user | P0 | BE | T-1 | integration | `SessionTest::theCookieIdentifiesTheSignedInUser`: `GET /api/me` returns 200 with that user's `email` and `roles` only |
| FR-17 | Sign-out ends the session | P0 | FE | T-9, T-15 | e2e | `Sign out` sends one `POST /api/logout`, the `__Host-jwt` cookie is gone, the app shows `/login`, at desktop and mobile widths |
| FR-17 | No duplicate sign-out | P0 | FE | T-9, T-15 | e2e | With a throttled network, repeated activation while pending leaves the count of `POST /api/logout` requests at 1 and a loading state is announced |
| FR-17 | Logout endpoint ends the session | P0 | BE | T-1 | integration | `SessionTest::loggingOutExpiresTheCookieAndEndsTheSession`: `POST /api/logout` returns 204, clears the cookie, and the next `GET /api/me` is 401 |
| FR-18 | Destinations declared in one place | P1 | FE | T-8 | static | One declaration in `src/app/` drives both routes and navigation entries; layout components name no destination |
| FR-18 | Adding a page is documented | P1 | FE | T-18 | static | `fe-changes.md` lists the files to touch: the page component and one declaration entry, with no layout change |
| FR-18 | No links to pages that do not exist | P1 | FE | T-8, T-15 | e2e | Sidebar and mobile menu contain exactly one destination, `Dashboard`; no `Documents` or `Insights` link exists |
| FR-19 | Dashboard landing page with welcoming empty state | P0 | FE | T-10, T-15 | e2e | Sign-in lands on `/`, which shows one level-1 heading and a welcome empty-state text |
| FR-19 | No actions toward missing features | P0 | FE | T-10, T-15 | e2e | The dashboard main landmark contains no button or link |
| NFR-1 | WCAG 2.1 AA in every state and both themes | P0 | FE | T-16 | e2e | axe with WCAG 2.0 and 2.1 A and AA tags returns zero violations, light and dark, for sign-in, sign-in error, loading, session-check error, dashboard, open mobile menu, open user menu, sign-out error and not-found |
| NFR-1 | Non-text contrast (1.4.11) | P0 | FE | T-16 | e2e | Computed colours of field borders, focus indicators and meaningful icons give at least 3:1 against their background in both themes |
| NFR-2 | Keyboard operation with visible focus | P0 | FE | T-4, T-15 | e2e | Using only the keyboard at mobile and desktop widths, a user signs in, opens navigation, opens the user menu and signs out; each focused control has a visible indicator |
| NFR-2 | Mobile menu and user menu keyboard behaviour | P0 | FE | T-8, T-9, T-15 | e2e | Each trigger exposes `aria-expanded`; Escape closes the menu, sets it to `false` and returns focus to the trigger |
| NFR-3 | Focus follows view changes | P0 | FE | T-12, T-15 | e2e | After the start-up check, sign-in, sign-out and each route change (including back and forward), the new page's level-1 heading is focused |
| NFR-4 | Document titles | P0 | FE | T-12, T-15 | e2e | Titles are `Sign in – AI Expense`, `Dashboard – AI Expense` and `Page not found – AI Expense`, updated on client-side navigation |
| NFR-4 | Landmarks and one level-1 heading | P0 | FE | T-12, T-15 | e2e | Every page has one main landmark and exactly one level-1 heading; the authenticated layout also has banner and navigation landmarks |
| NFR-4 | Skip link | P0 | FE | T-12, T-15 | e2e | After a fresh load of the dashboard, with focus moved to the start of the document, the next Tab reaches a skip link, and activating it moves focus to main |
| NFR-5 | Loading and error messages are announced | P0 | FE | T-12, T-15 | e2e | Session-check, sign-in and sign-out loading messages are found by `role="status"`; session-check, sign-in and sign-out errors by `role="alert"` |
| NFR-6 | No horizontal scrolling from 320px to desktop | P0 | FE | T-13, T-15 | e2e | At 320, 360 and 1280px, sign-in with and without error, dashboard, open mobile menu, open user menu and not-found have `scrollWidth` not greater than `clientWidth` |
| NFR-6 | No hidden functionality | P0 | FE | T-13, T-15 | e2e | At 320 and 360px every control of those states can be scrolled into view and activated, including `Sign out` |
| NFR-6 | A long email does not break the layout | P0 | FE | T-13, T-15 | e2e | With the shown email replaced in the DOM by a 120-character address, there is no horizontal scrolling and the full address remains in the accessibility tree |
| NFR-7 | Session cookie only, token unreadable | P0 | FE | T-5, T-14 | e2e | After sign-in the cookie is `__Host-jwt`, HttpOnly, Secure, SameSite Strict, path `/`; `document.cookie` and the URL carry no token; both storages are empty |
| NFR-7 | No token in bodies or headers accepted | P0 | BE | T-1 | integration | `SessionTest`: the sign-in body is empty and `aTokenInTheAuthorizationHeaderIsIgnored` returns 401 |
| NFR-7 | Logout cannot be triggered by GET | P0 | BE | T-1 | integration | `SessionTest::logoutRequiresPost`: `GET /api/logout` with a session returns 405 |
| NFR-8 | Failed sign-out keeps the user signed in (D-5) | P0 | FE | T-9, T-15 | e2e | Offline, `Sign out` shows the alert `Sign-out failed. You are still signed in. Try again.`, the layout stays and the cookie remains; back online, a retry ends on `/login` with no cookie |
| NFR-8 | Only success or 401 counts as signed out | P0 | FE | T-9 | static | The sign-out saga ends the session only on success or 401; every other status takes the failure branch |
| NFR-9 | No unsanitised HTML, secrets or logged password | P0 | FE | T-7, T-17 | static | ESLint passes with `react/no-danger` and `no-console` enabled and no suppression; a search finds no secret in `frontend/src`; no state type, reducer or selector holds a password |
| NFR-9 | No open redirect | P0 | FE | T-5, T-15 | e2e | Signed out, signing in from `/login?redirect=https://example.com` ends on `/` of the app's own origin |
| NFR-9 | No third-party origins | P0 | FE | T-2, T-15 | e2e | Every request recorded during sign-in, dashboard and sign-out goes to the application's origin |
| NFR-9 | Server error logs carry no sensitive detail | P0 | BE | T-1 | integration | `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails`: the single error log record holds only `exception_class` and `path` |
| NFR-10 | Session check, sign-in and sign-out have loading and error states | P0 | FE | T-5, T-6, T-7, T-9, T-15 | e2e | For each of the three flows, throttling shows its loading status and a blocked or offline request shows its alert with a working retry |
| NFR-10 | Dashboard empty state | P0 | FE | T-10, T-15 | e2e | A signed-in user with no data sees the welcome empty-state text, not a blank main area |
| NFR-11 | Strict TypeScript and clean static analysis | P0 | FE | T-17 | static | `docker compose run --rm frontend npm run qa` exits 0 with zero errors and warnings; the diff against `main` weakens no tool config or script and adds no suppression |
| NFR-11 | Dependencies install cleanly | P0 | FE | T-2 | static | Install from `package-lock.json` and `npm run build` succeed in Docker with no peer dependency override |
| NFR-12 | Module structure and dependency direction | P0 | FE | T-4, T-17 | static | ESLint module and file naming rules pass; a review of the tree finds `app → features → shared`, access through `@/features/<module>`, one component per `PascalCase.tsx` file and `kebab-case` folders |
| NFR-13 | SOLID, DRY, KISS, YAGNI, Redux conventions | P0 | FE | T-4, T-17 | static | jscpd, complexity and size limits pass; a search finds side effects only in sagas, no unused component or code, none of the old global styles; changed files follow `.editorconfig` |
| NFR-14 | No backend change | P1 | BE | T-1 | static | `git diff main -- backend/` is empty and `be-changes.md` records this with each tool result under `Static analysis`; if the diff is not empty, the change must be justified and `composer qa` pass |
| NFR-14 | Backend structure still holds | P1 | BE | T-1 | architecture | The architecture suite (`BoundedContextsTest`, `TestStrategyTest`) passes in `docker compose run --rm backend composer qa`, which exits 0 |
| NFR-15 | Existing session guarantees stay proven | P0 | FE | T-14, T-19 | e2e | The updated `users.spec.ts` passes and still asserts: accessible form, announced wrong password with no cookie, cookie flags, unreadable token, empty storage, reload keeps the session, sign-out ends it, 401 without a session |
| NFR-15 | No unit tests or faked API, evidence kept | P0 | FE | T-15, T-19 | static | No `*.test.*` or `*.spec.*` in `frontend/src`; no `route.fulfill` or `routeFromHAR` in `frontend/e2e`; `evidence/` holds the e2e HTML report, JUnit XML, screenshots and backend JUnit XML |
| NFR-16 | Production build serves the app | P0 | FE | T-2, T-19 | integration | The production smoke test ends with `All production smoke checks passed.`, including `GET /` returning 200 with `id="root"` |
| NFR-16 | Production deep links use the SPA fallback | P0 | FE | T-19 | integration | While the smoke stack is up, `curl -sk https://localhost/login` from the `smoke` service returns 200 with `id="root"`; the output is saved in `evidence/` |

## Gap analysis

None

## Coverage summary

| Group | Requirements | With a test | Without a test |
|---|---|---|---|
| Functional (FR-1 to FR-19) | 19 | 19 | 0 |
| Non-functional (NFR-1 to NFR-16) | 16 | 16 | 0 |
| Total | 35 | 35 | 0 |

- **Tasks:** T-1 to T-19 each appear in the Task column and trace to at least one requirement.
- **User-visible requirements:** FR-1 to FR-19, NFR-1 to NFR-8 and NFR-10 each have at least one `e2e` row.
- **API requirements:** the feature adds no endpoint. The existing sign-in, `/api/me` and logout behaviour it relies on has `integration` rows.
- **Another user's data:** no endpoint in scope takes a user or resource identifier. The related checks are FR-9 (no protected content when signed out or after sign-out) and FR-16 (`/api/me` answers for the cookie's user).
- **Not applicable:** N+1, pagination, virtualization, debounced inputs, transactions, migrations and domain invariants. There are no lists, search inputs, data writes or backend changes.

Limits of this coverage, for the architecture approval:

1. **Non-401 server errors are checked statically only.** This covers the sign-in message (FR-6) and the sign-out failure branch (NFR-8). A real 5xx cannot be produced from the browser under the plan's test conditions, and faking one is not allowed. The D-6 error state is likewise proven end to end for a blocked request, not for a 5xx.
2. **`GET` on the sign-in endpoint is not covered.** The `api_login_check` route in `backend/config/routes.yaml` declares no `methods`. Whether a `GET` with a JSON body and valid credentials sets the cookie was not verified, and no existing test checks it. The NFR-7 row about `GET` covers logout only. If such a request does set the cookie, fixing it needs a backend change and a task, which the plan does not have.
3. **Sign-in rate limiting is not covered.** It is the existing gap recorded in `plan.md` under risks, and no requirement asks for it.
4. **The production deep-link check is a separate command.** `smoke/prod-smoke.sh` does not request `/login`, so the verifier runs that request itself (NFR-16).
