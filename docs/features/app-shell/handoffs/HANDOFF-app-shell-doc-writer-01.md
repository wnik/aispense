# Handoff: app-shell, doc-writer, 01

## 1. Project goal

Run the `docs` stage of feature `app-shell` (UI foundation for aispense: SCSS design system with light and dark themes, redesigned sign-in, authenticated layout, routing with guards, dashboard empty state). Write only `docs/features/app-shell/implementation.md`: as-built documentation, every claim backed by a file, artifact or test reference. Do not change code or other artifacts. Do not use git to change state.

Required frontmatter:

```yaml
---
feature: app-shell
stage: docs
status: DONE | BLOCKED
---
```

(`escalate_to: human` and `blocked_reason` only when BLOCKED.) Level-2 sections: `## Summary`, `## Architecture as-built` (include differences from `architecture.md`), `## Setup and usage` (with request and response examples), `## Decisions` (link the ADRs in `architecture.md`, plus decisions made during implementation), `## Known limitations`. No placeholder words outside code blocks.

## 2. Current implementation state

All reading and checking is finished. `implementation.md` is **not written yet**. Verification is PASS (0 critical, 0 high, 4 medium, 15 low). I found no contradiction that prevents documenting the code, so the status should be `DONE`: the code wins, and the known wrong statements in other artifacts are listed as such.

## 3. Completed tasks

Read: `architecture.md`, `verification.md`, `fe-changes.md`, `be-changes.md`, `progress.md`, `quality-gate.md`, `security-review.md`, `code-review-fe.md`, both `questions-answered-*.md`, `correctness-matrix.md` (from line 104), `plan.md` (grep), `README.md`, and the main code files. No need to re-read them; the facts are below.

## 4. Changed files

Only this handoff file.

## 5. Important technical decisions (facts for implementation.md)

### Summary facts
- Frontend only. `git diff main -- backend/` is empty (`evidence/backend-diff.txt`).
- Evidence: backend 22 tests / 96 assertions; e2e 84/84; prod smoke 9/9; `/login` deep link 200; both QA commands exit 0; 35/35 requirements pass (`verification.md`). Evidence folder: `docs/features/app-shell/evidence/`.
- 0 fix iterations (`verification.md` Iteration log).

