---
feature: app-shell
stage: architecture
status: DONE
---

# Architecture: app-shell

The feature is frontend-only (plan T-1, NFR-14). It adds a design system to `src/shared/`, routing and the authenticated layout to `src/app/`, and extends the `users` module with a sign-in page, a session gate, a user menu and explicit failure states. Three dependencies are added: `react-aria-components`, `react-router` and `lucide-react`. Nothing in `backend/` changes.

## Overview

```
frontend/
├── index.html                      + <meta name="color-scheme" content="light dark">; keeps id="root"
├── package.json                    + react-aria-components, react-router, lucide-react
└── src/
    ├── main.tsx                    composition root: store, connectSession, sessionCheckRequested,
    │                               imports shared theme CSS, renders <AppRoutes/>
    ├── app/                        shell: knows every feature, nothing depends on it
    │   ├── store.ts, rootSaga.ts   (unchanged registration of users)
    │   ├── styles.css              DELETED (replaced by src/shared/ui/theme/*.css)
    │   ├── App.tsx                 DELETED (replaced by routing/AppRoutes.tsx)
    │   ├── navigation/appPages.ts  APP_PAGES: the single declaration of authenticated pages (FR-18)
    │   ├── routing/
    │   │   ├── paths.ts            HOME_PATH '/', SIGN_IN_PATH '/login'
    │   │   ├── AppRoutes.tsx       BrowserRouter + SessionGate + route table
    │   │   ├── RequireSignedIn.tsx guard: Outlet or <Navigate to SIGN_IN_PATH replace>
    │   │   └── RequireSignedOut.tsx guard: PublicShell+Outlet or <Navigate to HOME_PATH replace>
    │   ├── layout/AppLayout.tsx    AppShell + NavList(APP_PAGES) + UserMenu + Outlet
    │   └── pages/
    │       ├── DashboardPage.tsx   Page "Dashboard" + EmptyState (FR-19)
    │       └── NotFoundPage.tsx    Page "Page not found" + TextLink to HOME_PATH (FR-12)
    ├── features/
    │   └── users/
    │       ├── index.ts            public API (see Frontend components)
    │       ├── types.ts            + 'checkFailed', LogoutStatus, error fields
    │       ├── api.ts              (unchanged endpoints)
    │       ├── components/
    │       │   ├── LoginForm.tsx   rebuilt on shared TextField/Button/Alert/LoadingStatus
    │       │   ├── SignInPage.tsx  Page "Sign in" + Card + LoginForm
    │       │   ├── SessionGate.tsx checking → loading; checkFailed → alert + Try again; else children
    │       │   └── UserMenu.tsx    PopoverDialog: email, Sign out, sign-out status/alert
    │       └── redux/              actions, reducer, sagas, selectors (extended)
    └── shared/                     depends on no feature or app code
        ├── api/
        │   ├── client.ts           (unchanged)
        │   └── apiFailure.ts       NEW: toApiFailure(err) → { kind, serverMessage }
        └── ui/
            ├── theme/              tokens.css (all literals, light-dark()), base.css (reset, focus, utilities)
            ├── page/               Page.tsx (h1 focus + document.title), appName.ts
            ├── button/             Button.tsx + Button.css
            ├── text-field/         TextField.tsx + TextField.css
            ├── alert/              Alert.tsx + Alert.css
            ├── loading-status/     LoadingStatus.tsx + LoadingStatus.css
            ├── card/               Card.tsx + Card.css
            ├── empty-state/        EmptyState.tsx + EmptyState.css
            ├── text-link/          TextLink.tsx + TextLink.css
            ├── nav-list/           NavList.tsx + NavList.css, navItem.ts (NavItem type)
            ├── popover-dialog/     PopoverDialog.tsx + PopoverDialog.css
            ├── skip-link/          SkipLink.tsx + SkipLink.css
            ├── public-shell/       PublicShell.tsx + PublicShell.css (banner + centred main)
            └── app-shell/          AppShell.tsx + AppShell.css (banner, sidebar, drawer, main)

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

## Architecture diagram

Changed in `README.md` between the `architecture-diagram` markers:

- The single `users: sign-in, session` frontend node was replaced by three nodes that now exist as real, separately-owned parts of the SPA: `src/app` (router, guards, layout, navigation, dashboard and not-found pages), `src/features/users` (sign-in page, session check, user menu, sign-out) and `src/shared` (design system with tokens, themes and React Aria components, plus the API client).
- Edges now show the enforced dependency direction `app → features → shared` (FR-3, FR-18, NFR-12): `app` uses `users` through its public `index.ts`, and both use `src/shared`.
- The HTTP edge to the proxy now starts at `src/shared`, because `src/shared/api/client.ts` is the only code that talks to `/api` (NFR-7).
- The backend side (Identity, Shared kernel, MySQL, proxy) is unchanged: this feature has no backend change (NFR-14).

React Aria Components, React Router and lucide-react are bundled libraries, not services, so they appear only in the `src/shared` label and not as nodes. No third-party origin is contacted at runtime (NFR-9).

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
```

