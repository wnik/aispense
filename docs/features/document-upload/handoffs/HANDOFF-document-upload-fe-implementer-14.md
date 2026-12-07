# HANDOFF document-upload — fe-implementer — 14

## 1. Project goal

Run the **fe** stage of feature `document-upload` (fix iteration 1). The previous session ended
BLOCKED (react-aria ComboBox `aria-hidden-focus` with the list open, T-43 / FR-47). The human
answered **(b)**: rebuild the category picker and the vendor picker as a modal RAC `Select`
whose `Popover` holds an `Autocomplete` with a `SearchField` and the `ListBox`, so the page is
`inert` while open and axe passes in open, filtered, empty-result and error states. Keep all
other FR-47 criteria (two-level tree, subcategory shown with its parent, labelled and keyboard
operable, debounced/cancelled search, either level selectable, own categories, no horizontal
scroll at 320px). Remove the ComboBox-based `combo-box-field` component (no dead code). No hacks
(no `data-react-aria-top-layer`, no MutationObserver, no axe exclusions). Update e2e of both
pickers. Then finish `docs/features/document-upload/fe-changes.md` (status DONE if possible).

## 2. Current implementation state

- New shared component done and working: `frontend/src/shared/ui/search-select-field/`
  `SearchSelectField.tsx` (Select + Label + Button with `SelectValue` render fn showing
  placeholder or `selectedText` + `FieldMessages` + `SearchSelectPopover`; Button gets
  `data-invalid` because RAC filters `aria-invalid` off buttons), `SearchSelectPopover.tsx`
  (Popover > Autocomplete (`filter: contains` from `useFilter` when no `search` prop, else the
  controlled `inputValue`/`onInputChange`) > SearchField aria-label `Search <label>` with
  `Input ref={focusOnOpen}` (stable module function, because jsx-a11y bans autoFocus), optional
  `<p role="status">` searchStatus, ListBox with renderEmptyState), `SearchSelectOption.tsx`
  (ListBoxItem with visible text + visually hidden suffix, `isNested`),
  `SearchSelectField.module.scss` (popover scrolls, not the list, search field sticky: fixes
  axe `scrollable-region-focusable`).
- `CategoryPicker.tsx`, `CategoryOptions.tsx`, `VendorPicker.tsx` switched to it (vendor keeps
  `typedName` = last non-empty search text for the "New vendor" name, because Escape first
  empties the search; empty text "Type to search your vendors." when the query is empty).
- `shared/ui/form/useFocusFirstInvalid.ts`: selector now
  `'[aria-invalid="true"], button[data-invalid]'`.
- e2e updated: `document-helpers.ts` (new `selectButton(page,label)` = details-form button named
  `/ <label>$/`, `categoryField`, `selectSearch`, `searchIn`, `chooseCategory`, `chooseVendor`),
  `categories.spec.ts`, `document-details.spec.ts` (new test "a failed vendor search is
  reported in the open list, which passes axe"; axe in open vendor list; invalid check now
  `toHaveAccessibleDescription(/\S/)` on the select buttons), `document-extras.spec.ts`
  (`button` named `/Item category$/`).
- Last runs (e2e stack is UP, fresh after `down -v`): `categories.spec.ts` +
  `document-details.spec.ts` + `document-extras.spec.ts` chromium: all passed except the inert
  test, which was then fixed → that test alone passed. So expected: 21 passed for those 3 files.
- Prettier, tsc (src + e2e) and ESLint were clean before the last scss/spec edits (rerun).

## 3. Completed tasks

Everything in section 2. The new axe test "the open category list passes axe and keeps the
rest of the page inert" checks open, filtered (waits until the search's
`aria-activedescendant` equals the single option's id — RAC updates it a frame after
filtering, before that it points at a removed option) and empty states, plus `nav a` and
`main form button` being inside an `[inert]` ancestor. The failed-load test opens the empty
list and runs axe. The 320px test checks no horizontal scroll with the list open.

## 4. Changed files

