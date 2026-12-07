# HANDOFF document-upload — fe-implementer — 12

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Bulk background uploads, Documents page, document detail, category and vendor
pickers; Playwright e2e tests; `npm run qa` green; write `docs/features/document-upload/fe-changes.md`
(frontmatter `feature: document-upload`, `stage: fe`, `status: DONE`; sections Summary, Changed
files, Tests, Static analysis, Task coverage).

**Read first**: this file, then handoff 11 sections 5 (notes for fe-changes.md, commands) and 7.
Matrix FE rows: grep `| FE |.*| e2e |` in `correctness-matrix.md`. Plan FE tasks: `plan.md`
lines 220-308 (T-27..T-39, T-43).

## 2. Current implementation state

- All `src/` code written and wired (no src change this session yet). Last `npm run qa` exit 0 was
  in session 11; must be rerun after the fixes below.
- Full e2e run at session start (before this session's edits): 117 passed, 2 failed (both fixed
  below), 8 did not run (bulk + isolated projects depend on chromium, so they were skipped:
  **bulk-uploads.spec.ts and documents-isolated.spec.ts are still never verified**).
- Subset now: `documents.spec.ts` + `document-details.spec.ts` all pass; `categories.spec.ts` 4 of 5
  pass; the first test fails on **real axe violations** (section 6).
- e2e stack is UP (do not `down -v` unless the backend refuses start-up; then `down -v` first).

## 3. Completed tasks (this session)

- `e2e/document-helpers.ts`: new exports `detailsForm(page)`, `categoryField(page)` (combobox
  "Category", **exact: true**: otherwise it also matches the "Parent category" select),
  `chooseCategory(page, search, option)` (moved out of document-details.spec.ts for jscpd/DRY);
  `revealEntry` now first scrolls the grid to the top (`list.evaluate(el => el.scrollTo(0,0))`):
  it only searched downwards, so a newer entry above an earlier revealed one was never found
  (cause of the full-run failure "the amount takes as many decimals...").
- `e2e/document-details.spec.ts`: uses the moved helpers (local `detailsForm`/`chooseCategory`
  removed); stays under 300 lines (ESLint max-lines applies to e2e too).
- `e2e/documents.spec.ts`: removed "the draft count follows the server..." (raced with parallel
  tests) and `serverDraftCount`; added **"a document deleted elsewhere shows a clear message and
  refreshes the list"** (FR-23): upload by API, open via list row link, wait for the h2 file name,
  `page.request.delete` → 204, change Kind to invoice → alert "This document no longer exists. It
  may have been deleted.", `countRequests(page,'GET',DOCUMENTS_API)` polled > 0 (list refresh),
  axe, click "Back to Documents" (the Alert's action is a sibling of the `role=alert` <p>, not
  inside it), entry link count 0. Imports `countRequests`, `entryLink`. PASSES.
- `e2e/documents-isolated.spec.ts`: added "the draft count follows the server after a draft is
  completed" (2 API drafts → switch name ends "(2)"; apiComplete one; Dashboard → Documents →
  "(1)"). Imports apiComplete, apiCreateVendor, apiSystemCategoryId, mainNavigationLink. Not run yet.
- New `e2e/categories.spec.ts` (5 tests, chromium project): TOP_LEVEL_LABELS (18 Polish labels);
  helpers `categoryOptions`, `openPicker` (waits "Loading categories…" gone, focus combobox,
  ArrowDown, listbox visible; pointer click/toggle button did not open reliably right after load),
  `addCategory(name, parentLabel)`, `saveWithChosenCategory` (API vendor, amount 120.00, date,
  vendor option), `savedCategory(id)` via GET document. Tests: (1) both levels + level names +
  in-memory filter with no GET /api/categories while typing + keyboard select + "No category
  matches." + axe open/filtered/empty — FAILS on axe; (2) top-level "Prezenty" chosen at 320px
  (NARROW, no horizontal scroll) saved as `gifts` — passes; (3) categories GET aborted → alert
  "We couldn't load the categories." + axe, unroute, "Try again" (in detailsForm) → picker works
  — passes; (4) own top-level category selectable at once, saved, visible after reload — passes;
  (5) `fuel` under Transport → field error "A system category with this name already exists
  here." focused + axe, then own subcategory "<name> — Transport" saved with parent `transport`
  — passes. (Backend: same own name twice → 200 existing, no field error; only a system-name
  clash is 422.)

## 4. Changed files