Inside `users`: `components → redux (actions, selectors) → api.ts → types.ts`; components never import `api.ts`, `reducer.ts` or `sagas.ts`. All of this is already enforced by `eslint.config.js`; no rule changes.

### `src/shared/ui` — design system (FR-1, FR-2, FR-3, NFR-1, NFR-2, NFR-6)

Each component is one `PascalCase.tsx` file in a `kebab-case` folder, with a co-located plain CSS file of the same name that uses only `var(--…)` tokens (no literal colour, spacing, font, radius or shadow). Each wraps a React Aria Components (RAC) primitive where one exists, so keyboard, focus and ARIA behaviour come from the library and are styled through RAC's state data attributes (`[data-focus-visible]`, `[data-pressed]`, `[data-hovered]`, `[data-disabled]`, `[data-invalid]`). Only components this feature uses are created (YAGNI, matrix FR-3 "every shared component has an importer").

| Component | Built on | Responsibility | Used by |
|---|---|---|---|
| `theme/tokens.css` | CSS custom properties | All design tokens, light and dark via `light-dark()`, the layout breakpoint (see below) | everything |
| `theme/base.css` | CSS | Box-sizing reset, `body` typography/background from tokens, default `:focus-visible` ring, `.visually-hidden` | `main.tsx` |
| `page/Page.tsx` | React | Props `title`, `children`. Sets `document.title = "<title> – AI Expense"`, renders `<h1 tabIndex={-1}>` and focuses it on mount (NFR-3, NFR-4) | SignInPage, DashboardPage, NotFoundPage, SessionGate (error) |
| `page/appName.ts` | — | `APP_NAME = 'AI Expense'` (one owner for the brand text and title suffix) | Page, PublicShell, AppShell |
| `button/Button.tsx` | RAC `Button` | Variants `primary`, `secondary`, `ghost`; `isDisabled`; `type`; optional leading icon | LoginForm, UserMenu, SessionGate, AppShell menu/close buttons |
| `text-field/TextField.tsx` | RAC `TextField`, `Label`, `Input`, `FieldError` | Labelled input, `isRequired`, `type`, `autoComplete`, native validation (`validationBehavior="native"`) with the browser message shown by `FieldError` (FR-4) | LoginForm |
| `alert/Alert.tsx` | `<div role="alert">` | Error message with optional action slot (`Try again`) (NFR-5) | LoginForm, SessionGate, UserMenu |
| `loading-status/LoadingStatus.tsx` | `<div role="status">` | Spinner (decorative, `aria-hidden`, honours `prefers-reduced-motion`) + text (NFR-5) | SessionGate, LoginForm, UserMenu |
| `card/Card.tsx` | `<section>` | Raised surface for the sign-in form and the session-check error | SignInPage, SessionGate |
| `empty-state/EmptyState.tsx` | React | Decorative icon + `h2` title + text, no action slot | DashboardPage |
| `text-link/TextLink.tsx` | react-router `Link` | In-app link with token styles and focus ring | NotFoundPage |
| `nav-list/NavList.tsx` | react-router `NavLink` inside `<nav aria-label="Main">` | Renders `readonly NavItem[]`; `NavLink` sets `aria-current="page"`, CSS adds the active style (FR-15); optional `onNavigate` callback fired on click (closes the drawer, FR-14) | AppLayout |
| `nav-list/navItem.ts` | — | `interface NavItem { readonly to: string; readonly label: string; readonly icon: LucideIcon }` | NavList, `app/navigation/appPages.ts` |
| `popover-dialog/PopoverDialog.tsx` | RAC `DialogTrigger`, `Button`, `Popover`, `Dialog` | Non-modal disclosure popover: trigger has `aria-expanded`, Escape closes, focus returns to the trigger (NFR-2) | UserMenu |
| `skip-link/SkipLink.tsx` | `<a href="#main-content">` | First focusable element; visible on focus (NFR-4) | AppShell |
| `public-shell/PublicShell.tsx` | React | `<header>` (banner, brand) + `<main id="main-content" tabIndex={-1}>` centred column | RequireSignedOut, not-found route, SessionGate |
| `app-shell/AppShell.tsx` | RAC `DialogTrigger`, `ModalOverlay`, `Modal`, `Dialog` for the drawer | Slots `navigation: (close?: () => void) => ReactNode`, `account: ReactNode`, `children`. Renders SkipLink, banner (menu button, brand, account), the sidebar (desktop) and the modal drawer (mobile) both from the same `navigation` slot, and `<main id="main-content" tabIndex={-1}>`. Names no destination (FR-13, FR-14, FR-18) | AppLayout |

