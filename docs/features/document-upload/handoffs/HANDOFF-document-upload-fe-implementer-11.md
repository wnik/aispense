# HANDOFF document-upload — fe-implementer — 11

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Bulk background uploads, Documents page, document detail, category and vendor
pickers; Playwright e2e tests; `npm run qa` green; write `docs/features/document-upload/fe-changes.md`
(frontmatter + Summary, Changed files, Tests, Static analysis, Task coverage).

**Read first**: this file; then handoff 10 section 5, handoff 07 section 5 (UI facts), handoff 01
section 3/5 if needed. Matrix FE rows: grep `| FE |.*| e2e |` in `correctness-matrix.md` (list in
section 6 below). Plan FE tasks: `plan.md` lines 220-308 (T-27..T-39, T-43).

## 2. Current implementation state

- All `src/` code written and wired. **`npm run qa` exits 0** (Prettier clean, ESLint 0 problems,
  tsc app/node/e2e clean, jscpd 0 clones over 166 files: scss 35, tsx 71, ts 60), run after the
  last code change (the SCSS mixin below).
- 4 document specs (`uploads documents document-details document-extras`): **33 passed** (run
  before lint fixes; lint fixes were behaviour-neutral).
- New specs `bulk-uploads.spec.ts` and `documents-isolated.spec.ts` written, linted, **never run
  yet**. A full e2e run was started in background (output
  `/private/tmp/claude-501/s/208072293607/scratchpad/full1.txt` — the old session's scratchpad; may
  be gone; just rerun). Its result is unknown.
- Missing: an e2e spec for the **category picker (T-43: FR-47, FR-35)** and the **"document
  deleted elsewhere"** path of FR-23 (see section 6). fe-changes.md not written.

## 3. Completed tasks (this session)

- **Drafts filter race fixed** in `features/documents/redux/sagas.ts`: new
  `fetchFirstPage(draftsOnly)` returns `(signal) => Promise.all([fetchDocuments, fetchSummary])`;
  `loadList` puts listLoaded+summaryLoaded; `refresh` (takeLatest `documentsChanged`) now drops
  its page when `selectList` changed meanwhile (`status !== 'succeeded'` or other `draftsOnly`),
  still puts `summaryLoaded`. Imports `DocumentPageDto, SummaryDto`.
- `e2e/document-helpers.ts`: `revealEntry` chains `waitFor(attached, 250)` →
  `scrollIntoViewIfNeeded({timeout:1000})` → true/false (virtualiser unmount no longer throws);
  scroll via `element.scrollBy(...)` (no-param-reassign); `withRateLimitRetry` now exported;
  `isUpload` is a module function; new `expectNoUploadWithin(page, ms, fileNames=[])`
  (`expect(page.waitForRequest(pred,{timeout})).rejects.toThrow(/Timeout/)`) replaces fixed waits
  (sonarjs/no-fixed-wait-in-tests).
- `uploads.spec.ts`: 413/422 test uses `expectNoUploadWithin(page, 2500, [names])`.
- `document-details.spec.ts`: `DETAILS_PUT` renamed `isDetailsPut` (new-cap).
- Deleted `e2e/probe.spec.ts`.
- New `e2e/bulk-uploads.spec.ts` (5 tests, `describe.configure({timeout:300_000})`): 100 dropped
  files (panel total `/of 100 uploaded$/`, 50 rows in grid "Files in this upload", "50 more
  files", Dashboard nav < 2000 ms, total "100 of 100 uploaded", `peak <= 3`, list GETs < 25,
  revealEntry of the last file); many pages (3× Load more → "100 documents shown.", rows in DOM
  < 40, scrollTo bottom → Load more in viewport); keyboard picker + reload (`slowUploads` holds
  POSTs 400 ms via `page.route` + `route.continue()`; after ≥5 done: reload, panel gone, no upload
  in 3 s, stored count (API, prefix) ≥ done and < 100, done entries revealed, unchanged later);
  sign-out mid-batch (no upload after, panel gone after signing in, last file not stored);
  forced 401 on the 4th POST (fulfill 401) → sign-in button shown, no upload in 3 s, no panel.
