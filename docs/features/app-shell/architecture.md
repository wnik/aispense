---
feature: app-shell
stage: architecture
status: DONE
---

# Architecture: app-shell

The feature is frontend-only (plan T-1, NFR-14). It adds a design system to `src/shared/`, routing and the authenticated layout to `src/app/`, and extends the `users` module with a sign-in page, a session gate, a user menu and explicit failure states.

**Revision (human review of the first architecture):** all styles are Sass (SCSS); `frontend/src` contains no `.css` source file. Shared SCSS partials (tokens, breakpoints, functions, mixins) are loaded with `@use` and emit no CSS on their own; the design tokens and both themes are generated from SCSS maps into CSS custom properties (so the theme still switches at runtime with no rebuild); every component has a co-located CSS Module (`Component.module.scss`); Vite compiles with `sass-embedded` (modern compiler API), minifies with Lightning CSS, splits CSS per chunk and reports sizes. ADR-2 is rewritten and ADR-12 and ADR-13 are new.

New dependencies: runtime `react-aria-components`, `react-router`, `lucide-react`; build-time (devDependencies) `sass-embedded`, `lightningcss`. Nothing in `backend/` changes.

## Overview

```
frontend/
├── index.html                      + <meta name="color-scheme" content="light dark">; keeps id="root"
├── package.json                    + react-aria-components, react-router, lucide-react (dependencies)
│                                   + sass-embedded, lightningcss (devDependencies)
├── vite.config.ts                  + css.modules (scoped names), build.cssMinify 'lightningcss',
│                                     build.cssTarget, build.cssCodeSplit, build.reportCompressedSize (ADR-12)
├── .jscpd.json                     format + "scss" (coverage extended, nothing relaxed; ADR-13)
├── eslint.config.js                no-restricted-imports + pattern '**/*.css' (no CSS source can be imported; ADR-13)
└── src/
    ├── main.tsx                    composition root: store, connectSession, sessionCheckRequested,
    │                               import '@/shared/ui/styles/global.scss' (the only global stylesheet),
    │                               renders <AppRoutes/>
    ├── app/                        shell: knows every feature, nothing depends on it
    │   ├── store.ts, rootSaga.ts   (unchanged registration of users)
    │   ├── styles.css              DELETED (replaced by src/shared/ui/styles/)
    │   ├── App.tsx                 DELETED (replaced by routing/AppRoutes.tsx)
    │   ├── navigation/appPages.ts  APP_PAGES: the single declaration of authenticated pages (FR-18)
    │   ├── routing/
    │   │   ├── paths.ts            HOME_PATH '/', SIGN_IN_PATH '/login'
    │   │   ├── AppRoutes.tsx       BrowserRouter + SessionGate + route table
    │   │   ├── RequireSignedIn.tsx guard: Outlet or <Navigate to SIGN_IN_PATH replace>
    │   │   └── RequireSignedOut.tsx guard: PublicShell+Outlet or <Navigate to HOME_PATH replace>
    │   ├── layout/AppLayout.tsx    AppShell + NavList(APP_PAGES) + UserMenu + Outlet (no own styles)
    │   └── pages/
    │       ├── DashboardPage.tsx   Page "Dashboard" + EmptyState (FR-19) (no own styles)
    │       └── NotFoundPage.tsx    Page "Page not found" + TextLink to HOME_PATH (FR-12) (no own styles)
    ├── features/
    │   └── users/
    │       ├── index.ts            public API (see Frontend components)
    │       ├── types.ts            + 'checkFailed', LogoutStatus, error fields
    │       ├── api.ts              (unchanged endpoints)
    │       ├── components/
    │       │   ├── LoginForm.tsx + LoginForm.module.scss   rebuilt on shared TextField/Button/Alert/LoadingStatus
    │       │   ├── SignInPage.tsx  Page "Sign in" + Card + LoginForm
    │       │   ├── SessionGate.tsx checking → loading; checkFailed → alert + Try again; else children
    │       │   └── UserMenu.tsx + UserMenu.module.scss     PopoverDialog: email, Sign out, status/alert
    │       └── redux/              actions, reducer, sagas, selectors (extended)
    └── shared/                     depends on no feature or app code
        ├── api/
        │   ├── client.ts           (unchanged)
        │   └── apiFailure.ts       NEW: toApiFailure(err) → { kind, serverMessage }
        └── ui/
            ├── styles/             design system foundation (ADR-2)
            │   ├── _tokens.scss        SCSS maps: every design literal (colour pairs, space, type, radius, shadow, layout)
            │   ├── _breakpoints.scss   $breakpoints map + media-up($name) mixin (the only breakpoint literal)
            │   ├── _functions.scss     token($group, $name) → var(--group-name), @error on an unknown key
            │   ├── _mixins.scss        focus-ring, surface (shared rule sets)
            │   ├── _index.scss         @forward of the four partials: `@use '@/shared/ui/styles' as ds;`
            │   ├── _theme.scss         mixin emit-theme: maps → :root custom properties (light-dark())
            │   ├── _base.scss          mixin emit-base: reset, body, default :focus-visible
            │   ├── global.scss         the only global entry: @include emit-theme + emit-base
            │   └── cssClass.ts         cssClass(classes, name): string, throws on an unknown class (ADR-2)
            ├── page/               Page.tsx + Page.module.scss (h1 focus + document.title), appName.ts
            ├── button/             Button.tsx + Button.module.scss
            ├── text-field/         TextField.tsx + TextField.module.scss
            ├── alert/              Alert.tsx + Alert.module.scss
            ├── loading-status/     LoadingStatus.tsx + LoadingStatus.module.scss
            ├── card/               Card.tsx + Card.module.scss
            ├── empty-state/        EmptyState.tsx + EmptyState.module.scss
            ├── text-link/          TextLink.tsx + TextLink.module.scss
            ├── nav-list/           NavList.tsx + NavList.module.scss, navItem.ts (NavItem type)
            ├── popover-dialog/     PopoverDialog.tsx + PopoverDialog.module.scss
            ├── skip-link/          SkipLink.tsx + SkipLink.module.scss
            ├── public-shell/       PublicShell.tsx + PublicShell.module.scss (banner + centred main)
            └── app-shell/          AppShell.tsx + AppShell.module.scss (banner, sidebar, drawer, main)

backend/   no change (Identity: POST /api/login_check, GET /api/me, POST /api/logout)
```

Runtime shape of the authenticated page (desktop ≥ 48rem / mobile < 48rem):

```
┌───────────────── header (banner) ───────────────────────┐
│ [SkipLink] [☰ Menu: mobile only]  AI Expense   [Account]│──► PopoverDialog: email, Sign out
├──────────────┬──────────────────────────────────────────┤
│ nav "Main"   │ main#main-content (tabIndex -1)          │
│ (sidebar,    │   <h1 tabIndex -1> focused on mount      │
│ desktop only)│   page content                           │
└──────────────┴──────────────────────────────────────────┘
mobile: sidebar hidden; ☰ opens a modal drawer holding the same NavList
```

Style build pipeline (ADR-2, ADR-12):

