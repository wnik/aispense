---
feature: app-shell
stage: quality-gate
status: PASS
findings: { critical: 0, high: 0, medium: 4, low: 15 }
---

# Quality gate: app-shell

## Metrics

The QA commands and the e2e suite were run in the first session of this stage, before the context handoff. `git status` shows that no code or config has changed since: only pipeline files under `docs/features/app-shell/` differ.

### Tests

| Suite | Command | Result |
|---|---|---|
| Backend integration and architecture | `composer test`, as part of `composer qa` | 22 tests, 96 assertions, all pass (includes `TestStrategyTest` and `BoundedContextsTest`) |
| Frontend end-to-end | `docker compose -f docker-compose.e2e.yml run --rm --build e2e` | 84 passed, 0 failed |

- Unit tests and test doubles of our own code: 0. There is no `*.test.*` or `*.spec.*` file in `frontend/src`.
- The e2e code has no `route.fulfill`, `routeFromHAR`, `waitForTimeout`, `.only`, `.skip` or `test.fixme`.
- Matrix test types used: `e2e`, `integration`, `architecture`, `static` only.

### Requirement coverage

| Metric | Value |
|---|---|
| Matrix coverage | 35/35 requirements have a row (19 FR, 16 NFR): 100% |
| P0/P1 requirements | 34 (FR-12 is the only P2) |
| P0/P1 behavioural requirements with an `integration` or `e2e` row | 30/30 |
| P0/P1 structural requirements, proven by `static` or `architecture` rows only | 4: NFR-11, NFR-12, NFR-13, NFR-14 |
| Behavioural requirements proven by a passing run at this gate | 29/30; NFR-16 (production smoke test) runs at the verify stage |
| BE: requirements with a BE `integration` row | 7/7 proven (FR-4, FR-6, FR-9, FR-16, FR-17, NFR-7, NFR-9); every named test method exists and passes |
| FE: requirements with an `e2e` row | every `e2e` row has a matching passing test |
| Requirements without a test or undocumented | 0 |

How the threshold "100% of P0/P1 proven by integration or e2e test" was applied: NFR-11 to NFR-14 are properties of the source tree (clean analysis, module structure, code standards, no backend change). A behaviour test cannot observe them, and the artifact contract allows `static` and `architecture` rows. They were checked here: QA runs, the diff against `main`, the import search and a source review.

Pending for the verifier by design, so not counted as findings:

- NFR-16: production smoke test and the `/login` deep link.
- NFR-15: the `evidence/` folder.
- NFR-11: dependency install and build in the production image.
- The saved output of the `static` rows under `evidence/`.

### Endpoints and pages

The feature adds 0 endpoints and 0 commands. It consumes 3 existing endpoints and delivers 3 routed pages.

| Subject | Success path | Failure path |
|---|---|---|
| `POST /api/login_check` | tested | wrong password, offline: tested |
| `GET /api/me` | tested | 401, blocked request: tested |
| `POST /api/logout` | tested | offline, 401, `GET` refused with 405: tested |
| Sign-in page | tested | invalid input, wrong password, offline: tested |
| Dashboard page | tested | signed-out and ended-session redirect: tested |
| Not-found page | tested signed in | tested signed out |

6/6 covered on both paths. A non-401 5xx on sign-in and sign-out is checked statically only (a stated limit in `correctness-matrix.md`). The three-branch mapping is present in `sagas.ts:25-35`, and sign-out ends the session only on success or 401 (`sagas.ts:69-79`).

### Open findings per review

| Review | Status | critical | high | medium | low |
|---|---|---|---|---|---|
| `code-review-be.md` | PASS | 0 | 0 | 0 | 0 |
| `code-review-fe.md` | PASS | 0 | 0 | 2 | 4 |
| `security-review.md` | PASS | 0 | 0 | 2 | 2 |

One security low and one FE medium describe the same `redirect` wording, so it is listed once below.

### Static analysis

| Side | Tool | Errors |
|---|---|---|
| BE | PSR-4 check (`composer dump-autoload --strict-psr`) | 0 |
| BE | PHP-CS-Fixer (PSR-12, PER-CS) | 0 |
| BE | PHPStan | 0 |
| BE | PHPMD | 0 |
| BE | Deptrac layers | 0 violations |
| BE | Deptrac contexts | 0 violations |
| BE | phpcpd | 0 clones |
| FE | Prettier | 0 |
| FE | ESLint (`--max-warnings=0`) | 0 errors, 0 warnings |
| FE | TypeScript (3 tsconfigs) | 0 |
| FE | jscpd | 0 clones |

Duplication: phpcpd 0%; jscpd 0.00% (67 files, 3258 lines, SCSS included).

### Config, suppressions and standards

- New suppressions in `git diff main`: 0.
- Weakened tool config: none. `eslint.config.js` only adds an import restriction; `vite.config.ts` adds build settings from ADR-12; `package.json` adds dependencies and leaves the scripts unchanged.
- `git diff main -- backend/` is empty, so the backend's hexagonal and DDD structure is unchanged.
- Dependency direction: `shared` imports no `app` or `features` code, and `app` reaches the users module through `@/features/users`. Every shared component has an importer.
- Design literals are confined to `shared/ui/styles/` (`_tokens.scss`, plus the one breakpoint in `_breakpoints.scss`).
- Destinations are declared once (`app/navigation/appPages.ts`); the layout names none.
- No password in state types, reducer or selectors; no `dangerouslySetInnerHTML`, storage access, `console` call or secret in `frontend/src`.
- WCAG 2.1 AA: axe reports no violation for the tested states in both themes; keyboard, focus, contrast and reflow tests pass. The current navigation link differs from the others by colour, background and left border (`NavList.module.scss:38-42`).

