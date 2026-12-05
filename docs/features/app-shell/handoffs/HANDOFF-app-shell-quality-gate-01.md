# Handoff 01: app-shell, quality-gate

## 1. Project goal

Run the `quality-gate` stage for feature `app-shell` (fix iteration 0) and write `docs/features/app-shell/quality-gate.md`.

- Frontmatter: `feature: app-shell`, `stage: quality-gate`, `status: PASS|FAIL|BLOCKED`, `findings: { critical, high, medium, low }`, plus `responsible: be|fe|both` on FAIL.
- Sections: `## Metrics`, `## Findings` (one per line: `[severity] file:line — problem — rule violated — required action`), `## Decision`.
- Metrics: requirements proven by integration/e2e tests (BE/FE), P0/P1 coverage, endpoints and pages with success and failure paths tested, matrix coverage, open findings per review, static analysis errors per tool (BE and FE), duplication percentage (phpcpd, jscpd).
- The agent is read-only on code. It writes only inside `docs/features/app-shell/`. No git state changes.

## 2. Current implementation state

`quality-gate.md` is not written yet. Measurements and the test-to-matrix review are complete. The source code review is still open.

### Measured results (this session)

Backend, `docker compose run --rm backend composer qa`: all clean.

| Tool | Result |
|---|---|
| PSR-4 check | 6955 classes, 0 errors |
| PHP-CS-Fixer | 0 of 18 files to fix |
| PHPStan | no errors |
| PHPMD | 0 (the chain continued past it) |
| Deptrac layers | 0 violations, 0 errors, 40 allowed |
| Deptrac contexts | 0 violations, 0 errors |
| phpcpd | no clones (0% duplication) |
| PHPUnit | OK, 22 tests, 96 assertions |

Frontend, `docker compose run --rm frontend npm run qa`: all clean.

| Tool | Result |
|---|---|
| Prettier | 0 errors |
| ESLint (`--max-warnings=0`) | 0 errors, 0 warnings |
| TypeScript (3 tsconfigs) | 0 errors |
| jscpd | 67 files, 3258 lines, 0 clones, 0.00% duplication |

E2E, `docker compose -f docker-compose.e2e.yml run --rm --build e2e`: 84 passed, 0 failed (31.3 s).

### Review gate findings (open)

| Review | Status | critical | high | medium | low |
|---|---|---|---|---|---|
| code-review-be.md | PASS | 0 | 0 | 0 | 0 |
| code-review-fe.md | PASS | 0 | 0 | 2 | 4 |
| security-review.md | PASS | 0 | 0 | 2 | 2 |

- FE medium: `fe-changes.md:14` and `:84` wrongly say a `redirect` parameter is honoured. The security review reports the same thing as a low.
- FE medium: `frontend/src/features/users/redux/sagas.ts:37-56`, duplicated fetch-and-store logic in two sagas. AGENTS.md rates a DRY violation in sagas **high**, so judge this severity independently after reading the file. If it is rated high, the gate is FAIL with `responsible: fe`.
- FE lows: `SessionGate.tsx:37`, `UserMenu.tsx:23`, `Card.tsx:11`, `Brand.tsx:3`.
- Security mediums: no login throttling (`backend/config/packages/security.yaml:18`) and no security headers (`frontend/nginx.conf:10`). Both are existing gaps, put out of scope with human approval (plan.md risks, ADR-11).
- Security low: `frontend/src/app/store.ts:14`, Redux devTools enabled in production.

### Checks already clean

- `git diff main --stat -- backend/` shows no backend file.
- No `route.fulfill`, `routeFromHAR`, `waitForTimeout`, `.only(`, `.skip(` or `test.fixme` in `frontend/e2e`.
- No `*.test.*`, `*.spec.*`, `*.css`, `*.js` or `*.jsx` under `frontend/src`.
- No `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore` or `prettier-ignore` in `frontend/src` or `frontend/e2e`.
- Suppression search over added lines of `git diff main` (excluding `docs` and the lock file): no match.
- Config diff: `eslint.config.js` only adds the `NO_CSS_IMPORTS` restriction (stricter). `vite.config.ts` adds the ADR-12 build settings. `package.json` adds dependencies only; scripts unchanged. `index.html` adds the color-scheme meta. `tsconfig*.json`, `.prettierrc.json`, `playwright.config.ts` and `docker-compose*.yml` show no diff.
- `.jscpd.json` shows no diff against `main`. ADR-13 and plan expected `"scss"` to be added to its `format` list, but jscpd output already analyses 22 scss files, so SCSS is covered.
- Note: `architecture.md` names `react-router` 7, `package.json` has `^8.5.3` (and `lucide-react` `^1.88.0`). Possible low documentation finding.

