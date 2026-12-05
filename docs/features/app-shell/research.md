---
feature: app-shell
stage: research
status: DONE
open_questions: 0
---

# Research: app-shell

## Goal

Give aispense a modern, responsive and accessible UI foundation that later features build on:

1. a design system (tokens for colour, spacing, typography, radius and shadows, light and dark themes, an accessible component library chosen by the architect);
2. a redesigned sign-in page with clear loading and error states;
3. an authenticated application layout (sidebar on desktop, collapsible menu on mobile, user menu with sign-out, client-side routing with protected routes);
4. a dashboard page with a welcoming empty state.

Out of scope for this run: `document-upload` (upload and manual expense entry) and `expense-insights` (charts). AI extraction is out of scope. Navigation must make it easy for those later features to add Documents and Insights pages.

## Functional requirements

Design system

- FR-1: Design tokens for colour, spacing, typography, radius and shadows are defined in one place, and the app's UI takes these values from the tokens instead of repeating literals — P0 — FE
- FR-2: A light theme and a dark theme exist, each defined through the same tokens, and every screen and component state works in both — P0 — FE
- FR-3: Reusable, accessible UI components, built on the library the architect chooses, are used by the sign-in page, the layout and the dashboard, and are available to later feature modules — P0 — FE

Sign-in page

- FR-4: A redesigned sign-in page signs a user in with email and password through the existing `POST /api/login_check`, with required, labelled fields and `autocomplete` values `email` and `current-password` — P0 — FE
- FR-5: While signing in, the page shows a loading state and does not accept a second submit — P0 — FE
- FR-6: A failed sign-in shows a clear, announced error and keeps the user on the sign-in page with the form usable. This covers wrong credentials (401, `Invalid credentials.`) and failures that are not about credentials (network unreachable, server error) — P0 — FE
- FR-7: While the start-up session check (`GET /api/me`) is running, a loading state is shown and no redirect happens — P0 — FE

Routing and session

- FR-8: Client-side routing: sign-in and dashboard have their own URLs; deep links, reload and browser back/forward work — P0 — FE
- FR-9: A signed-out user who opens a protected route is sent to sign-in and sees no protected content — P0 — FE
- FR-10: A signed-in user who opens the sign-in route is sent to the authenticated area — P0 — FE
- FR-11: When the session ends (sign-out, or any 401 from a non-public API path), the user is taken to sign-in — P0 — FE
- FR-12: An unknown URL shows a defined result (a not-found view or a redirect), never a blank screen. Derived from FR-8 — P2 — FE

Application layout

- FR-13: The authenticated layout has a main navigation shown as a sidebar on desktop widths — P0 — FE
- FR-14: On mobile widths the navigation is a collapsible menu that can be opened and closed, and closes after a destination is chosen — P0 — FE
- FR-15: The navigation indicates the current page — P1 — FE
- FR-16: A user menu shows the signed-in user (the email from `GET /api/me`; the API provides no name or avatar) — P0 — FE
- FR-17: The user menu offers sign-out, which calls `POST /api/logout`, ends the session and leads to sign-in — P0 — FE
- FR-18: Navigation destinations are declared in one place, so a later feature adds a page (Documents, Insights) with a route and a navigation entry without changing the layout components. No Documents or Insights pages or links are added now — P1 — FE

Dashboard

- FR-19: A dashboard page is the landing page of the authenticated area and shows a welcoming empty state. It must not offer actions that lead to features that do not exist yet — P0 — FE

Backend

No backend functional requirement was found. `POST /api/login_check`, `GET /api/me` and `POST /api/logout` already cover the description (`backend/config/routes.yaml`).

## Non-functional requirements

Accessibility (WCAG 2.1 AA)

