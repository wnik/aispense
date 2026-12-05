---
feature: app-shell
stage: fe-review
status: PASS
findings: { critical: 0, high: 0, medium: 2, low: 4 }
---

# Frontend code review: app-shell

## Summary

**Verdict: PASS.** There are no critical or high findings. The frontend follows `architecture.md`:

- Components are presentational and only dispatch actions. No component imports `api.ts`.
- State lives in a pure reducer, and the password is never stored in it.
- Side effects run in `typed-redux-saga` sagas with `yield*`. The session check uses `takeLatest`, and sign-in and sign-out use `takeLeading` (ADR-6).
- Failures are classified once in `shared/api/apiFailure.ts` (ADR-5), and the messages match D-4, D-5 and D-6.
- Guards derive redirects from state with `replace`. `RequireSignedOut` reads no query parameter (NFR-9, ADR-3).
- `APP_PAGES` is the single list of destinations (FR-18). The routes, the sidebar and the mobile drawer are built from it.
- `shared/` imports no feature or app code.

Security: there is no `dangerouslySetInnerHTML`, no secret and no `console`. JavaScript never reads, stores or sends the token: the session uses only the HttpOnly cookie. The e2e test "the token stays in an HttpOnly cookie, out of JavaScript, URL and storage" proves this, and `localStorage` appears only in e2e assertions.

TypeScript: `src` has no `.js`, `.jsx` or plain `.css` source files, no `any`, no non-null assertions and no `as` casts.

Design literals appear only in `_tokens.scss`, plus the single `48rem` breakpoint in `_breakpoints.scss`.

**Tests, run by the reviewer:** I ran `docker compose -f docker-compose.e2e.yml run --rm --build e2e`: **84 passed, 0 failed** (Chromium, 8 workers, 31.5 s). Then `docker compose -f docker-compose.e2e.yml down -v` removed the stack. The e2e code has no `route.fulfill`, `waitForTimeout`, `.only` or `.skip`. Slow and failing states come only from network conditions (CDP throttling, `setOffline`, `route.abort`, and a delayed `route.continue`).

**Static analysis, run by the reviewer:** `docker compose run --rm frontend npm run qa` exited 0.

| Tool | Result |
|---|---|
| Prettier | "All matched files use Prettier code style!" (0 errors) |
| ESLint (`--max-warnings=0`; React, Hooks, jsx-a11y strict, SonarJS, typescript-eslint strict type-checked, import-x, check-file) | 0 errors, 0 warnings |
| TypeScript (`tsconfig.json`, `tsconfig.node.json`, `e2e/tsconfig.json`) | 0 errors |
| jscpd | 67 files (22 scss, 26 tsx, 19 typescript), 3,258 lines, 0 clones |

**Config and suppression check** (`git diff main...HEAD`):

- `eslint.config.js` only adds the `NO_CSS_IMPORTS` pattern to `no-restricted-imports`. This tightens the rules and is approved by ADR-13.
- `vite.config.ts` adds the CSS Modules naming, `cssCodeSplit`, `cssMinify: 'lightningcss'`, `cssTarget` and `reportCompressedSize` settings that ADR-12 specifies.
- `tsconfig*.json`, `.prettierrc.json`, `.jscpd.json` and the `qa` scripts are unchanged.
- There is no new `eslint-disable`, `@ts-ignore`, `@ts-expect-error` or `jscpd:ignore`.

## Findings

