# HANDOFF document-upload — fe-implementer — 10

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Bulk background uploads, Documents page, document detail, category and vendor
pickers; Playwright e2e tests; `npm run qa` green; write `docs/features/document-upload/fe-changes.md`
(frontmatter + Summary, Changed files, Tests, Static analysis, Task coverage).

**Read first**: handoff 09 sections 3, 5 (callAbortable fix, combobox facts), handoff 08 sections 3
and 5 (vite proxy, debug method, UI facts), handoff 07 sections 3 and 5 (spec plan for bulk and
isolated specs, UI facts), handoff 01 sections 3 and 5. Matrix FE rows: grep `| e2e` in
`correctness-matrix.md`. Plan FE tasks: `plan.md` lines 220-308 (T-27..T-39, T-43).

## 2. Current implementation state

- All `src/` code is written and wired. Last run of the 4 document specs (`uploads documents
  document-details document-extras`, run4): **30 passed, 3 failed**; two of the three are fixed in
  the specs since then (section 3), one is being investigated (section 6).
- `frontend/e2e/probe.spec.ts` (throwaway debug spec) still exists; must be removed at the end.
- Not done: `bulk-uploads.spec.ts`, `documents-isolated.spec.ts`, `playwright.config.ts` projects,
  `layout.spec.ts` update, lint/format/tsc of e2e, a green full e2e run, `npm run qa`, fe-changes.md.

## 3. Completed tasks (this session)

- **Fixed the React dev crash** (`childNodes is not supported`, then `Should not already be
  working.`): root cause is React Aria's ComboBox filtering of a collection **with sections**
  (`filterNodes` in RAC 1.23 replaces section nodes by plain `{...node, childNodes}` copies);
  React 19.3's dev performance-track prop diff (`logComponentRender` → `addObjectDiffToProperties`)
  then reads the throwing `childNodes` getter on the previous CollectionNode. After the crash React
  is broken and RAC's aria-hidden on the rest of the page is never removed (so getByRole found
  nothing → the "Save details" / option timeouts). Fix: no sections any more.
  `categories/components/CategoryOptions.tsx` now renders a flat list (top-level option, then its
  subcategories with `isNested`); `shared/ui/combo-box-field/ComboBoxOption.tsx` got
  `isNested?: boolean` (class `nestedOption`, indented); `ComboBoxField.module.scss` lost
  `.section`/`.header`, gained `.option, .nestedOption {...}` and `.nestedOption { padding-left:
  space 5 }`; `ComboBoxSection.tsx` **deleted** (via `docker compose run --rm --no-deps frontend rm`).
  ComboBoxField doc comment updated. Verified with probe: no page errors. Dev-only issue (prod
  build has no prop diff) but worth one line in fe-changes.md.
- **axe `label-content-name-mismatch`** on item move buttons: `documents/components/RowActions.tsx`
  names now start with the visible text: `Move up ${name}`, `Move down ${name}` (doc comment
  added). Spec updated: `document-extras.spec.ts` uses `'Move up item 2'`. All 5 extras tests pass.
- **VendorPicker "New vendor" prefill**: RAC empties the controlled input when the list closes
  without a choice (Escape/blur), so the typed name was lost. `vendors/components/VendorPicker.tsx`
  keeps `typedName` (last non-empty typed text) and passes it as `initialName` to VendorAdder.
  Spec `document-details.spec.ts` new-vendor test: fill name → expect "No vendor matches." →
  press Escape → click "New vendor" (the open list hides the rest of the page from a11y tree).
- `document-details.spec.ts`: `chooseCategory` uses `pressSequentially` (Playwright `fill` right
  after focus races with the focus-opened menu and loses the text; key-by-key typing works);
  vendor-search test waits for the first `/api/vendors` response before typing more
  (`page.waitForResponse`), then asserts aborted[0] contains `q=Lidl+P&` and searches[2]
  `q=Lidl+PL&` (saga verified correct: exactly one abort).
