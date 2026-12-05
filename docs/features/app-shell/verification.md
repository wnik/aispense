---
feature: app-shell
stage: verify
status: PASS
findings: { critical: 0, high: 0, medium: 4, low: 15 }
---

# Verification — app-shell

Everything below comes from suites and commands the verifier ran on 2026-12-05 on branch `feature/app-shell`. Each command was run on its own, and its exit code was read. The runs are split over two verifier sessions with a context handoff between them (`handoffs/HANDOFF-app-shell-verifier-01.md`). The second session checked the handoff against the evidence files and the code: they agree. The `prod-smoke.txt` and `prod-deep-link-login.txt` from an earlier session were stale, so they were produced again in this session.

## Test results

| Suite | Command | Exit | Result |
|---|---|---|---|
| Backend PHPUnit | `docker compose run --rm -v ./docs:/docs backend vendor/bin/phpunit --testdox --log-junit /docs/features/app-shell/evidence/backend-junit.xml` | 0 | 22 tests, 96 assertions, 0 failures, 0 skipped |
| Backend QA | `docker compose run --rm backend composer qa` | 0 | PSR-4 OK; PHP-CS-Fixer 0 files to fix; PHPStan no errors; PHPMD clean; Deptrac layers 0 and contexts 0 violations; phpcpd no clones; PHPUnit 22/22 ([backend-qa.txt](evidence/backend-qa.txt)) |
| Frontend QA | `docker compose run --rm frontend npm run qa` | 0 | Prettier clean; ESLint 0 errors and 0 warnings; tsc strict (3 configs) 0 errors; jscpd 0 clones ([frontend-qa.txt](evidence/frontend-qa.txt)) |
| E2E | `docker compose -f docker-compose.e2e.yml run --rm --build -e E2E_REPORT_DIR=/docs/features/app-shell/evidence/e2e e2e`, then `down -v` | 0 | 84 passed, 0 failed, 0 skipped (30.6 s) |
| Static checks | `docker compose run --rm -v ./docs:/docs frontend sh /docs/features/app-shell/evidence/static-checks.sh` | 0 | All checks clean ([static-checks.txt](evidence/static-checks.txt)) |
| Production smoke | `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build -e SMOKE_REPORT=/docs/features/app-shell/evidence/prod-smoke.txt smoke`, then `down -v` | 0 | 9/9 checks, "All production smoke checks passed." |
| Production deep link | `… run --rm --no-deps --entrypoint sh smoke -c "curl -sk -i https://localhost/login > …/prod-deep-link-login.txt"` (while the smoke stack was up) | 0 | `HTTP/2 200`, body has `<div id="root">` |
| Backend diff | `git diff main --stat -- backend/` | 0 | empty ([backend-diff.txt](evidence/backend-diff.txt)) |

**Counts per suite:** architecture 5/5 (BoundedContextsTest 2, TestStrategyTest 3), integration 17/17 (ApiErrorsTest 3, CreateUserCommandTest 5, DatabaseSchemaTest 2, SessionTest 7), e2e 84/84 (accessibility 20, app 13, design-system 10, keyboard 2, layout 11, responsive 11, users 17), production smoke 9/9, production deep link 1/1.

The first deep-link attempt (without `--no-deps`) stopped before it sent a request, because `run` started `smoke-setup` again and it failed: the smoke user already existed. This comes from re-running the setup step against a stack that is already up. It is not a product failure. With `--no-deps`, the request ran against the same stack.

## Evidence

Reports: [backend JUnit](evidence/backend-junit.xml) · [e2e HTML report](evidence/e2e/html/index.html) · [e2e JUnit](evidence/e2e/junit.xml) · [production smoke](evidence/prod-smoke.txt) · [production deep link](evidence/prod-deep-link-login.txt) · [static checks](evidence/static-checks.txt) · [backend QA](evidence/backend-qa.txt) · [frontend QA](evidence/frontend-qa.txt) · [backend diff](evidence/backend-diff.txt)