- [medium] docs/features/app-shell/fe-changes.md:14 and :84 — the document says a `redirect` parameter is honoured ("A `redirect` parameter can only point inside the app" and "or to a same-origin `redirect`"). The code reads no query parameter (`frontend/src/app/routing/RequireSignedOut.tsx:8-21`), as NFR-9 and ADR-3 require — artifacts must describe the code accurately (AGENTS.md "Fill artifacts in completely") — correct both lines so they say a signed-in user always goes to the dashboard and no query parameter is read.
- [medium] frontend/src/features/users/redux/sagas.ts:37-56 — `checkSessionSaga` and `loadCurrentUser` both run `put(currentUserLoaded(yield* call(fetchMe)))` and differ only in error handling — DRY (duplicated stateful saga logic, outside the business rules) — extract one `fetchAndStoreCurrentUser` effect that both sagas call, or have `checkSessionSaga` reuse the success path.
- [low] frontend/src/features/users/components/SessionGate.tsx:37 — `sessionError ?? ''` can render an empty `role="alert"`, because `UsersState` allows `sessionError: null` while `sessionStatus` is `checkFailed` — clean code: explicit types (a discriminated union fits better than independent nullable fields) — model the session as a discriminated union that carries the message in `checkFailed`, or use a fixed fallback message.
- [low] frontend/src/features/users/components/UserMenu.tsx:23 — `{user?.email}` renders "Signed in as" with nothing after it when `currentUser` is null. This cannot happen behind `RequireSignedIn`, but the code does not say so — clean code: explicit types and intention-revealing code — render the "Signed in as" line only when `user` is set.
- [low] frontend/src/shared/ui/card/Card.tsx:11 — renders a `<div>`, but `architecture.md` describes Card as a `<section>` surface. This contract deviation is harmless, with no WCAG impact, because no Card here has an accessible name — keep code consistent with the architecture contract — align the element with `architecture.md` or update the architecture note in a later stage.
- [low] frontend/src/shared/ui/brand/Brand.tsx:3 — imports `APP_NAME` from `shared/ui/page/appName.ts`, a sibling component's folder — cohesion and naming (a product constant belongs with the brand or in a neutral shared file) — move `appName.ts` to `shared/ui/brand/`, or to a neutral shared location, and import it from there in both `Brand` and `Page`.

## Task coverage

I confirmed every test named below in my own e2e run (84/84 passed). T-1 (backend) and T-19 (verifier) are not FE tasks.

| Task | Implemented | Tested | Evidence |
|---|---|---|---|
| T-2 Dependencies | yes | yes | `package.json`/lock; `users.spec` "every request goes to the app origin" |
| T-3 Tokens and themes | yes | yes | `_tokens.scss`, `_theme.scss` (`light-dark()`); `design-system.spec` token and live theme-switch tests |
| T-4 Shared UI components | yes | yes | `shared/ui/*` on react-aria-components; `design-system.spec` keyboard and visible-focus tests; `keyboard.spec` desktop and mobile journeys; ESLint module boundaries |
| T-5 Routing and guards | yes | yes | `AppRoutes`, `RequireSignedIn`, `RequireSignedOut`, `SessionGate`; 9 `app.spec` routing and history tests; `users.spec` "a redirect parameter never leaves the app" |
| T-6 Session check error | yes | yes | `SessionGate` `checkFailed` branch with retry; `app.spec` "a failed session check offers a retry instead of signing out"; `accessibility.spec` session-check loading and error states |
| T-7 Sign-in page | yes | yes | `SignInPage`, `LoginForm`; `users.spec` form, validation, pending, wrong-password and offline tests |
| T-8 Layout and navigation | yes | yes | `AppLayout`, `AppShell`, `MenuDrawer`, `NavList`, `APP_PAGES`; `layout.spec` sidebar and drawer tests |
| T-9 User menu and sign-out | yes | yes | `UserMenu`, `logoutSaga` (`takeLeading`); `users.spec` sign-out on desktop and mobile, double click, failure and retry, session ended elsewhere |
| T-10 Dashboard empty state | yes | yes | `DashboardPage`, `EmptyState`; `layout.spec` "the dashboard welcomes the user and offers no action yet" |
| T-11 Not-found | yes | yes | `NotFoundPage`; `app.spec` signed-in and signed-out not-found tests; `responsive.spec` "not-found fits the width" |
| T-12 Page semantics | yes | yes | `Page` (title, h1, focus), `SkipLink`; `layout.spec` landmark, skip-link and Escape tests; `app.spec` back and forward with title and focus |
| T-13 Responsive | yes | yes | `responsive.spec` at 320, 360 and 1280 px, and the 120-character email test |
| T-14 Existing e2e guarantees | yes | yes | `users.spec` HttpOnly cookie and no token in JS, URL or storage; session survives a reload; sign-out ends it; 401 without a session |
| T-15 New e2e tests | yes | yes | `app`, `layout`, `keyboard`, `accessibility`, `design-system`, `responsive` and `users` specs: 84/84 pass, with no fake responses |
| T-16 Accessibility in both themes | yes | yes | `accessibility.spec` axe WCAG 2.1 AA for 10 states × 2 themes; `design-system.spec` 3:1 non-text contrast tests |
| T-17 Code standards | yes | yes | `npm run qa` exits 0 (Prettier, ESLint, tsc, jscpd), run by the reviewer; no `.css`/`.js`/`.jsx` sources and no suppressions |
| T-18 Documentation | yes | yes | `fe-changes.md` "Design system (T-18)" section. It contains the `redirect` inaccuracy recorded as a medium finding |
