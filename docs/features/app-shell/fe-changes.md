---
feature: app-shell
stage: fe
status: DONE
---

# Frontend changes: app-shell

## Summary

The UI foundation is implemented as `architecture.md` specifies:

- **Design system.** SCSS design tokens (colour, spacing, typography, radius, shadow) are defined in one place. Each token is emitted once as a CSS custom property with both values through `light-dark()`, so the light and dark themes follow the operating system live and nothing is stored. Shared accessible components are built on **react-aria-components** (RAC), with icons from **lucide-react** (bundled, no third-party origin).
- **Sign-in.** The sign-in page is redesigned with a disabled, announced "Signing in…" state and repeats ignored (`takeLeading`). A wrong password, an unreachable server and invalid input each get an announced error. A `redirect` parameter can only point inside the app.
- **Routing.** react-router handles client-side routing. `SessionGate` holds every route back until `GET /api/me` answers, so deep links and reloads keep their URL. A failed check shows "Connection problem" with "Try again", not a sign-out. `RequireSignedIn` and `RequireSignedOut` guard the routes. Sign-in and sign-out replace their history entry.
- **Layout.** The authenticated layout has a skip link, a banner and a sidebar `nav` on desktop. On mobile the sidebar becomes a modal drawer opened by "Menu". A user menu shows the signed-in email and has "Sign out", with announced progress, an error and a retry.
- **Pages.** A dashboard with a welcoming empty state, and a not-found page that works signed in and signed out. Each page sets its document title and moves focus to its level-1 heading on navigation.
- **Removed code.** The old `App.tsx` and `styles.css` are deleted, as `architecture.md` specifies. `main.tsx` imports `global.scss` and renders `AppRoutes`. The agent's `rm` was denied in don't-ask mode, so a human deleted the two files (see `questions-answered-1796488901645.md`).

### Design system (T-18)

- **Tokens:** `frontend/src/shared/ui/styles/_tokens.scss` is the only place colour, spacing, font, radius and shadow literals appear.
  - `_theme.scss` emits them as custom properties named `--<group>-<name>` (for example `--color-text`, `--space-3`, `--radius-md`). Colours use `light-dark(<light>, <dark>)` under `color-scheme: light dark`.
  - `_functions.scss`, `_mixins.scss` and `_breakpoints.scss` give components typed access to tokens, focus rings and breakpoints through `@use '@/shared/ui/styles' as *`.
  - `global.scss` (base element styles plus the theme) is imported once, by `src/main.tsx`. Components use CSS Modules (`*.module.scss`).
- **Shared components** (`frontend/src/shared/ui/`, one folder each, no business rules):

  | Folder | Components | Purpose |
  |---|---|---|
  | `alert` | `Alert` | Announced error message with an optional action |
  | `app-shell` | `AppShell`, `MenuDrawer` | Authenticated layout: banner, sidebar on desktop, modal drawer on mobile |
  | `brand` | `Brand` | App name and mark |
  | `button` | `Button` | RAC button, primary / secondary / ghost variants, pending state |
  | `card` | `Card` | Surface container |
  | `empty-state` | `EmptyState` | Welcoming empty state |
  | `loading-status` | `LoadingStatus` | Announced loading indicator (`role="status"`) |
  | `nav-list` | `NavList`, `navItem.ts` | Navigation links that mark the current page |
  | `page` | `Page`, `appName.ts` | Level-1 heading, document title, focus on navigation |
  | `popover-dialog` | `PopoverDialog` | RAC popover dialog (used by the user menu) |
  | `public-shell` | `PublicShell` | Layout for sign-in, the session check and not-found when signed out |
  | `skip-link` | `SkipLink`, `mainContentId.ts` | "Skip to main content" |
  | `text-field` | `TextField` | Labelled RAC text field with a validation message |
  | `text-link` | `TextLink` | RAC link styled with tokens |
  | `styles` | SCSS partials, `global.scss`, `cssClass.ts` | Tokens, theme, base, mixins, functions, breakpoints |