- New `e2e/documents-isolated.spec.ts` (3 tests, beforeEach signIn + `deleteAllDocuments` via
  API): empty state "No documents yet" + axe, then one completed doc → filter (focus switch, Space)
  → "No documents need details", switch name ends "(0)" + axe; 51 API uploads → Load more by
  Enter keeps focus, second Enter focuses "All documents are shown.", "51 documents shown.",
  oldest revealed, axe; delete dialog (alertdialog "Delete this document?", text names file,
  axe, Cancel → focus back on "Delete document", GET 200; Delete → heading Documents, status
  "<file> was deleted.", empty state, GET doc 404 and `/file` 404).
- `playwright.config.ts`: consts `BULK_SPEC`, `ISOLATED_SPEC` (regex); projects `chromium`
  (testIgnore both), `bulk` (testMatch, fullyParallel false, dependencies chromium), `isolated`
  (dependencies bulk), with a comment.
- `layout.spec.ts`: `expectOnlyDashboardDestination` → `expectBuiltDestinations` (2 links,
  Dashboard + Documents, no "Insights"); two test titles now "...links to the dashboard and
  documents". Nothing else changed. Other old specs have no Documents assertions.
- jscpd SCSS clone fixed: new mixin `outlined-box` (padding space 3, thin border-subtle border,
  radius md) in `shared/ui/styles/_mixins.scss`, used by `FormGroup.module.scss .root` and
  `DocumentDetail.module.scss .row`.

## 4. Changed files

This session: `frontend/src/features/documents/redux/sagas.ts`,
`frontend/src/shared/ui/styles/_mixins.scss`, `frontend/src/shared/ui/form-group/FormGroup.module.scss`,
`frontend/src/features/documents/components/DocumentDetail.module.scss`, `frontend/playwright.config.ts`,
`frontend/e2e/{document-helpers.ts, uploads.spec.ts, document-details.spec.ts, layout.spec.ts}`,
new `frontend/e2e/{bulk-uploads.spec.ts, documents-isolated.spec.ts}`, deleted `e2e/probe.spec.ts`.
Full list for fe-changes.md: `git status --porcelain --untracked-files=all frontend` (≈130 files).
Modified pre-existing files and why: `nginx.conf` (T-27 body limit, streaming, internal
`/app/var/documents/` location), `vite.config.ts` (proxy `changeOrigin:false`, backend
SameOriginRequestSubscriber), `users/redux/sagas.ts` (messages from shared `failureMessage`),
`shared/api/apiFailure.ts` (kinds: validation+field errors, notFound, tooLarge, unsupportedType,
rateLimited+retryAfterMs, retryable), `AppShell.tsx/.module.scss` (`status` slot for the panel),
`Button.tsx/.module.scss` (`danger` variant, `accessibleName`, `disclosure`), `EmptyState.tsx`
(`action`), `TextField.tsx/.module.scss` (date type, inputMode, description, max, maxLength,
server `errorMessage` via FieldMessages), `_mixins.scss`, app wiring (store, rootSaga, appPages,
AppRoutes, AppLayout, pages/DocumentsPage, pages/DocumentPage).

## 5. Important technical decisions

- Rerun subset: `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx playwright
  test e2e/<spec> --reporter=line > <scratchpad>/runN.txt 2>&1` (stack must be up; if the backend
  fails with "A user with this e-mail address already exists." run
  `docker compose -f docker-compose.e2e.yml down -v` first). Full: `... run --rm --build e2e`
  (run_in_background, timeout 1800000), then `down -v`. Grep output for
  `^\s+[0-9]+\) \[|passed|failed|flaky|did not run`.
- Lint/format e2e: `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src e2e
  playwright.config.ts >/dev/null; npx tsc -p e2e/tsconfig.json; npx eslint --fix --max-warnings=0
  src e2e playwright.config.ts"`. Then `docker compose run --rm frontend npm run qa`.
- Upload rate limit: bucket 200, refill 120/min per user; the client retries 429 honouring
  Retry-After (5 attempts) — bulk tests might hit `rate_limited_exhausted`; if so, lower load or
  wait for refill between tests.
