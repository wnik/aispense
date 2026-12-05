---
feature: app-shell
stage: plan
status: DONE
---

# Plan: app-shell

## Scope summary

Build the UI foundation of aispense in `frontend/`: design tokens with light and dark themes, an accessible component library (chosen by the architect), a redesigned sign-in page, client-side routing with protected routes, an application layout (sidebar, mobile menu, user menu with sign-out), a dashboard with a welcoming empty state and a not-found view.

**Backend:** no change. `POST /api/login_check`, `GET /api/me` and `POST /api/logout` cover the feature.

**Out of scope:** document upload, manual expense entry, charts, AI extraction, Documents or Insights pages and links, a manual theme switch, return-to-page after sign-in, a password visibility control, sign-up, password reset, login rate limiting and security headers.

Planner decisions (visible at the architecture approval):

| ID | Decision | Reason |
|---|---|---|
| D-1 | The theme follows the operating system preference (`prefers-color-scheme`). There is no manual switch and nothing is stored in the browser. | It makes both themes reachable with the least code and keeps the "storage is empty" guarantee. |
| D-2 | URLs: `/login` is sign-in, `/` is the dashboard. Every other URL shows the not-found view, for signed-in and signed-out users, with a link to `/`. | Gives FR-8 and FR-12 an observable result. |
| D-3 | Document titles: `Sign in – AI Expense`, `Dashboard – AI Expense`, `Page not found – AI Expense`. | NFR-4. |
| D-4 | Sign-in errors: 401 shows the server message `Invalid credentials.`; no response shows `Cannot reach the server. Check your connection and try again.`; any other status shows `Something went wrong on our side. Please try again.` | FR-6 asks for clear errors; the server message for 5xx is only the status text. |
| D-5 | A failed sign-out (anything but success or 401) keeps the user signed in and shows `Sign-out failed. You are still signed in. Try again.` | NFR-8. |
| D-6 | A start-up session check that fails with anything but 401 shows an error state with a `Try again` button and keeps the current URL. | NFR-10 and the loading, error and empty states rule: a server or network failure must not look like being signed out. |

Test conditions used in the acceptance criteria: "mobile" is a 360×740 viewport, "desktop" is 1280×800. The layout breakpoint between them is chosen by the architect and defined in one place.

## Tasks

Types: BE backend, FE frontend, TEST tests, DOC documentation. E2E criteria run against the real stack, with no fabricated API responses.

1. **Confirm the backend needs no change.**
   `T-1 | BE | P1 | Acceptance: no file under backend/ changes; "docker compose run --rm backend composer qa" passes with zero errors (it includes the integration and architecture tests); be-changes.md states that there is no backend change and reports each tool result in "## Static analysis" | deps: none | agent: be-implementer`
   Implements: NFR-14, NFR-7 (existing `SessionTest` stays passing).

2. **Add the dependencies:** a client-side router and the architect's component library (plus icons only if the design needs them).
   `T-2 | FE | P0 | Acceptance: package.json and package-lock.json list the new packages; install and "npm run build" succeed in Docker with no peer dependency override; the packages support React 19 and TypeScript strict; the built app requests no third-party origin (fonts and icons are system or bundled) | deps: none | agent: fe-implementer`
   Implements: FR-3, FR-8, NFR-11, NFR-16.

3. **Design tokens and themes.** Define colour, spacing, typography, radius and shadow tokens in one place in `src/shared/`, with light and dark values; replace the global styles in `app/styles.css`.
   `T-3 | FE | P0 | Acceptance: (static) colour, spacing, font, radius and shadow literals appear only in the token or theme definition; (e2e) with the colour scheme emulated as light and as dark, the page background and text colours differ between the two and match the theme; (e2e) localStorage and sessionStorage stay empty | deps: T-2 | agent: fe-implementer`
   Implements: FR-1, FR-2.

4. **Shared UI components** in `src/shared/`, built on the library: at least button, labelled text field, alert, loading indicator and menu or drawer, only as far as this feature uses them.
   `T-4 | FE | P0 | Acceptance: (static) sign-in, layout and dashboard use these components or the library primitives through them; src/shared imports nothing from features or app; no unused component exists; (e2e) each interactive component is operable by keyboard with visible focus in both themes | deps: T-3 | agent: fe-implementer`
   Implements: FR-3, NFR-2, NFR-12, NFR-13.

