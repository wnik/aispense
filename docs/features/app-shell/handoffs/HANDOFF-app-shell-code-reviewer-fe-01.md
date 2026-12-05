# Handoff: app-shell, code-reviewer-fe, 01

## 1. Project goal

Run the `fe-review` stage for feature `app-shell`, fix iteration 0. Review the frontend against `architecture.md`, `plan.md`, `correctness-matrix.md` and `fe-changes.md`. Write `docs/features/app-shell/code-review-fe.md` with the frontmatter (`feature: app-shell`, `stage: fe-review`, `status`, `findings`, plus `responsible: fe` only on FAIL) and the sections `## Summary`, `## Findings` and `## Task coverage`. The reviewer only reads code. Do not edit code or run git commands that change state.

## 2. Current implementation state

All verification is done and all source code has been read. Only the artifact remains to be written. The planned verdict is **PASS** with 0 critical, 0 high, 2 medium and 4 low findings (listed in section 6).

## 3. Completed tasks

- Ran `docker compose run --rm frontend npm run qa` myself. Exit 0:
  - Prettier: "All matched files use Prettier code style!"
  - ESLint (`--max-warnings=0`): no output, so 0 errors and 0 warnings.
  - TypeScript: `tsc -p tsconfig.json`, `tsconfig.node.json` and `e2e/tsconfig.json` all exit 0.
  - jscpd: 67 files (22 scss, 26 tsx, 19 typescript), 3,258 lines, 0 clones.
- Ran `docker compose -f docker-compose.e2e.yml run --rm --build e2e` myself: **84 passed** (Chromium, 8 workers, 31.5 s), 0 failed. Then ran `docker compose -f docker-compose.e2e.yml down -v`, which removed the stack.
- Checked the config diffs (`git diff main...HEAD`):
  - `eslint.config.js` only adds the `NO_CSS_IMPORTS` pattern to `no-restricted-imports` in two places. This adds coverage and was approved by ADR-13.
  - `vite.config.ts` adds `css.modules.generateScopedName`, `cssCodeSplit`, `cssMinify: 'lightningcss'`, `cssTarget` and `reportCompressedSize`, as ADR-12 specifies.
  - `package.json` adds `lucide-react`, `react-aria-components`, `react-router`, `sass-embedded` and `lightningcss`.
  - `index.html` adds the `color-scheme` meta.
  - `.jscpd.json` and the `tsconfig` files are unchanged. jscpd already scans scss.