New: `frontend/src/shared/ui/search-select-field/{SearchSelectField.tsx,
SearchSelectPopover.tsx, SearchSelectOption.tsx, SearchSelectField.module.scss}`.
Changed: `frontend/src/features/categories/components/{CategoryPicker.tsx,
CategoryOptions.tsx}`, `frontend/src/features/vendors/components/VendorPicker.tsx`,
`frontend/src/shared/ui/form/useFocusFirstInvalid.ts`, `frontend/e2e/{document-helpers.ts,
categories.spec.ts, document-details.spec.ts, document-extras.spec.ts}`.
To delete (NOT done, see 6): `frontend/src/shared/ui/combo-box-field/{ComboBoxField.tsx,
ComboBoxOption.tsx, ComboBoxField.module.scss}` — no longer imported anywhere.

## 5. Important technical decisions

- Trigger accessible name = value text + label ("Paliwo — Transport Category", RAC
  `aria-labelledby=[valueId, labelId]`); tests locate it by role button `/ <label>$/` and read the
  value with `toHaveText`/`toContainText`.
- Escape in the search field empties it first, the second Escape closes the list (SearchField
  behaviour); focus returns to the button.
- Commands: subset `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx
  playwright test e2e/<spec> --project=chromium --reporter=line`; format/lint
  `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src e2e
  playwright.config.ts >/dev/null; npx tsc -p tsconfig.json; npx tsc -p e2e/tsconfig.json;
  npx eslint --fix --max-warnings=0 src e2e playwright.config.ts"`; qa `docker compose run --rm
  frontend npm run qa`. If the backend fails with "A user with this e-mail address already
  exists", run `down -v` first.

## 6. Known bugs

- **The three `combo-box-field` files cannot be deleted by this agent**: `rm` was denied by the
  permission system (do not work around it, e.g. via docker). They are dead code and
  `SearchSelectOption.tsx`/scss are near-copies of them, so jscpd will most likely report
  clones and `npm run qa` fail. If qa fails only for that, finish `fe-changes.md` with
  `status: BLOCKED`, `escalate_to: human`, `blocked_reason`: "Delete the unused
  frontend/src/shared/ui/combo-box-field/ (ComboBoxField.tsx, ComboBoxOption.tsx,
  ComboBoxField.module.scss) as the human asked; the fe-implementer may not delete files. All
  else is done and tested." (and report the jscpd output). Try `rm` once more first in case the
  permission was granted.

## 7. Next tasks (in order)

1. Run format/lint (section 5) — fix any errors.
2. `docker compose run --rm frontend npm run qa`; record each tool's result.
3. Full run: `docker compose -f docker-compose.e2e.yml down -v`, then
   `docker compose -f docker-compose.e2e.yml run --rm --build e2e` (in background, output to the
   scratchpad); expect all chromium tests pass, then bulk and isolated run as dependants (the
   earlier "9 did not run" should disappear now that no chromium test fails). Then `down -v`.
4. Update `fe-changes.md`: frontmatter (DONE, or BLOCKED per section 6), Summary "Fix in this
   session" (replace the aria-hidden-focus "Open issue" with the Select rebuild; remove the
   ComboBox notes in "Notes and deviations": `pressSequentially`/`fill` race note, ComboBox
   sections crash note → now "filtered sections of RAC collections"), `## Changed files`
   (replace `ui/combo-box-field/...` with `ui/search-select-field/...`, add
   `useFocusFirstInvalid.ts` reason, CategoryPicker "select" not "combobox"), `## Tests`
   (replace the literal `FULL_RUN_RESULT` with exact commands and counts), `## Static analysis`
   (new jscpd counts), `## Task coverage` T-43 row (new test name "the open category list
   passes axe and keeps the rest of the page inert"; T-34 add "a failed vendor search is
   reported in the open list, which passes axe").

## 8. Exact place where work was interrupted

About to run `docker compose run --rm frontend npm run qa` (not run yet) after the last edits
(scss popover scroll, categories.spec activedescendant wait). No code change pending.