```
_tokens.scss ─┐                      (@use: no CSS emitted by partials)
_breakpoints ─┼─► _index.scss ──@use──► Component.module.scss ──sass-embedded──► CSS Module (scoped classes)
_functions ───┤                                                                      │
_mixins ──────┘                                                                      ▼
_tokens.scss ──► _theme.scss ─┐                                        imported by Component.tsx → its JS chunk
                _base.scss ───┴─► global.scss ──sass-embedded──► :root { --color-*: light-dark(..); --space-*: ..}
                                                                         │ imported once by main.tsx
vite build: per-chunk CSS (cssCodeSplit) ──► Lightning CSS minify (cssTarget) ──► dist/assets/*.css (hashed)
            + size table with gzip (reportCompressedSize) copied into fe-changes.md
```

## Architecture diagram

Changed in `README.md` between the `architecture-diagram` markers:

- The single `users: sign-in, session` frontend node was replaced by three nodes that now exist as real, separately-owned parts of the SPA: `src/app` (router, guards, layout, navigation, dashboard and not-found pages), `src/features/users` (sign-in page, session check, user menu, sign-out) and `src/shared` (design system and API client).
- Revision: the `src/shared` label now says the design system is SCSS (tokens and themes generated as CSS custom properties, CSS Modules per component) with React Aria components, so the styling approach the human asked for is visible at system level.
- Edges show the enforced dependency direction `app → features → shared` (FR-3, FR-18, NFR-12): `app` uses `users` through its public `index.ts`, and both use `src/shared`.
- The HTTP edge to the proxy starts at `src/shared`, because `src/shared/api/client.ts` is the only code that talks to `/api` (NFR-7).
- The backend side (Identity, Shared kernel, MySQL, proxy) is unchanged: this feature has no backend change (NFR-14).

React Aria Components, React Router, lucide-react, sass-embedded and Lightning CSS are libraries or build tools, not services, so they are not nodes. No third-party origin is contacted at runtime (NFR-9).

## Backend components

No backend change (NFR-14, plan T-1). The existing contract fully covers the feature:

| Context | Part used | Where |
|---|---|---|
| Identity | `POST /api/login_check` (lexik json_login, 204 + `__Host-jwt`) | `backend/config/routes.yaml`, `security.yaml` |
| Identity | `GET /api/me` → `{ email, roles }` | `Identity/Infrastructure/Http/MeController.php` |
| Identity | `POST /api/logout` → 204, clears the cookie; POST only, authenticated | `Identity/Infrastructure/Http/LogoutController.php` |
| Shared | `ApiExceptionSubscriber`: `{ code, message }` JSON errors, log record with `exception_class` and `path` only | `Shared/Infrastructure/Http/ApiExceptionSubscriber.php` |

- **New contexts:** none. Nothing to register in `deptrac.contexts.yaml`.
- **Context map:** unchanged. Identity uses the Shared kernel; no other context exists; no Contract or integration event is added.
- **Aggregates, invariants, use cases, migrations, transactions:** none touched.
- **Proof that it stays correct:** existing `SessionTest` and `ApiErrorsTest` integration tests and the architecture suite (`BoundedContextsTest`, `TestStrategyTest`) via `composer qa` (matrix rows FR-4, FR-6, FR-9, FR-16, FR-17, NFR-7, NFR-9, NFR-14).

## Frontend components

### Dependency rules (NFR-12)

```
src/app ──► src/features/users (only '@/features/users') ──► src/shared
   └───────────────────────────────────────────────────────► src/shared
src/shared ──► react, react-aria-components, react-router, lucide-react, axios (never app/features)
SCSS: every *.module.scss ──@use──► '@/shared/ui/styles' (the _index.scss) only; never another component's module
```

Inside `users`: `components → redux (actions, selectors) → api.ts → types.ts`; components never import `api.ts`, `reducer.ts` or `sagas.ts`. All of this is already enforced by `eslint.config.js`. The only ESLint change is one added `no-restricted-imports` pattern that forbids importing `*.css` (ADR-13); no rule is relaxed.

### Styling system: SCSS (FR-1, FR-2, NFR-1, NFR-6, NFR-13; ADR-2, ADR-12, ADR-13)

**Files and what each emits**