**Tokens** (`src/shared/ui/theme/tokens.css`, the only file with design literals, FR-1). `:root { color-scheme: light dark; }` and every colour token is defined once as `light-dark(<light>, <dark>)`, so the theme follows `prefers-color-scheme`, switches live on an open page, stores nothing (D-1, FR-2), and the light and dark definitions are one block that jscpd cannot see as a clone.

| Group | Tokens |
|---|---|
| Colour | `--color-bg`, `--color-surface`, `--color-surface-raised`, `--color-text`, `--color-text-muted`, `--color-border` (control borders, ≥ 3:1), `--color-primary`, `--color-primary-hover`, `--color-on-primary`, `--color-focus-ring` (≥ 3:1 on bg and surface), `--color-danger`, `--color-danger-surface`, `--color-overlay` |
| Spacing | `--space-1` … `--space-8` (0.25rem, 0.5rem, 0.75rem, 1rem, 1.5rem, 2rem, 3rem, 4rem) |
| Typography | `--font-family-sans` (system stack, no web font), `--font-size-sm/md/lg/xl/2xl`, `--font-weight-regular/semibold/bold`, `--line-height-tight/normal` |
| Radius | `--radius-sm`, `--radius-md`, `--radius-lg`, `--radius-full` |
| Shadow | `--shadow-sm`, `--shadow-md`, `--shadow-lg` (shadow colour via `light-dark()`) |
| Focus | `--focus-ring-width`, `--focus-ring-offset` |
| Layout | `--layout-sidebar-width`, `--layout-content-max`, `--layout-form-max`, and the responsive switches `--shell-sidebar-display`, `--shell-menu-button-display`, `--shell-drawer-display` |

The breakpoint `48rem` (768px) appears exactly once, in `tokens.css`: `@media (min-width: 48rem) { :root { --shell-sidebar-display: block; --shell-menu-button-display: none; --shell-drawer-display: none; } }`. Components read the switches, so the breakpoint has one owner even though media queries cannot read custom properties.

Starting palette (the implementer may adjust; the T-16 contrast test is the authority): light `bg #f8fafc`, `surface #ffffff`, `text #0f172a`, `text-muted #475569`, `border #64748b`, `primary #1d4ed8`, `on-primary #ffffff`, `danger #b91c1c`; dark `bg #0b1120`, `surface #111827`, `text #e2e8f0`, `text-muted #94a3b8`, `border #94a3b8`, `primary #60a5fa`, `on-primary #0b1120`, `danger #f87171`. Each pair meets 4.5:1 for text and 3:1 for borders, icons and the focus ring against `bg` and `surface` (NFR-1).