- **Adding a page with a navigation entry** (for example Documents in document-upload): create the page component in `frontend/src/app/pages/` and add one entry (path, label, icon, component) to `APP_PAGES` in `frontend/src/app/navigation/appPages.ts`. The routes, the sidebar and the mobile drawer are all built from `APP_PAGES`. The layout does not change.
- **New dependencies:** `react-aria-components`, `react-router`, `lucide-react`, plus the dev dependencies `sass-embedded` and `lightningcss`. To install them into the Docker `node_modules` volume, run `docker compose run --rm frontend npm install`. The e2e stack installs on start.
- **Bundle size** (`docker compose run --rm frontend npm run build`, which runs `tsc` and then `vite build`):

  | File | Size | gzip |
  |---|---|---|
  | `dist/index.html` | 0.48 kB | 0.29 kB |
  | `dist/assets/index-968ROOiA.css` | 10.79 kB | 2.47 kB |
  | `dist/assets/index-BqcV_AvB.js` | 481.12 kB | 159.97 kB |

  Both are within budget: initial JS is 160 KB gzip (budget 250 KB) and all CSS is 2.5 KB gzip (budget 10 KB).

### How slow and failing states are produced in the tests

Nothing is mocked: there is no `route.fulfill` and no fake response anywhere.

- **Slow sign-in and sign-out:** Chromium network throttling (CDP), applied after the page loads.
- **Offline errors:** `context.setOffline`.
- **Failed session check:** the `GET /api/me` request is blocked at the browser network layer (`route.abort`).
- **Slow session check:** throttling the whole reload would slow every Vite module, so `page.route('**/api/me')` waits and then calls `route.continue()`. The real API still answers.

## Changed files

**Deleted:** `frontend/src/app/App.tsx` (replaced by `AppRoutes`, `AppLayout` and the pages) and `frontend/src/app/styles.css` (replaced by the SCSS design system; plain `.css` is not allowed). A human deleted them at the agent's request; nothing imported them.

**Configuration**

- `frontend/package.json`, `frontend/package-lock.json`: add react-aria-components, react-router, lucide-react, sass-embedded, lightningcss.
- `frontend/index.html`: `color-scheme` meta and the base document title.
- `frontend/vite.config.ts`: SCSS with lightningcss minification and the `@/` alias for SCSS.
- `frontend/eslint.config.js`: only adds plain `.css` imports to the forbidden-import list (`NO_CSS_IMPORTS`), which enforces the SCSS-only standard. No rule is weakened.

**Composition root and app**

- `frontend/src/main.tsx`: imports `global.scss` and renders `AppRoutes`. No longer imports `App` or `styles.css`.
- `frontend/src/app/routing/paths.ts`: route paths.
- `frontend/src/app/routing/AppRoutes.tsx`: `BrowserRouter` and the routes, built from `APP_PAGES`, inside `SessionGate`.
- `frontend/src/app/routing/RequireSignedIn.tsx`: guard that sends signed-out users to `/login`.
- `frontend/src/app/routing/RequireSignedOut.tsx`: guard that sends signed-in users to the dashboard, or to a same-origin `redirect`.
- `frontend/src/app/navigation/appPages.ts`: `APP_PAGES`, the single list of destinations (only Dashboard for now).
- `frontend/src/app/layout/AppLayout.tsx`: composes `AppShell`, `NavList` and `UserMenu`.
- `frontend/src/app/pages/DashboardPage.tsx`: dashboard with the welcome empty state.
- `frontend/src/app/pages/NotFoundPage.tsx`: "Page not found" with a link to `/`.

**users module**

- `frontend/src/features/users/types.ts`: session states (`checking`, `checkFailed`, `signedIn`, `signedOut`), sign-in and sign-out status and error fields.
- `frontend/src/features/users/redux/actions.ts`: session check, sign-in and sign-out request, success and failure actions.
- `frontend/src/features/users/redux/reducer.ts`: pure transitions for the session check, sign-in and sign-out.
- `frontend/src/features/users/redux/sagas.ts`: `takeLatest` for the session check, `takeLeading` for sign-in and sign-out, and mapping of API failures to messages.
- `frontend/src/features/users/redux/selectors.ts`: typed selectors.
- `frontend/src/features/users/components/LoginForm.tsx` and `LoginForm.module.scss`: redesigned form with validation, pending and error states.
- `frontend/src/features/users/components/SignInPage.tsx`: the sign-in page.
- `frontend/src/features/users/components/SessionGate.tsx`: waits for the session check and shows its loading and error states.
- `frontend/src/features/users/components/UserMenu.tsx` and `UserMenu.module.scss`: user menu with the email and "Sign out", plus progress and error.
- `frontend/src/features/users/index.ts`: public API (`SessionGate`, `SignInPage`, `UserMenu`, session actions, `PUBLIC_PATHS`).

