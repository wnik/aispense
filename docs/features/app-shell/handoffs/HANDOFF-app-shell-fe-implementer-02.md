# Handoff: app-shell, fe-implementer, 02

## 1. Project goal

Run the `fe` stage for feature `app-shell` (fix iteration 0). Deliver in `frontend/`: SCSS design system,
shared UI components on react-aria-components (RAC), redesigned sign-in, routing with guards (react-router,
declarative), authenticated layout (sidebar desktop / modal drawer mobile, user menu with sign-out),
dashboard empty state, not-found page, Playwright e2e tests for every FE row of `correctness-matrix.md`,
`npm run qa` clean, then `docs/features/app-shell/fe-changes.md` (frontmatter `feature: app-shell`,
`stage: fe`, `status: DONE`; sections Summary, Changed files, Tests, Static analysis, Task coverage; plus the
T-18 docs: where tokens live (`src/shared/ui/styles/_tokens.scss`, emitted by `_theme.scss`), list of shared
components, how to add a page = page component + one `APP_PAGES` entry in `src/app/navigation/appPages.ts`,
new deps (react-aria-components, react-router, lucide-react; dev: sass-embedded, lightningcss) with install
command `docker compose run --rm frontend npm install`, and the `vite build` gzip size table: initial JS
<= 250 KB gzip, all CSS <= 10 KB gzip).

Sources: `docs/features/app-shell/architecture.md` lines 142-419 (Frontend components, Data contracts,
Data flow) — already applied in the code below; `correctness-matrix.md` (FE rows, for the tests);
`plan.md` T-2..T-18 (for Task coverage). Handoff 01 has the earlier setup notes (package installs,
vite.config.ts, eslint `NO_CSS_IMPORTS`, index.html color-scheme meta).

Tool note: plain `Bash` with `cd ... && ...` loops was DENIED in this session; use Read/Write/Edit/Grep/Glob
for files and run `docker compose ...` commands from the repo root (try them; a simple
`docker compose run --rm frontend npm run qa` should be allowed).

## 2. Current implementation state

All shared UI and the users module source are written. NOT yet done: `users/index.ts`, `src/app/*`
(routing, layout, pages, navigation), `main.tsx`, deleting old `App.tsx` / `styles.css`, any build/qa run,
e2e specs, fe-changes.md. Nothing has been compiled or linted yet.

## 3. Completed tasks

- T-3 styles: `src/shared/ui/styles/` (`_tokens.scss`, `_functions.scss`, `_mixins.scss` with
  `focus-ring`, `surface($shadow)`, `icon($size)`; `_breakpoints.scss` `media-up(md)`; `_theme.scss`;
  `_base.scss`; `_index.scss`; `global.scss`; `cssClass.ts`). This session added token groups
  `layout.control-min-height: 2.75rem`, `$opacities (disabled: 0.7)` → group `opacity`, `$layers
  (sticky: 10, overlay: 100)` → group `layer` (registered in `_functions.scss` `$groups`).
- T-4 shared components (each `<folder>/<Component>.tsx` + `<Component>.module.scss`, `@use
  '@/shared/ui/styles' as ds;`): `page/Page.tsx` (+ `page/appName.ts` `APP_NAME`), `button/Button.tsx`
  (RAC Button, `variant` primary|secondary|ghost via `data-variant`, `type`, `isDisabled`, `icon?:
  LucideIcon`, `onPress?`), `text-field/TextField.tsx` (props label, value, onChange, type, autoComplete,
  isRequired; RAC native validation + FieldError), `alert/Alert.tsx` (props `message`, `action?`; role=alert
  on the `<p>` only), `loading-status/LoadingStatus.tsx` (prop `message`, role=status), `card/Card.tsx`
  (div), `empty-state/EmptyState.tsx` (icon, title h2, text; `<section>`), `text-link/TextLink.tsx`,
  `nav-list/NavList.tsx` + `nav-list/navItem.ts`, `popover-dialog/PopoverDialog.tsx` (props
  `triggerLabel`, `triggerIcon`, children; Dialog aria-label = triggerLabel), `skip-link/SkipLink.tsx` +
  `skip-link/mainContentId.ts` (`MAIN_CONTENT_ID = 'main-content'`), `brand/Brand.tsx` (Wallet icon +
  APP_NAME), `public-shell/PublicShell.tsx`, `app-shell/AppShell.tsx` (props `navigation: (close?) =>
  ReactNode`, `account`, `children`) + `app-shell/MenuDrawer.tsx` (Menu button ghost, ModalOverlay
  isDismissable, Dialog aria-label "Menu", Close button with X icon, `navigation(close)`).
- `src/shared/api/apiFailure.ts`: `toApiFailure(error)` → `{kind: 'unauthorized'|'unreachable'|'server',
  serverMessage}`.