Long values: text that shows user data uses `overflow-wrap: anywhere` and `min-width: 0` on flex/grid children, so a 120-character email wraps without horizontal scrolling and stays fully in the accessibility tree (NFR-6). The account trigger shows a fixed label, not the email.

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
| `LoginForm.tsx` | `selectUsers` (login status/error); `loginRequested` | `<form noValidate={false}>` with `TextField` Email (`type="email"`, `autoComplete="email"`, required) and Password (`type="password"`, `autoComplete="current-password"`, required); `Button type="submit"` disabled while loading with text `Signing in…`; `LoadingStatus` "Signing in…" while loading; `Alert` with `loginError`. The submit handler returns early while loading. Fields stay enabled on failure (FR-4–FR-6) |
| `SignInPage.tsx` | — | `Page title="Sign in"` + `Card` + `LoginForm` |
| `SessionGate.tsx` | `selectUsers`; `sessionCheckRequested` (Try again) | `checking` → `PublicShell` + `LoadingStatus` "Checking your session…" (no routes rendered, no redirect, FR-7); `checkFailed` → `PublicShell` + `Page title="Connection problem"` + `Alert` (sessionError) with `Button` `Try again`; otherwise `children` (the routes) |
| `UserMenu.tsx` | `selectCurrentUser`, `selectUsers` (logout status/error); `logoutRequested` | `PopoverDialog` with trigger `Account` (user icon, `aria-expanded`); content: "Signed in as" + the email (wrapping), `Button` `Sign out` (disabled while loading), `LoadingStatus` "Signing out…", `Alert` with `logoutError` (FR-16, FR-17, NFR-8) |

**`index.ts`** (public API after the change): `PUBLIC_PATHS`, `SignInPage`, `SessionGate`, `UserMenu`, `sessionCheckRequested`, `sessionEnded`, `usersReducer`, `usersSaga`, `selectSessionStatus`, types `User`, `UsersState`, `SessionStatus`. Exports that no other module uses any more (`LoginForm`, `currentUserLoaded`, `loginSucceeded`, `logoutRequested`, `selectUsers`) are removed (no dead code).

### `src/app` — shell (FR-8–FR-15, FR-18, FR-19, NFR-3, NFR-4)

| File | Responsibility |
|---|---|
| `navigation/appPages.ts` | `interface AppPage extends NavItem { readonly Page: ComponentType }` and `APP_PAGES: readonly AppPage[] = [{ to: HOME_PATH, label: 'Dashboard', icon: LayoutDashboard, Page: DashboardPage }]`. The only place that lists authenticated destinations: it drives both the routes and the navigation entries (FR-18). Adding Documents later = one page component + one entry here |
| `routing/paths.ts` | `HOME_PATH = '/'`, `SIGN_IN_PATH = '/login'` (D-2) |
| `routing/AppRoutes.tsx` | `<BrowserRouter><SessionGate><Routes>`: `RequireSignedOut` → `/login` `SignInPage`; `RequireSignedIn` → `AppLayout` → one `<Route>` per `APP_PAGES` entry; `*` → `PublicShell` + `NotFoundPage` (for both session states, D-2) |
| `routing/RequireSignedIn.tsx` | `selectSessionStatus`: `signedIn` → `<Outlet/>`; else `<Navigate to={SIGN_IN_PATH} replace/>` (FR-9, FR-11) |
| `routing/RequireSignedOut.tsx` | `signedOut` → `PublicShell` + `<Outlet/>`; else `<Navigate to={HOME_PATH} replace/>` (FR-10). No query parameter is read, so `?redirect=` can never redirect (NFR-9) |
| `layout/AppLayout.tsx` | `AppShell` with `navigation={(close) => <NavList items={APP_PAGES} onNavigate={close}/>}`, `account={<UserMenu/>}`, `<Outlet/>` as children (FR-13, FR-14, FR-16) |
| `pages/DashboardPage.tsx` | `Page title="Dashboard"` + `EmptyState` "Welcome to AI Expense" with a short text and no button or link (FR-19) |
| `pages/NotFoundPage.tsx` | `Page title="Page not found"` + text + `TextLink to={HOME_PATH}` "Go to the dashboard" (FR-12) |
| `store.ts`, `rootSaga.ts` | unchanged |
| `main.tsx` | imports `@/shared/ui/theme/tokens.css` and `base.css` instead of `app/styles.css`; renders `<AppRoutes/>` |