- NFR-1: Every page and state (sign-in, sign-in error, loading, dashboard, open mobile menu, open user menu, not-found) meets WCAG 2.1 AA in both themes, checked with axe in the end-to-end tests. This includes text contrast (1.4.3) and non-text contrast of control borders, icons and focus indicators (1.4.11).
- NFR-2: Everything works with the keyboard alone, with visible focus. The mobile menu and user menu expose their expanded state, close with Escape and return focus to their trigger.
- NFR-3: Focus moves predictably when the view changes (the existing app moves focus to the heading after sign-in and sign-out, but not after the start-up check: `frontend/src/app/App.tsx:27-35`). The same applies to route changes.
- NFR-4: Each route has a descriptive document title (2.4.2), the layout has landmarks and one level-1 heading per page, and repeated navigation can be bypassed (2.4.1).
- NFR-5: Loading and error messages are announced to assistive technology (4.1.3), as the current `role="status"` and `role="alert"` do.

Responsiveness

- NFR-6: The UI is usable from 360px to desktop widths with no horizontal page scrolling and no hidden functionality. WCAG 2.1 AA criterion 1.4.10 additionally requires reflow at 320 CSS px, so 360px is the design minimum and 320px must still not lose content or function. A long email address must not break the layout.

Security (OWASP, advanced rules)

- NFR-7: The JWT stays only in the `__Host-jwt` HttpOnly, Secure, SameSite=Strict cookie. No token in JavaScript, storage, URLs or response bodies; no state change on `GET`. Whether the user is signed in is learned from `GET /api/me`.
- NFR-8: Sign-out must not report success while the session may still be alive. Today any logout failure, including a network or server error, shows the signed-out view (`frontend/src/features/users/redux/sagas.ts:49-56`) although the cookie may remain and a reload would sign the user back in. A failed sign-out needs an error state.
- NFR-9: No unsanitised HTML (`react/no-danger`), no secrets in client code, no password kept in the Redux store state or logged. If a return-to-page-after-sign-in behaviour is added (not requested), only in-app paths may be accepted (no open redirect).

Robustness

- NFR-10: Every asynchronous flow in scope (session check, sign-in, sign-out) has loading and error handling; the dashboard has an empty state. Pagination and debounced inputs do not apply, since there are no lists or search inputs in this feature.

Code standards

- NFR-11: TypeScript strict, no `any`, non-null assertions or unchecked casts; `docker compose run --rm frontend npm run qa` passes with zero errors and warnings, with no config changes or suppressions.
- NFR-12: Frontend module structure and dependency direction (`app → features → shared`; module access only through `@/features/<module>`; `components → redux → api.ts → types.ts`), one component per `PascalCase.tsx` file, `kebab-case` folders.
- NFR-13: SOLID, DRY, KISS and YAGNI; Redux Toolkit for the store and redux-saga for every side effect; `.editorconfig` rules.
- NFR-14: Backend standards (hexagonal/DDD, PSR-4, PSR-12, Doctrine migrations, N+1, pagination, transactions) apply only if the plan introduces a backend change. If it does, `composer qa` must pass.

Verification and compatibility

- NFR-15: Every requirement is proven by an `e2e`, `integration`, `architecture` or `static` check with an observable criterion. No unit or component tests and no mocks of our API. The existing session behaviour stays proven (`frontend/e2e/users.spec.ts`).
- NFR-16: The production build and smoke test keep working: `GET /` must still serve a page containing `id="root"` (`smoke/prod-smoke.sh:36`), and deep links are served by the SPA fallback (`frontend/nginx.conf:31-33`).

The task states no performance budget and no browser support list, so none is imposed here.

## Constraints and risks

Constraints

