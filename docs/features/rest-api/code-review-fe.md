---
feature: rest-api
stage: fe-review
status: PASS
findings: { critical: 0, high: 0, medium: 0, low: 2 }
---

# Frontend code review: rest-api

## Summary

**Verdict: PASS** (0 critical, 0 high, 0 medium, 2 low).

The `users` module now calls the three REST resources exactly as `architecture.md` ("Frontend components", "Data contracts") specifies:

- `login` → `api.post('/sessions')`
- `logout` → `api.delete('/sessions/current')`
- `fetchMe` → `api.get<User>('/users/me')`

`PUBLIC_PATHS` lists the two session paths. `connectSession` (`frontend/src/shared/api/client.ts:28`) compares them by exact `config.url`, and each public URL has only one method. So a 401 from sign-in or sign-out is still not treated as an expired session.

In `frontend/src`, only `api.ts` changed in code. `types.ts` and `redux/sagas.ts` changed only in comments. Components, actions, reducer, selectors, visible strings and state flow are unchanged (`git diff main -- frontend/src`).

Checks:

- **Sagas:** the effects stay `takeLatest` for the session check, and `takeLeading` for sign-in and sign-out. They still use typed `yield*` through typed-redux-saga.
- **Old paths:** a search of `frontend/` finds no `login_check`, `/api/me`, `/logout` API path or `ME_PATH`/`LOGIN_PATH`/`LOGOUT_PATH`.
- **Token:** no code reads, stores or sends the token.
- **Suppressions and configs:** no new `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore`, `test.skip`, `test.only` or `fixme`. `eslint.config.js`, `tsconfig*.json`, `.prettierrc.json`, `.jscpd.json` and `package.json` have no diff against `main`.
- **E2e changes:** the e2e diff only changes paths and adds checks:
  - request counts now also check the method;
  - a new session-check count in "the session survives a reload";
  - `recordOrigins` moved into `helpers.ts`.

  No assertion was removed or weakened.

Static analysis, run by the reviewer with `docker compose run --rm frontend npm run qa` (exit 0):

- Prettier: "All matched files use Prettier code style!"
- ESLint (`--max-warnings=0`, React, Hooks, jsx-a11y strict, SonarJS, import-x, check-file, typescript-eslint strict type-checked): 0 errors, 0 warnings
- TypeScript strict (`tsconfig.json`, `tsconfig.node.json`, `e2e/tsconfig.json`): no errors
- jscpd: "Found 0 clones" (68 files)

End-to-end tests, run by the reviewer with `docker compose -f docker-compose.e2e.yml run --rm --build e2e` (exit 0): **86 passed (32.1s)**, 0 failed, 0 flaky, 0 skipped. Both `api-docs.spec.ts` tests passed. The stack was then removed with `docker compose -f docker-compose.e2e.yml down -v`.

Not applicable in this feature: pagination and virtualization (no list endpoint), and debounced or cancelled inputs (no new input). The existing loading, error and empty states are unchanged, and their e2e and axe tests pass.

## Findings

- [low] frontend/src/features/users/types.ts:14 — the doc comment is now 103 characters, over the Prettier `printWidth` of 100. Prettier does not wrap comments, so it reports nothing — formatting consistency (`.prettierrc.json` printWidth) — wrap the comment onto two lines
- [low] frontend/e2e/api-docs.spec.ts:20 — `operationName(method: string, path: string)` takes a wide `string` method and builds a `RegExp` from a path it does not escape. This works for the three current paths, but a path with a regex metacharacter would silently change the match — clean code: explicit types, a union where one fits — type `method` as the union of the `OPERATIONS` methods (`(typeof OPERATIONS)[number][0]`) and escape regex metacharacters in `path`

## Task coverage

| Task | Priority | Implemented | Tested | Evidence |
|---|---|---|---|---|
| T-12: `users` module on `POST /sessions`, `DELETE /sessions/current`, `GET /users/me` | P0 | yes | yes | `frontend/src/features/users/api.ts:7-28`, matching `architecture.md`. `e2e/users.spec.ts`: sign-in request count, wrong password, cookie and token tests, reload with one `GET /api/users/me`, 401 without a session, sign-out on desktop and mobile, sign-out pending, failed sign-out, sign-out after the session ended. `e2e/app.spec.ts`: session-check tests. All pass. |
| T-13: e2e suite moved to the new paths, counts check the method | P0 | yes | yes | `e2e/helpers.ts` (`SESSIONS`, `CURRENT_SESSION`, `CURRENT_USER`, `SESSION_CHECK_ROUTE`), `users.spec.ts`, `app.spec.ts`, `design-system.spec.ts`. The full suite passes 86/86, with no test removed, skipped or loosened. `accessibility.spec.ts` (axe WCAG 2.1 AA) and `keyboard.spec.ts` pass. |
| T-14: browser check of Swagger UI | P2 | yes | yes | `e2e/api-docs.spec.ts`: "Swagger UI lists every operation and loads only from the app origin" and "the spec the page loads is an OpenAPI 3.1 document". Both pass. |
| T-15: frontend quality and notes | P1 | yes | yes | `npm run qa` exits 0 with zero errors and warnings. Configs are unchanged and no suppression was added. `fe-changes.md` records the changed files and each tool's result. |