- FR-1 PASS — design-system.spec.ts › design system: tokens › sign-in and dashboard take background, text and font from the tokens — [screenshot](evidence/e2e/artifacts/design-system-design-syste-5f0c8-xt-and-font-from-the-tokens-chromium/test-finished-1.png); no colour, px/rem/em, font, radius or shadow literal outside `_tokens.scss` — [static checks](evidence/static-checks.txt); token location documented in `fe-changes.md:22`
- FR-2 PASS — design-system.spec.ts › design system: tokens › the theme follows the operating system, live, and nothing is stored — [screenshot](evidence/e2e/artifacts/design-system-design-syste-1bf29--live-and-nothing-is-stored-chromium/test-finished-1.png); accessibility.spec.ts light and dark theme, 10 states each, 20/20 — [e2e report](evidence/e2e/html/index.html)
- FR-3 PASS — design-system.spec.ts › light/dark theme › fields and buttons are operated by keyboard with visible focus — [screenshot](evidence/e2e/artifacts/design-system-design-syste-17483-keyboard-with-visible-focus-chromium/test-finished-1.png); shared imports, dependency direction and an importer for every shared component — [static checks](evidence/static-checks.txt); components and install command in `fe-changes.md:47`
- FR-4 PASS — users.spec.ts › users: sign-in › the sign-in form has labelled, required fields and meets WCAG 2.1 AA — [screenshot](evidence/e2e/artifacts/users-users-sign-in-the-si-9e997-ields-and-meets-WCAG-2-1-AA-chromium/test-finished-1.png); › Enter signs in with one request and lands on the dashboard — [screenshot](evidence/e2e/artifacts/users-users-sign-in-Enter--e3ba2--and-lands-on-the-dashboard-chromium/test-finished-1.png); › empty or malformed input is not sent — [screenshot](evidence/e2e/artifacts/users-users-sign-in-empty-or-malformed-input-is-not-sent-chromium/test-finished-1.png); `SessionTest::signingInSetsAnHttpOnlySecureStrictCookieAndReturnsNoToken` — [backend JUnit](evidence/backend-junit.xml)
- FR-5 PASS — users.spec.ts › users: sign-in › while signing in the button is disabled, progress is announced and repeats are ignored — [screenshot](evidence/e2e/artifacts/users-users-sign-in-while--3e214-ced-and-repeats-are-ignored-chromium/test-finished-1.png)
- FR-6 PASS — users.spec.ts › a wrong password is announced, sets no session and can be corrected — [screenshot](evidence/e2e/artifacts/users-users-sign-in-a-wron-881db-ession-and-can-be-corrected-chromium/test-finished-1.png); › an unreachable server is announced and a retry works once back online — [screenshot](evidence/e2e/artifacts/users-users-sign-in-an-unr-e8ef5-etry-works-once-back-online-chromium/test-finished-1.png); three-branch error mapping, no `statusText` — [static checks](evidence/static-checks.txt); `SessionTest::aWrongPasswordIsRejectedWithoutACookie`, `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails` — [backend JUnit](evidence/backend-junit.xml)
- FR-7 PASS — app.spec.ts › app: session check › a reload waits for the session check without leaving the URL — [screenshot](evidence/e2e/artifacts/app-app-session-check-a-re-5d9ff-eck-without-leaving-the-URL-chromium/test-finished-1.png); › a signed-out visit waits for the session check, then goes to sign-in — [screenshot](evidence/e2e/artifacts/app-app-session-check-a-si-ca7f2--check-then-goes-to-sign-in-chromium/test-finished-1.png); › a failed session check offers a retry instead of signing out — [screenshot](evidence/e2e/artifacts/app-app-session-check-a-fa-db7f9-etry-instead-of-signing-out-chromium/test-finished-1.png); › without a session the check ends on sign-in, with no error — [screenshot](evidence/e2e/artifacts/app-app-session-check-with-5f292-ds-on-sign-in-with-no-error-chromium/test-finished-1.png)
- FR-8 PASS — app.spec.ts › app: URLs and history › a deep link to sign-in works signed out — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-a-4f279-to-sign-in-works-signed-out-chromium/test-finished-1.png); › a deep link and a reload of the dashboard keep the URL — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-a-590d8--the-dashboard-keep-the-URL-chromium/test-finished-1.png); › back and forward show the matching page, title and focus — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-b-f0143-tching-page-title-and-focus-chromium/test-finished-1.png)
- FR-9 PASS — app.spec.ts › app: guards › signed out, the dashboard is never rendered — [screenshot](evidence/e2e/artifacts/app-app-guards-signed-out-the-dashboard-is-never-rendered-chromium/test-finished-1.png); › after sign-out, back shows no protected content — [screenshot](evidence/e2e/artifacts/app-app-guards-after-sign--65208--shows-no-protected-content-chromium/test-finished-1.png); `SessionTest::withoutACookieTheApiAnswers401` — [backend JUnit](evidence/backend-junit.xml)
- FR-10 PASS — app.spec.ts › app: guards › signed in, the sign-in page sends to the dashboard — [screenshot](evidence/e2e/artifacts/app-app-guards-signed-in-t-d1ef1-page-sends-to-the-dashboard-chromium/test-finished-1.png); › back right after sign-in shows no usable sign-in form — [screenshot](evidence/e2e/artifacts/app-app-guards-back-right--7c28a-hows-no-usable-sign-in-form-chromium/test-finished-1.png); users.spec.ts › a redirect parameter never leaves the app — [screenshot](evidence/e2e/artifacts/users-users-sign-in-a-redi-44abe-ameter-never-leaves-the-app-chromium/test-finished-1.png)
- FR-11 PASS — users.spec.ts › users: user menu and sign-out › the user menu shows the user and signs out (desktop) — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--1a95f-user-and-signs-out-desktop--chromium/test-finished-1.png); › signing out after the session ended elsewhere leads to sign-in without an error — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--3cb48-to-sign-in-without-an-error-chromium/test-finished-1.png); › a reload after the session ended leads to sign-in — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--8a546-sion-ended-leads-to-sign-in-chromium/test-finished-1.png)
- FR-12 PASS — app.spec.ts › app: URLs and history › an unknown URL signed in shows not-found with a link to the dashboard — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-a-83019-ith-a-link-to-the-dashboard-chromium/test-finished-1.png); › an unknown URL signed out shows not-found, and its link ends on sign-in — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-a-f912a-nd-its-link-ends-on-sign-in-chromium/test-finished-1.png)
- FR-13 PASS — layout.spec.ts › layout: desktop › the navigation is a sidebar beside the main content, without a menu button — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--1dff0-ntent-without-a-menu-button-chromium/test-finished-1.png)
- FR-14 PASS — layout.spec.ts › layout: mobile › the navigation is behind a menu button that opens and closes it — [screenshot](evidence/e2e/artifacts/layout-layout-mobile-the-n-6b5fb-on-that-opens-and-closes-it-chromium/test-finished-1.png); › choosing the current page closes the menu and keeps the dashboard — [screenshot](evidence/e2e/artifacts/layout-layout-mobile-choos-4e515-enu-and-keeps-the-dashboard-chromium/test-finished-1.png)
- FR-15 PASS — layout.spec.ts › layout: desktop › the sidebar marks the current page and links only to the dashboard — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--0edd7-links-only-to-the-dashboard-chromium/test-finished-1.png); layout: mobile › the menu marks the current page and links only to the dashboard — [screenshot](evidence/e2e/artifacts/layout-layout-mobile-the-m-b97e5-links-only-to-the-dashboard-chromium/test-finished-1.png)
- FR-16 PASS — users.spec.ts › the user menu shows the user and signs out (desktop) — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--1a95f-user-and-signs-out-desktop--chromium/test-finished-1.png); › (mobile) — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--94a70--user-and-signs-out-mobile--chromium/test-finished-1.png); `SessionTest::theCookieIdentifiesTheSignedInUser` — [backend JUnit](evidence/backend-junit.xml)
- FR-17 PASS — users.spec.ts › the user menu shows the user and signs out (mobile) — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--94a70--user-and-signs-out-mobile--chromium/test-finished-1.png); › signing out twice while pending sends one request and announces progress — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--c438d-uest-and-announces-progress-chromium/test-finished-1.png); `SessionTest::loggingOutExpiresTheCookieAndEndsTheSession` — [backend JUnit](evidence/backend-junit.xml)
- FR-18 PASS — layout.spec.ts › the sidebar marks the current page and links only to the dashboard — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--0edd7-links-only-to-the-dashboard-chromium/test-finished-1.png); `APP_PAGES` is the single declaration and layout components name no destination — [static checks](evidence/static-checks.txt); how to add a page is in `fe-changes.md:46`
- FR-19 PASS — layout.spec.ts › layout: desktop › the dashboard welcomes the user and offers no action yet — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--8eeef-er-and-offers-no-action-yet-chromium/test-finished-1.png)
- NFR-1 PASS — accessibility.spec.ts, light and dark theme, 10 states each (20/20), e.g. › dark theme › dashboard meets WCAG 2.1 AA — [screenshot](evidence/e2e/artifacts/accessibility-accessibilit-4bd2e-dashboard-meets-WCAG-2-1-AA-chromium/test-finished-1.png); design-system.spec.ts › field borders and the focus indicator have 3:1 contrast — [screenshot](evidence/e2e/artifacts/design-system-design-syste-c00b8-indicator-have-3-1-contrast-chromium/test-finished-1.png); › navigation icons have 3:1 contrast — [screenshot](evidence/e2e/artifacts/design-system-design-syste-864e5-ion-icons-have-3-1-contrast-chromium/test-finished-1.png)
- NFR-2 PASS — keyboard.spec.ts › desktop › a keyboard user signs in, navigates, opens the user menu and signs out — [screenshot](evidence/e2e/artifacts/keyboard-keyboard-desktop--8a287-the-user-menu-and-signs-out-chromium/test-finished-1.png); › mobile — [screenshot](evidence/e2e/artifacts/keyboard-keyboard-mobile-a-3bbff-the-user-menu-and-signs-out-chromium/test-finished-1.png); layout.spec.ts › Escape closes the user menu and returns focus to its button — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-Esca-d5c9d-returns-focus-to-its-button-chromium/test-finished-1.png); › Escape closes the menu and returns focus to the menu button — [screenshot](evidence/e2e/artifacts/layout-layout-mobile-Escap-a624d-ns-focus-to-the-menu-button-chromium/test-finished-1.png)
- NFR-3 PASS — app.spec.ts › back and forward show the matching page, title and focus — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-b-f0143-tching-page-title-and-focus-chromium/test-finished-1.png); keyboard.spec.ts (focus after sign-in and sign-out) — [screenshot](evidence/e2e/artifacts/keyboard-keyboard-desktop--8a287-the-user-menu-and-signs-out-chromium/test-finished-1.png)
- NFR-4 PASS — layout.spec.ts › every page has one main and one level-1 heading; the layout adds banner and navigation — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-ever-67fb4--adds-banner-and-navigation-chromium/test-finished-1.png); › the skip link is the first stop and moves focus to main — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--a5c5d-top-and-moves-focus-to-main-chromium/test-finished-1.png); titles in app.spec.ts › back and forward show the matching page, title and focus — [screenshot](evidence/e2e/artifacts/app-app-URLs-and-history-b-f0143-tching-page-title-and-focus-chromium/test-finished-1.png)
- NFR-5 PASS — users.spec.ts › while signing in … progress is announced — [screenshot](evidence/e2e/artifacts/users-users-sign-in-while--3e214-ced-and-repeats-are-ignored-chromium/test-finished-1.png); › a failed sign-out keeps the user signed in, and a retry signs out — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--7df11-ed-in-and-a-retry-signs-out-chromium/test-finished-1.png); app.spec.ts › a failed session check offers a retry instead of signing out — [screenshot](evidence/e2e/artifacts/app-app-session-check-a-fa-db7f9-etry-instead-of-signing-out-chromium/test-finished-1.png)
- NFR-6 PASS — responsive.spec.ts at 320, 360 and 1280px (9 tests), e.g. › 320px › the dashboard and its menus fit the width, and sign-out works — [screenshot](evidence/e2e/artifacts/responsive-responsive-320p-0a4ae-he-width-and-sign-out-works-chromium/test-finished-1.png); › long email at 320px › a 120-character email wraps and stays in the accessibility tree — [screenshot](evidence/e2e/artifacts/responsive-responsive-long-3dbed-s-in-the-accessibility-tree-chromium/test-finished-1.png)
- NFR-7 PASS — users.spec.ts › users: session cookie › the token stays in an HttpOnly cookie, out of JavaScript, URL and storage — [screenshot](evidence/e2e/artifacts/users-users-session-cookie-0803c--JavaScript-URL-and-storage-chromium/test-finished-1.png); `SessionTest::aTokenInTheAuthorizationHeaderIsIgnored`, `SessionTest::logoutRequiresPost` — [backend JUnit](evidence/backend-junit.xml); cookie flags confirmed on the production stack too — [prod smoke](evidence/prod-smoke.txt)
- NFR-8 PASS — users.spec.ts › a failed sign-out keeps the user signed in, and a retry signs out — [screenshot](evidence/e2e/artifacts/users-users-user-menu-and--7df11-ed-in-and-a-retry-signs-out-chromium/test-finished-1.png); sign-out ends only on success or 401 (`sagas.ts:69-80`) — [static checks](evidence/static-checks.txt)
- NFR-9 PASS — users.spec.ts › a redirect parameter never leaves the app — [screenshot](evidence/e2e/artifacts/users-users-sign-in-a-redi-44abe-ameter-never-leaves-the-app-chromium/test-finished-1.png); › every request goes to the app origin — [screenshot](evidence/e2e/artifacts/users-users-session-cookie-4815e-uest-goes-to-the-app-origin-chromium/test-finished-1.png); no dangerous HTML, console, storage, secret or stored password, `react/no-danger` and `no-console` set to error — [static checks](evidence/static-checks.txt); `ApiErrorsTest::aServerErrorIs500JsonWithoutDetails` — [backend JUnit](evidence/backend-junit.xml)
- NFR-10 PASS — loading and error states of the three flows, in the FR-5, FR-6, FR-7, FR-17 and NFR-8 tests above, e.g. app.spec.ts › a failed session check offers a retry instead of signing out — [screenshot](evidence/e2e/artifacts/app-app-session-check-a-fa-db7f9-etry-instead-of-signing-out-chromium/test-finished-1.png); empty state in layout.spec.ts › the dashboard welcomes the user and offers no action yet — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--8eeef-er-and-offers-no-action-yet-chromium/test-finished-1.png)
- NFR-11 PASS — `npm run qa` exit 0 — [frontend QA](evidence/frontend-qa.txt); no suppressions, `npm ci --dry-run` and `npm run build` succeed with no overrides — [static checks](evidence/static-checks.txt)
- NFR-12 PASS — ESLint module and file naming rules pass — [frontend QA](evidence/frontend-qa.txt); kebab-case folders, PascalCase `.tsx`, camelCase `.ts`, `shared` imports nothing from `features` or `app` — [static checks](evidence/static-checks.txt)
- NFR-13 PASS — jscpd 0 clones, complexity and size limits pass — [frontend QA](evidence/frontend-qa.txt); HTTP only in `api.ts`, `shared/api` and the `main.tsx` composition root, old global styles removed — [static checks](evidence/static-checks.txt)
- NFR-14 PASS — `git diff main --stat -- backend/` is empty — [backend diff](evidence/backend-diff.txt); BoundedContextsTest and TestStrategyTest pass, `composer qa` exit 0 — [backend QA](evidence/backend-qa.txt), [backend JUnit](evidence/backend-junit.xml)
- NFR-15 PASS — users.spec.ts 17/17, e.g. › the session survives a reload — [screenshot](evidence/e2e/artifacts/users-users-session-cookie-the-session-survives-a-reload-chromium/test-finished-1.png) and › the API refuses requests without a session ([e2e JUnit](evidence/e2e/junit.xml)); no `*.test.*`/`*.spec.*` in `src`, no `route.fulfill`/`routeFromHAR` — [static checks](evidence/static-checks.txt); HTML report, JUnit, screenshots and backend JUnit are in `evidence/`
- NFR-16 PASS — production smoke test › GET / serves the app over HTTPS (200), which asserts `id="root"` (`smoke/prod-smoke.sh:36`), ends "All production smoke checks passed." — [prod smoke](evidence/prod-smoke.txt); `curl -sk -i https://localhost/login` from the `smoke` service: `HTTP/2 200` with `<div id="root">` — [deep link](evidence/prod-deep-link-login.txt)