- Stack: React 19, Redux Toolkit 2, redux-saga with typed-redux-saga, axios, Vite 7, TypeScript 6.0 (`frontend/package.json`). The chosen component library must be compatible with these. No router, component library, CSS framework or icon set is installed today.
- Tool fit for the library choice: `exactOptionalPropertyTypes` and `noUncheckedIndexedAccess` (`frontend/tsconfig.json`), file naming (`PascalCase.tsx`, `camelCase.ts`), jsx-a11y strict, 300-line files and 60-line functions (`frontend/eslint.config.js`), and jscpd over TypeScript, TSX and CSS (`frontend/.jscpd.json`). Libraries that copy source into the repository (often with kebab-case file names and repetitive files) would have to meet all of these without changing configs.
- ESLint treats every folder under `src/features/` as a business module with a fixed layout: only `index.ts`, `api.ts`, `types.ts`, `components/` and `redux/` (`frontend/eslint.config.js`). Design-system components must be usable by features, so they belong in `src/shared/`, which may not import features or app code. The layout and route table can compose features only from `src/app/`.
- Roles are limited: only the frontend implementer changes `frontend/`; the architect owns the `README.md` diagram, which currently lists only the `users` module on the frontend.
- Environment: everything runs in Docker. The `frontend` service keeps `node_modules` in a named volume and its command does not run `npm install` (`docker-compose.yml:68-83`), so new dependencies need an explicit install in that volume and an updated `package-lock.json`.
- The user has no Anthropic API account, and AI extraction is out of scope; nothing in this feature needs an external service.

Decisions left to the planner and architect (visible at the architecture approval)

- Component library: delegated to the architect by the task.
- Theme selection: the task requires both themes but does not say how one is chosen. Following the operating system preference (`prefers-color-scheme`) is the least that makes both reachable. A manual switch is a design addition, not a stated requirement. If one is chosen and remembered, note that: the existing test asserts that `localStorage` and `sessionStorage` are empty after sign-in (`frontend/e2e/users.spec.ts:57`) and would have to be narrowed without losing its "no token in storage" guarantee; storage access belongs in a module `api.ts` driven by a saga, never in a reducer; and the stored theme should apply before first paint to avoid a flash.

Risks

- Existing end-to-end tests depend on the current markup: the labels `Email` and `Password`, the button names `Sign in` and `Log out`, the text `Signed in as <email>`, and focus on the `AI Expense` heading (`frontend/e2e/users.spec.ts`). The redesign changes some of these, so the tests must be updated while keeping the same guarantees. A password visibility control whose name contains "Password" would make `getByLabel('Password')` ambiguous.
- Global element styles (`input`, `button`, `label` in `frontend/src/app/styles.css`, all full width, dark only) will conflict with a component library and a token system; they need to be replaced.
- Redirect timing: the session status starts as `checking` (`frontend/src/features/users/redux/reducer.ts:18-20`). Route guards that treat it as signed out would send reloading users to sign-in and lose the deep link.
- Any failure of the start-up check, not only 401, ends the session (`frontend/src/features/users/redux/sagas.ts:22-28`), so a temporary server error on reload looks like being signed out.
- Error text: the login saga shows the server's `message` as is, else `Login failed` (`frontend/src/features/users/redux/sagas.ts:15-20`). For server errors the message is the bare status text (`backend/src/Shared/Infrastructure/Http/ApiExceptionSubscriber.php:56-61`), which is not a clear error state on its own.
- Session expiry (`token_ttl: 3600`, `backend/config/packages/lexik_jwt_authentication.yaml`) is noticed only on an API call that returns 401 (`frontend/src/shared/api/client.ts:21-35`). The shell makes no API calls after loading, so an expired session shows until the next call or reload.
- Testability: Playwright runs only the `Desktop Chrome` project (`frontend/playwright.config.ts:24`), so mobile and 360px checks must set the viewport inside specs. Dark theme can be emulated through the colour scheme. Loading states are brief against a local stack and API stubs are forbidden, so tests need a way to observe them that does not fake the API (for example browser network throttling); server-unreachable errors can be produced by taking the browser offline.
- The sign-in endpoint has no rate limiting or login throttling (`backend/config/packages/security.yaml`; no match in the repository). This is an existing OWASP gap that the task does not ask to fix; the security review may raise it. Adding it would be backend work, would need a 429 state on the sign-in page, and must not break parallel end-to-end tests that share one user.
- No Content-Security-Policy or other security headers are set (`frontend/nginx.conf`). Also an existing gap outside this task; prefer a library and font setup that adds no third-party origins and would not block a strict policy later.

