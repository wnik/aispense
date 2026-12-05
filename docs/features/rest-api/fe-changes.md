---
feature: rest-api
stage: fe
status: DONE
---

# Frontend changes: rest-api

## Summary

The `users` module now uses the REST resources from `architecture.md`. Sign-in is `POST /api/sessions`, which answers 204 and sets the `__Host-jwt` cookie. Sign-out is `DELETE /api/sessions/current`, which answers 204 and clears the cookie. The session check is `GET /api/users/me`, which answers 200 with `{email, roles}`. Only `api.ts` changed in code. Its function names (`login`, `logout`, `fetchMe`) stayed the same, so the sagas, reducer, actions, selectors and components did not change, and neither does what the user sees. The JWT is still never read or stored by JavaScript.

The end-to-end suite now uses the new paths through shared constants in `e2e/helpers.ts`, and the request counts also check the HTTP method. A new spec, `e2e/api-docs.spec.ts` (T-14, P2), opens the dev-only Swagger UI at `/api/docs`. It checks that all three operations are listed, that every asset loads from the app origin and that no request fails. It also checks that `/api/docs/openapi.json` is an OpenAPI 3.1 document.

This session continued from handoff 01, and the handoff matched the code. The one pending item, the strict-mode failure in `api-docs.spec.ts`, is fixed: the operation-name pattern is now anchored at the end, so it matches only the operation's expand button.

## Changed files

- `frontend/src/features/users/api.ts`: new path constants `SESSIONS_PATH`, `CURRENT_SESSION_PATH` and `CURRENT_USER_PATH`. `PUBLIC_PATHS` is now the two session paths. `logout()` uses `api.delete`. The doc comments name the new endpoints. `LOGIN_PATH`, `LOGOUT_PATH` and `ME_PATH` are removed.
- `frontend/src/features/users/types.ts`: comments name `POST /api/sessions` and `GET /api/users/me` (no type change).
- `frontend/src/features/users/redux/sagas.ts`: one comment changed from `/me` to `/users/me` (no code change).
- `frontend/e2e/helpers.ts`: new constants `SESSIONS`, `CURRENT_SESSION`, `CURRENT_USER` and `SESSION_CHECK_ROUTE`. `delaySessionCheck` and `blockSessionCheck` use the new route. `recordOrigins(page)` moved here from `users.spec.ts` so it can be shared without a jscpd clone.
- `frontend/e2e/users.spec.ts`: uses the shared constants. Request counts check `POST /api/sessions` and `DELETE /api/sessions/current`. The 401 test uses `GET /api/users/me`. "The session survives a reload" also checks for exactly one `GET /api/users/me`. The origin test uses `recordOrigins`.
- `frontend/e2e/app.spec.ts`: `page.unroute` uses `SESSION_CHECK_ROUTE`.
- `frontend/e2e/design-system.spec.ts`: `page.unroute` uses `SESSION_CHECK_ROUTE`.
- `frontend/e2e/api-docs.spec.ts` (new): browser check of the dev-only Swagger UI and the OpenAPI 3.1 spec (T-14).

## Tests

Command:

```
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v
```

Result: **86 passed, 0 failed** (30.3s, Chromium, 8 workers), against the real app, API and in-memory MySQL. The first attempt in this session did not run any tests: the backend failed to start because the e2e stack from the previous session was still up and the test user already existed ("A user with this e-mail address already exists."). After `down -v`, a clean run passed. The stack was then torn down with `down -v`.

No API answer is stubbed. The existing `page.route` uses in `helpers.ts` only delay (`continue`) or abort the real session-check request, to show the loading and network-error states, as they did before this feature.

## Static analysis

Command: `docker compose run --rm frontend npm run qa`. Exit code 0.

- Prettier (`prettier --check .`): "All matched files use Prettier code style!"
- ESLint (`eslint --max-warnings=0 .`, including the import-x module rules and the check-file naming rules): no output, 0 errors and 0 warnings.
- TypeScript (`tsc -p tsconfig.json && tsc -p tsconfig.node.json && tsc -p e2e/tsconfig.json`): no errors.
- jscpd (`jscpd src e2e`): "Found 0 clones". scss: 22 files, tsx: 26, typescript: 20, with 0 duplicated lines and tokens.

No config or script was changed and no suppression was added. There are no exceptions.

## Task coverage

| Task | Delivered | Proven by |
|---|---|---|
| T-12 (P0): `users` module on `POST /sessions`, `DELETE /sessions/current`, `GET /users/me` | `src/features/users/api.ts` (+ comments in `types.ts` and `redux/sagas.ts`) | `e2e/users.spec.ts`: "Enter signs in with one request and lands on the dashboard", "a wrong password is announced, sets no session and can be corrected", "the token stays in an HttpOnly cookie, out of JavaScript, URL and storage", "the session survives a reload", "the API refuses requests without a session", "the user menu shows the user and signs out (desktop/mobile)", "signing out twice while pending sends one request and announces progress", "a failed sign-out keeps the user signed in, and a retry signs out", "signing out after the session ended elsewhere leads to sign-in without an error", "a reload after the session ended leads to sign-in"; `e2e/app.spec.ts` session-check tests. A search of `frontend/` finds no `login_check`, `/logout` or `/api/me` left. |
| T-13 (P0): e2e suite moved to the new paths, counts check the method | `e2e/helpers.ts`, `e2e/users.spec.ts`, `e2e/app.spec.ts`, `e2e/design-system.spec.ts` | Full suite 86/86 passed, including `accessibility.spec.ts` (axe WCAG 2.1 AA on every page and state, light and dark), `keyboard.spec.ts`, `layout.spec.ts` and `responsive.spec.ts`, which show the UI behaviour is unchanged |
| T-14 (P2): browser check of Swagger UI | `e2e/api-docs.spec.ts` | "Swagger UI lists every operation and loads only from the app origin", "the spec the page loads is an OpenAPI 3.1 document" |
| T-15 (P1): frontend quality and notes | this file | `npm run qa` exit 0 (see Static analysis) |