## Code review

The verifier re-read the code changed against `main` (`frontend/src`, `frontend/e2e`, the configuration) and the earlier gate reports. It found nothing at critical or high severity. The static analysis (both QA runs) and the static checks are clean. The architecture rules hold: `app → features → shared`, a single `APP_PAGES` declaration, side effects only in sagas and API modules, and no suppressions. The backend is unchanged.

The findings from the quality gate are still open. The verifier checked each one again and agrees with its rating:

- [medium] backend/config/packages/security.yaml:18 — no login throttling (OWASP A07). This gap existed before and is out of scope with human approval (plan.md risks, ADR-11). Add it in a follow-up feature.
- [medium] frontend/nginx.conf:10 — no CSP, HSTS, nosniff or Referrer-Policy headers (OWASP A05). Same approved scope decision. Add them before document-upload.
- [medium] docs/features/app-shell/fe-changes.md:14 and :84 — say that a `redirect` parameter is honoured, but the code reads none (`RequireSignedOut.tsx`). Correct the document.
- [medium] frontend/src/features/users/redux/sagas.ts:66 — `logoutSaga` does not cancel `loadCurrentUser`. A late `/api/me` answer could set `signedIn` again after sign-out. Found by reading the code and not reproduced. The API still refuses the ended session, so no data is exposed. Race the profile load against `sessionEnded`.
- [low] frontend/src/features/users/redux/sagas.ts:39/52 — one repeated composed statement. The two sagas handle errors differently on purpose, so this is not duplicated business logic.
- [low] frontend/src/app/store.ts:14 — Redux devTools stay enabled in production.
- [low] frontend/src/features/users/components/SessionGate.tsx:37 — `sessionError ?? ''` allows an empty alert.
- [low] frontend/src/features/users/components/UserMenu.tsx:23 — "Signed in as" can render with no email.
- [low] frontend/src/shared/ui/card/Card.tsx:11 — renders a `div`, but `architecture.md` specifies a `section`.
- [low] frontend/src/shared/ui/brand/Brand.tsx:3 — `APP_NAME` is imported from the `page` component folder.
- [low] docs/features/app-shell/fe-changes.md:24 and :33 — the `@use` alias and the Button pending state are described wrongly.
- [low] docs/features/app-shell/architecture.md:466 — names react-router 7, but 8.5 is installed.
- [low] frontend/e2e/users.spec.ts:86 — the FR-5 test presses Enter again but does not attempt a second click. It does assert that the button is disabled.
- [low] frontend/e2e/app.spec.ts:51 — the signed-out session-check test does not assert that the dashboard is absent during the check.
- [low] frontend/e2e/layout.spec.ts:143 — there is no assertion of focus after choosing a destination in the drawer. There is only one destination for now.
- [low] frontend/e2e/responsive.spec.ts:20 — `isDrawn` skips controls with a collapsed box.
- [low] frontend/e2e/helpers.ts:134 — the session check is delayed with `route.continue`, but the matrix row says "throttling". No response is faked.
- [low] frontend/src/shared/ui/loading-status/LoadingStatus.tsx:12 — the live region is inserted together with its text (ARIA22 robustness). The role is present.
- [low] frontend/src/shared/ui/app-shell/MenuDrawer.tsx:25 — an open drawer is not closed when the window widens past the breakpoint.

