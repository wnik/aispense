# HANDOFF document-upload — fe-implementer — 15

## 1. Project goal

Run the **fe** stage of feature `document-upload` (fix iteration 1). The human answered **(b)** to
the earlier BLOCKED question (ComboBox `aria-hidden-focus`, T-43 / FR-47): rebuild the category and
vendor pickers as a modal RAC `Select` whose `Popover` holds `Autocomplete` + `SearchField` +
`ListBox` (done in session 14), remove the ComboBox-based `combo-box-field` (no dead code), update
e2e, then finish `docs/features/document-upload/fe-changes.md`.

## 2. Current implementation state

- Select rebuild (session 14) is done and its e2e passes (all 126 chromium tests passed twice in
  this session's full runs).
- `npm run qa` (run this session BEFORE the list fix below): Prettier OK, ESLint 0/0, tsc OK, jscpd
  **4 clones, all between the dead `frontend/src/shared/ui/combo-box-field/*` files and the new
  `search-select-field/*`** (ComboBoxField.module.scss 52-78 ↔ SearchSelectField.module.scss 65-91;
  ComboBoxField.tsx 14-31 ↔ SearchSelectField.tsx 16-35; ComboBoxField.tsx 64-73 ↔
  SearchSelectPopover.tsx 55-64; ComboBoxOption.tsx 25-38 ↔ SearchSelectOption.tsx 25-38). Totals:
  171 files (scss 36, tsx 74, typescript 61), 4 clones, 69 duplicated lines (0.62%).
- `rm` of the three combo-box-field files was tried again this session: **denied** (do not work
  around). So the stage must end `status: BLOCKED`, `escalate_to: human` with blocked_reason:
  "Delete the unused frontend/src/shared/ui/combo-box-field/ (ComboBoxField.tsx, ComboBoxOption.tsx,
  ComboBoxField.module.scss) as the human asked; the fe-implementer may not delete files. jscpd's
  only 4 clones are between these dead files and their replacement; all else is done and tested."