5. **Routing and route guards** (D-2), composed in `src/app/`.
   `T-5 | FE | P0 | Acceptance (e2e): signed out, opening "/" ends on "/login" and no protected content is rendered; signed in, opening "/login" ends on "/"; reload on "/" stays on the dashboard; browser back after sign-in does not show a usable sign-in form; back after sign-out shows no protected content; while GET /api/me is delayed by network throttling, a loading status is visible and the URL does not change; after the session cookie is removed, the next protected API call (sign-out) or a reload leads to "/login"; no token appears in storage, URL or document.cookie | deps: T-2, T-4 | agent: fe-implementer`
   Implements: FR-7, FR-8, FR-9, FR-10, FR-11, NFR-7, NFR-9, NFR-10.

6. **Session check error state** (D-6), in the `users` module (saga, reducer, types) and the route guard.
   `T-6 | FE | P1 | Acceptance (e2e): with the GET /api/me request blocked at the browser network layer, an announced error with "Try again" is shown, the URL stays the same and no protected content is rendered; after unblocking, "Try again" shows the page for that URL; a 401 still leads to "/login" with no error | deps: T-5 | agent: fe-implementer`
   Implements: FR-7, NFR-5, NFR-8, NFR-10.

7. **Redesigned sign-in page** with loading and error states (D-4).
   `T-7 | FE | P0 | Acceptance: (e2e) fields labelled "Email" and "Password" are required with autocomplete "email" and "current-password"; valid credentials lead to "/"; with a throttled network the submit button is disabled and a loading state is announced, and a second submit sends no second request; a wrong password shows role="alert" with "Invalid credentials.", sets no cookie, keeps "/login" and leaves the form usable; with the browser offline the network message of D-4 is shown and a retry works once online; (static) the status mapping covers 401, no response and other statuses; the password is not stored in Redux state or logged | deps: T-4, T-5 | agent: fe-implementer`
   Implements: FR-4, FR-5, FR-6, NFR-5, NFR-9, NFR-10.

8. **Application layout and navigation.** Destinations and their routes are declared in one place in `src/app/`; only Dashboard exists now.
   `T-8 | FE | P0 | Acceptance: (e2e) on desktop a sidebar navigation with "Dashboard" is visible and marked aria-current="page", with no menu button; on mobile the navigation is hidden behind a menu button with aria-expanded; it opens, closes by the button and by Escape with focus returned to the button, and closes after "Dashboard" is chosen (also when already on it); no Documents or Insights link exists; (static) adding a page needs only its page component and one declaration entry, and layout components name no specific destination | deps: T-5 | agent: fe-implementer`
   Implements: FR-13, FR-14, FR-15, FR-18, NFR-2.

9. **User menu and sign-out** (D-5), including a logout status and error in the `users` module.
   `T-9 | FE | P0 | Acceptance (e2e): the menu trigger exposes aria-expanded; the menu shows the email returned by GET /api/me; Escape closes it and returns focus to the trigger; "Sign out" sends POST /api/logout, removes the cookie and leads to "/login", also after a reload; while the request is pending the action cannot be sent twice; with the browser offline, "Sign out" shows the D-5 message as an alert, the user stays signed in and the cookie remains, and a retry once online signs out; the menu and sign-out are reachable on mobile and desktop | deps: T-4, T-8 | agent: fe-implementer`
   Implements: FR-11, FR-16, FR-17, NFR-2, NFR-5, NFR-8, NFR-10.

10. **Dashboard with a welcoming empty state.**
    `T-10 | FE | P0 | Acceptance (e2e): after sign-in "/" shows a level-1 heading and a welcome empty-state text; the main content contains no button or link that leads to a feature that does not exist | deps: T-8 | agent: fe-implementer`
    Implements: FR-19, NFR-10.

11. **Not-found view** (D-2).
    `T-11 | FE | P2 | Acceptance (e2e): an unknown URL, signed in and signed out, shows a "Page not found" level-1 heading and a link to "/", never a blank screen; the link ends on the dashboard when signed in and on "/login" when signed out | deps: T-5 | agent: fe-implementer`
    Implements: FR-12, FR-8.

