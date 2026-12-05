# Handoff: app-shell, fe-implementer, 03

## 1. Project goal

Run the `fe` stage for feature `app-shell` (fix iteration 0). Deliver in `frontend/`: SCSS design system,
shared UI on react-aria-components (RAC), redesigned sign-in, routing with guards (react-router),
authenticated layout (sidebar desktop / modal drawer mobile, user menu with sign-out), dashboard empty
state, not-found page, Playwright e2e tests for every FE row of `correctness-matrix.md`, `npm run qa`
clean, then `docs/features/app-shell/fe-changes.md` (frontmatter `feature: app-shell`, `stage: fe`,
`status: DONE`; sections Summary, Changed files, Tests, Static analysis, Task coverage; plus the T-18
docs: tokens live in `src/shared/ui/styles/_tokens.scss` and are emitted as custom properties by
`_theme.scss` (`global.scss` imported once by `main.tsx`); list of shared components (handoff 02 §3);
how to add a page = page component in `src/app/pages/` + one `APP_PAGES` entry in
`src/app/navigation/appPages.ts`, no layout change; new deps react-aria-components, react-router,
lucide-react, dev sass-embedded, lightningcss, install command
`docker compose run --rm frontend npm install`; the `vite build` gzip size table: initial JS
<= 250 KB gzip, all CSS <= 10 KB gzip).

Sources: `architecture.md` lines 142-419 (already applied), `correctness-matrix.md` (FE rows),
`plan.md` T-2..T-18 (Task coverage). Handoffs 01 and 02 hold earlier details.

## 2. Current implementation state

All source code is written (handoff 02 + this session). E2E helpers, `users.spec.ts` and
`app.spec.ts` are written but never run. NOT done: three pending edits in `app.spec.ts` (§6),
`design-system.spec.ts`, a layout spec, any build/qa/e2e run, fe-changes.md.