- **Real UI bug found and being fixed** (bulk test "100 dropped files upload 3 at a time while the
  user keeps working" failed twice in full runs, `No list entry for bulk-drop-…-100.png`):
  when the batched refresh (`documentsChanged` → `listLoaded`, replaces the list with the first
  page) lands while the Documents grid is scrolled down, RAC `ListLayout` (react-stately
  `dist/private/layout/ListLayout.mjs` line ~174: rows above the requested rect are skipped as
  estimated space) never renders the new first row: at scrollTop 0 there is a 105 px gap (96+8
  estimate) where row 1 (the newest document) should be, and scrollHeight balloons (44088 px for
  141 rows of 78 px). Proved with diagnostics; the trace showed the API/store data were correct
  (refresh page 1 starts with bulk-100).
- Fix applied and proved: `DocumentList.tsx` keys the `<Virtualizer>` by `entries[0]?.id` (fresh
  layout when a new document becomes the newest) and uses a module-constant `LAYOUT_OPTIONS`.
  With that the bulk test passed alone (`1 passed (6.0s)`).
- **Interrupted**: a Write of `DocumentList.tsx` adding focus keeping was NOT run (see 8).

## 3. Completed tasks

- Format/lint/tsc after session-14 edits: clean.
- e2e helpers: list helpers moved from `e2e/document-helpers.ts` (was > 300 lines) to new
  `e2e/list-helpers.ts` (`documentList`, `entryLink`, `entryRow`, `revealEntry`, private
  `scanForEntry`, `escapeRegExp`); `document-helpers.ts` re-exports them
  (`export { documentList, entryLink, entryRow, revealEntry } from './list-helpers';`), so specs are
  unchanged. `revealEntry` now does repeated passes from the top until `REVEAL_TIMEOUT_MS`
  (30 000) — each pass stops at the list end when there is no "Load more".

## 4. Changed files (this session)

- `frontend/src/features/documents/components/DocumentList.tsx`: `key={entries[0]?.id}` on
  Virtualizer, constant `LAYOUT_OPTIONS = { estimatedRowSize: 96, gap: 8 }` (removed
  ESTIMATED_ROW_PX/ROW_GAP_PX), doc comment explaining the fresh layout.
- `frontend/e2e/list-helpers.ts` (new), `frontend/e2e/document-helpers.ts` (list helpers removed,
  re-export added).
- Plus session 14 files (see HANDOFF-14 section 4).

## 5. Important technical decisions

- Fix the virtualiser bug with a remount keyed by the newest entry id (only changes when a new
  document becomes the newest or the first is deleted / filter changes), not by hacks.
- Focus: a remount drops DOM focus to `body` if a row had focus. Planned mitigation (written but
  NOT saved, see 8): wrap the Virtualizer in `<div ref={wrapper} onFocus onBlur>`; a
  `useFocusKeptAcrossLayouts(layoutKey)` hook (same file, not exported) tracks `hadFocus`
  (onFocus → true; onBlur only when `event.relatedTarget instanceof Node` →
  `currentTarget.contains(relatedTarget)`), and a `useLayoutEffect([layoutKey])` focuses
  `wrapper.current?.querySelector('[role="grid"]')` when `hadFocus && document.activeElement ===
  document.body`. Then add an e2e test (e.g. in `documents.spec.ts` or `uploads.spec.ts`): focus a
  list row by keyboard, `dropFiles(page, [pngFile()])` (dispatchEvent, does not move focus), wait
  until the new file's entry is first (`revealEntry`/entryRow), assert
  `await page.evaluate(() => document.activeElement?.closest('[role=grid]') !== null)` is true;
  run axe. Note in fe-changes that the list scrolls back to the top when a new newest document
  arrives.
- Commands: subset `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx playwright
  test e2e/<spec> --project=<chromium|bulk|isolated> --no-deps -g "<title>" --reporter=line`
  (stack is UP now); format/lint `docker compose run --rm --no-deps frontend sh -c "npx prettier
  --write src e2e playwright.config.ts >/dev/null; npx tsc -p tsconfig.json; npx tsc -p
  e2e/tsconfig.json; npx eslint --fix --max-warnings=0 src e2e playwright.config.ts"`; qa
  `docker compose run --rm frontend npm run qa`; full `docker compose -f docker-compose.e2e.yml
  down -v` then `docker compose -f docker-compose.e2e.yml run --rm --build e2e` (≈3-4 min), then
  `down -v`.

## 6. Known bugs

- **TEMPORARY DIAGNOSTICS STILL IN `frontend/e2e/list-helpers.ts` — REMOVE**: in `scanForEntry`
  a `console.log('DIAG', await list.evaluate(...rows...))` block right after the first
  `scrollTo(0, 0)`; and in `revealEntry` the deadline is `Date.now() + REVEAL_TIMEOUT_MS * 2`
  (restore to `Date.now() + REVEAL_TIMEOUT_MS`). ESLint (no-console) will fail until removed.
- combo-box-field dead files cannot be deleted (section 2) → jscpd 4 clones → BLOCKED/human.
- Last full run results (before the DocumentList fix): 130 passed, 1 failed (the bulk test above),
  4 did not run (rest of bulk + isolated, as dependants of the failure? — in fact 4 of bulk passed;
  "4 did not run" are the isolated project tests, which depend on bulk).

## 7. Next tasks (in order)

1. Remove the diagnostics from `e2e/list-helpers.ts` (section 6).
2. Add the focus keeping to `DocumentList.tsx` (section 5) and the e2e test for it.
3. Format/lint/tsc; `npm run qa` (expect only the 4 combo-box-field clones).
4. Full e2e run (`down -v`, `run --rm --build e2e`), record exact counts; `down -v`.
5. Write `fe-changes.md` (frontmatter BLOCKED/human per section 2; Summary "Fix in this session":
   Select rebuild replacing the ComboBox open issue, the Virtualizer fresh-layout fix with focus
   keeping, revealEntry passes; remove ComboBox notes in "Notes and deviations"
   (`pressSequentially`/`fill` race note, "ComboBox with sections crashed" → "filtered sections of
   RAC collections"); `## Changed files`: `ui/search-select-field/...` instead of
   `ui/combo-box-field/...`, `useFocusFirstInvalid.ts` (selector also `button[data-invalid]`),
   CategoryPicker "select" not "combobox", DocumentList fix, `e2e/list-helpers.ts`; `## Tests`:
   replace the literal `FULL_RUN_RESULT`; `## Static analysis`: real qa output incl. jscpd 4
   clones; `## Task coverage`: T-43 row → "the open category list passes axe and keeps the rest of
   the page inert" (no longer failing), T-34 add "a failed vendor search is reported in the open
   list, which passes axe", T-33 add the new focus test).

## 8. Exact place where work was interrupted

About to Write `frontend/src/features/documents/components/DocumentList.tsx` with the
`useFocusKeptAcrossLayouts` hook and wrapper div (the Write was blocked by the handoff; the file
currently has only the `key={entries[0]?.id}` + `LAYOUT_OPTIONS` fix, which compiles). Diagnostics
in `e2e/list-helpers.ts` still present.
