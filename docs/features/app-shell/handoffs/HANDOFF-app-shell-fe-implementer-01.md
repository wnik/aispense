# Handoff: app-shell, fe-implementer, 01

## 1. Project goal

Run the `fe` stage for feature `app-shell` (fix iteration 0). Deliver in `frontend/`: SCSS design system
(tokens, light/dark via `light-dark()`), shared UI components on react-aria-components (RAC), redesigned
sign-in page, routing with guards (react-router, declarative mode), authenticated layout (sidebar on
desktop, modal drawer on mobile, user menu with sign-out), dashboard empty state, not-found page,
Playwright e2e tests for every FE matrix row, `npm run qa` clean, then
`docs/features/app-shell/fe-changes.md` (frontmatter `feature: app-shell`, `stage: fe`, `status: DONE`;
sections Summary, Changed files, Tests, Static analysis, Task coverage; also the T-18 documentation:
where tokens live, shared component list, how to add a page = page component + one `APP_PAGES` entry,
new deps + install command `docker compose run --rm frontend npm install`, and the `vite build` size
table for the budget: initial JS <= 250 KB gzip, all CSS <= 10 KB gzip).

Sources of truth: `docs/features/app-shell/architecture.md` (read "Frontend components", "Data
contracts", "Data flow" sections fully), `plan.md` (T-2..T-18), `correctness-matrix.md` (all FE rows).

## 2. Current implementation state

Only setup is done. No source component, SCSS file or test has been written yet. The old code is still
in place (`src/app/App.tsx`, `src/app/styles.css`, old `LoginForm`, old sagas with `takeLatest` login).

Tool note: in this environment plain `Bash` (cat, ls, git, grep) is DENIED; only `docker compose ...`
commands run. Use Read/Grep/Glob/Write/Edit for files; inspect `node_modules` (a Docker volume, not on the
host) with `docker compose run --rm --no-deps frontend sh -c '...'`.

## 3. Completed tasks

- T-2 (partly): packages installed in Docker and recorded in `package.json` / `package-lock.json`:
  dependencies `react-aria-components ^1.23.0`, `react-router ^8.5.3` (exports BrowserRouter, Routes,
  Route, Navigate, NavLink, Link, Outlet: verified), `lucide-react ^1.88.0`; devDependencies
  `sass-embedded ^1.108.2`, `lightningcss ^1.33.0`. Commands used:
  `docker compose run --rm frontend npm install --no-audit --no-fund react-aria-components react-router lucide-react`
  and `docker compose run --rm frontend npm install --no-audit --no-fund -D sass-embedded lightningcss`.
  `npm run build` not yet run.
- ADR-12/ADR-13 config done (see Changed files).

## 4. Changed files

- `frontend/package.json`, `frontend/package-lock.json`: the five new packages.
- `frontend/index.html`: added `<meta name="color-scheme" content="light dark" />`.
- `frontend/vite.config.ts`: now `defineConfig(({ command }) => ({...}))`; `css.modules.generateScopedName`
  `'_[hash:base64:6]'` for build, `'[name]__[local]'` for dev; `build.cssCodeSplit: true`,
  `cssMinify: 'lightningcss'`, `cssTarget: ['chrome123','edge123','firefox120','safari17.5']`,
  `reportCompressedSize: true`.
- `frontend/eslint.config.js`: added `NO_CSS_IMPORTS` pattern (`group: ['**/*.css']`, message "Styles are
  SCSS: use a *.module.scss or the shared partials.") to both `no-restricted-imports` pattern lists
  (global and per feature module). Coverage only, approved by ADR-13.
- `frontend/.jscpd.json`: already had `"scss"` in `format`; unchanged.

## 5. Important technical decisions (planned, not yet coded)

- Styles (`src/shared/ui/styles/`): `_tokens.scss` maps (`$colors` light/dark pairs, `$space` 1..8,
  `$font-sizes` sm/md/lg/xl/'2xl' (quote '2xl', unquoted parses as a number), `$font-weights`,
  `$line-heights`, `$font-families` (sans: `system-ui, -apple-system, Roboto, Arial, sans-serif`, no
  quoted names), `$radii`, `$shadows` (geometry only), `$focus` (ring-width 2px, ring-offset 2px),
  `$layout` (sidebar-width 15rem, content-max 60rem, form-max 26rem, popover-max 20rem), plus
  `$icon-sizes` (md 1.25rem) and `$layers` (z-index) so no literal sits in modules).
  `_functions.scss`: `$groups` map (group name → token map) and `token($group, $name)` with `@error` on
  unknown group/name, returns `var(--#{$group}-#{$name})`. `_mixins.scss`: `focus-ring`, `surface($shadow)`.
  `_breakpoints.scss`: `$breakpoints: (md: 48rem)`, `media-up($name)`. `_index.scss` forwards the four.
  `_theme.scss` `emit-theme`: `:root { color-scheme: light dark; --color-x: light-dark(l, d); ...each other
  group...; --shadow-x: <geometry> var(--color-shadow) }`. `_base.scss` `emit-base`: box-sizing, body
  font/colour/bg from tokens, `:focus-visible` ring, reduced-motion rule. `global.scss` includes both;
  imported once by `main.tsx`. `cssClass.ts`: `cssClass(classes: CSSModuleClasses, name: string): string`
  throws `Unknown CSS module class: <name>`.
- Palette: architecture starting palette, plus extra colours `surface-raised` (l #ffffff / d #1f2937),
  `primary-hover` (#1e40af / #93c5fd), `focus-ring` (#1d4ed8 / #60a5fa), `danger-surface`
  (#fef2f2 / #2a1215), `border-subtle` (#e2e8f0 / #1f2937, decorative card borders), `overlay`
  (rgb(15 23 42 / 50%) / rgb(0 0 0 / 60%)), `shadow` (rgb(15 23 42 / 12%) / rgb(0 0 0 / 50%)).
  Contrast pairs were checked by hand to be >= 4.5:1 text, >= 3:1 border/focus.
- Icons sized by CSS (`svg { width/height: token(icon-size, md) }`), never `size={18}` props.
- Shared components (default export, file named after it, folder kebab-case, co-located
  `.module.scss`): Page (title → `document.title = "<t> – AI Expense"`, h1 tabIndex -1 focused on mount),
  appName.ts (`APP_NAME`), Button (RAC Button, `data-variant` primary|secondary|ghost, optional `icon:
  LucideIcon`, `onPress` by conditional spread), TextField (RAC TextField+Label+Input+FieldError,
  `validationBehavior="native"`), Alert (outer div, `role="alert"` only around the message, optional
  `action` slot outside it so `toHaveText` stays exact), LoadingStatus (`role="status"`, CSS spinner
  aria-hidden, no animation under reduced motion), Card, EmptyState (icon, h2, text), TextLink
  (react-router Link), NavList (`<nav aria-label="Main">`, NavLink with `end`, `onNavigate?: (() => void) |
  undefined`), navItem.ts (`NavItem {to,label,icon: LucideIcon}`), PopoverDialog (RAC DialogTrigger +
  shared Button trigger + Popover + Dialog aria-label), SkipLink (`<a href="#main-content">Skip to main
  content</a>`), PublicShell, AppShell (+ `MenuDrawer.tsx` in the same folder: DialogTrigger, Button
  "Menu" ghost wrapped in a div hidden from md up, ModalOverlay isDismissable, Modal, Dialog aria-label
  "Menu" with render prop `({close})`, Button "Close" with X icon, `navigation(close)`), and an extra
  `brand/Brand.tsx` (brand text+icon) shared by PublicShell, AppShell and the drawer for DRY.
- `src/shared/api/apiFailure.ts`: `toApiFailure(error)`: not an axios error → `server`; axios without
  response → `unreachable`; 401 → `unauthorized`; else `server`; `serverMessage` = body `message` if string.
- users module: exactly the architecture tables (types with `checkFailed`, `LogoutStatus`, errors;
  actions + `sessionCheckFailed`, `logoutFailed`; reducer table; sagas: `takeLatest` session check,
  `takeLeading` login and logout, messages from D-4/D-5/D-6; selectors `selectUsers`,
  `selectSessionStatus`, `selectCurrentUser`; components LoginForm (+module), SignInPage, SessionGate
  (returns `ReactNode`, switch on status), UserMenu (+module); index exports per architecture, removing
  `LoginForm`, `currentUserLoaded`, `loginSucceeded`, `logoutRequested`, `selectUsers` from the public API).
- app: delete `App.tsx` and `styles.css`; add `routing/paths.ts`, `routing/AppRoutes.tsx`,
  `routing/RequireSignedIn.tsx`, `routing/RequireSignedOut.tsx`, `navigation/appPages.ts`
  (`APP_PAGES` with `Page: ComponentType`, Dashboard icon `LayoutDashboard`), `layout/AppLayout.tsx`
  (module-level `renderNavigation(close?)`), `pages/DashboardPage.tsx`, `pages/NotFoundPage.tsx`;
  `main.tsx` imports `@/shared/ui/styles/global.scss` and renders `<AppRoutes />`.
- Tests: `e2e/helpers.ts` (signIn, sessionCookie, expectNoWcagViolations, viewports DESKTOP 1280×800,
  MOBILE 360×740, a `resolvedTokenColor` probe that sets `color: var(--color-x)` on a temp element),
  `e2e/users.spec.ts` (rewrite: keep every old guarantee with new names: "Sign out", email in user menu,
  focus on page h1), `e2e/app.spec.ts`, `e2e/design-system.spec.ts`. Slow/failing states only via CDP
  throttling (`Network.emulateNetworkConditions`), `context.setOffline`, `route.abort`; never
  `route.fulfill`. "Back after sign-in" test: goto `/no-such-page`, goto `/login`, sign in, goBack, expect
  no "Sign in" button.

## 6. Known bugs

None yet (nothing run). Risks to watch: Vite resolving `@use '@/shared/ui/styles'` to `_index.scss`
(fallback: relative path inside `src/shared/ui/` only, report it); RAC focus restore to the drawer
trigger overriding the page h1 focus; RAC Button passing `data-variant` through (was checking
`node_modules/react-aria-components/dist/Button.mjs` for `filterDOMProps`/`global` when interrupted).

## 7. Next tasks

1. Verify RAC Button forwards `data-*` and find lucide icon names (CircleUser, LayoutDashboard, Menu,
   LogOut, X, Wallet) via `docker compose run --rm --no-deps frontend sh -c '...'`.
2. Write `src/shared/ui/styles/*` and `cssClass.ts`, then each shared component + module.
3. `src/shared/api/apiFailure.ts`; users types/actions/reducer/sagas/selectors/components/index.
4. `src/app/*` routing, layout, pages, navigation; update `main.tsx`; delete `App.tsx`, `styles.css`.
5. `docker compose run --rm frontend npm run build` (copy the size table), then `npm run format`,
   `npm run lint:fix`, `npm run qa` until 0 errors.
6. Write e2e specs; run `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then
   `docker compose -f docker-compose.e2e.yml down -v`.
7. Write `docs/features/app-shell/fe-changes.md`.

## 8. Exact place where work was interrupted

Right after the config edits, while running
`docker compose run --rm --no-deps frontend sh -c 'cd node_modules; grep -n "filterDOMProps\|global" react-aria-components/dist/Button.mjs; ls lucide-react/dist; ...'`
to confirm RAC Button data-attribute pass-through and lucide icon export names. No `src/` file has been
created or modified yet.
