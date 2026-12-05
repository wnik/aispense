---
feature: app-shell
stage: docs
status: DONE
---

# Implementation: app-shell

## Summary

`app-shell` is the UI foundation of aispense. It delivers:

- a SCSS design system with design tokens, light and dark themes that follow the operating system, and shared accessible components built on `react-aria-components`
- a redesigned sign-in page with loading and error states
- an authenticated layout with a sidebar on desktop, a menu drawer on narrow screens and a user menu with sign-out
- client-side routing with guards for signed-in and signed-out users
- a dashboard page with a welcoming empty state, and a not-found page

The change is in the frontend only: `git diff main -- backend/` is empty ([backend-diff.txt](evidence/backend-diff.txt)).

Verification is PASS with 0 critical, 0 high, 4 medium and 15 low findings ([verification.md](verification.md)):

| Check | Result |
|---|---|
| Requirements | 35 of 35 pass |
| Backend PHPUnit | 22 tests, 96 assertions, 0 failures ([JUnit](evidence/backend-junit.xml)) |
| End-to-end (Playwright, Chromium) | 84 of 84 pass ([report](evidence/e2e/html/index.html)) |
| Production smoke | 9 of 9 checks pass ([prod-smoke.txt](evidence/prod-smoke.txt)) |
| Production deep link to `/login` | HTTP 200 ([prod-deep-link-login.txt](evidence/prod-deep-link-login.txt)) |
| Backend and frontend QA | both exit 0 ([backend](evidence/backend-qa.txt), [frontend](evidence/frontend-qa.txt)) |

No fix iterations were needed ([verification.md](verification.md), iteration log).

## Architecture as-built

### Start-up and routing

[`main.tsx`](../../../frontend/src/main.tsx) creates the store, connects the API client to the session (a 401 on a non-public path dispatches `sessionEnded`), dispatches `sessionCheckRequested`, imports the global stylesheet and renders `AppRoutes`.

[`AppRoutes.tsx`](../../../frontend/src/app/routing/AppRoutes.tsx) nests `BrowserRouter`, then `SessionGate`, then the routes. No route renders until the session check has answered.

| Path | Signed out | Signed in |
|---|---|---|
| `/login` | `SignInPage` in `PublicShell` | redirected to `/` |
| `/` (every `APP_PAGES` entry) | redirected to `/login` | page inside `AppLayout` |
| any other path | `NotFoundPage` in `PublicShell` | `NotFoundPage` in `PublicShell` |

Redirects replace the history entry. The guards ([`RequireSignedIn.tsx`](../../../frontend/src/app/routing/RequireSignedIn.tsx), [`RequireSignedOut.tsx`](../../../frontend/src/app/routing/RequireSignedOut.tsx)) read no query parameter, so a link cannot choose where a user lands after sign-in. Paths are in [`paths.ts`](../../../frontend/src/app/routing/paths.ts). Covered by `frontend/e2e/app.spec.ts`.

### Layout and navigation

- [`appPages.ts`](../../../frontend/src/app/navigation/appPages.ts) is the single list of authenticated pages. It drives both the routes and the navigation. Its only entry is `/`, "Dashboard".
- [`AppLayout.tsx`](../../../frontend/src/app/layout/AppLayout.tsx) fills `AppShell` with `NavList` and `UserMenu`. Choosing a link in the drawer closes it.
- [`AppShell.tsx`](../../../frontend/src/shared/ui/app-shell/AppShell.tsx) renders a skip link, a header (menu button, brand, account), a sidebar and the main region.
- [`MenuDrawer.tsx`](../../../frontend/src/shared/ui/app-shell/MenuDrawer.tsx) is a modal dialog opened by "Menu", with a "Close" button. It is hidden from the `md` breakpoint (48rem) up, where the sidebar shows.

Covered by `frontend/e2e/layout.spec.ts`, `responsive.spec.ts` and `keyboard.spec.ts`.

### Pages

- [`DashboardPage.tsx`](../../../frontend/src/app/pages/DashboardPage.tsx): title "Dashboard" and the empty state "Welcome to aispense" / "This is your dashboard. Your expenses and insights will appear here." It has no action button.
- [`NotFoundPage.tsx`](../../../frontend/src/app/pages/NotFoundPage.tsx): "Page not found" with the link "Go to the dashboard".
- Every view uses [`Page.tsx`](../../../frontend/src/shared/ui/page/Page.tsx), which sets the document title to `<title> – aispense` and focuses the `h1`.

### Session and sign-in (`features/users`)

The public API is [`index.ts`](../../../frontend/src/features/users/index.ts).

- The session status is `checking`, `checkFailed`, `signedIn` or `signedOut`. It starts as `checking` ([`reducer.ts`](../../../frontend/src/features/users/redux/reducer.ts)).
- [`sagas.ts`](../../../frontend/src/features/users/redux/sagas.ts) uses `takeLatest` for the session check and `takeLeading` for sign-in and sign-out, so a repeated submit sends no second request.
- After a successful sign-in the typed email is shown at once, then `/api/me` is loaded. A failure of that second call is ignored.
- Sign-out ends the session only on success or on a 401.
- [`apiFailure.ts`](../../../frontend/src/shared/api/apiFailure.ts) classifies errors as `unauthorized`, `unreachable` or `server`.