**BLOCKER, unresolved:** `frontend/src/app/App.tsx` and `frontend/src/app/styles.css` must be deleted
(obsolete; App.tsx imports removed exports so `tsc`/`npm run build`/`npm run qa` fail; styles.css is
forbidden plain CSS). Host `rm` via Bash is DENIED in this session (don't-ask mode), and running `rm`
inside a docker container would bypass that denial, so it was NOT done. I asked the user to run
`rm frontend/src/app/App.tsx frontend/src/app/styles.css`; no answer yet. Check with Glob first.
If they still exist when everything else is done, write fe-changes.md with `status: BLOCKED`,
`escalate_to: human`, `blocked_reason` asking for the deletion. The e2e stack (Vite dev server) only
compiles imported modules, so e2e can run while the files exist.

## 3. Completed tasks

- UserMenu: `Signed in as{' '}` before the email span (done).
- `src/features/users/index.ts` rewritten: PUBLIC_PATHS, SessionGate, SignInPage, UserMenu,
  sessionCheckRequested, sessionEnded, usersReducer, usersSaga, selectSessionStatus, types
  SessionStatus/User/UsersState.
- `src/app/routing/paths.ts` (HOME_PATH '/', SIGN_IN_PATH '/login'), `routing/RequireSignedIn.tsx`,
  `routing/RequireSignedOut.tsx` (PublicShell + Outlet), `routing/AppRoutes.tsx` (BrowserRouter >
  SessionGate > Routes; `*` → PublicShell + NotFoundPage), `navigation/appPages.ts` (AppPage extends
  NavItem with `Page: ComponentType`; Dashboard/LayoutDashboard), `layout/AppLayout.tsx`
  (module-level function `renderNavigation(close?)`), `pages/DashboardPage.tsx` (EmptyState icon
  Receipt, title "Welcome to AI Expense", text "This is your dashboard. Your expenses and insights
  will appear here."), `pages/NotFoundPage.tsx` ("The page you are looking for does not exist." +
  TextLink "Go to the dashboard").
- `src/main.tsx`: imports `@/shared/ui/styles/global.scss` (last import) and renders `<AppRoutes/>`.
- `e2e/helpers.ts`: EMAIL, PASSWORD, SESSION_COOKIE, DESKTOP 1280×800, MOBILE 360×740, NARROW 320×740,
  heading(page,name) (h1), signInButton (exact "Sign in"), fillSignInForm(page, password?), signIn
  (via /login, waits for Dashboard h1), openUserMenu (clicks "Account", returns dialog "Account"),
  signOut, sessionCookie, storedItems, expectNoWcagViolations, countRequests(page, method, path) →
  getter, throttleNetwork(page) (CDP latency 2500ms) → restore fn, delaySessionCheck (page.route
  `**/api/me` + setTimeout + `route.continue()`, real answer), blockSessionCheck (route.abort
  'connectionfailed'), expectNoHorizontalScroll, expectVisibleFocus (outline of activeElement),
  resolvedToken(page, '--color-bg', 'color') probe, contrastRatio(rgbA, rgbB).
- `e2e/users.spec.ts` (rewritten, viewport DESKTOP): FR-4 (attrs + axe + title; Enter one POST +
  h1 focus; empty/malformed not sent), FR-5 throttled, FR-6 wrong password + retry, FR-6 offline +
  retry, NFR-9 redirect param, NFR-7 cookie/JS/URL/storage, reload keeps session, NFR-9 one origin,
  API 401, FR-16/FR-17/FR-11 desktop+mobile loop, FR-17 throttled double sign-out, NFR-8 offline
  sign-out (+ axe on sign-out error), FR-11 401 on sign-out, FR-11 reload after cookie cleared.
- `e2e/app.spec.ts`: FR-7 (delayed reload signed in, delayed signed-out visit, blocked check + Try
  again, 401 → /login no alert), FR-9 (MutationObserver `watchForProtectedContent`; back after
  sign-out), FR-10 (/login?redirect signed in; back right after sign-in), FR-8 deep links, back/forward,
  FR-12 signed in/out, NFR-3/NFR-4 titles+focus in those tests.

## 4. Changed files

Earlier handoffs: package.json, package-lock.json, index.html, vite.config.ts, eslint.config.js
(NO_CSS_IMPORTS only), everything under `src/shared/ui/`, `src/shared/api/apiFailure.ts`, all of
`src/features/users/` (types, redux/*, components/LoginForm(+scss), SignInPage, SessionGate,
UserMenu(+scss)). This session: `src/features/users/components/UserMenu.tsx`,
`src/features/users/index.ts`, `src/main.tsx`, new `src/app/routing/{paths.ts,AppRoutes.tsx,
RequireSignedIn.tsx,RequireSignedOut.tsx}`, `src/app/navigation/appPages.ts`,
`src/app/layout/AppLayout.tsx`, `src/app/pages/{DashboardPage.tsx,NotFoundPage.tsx}`, new
`e2e/helpers.ts`, `e2e/app.spec.ts`, rewritten `e2e/users.spec.ts`. To delete: `src/app/App.tsx`,
`src/app/styles.css`. `store.ts`, `rootSaga.ts` unchanged.

## 5. Important technical decisions

- Session-check delay uses `page.route(...).continue()` after a timeout (no fulfill, real server
  answer), because CDP throttling on a reload would slow every Vite dev module; explain in
  fe-changes.md. Sign-in/sign-out slowness uses CDP throttling after the page has loaded.
- `watchForProtectedContent` records in `document.documentElement.dataset` (not storage).
- e2e eslint overrides: max-lines-per-function, max-nested-callbacks, no-duplicate-string are off for
  `e2e/**`, but `max-lines` 300 still applies, so layout/responsive tests go in a new file.
- Mobile drawer: when open, the "Menu" trigger is aria-hidden behind the modal; query it with
  `getByRole('button', { name: 'Menu', includeHidden: true })` for aria-expanded="true".
- Active nav style: `[aria-current='page']` sets color to `--color-primary`; test compares the link's
  computed color with `resolvedToken(page, '--color-primary', 'color')`.

## 6. Known bugs

Pending edits in `e2e/app.spec.ts` (were blocked by the handoff, apply first):
1. In `watchForProtectedContent` replace the `sessionStorage.setItem(...)` with
   `document.documentElement.dataset['protectedContentSeen'] = 'yes';` and the returned getter with
   `page.evaluate(() => document.documentElement.dataset['protectedContentSeen'] === 'yes')`.
2. In test 'back right after sign-in shows no usable sign-in form' replace the two `getByLabel(...).fill`
   lines (one uses `process.env['E2E_USER_PASSWORD'] ?? ''`) with `await fillSignInForm(page);`.
3. Add `fillSignInForm` to the helpers import list in `app.spec.ts`.

Untested risks: RAC focus restore to the Menu trigger after closing the drawer; Chromium sequential
focus start point for the skip-link test (plan: set `document.body.tabIndex=-1`, focus body, remove
the attribute, then Tab); `force: true` click on a disabled RAC button; RAC native-validation focus on
first invalid field.

## 7. Next tasks

1. Apply §6 edits.
2. New `e2e/layout.spec.ts`: FR-13 desktop sidebar (nav "Main" visible, no "Menu" button), FR-14
   mobile menu (aria-expanded false→true→false; choosing Dashboard closes it, `/` stays), FR-15
   aria-current + primary colour in sidebar and drawer, FR-18 exactly one link "Dashboard", no
   Documents/Insights, FR-19 one h1 + welcome text, main has no button/link, NFR-2 keyboard journey
   (desktop + mobile: sign in by keyboard, open nav, open user menu, sign out, `expectVisibleFocus`
   on each), NFR-2 Escape closes drawer and user menu and returns focus to trigger, NFR-4 landmarks
   (one main, one h1, banner + navigation on layout) and skip link, NFR-6 no horizontal scroll at
   320/360/1280 (sign-in ±error, dashboard, open menu, open user menu, not-found), controls reachable
   at 320/360 incl. Sign out, 120-char email replaced in DOM (`getByText(EMAIL)` evaluate textContent),
   no scroll and text still in a11y tree.
3. New `e2e/design-system.spec.ts`: FR-1 body background/colour/font-family equal
   `resolvedToken('--color-bg','color')`, `--color-text`, `--font-family-sans` ('font-family') on
   sign-in and dashboard; FR-2 light vs dark (`page.emulateMedia({ colorScheme })`) differ and match,
   switching updates an open page, storage 0 after sign-in/navigation/scheme change; NFR-1 axe in light
   and dark for: sign-in, sign-in error, sign-in loading (throttle), session-check error, dashboard,
   open mobile menu, open user menu, sign-out error (offline), not-found (table of setups, loop over
   themes); NFR-1 1.4.11 contrast ≥ 3 for input border vs surface, focus outline colour vs bg, nav icon
   colour, both themes; FR-3 keyboard focus visible in both themes for fields, submit, menu button,
   user menu, Try again.
4. Check Glob for App.tsx/styles.css. If gone: `docker compose run --rm frontend npm run build` (copy
   gzip table), `npm run format`, `npm run lint:fix`, `npm run qa` until 0 (all via
   `docker compose run --rm frontend ...`).
5. `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, fix failures, then
   `docker compose -f docker-compose.e2e.yml down -v`.
6. Write `docs/features/app-shell/fe-changes.md` (DONE, or BLOCKED/human if the deletion is still
   missing).

## 8. Exact place where work was interrupted

Right after writing `e2e/app.spec.ts`; the three §6 edits to it were issued but not applied. Next
step: §7.1.
