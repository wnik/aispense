# HANDOFF document-upload — fe-implementer — 13

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). All `src/` code and e2e specs exist; finish verification and write
`docs/features/document-upload/fe-changes.md` (a full draft already exists, see section 2).

**Read first**: this file; handoff 11 section 5 (commands, notes) only if needed. Plan FE tasks:
`plan.md` lines 220-308. The draft `fe-changes.md` already holds the notes of handoffs 11/12.

## 2. Current implementation state

- `fe-changes.md` **drafted** with `status: BLOCKED`, `escalate_to: human`, full blocked_reason
  (react-aria combobox `aria-hidden-focus`, section 6), Summary, Changed files, Static analysis,
  Task coverage. The `## Tests` section still holds the literal marker `FULL_RUN_RESULT` that
  must be replaced (section 7). It does not yet mention the delete-navigation fix (section 3)
  or `DocumentDetail`/`types.ts`/`reducer.ts` change reasons for it.
- `npm run qa` passed (exit 0) **before** the delete fix; must be rerun. Results then: Prettier
  "All matched files use Prettier code style!"; ESLint 0; tsc 0 (3 projects); jscpd 167 files
  (scss 35, tsx 71, typescript 61), 0 clones.
- Full run `docker compose -f docker-compose.e2e.yml run --rm --build e2e` (before the delete
  fix): **124 passed, 1 failed** (`categories.spec.ts` "the open category list passes axe (WCAG
  2.1 AA)" — expected, section 6), **9 did not run** (`bulk`, `isolated` projects depend on
  `chromium`). Output: `/private/tmp/claude-501/s/755582660024/scratchpad/full-run-13.txt`.
- Then, against the still-running stack: `... run --rm --no-deps e2e npx playwright test
  --project=bulk --no-deps --reporter=line` → **5 passed**. `--project=isolated --no-deps` →
  3 passed, 1 failed ("deleting asks first…": stuck on "Loading the document…" after Delete) →
  fixed in src (section 3), **not yet rerun**. Never run bulk and isolated together with
  `--no-deps` (they share the e2e user; isolated deletes everything → false failures).
- e2e stack is UP.

## 3. Completed tasks (this session)

- WCAG 2.5.3 Label in Name fix: `shared/ui/combo-box-field/ComboBoxOption.tsx` prop
  `accessibleName` (aria-label) replaced by `hiddenSuffix` rendered as
  `<span className=hiddenSuffix>` (new `.hiddenSuffix { @include ds.visually-hidden; }` in
  `ComboBoxField.module.scss`); `categories/components/CategoryOptions.tsx` uses
  `hiddenSuffix=" (main category)"` / `" (subcategory)"`. Option names are now
  "Transport (main category)", "Paliwo — Transport (subcategory)" (a comma suffix produced
  "Transport , main category" because Chrome adds a space before the out-of-flow span).
  Tests updated in `categories.spec.ts` and `document-details.spec.ts`.
- `categories.spec.ts`: test 1 no longer runs axe with the list open; it ends with Escape →
  listbox gone, input focused, axe passes (closed state). The empty-result check counts only
  options named `/\((main category|subcategory)\)$/` (RAC wraps the empty state in a
  `role=option`). New test "the open category list passes axe (WCAG 2.1 AA)" (open, filtered,
  empty states) — fails only with `aria-hidden-focus` (by design, the escalation).
- Delete bug fix (found by the isolated run): reducer case `deleted` clears `detail`, so
  `DocumentDetail` rendered the loading state and unmounted `DeleteDocument`, whose effect
  navigated to Documents → never navigated. Now: `types.ts` deletion has new
  `deletedId: string | null`; `reducer.ts` `idleDeletion.deletedId = null`, `deleted` sets
  `deletedId: payload.id`; `DeleteDocument.tsx` no longer navigates (no useNavigate/useEffect);
  `DocumentDetail.tsx` uses `useNavigate` + `selectDeletion` and navigates to `DOCUMENTS_PATH`
  in an effect when `deletedId === id` (keyed on id so opening another document later does not
  bounce back).