This session: `frontend/e2e/{document-helpers.ts, document-details.spec.ts, documents.spec.ts,
documents-isolated.spec.ts}`, new `frontend/e2e/categories.spec.ts`. Full list for
fe-changes.md: `git status --porcelain --untracked-files=all frontend`; reasons for modified
pre-existing files are in handoff 11 section 4.

## 5. Important technical decisions

- Commands: handoff 11 section 5. Subset run: `docker compose -f docker-compose.e2e.yml run --rm
  --no-deps e2e npx playwright test e2e/categories.spec.ts --reporter=line`.
- `expect(...)` with a strict-mode violation fails immediately (no retry) — the screenshot then
  shows the moment of the click, not a hang.
- FR-47 "debounced, cancelled input": the category list is loaded once per session and filtered
  in memory (architecture Data flow: "category typing filters the tree in memory (no request)");
  the test proves no request while typing. State this in fe-changes.md.
- To read a Playwright trace there is no unzip/python in the e2e image; avoid.

## 6. Known bugs

axe violations with the category list open (categories.spec.ts test 1), both real WCAG issues:

1. **label-content-name-mismatch** (2.5.3 Label in Name): `CategoryOptions.tsx` gives options an
   `aria-label` ("Paliwo, subcategory of Transport") that does not contain the visible text
   ("Paliwo — Transport"). Planned fix: in `shared/ui/combo-box-field/ComboBoxOption.tsx` replace
   the `accessibleName` prop by a visually hidden suffix (e.g. prop `hiddenSuffix`, rendered as
   `<span className={visually-hidden}>, subcategory</span>` after the text; search for an
   existing visually-hidden class/mixin first with Grep `visually|sr-only` in `src/shared`), so
   names become "Transport, main category" and "Paliwo — Transport, subcategory". Then update
   the option names in tests: `document-details.spec.ts` ('Paliwo, subcategory of Transport', 2
   places incl. `fillDetails`), `categories.spec.ts` (`, main category` regex/names, 'Paliwo,
   subcategory of Transport', 'Prezenty, main category', `${name}, main category`), and grep all
   e2e for `subcategory of` / `main category` (document-extras.spec.ts may use them). Keep
   `textValue` = visible text (filtering).
2. **aria-hidden-focus**: while the RAC ComboBox popover is open, react-aria's `useComboBox`
   calls `ariaHideOutside([input, popover])`, putting `aria-hidden="true"` on the header, nav,
   skip link etc., which stay focusable. Was about to inspect
   `node_modules/@react-aria/combobox/dist/useComboBox.mjs` and `@react-aria/overlays`
   `ariaHideOutside` (version, any `inert` option). Options: (a) if the installed version supports
   it, make hiding use `inert`; (b) otherwise this is a library behaviour that the axe rule flags
   — do NOT weaken the axe check or disable rules; if no clean fix exists, set `status: BLOCKED`,
   `escalate_to: human` explaining it (the vendor combobox has the same behaviour). Check first
   whether any existing passing test runs axe with a combobox list open (none found so far).

## 7. Next tasks (in order)

1. Fix section 6 item 1 (src + tests); investigate item 2 and fix or escalate.
2. Rerun `categories.spec.ts` (`--repeat-each=3` showed the other 4 tests stable on the first
   repeat set) and `document-details.spec.ts`, `document-extras.spec.ts`.
3. Lint/format (handoff 11 section 5), then `docker compose run --rm frontend npm run qa` → exit 0.
4. `docker compose -f docker-compose.e2e.yml down -v`, then full run `docker compose -f
   docker-compose.e2e.yml run --rm --build e2e` (run_in_background, output to scratchpad); fix
   bulk/isolated failures; record counts; `down -v`.
5. Write `fe-changes.md` (see handoff 11 section 7 item 5 and section 5 notes; add this session's
   notes: revealEntry from top, draft-count test moved to isolated, categories spec, deleted
   elsewhere test, Label-in-Name fix).

## 8. Exact place where work was interrupted

Just ran `categories.spec.ts --repeat-each=3`: test "the picker lists both levels, names the level
and filters as the user types" fails at its first `expectNoWcagViolations` (list open) with
aria-hidden-focus and label-content-name-mismatch. No code edit in progress; the next action was
inspecting react-aria's `ariaHideOutside` in `node_modules` via
`docker compose run --rm --no-deps frontend sh -c "grep -rn ariaHideOutside node_modules/@react-aria/combobox/dist/ ..."`.