| File | Kind | Emits CSS on its own | Responsibility |
|---|---|---|---|
| `styles/_tokens.scss` | partial | no | SCSS maps holding every design literal (FR-1): `$colors` (each entry a `(light: …, dark: …)` pair), `$space`, `$font-sizes`, `$font-weights`, `$line-heights`, `$font-families`, `$radii`, `$shadows` (geometry only; colour from `color.shadow`), `$focus`, `$layout` |
| `styles/_breakpoints.scss` | partial | no | `$breakpoints: (md: 48rem)` and `@mixin media-up($name)` → `@media (min-width: …)`; `@error` on an unknown name. The only breakpoint literal |
| `styles/_functions.scss` | partial | no | `@function token($group, $name)`: checks `$name` exists in the group's map (`@error "Unknown token …"` at compile time otherwise) and returns `var(--#{$group}-#{$name})`. One owner of the token naming scheme, used by `_theme.scss` and every module |
| `styles/_mixins.scss` | partial | no | `@mixin focus-ring` (outline from focus tokens, used under `&[data-focus-visible]` / `&:focus-visible` by Button, TextField, NavList, TextLink, SkipLink, PopoverDialog, AppShell) and `@mixin surface($level)` (background, border, radius, shadow; used by Card, PopoverDialog, AppShell drawer) |
| `styles/_index.scss` | partial | no | `@forward` of tokens, breakpoints, functions, mixins. Modules write `@use '@/shared/ui/styles' as ds;` and call `ds.token(color, text)`, `@include ds.focus-ring;`, `@include ds.media-up(md) { … }` |
| `styles/_theme.scss` | partial | no (only through its mixin) | `@mixin emit-theme`: `@each` over the maps → `:root { color-scheme: light dark; --color-<name>: light-dark(<light>, <dark>); --space-<n>: …; --font-size-<name>: …; … }` |
| `styles/_base.scss` | partial | no (only through its mixin) | `@mixin emit-base`: `box-sizing` reset, `body` font/colour/background from tokens, a default `:focus-visible` ring via `focus-ring`, `@media (prefers-reduced-motion: reduce)` that shortens transitions and animations |
| `styles/global.scss` | global entry | yes | `@use 'theme'; @use 'base'; @include theme.emit-theme; @include base.emit-base;` Imported once, by `main.tsx`; the only non-module stylesheet |
| `<component>/<Component>.module.scss` | CSS Module | yes, scoped | The component's own rules; uses only `ds.token(...)`, the mixins and `media-up`; no literal colour, spacing, font, radius or shadow (FR-1 row 1); `0`, `100%`, `1px` hairlines and `transparent` are allowed |
| `styles/cssClass.ts` | TS | — | `cssClass(classes: CSSModuleClasses, name: string): string`: returns `classes[name]`, throws `Error('Unknown CSS module class: <name>')` if it is undefined. Satisfies `noPropertyAccessFromIndexSignature` + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` without casts; a typo fails the first render, which the e2e suite exercises for every component (FR-3 row 1: every shared component has an importer) |

Rules for the modules:

- **Naming:** `<Component>.module.scss` next to `<Component>.tsx` with the same base name; partials `_kebab-case.scss`; class names camelCase (`.root`, `.menuButton`), so `cssClass(styles, 'menuButton')` matches the source without a `localsConvention` setting.
- **One class per element, state through attributes:** variants and states are data attributes, not extra classes: `Button` renders `className={cssClass(styles, 'root')} data-variant={variant}` and the module styles `.root[data-variant='primary']`; RAC state attributes (`[data-focus-visible]`, `[data-pressed]`, `[data-hovered]`, `[data-disabled]`, `[data-invalid]`, `[data-current]`/`[aria-current='page']`) style interaction states. No class-joining helper is needed (KISS).
- **Import:** `import styles from './Button.module.scss';` (sibling import, last in the import list per `import-x/order`); typed by `vite/client` as `CSSModuleClasses`, read only through `cssClass`.
- **`@use` only:** no `@import` (deprecated in Dart Sass), no `css.preprocessorOptions.scss.additionalData` (every dependency is an explicit `@use`, and no global CSS is injected into every module).
- **Components without own styles** (`SignInPage`, `SessionGate`, `AppLayout`, `DashboardPage`, `NotFoundPage`) have no `.module.scss` (no empty files, YAGNI); they compose shared components.

**Tokens** (FR-1, FR-2). Every design literal lives in `_tokens.scss` (and the single breakpoint in `_breakpoints.scss`). Colours are one map of pairs, emitted as `light-dark(light, dark)` under `:root { color-scheme: light dark; }`, so the theme follows `prefers-color-scheme`, switches live on an open page, stores nothing (D-1) and is emitted by a loop, so jscpd sees no light/dark clone. Generated custom properties:

| Group | Custom properties (generated from the map of the same group) |
|---|---|
| Colour | `--color-bg`, `--color-surface`, `--color-surface-raised`, `--color-text`, `--color-text-muted`, `--color-border` (control borders, ≥ 3:1), `--color-primary`, `--color-primary-hover`, `--color-on-primary`, `--color-focus-ring` (≥ 3:1 on bg and surface), `--color-danger`, `--color-danger-surface`, `--color-overlay`, `--color-shadow` |
| Spacing | `--space-1` … `--space-8` (0.25rem, 0.5rem, 0.75rem, 1rem, 1.5rem, 2rem, 3rem, 4rem) |
| Typography | `--font-family-sans` (system stack, no web font), `--font-size-sm/md/lg/xl/2xl`, `--font-weight-regular/semibold/bold`, `--line-height-tight/normal` |
| Radius | `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-full` |
| Shadow | `--shadow-sm`, `--shadow-md`, `--shadow-lg` (geometry from the map, colour `var(--color-shadow)`) |
| Focus | `--focus-ring-width`, `--focus-ring-offset` |
| Layout | `--layout-sidebar-width`, `--layout-content-max`, `--layout-form-max` |

The tokens stay runtime CSS custom properties (not inlined Sass values) because the theme must switch without a rebuild and the FR-1 e2e row compares computed styles with the values the page resolves for the tokens. The former `--shell-*-display` switch tokens are gone: the breakpoint is a Sass value, so `AppShell.module.scss` writes `@include ds.media-up(md) { … }` and the breakpoint still has one owner.

Starting palette (the implementer may adjust; the T-16 contrast test is the authority): light `bg #f8fafc`, `surface #ffffff`, `text #0f172a`, `text-muted #475569`, `border #64748b`, `primary #1d4ed8`, `on-primary #ffffff`, `danger #b91c1c`; dark `bg #0b1120`, `surface #111827`, `text #e2e8f0`, `text-muted #94a3b8`, `border #94a3b8`, `primary #60a5fa`, `on-primary #0b1120`, `danger #f87171`. Each pair meets 4.5:1 for text and 3:1 for borders, icons and the focus ring against `bg` and `surface` (NFR-1).

Long values: text that shows user data uses `overflow-wrap: anywhere` and `min-width: 0` on flex/grid children, so a 120-character email wraps without horizontal scrolling and stays fully in the accessibility tree (NFR-6). The account trigger shows a fixed label, not the email.

### `src/shared/ui` — components (FR-1, FR-2, FR-3, NFR-1, NFR-2, NFR-6)

Each component is one `PascalCase.tsx` file in a `kebab-case` folder with its `PascalCase.module.scss` (rules above). Each wraps a React Aria Components (RAC) primitive where one exists, so keyboard, focus and ARIA behaviour come from the library and are styled through RAC's data attributes. Only components this feature uses are created (YAGNI, matrix FR-3 "every shared component has an importer").

| Component | Built on | Responsibility | Used by |
|---|---|---|---|
| `styles/` | SCSS + `cssClass.ts` | Tokens, themes, base, partials, class lookup (section above) | everything |
| `page/Page.tsx` | React | Props `title`, `children`. Sets `document.title = "<title> – AI Expense"`, renders `<h1 tabIndex={-1}>` and focuses it on mount (NFR-3, NFR-4); module styles the heading and the page column | SignInPage, DashboardPage, NotFoundPage, SessionGate (error) |
| `page/appName.ts` | — | `APP_NAME = 'AI Expense'` (one owner for the brand text and title suffix) | Page, PublicShell, AppShell |
| `button/Button.tsx` | RAC `Button` | `data-variant` `primary`, `secondary`, `ghost`; `isDisabled`; `type`; optional leading icon | LoginForm, UserMenu, SessionGate, AppShell menu/close buttons |
| `text-field/TextField.tsx` | RAC `TextField`, `Label`, `Input`, `FieldError` | Labelled input, `isRequired`, `type`, `autoComplete`, native validation (`validationBehavior="native"`) with the browser message shown by `FieldError` (FR-4) | LoginForm |
| `alert/Alert.tsx` | `<div role="alert">` | Error message with optional action slot (`Try again`) (NFR-5) | LoginForm, SessionGate, UserMenu |
| `loading-status/LoadingStatus.tsx` | `<div role="status">` | Spinner (decorative, `aria-hidden`, stops under `prefers-reduced-motion`) + text (NFR-5) | SessionGate, LoginForm, UserMenu |
| `card/Card.tsx` | `<section>` | Raised surface (`surface` mixin) for the sign-in form and the session-check error | SignInPage, SessionGate |
| `empty-state/EmptyState.tsx` | React | Decorative icon + `h2` title + text, no action slot | DashboardPage |
| `text-link/TextLink.tsx` | react-router `Link` | In-app link with token styles and focus ring | NotFoundPage |
| `nav-list/NavList.tsx` | react-router `NavLink` inside `<nav aria-label="Main">` | Renders `readonly NavItem[]`; `NavLink` sets `aria-current="page"`, the module styles `[aria-current='page']` (FR-15); optional `onNavigate` callback fired on click (closes the drawer, FR-14) | AppLayout |
| `nav-list/navItem.ts` | — | `interface NavItem { readonly to: string; readonly label: string; readonly icon: LucideIcon }` | NavList, `app/navigation/appPages.ts` |
| `popover-dialog/PopoverDialog.tsx` | RAC `DialogTrigger`, `Button`, `Popover`, `Dialog` | Non-modal disclosure popover: trigger has `aria-expanded`, Escape closes, focus returns to the trigger (NFR-2) | UserMenu |
| `skip-link/SkipLink.tsx` | `<a href="#main-content">` | First focusable element; off-screen until focused, then visible (NFR-4) | AppShell |
| `public-shell/PublicShell.tsx` | React | `<header>` (banner, brand) + `<main id="main-content" tabIndex={-1}>` centred column | RequireSignedOut, not-found route, SessionGate |
| `app-shell/AppShell.tsx` | RAC `DialogTrigger`, `ModalOverlay`, `Modal`, `Dialog` for the drawer | Slots `navigation: (close?: () => void) => ReactNode`, `account: ReactNode`, `children`. Renders SkipLink, banner (menu button, brand, account), the sidebar and the modal drawer from the same `navigation` slot, and `<main id="main-content" tabIndex={-1}>`. Below `md` the sidebar is `display: none`; from `md` up (`media-up(md)`) the sidebar shows and the menu button and drawer overlay are `display: none`. Names no destination (FR-13, FR-14, FR-18) | AppLayout |