## 4. Changed files

This session: `frontend/src/shared/ui/combo-box-field/{ComboBoxOption.tsx,
ComboBoxField.module.scss}`, `frontend/src/features/categories/components/CategoryOptions.tsx`,
`frontend/src/features/documents/{types.ts, redux/reducer.ts, components/DeleteDocument.tsx,
components/DocumentDetail.tsx}`, `frontend/e2e/{categories.spec.ts, document-details.spec.ts}`,
`docs/features/document-upload/fe-changes.md` (draft). All already listed in fe-changes.md
"Changed files" (all new files of this feature).

## 5. Important technical decisions

- aria-hidden-focus: react-aria 3.54.0 / react-aria-components 1.23.0 (latest installed)
  `react-aria/dist/private/combobox/useComboBox.mjs` line ~351 calls
  `ariaHideOutside([input, popover])` without options (no `shouldUseInert`); only modal
  `usePopover` uses `{shouldUseInert: true}`, and a modal popover would make the input inert.
  Workarounds (`data-react-aria-top-layer` on regions, MutationObserver setting inert) are hacks;
  axe check not weakened → `status: BLOCKED`, `escalate_to: human` (already in the draft
  frontmatter). The plan's T-43 requires axe clean in open/filtered/empty states, so this is a
  P0 requirement that cannot be met without a human decision.
- Commands: subset `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx
  playwright test e2e/<spec> --reporter=line`; lint/format `docker compose run --rm --no-deps
  frontend sh -c "npx prettier --write src e2e playwright.config.ts >/dev/null; npx tsc -p
  e2e/tsconfig.json; npx eslint --fix --max-warnings=0 src e2e playwright.config.ts"`; qa
  `docker compose run --rm frontend npm run qa`.

## 6. Known bugs

- `categories.spec.ts` "the open category list passes axe (WCAG 2.1 AA)" fails (library
  behaviour, escalated). Because it is in the `chromium` project, a full run skips `bulk` and
  `isolated` (9 tests "did not run"); run those two projects separately with `--no-deps`, one
  after the other, and report both results in `## Tests`.

## 7. Next tasks (in order)

1. Add to the end of the isolated delete test (`e2e/documents-isolated.spec.ts`, after the
   `/file` 404 check) a regression check, and import `entryLink` from `./document-helpers`:
   ```ts
   // Another document opened afterwards in the same visit stays open.
   const other = pngFile();
   await apiUpload(page, other);
   await mainNavigationLink(page, 'Dashboard').click();
   await openDocuments(page);
   await entryLink(page, other.name).click();
   await expect(page.getByRole('heading', { name: other.name })).toBeVisible();
   await expect(page).toHaveURL(/\/documents\/[0-9a-f-]+$/);
   ```
   (check the h2 file-name heading exists; `documents.spec.ts` "deleted elsewhere" waits for
   "the h2 file name").
2. Rerun `--project=isolated --no-deps` → expect 4 passed; also rerun `document-details.spec.ts`
   (uses DeleteDocument area indirectly) quickly.
3. Lint/format, then `npm run qa` → exit 0.
4. `docker compose -f docker-compose.e2e.yml down -v`; full run in background to a scratchpad
   file; expect 124 passed + 1 failed + 9 did not run; then `--project=bulk --no-deps` and
   `--project=isolated --no-deps` sequentially; then `down -v`.
5. In `fe-changes.md`: replace `FULL_RUN_RESULT` with the exact commands and counts (full run,
   bulk, isolated); add the delete-navigation fix to "Fix in this session" and the reasons for
   `DocumentDetail.tsx`/`DeleteDocument.tsx`/`types.ts`/`reducer.ts` (deletedId); update qa
   numbers if jscpd counts change. Keep `status: BLOCKED`, `escalate_to: human`.

## 8. Exact place where work was interrupted

src delete fix done (section 3), not yet tested. Was about to edit
`frontend/e2e/documents-isolated.spec.ts` (next task 1; the edit was NOT applied) and then rerun
the isolated project.