## Findings

- [medium] backend/config/packages/security.yaml:18 — no login throttling, so passwords can be guessed without limit — OWASP A07 — add `login_throttling` in a follow-up feature. Existing gap, put out of scope with human approval (plan.md risks, ADR-11), so it keeps the security review's medium rating.
- [medium] frontend/nginx.conf:10 — no Content-Security-Policy, HSTS, nosniff or Referrer-Policy headers — OWASP A05 — add the headers before document-upload accepts files. Same approved scope decision as above.
- [medium] docs/features/app-shell/fe-changes.md:14 — lines 14 and 84 say a `redirect` parameter is honoured; the code reads no query parameter (`RequireSignedOut.tsx:8-21`) — artifacts must describe the code accurately — correct both lines.
- [medium] frontend/src/features/users/redux/sagas.ts:66 — `logoutSaga` does not cancel `loadCurrentUser`. A `/api/me` answer that arrives after `sessionEnded` dispatches `currentUserLoaded`, which sets `signedIn` again (`reducer.ts:50-53`). While that call hangs, `takeLeading` also ignores a new sign-in. Found by reading the code, not reproduced; it needs out-of-order or very slow responses, and the API still refuses the ended session — robustness of saga concurrency (FR-9) — race the profile load against `sessionEnded`, or run it outside the `takeLeading` sign-in saga with cancellation.
- [low] frontend/src/features/users/redux/sagas.ts:39 — `checkSessionSaga` and `loadCurrentUser` (line 52) repeat the statement `put(currentUserLoaded(yield* call(fetchMe)))` — DRY — optionally name it as one effect. The FE review rated this medium. AGENTS.md rates a DRY violation in sagas high, so the rating was judged again here: it is one composed statement, the two sagas differ on purpose in error handling, and extracting it would swap one line for one call. It is not treated as duplicated business logic.
- [low] frontend/src/app/store.ts:14 — Redux devTools stay enabled in production, so the extension's action log would show the typed password — OWASP A05 — set `devTools: import.meta.env.DEV`.
- [low] frontend/src/features/users/components/SessionGate.tsx:37 — `sessionError ?? ''` allows an empty alert — explicit types — model the session state as a discriminated union.
- [low] frontend/src/features/users/components/UserMenu.tsx:23 — "Signed in as" can render with no email — intention-revealing code — render the line only when `user` is set.
- [low] frontend/src/shared/ui/card/Card.tsx:11 — renders a `div` where `architecture.md` specifies a `section` — consistency with the architecture contract — align the code or the document.
- [low] frontend/src/shared/ui/brand/Brand.tsx:3 — `APP_NAME` is imported from the `page` component folder — cohesion — move it to a neutral shared location.
- [low] docs/features/app-shell/fe-changes.md:24 — documents `@use ... as *` while the modules use `as ds`; line 33 says `Button` has a pending state, but it only has `isDisabled` — artifact accuracy — correct both lines.
- [low] docs/features/app-shell/architecture.md:466 — names `react-router` 7; `package.json` installs `^8.5.3` — artifact accuracy — record the installed major version.
- [low] frontend/e2e/users.spec.ts:86 — the FR-5 criterion names a second click and Enter; the test presses Enter only (the disabled button is asserted) — test matches its matrix criterion — add the click attempt.
- [low] frontend/e2e/app.spec.ts:51 — the signed-out session-check test does not assert that the dashboard is absent during the check — test matches its matrix criterion (FR-7) — add the assertion.
- [low] frontend/e2e/layout.spec.ts:143 — the focus assertion after choosing a drawer destination, promised in the `architecture.md` risks table, is missing (no route changes with one destination) — documented mitigation not tested — add it when the second page arrives.
- [low] frontend/e2e/responsive.spec.ts:20 — `isDrawn` skips controls with a collapsed box, so a control shrunk to zero size would pass — test strength (NFR-6) — assert the expected controls by name.
- [low] frontend/e2e/helpers.ts:134 — the session check is delayed with `route` and `continue`, while the matrix row says throttling (documented in `fe-changes.md`; no response is faked) — matrix accuracy — update the row's wording.
- [low] frontend/src/shared/ui/loading-status/LoadingStatus.tsx:12 — the `role="status"` element is inserted together with its text, which some screen readers do not announce — robustness of status messages (WCAG 4.1.3, technique ARIA22); the role itself is present — keep the live region mounted and change its content.
- [low] frontend/src/shared/ui/app-shell/MenuDrawer.tsx:25 — only the trigger is hidden from the `md` breakpoint, so a drawer opened on mobile stays open if the window widens (found by reading, not reproduced) — consistency with the architecture layout — close the drawer when the breakpoint is crossed.

## Decision

**PASS.** There are 0 critical and 0 high findings.

- 30/30 behavioural P0/P1 requirements have an `integration` or `e2e` row; 29/30 are proven by a passing run now, and NFR-16 is proven at verify. The 4 structural requirements pass their `static` and `architecture` checks.
- Matrix coverage is 100%.
- 3/3 consumed endpoints and 3/3 pages are tested on success and failure paths. The feature adds no endpoint or command.
- Static analysis reports 0 errors on both sides, duplication is 0%, and no config is weakened and no suppression added.
- Standards are met, apart from the 4 medium and 15 low findings above, none of which blocks the gate.

Two judgements are worth a human's attention: the downgrade of the `sagas.ts` repetition to low, and the stale-profile race (medium), which should be fixed before a later feature shows user data on signed-in pages.