### `src/shared/api` (FR-6, NFR-8, D-4, D-5, D-6)

- `client.ts`: unchanged.
- `apiFailure.ts` (new): `toApiFailure(error: unknown): ApiFailure` with `ApiFailure = { kind: 'unauthorized' | 'unreachable' | 'server'; serverMessage: string | null }`. `unreachable` = no response (offline, blocked, timeout); `unauthorized` = 401; `server` = any other status. `serverMessage` is the body's `message` if it is a string. This is the single owner of HTTP failure classification; every saga uses it (DRY), and future modules reuse it.

### `src/features/users` (FR-4–FR-11, FR-16, FR-17, NFR-5, NFR-8)

**`types.ts`**

```ts
export interface Credentials { email: string; password: string }        // unchanged, never in state
export interface User { email: string; roles?: string[] }                // unchanged
export type SessionStatus = 'checking' | 'checkFailed' | 'signedIn' | 'signedOut';
export type LoginStatus = 'idle' | 'loading' | 'failed';                 // 'succeeded' dropped: unused
export type LogoutStatus = 'idle' | 'loading' | 'failed';
export interface UsersState {
    sessionStatus: SessionStatus;
    sessionError: string | null;   // message for 'checkFailed'
    currentUser: User | null;
    loginStatus: LoginStatus;
    loginError: string | null;
    logoutStatus: LogoutStatus;
    logoutError: string | null;
}
export interface UsersRootState { users: UsersState }
```

**`api.ts`**: unchanged (`login`, `logout`, `fetchMe`, `PUBLIC_PATHS = [LOGIN_PATH, LOGOUT_PATH]`).

**`redux/actions.ts`**: existing `sessionCheckRequested`, `loginRequested`, `loginSucceeded`, `loginFailed`, `currentUserLoaded`, `logoutRequested`, `sessionEnded`; new `sessionCheckFailed(message: string)`, `logoutFailed(message: string)`.

**`redux/reducer.ts`** (pure, no side effects):

| Action | State change |
|---|---|
| `sessionCheckRequested` | `sessionStatus = 'checking'`, `sessionError = null` |
| `sessionCheckFailed` | `sessionStatus = 'checkFailed'`, `sessionError = payload` |
| `loginRequested` | `loginStatus = 'loading'`, `loginError = null` |
| `loginSucceeded` | `sessionStatus = 'signedIn'`, `currentUser = payload`, `loginStatus = 'idle'` |
| `loginFailed` | `loginStatus = 'failed'`, `loginError = payload` |
| `currentUserLoaded` | `sessionStatus = 'signedIn'`, `currentUser = payload` |
| `logoutRequested` | `logoutStatus = 'loading'`, `logoutError = null` |
| `logoutFailed` | `logoutStatus = 'failed'`, `logoutError = payload` (session stays `signedIn`, D-5) |
| `sessionEnded` | reset to the signed-out state (all statuses idle, errors null) |

**`redux/sagas.ts`** — the single owner of the user-facing failure messages:

| Saga | Effect | Behaviour |
|---|---|---|
| `usersSaga` | `takeLatest(sessionCheckRequested)` | a retry supersedes a stale check |
| | `takeLeading(loginRequested)` | changed from `takeLatest`: a second submit while pending is ignored, so only one `POST /api/login_check` is sent (FR-5, idempotent mutation) |
| | `takeLeading(logoutRequested)` | one `POST /api/logout` while pending (FR-17) |
| `checkSessionSaga` | `call(fetchMe)`, `put` | success → `currentUserLoaded`; `unauthorized` → `sessionEnded` (no error, FR-7 row 3); otherwise → `sessionCheckFailed("We couldn't check your session. Check your connection and try again.")` (D-6) |
| `loginSaga` | `call(login)`, `put`, `call(loadCurrentUser)` | failure mapped by `toApiFailure` (D-4): `unauthorized` → `serverMessage ?? 'Invalid credentials.'`; `unreachable` → `Cannot reach the server. Check your connection and try again.`; `server` → `Something went wrong on our side. Please try again.` (status text is never shown) |
| `logoutSaga` | `call(logout)`, `put` | success or `unauthorized` → `sessionEnded`; anything else → `logoutFailed('Sign-out failed. You are still signed in. Try again.')` (NFR-8, D-5) |
| `loadCurrentUser` | `call(fetchMe)`, `put` | unchanged |

The password exists only in the `LoginForm` local state and the `loginRequested` payload passed to the saga; no state type, reducer case or selector holds it, and nothing is logged (`no-console`) (NFR-9).

**`redux/selectors.ts`**: `selectUsers` (kept), new `selectSessionStatus`, `selectCurrentUser`.

**`components/`**

| Component | Reads / dispatches | Renders |
|---|---|---|
| `LoginForm.tsx` (+ `LoginForm.module.scss`: form stack spacing) | `selectUsers` (login status/error); `loginRequested` | `<form>` with `TextField` Email (`type="email"`, `autoComplete="email"`, required) and Password (`type="password"`, `autoComplete="current-password"`, required); `Button type="submit"` disabled while loading with text `Signing in…`; `LoadingStatus` "Signing in…" while loading; `Alert` with `loginError`. The submit handler returns early while loading. Fields stay enabled on failure (FR-4–FR-6) |
| `SignInPage.tsx` | — | `Page title="Sign in"` + `Card` + `LoginForm` |
| `SessionGate.tsx` | `selectUsers`; `sessionCheckRequested` (Try again) | `checking` → `PublicShell` + `LoadingStatus` "Checking your session…" (no routes rendered, no redirect, FR-7); `checkFailed` → `PublicShell` + `Page title="Connection problem"` + `Alert` (sessionError) with `Button` `Try again`; otherwise `children` (the routes) |
| `UserMenu.tsx` (+ `UserMenu.module.scss`: "Signed in as" block, email wrapping) | `selectCurrentUser`, `selectUsers` (logout status/error); `logoutRequested` | `PopoverDialog` with trigger `Account` (user icon, `aria-expanded`); content: "Signed in as" + the email (wrapping), `Button` `Sign out` (disabled while loading), `LoadingStatus` "Signing out…", `Alert` with `logoutError` (FR-16, FR-17, NFR-8) |