### Code as built (paths under `frontend/src/`)
- `main.tsx`: createAppStore, `connectSession({onUnauthorized: dispatch sessionEnded, publicPaths: PUBLIC_PATHS})`, dispatch `sessionCheckRequested`, imports `shared/ui/styles/global.scss`, renders `AppRoutes`.
- `app/routing/AppRoutes.tsx`: BrowserRouter > SessionGate > Routes: RequireSignedOut (`/login` SignInPage); RequireSignedIn > AppLayout > one Route per APP_PAGES; `*` PublicShell + NotFoundPage (signed in or out). `paths.ts` holds the paths.
- `RequireSignedIn.tsx`: signedIn -> Outlet, else Navigate `/login` replace. `RequireSignedOut.tsx`: signedOut -> PublicShell + Outlet, else Navigate `/` replace. **No query parameter is read.**
- `app/navigation/appPages.ts`: `AppPage extends NavItem { Page }`; only entry: `/`, "Dashboard", LayoutDashboard icon, DashboardPage.
- `app/layout/AppLayout.tsx`: AppShell with `renderNavigation(close)` -> NavList(APP_PAGES, onNavigate=close), account=UserMenu.
- `app/pages/DashboardPage.tsx`: title "Dashboard", EmptyState (Receipt icon) "Welcome to aispense" / "This is your dashboard. Your expenses and insights will appear here.", no action.
- `app/pages/NotFoundPage.tsx`: "Page not found", TextLink "Go to the dashboard" to `/`.
- `features/users/index.ts` exports: PUBLIC_PATHS, SessionGate, SignInPage, UserMenu, sessionCheckRequested, sessionEnded, usersReducer, usersSaga, selectSessionStatus, types SessionStatus, User, UsersState.
- `types.ts`: SessionStatus `checking|checkFailed|signedIn|signedOut`; LoginStatus and LogoutStatus `idle|loading|failed`; error fields sessionError, loginError, logoutError. `reducer.ts`: initial status `checking`; `sessionEnded` resets to signed out.
- `redux/sagas.ts`: takeLatest session check; takeLeading login and logout. Messages: "Invalid credentials." (401: server message, this as fallback); "Cannot reach the server. Check your connection and try again."; "Something went wrong on our side. Please try again."; "We couldn't check your session. Check your connection and try again."; "Sign-out failed. You are still signed in. Try again.". Login success puts `loginSucceeded({email})` then loads `/api/me` (failure ignored). Logout ends session only on success or 401 (lines 69-80).
- `api.ts`: LOGIN_PATH `/login_check`, LOGOUT_PATH `/logout`, ME_PATH `/me`; PUBLIC_PATHS = login, logout. `shared/api/client.ts`: axios baseURL `/api`; 401 on non-public path -> onUnauthorized.
- `shared/api/apiFailure.ts`: `toApiFailure` -> kinds `unauthorized | unreachable | server` + serverMessage (non-axios error = server).
- Components: `LoginForm` (email, password required; submit disabled with "Signing in…" + LoadingStatus; Alert for error), `SignInPage`, `SessionGate` ("Checking your session…"; checkFailed: Page "Connection problem", Card, Alert with "Try again"), `UserMenu` (PopoverDialog trigger "Account", "Signed in as <email>", "Sign out", "Signing out…", Alert).
- `shared/ui/`: alert, app-shell (AppShell, MenuDrawer), brand, button (RAC Button; variants primary/secondary/ghost; only isDisabled, no pending state), card, empty-state, loading-status, nav-list, page (Page sets title `<title> – aispense` and focuses h1; appName.ts), popover-dialog, public-shell, skip-link (SkipLink, mainContentId.ts), styles, text-field, text-link (wraps **react-router `Link`**, not a RAC link).
- AppShell: SkipLink, banner (MenuDrawer, Brand, account), sidebar = navigation(), main with MAIN_CONTENT_ID. MenuDrawer: "Menu" button, RAC modal, dialog "Menu", "Close" button; hidden from `md` (48rem).
- Styles: `_tokens.scss` maps: colors (light/dark pairs; also border-subtle, surface-raised, danger-surface, overlay, shadow), space 1-8, font-families (system stack), font-sizes, font-weights, line-heights, radii, shadows, border-widths, focus, icon-sizes, durations, layout (sidebar-width, content-max, form-max, popover-max, control-min-height 2.75rem), opacities, layers. `_theme.scss` emits `--<group>-<name>` on :root, colours via `light-dark()`, `color-scheme: light dark`. Modules use `@use '@/shared/ui/styles' as ds;`, `ds.token(group, name)`, `ds.media-up(md)`; classes read via `cssClass(styles, name)`. `_index.scss` forwards tokens, breakpoints, functions, mixins.
- `index.html`: color-scheme meta, title "aispense".
- `vite.config.ts`: CSS module names (hashed in build), cssCodeSplit, cssMinify lightningcss, cssTarget chrome123/edge123/firefox120/safari17.5, `@` alias, `/api` proxy to backend:8000, HTTPS if DEV_TLS_DIR.
- Config: `.jscpd.json` format includes scss; `eslint.config.js` NO_CSS_IMPORTS added.
- package.json versions: react-router ^8.5.3, react-aria-components ^1.23.0, lucide-react ^1.88.0, sass-embedded ^1.108.2, lightningcss ^1.33.0, vite ^7.
- Bundle (`fe-changes.md`): CSS 10.79 kB (2.47 gzip), JS 481.12 kB (159.97 gzip); budgets 10 KB CSS gzip, 250 KB JS gzip.

### API examples (unchanged backend; tests in `backend/tests/Integration/Identity/SessionTest.php`)
- `POST /api/login_check` `{"email":"you@example.com","password":"your-password"}` -> 204 empty, `Set-Cookie: __Host-jwt=<token>; Path=/; Secure; HttpOnly; SameSite=Strict`, max age 3600 (`lexik_jwt_authentication.yaml` token_ttl). Wrong password -> 401 `{"code":401,"message":"Invalid credentials."}`, no cookie.
- `GET /api/me` -> 200 `{"email":"you@example.com","roles":["ROLE_USER"]}`; without cookie 401 JSON with code 401.
- `POST /api/logout` -> 204, cookie cleared; GET is 405.
- Server error shape: 500 `{"code":500,"message":"Internal Server Error"}` (`ApiErrorsTest`).
- There is no `/api/expenses/report`; the role file's example does not apply.