### Spec-to-matrix review (all of `frontend/e2e/*.ts` read)

Counts: the matrix covers 35 requirements (19 FR, 16 NFR), all with a row; test types are only `static`, `e2e`, `integration`, `architecture`. The feature adds 0 endpoints; it consumes 3 (`POST /api/login_check`, `GET /api/me`, `POST /api/logout`) and delivers 3 routed pages (sign-in, dashboard, not-found) plus the session-check state. Success and failure paths for these are tested (integration in `SessionTest`/`ApiErrorsTest`, e2e in the specs). Every e2e matrix row has a matching passing test. No P0/P1 requirement was found without evidence at the e2e/integration level.

Small gaps found (candidates for **low** findings):

- `frontend/e2e/users.spec.ts:86`: the FR-5 criterion says "a second click and Enter"; the test presses Enter only. The button is asserted disabled, so the behaviour is covered.
- `frontend/e2e/app.spec.ts:51-63`: the signed-out session-check test does not assert the dashboard is absent during the check (the guard test at `app.spec.ts:95` covers protected content).
- `frontend/e2e/layout.spec.ts:143`: `architecture.md` risks table promises a focus assertion after choosing a drawer destination; none exists (no route change happens today).
- `frontend/e2e/responsive.spec.ts:20-30`: `isDrawn` skips controls with a collapsed box, so a control shrunk to zero size would pass unnoticed.
- `frontend/e2e/helpers.ts:134`: the session check is delayed with `route` + `continue` instead of throttling as the matrix row says; documented in `fe-changes.md`, no response is faked.
- FR-15 "visible active style" is asserted as colour equal to `--color-primary` (`layout.spec.ts:21-27`). Check in `NavList.module.scss` that non-current links look different.

Rows that belong to the verifier stage and have no evidence yet by design: NFR-15 "evidence kept" (the `evidence/` folder), NFR-16 (prod smoke test and `/login` deep link), NFR-11 "dependencies install" in the production image. Report them as pending for verify, not as gate failures.

## 3. Completed tasks

- Read architecture.md, correctness-matrix.md, plan.md, fe-changes.md, be-changes.md, both code reviews, security-review.md, the answered questions file.
- Ran both QA commands and the e2e suite (results above).
- Checked config diffs, suppressions, test strategy.
- Reviewed every e2e spec against the matrix.

## 4. Changed files

Only this handoff file. No code or config was changed. The e2e run writes its ignored report under `frontend/e2e-report/`.

## 5. Important technical decisions

- Run the QA commands exactly as written. A first frontend QA call with an appended `echo` of a shell variable was denied by the permission mode; the plain `docker compose run --rm frontend npm run qa` was allowed.
- The preliminary leaning is PASS (zero critical/high, all thresholds met), subject to the open source review and the severity call on the `sagas.ts` duplication.

## 6. Known bugs

No functional bug found so far. Open items are the review findings and small test gaps listed in section 2.

## 7. Next tasks

1. Read the frontend sources (not yet done): `frontend/src/**/*.{ts,tsx,scss}`. Priority:
   - `features/users/redux/sagas.ts`: decide the severity of the duplication.
   - FR-1 static: colour, spacing, font, radius and shadow literals only in `shared/ui/styles/_tokens.scss`.
   - FR-3 and NFR-12: every shared component has an importer; `shared` imports no `features`/`app`.
   - FR-6 and NFR-8 static: three-branch sign-in error mapping; sign-out ends the session only on success or 401.
   - FR-18 static: `app/navigation/appPages.ts` is the one declaration; layout names no destination.
   - NFR-9 static: no password in state types, reducer or selectors; no secrets.
   - `NavList.module.scss` active style (see section 2).
   - `fe-changes.md:24` says `@use ... as *`, while architecture says `as ds`; check which the modules use.
   - SOLID, hexagonal/DDD, OWASP, WCAG 2.1 AA, loading/error/empty states.
2. Confirm `tests/Architecture/TestStrategyTest` passed (it is part of the 22 PHPUnit tests that passed).
3. Remove the e2e stack: `docker compose -f docker-compose.e2e.yml down -v` (the call was blocked by the handoff, so the stack is still up).
4. Write `docs/features/app-shell/quality-gate.md`.

## 8. Exact place where work was interrupted

After reading the e2e specs, three Bash calls were blocked by the handoff hook and did not run: the e2e stack teardown, printing the frontend TypeScript sources, and printing the SCSS sources. The searches for fake responses, test files, plain CSS/JS files and suppressions did run and found nothing. Resume at step 1 of section 7.