**Shared code**

- `frontend/src/shared/api/apiFailure.ts`: classifies an axios failure (unauthorised, invalid credentials, network, other) without business rules.
- `frontend/src/shared/ui/**`: every component and SCSS partial listed in the Summary table. The `.module.scss` files hold the component styles. `AppShell.module.scss` and `Button.module.scss` were also adjusted so the banner fits at 320 px.

**End-to-end tests**

- `frontend/e2e/helpers.ts`: shared actions and assertions: sign in and out, network throttling and blocking, request counting, menus, Tab navigation, visible-focus and contrast checks.
- `frontend/e2e/users.spec.ts`: rewritten for the new markup. Every earlier guarantee is kept, and sign-in and sign-out states are added.
- `frontend/e2e/app.spec.ts`: new. Session check, guards, history, deep links, not-found.
- `frontend/e2e/layout.spec.ts`: new. Sidebar and drawer, navigation, dashboard, landmarks, skip link, Escape.
- `frontend/e2e/keyboard.spec.ts`: new. Full keyboard journeys on desktop and mobile.
- `frontend/e2e/accessibility.spec.ts`: new. axe WCAG 2.1 AA for 10 UI states in both themes.
- `frontend/e2e/design-system.spec.ts`: new. Tokens, live theme switch, non-text contrast, visible focus.
- `frontend/e2e/responsive.spec.ts`: new. 320, 360 and 1280 px fit and reachability, and a 120-character email.

## Tests

Command (the stack was started fresh with `docker compose -f docker-compose.e2e.yml down -v` before the run):

```
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v
```

Result: **84 passed, 0 failed** (Chromium, 8 workers, 31.0 s). This run came after the two obsolete files were deleted. The stack was then removed with `down -v`.

## Static analysis

Command: `docker compose run --rm frontend npm run qa`. **Exit code 0.** It runs `format:check`, `lint`, then `analyse` (typecheck, then cpd).

| Tool | Result |
|---|---|
| Prettier (`prettier --check .`) | "All matched files use Prettier code style!" **0 errors** |
| ESLint (`eslint --max-warnings=0 .`: React, Hooks, jsx-a11y strict, SonarJS, typescript-eslint strict type-checked, import-x module rules, check-file naming) | **0 errors, 0 warnings** |
| TypeScript (`tsc -p tsconfig.json && tsc -p tsconfig.node.json && tsc -p e2e/tsconfig.json`) | **0 errors** |
| jscpd (`jscpd src e2e`) | 67 files (22 scss, 26 tsx, 19 typescript), 3,258 lines, **0 clones** |
| Production build (`npm run build`) | Succeeds (sizes in the Summary) |

Approved exceptions: none. No tool config, script or suppression was weakened or added. The only change to `eslint.config.js` adds plain `.css` imports to the forbidden-import list (`NO_CSS_IMPORTS`), which enforces the SCSS-only standard. No plain `.css` source files remain.

## Task coverage