- users: `types.ts` (SessionStatus incl. `checkFailed`, LoginStatus/LogoutStatus `idle|loading|failed`,
  `sessionError`, `logoutStatus`, `logoutError`), `redux/actions.ts` (+ `sessionCheckFailed`,
  `logoutFailed`), `redux/reducer.ts` (architecture table; `signedOut` const no longer exported),
  `redux/selectors.ts` (`selectUsers`, `selectSessionStatus`, `selectCurrentUser`), `redux/sagas.ts`
  (takeLatest check, takeLeading login/logout, D-4/D-5/D-6 messages via `toApiFailure`),
  `components/LoginForm.tsx` (+ `.module.scss`; button text "Signing in…" while loading, LoadingStatus
  "Signing in…", Alert loginError), `components/SignInPage.tsx`, `components/SessionGate.tsx` (switch;
  checking → PublicShell + LoadingStatus "Checking your session…"; checkFailed → PublicShell + Page
  "Connection problem" + Card + Alert with Button "Try again"), `components/UserMenu.tsx` (+ `.module.scss`;
  PopoverDialog "Account" CircleUser; "Signed in as" + email span; Button "Sign out" LogOut icon;
  LoadingStatus "Signing out…"; Alert logoutError).

## 4. Changed files

Earlier (handoff 01): `package.json`, `package-lock.json`, `index.html`, `vite.config.ts`,
`eslint.config.js` (NO_CSS_IMPORTS only). This session: every file listed in section 3 (all under
`frontend/src/shared/ui/`, `frontend/src/shared/api/apiFailure.ts`, `frontend/src/features/users/`).

## 5. Important technical decisions

- Button label changes to "Signing in…" while loading (architecture); tests must find it by that name.
- Alert: role=alert only on the message `<p>`, so `getByRole('alert')` `toHaveText` is exact.
- Ghost button border is transparent (visible on hover only).
- `SessionGate` returns `ReactNode` (not ReactElement) because it returns `children`.
- No `README`/doc change needed besides fe-changes.md.

## 6. Known bugs

- PENDING EDIT (was blocked by the handoff): in `src/features/users/components/UserMenu.tsx` change
  `Signed in as` to `Signed in as{' '}` before the `<span>` so the text reads "Signed in as <email>".
- Untested risks: RAC focus restore to the Menu trigger after closing the drawer could steal the h1 focus;
  `SkipLink` transform `-200%` literal; nothing compiled yet (expect ESLint fixes, e.g. import order,
  `no-confusing-void-expression` on `onPress={() => dispatch(...)}` — wrap in braces if flagged).

## 7. Next tasks

1. Apply the UserMenu edit above.
2. Write `src/features/users/index.ts`: exports `PUBLIC_PATHS`, `SessionGate`, `SignInPage`, `UserMenu`,
   `sessionCheckRequested`, `sessionEnded`, `usersReducer`, `usersSaga`, `selectSessionStatus`, types
   `SessionStatus`, `User`, `UsersState` (remove LoginForm, currentUserLoaded, loginSucceeded,
   logoutRequested, selectUsers).
3. `src/app/`: `routing/paths.ts` (`HOME_PATH='/'`, `SIGN_IN_PATH='/login'`), `routing/AppRoutes.tsx`
   (`<BrowserRouter><SessionGate><Routes>`: RequireSignedOut → `/login` SignInPage; RequireSignedIn →
   AppLayout → Route per APP_PAGES; `*` → PublicShell + NotFoundPage), `routing/RequireSignedIn.tsx`,
   `routing/RequireSignedOut.tsx` (signedOut → PublicShell + Outlet), `navigation/appPages.ts`
   (`interface AppPage extends NavItem { readonly Page: ComponentType }`, Dashboard / LayoutDashboard),
   `layout/AppLayout.tsx` (module-level `renderNavigation(close?)` → NavList items=APP_PAGES
   onNavigate=close; account `<UserMenu/>`; children `<Outlet/>`), `pages/DashboardPage.tsx` (Page
   "Dashboard" + EmptyState "Welcome to AI Expense", no button/link), `pages/NotFoundPage.tsx` (Page "Page
   not found" + text + TextLink to HOME_PATH "Go to the dashboard"). `store.ts` and `rootSaga.ts` unchanged.
4. `main.tsx`: replace `import App from '@/app/App'` + `'@/app/styles.css'` with
   `import '@/shared/ui/styles/global.scss'` and `AppRoutes`; delete `src/app/App.tsx`, `src/app/styles.css`.
5. `docker compose run --rm frontend npm run build` (copy the gzip table), `npm run format`,
   `npm run lint:fix`, then `npm run qa` until 0 errors (all via `docker compose run --rm frontend ...`).
6. e2e: `e2e/helpers.ts` (EMAIL/PASSWORD env, signIn, sessionCookie, expectNoWcagViolations with
   `['wcag2a','wcag2aa','wcag21a','wcag21aa']`, DESKTOP 1280×800, MOBILE 360×740, token colour probe);
   rewrite `e2e/users.spec.ts` ("Sign out" inside the "Account" popover; old "Log out"/"Signed in as" text
   assertions must change), new `e2e/app.spec.ts`, `e2e/design-system.spec.ts`. Slow/failing states only
   via CDP `Network.emulateNetworkConditions`, `context.setOffline`, `route.abort`; never `route.fulfill`.
   Run `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then
   `docker compose -f docker-compose.e2e.yml down -v`.
7. Write `docs/features/app-shell/fe-changes.md`.

## 8. Exact place where work was interrupted

Right after writing `src/features/users/components/UserMenu.tsx` and its module; the `{' '}` edit in
UserMenu and the rewrite of `src/features/users/index.ts` were attempted but not applied. `src/app/store.ts`
was read (unchanged, fine). Next step: task 7.1.