Totals: 0 critical, 0 high, 4 medium, 15 low.

## Matrix coverage

| ID | Rows | Tests (type) | Result |
|---|---|---|---|
| FR-1 | 3 | design-system.spec tokens (e2e); static-checks FR-1; fe-changes.md:22 (static) | PASS |
| FR-2 | 3 | design-system.spec theme/storage (e2e); accessibility.spec light+dark (e2e) | PASS |
| FR-3 | 3 | design-system.spec keyboard/focus (e2e); static-checks FR-3; fe-changes.md:47 (static) | PASS |
| FR-4 | 4 | users.spec sign-in ×3 (e2e); SessionTest signing in (integration) | PASS |
| FR-5 | 1 | users.spec while signing in (e2e) | PASS |
| FR-6 | 5 | users.spec wrong password, unreachable (e2e); sagas mapping (static); SessionTest, ApiErrorsTest (integration) | PASS |
| FR-7 | 3 | app.spec session check ×4 (e2e) | PASS |
| FR-8 | 2 | app.spec URLs and history ×3 (e2e) | PASS |
| FR-9 | 3 | app.spec guards ×2 (e2e); SessionTest without a cookie (integration) | PASS |
| FR-10 | 2 | app.spec guards ×2, users.spec redirect (e2e) | PASS |
| FR-11 | 3 | users.spec sign-out, ended session ×2 (e2e) | PASS |
| FR-12 | 2 | app.spec unknown URL ×2 (e2e) | PASS |
| FR-13 | 1 | layout.spec desktop sidebar (e2e) | PASS |
| FR-14 | 2 | layout.spec mobile menu ×2 (e2e) | PASS |
| FR-15 | 1 | layout.spec current page desktop + mobile (e2e) | PASS |
| FR-16 | 2 | users.spec user menu desktop + mobile (e2e); SessionTest identifies user (integration) | PASS |
| FR-17 | 3 | users.spec sign-out desktop/mobile, twice while pending (e2e); SessionTest logout (integration) | PASS |
| FR-18 | 3 | static-checks FR-18, fe-changes.md:46 (static); layout.spec links only to dashboard (e2e) | PASS |
| FR-19 | 2 | layout.spec dashboard welcomes, no action (e2e) | PASS |
| NFR-1 | 2 | accessibility.spec 20/20; design-system.spec contrast ×4 (e2e) | PASS |
| NFR-2 | 2 | keyboard.spec ×2; layout.spec Escape ×2 (e2e) | PASS |
| NFR-3 | 1 | app.spec back/forward focus; keyboard.spec (e2e) | PASS |
| NFR-4 | 3 | app.spec titles; layout.spec landmarks ×2, skip link (e2e) | PASS |
| NFR-5 | 1 | users.spec, app.spec loading/alert tests (e2e) | PASS |
| NFR-6 | 3 | responsive.spec 11/11 (e2e) | PASS |
| NFR-7 | 3 | users.spec session cookie (e2e); SessionTest token header, logout POST (integration) | PASS |
| NFR-8 | 2 | users.spec failed sign-out (e2e); sagas.ts:69-80 (static) | PASS |
| NFR-9 | 4 | static-checks NFR-9 (static); users.spec redirect, app origin (e2e); ApiErrorsTest log (integration) | PASS |
| NFR-10 | 2 | loading/error tests of the three flows; dashboard empty state (e2e) | PASS |
| NFR-11 | 2 | frontend QA; static-checks install/build (static) | PASS |
| NFR-12 | 1 | frontend QA; static-checks naming/direction (static) | PASS |
| NFR-13 | 1 | frontend QA jscpd/limits; static-checks side effects (static) | PASS |
| NFR-14 | 2 | backend-diff.txt (static); BoundedContextsTest, TestStrategyTest (architecture) | PASS |
| NFR-15 | 2 | users.spec 17/17 (e2e); static-checks NFR-15 (static) | PASS |
| NFR-16 | 2 | prod smoke 9/9; production deep link `/login` 200 + `id="root"` (integration) | PASS |