### Setup (README.md)
- `docker compose up --build`, open https://localhost:5173 (self-signed cert).
- Create user: `printf '%s\n' 'your-password' | docker compose run --rm -T backend bin/console app:users:create you@example.com`
- After pulling new deps into an existing volume: `docker compose run --rm frontend npm install`.
- QA: `docker compose run --rm frontend npm run qa`, `docker compose run --rm backend composer qa`; e2e: `docker compose -f docker-compose.e2e.yml run --rm --build e2e` then `... down -v`; prod smoke commands are in README "Everyday commands".
- Add a page: component in `app/pages/` + one APP_PAGES entry. Style contract: co-located `*.module.scss`, new tokens in `_tokens.scss`.

### Decisions to list
- ADR-1 to ADR-13 in `architecture.md` section `## Architectural decisions` (from line 420): 1 react-aria-components; 2 SCSS + custom properties + CSS Modules (revised after human review); 3 react-router declarative + SessionGate (built with v8, ADR says 7); 4 APP_PAGES; 5 toApiFailure; 6 takeLeading; 7 Page title/focus; 8 lucide-react; 9 pages in app/; 10 drawer + popover dialog; 11 no backend change; 12 build config; 13 scss in jscpd, ban .css imports. Plan D-1..D-6 in `plan.md` lines 21-26.
- During implementation: Brand, MenuDrawer, mainContentId.ts added; extra token groups; `delayed route.continue` for slow session check in e2e (`fe-changes.md`); human deleted `App.tsx` and `styles.css` (`questions-answered-1796488901645.md`); verifier commands run one at a time (`questions-answered-1796489666978.md`).

### Differences from architecture.md
react-router 8.5 not 7; Card renders `div` not `section`; added brand/, app-shell/MenuDrawer(+scss), skip-link/mainContentId.ts; extra tokens (border-subtle colour, border-widths, icon-sizes, durations, opacities, layers, popover-max, control-min-height); session-check slow state tested with delayed route.continue, not throttling.

### Wrong statements in other artifacts (code wins; mention in implementation.md)
- `fe-changes.md` lines 14-15 area and the RequireSignedOut entry: claim a same-origin `redirect` is honoured. False.
- `fe-changes.md`: says `@use ... as *` (actual `as ds`); Button "pending state" (actual isDisabled only); TextLink "RAC link" (actual react-router Link); apiFailure kinds "unauthorised, invalid credentials, network, other" (actual three kinds).

## 6. Known bugs (for Known limitations; from `verification.md` "Code review" and `quality-gate.md`)

Medium:
1. No login throttling (`backend/config/packages/security.yaml:18`); approved out of scope.
2. No CSP/HSTS/nosniff/Referrer-Policy headers (`frontend/nginx.conf:10`); add before document-upload.
3. `fe-changes.md` redirect wording (above).
4. `sagas.ts:66` logoutSaga does not cancel loadCurrentUser; a late `/api/me` could set signedIn again (read from code, not reproduced).

Low (15): repeated fetchMe statement sagas.ts:39/52; Redux devTools on in production (store.ts:14, extension would show typed password); `sessionError ?? ''` empty alert; "Signed in as" without email possible; Card div; APP_NAME imported from page folder by Brand; fe-changes wording; architecture says router 7; e2e gaps (users.spec.ts:86 no second click; app.spec.ts:51 no absence assertion; layout.spec.ts:143 no drawer focus assertion; responsive.spec.ts:20 isDrawn skips collapsed controls; helpers.ts:134 route.continue vs matrix "throttling"); LoadingStatus live region inserted with its text; open drawer not closed when window widens.

Coverage limits (`correctness-matrix.md` from line 122): non-401 5xx checked statically only; whether `GET /api/login_check` with a JSON body sets the cookie was not verified (route declares no methods); no rate limiting; `/login` deep link is a separate command, not in `smoke/prod-smoke.sh`.

Other limits: `light-dark()` needs Chrome/Edge 123, Firefox 120, Safari 17.5; no manual theme switch (D-1). Out of scope (`plan.md:15`): upload, manual expense entry, charts, AI extraction, Documents/Insights pages, theme switch, return-to-page after sign-in, password visibility control, sign-up, password reset, rate limiting, security headers.

## 7. Next tasks

1. Write `docs/features/app-shell/implementation.md` from the facts above, with `status: DONE`. Use relative links (for example `architecture.md`, `verification.md`, `../../../frontend/src/...`).
2. End the turn.

## 8. Exact place where work was interrupted

Just after the last verification reads (token files, layout and page components, SessionTest and ApiErrorsTest, matrix limits), before writing `implementation.md`.