| Task | Proof |
|---|---|
| T-1 (BE) | Not an FE task (no backend change) |
| T-2 Dependencies | `package.json`/lock; Docker install and `vite build` succeed. `users.spec` "every request goes to the app origin" (no third-party origin) |
| T-3 Tokens and themes | Static: literals only in `_tokens.scss`. `design-system.spec` "sign-in and dashboard take background, text and font from the tokens" and "the theme follows the operating system, live, and nothing is stored" |
| T-4 Shared UI components | `design-system.spec` "fields and buttons are operated by keyboard with visible focus" and "the sign-in form is filled and sent by keyboard with visible focus" (both themes). `keyboard.spec` desktop and mobile journeys. ESLint module boundaries (`shared` imports no features or app code) |
| T-5 Routing and guards | `app.spec` "a reload waits for the session check without leaving the URL", "a signed-out visit waits for the session check, then goes to sign-in", "signed out, the dashboard is never rendered", "after sign-out, back shows no protected content", "signed in, the sign-in page sends to the dashboard", "back right after sign-in shows no usable sign-in form", "a deep link to sign-in works signed out", "a deep link and a reload of the dashboard keep the URL", "back and forward show the matching page, title and focus". `users.spec` "a redirect parameter never leaves the app" |
| T-6 Session check error | `app.spec` "a failed session check offers a retry instead of signing out" and "without a session the check ends on sign-in, with no error". `accessibility.spec` session-check loading and error states |
| T-7 Sign-in page | `users.spec` "the sign-in form has labelled, required fields and meets WCAG 2.1 AA", "Enter signs in with one request and lands on the dashboard", "empty or malformed input is not sent", "while signing in the button is disabled, progress is announced and repeats are ignored", "a wrong password is announced, sets no session and can be corrected", "an unreachable server is announced and a retry works once back online" |
| T-8 Layout and navigation | `layout.spec` "the navigation is a sidebar beside the main content, without a menu button", "the sidebar marks the current page and links only to the dashboard", "the navigation is behind a menu button that opens and closes it", "choosing the current page closes the menu and keeps the dashboard", "the menu marks the current page and links only to the dashboard" |
| T-9 User menu and sign-out | `users.spec` "the user menu shows the user and signs out" (desktop and mobile), "signing out twice while pending sends one request and announces progress", "a failed sign-out keeps the user signed in, and a retry signs out", "signing out after the session ended elsewhere leads to sign-in without an error", "a reload after the session ended leads to sign-in" |
| T-10 Dashboard empty state | `layout.spec` "the dashboard welcomes the user and offers no action yet" |
| T-11 Not-found | `app.spec` "an unknown URL signed in shows not-found with a link to the dashboard" and "an unknown URL signed out shows not-found, and its link ends on sign-in". `responsive.spec` "not-found fits the width" |
| T-12 Page semantics | `layout.spec` "every page has one main and one level-1 heading; the layout adds banner and navigation", "the layout has banner and main landmarks and one level-1 heading", "the skip link is the first stop and moves focus to main", "Escape closes the user menu and returns focus to its button", "Escape closes the menu and returns focus to the menu button". `app.spec` "back and forward show the matching page, title and focus" |
| T-13 Responsive | `responsive.spec` at 320, 360 and 1280 px: "sign-in, with and without an error, fits the width", "the dashboard and its menus fit the width, and sign-out works", "not-found fits the width". At 320 and 360 px: "a 120-character email wraps and stays in the accessibility tree" |
| T-14 Existing e2e guarantees | `users.spec`: form accessibility, announced wrong password with no cookie, "the token stays in an HttpOnly cookie, out of JavaScript, URL and storage" (cookie flags, `document.cookie`, storage), "the session survives a reload", sign-out ends it, "the API refuses requests without a session" (401) |
| T-15 New e2e tests | All the specs above. Mobile specs set their viewport. Slow and failing states come only from network conditions (see Summary). 84 of 84 pass |
| T-16 Accessibility in both themes | `accessibility.spec` "… meets WCAG 2.1 AA" in light and dark for 10 states (sign-in, sign-in error, sign-in loading, session-check loading, session-check error, dashboard, open mobile menu, open user menu, sign-out error, not-found; 20 tests). `design-system.spec` "field borders and the focus indicator have 3:1 contrast" and "navigation icons have 3:1 contrast" in both themes |
| T-17 Code standards | Static analysis above. `npm run qa` exits 0 (Prettier, ESLint, tsc and jscpd all report 0 errors) and there are no plain `.css` source files |
| T-18 Documentation | This file: "Design system (T-18)" in the Summary |
| T-19 (verifier) | Not an FE task |