- Notes for fe-changes.md: callAbortable rewrite with the CANCEL hook (h09: a `finally` that
  yields during cancel leaked the cancel token as `listLoaded("@...")`); vite proxy
  `changeOrigin:false` and the HTTPS-dev limitation (with `DEV_TLS_DIR` the Origin is
  `https://localhost:5173` while PHP sees http → writes refused 403; the e2e/prod stacks are
  unaffected); React Aria ComboBox with sections crashed React 19.3 dev (filterNodes copies) →
  flat category list with indented subcategories (`ComboBoxOption isNested`); e2e types in the
  comboboxes key by key (`pressSequentially`) because `fill` races the focus-opened menu; refresh
  race fix (this session); deviations: `fileRegistry`/file check inside `uploads/api.ts` (module
  root allows only index/api/types), category labels in `categories/types.ts`, store
  `serializableCheck.ignoredActions: [filesSelected.type]` (File objects in the action payload
  only, never in state), no shared virtual-list component (RAC Virtualizer used directly);
  limitations: FR-9 timeout (120 s) not exercised (same path as network error), nginx 413
  simulated by fulfilling 413 (e2e stack uses Vite dev, not nginx), NFR-38 unknown status via a
  rewritten real list response (single e2e user cannot store an unknown status number), 401 forced
  by fulfilling 401 on one upload, cross-user 404 covered by backend integration tests.

## 6. Known bugs / gaps

- **Missing e2e for T-43 / FR-47 / FR-35 (P0)**: write `e2e/categories.spec.ts` (parallel
  project): open a draft (`openDocument(page, await apiUpload(page, pngFile()))`), combobox
  "Category": open it, options named e.g. "Paliwo, subcategory of Transport" / "Transport, main
  category" (verify the real labels in `categories/components/CategoryOptions.tsx` and
  `categories/types.ts`); count the 18 top-level ("main category") options; type key by key
  (`pressSequentially`) → filtered; unmatched text → "No category matches."; axe open/filtered/
  empty; error state via `page.route('**/api/categories', abort)` before opening the page; 320px
  (`NARROW`) `expectNoHorizontalScroll`; "Add category" → group "New category": "Category name",
  select "Parent category" ("None: top-level category") → "Save category" → selectable at once and
  used on "Save details" (top-level and under a top-level, unique names via `uniqueName`); clash
  (same name twice at same level) → field error. Check the debounce/cancel claim of FR-47 against
  the categories saga (categories may be filtered client-side; then state it).
- **FR-23 "a document deleted elsewhere"**: add a test (e.g. in document-details or isolated):
  open a document, delete it via `page.request.delete`, then save details or press Delete →
  message "This document no longer exists. It may have been deleted." and the list refreshed.
  "Deleting the last entry of a page leads to a valid page" — covered loosely by isolated delete
  test (only entry → empty state); mention.
- New bulk/isolated specs unverified (section 2).

## 7. Next tasks (in order)

1. Check result of the full run (or rerun it after `down -v`); fix failures in bulk/isolated specs.
2. Write `e2e/categories.spec.ts` and the deleted-elsewhere test (section 6); run them.
3. Lint/format (section 5), `npm run qa` until exit 0.
4. Full run `docker compose -f docker-compose.e2e.yml run --rm --build e2e` green; record
   passed/failed counts; then `docker compose -f docker-compose.e2e.yml down -v`.
5. Write `docs/features/document-upload/fe-changes.md` (frontmatter `feature: document-upload`,
   `stage: fe`, `status: DONE`; sections Summary, Changed files (every file, one line each),
   Tests (exact command + counts), Static analysis (`npm run qa` per tool as in section 2),
   Task coverage (T-27..T-39, T-43 → spec/test titles; spec test lists via grep `^\s*test\('`
   in e2e/*.spec.ts)). Include section 5 notes.

## 8. Exact place where work was interrupted

Full e2e run was running in background (`docker compose -f docker-compose.e2e.yml run --rm
--build e2e`); `npm run qa` had just passed; was checking matrix FE rows against the specs and
found the T-43 category picker and FR-23 "deleted elsewhere" gaps. No code edit was in progress.