**`index.ts`** (public API after the change): `PUBLIC_PATHS`, `SignInPage`, `SessionGate`, `UserMenu`, `sessionCheckRequested`, `sessionEnded`, `usersReducer`, `usersSaga`, `selectSessionStatus`, types `User`, `UsersState`, `SessionStatus`. Exports that no other module uses any more (`LoginForm`, `currentUserLoaded`, `loginSucceeded`, `logoutRequested`, `selectUsers`) are removed (no dead code).

### `src/app` — shell (FR-8–FR-15, FR-18, FR-19, NFR-3, NFR-4)

| File | Responsibility |
|---|---|
| `navigation/appPages.ts` | `interface AppPage extends NavItem { readonly Page: ComponentType }` and `APP_PAGES: readonly AppPage[] = [{ to: HOME_PATH, label: 'Dashboard', icon: LayoutDashboard, Page: DashboardPage }]`. The only place that lists authenticated destinations: it drives both the routes and the navigation entries (FR-18). Adding Documents later = one page component + one entry here (a later page may be `React.lazy`, and then its CSS Modules ship in its own chunk, ADR-12) |
| `routing/paths.ts` | `HOME_PATH = '/'`, `SIGN_IN_PATH = '/login'` (D-2) |
| `routing/AppRoutes.tsx` | `<BrowserRouter><SessionGate><Routes>`: `RequireSignedOut` → `/login` `SignInPage`; `RequireSignedIn` → `AppLayout` → one `<Route>` per `APP_PAGES` entry; `*` → `PublicShell` + `NotFoundPage` (for both session states, D-2) |
| `routing/RequireSignedIn.tsx` | `selectSessionStatus`: `signedIn` → `<Outlet/>`; else `<Navigate to={SIGN_IN_PATH} replace/>` (FR-9, FR-11) |
| `routing/RequireSignedOut.tsx` | `signedOut` → `PublicShell` + `<Outlet/>`; else `<Navigate to={HOME_PATH} replace/>` (FR-10). No query parameter is read, so `?redirect=` can never redirect (NFR-9) |
| `layout/AppLayout.tsx` | `AppShell` with `navigation={(close) => <NavList items={APP_PAGES} onNavigate={close}/>}`, `account={<UserMenu/>}`, `<Outlet/>` as children (FR-13, FR-14, FR-16) |
| `pages/DashboardPage.tsx` | `Page title="Dashboard"` + `EmptyState` "Welcome to AI Expense" with a short text and no button or link (FR-19) |
| `pages/NotFoundPage.tsx` | `Page title="Page not found"` + text + `TextLink to={HOME_PATH}` "Go to the dashboard" (FR-12) |
| `store.ts`, `rootSaga.ts` | unchanged |
| `main.tsx` | `import '@/shared/ui/styles/global.scss'` instead of `@/app/styles.css`; renders `<AppRoutes/>` |

Guards wait for the session check because `SessionGate` renders no route until the status is `signedIn` or `signedOut`; deep links and reloads keep their URL (FR-7, FR-8). Routing is derived from state: sagas never navigate, and sign-in/sign-out redirects happen because the guard of the current route re-renders.

### Module dependencies

- `app` → `users` (via `@/features/users`): `SignInPage`, `SessionGate`, `UserMenu`, `selectSessionStatus`, reducer, saga, actions for `main.tsx`.
- `app` → `shared`: `AppShell`, `PublicShell`, `NavList`, `NavItem`, `Page`, `EmptyState`, `TextLink`, `styles/global.scss` (from `main.tsx`).
- `users` → `shared`: `api/client`, `api/apiFailure`, `Page`, `Card`, `TextField`, `Button`, `Alert`, `LoadingStatus`, `PopoverDialog`, `PublicShell`, `styles/cssClass` and the `styles` partials (`@use`).
- `shared` → no app or feature code.

### Build configuration (`vite.config.ts`, ADR-12)