35/35 requirements pass, 0 fail.

## Regressions

None. All 22 existing backend tests pass, and the backend is unchanged against `main`. The guarantees of the existing `users.spec.ts` still hold, and it passes 17/17. The production smoke test passes 9/9.

## Decision

**PASS.** Every matrix requirement has a passing test that the verifier ran against the running application. All suites and both QA runs exit 0. The production images build, migrate, serve the app and the `/login` deep link, and handle sign-in, the session cookie, `/api/me`, errors and logout. There are 0 critical and 0 high findings. The 4 medium and 15 low findings stay open as follow-ups: the login throttling and nginx security headers before document-upload, the `logoutSaga` race, and the documentation corrections. They do not block closing the feature.

## Iteration log

- Iteration 0 (first implementation): no gate sent work back to an implementer, so there were no fix iterations. Before the verify stage, the fe stage ran three times (INVALID, then BLOCKED, then DONE) within iteration 0. After that, BE review, FE review, security and the quality gate all passed.
- Verify, run 1: BLOCKED (escalated to a human). Docker commands were denied because they were chained with `echo`/`$PWD`. The human answered: run each command on its own.
- Verify, runs 2–4: INVALID. The sessions ended without a valid artifact.
- Verify, current run (two sessions with a context handoff): all suites, the QA runs, the static checks and the production smoke test ran and passed. Nothing still fails.