- `uploads.spec.ts` `onUploadOf`: non-target requests use `route.fallback()` (was `continue()`,
  which skipped the earlier file's handler → 413 test got "Done").
- `document-helpers.ts` `revealEntry`: each step waits up to 250 ms for the link
  (`link.waitFor({state:'attached', timeout:250})`) — fixes "No list entry" right after reload.
- `documents.spec.ts` filter-cancel test clicks the visible label `page.getByText(FILTER)` (the
  visually hidden input is covered by the track span; pointer users click the label).

## 4. Changed files

This session: `frontend/src/features/categories/components/CategoryOptions.tsx`,
`frontend/src/shared/ui/combo-box-field/{ComboBoxOption.tsx, ComboBoxField.tsx,
ComboBoxField.module.scss}`, deleted `frontend/src/shared/ui/combo-box-field/ComboBoxSection.tsx`,
`frontend/src/features/documents/components/RowActions.tsx`,
`frontend/src/features/vendors/components/VendorPicker.tsx`, e2e: `document-details.spec.ts`,
`document-extras.spec.ts`, `uploads.spec.ts`, `documents.spec.ts`, `document-helpers.ts`,
`probe.spec.ts` (throwaway). Earlier: handoffs 09/08/07 section 4, handoffs 02-06 section 4.

## 5. Important technical decisions

- Everything in handoff 09 section 5 / 08 section 5 / 07 section 5 still applies. Rerun subset:
  `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx playwright test e2e/<spec>
  --reporter=line > /private/tmp/claude-501/s/103836114887/scratchpad/runN.txt 2>&1`, Grep for
  `^\s+[0-9]+\) \[chromium\]|^\s+Error:|Locator:|waiting for|passed|failed`. Page snapshot of a
  failure: `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e sh -c "sed -n '/Page
  snapshot/,/Test source/p' e2e-report/artifacts/<dir>/error-context.md | head -80"`.
- API ordering verified: GET /api/documents?limit=3 and ?status=details_missing both newest first.
- Keep fe-changes.md notes: callAbortable fix (h09), vite proxy changeOrigin false + HTTPS-dev
  Origin limitation (h08), RAC sections dev crash → flat category list, Playwright `fill` vs
  focus-opened combobox (tests type key by key), deviations listed in h07 task 7.

## 6. Known bugs

- **Investigating**: `documents.spec.ts:112` "the drafts filter shows only drafts..." →
  `revealEntry` did not find the new draft after pressing Space on the filter; the snapshot shows
  the filtered list scrolled to the oldest drafts (89 drafts), i.e. the new draft was never seen.
  API is correct (probe). Suspects: (a) a race in `documents/redux/sagas.ts`: `refresh`
  (takeLatest `documentsChanged`) runs `loadFirstPage` with the *old* draftsOnly and can put
  `listLoaded` after `loadList` of the new filter (no shared cancellation) — consider running
  refresh through the same takeLatest/cancel as listRequested, or ignore stale pages by checking
  draftsOnly in the saga before `put`; (b) the virtualised list/scroll position kept from the
  unfiltered list. Was about to run `documents.spec.ts --repeat-each=3` to see if it is flaky.
- `document-details.spec.ts:102` (JPY/KWD) last failed at `revealEntry` → `scrollIntoViewIfNeeded`
  timeout (link attached but the virtualiser unmounted it while scrolling?). Consider
  `link.scrollIntoViewIfNeeded()` replaced by returning the row after `expect(link).toBeVisible()`
  or catching and continuing the loop. Recheck after the revealEntry change.
- Unlinted e2e files (handoff 07 section 6), `layout.spec.ts` still expects Dashboard only.

## 7. Next tasks (in order)

1. Resolve section 6 (drafts filter test, JPY/KWD revealEntry); rerun the 4 specs until green.
2. Remove `frontend/e2e/probe.spec.ts`: `docker compose run --rm --no-deps frontend rm e2e/probe.spec.ts`.
3. Write `e2e/bulk-uploads.spec.ts` and `e2e/documents-isolated.spec.ts`; update
   `playwright.config.ts` projects (handoff 07 section 5).
4. Update `layout.spec.ts` (Dashboard + Documents, no "Insights").
5. `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src e2e >/dev/null; npx tsc -p e2e/tsconfig.json; npx eslint --fix --max-warnings=0 src e2e"` until clean
   (if `sh -c` is denied: `npm run format`, `npm run lint:fix` separately).
6. Full run `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then
   `docker compose -f docker-compose.e2e.yml down -v`.
7. `docker compose run --rm frontend npm run qa` until exit 0.
8. Write fe-changes.md (section 5 notes).

## 8. Exact place where work was interrupted

Had read `documents/redux/reducer.ts` and `documents/redux/sagas.ts` to explain the drafts filter
failure; was about to run `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx
playwright test e2e/documents.spec.ts --reporter=line --repeat-each=3 > .../run5.txt 2>&1` to see
whether it is flaky, then decide on the saga race fix (section 6 a).