| Situation | What the user sees |
|---|---|
| Wrong credentials | The server's message, or "Invalid credentials." if it sends none |
| Server unreachable during sign-in | "Cannot reach the server. Check your connection and try again." |
| Other sign-in failure | "Something went wrong on our side. Please try again." |
| Session check fails (not a 401) | "Connection problem" page: "We couldn't check your session. Check your connection and try again." with "Try again" |
| Sign-out fails (not a 401) | "Sign-out failed. You are still signed in. Try again." |

Components:

- [`LoginForm.tsx`](../../../frontend/src/features/users/components/LoginForm.tsx): required email and password. While signing in, the button is disabled, reads "Signing in…" and a status is announced.
- [`SessionGate.tsx`](../../../frontend/src/features/users/components/SessionGate.tsx): shows "Checking your session…" while the check runs.
- [`UserMenu.tsx`](../../../frontend/src/features/users/components/UserMenu.tsx): an "Account" popover dialog with "Signed in as <email>", "Sign out", the "Signing out…" status and the failure alert.

Covered by `frontend/e2e/users.spec.ts` and `app.spec.ts`.

### Design system (`shared/ui`)

Components: alert, app shell, brand, button (`primary`, `secondary`, `ghost`), card, empty state, loading status, navigation list, page, popover dialog, public shell, skip link, text field and text link. `TextLink` wraps the `react-router` `Link`.

Styles are in [`shared/ui/styles/`](../../../frontend/src/shared/ui/styles/):

- [`_tokens.scss`](../../../frontend/src/shared/ui/styles/_tokens.scss) holds the design literals: colours as light and dark pairs, spacing, typography, radii, shadows, borders, focus, icon sizes, durations, layout sizes, opacities and layers.
- `_theme.scss` emits them as `--<group>-<name>` custom properties on `:root`. Colours use `light-dark()` with `color-scheme: light dark`, so the theme follows the operating system and nothing is stored.
- Each component's SCSS module uses `@use '@/shared/ui/styles' as ds;`, `ds.token(group, name)` and `ds.media-up(md)`. Components read class names through `cssClass(styles, name)`.

Covered by `frontend/e2e/design-system.spec.ts` and `accessibility.spec.ts` (axe, light and dark themes).

### Build

[`vite.config.ts`](../../../frontend/vite.config.ts) enables CSS code splitting, minifies with Lightning CSS and targets Chrome 123, Edge 123, Firefox 120 and Safari 17.5. [fe-changes.md](fe-changes.md) reports a bundle of 10.79 kB CSS (2.47 kB gzip) and 481.12 kB JS (159.97 kB gzip), against budgets of 10 KB CSS and 250 KB JS gzipped.

The main added packages are `react-router` 8.5, `react-aria-components` 1.23, `lucide-react`, `sass-embedded` and `lightningcss` (`frontend/package.json`).

### Differences from architecture.md

| [architecture.md](architecture.md) says | As built |
|---|---|
| `react-router` 7 (ADR-3) | `react-router` 8.5, declarative mode |
| `Card` is a `section` | `Card` renders a `div` |
| not listed | `shared/ui/brand/`, `app-shell/MenuDrawer.tsx` with its SCSS module, `skip-link/mainContentId.ts` |
| not listed | extra tokens: `border-subtle` colour, border widths, icon sizes, durations, opacities, layers, popover maximum width, minimum control height |

### Statements in other artifacts that do not match the code

The code is authoritative for these:

- [fe-changes.md](fe-changes.md) (lines 14 and 84) says a same-origin `redirect` parameter is honoured. No `redirect` parameter is read.
- [fe-changes.md](fe-changes.md) also differs on these points: styles are imported `as ds`, not `as *`; `Button` has only a disabled state, no pending state; `TextLink` wraps the `react-router` `Link`, not a React Aria link; `toApiFailure` has the three kinds listed above.

## Setup and usage

### Run

```sh
docker compose up --build
```

Open <https://localhost:5173> (the development certificate is self-signed). Create a user:

```sh
printf '%s\n' 'your-password' | docker compose run --rm -T backend bin/console app:users:create you@example.com
```

If you already have a frontend dependency volume from before this feature, install the new packages:

```sh
docker compose run --rm frontend npm install
```

See [README.md](../../../README.md) for the other everyday commands, including the production smoke test.

### Test

```sh
docker compose run --rm frontend npm run qa
docker compose run --rm backend composer qa
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v
```

### API used by the UI

These endpoints existed before this feature and are unchanged. Their behaviour is tested in `backend/tests/Integration/Identity/SessionTest.php`.

Sign in:

```http
POST /api/login_check
Content-Type: application/json

{"email": "you@example.com", "password": "your-password"}
```

```http
HTTP/1.1 204 No Content
Set-Cookie: __Host-jwt=<token>; Path=/; Secure; HttpOnly; SameSite=Strict
```

The token lasts 3600 seconds (`token_ttl` in `lexik_jwt_authentication.yaml`) and is never in the response body. A wrong password sets no cookie:

```http
HTTP/1.1 401 Unauthorized

{"code": 401, "message": "Invalid credentials."}
```

Current user:

```http
GET /api/me
Cookie: __Host-jwt=<token>
```

```http
HTTP/1.1 200 OK

{"email": "you@example.com", "roles": ["ROLE_USER"]}
```

Without the cookie the response is a 401 JSON error.

Sign out:

```http
POST /api/logout
Cookie: __Host-jwt=<token>
```

The response is `204 No Content` and clears the cookie. `GET /api/logout` returns 405.

A server error has the shape `{"code": 500, "message": "Internal Server Error"}` (`ApiErrorsTest`).

### Add a page

1. Create the page component in `frontend/src/app/pages/`, using `Page`.
2. Add one entry (`to`, `label`, `icon`, `Page`) to `APP_PAGES` in `frontend/src/app/navigation/appPages.ts`.

The route, sidebar link and drawer link follow from that entry. Style the page with a co-located `*.module.scss`, and add any new token to `_tokens.scss`.

## Decisions

### Architecture decision records

All are in [architecture.md, Architectural decisions](architecture.md#architectural-decisions).

| ADR | Decision |
|---|---|
| ADR-1 | `react-aria-components` as the accessible component library |
| ADR-2 | SCSS, CSS custom properties and CSS Modules (revised after human review) |
| ADR-3 | `react-router` in declarative mode with a `SessionGate` (the ADR names version 7; version 8 was built) |
| ADR-4 | `APP_PAGES` as the single page declaration |
| ADR-5 | One failure classification, `toApiFailure` |
| ADR-6 | `takeLeading` for sign-in |
| ADR-7 | `Page` owns the title and focus |
| ADR-8 | `lucide-react` icons |
| ADR-9 | Dashboard and not-found pages live in `app/` |
| ADR-10 | Modal drawer for navigation, popover dialog for the user menu |
| ADR-11 | No backend change |
| ADR-12 | Production CSS build configuration |
| ADR-13 | SCSS included in copy-paste detection; `.css` imports banned |

The product decisions D-1 to D-6 are in [plan.md](plan.md).

### Decisions made during implementation

- `Brand`, `MenuDrawer`, `mainContentId.ts` and the extra token groups were added ([fe-changes.md](fe-changes.md)).
- The slow session check is tested by delaying `route.continue` in the browser tests ([fe-changes.md](fe-changes.md)).
- A human deleted the old `App.tsx` and `styles.css` ([answered question](questions-answered-1796488901645.md)).
- Verifier commands are run one at a time ([answered question](questions-answered-1796489666978.md)).

## Known limitations

### Medium findings

1. Sign-in has no rate limiting (`backend/config/packages/security.yaml`). It was approved as out of scope.
2. Production sends no CSP, HSTS, `nosniff` or `Referrer-Policy` headers (`frontend/nginx.conf`). The recommendation is to add them before `document-upload`.
3. [fe-changes.md](fe-changes.md) wrongly describes a `redirect` parameter (see above).
4. Sign-out does not cancel the `/api/me` request started by sign-in, so a late answer could mark the user as signed in again (`sagas.ts`). This was found by reading the code and was not reproduced.

A related point, also from reading `sagas.ts` and `reducer.ts` and not reproduced or listed in the reviews: that request is part of the `takeLeading` sign-in task. A new sign-in submitted while it is still pending would be ignored by the saga while the form shows "Signing in…".

### Low findings

Details are in [verification.md](verification.md) and [quality-gate.md](quality-gate.md).

- Code: the `fetchMe` statement is repeated in `sagas.ts`; Redux DevTools stay enabled in production, so an installed extension would show the typed password; `sessionError ?? ''` can render an empty alert; "Signed in as" can appear without an email; `Card` is a `div`; `Brand` imports `APP_NAME` from the page folder.
- Documents: wording in `fe-changes.md`; `architecture.md` names `react-router` 7.
- Accessibility and behaviour: the loading status live region is inserted together with its text; an open drawer does not close when the window widens.
- End-to-end test gaps: no second click in one sign-out case (`users.spec.ts`); one missing absence assertion (`app.spec.ts`); no drawer focus assertion (`layout.spec.ts`); the responsive check skips collapsed controls (`responsive.spec.ts`); the matrix says "throttling" where the helper delays `route.continue`.

### Verification coverage

From [correctness-matrix.md](correctness-matrix.md):

- Handling of server errors other than 401 is partly checked statically only.
- Whether `GET /api/login_check` with a JSON body sets the cookie was not verified; the route declares no methods.
- The `/login` deep link is checked by a separate command, not by `smoke/prod-smoke.sh`.

### Browser support and scope

- `light-dark()` needs Chrome or Edge 123, Firefox 120 or Safari 17.5 or later.
- There is no manual theme switch (D-1).
- Out of scope ([plan.md](plan.md)): upload, manual expense entry, charts, AI extraction, Documents and Insights pages, theme switch, return to the requested page after sign-in, password visibility control, sign-up, password reset, rate limiting and security headers.