## Code context

Frontend, to change

- `frontend/src/app/App.tsx` — the whole UI today: one card with a heading, a loading text, a signed-in line with `Log out`, or `LoginForm`; switches on `sessionStatus`, no routing. Holds the focus-management behaviour.
- `frontend/src/main.tsx` — composition root: creates the store, calls `connectSession` with `PUBLIC_PATHS`, dispatches `sessionCheckRequested`, renders `App` in `Provider`, imports `app/styles.css`. A router or theme provider would be wired from here or `app/`.
- `frontend/src/app/styles.css` — 64 lines of global, hard-coded, dark-only styles; no tokens.
- `frontend/src/app/store.ts` and `frontend/src/app/rootSaga.ts` — every feature registers its reducer and saga here.
- `frontend/index.html` — `lang="en"`, viewport meta, static title `AI Expense`.
- `frontend/e2e/users.spec.ts` — sign-in, cookie flags, reload, logout, 401 and axe checks; the pattern for new specs (`e2e/<module>.spec.ts`).
- `frontend/package.json` — dependencies and `qa` scripts.

Frontend, the `users` module to reuse

- `frontend/src/features/users/index.ts` — public API: `PUBLIC_PATHS`, `LoginForm`, actions, `usersReducer`, `usersSaga`, `selectUsers`, types.
- `frontend/src/features/users/components/LoginForm.tsx` — controlled email and password form; disables the button while `loginStatus` is `loading`; shows `loginError` with `role="alert"`.
- `frontend/src/features/users/types.ts` — `SessionStatus` (`checking`, `signedIn`, `signedOut`), `LoginStatus`, `User { email; roles? }`, `UsersState`. There is no logout status or error field.
- `frontend/src/features/users/redux/sagas.ts` — `takeLatest` for session check and login, `takeLeading` for logout. After login the user is first `{ email }` from the form, then replaced by `/api/me`.
- `frontend/src/features/users/redux/reducer.ts` — `sessionEnded` resets to the signed-out state.
- `frontend/src/features/users/api.ts` — the three endpoints; never touches the token.
- `frontend/src/shared/api/client.ts` — axios instance with base `/api`; a 401 outside the public paths calls `onUnauthorized`. It is the only thing in `src/shared/` today.

Backend, expected to stay unchanged

- `backend/src/Identity/Infrastructure/Http/MeController.php` — returns `{ email, roles }`.
- `backend/src/Identity/Infrastructure/Http/LogoutController.php` — 204 and clears the cookie; the route is `POST` only and requires authentication (`backend/config/packages/security.yaml`).
- `backend/src/Identity/Infrastructure/Security/User.php` — email and password hash only; the role is always `ROLE_USER`; there is no sign-up or password reset.
- `backend/tests/Integration/Identity/SessionTest.php` — already proves the cookie flags, `/api/me`, logout and 401 behaviour.

Verification setup

- `docker-compose.e2e.yml` — real app, API and in-memory MySQL; one test user created with `app:users:create`; reports can be written under `docs/` for evidence.
- `frontend/vite.config.ts` — `@` alias and `/api` proxy.
- `smoke/prod-smoke.sh` — production checks over HTTPS.

Standards that apply to later stages (`AGENTS.md`): SOLID, OWASP, WCAG 2.1 AA, strict TypeScript, clean code, frontend module structure, static analysis without weakening tools, integration and end-to-end testing only with evidence per matrix ID, and the advanced rules (cookie-only JWT, no state change on `GET`, structured errors, loading/error/empty states).

## Open questions

None