Guards wait for the session check because `SessionGate` renders no route until the status is `signedIn` or `signedOut`; deep links and reloads keep their URL (FR-7, FR-8). Routing is derived from state: sagas never navigate, and sign-in/sign-out redirects happen because the guard of the current route re-renders.

### Module dependencies

- `app` → `users` (via `@/features/users`): `SignInPage`, `SessionGate`, `UserMenu`, `selectSessionStatus`, reducer, saga, actions for `main.tsx`.
- `app` → `shared`: `AppShell`, `PublicShell`, `NavList`, `NavItem`, `Page`, `EmptyState`, `TextLink`.
- `users` → `shared`: `api/client`, `api/apiFailure`, `Page`, `Card`, `TextField`, `Button`, `Alert`, `LoadingStatus`, `PopoverDialog`, `PublicShell`.
- `shared` → no app or feature code.

### End-to-end tests (structure for T-14–T-16)

- `frontend/e2e/users.spec.ts` (updated): sign-in form, loading, errors, session check, user menu, sign-out, cookie and storage guarantees.
- `frontend/e2e/app.spec.ts` (new): routing, guards, back/forward, not-found, layout, navigation, dashboard, skip link, titles, focus, responsive.
- `frontend/e2e/design-system.spec.ts` (new): token use, both themes, axe in both themes for every state, 1.4.11 computed-colour contrast.
- `frontend/e2e/helpers.ts` (new): shared `signIn`, `sessionCookie`, `expectNoWcagViolations`, viewport constants, so jscpd finds no clones.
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

### Database

No change: no table, column, index, constraint or migration.

## Data flow

**Start-up and deep link** (FR-7, FR-8, D-6)

```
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
desktop: sidebar visible (--shell-sidebar-display:block), menu button hidden
mobile: ☰ (aria-expanded) ─► modal drawer with NavList ─► link click ─► onNavigate=close ─► drawer closes
        Escape / close button / backdrop ─► closes, focus back to ☰
route change ─► new Page mounts ─► document.title + h1 focus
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
        components in src/shared/ui; styled with our own CSS through RAC data attributes
      | Alternatives: shadcn/ui (copies kebab-case source files into the repo: breaks file naming, jscpd and size
        limits); MUI and Chakra (Emotion runtime injects <style> tags: needs CSP nonces, heavy theming layer that
        duplicates our tokens); Radix UI (good, but Dialog's scroll lock injects style tags and it has no form-field
        validation primitives); Headless UI (smaller set, no text field validation)
      | Consequences: best-in-class keyboard, focus and ARIA behaviour (menus, dialogs, focus restore) from the
        library; no runtime style injection; larger API surface, so only the primitives listed are wrapped; some RAC
        props need conditional spreading under exactOptionalPropertyTypes

ADR-2 | Status: accepted | Context: FR-1 and FR-2 need one place for tokens, both themes, and the plan risk that light
        and dark token blocks are jscpd clones; D-1 says the theme follows the OS and nothing is stored
      | Decision: CSS custom properties in src/shared/ui/theme/tokens.css; each colour defined once as
        light-dark(light, dark) with color-scheme: light dark; plain co-located CSS per component that uses only
        tokens; the layout breakpoint lives once in tokens.css and drives display-switch tokens
      | Alternatives: a TS theme object with CSS-in-JS (runtime cost, CSP issue); Tailwind (new build tooling, class
        literals spread across components, harder 1.4.11 control); two @media (prefers-color-scheme) blocks
        (duplicated token lists flagged by jscpd); CSS Modules (index-signature types clash with
        noPropertyAccessFromIndexSignature and noUncheckedIndexedAccess)
      | Consequences: zero JS for theming, live OS theme switching, no storage; light-dark() needs Chrome 123,
        Firefox 120, Safari 17.5 or later (no support list was imposed, research NFR section); class names are global,
        so each component prefixes its classes with its own name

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
      | Consequences: adding Documents = one page component + one APP_PAGES entry; the declaration lives in app/
        because only app/ may compose features (eslint boundary)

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
       | Decision: AppShell renders the same navigation slot in a CSS-switched sidebar (desktop) and in a RAC modal
         drawer (mobile, focus contained, Escape, focus restore); the user menu is a RAC non-modal popover dialog
         (not role="menu") holding the email, Sign out, and the sign-out status and alert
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
```