| Setting | Value | Why |
|---|---|---|
| Sass compiler | `sass-embedded` devDependency; Vite 7 uses the modern compiler API by default and picks `sass-embedded` when installed, so no `css.preprocessorOptions` entry is needed | Fastest Dart Sass (native embedded compiler), current `@use` module system |
| `css.modules.generateScopedName` | build: `'_[hash:base64:6]'`; dev: `'[name]__[local]'` | Short class names in production (smaller CSS and JS maps; the `_` prefix keeps a valid identifier when the hash starts with a digit); readable names while developing |
| `build.cssCodeSplit` | `true` (stated explicitly; Vite's default) | Each JS chunk ships only the CSS of the modules it imports; future lazy pages get their own CSS file |
| `build.cssMinify` | `'lightningcss'` (with the `lightningcss` devDependency) | Smaller output than esbuild's CSS minifier: merges rules, shortens colours and values, removes duplicates |
| `build.cssTarget` | `['chrome123', 'edge123', 'firefox120', 'safari17.5']` | The browsers that support `light-dark()` natively (the floor already set by ADR-2), so Lightning CSS does not lower `light-dark()` into fallback variables: production CSS behaves exactly like the dev CSS the e2e suite tests, and stays smaller. The JS `build.target` is unchanged |
| `build.reportCompressedSize` | `true` (default, stated explicitly) | `vite build` prints each JS and CSS asset with its gzip size; the fe-implementer copies the table into `fe-changes.md` |

`css.transformer` stays the default (PostCSS, which Vite uses for CSS Modules); Lightning CSS is used only as the minifier, so dev and build compile modules the same way.

### End-to-end tests (structure for T-14–T-16)

- `frontend/e2e/users.spec.ts` (updated): sign-in form, loading, errors, session check, user menu, sign-out, cookie and storage guarantees.
- `frontend/e2e/app.spec.ts` (new): routing, guards, back/forward, not-found, layout, navigation, dashboard, skip link, titles, focus, responsive.
- `frontend/e2e/design-system.spec.ts` (new): token use (computed styles equal the resolved `--color-*`/`--font-family-sans` values), both themes, axe in both themes for every state, 1.4.11 computed-colour contrast.
- `frontend/e2e/helpers.ts` (new): shared `signIn`, `sessionCookie`, `expectNoWcagViolations`, viewport constants, so jscpd finds no clones.
- Tests select by role, label and text, never by CSS Module class names (they are hashed in production).
- Slow and failing states come only from browser network conditions (CDP throttling, `context.setOffline`, `route.abort`); never `route.fulfill`.

## Data contracts

### HTTP (unchanged, consumed only)

| Request | Success | Failures the UI handles |
|---|---|---|
| `POST /api/login_check` body `{"email": string, "password": string}` (`Content-Type: application/json`) | `204`, empty body, `Set-Cookie: __Host-jwt=…; Path=/; Secure; HttpOnly; SameSite=Strict` | `401 {"code":401,"message":"Invalid credentials."}`; other status → generic message; no response → network message |
| `GET /api/me` (cookie) | `200 {"email": string, "roles": string[]}` | `401 {"code":401,"message":…}` → signed out; other status or no response → `checkFailed` |
| `POST /api/logout` (cookie) | `204`, cookie expired | `401` → treated as signed out; other status or no response → `logoutFailed` |

- **Error shape:** `{ "code": <http status>, "message": <string> }` from `ApiExceptionSubscriber`. The UI shows `message` only for a 401 on sign-in; every other failure uses the fixed texts of D-4, D-5 and D-6.
- **Pagination:** not applicable; no list endpoint is used.
- **Authentication:** cookie only. No token in JavaScript, storage, URL, headers or bodies (NFR-7). No `GET` changes state.

### Client contracts

- Routes: `/login` (public, signed-out only), `/` (protected, Dashboard), `*` (not-found, any state).
- Document titles: `Sign in – AI Expense`, `Dashboard – AI Expense`, `Page not found – AI Expense`, `Connection problem – AI Expense` (session-check error) (D-3, NFR-4).
- Redux state under `users`: `UsersState` above. No new store slice.
- Browser storage: none (`localStorage` and `sessionStorage` stay empty, D-1).
- Styling contract for later features (document-upload, expense-insights): a component styles itself only with a co-located `*.module.scss` that `@use`s `@/shared/ui/styles`, reads tokens through `ds.token(...)` and the breakpoint through `ds.media-up(...)`, and reads classes through `cssClass`. New tokens are added to the maps in `_tokens.scss` and appear as custom properties automatically.

### Database

No change: no table, column, index, constraint or migration.

## Data flow

**Start-up and deep link** (FR-7, FR-8, D-6)

```
main.tsx ──import global.scss (theme custom properties + base)──► first paint uses OS theme
main.tsx ──dispatch sessionCheckRequested──► reducer: checking
SessionGate: PublicShell + role=status "Checking your session…"   (URL untouched, no route rendered)
checkSessionSaga ──GET /api/me──► proxy ──► Identity
  200 {email,roles}  ─► currentUserLoaded ─► signedIn  ─► routes render; RequireSignedIn passes; Page focuses h1
  401                ─► (interceptor + saga) sessionEnded ─► signedOut ─► RequireSignedIn: <Navigate replace /login>
  no response / 5xx  ─► sessionCheckFailed(msg) ─► SessionGate: Page "Connection problem" + role=alert + Try again
                         Try again ─► sessionCheckRequested ─► checking … (same URL)
```

**Sign-in** (FR-4–FR-6, FR-10)

```
LoginForm submit (native validation passed) ─► loginRequested({email,password}) ─► loginStatus loading
  button disabled + role=status "Signing in…"; takeLeading drops repeats
loginSaga ──POST /api/login_check──►
  204 ─► loginSucceeded({email}) ─► signedIn ─► RequireSignedOut: <Navigate replace "/"> ─► Dashboard Page focuses h1
        ─► loadCurrentUser ─GET /api/me─► currentUserLoaded (email, roles)
  401 ─► loginFailed("Invalid credentials.") ─► role=alert; stays /login; fields enabled
  none ─► loginFailed(network message) │ other ─► loginFailed(generic message)
```

**Navigation** (FR-13–FR-15, FR-18)

```
APP_PAGES ─► AppRoutes (<Route> per entry) and AppLayout ─► NavList (NavLink per entry, aria-current)
desktop (media-up(md)): sidebar visible, menu button and drawer hidden
mobile: ☰ (aria-expanded) ─► modal drawer with NavList ─► link click ─► onNavigate=close ─► drawer closes
        Escape / close button / backdrop ─► closes, focus back to ☰
route change ─► new Page mounts ─► document.title + h1 focus
```

**Theme switch** (FR-2)

```
OS / emulated colour scheme changes ─► color-scheme: light dark on :root ─► every light-dark() token resolves anew
  ─► all components (which use var(--…) only) repaint; no JS, no storage, no rebuild
```

**Sign-out** (FR-11, FR-17, NFR-8)

```
UserMenu Sign out ─► logoutRequested ─► logoutStatus loading (button disabled, role=status) ; takeLeading
logoutSaga ──POST /api/logout──►
  204 or 401 ─► sessionEnded ─► signedOut ─► RequireSignedIn: <Navigate replace /login> ─► Sign in Page focuses h1
  none / other ─► logoutFailed(msg) ─► role=alert in UserMenu; layout stays; cookie remains; retry possible
```

**Expired session during use** (FR-11): any 401 from a non-public path ─► `client.ts` interceptor ─► `sessionEnded` ─► guard redirects to `/login`.

## Architectural decisions

```
ADR-1 | Status: accepted | Context: FR-3, NFR-1, NFR-2 need an accessible component library that fits React 19,
        TypeScript strict (exactOptionalPropertyTypes), PascalCase/kebab-case naming, jscpd and a future strict CSP
        (research constraints; plan T-2)
      | Decision: react-aria-components (Adobe React Aria, 1.x), installed as a package and wrapped by thin
        components in src/shared/ui; unstyled, so styled by our own SCSS modules through RAC data attributes
      | Alternatives: shadcn/ui (copies kebab-case source files into the repo: breaks file naming, jscpd and size
        limits, and assumes Tailwind); MUI and Chakra (Emotion runtime injects <style> tags: needs CSP nonces, heavy
        theming layer that duplicates our tokens); Radix UI (good, but Dialog's scroll lock injects style tags and it
        has no form-field validation primitives); Headless UI (smaller set, no text field validation)
      | Consequences: best-in-class keyboard, focus and ARIA behaviour (menus, dialogs, focus restore) from the
        library; no runtime style injection; larger API surface, so only the primitives listed are wrapped; some RAC
        props need conditional spreading under exactOptionalPropertyTypes

ADR-2 | Status: accepted (revised after human review) | Context: FR-1 and FR-2 need one place for every design literal
        and both themes; D-1 says the theme follows the OS and nothing is stored; the plan risk that light and dark
        token blocks are jscpd clones; the human reviewer requires Sass (SCSS) with no .css source files, CSS
        Modules per component, tokens still emitted as runtime CSS custom properties, and shared partials via @use
      | Decision: SCSS throughout. src/shared/ui/styles/ holds partials that emit no CSS: _tokens.scss (SCSS maps
        with every literal; colours as light/dark pairs), _breakpoints.scss (map + media-up mixin), _functions.scss
        (token($group, $name) validates the key at compile time and returns var(--group-name)), _mixins.scss
        (focus-ring, surface), forwarded by _index.scss. One global entry, global.scss, emits the theme (a loop over
        the maps into :root custom properties, colours as light-dark(light, dark) with color-scheme: light dark)
        and the base rules; main.tsx imports it once. Every component has <Component>.module.scss next to it that
        uses only ds.token(...), the mixins and media-up; variants and states are data attributes; classes are read
        through cssClass(styles, name), which throws on an unknown name
      | Alternatives: plain CSS files (rejected by the reviewer; no compile-time token checks); Sass variables
        inlined into every rule instead of custom properties (theme switch would need two builds or duplicated
        rules, and FR-1's e2e check reads the custom properties); two @media (prefers-color-scheme) blocks or
        [data-theme] blocks (duplicate token lists, and a stored or JS-driven theme contradicts D-1); global SCSS
        with BEM names (one stylesheet for every page, no per-chunk CSS, name clashes); generated .d.ts typings for
        each module (typed-scss-modules or vite-plugin-sass-dts: an extra generator that can go stale, generated
        files in src/ that ESLint, Prettier and jscpd would also check; cssClass gives the same safety at first
        render with five lines and no dependency); reading styles['x'] directly (string | undefined under
        noUncheckedIndexedAccess and rejected by RAC className props under exactOptionalPropertyTypes); Tailwind or
        CSS-in-JS (new tooling or runtime style injection, CSP issue)
      | Consequences: typos in token names fail the Sass compile; typos in class names fail the first render (every
        component is rendered by e2e); zero JS for theming, live OS switching, no storage; scoped class names, so no
        prefix convention is needed; light-dark() needs Chrome 123, Firefox 120, Safari 17.5 or later (no support
        list was imposed, research NFR section) and is kept native in production by build.cssTarget (ADR-12);
        components cannot reach each other's classes (styling flows only through tokens and mixins)

ADR-3 | Status: accepted | Context: FR-8–FR-11 need URLs, deep links, back/forward and guards that wait for the
        session check (research risk "redirect timing")
      | Decision: react-router 7 in declarative mode (BrowserRouter, Routes, Navigate, NavLink, Outlet); a
        SessionGate renders nothing route-related until the check resolves; RequireSignedIn and RequireSignedOut
        derive redirects from Redux state with replace; sagas never navigate; no redirect parameter is read
      | Alternatives: data-mode createBrowserRouter with loaders (duplicates the session state the saga already owns,
        and loaders are a second side-effect mechanism next to redux-saga); navigating from sagas via a history
        object (couples redux to the router, harder to keep back/forward consistent); a hand-written router (KISS
        violation, no NavLink/aria-current)
      | Consequences: one source of truth for the session (Redux); redirects are automatic on sign-in, sign-out and
        401; open redirect impossible by construction (NFR-9); history keeps no /login entry after redirects

ADR-4 | Status: accepted | Context: FR-18 requires that a later feature adds a page and its navigation entry without
        changing layout components
      | Decision: APP_PAGES in src/app/navigation/appPages.ts is the single declaration (path, label, icon, page
        component); AppRoutes maps it to routes and AppLayout passes it to the generic shared NavList; AppShell and
        NavList name no destination
      | Alternatives: routes and nav links declared separately (two places to change, can drift); a plugin registry
        that features register into (speculative abstraction; features may not depend on app)
      | Consequences: adding Documents = one page component + one APP_PAGES entry (optionally React.lazy, which then
        also splits its CSS); the declaration lives in app/ because only app/ may compose features (eslint boundary)

ADR-5 | Status: accepted | Context: FR-6, NFR-8, D-4–D-6 need failures classified identically in three flows, and the
        current sagas treat every failure as signed out (research risks)
      | Decision: shared toApiFailure(error) classifies unauthorized / unreachable / server once; users sagas map
        kinds to the fixed messages; state gains sessionStatus 'checkFailed' with sessionError, and logoutStatus /
        logoutError; only success or 401 ends the session on logout and on the session check
      | Alternatives: per-saga isAxiosError checks (duplicated business rule, DRY violation); messages in components
        (several owners for user-facing text); a generic error slice (no second consumer yet, YAGNI)
      | Consequences: one owner for classification (shared) and one for wording (users sagas); a 5xx branch is proven
        statically only (matrix limit 1)

ADR-6 | Status: accepted | Context: FR-5 and the idempotent-mutation rule require that a second submit sends no
        second POST /api/login_check; the current takeLatest cancels and re-sends
      | Decision: takeLeading for loginRequested (as already for logoutRequested), plus a disabled submit button and an
        early return in the submit handler while loading
      | Alternatives: keep takeLatest (a second request is still sent, violating FR-5); RAC Button isPending (keeps the
        button enabled for implicit Enter submission)
      | Consequences: repeated submits are ignored at three levels; a user cannot cancel a pending sign-in, which is
        acceptable because the request is short

ADR-7 | Status: accepted | Context: NFR-3 and NFR-4 require focus on the new page's h1 after start-up, sign-in, sign-out
        and every route change, plus per-route titles
      | Decision: a shared Page component sets document.title and focuses its h1 on mount; every view change mounts a
        new Page, so one mechanism covers all cases
      | Alternatives: a route-change listener in app/ (misses sign-in/sign-out when the URL is unchanged, and the
        start-up case); focus logic per page (duplicated)
      | Consequences: pages must use Page (checked in review); within-page state changes (errors) do not move focus but
        are announced by role=alert

ADR-8 | Status: accepted | Context: the layout needs menu, close, user and dashboard icons with 3:1 non-text contrast
        (NFR-1), no third-party origin (NFR-9), and later features need more icons
      | Decision: lucide-react (ISC licence, tree-shaken inline SVG using currentColor, React 19 compatible)
      | Alternatives: hand-written SVG components (copying path data by hand, no consistent set for later pages); an
        icon font or CDN (third-party origin, CSP)
      | Consequences: one small dependency; icons are decorative (aria-hidden) next to text or inside named buttons

ADR-9 | Status: accepted | Context: FR-19 and FR-12 need a dashboard and a not-found view; module rules require every
        feature module to have types, api and redux
      | Decision: DashboardPage and NotFoundPage live in src/app/pages as pure compositions of shared components; no
        dashboard feature module now
      | Alternatives: a features/dashboard module (empty api.ts, redux and types: YAGNI); putting them in users (wrong
        business language)
      | Consequences: expense-insights will create its own module and the dashboard page composes it; no empty
        scaffolding today

ADR-10 | Status: accepted | Context: FR-13, FR-14, FR-16 and NFR-2 need a sidebar on desktop, a collapsible menu on
         mobile and a user menu, each with aria-expanded, Escape and focus return
       | Decision: AppShell renders the same navigation slot in a sidebar shown from the md breakpoint up
         (media-up(md) in AppShell.module.scss) and in a RAC modal drawer below it (focus contained, Escape, focus
         restore); the user menu is a RAC non-modal popover dialog (not role="menu") holding the email, Sign out, and
         the sign-out status and alert
       | Alternatives: a hand-rolled disclosure for the mobile nav (own Escape/focus code, no focus containment);
         role="menu" for the user menu (menus may hold only menu items, so the email, loading status and alert
         cannot live inside it accessibly)
       | Consequences: the NavList is rendered twice in the DOM, but only one copy is visible and exposed at any width
         (display:none on the other); the sign-out error is visible while the popover is open and reappears when it
         is reopened

ADR-11 | Status: accepted | Context: research found the existing endpoints cover the feature (NFR-14)
       | Decision: no backend change; existing integration and architecture tests prove the contract
       | Alternatives: add login rate limiting or security headers now (outside the task; plan records both as
         follow-ups for the human at approval)
       | Consequences: the BE stage is a verification-only stage (T-1)

ADR-12 | Status: accepted | Context: the human reviewer requires the most efficient production CSS: Vite compiles
         SCSS, CSS is minified, split per chunk, and its size is reported (NFR-13 KISS; performance budget below)
       | Decision: devDependencies sass-embedded (Vite 7's default modern compiler API uses it when installed) and
         lightningcss; vite.config.ts sets build.cssMinify 'lightningcss', build.cssTarget to the light-dark()
         floor (chrome123, edge123, firefox120, safari17.5), build.cssCodeSplit true, build.reportCompressedSize
         true, and css.modules.generateScopedName '_[hash:base64:6]' for build and '[name]__[local]' for dev;
         css.transformer stays PostCSS; no route-level lazy loading now
       | Alternatives: the pure-JS `sass` package (same output, slower compiles); esbuild CSS minification (Vite's
         default; larger output); css.transformer 'lightningcss' (CSS Modules then also go through Lightning CSS,
         a second modules implementation with different options and dev/build differences for no size gain since the
         minifier already runs); Vite's default cssTarget (would lower light-dark() into fallback variables: larger
         CSS and production behaviour the dev-server e2e suite never exercises); lazy-loading SignInPage and the
         authenticated layout now (every first visit needs one of them; adds Suspense fallbacks that interfere with
         h1 focus for a saving of a few KB, YAGNI)
       | Consequences: two native build tools whose platform binaries arrive as optional dependencies (risk below);
         one initial CSS file today, and each later lazy page automatically gets its own CSS chunk; the vite build
         size table is the evidence for the budget

ADR-13 | Status: accepted | Context: the rules require "no .css source files in frontend/src", Prettier formatting,
         and copy-paste detection; today jscpd checks typescript, tsx and css only, and nothing stops a .css import
       | Decision: Prettier already formats .scss (its built-in SCSS parser; `prettier --check .` covers the new files
         with the existing .prettierrc.json; .editorconfig gives 4-space indent); .jscpd.json "format" gains "scss"
         (css stays) so the existing `npm run cpd` (jscpd src e2e) checks SCSS clones with the same 5-line threshold;
         eslint.config.js no-restricted-imports gains the pattern '**/*.css' ("Styles are SCSS: use a
         *.module.scss or the shared partials") so a .css file can never be bundled; the review and the NFR-13
         static row confirm with a search that src/ has no *.css file. Both config edits only add coverage: no rule,
         threshold or check is relaxed, and they were requested by the human reviewer
       | Alternatives: Stylelint (a new tool and config for rules that the token() function, Prettier and review
         already cover; YAGNI); leaving jscpd on css only (SCSS duplication would go undetected, against DRY)
       | Consequences: npm run qa covers every SCSS file for formatting and duplication; Sass compile errors
         (unknown token, unknown breakpoint) surface in npm run build and in the dev server used by e2e
```

### Security (OWASP) by design

- **Authentication / session:** cookie-only JWT; `api.ts` never reads it; state learned from `GET /api/me` (NFR-7).
- **Authorization in the UI:** protected routes render only when `sessionStatus === 'signedIn'`; protected content never renders during `checking` or `checkFailed` (FR-9). The API stays the real enforcement point (401).
- **Input validation:** native `required` and `type="email"` before submit; the server remains authoritative (FR-4).
- **Injection / XSS:** React escaping only; `react/no-danger` stays on; server messages are rendered as text; no user data reaches styles.
- **Open redirect:** no redirect parameter exists (NFR-9).
- **Secrets and sensitive data:** no secrets in client code; no password in state; `no-console` (NFR-9).
- **Supply chain:** five well-maintained packages (three runtime, two build-time) pinned through `package-lock.json`; no peer overrides (NFR-11). The build-time tools do not ship to the browser.
- **CSP readiness:** production CSS is emitted as static hashed files (no runtime `<style>` injection; Vite injects style tags only in the dev server), no third-party origins, system fonts.

### Error handling, logging and performance budgets

- **Errors:** structured `{code, message}` from the API; the UI maps them by kind (ADR-5) to role=alert messages with a retry path in every flow (NFR-10).
- **Logging:** the frontend logs nothing (`no-console`); the backend logging is unchanged and carries no PII.
- **Budgets** (reported by the fe-implementer in `fe-changes.md` by copying the `vite build` size table): initial JS ≤ 250 KB gzip; all CSS ≤ 10 KB gzip; no `.css` source file in `src/`; the session-check loading status is part of the first render (no delay); no request leaves the app origin.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| RAC types under `exactOptionalPropertyTypes` reject explicit `undefined` props | Wrappers pass optional props by conditional spread; `cssClass` always returns a `string`, so `className` never receives `undefined`. A real incompatibility goes to a human, never a tsconfig change |
| A CSS Module class name typo renders an unstyled element | `cssClass` throws on an unknown name, so the first render fails loudly; every component is rendered by the e2e suite (FR-3 importer rule) |
| `sass-embedded` and `lightningcss` ship native binaries as optional, platform-specific packages; a lockfile generated on macOS can miss the Linux musl binaries used by `node:24-alpine` (dev, e2e and the production build stage) | Install inside the container (`docker compose run --rm frontend npm install`), commit that `package-lock.json`, and prove it with `npm run build` in the production image during the smoke test (T-2, T-18); `fe-changes.md` records the command |
| Sass alias resolution (`@use '@/shared/ui/styles'`) | Vite resolves its `@` alias in Sass `@use`; if a tool cannot, the implementer uses the relative sibling path inside `src/shared/ui/` only and reports it, without config changes |
| RAC restores focus to the drawer trigger asynchronously, which could override the new page's h1 focus after navigating from the drawer (NFR-3) | Only one destination exists now, so the drawer never changes route in this feature; `app.spec.ts` asserts focus after choosing a destination in the drawer; if it lands on the trigger, the drawer is closed before navigating or Page re-focuses after the drawer's exit |
| `light-dark()` is unsupported in older browsers | No support list was imposed; documented in ADR-2 and `fe-changes.md`; `build.cssTarget` names the floor so the production CSS matches what e2e tests; the `color-scheme` meta still gives a readable OS default |
| Existing e2e assertions depend on old markup (`Log out`, `Signed in as`, `AI Expense` heading) | T-14 keeps every guarantee with the new names: `Sign out`, the email in the user menu, focus on the page h1 |
| Sign-out error disappears when the popover is closed | Error is in Redux and shown again on reopen; the layout stays signed in, so nothing is lost |
| The NavList appears twice in the DOM (sidebar and drawer) | The hidden copy is `display:none` (removed from the accessibility tree); the drawer content mounts only when open; matrix FR-18 counts visible links |
| Skip link changes the URL hash (`/#main-content`) | Route matching ignores the hash; `main` has `tabIndex=-1` so focus moves to it |
| New packages missing from the Docker `node_modules` volume | `docker compose run --rm frontend npm install`, commit `package-lock.json`, document in `fe-changes.md` (T-2, T-18) |
| Bundle growth from RAC | Import only the used primitives (tree-shaken ESM); budget reported from `vite build` |
| `loginRequested` payload holds the password and is visible in Redux DevTools in development | DevTools are a development-only tool and the payload is never stored in state or logged; production builds ship no DevTools connection unless the extension is installed, which is the user's own browser |
| Login has no rate limiting and no CSP is set (existing gaps) | Outside this task (plan scope); the design adds no third-party origin or runtime style injection so both can be added later without UI changes; recorded for the human at approval |
| A 5xx on sign-in, sign-out or session check cannot be produced end to end without faking the API | Covered by `static` matrix rows on `toApiFailure` and the saga mappings (matrix limit 1); the unreachable branch is proven end to end |