12. **Page semantics:** titles (D-3), landmarks, headings, skip link, focus management and announcements.
    `T-12 | FE | P0 | Acceptance (e2e): each route sets its D-3 title; each page has a main landmark and exactly one level-1 heading; the layout has banner and navigation landmarks where they apply; the first Tab on the dashboard reaches a skip link that moves focus to main; after sign-in, sign-out and every route change focus is on the new page's heading; after the start-up check focus follows the same rule; loading messages use role="status" and errors role="alert" | deps: T-7, T-8, T-10, T-11 | agent: fe-implementer`
    Implements: NFR-3, NFR-4, NFR-5.

13. **Responsive behaviour.**
    `T-13 | FE | P0 | Acceptance (e2e): at 320, 360 and 1280 px, sign-in (with and without error), dashboard, open mobile menu, open user menu and not-found have scrollWidth not greater than clientWidth, and every control is reachable; with the shown email text replaced in the DOM by a 120-character address, the same holds and the address wraps or truncates with the full value available to assistive technology | deps: T-7, T-8, T-9, T-10, T-11 | agent: fe-implementer`
    Implements: NFR-6, FR-14.

14. **Update the existing end-to-end tests** for the new markup.
    `T-14 | TEST | P0 | Acceptance: every guarantee in frontend/e2e/users.spec.ts is still asserted (form accessibility, announced wrong password with no cookie, cookie flags, token unreadable by JavaScript, empty storage, reload keeps the session, sign-out ends it, 401 without a session); the specs pass | deps: T-7, T-9, T-12 | agent: fe-implementer`
    Implements: NFR-7, NFR-15.

15. **New end-to-end tests** in `frontend/e2e/<module>.spec.ts` for the criteria of T-3 to T-13.
    `T-15 | TEST | P0 | Acceptance: every e2e criterion above has a named test; mobile specs set the viewport themselves; slow and failing states come only from browser network conditions (throttling, offline, blocked request), with no fulfilled or fake API response; "docker compose -f docker-compose.e2e.yml run --rm --build e2e" passes | deps: T-5 to T-13 | agent: fe-implementer`
    Implements: FR-4 to FR-19, NFR-15.

16. **Accessibility checks in both themes.**
    `T-16 | TEST | P0 | Acceptance (e2e): axe with WCAG 2.0 and 2.1 A and AA tags reports no violation, in light and dark, for sign-in, sign-in error, loading, session-check error, dashboard, open mobile menu, open user menu, sign-out error and not-found; because axe does not measure 1.4.11, a test reads computed colours and asserts a contrast of at least 3:1 for field borders, focus indicators and meaningful icons against their background in both themes | deps: T-6, T-7, T-8, T-9, T-10, T-11 | agent: fe-implementer`
    Implements: NFR-1, NFR-2, FR-2.

17. **Code standards and static analysis.**
    `T-17 | FE | P0 | Acceptance: "docker compose run --rm frontend npm run qa" reports zero errors and warnings; no tool config or script is weakened and no suppression is added; module layout and dependency direction follow AGENTS.md; side effects are in sagas; no unused code or old global styles remain; fe-changes.md reports each tool result in "## Static analysis" | deps: T-2 to T-16 | agent: fe-implementer`
    Implements: NFR-11, NFR-12, NFR-13.

18. **Document the UI foundation** in `docs/features/app-shell/fe-changes.md`.
    `T-18 | DOC | P1 | Acceptance: fe-changes.md describes where tokens and themes live, which shared components exist, how to add a page with a navigation entry (the files to touch), the new dependencies and how to install them into the Docker node_modules volume | deps: T-17 | agent: fe-implementer`
    Implements: FR-1, FR-3, FR-18.

19. **Verify the whole feature** and keep the evidence.
    `T-19 | TEST | P0 | Acceptance: backend and frontend qa commands and the e2e suite pass; the e2e HTML report, JUnit XML and screenshots, and the backend JUnit XML, are in docs/features/app-shell/evidence/; the production smoke test passes (prod-smoke.txt), including "/" serving id="root"; the deep link "/login" returns the application from the production frontend; verification.md has a PASS line with evidence for every matrix ID | deps: T-1 to T-18 | agent: verifier`
    Implements: NFR-15, NFR-16, NFR-14.

Requirement coverage: FR-1 to FR-19 and NFR-1 to NFR-16 are each referenced by at least one task. No task is an extension beyond the research; D-1 to D-6 settle choices the research left open.

Standards and advanced rules mapped to tasks:

| Rule | Tasks |
|---|---|
| SOLID, DRY, KISS, YAGNI, clean code, strict TypeScript, module structure | T-4, T-8, T-17 |
| OWASP; cookie-only JWT; no state change on `GET`; no unsanitised HTML | T-5, T-7, T-9, T-14 |
| WCAG 2.1 AA | T-4, T-12, T-13, T-16 |
| Loading, error and empty states | T-5, T-6, T-7, T-9, T-10 |
| Structured errors shown with correct meaning | T-7, T-9 |
| Idempotent mutations (no duplicate sign-in or sign-out submit) | T-7, T-9 |
| Static analysis without weakening tools; e2e and integration testing only | T-1, T-15, T-17, T-19 |
| Backend rules (hexagonal/DDD, PSR, migrations, N+1, pagination, transactions, structured logging, domain invariants) | not triggered: no backend change (T-1) |
| Pagination, virtualization, debounced inputs | not applicable: no lists or search inputs |

## Execution sequence

1. **BE:** T-1 (be-implementer).
2. **BE review:** confirms there is no backend change and the tools pass.
3. **FE** (fe-implementer), in this order:
   1. T-2 → T-3 → T-4 (foundation)
   2. T-5 → T-6, T-7 (routing, session, sign-in)
   3. T-8 → T-9, T-10, T-11 (layout and pages)
   4. T-12 → T-13 (semantics and responsiveness)
   5. T-14, T-15, T-16 (tests, written alongside the tasks they prove)
   6. T-17 → T-18 (standards and documentation)
4. **FE review.**
5. **Security review:** session handling, route guards, sign-out failure, new dependencies.
6. **Quality gate.**
7. **Verify:** T-19.

The matrix and architecture stages, with human approval, come before step 1. The docs stage follows verification.

## Completion criteria

- T-1 to T-19 meet their acceptance criteria.
- Every FR and NFR has a matrix row of type `integration`, `e2e`, `architecture` or `static`, and a PASS line with evidence.
- Backend `composer qa` and frontend `npm run qa` pass with zero errors and warnings, with unchanged tool configs.
- The e2e suite and the production smoke test pass.
- No open critical or high finding in any review or gate.
- A signed-out user can sign in, use the dashboard and sign out with keyboard only, at 360px and desktop, in both themes.
- No Documents or Insights page, link or code exists.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| A 5xx sign-in or sign-out response cannot be produced from the browser against the real stack, and fabricating one is not allowed. | The no-response path is proven end to end (T-7, T-9). The matrix covers the other-status branch with a `static` row on the status mapping. |
| Forcing failures in tests could be read as faking our API. | Only browser network conditions are used (throttling, offline, blocked request); no response is invented. The matrix and architecture keep this limit, and the human sees it at approval. |
| The e2e stack has one short test email, and only `frontend/` and the docs folder are writable for the implementer. | The long-address check replaces the rendered text in the DOM (T-13). |
| Loading states are too brief to observe. | Browser network latency throttling (T-5, T-7). |
| axe does not check non-text contrast. | A separate computed-colour contrast test (T-16). |
| The component library does not fit `exactOptionalPropertyTypes`, `noUncheckedIndexedAccess`, file naming, size limits or jscpd. | The architect prefers a packaged library over one that copies source into the repository, and checks React 19 and strict TypeScript support (T-2). A rule that cannot be met goes to a human. |
| Light and dark token blocks are flagged as clones by jscpd. | Define each token once with both values or keep the theme definitions compact; the architect chooses the mechanism (T-3). |
| Route guards treat `checking` as signed out and lose deep links. | Guards wait for the session check result (T-5, T-6). |
| New packages are missing from the dev `node_modules` volume. | Install with `docker compose run --rm frontend npm install`, commit the lock file and document it (T-2, T-18). The e2e stack installs on start. |
| The redesign weakens existing session tests. | T-14 lists every guarantee that must remain. |
| Login has no rate limiting. This existing OWASP gap is outside the task, and the security review could rate it high and block the gate while no task covers it. | The human decides at architecture approval whether to keep it out of scope as a recorded follow-up or to widen the scope. Adding it would need a backend task, a 429 state on sign-in and tests that do not break parallel runs. |
| No Content-Security-Policy is set (existing gap). | Add no third-party origins and prefer a library that works under a strict policy (T-2). |
| An expired session is noticed only on the next API call or reload, because the shell makes no calls after loading. | Accepted: FR-11 is defined by sign-out and 401 responses; later features make API calls that trigger it. |