### Security (OWASP) by design

- **Authentication / session:** cookie-only JWT; `api.ts` never reads it; state learned from `GET /api/me` (NFR-7).
- **Authorization in the UI:** protected routes render only when `sessionStatus === 'signedIn'`; protected content never renders during `checking` or `checkFailed` (FR-9). The API stays the real enforcement point (401).
- **Input validation:** native `required` and `type="email"` before submit; the server remains authoritative (FR-4).
- **Injection / XSS:** React escaping only; `react/no-danger` stays on; server messages are rendered as text.
- **Open redirect:** no redirect parameter exists (NFR-9).
- **Secrets and sensitive data:** no secrets in client code; no password in state; `no-console` (NFR-9).
- **Supply chain:** three well-maintained packages pinned through `package-lock.json`; no peer overrides (NFR-11).
- **CSP readiness:** no runtime `<style>` injection, no third-party origins, system fonts.

### Error handling, logging and performance budgets

- **Errors:** structured `{code, message}` from the API; the UI maps them by kind (ADR-5) to role=alert messages with a retry path in every flow (NFR-10).
- **Logging:** the frontend logs nothing (`no-console`); the backend logging is unchanged and carries no PII.
- **Budgets** (reported by the fe-implementer from `vite build` in `fe-changes.md`): initial JS ≤ 250 KB gzip, CSS ≤ 20 KB gzip; the session-check loading status is part of the first render (no delay); no request leaves the app origin.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| RAC types under `exactOptionalPropertyTypes` reject explicit `undefined` props | Wrappers pass optional props by conditional spread; wrappers keep the RAC surface small. A real incompatibility goes to a human, never a tsconfig change |
| RAC restores focus to the drawer trigger asynchronously, which could override the new page's h1 focus after navigating from the drawer (NFR-3) | Only one destination exists now, so the drawer never changes route in this feature; `app.spec.ts` asserts focus after choosing a destination in the drawer; if it lands on the trigger, the drawer is closed before navigating or Page re-focuses after the drawer's exit |
| `light-dark()` is unsupported in older browsers | No support list was imposed; documented in ADR-2 and `fe-changes.md`; the `color-scheme` meta still gives a readable OS default |
| Existing e2e assertions depend on old markup (`Log out`, `Signed in as`, `AI Expense` heading) | T-14 keeps every guarantee with the new names: `Sign out`, the email in the user menu, focus on the page h1 |
| Sign-out error disappears when the popover is closed | Error is in Redux and shown again on reopen; the layout stays signed in, so nothing is lost |
| The NavList appears twice in the DOM (sidebar and drawer) | The hidden copy is `display:none` (removed from the accessibility tree); the drawer content mounts only when open; matrix FR-18 counts visible links |
| Skip link changes the URL hash (`/#main-content`) | Route matching ignores the hash; `main` has `tabIndex=-1` so focus moves to it |
| New packages missing from the Docker `node_modules` volume | `docker compose run --rm frontend npm install`, commit `package-lock.json`, document in `fe-changes.md` (T-2, T-18) |
| Bundle growth from RAC | Import only the used primitives (tree-shaken ESM); budget reported from `vite build` |
| `loginRequested` payload holds the password and is visible in Redux DevTools in development | DevTools are a development-only tool and the payload is never stored in state or logged; production builds ship no DevTools connection unless the extension is installed, which is the user's own browser |
| Login has no rate limiting and no CSP is set (existing gaps) | Outside this task (plan scope); the design adds no third-party origin or inline style injection so both can be added later without UI changes; recorded for the human at approval |
| A 5xx on sign-in, sign-out or session check cannot be produced end to end without faking the API | Covered by `static` matrix rows on `toApiFailure` and the saga mappings (matrix limit 1); the unreachable branch is proven end to end |