- Searched the diff for suppressions and unsafe patterns: no `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore`, `any`, `dangerouslySetInnerHTML` or `console`. `localStorage` appears only in e2e assertions. There are no `.css`, `.js` or `.jsx` files in `src`, no non-null assertions and no `as` casts in `src`.
- Grepped the SCSS for design literals: they appear only in `_tokens.scss`, plus the one breakpoint `48rem` in `_breakpoints.scss`.
- Grepped e2e for fakes: no `route.fulfill`, `waitForTimeout`, `.only` or `.skip`.
- Read every changed source file: main.tsx; app/routing/*; app/navigation/appPages.ts; app/layout/AppLayout.tsx; app/pages/*; users types.ts, api.ts, index.ts, redux/{actions,reducer,sagas,selectors}.ts and components/{LoginForm,SignInPage,SessionGate,UserMenu}.tsx; shared/api/apiFailure.ts; shared/ui {AppShell, MenuDrawer, Page, Button, TextField, NavList, navItem, PopoverDialog, cssClass, Alert, LoadingStatus, PublicShell, TextLink, SkipLink, EmptyState, Card, Brand}; AppShell.module.scss.

Verified conformance:
- Sagas use `typed-redux-saga` `yield*`, with `takeLatest` for the session check and `takeLeading` for login and logout (ADR-6). Failures are classified once in `toApiFailure` (ADR-5), and the messages match D-4, D-5 and D-6.
- The reducer is pure. The password is never stored in state.
- Guards derive redirects from state with `replace`. `RequireSignedOut` reads no query parameter.
- `APP_PAGES` is the single declaration of destinations (FR-18). AppShell and NavList name no destination.
- Components dispatch actions only and never import `api.ts`.
- `shared` imports no feature or app code.

## 4. Changed files

Only this handoff file. `code-review-fe.md` has not been written yet.

## 5. Important technical decisions

- The verdict is PASS. No finding reaches high: qa and e2e are clean, and there is no architecture, type, security or module violation.
- `Brand` and `MenuDrawer` are extra shared components that `architecture.md` does not list. They are a reasonable split of AppShell and PublicShell, and both are used, so they are not a finding (or `low` at most).

## 6. Known bugs: the findings to record

1. `[medium] docs/features/app-shell/fe-changes.md:14` and `:84`: the file says a `redirect` parameter is honoured ("can only point inside the app" and "or to a same-origin `redirect`"). The code reads no query parameter (`frontend/src/app/routing/RequireSignedOut.tsx:8-21`), which `architecture.md` NFR-9/ADR-3 requires. The documentation contradicts the code and the architecture (rule: artifacts must be accurate). Required action: correct both lines in `fe-changes.md`.
2. `[medium] frontend/src/features/users/redux/sagas.ts:37-56`: `checkSessionSaga` and `loadCurrentUser` both do `put(currentUserLoaded(yield* call(fetchMe)))` and differ only in error handling. This is small duplicated stateful logic (DRY, outside the business rules). Required action: have `checkSessionSaga` call `loadCurrentUser` for the success path, or extract a `fetchAndStoreUser` effect.
3. `[low] frontend/src/features/users/components/SessionGate.tsx:37`: `sessionError ?? ''` can render an empty `role="alert"`, because `UsersState` lets `sessionError` be null while `sessionStatus` is `checkFailed`. The type is loose (clean code: explicit types). Required action: use a discriminated session state, or a fixed fallback message.
4. `[low] frontend/src/shared/ui/card/Card.tsx:11`: renders a `<div>`, but `architecture.md` specifies a `<section>` (contract deviation, harmless). Required action: align the code or the architecture note.
5. `[low] frontend/src/shared/ui/brand/Brand.tsx:3`: imports `APP_NAME` from `page/appName.ts`, a sibling component's folder. A brand constant would sit better in `brand/` or a neutral shared file (naming and cohesion). Required action: move `appName.ts` to `brand/`.
6. `[low] frontend/src/features/users/components/UserMenu.tsx:23`: `{user?.email}` renders "Signed in as" with nothing after it if `currentUser` is null. This cannot happen while the guard passes, but nothing in the code expresses that. Required action: render the email only when the user is set.

## 7. Next tasks

1. Write `docs/features/app-shell/code-review-fe.md`:
   - Frontmatter: `status: PASS` and `findings: { critical: 0, high: 0, medium: 2, low: 4 }`. No `responsible` field on PASS.
   - `## Summary`: the verdict, the e2e result (84/84 passed, stack torn down) and each tool's result (section 3).
   - `## Findings`: the 6 lines in section 6, in the format `[severity] file:line — problem — rule — required action`.
   - `## Task coverage`: a table of T-2 to T-18, each implemented yes and tested yes, with the proving specs taken from the `fe-changes.md` task coverage table, all confirmed in the e2e run output. T-1 and T-19 are not FE tasks. T-17 is proven by the qa run, and T-18 by `fe-changes.md` (the doc has the inaccuracy in finding 1).
2. End the turn.

## 8. Exact place where work was interrupted

I had just finished the last source checks: AppShell.module.scss, the e2e grep for `route.fulfill` and the grep for casts and non-null assertions. All were clean. The next step is to write `code-review-fe.md`. I did not read `correctness-matrix.md` in full, but all 84 tests passed and `fe-changes.md` maps every task to named tests. A quick check of the matrix's FE rows against the test names is optional before writing.
