# HANDOFF-app-shell-architect-01

## 1. Project goal

Architecture stage for feature `app-shell` (aispense): design system (tokens, light/dark themes, accessible component library), redesigned sign-in, authenticated layout (sidebar desktop, drawer mobile, user menu with sign-out), client-side routing with guards, dashboard empty state, not-found. Frontend-only; no backend change. Output: `docs/features/app-shell/architecture.md` (frontmatter `status: DONE`) plus the README Mermaid diagram.

## 2. Current implementation state

Both deliverables are written and complete. Only four small text corrections to `architecture.md` were in flight and were NOT applied (see section 8). Everything else is final.

## 3. Completed tasks

- Read research.md, plan.md, correctness-matrix.md, README.md and the whole frontend (`src/`, eslint config, tsconfig, jscpd, index.html, nginx.conf, vite config, e2e/users.spec.ts).
- README.md diagram updated between the markers (Edit only): FE subgraph now has `app` (src/app), `users` (src/features/users), `sharedfe` (src/shared); edges `user --> app`, `app -->|"public API (index.ts)"| users`, `app --> sharedfe`, `users --> sharedfe`, `sharedfe -->|"HTTPS /api + __Host-jwt cookie"| proxy`. Backend nodes unchanged.
- `docs/features/app-shell/architecture.md` written with frontmatter and all 8 required sections, ADR-1..ADR-11.

## 4. Changed files

- `README.md` (diagram block only)
- `docs/features/app-shell/architecture.md` (new)
- this handoff

## 5. Important technical decisions (all in architecture.md)

- ADR-1 react-aria-components wrapped in `src/shared/ui/<kebab>/<Pascal>.tsx` + co-located CSS.
- ADR-2 tokens in `src/shared/ui/theme/tokens.css` with `light-dark()`; breakpoint 48rem only there, driving `--shell-*-display` tokens.
- ADR-3 react-router 7 declarative; `SessionGate` (users) waits for session check; `RequireSignedIn`/`RequireSignedOut` in `src/app/routing`; sagas never navigate.
- ADR-4 `APP_PAGES` in `src/app/navigation/appPages.ts` single declaration.
- ADR-5 `src/shared/api/apiFailure.ts` `toApiFailure`; state adds `checkFailed`, `sessionError`, `logoutStatus`, `logoutError`.
- ADR-6 login switches to `takeLeading`.
- ADR-7 shared `Page` sets title + focuses h1 on mount.
- ADR-8 lucide-react. ADR-9 Dashboard/NotFound in `src/app/pages`. ADR-10 drawer = RAC modal, user menu = RAC popover dialog. ADR-11 no backend change.

## 6. Known bugs

In `architecture.md`, two inaccuracies remain until section 8 is applied:
- Risks table row about `loginRequested` payload claims production builds ship no DevTools connection — wrong: Redux Toolkit enables DevTools in all builds by default.
- `LoginForm.tsx` row says `<form noValidate={false}>` — noise.

## 7. Next tasks

Apply the four edits in section 8, then end the stage (status stays DONE). No other work remains.

## 8. Exact place where work was interrupted

Four `Edit` calls on `docs/features/app-shell/architecture.md` were blocked by the handoff hook. Apply them:

1. Replace the risks row starting `| \`loginRequested\` payload holds the password and is visible in Redux DevTools in development |` with:
   `| \`loginRequested\` payload holds the password and Redux Toolkit connects to the Redux DevTools extension in every build by default, so the action would be visible there | \`app/store.ts\` sets \`devTools: import.meta.env.DEV\` so production builds never expose actions; the password is never stored in state or logged (NFR-9) |`
2. In the users components table, replace `` `<form noValidate={false}>` with`` by `` `<form>` (browser validation on) with``.
3. In the `src/app` table, replace the row `| \`store.ts\`, \`rootSaga.ts\` | unchanged |` with two rows:
   `| \`store.ts\` | unchanged registration; adds \`devTools: import.meta.env.DEV\` so the sign-in action payload is never exposed in production (NFR-9) |` and `| \`rootSaga.ts\` | unchanged |`.
4. In the Overview tree, replace `│   ├── store.ts, rootSaga.ts   (unchanged registration of users)` with `│   ├── store.ts, rootSaga.ts   users registration unchanged; store: devTools only in DEV`.
