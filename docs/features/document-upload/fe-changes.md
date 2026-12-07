---
feature: document-upload
stage: fe
status: DONE
---

## Summary

Frontend of the document-upload feature: bulk background uploads with a progress panel that
survives navigation, the Documents page (newest first, keyset "Load more", drafts filter with
count, status per document, loading/empty/filtered-empty/error states), the document page
(required details, optional data, line items, VAT lines, view/download, delete with
confirmation), the two-level category picker with own categories, and the vendor picker with
debounced, cancelled search and find-or-create with NIP check.

Modules (one folder per business module, ESLint-enforced layout):

- `features/uploads`: file checks by content (magic bytes) and size, a per-file idempotency key
  reused on every attempt, a saga queue with 3 concurrent transfers, retries with growing delay
  for network errors, timeouts, 5xx and 429 (honouring `Retry-After`, 5 attempts), no retry for
  other 4xx and "too large", throttled progress, cancellation on sign-out and on 401. `File`
  objects never enter the state or an action (a `fileRegistry` in `uploads/api.ts`, filled by
  the `filesSelected` prepare callback; the action carries only serialisable descriptors).
- `features/documents`: list (keyset cursor, virtualised with the React Aria `Virtualizer`, stale
  requests cancelled), draft count, document detail, details, extras, items and VAT forms, delete.
- `features/categories`: the category tree loaded once per session, Polish labels from a
  front-end map keyed by the stable system names (fallback: the name), add own category.
- `features/vendors`: debounced (`debounce` effect) and cancelled (`takeLatest` + abort) search,
  new vendor with NIP checksum.
- `shared/`: `callAbortable` (axios request cancelled through the saga CANCEL hook),
  `failureMessage`, `apiFailure` kinds, UI components (searchable select, select, confirm
  dialog, drop zone, progress bar, status badge, toggle, live region, form group, field
  messages).

### Fixes in fix iteration 3 (code-review-fe.md)

- **[high] Flaky locator in `document-saves.spec.ts`**: `getByText('Details saved.')` matched
  "More details saved." too by substring. It is now `{ exact: true }` at both places (`:95`
  and `:182`), and the same loose locator is made exact in `document-details.spec.ts` (two
  places) and `categories.spec.ts`, so no test can hit the same strict-mode clash.
- **[medium] A section's status was not tied to its newest change**: the state now counts the
  saves queued or sent and not yet answered per document and section
  (`pendingSaves: Record<id, Record<EditorSection, number>>`). A change adds one, every
  outcome removes one. A section settles (saved or failed) only when the answer leaves no
  newer change of it pending; an older change's refusal is superseded, so it no longer clears
  `requestedKind` and the kind select keeps the newest choice. A successful older answer still
  updates the stored document and the list entry.
- **[medium] `loadDetail` was not ordered with the save queue**: `loadDetail` now first waits
  (`afterPendingSaves`: `select(selectHasPendingSaves, id)`, `take` of the save outcomes)
  until every pending save of that document is answered, then sends the GET. A reopened
  document therefore never loads a state older than a save in flight, and the forms start
  from the saved values. `takeLatest` still cancels the wait when another document is opened.
- **[low] Save queue not torn down on sign-out**: `saveInOrderPerSession` forks `saveInOrder`
  per session and cancels it on `sessionEnded`; its `finally` closes the action channel, so
  changes still queued are dropped and nothing is sent after sign-out (as in the uploads saga).
- **[low] `failureText` hid side effects**: split into the pure `saveFailureMessage(failure)`
  and the saga `handleDeletedMeanwhile(id)` (shows "no longer exists" on the open page or
  reloads the list), called by `save` after `saveFailed` on a 404.
- **[low] `filesSelected` prepare callback with side effects: not changed.** Moving
  `registerFiles` into `UploadDropZone` would make a component import `uploads/api.ts`, which
  the ESLint layer rule (`components → redux → api.ts`) forbids; the component may only use
  `redux/actions.ts` and `redux/selectors.ts`. The prepare callback is the place fix
  iteration 2 chose for medium 2 (no `File` in an action); the registration stays there, the
  action stays serialisable. The architecture's wording (registration in UploadDropZone)
  conflicts with the enforced layer rule; the docs stage should record this.

### Fixes in fix iteration 2 (code-review-fe.md)

- **[high 1] Saves of different sections shared one `takeLeading` and one editor state**: a
  second section saved while the first was running was dropped, and the first answer showed as
  the second's. All document changes (details, more details, items/VAT, kind) now go through
  one `actionChannel` in `saveInOrder` and are sent one at a time, in the order the user made
  them. The editor state is per section (`editor: Record<EditorSection, SectionState>`), so
  each section shows its own saving/saved/error state. `SectionForm` ignores a submit of a
  section that is already saving, so one section is never queued twice.
- **[high 2] Quick kind changes raced (`takeEvery`)**: kind changes are in the same ordered
  queue, so the newest choice is always the last request answered and stored. The select shows
  the chosen kind at once (`detail.requestedKind ?? document.kind`) and keeps keyboard focus
  (it is not disabled while saving, which would drop focus, WCAG 2.4.3).
- **[high 3] An answer arriving after another document was opened updated the wrong page**:
  every change action carries the document `id`; every outcome (`documentSaved`,
  `saveRejected`, `saveFailed`) carries `id` and `section`. The reducer applies an outcome to
  the page only when that document is open; otherwise it only updates the document's list
  entry. `deleted` likewise resets the page only for the open document. A 404 for a document
  that is not open refreshes the list instead of showing "no longer exists" on another page.
- **[medium 1] A failed background refresh replaced the list with an error**: `refresh` now
  puts `refreshFailed` (only while the same filter is shown); the list keeps its entries and
  shows an alert "We couldn't update the list; it may be out of date." with "Try again".
- **[medium 2] `File` objects in an action**: `filesSelected` is built with a `prepare`
  callback that registers the files in the `uploads/api.ts` registry and carries only
  serialisable `SelectedFile` descriptors (`id`, `fileName`, `sizeBytes`). The
  `serializableCheck.ignoredActions` exception in `app/store.ts` is removed.
- **[low 1]** stale `FILE_ACTIONS` comment replaced. **[low 2]** `registeredFile`, `forgetFile`
  and `forgetAllFiles` are called through `yield* call(...)` in the uploads saga.
- **Deviation from architecture.md** (Data flow table "takeLeading per section /
  takeEvery(kind)"): replaced by one ordered `actionChannel` queue, as the review asked. Saves
  of a document no longer run in parallel; each still takes one request, and the queue only
  holds changes the user made on the page.

### Fixes in fix iteration 1

- **Category and vendor pickers rebuilt as a modal searchable Select (human answer (b))**: the
  React Aria ComboBox hid the rest of the page with `aria-hidden` while it was still focusable
  (axe `aria-hidden-focus`, WCAG 4.1.2). The new shared `SearchSelectField` is a
  react-aria-components `Select` whose modal `Popover` holds an `Autocomplete` with a
  `SearchField` and the `ListBox`, so the rest of the page is `inert` while the list is open.
  axe reports no violation with the list open, filtered, without results, and after a failed
  load or search. Nothing else changed: both category levels are listed, a subcategory shows its
  parent ("Paliwo — Transport (subcategory)"), either level can be chosen, own categories can
  be added, and the control is labelled and works by keyboard (Escape first clears the
  search, a second Escape closes the list and returns focus to the button). The list fits a
  320px screen. The vendor search still waits for a pause in typing and cancels stale
  requests. The button carries `data-invalid` (React Aria drops `aria-invalid` from buttons),
  and `useFocusFirstInvalid` also looks for `button[data-invalid]`. No
  `data-react-aria-top-layer`, MutationObserver or axe exclusion is used. The old, unused
  `shared/ui/combo-box-field/` was deleted by the human (this agent may not delete files).
- **New uploads were missing from the top of a scrolled list**: when the batched refresh after
  uploads replaced the list while the Documents grid was scrolled down, React Aria's
  `ListLayout` kept the rows above the view as estimated space and never rendered the new first
  row. Scrolled back to the top, the list showed an empty gap where the newest document should
  be. `DocumentList` now keys the `Virtualizer` by the newest entry's id, so a new newest document
  gets a fresh layout. That layout starts at the top of the list. Layout options are a module
  constant. A remount would drop keyboard focus to the page body, so
  `useFocusKeptAcrossLayouts` (native `focusin`/`focusout` listeners on a wrapper) moves focus
  back into the grid when the list had focus. A new test proves this, and it fails when the
  focus restore is disabled.
- **Earlier in this iteration**: WCAG 2.5.3 Label in Name on category options (a visually
  hidden level suffix after the visible text), and delete returning to Documents
  (`deletion.deletedId`, so opening another document later does not bounce back).
- **e2e robustness**: the list helpers moved to `e2e/list-helpers.ts`. `revealEntry` searches
  the list from the top in repeated passes for up to 30 s, in case a refresh puts newer entries
  above a pass that is still running. "entries are newest first" compares the rows'
  `aria-rowindex`, read while each row was in view, instead of bounding boxes. The virtualiser
  may unmount one row while the other is revealed.

### Notes and deviations

- FR-47 "debounced, cancelled input" for the category picker: the architecture's Data flow says
  category typing filters the tree in memory (no request); the tree is loaded once per session.
  The test proves no `GET /api/categories` is sent while typing. The vendor search is the
  debounced, cancelled request (proved in document-details.spec.ts).
- `callAbortable` was rewritten with the saga CANCEL hook: a `finally` that yielded during
  cancellation leaked the cancel token as a `listLoaded` payload.
- `vite.config.ts` proxy uses `changeOrigin: false` so the backend's same-origin check sees the
  browser's Origin. Limitation: with `DEV_TLS_DIR` (HTTPS dev) the Origin is
  `https://localhost:5173` while PHP sees http and refuses writes with 403; the e2e and
  production stacks are unaffected.
- Filtered sections of React Aria collections crashed the React 19 development build (they are
  plain copies of collection nodes), so the category list is flat, with indented subcategories
  (`SearchSelectOption isNested`) that show their parent.
- The Documents list scrolls back to the top when a new newest document arrives (the fresh
  layout above); keyboard focus stays in the list.
- Deviations from the layout description: the file check and `fileRegistry` live in
  `uploads/api.ts` (the module root allows only `index.ts`, `types.ts`, `api.ts`); category
  labels live in `categories/types.ts`; no shared virtual-list component (the RAC `Virtualizer`
  is used directly by the one list that needs it).
- Test limitations: the 120 s transfer timeout (FR-9) is not waited for in e2e (same retry path
  as a network error, which is tested); nginx 413 is simulated by fulfilling a 413 on one upload
  (the e2e stack serves the app with Vite, not nginx; the real 10 MB limit is exercised through
  the real stack and nginx is checked by the smoke test); an unknown status (NFR-38) is shown
  by rewriting a real list response, because the single e2e user cannot store an unknown status
  number; a 401 during a batch is forced by fulfilling 401 on one upload; cross-user 404 is
  covered by backend integration tests (one e2e user).
- The "draft count follows the server" test runs in the isolated project (its own user), because
  in the shared project parallel tests change the count.

## Changed files

Fix iteration 3 (review findings):

- `frontend/src/features/documents/types.ts`: `pendingSaves` per document and section in the
  module state.
- `frontend/src/features/documents/redux/reducer.ts`: `countSave` counts each change and
  outcome; a section settles and a refused kind is dropped only on the answer to its newest
  change.
- `frontend/src/features/documents/redux/selectors.ts`: `selectHasPendingSaves(state, id)`.
- `frontend/src/features/documents/redux/sagas.ts`: `loadDetail` waits for the document's
  pending saves (`afterPendingSaves`); the save queue runs per session
  (`saveInOrderPerSession`, channel closed on cancel); `failureText` split into
  `saveFailureMessage` and `handleDeletedMeanwhile`.
- `frontend/e2e/document-saves.spec.ts`: exact locators (high finding); the kind test also
  asserts that the answer to the older change shows no "Kind saved." and keeps the newest
  choice while the newer change is sent; new test "a document reopened while its save is
  running shows the saved details".
- `frontend/e2e/document-details.spec.ts`, `frontend/e2e/categories.spec.ts`: "Details
  saved." locators made exact.

Fix iteration 2 (review findings):

- `frontend/src/features/documents/types.ts`: `SectionState`; `editor` per section;
  `list.refreshError`; `detail.requestedKind`.
- `frontend/src/features/documents/redux/actions.ts`: change payloads `{ id, input }` for
  details, extras, lines and kind; outcomes `{ id, section, result }`; new `refreshFailed`.
- `frontend/src/features/documents/redux/reducer.ts`: per-section save state; outcomes and
  `deleted` applied to the page only for the open document; `requestedKind` set and cleared;
  `refreshFailed` keeps the entries.
- `frontend/src/features/documents/redux/selectors.ts`: section view per section;
  `selectRequestedKind`.
- `frontend/src/features/documents/redux/sagas.ts`: `saveInOrder` (`actionChannel` of every
  change, one `call(save)` at a time) replaces the `takeLeading`/`takeEvery` save watchers; save
  outcomes carry id and section; 404 handling per open document; `refresh` puts `refreshFailed`.
- `frontend/src/features/documents/components/DetailsForm.tsx`, `ExtrasForm.tsx`,
  `LinesEditor.tsx`: dispatch the change with the document id.
- `frontend/src/features/documents/components/DocumentHeader.tsx`: the kind select shows the
  requested kind while it is saved; dispatches with the id.
- `frontend/src/features/documents/components/SectionForm.tsx`: a submit while the section is
  saving is ignored.
- `frontend/src/features/documents/components/DocumentsListBody.tsx`: `RefreshNote` alert with
  "Try again" above the kept entries.
- `frontend/src/features/uploads/types.ts`: `SelectedFile` descriptor.
- `frontend/src/features/uploads/api.ts`: `registerFiles(files): SelectedFile[]`.
- `frontend/src/features/uploads/redux/actions.ts`: `filesSelected` with a `prepare` callback.
- `frontend/src/features/uploads/redux/sagas.ts`: items built from descriptors and the batch
  kind; registry access through `call`.
- `frontend/src/features/uploads/index.ts`: `filesSelected` no longer exported (only the drop
  zone inside the module dispatches it).
- `frontend/src/app/store.ts`: the `serializableCheck` exception removed.
- `frontend/e2e/form-helpers.ts` (new): `amountField`, `fillDetails`, `extrasForm`,
  `openMoreDetails`, shared by the details, extras and saves specs (no clones).
- `frontend/e2e/document-details.spec.ts`, `document-extras.spec.ts`: use `form-helpers.ts`.
- `frontend/e2e/document-saves.spec.ts` (new): the three ordering tests (see Tests).
- `frontend/e2e/documents.spec.ts`: new test for a failed background reload.

Earlier iterations, modified (existing files):

- `frontend/nginx.conf`: T-27 body limit for 10 MB plus fields, request streaming, `internal`
  location aliasing `/app/var/documents/` for `X-Accel-Redirect`, security headers kept.
- `frontend/vite.config.ts`: dev proxy with `changeOrigin: false` (backend same-origin check).
- `frontend/playwright.config.ts`: projects `chromium` (parallel), `bulk` and `isolated`
  (serial, own users, after `chromium`), timeouts for the bulk tests.
- `frontend/e2e/layout.spec.ts`: navigation now has Dashboard and Documents.
- `frontend/src/app/store.ts`: registers documents, uploads, categories and vendors reducers
  (default serializability check, no exception since fix iteration 2).
- `frontend/src/app/rootSaga.ts`: starts the four new feature sagas.
- `frontend/src/app/navigation/appPages.ts`: Documents entry.
- `frontend/src/app/routing/AppRoutes.tsx`: `/documents` and `/documents/:id` routes.
- `frontend/src/app/layout/AppLayout.tsx`: renders the upload panel in the shell's status slot.
- `frontend/src/features/users/redux/sagas.ts`: messages from the shared `failureMessage`.
- `frontend/src/shared/api/apiFailure.ts`: failure kinds: validation with field errors, not
  found, too large, unsupported type, rate limited with wait time, retryable.
- `frontend/src/shared/ui/app-shell/AppShell.tsx`, `AppShell.module.scss`: `status` slot for
  the upload panel.
- `frontend/src/shared/ui/button/Button.tsx`, `Button.module.scss`: `danger` variant,
  `accessibleName`, disclosure state.
- `frontend/src/shared/ui/empty-state/EmptyState.tsx`: optional action.
- `frontend/src/shared/ui/text-field/TextField.tsx`, `TextField.module.scss`: date type,
  `inputMode`, description, `max`, `maxLength`, server error via `FieldMessages`.
- `frontend/src/shared/ui/styles/_mixins.scss`: mixins for the new components.

New, app:

- `frontend/src/app/pages/DocumentsPage.tsx`: Documents route page.
- `frontend/src/app/pages/DocumentPage.tsx`: document detail route page.

New, `features/documents`:

- `index.ts`: public API (views, actions the app and uploads need).
- `types.ts`: document, list, status (known values plus a future string), kind, payment, item,
  VAT line types, label maps with neutral fallback, module state (deletion with `deletedId`).
- `api.ts`: list, count, get, update details/extras/items/VAT lines, delete, file URLs.
- `redux/actions.ts`, `redux/reducer.ts`, `redux/sagas.ts`, `redux/selectors.ts`: list with
  cursor and filter, count, detail, section saves, delete (the reducer records the deleted id),
  refresh after uploads (batched).
- `components/DocumentsView.tsx` (+ `.module.scss`): page header, filter toggle with count,
  states.
- `components/DocumentsListBody.tsx`: loading, error, empty, filtered-empty or the list.
- `components/DocumentList.tsx` (+ `.module.scss`): virtualised grid; a fresh layout keyed by
  the newest entry (new uploads appear at the top of a scrolled list) with keyboard focus kept
  in the grid across it.
- `components/DocumentListItem.tsx` (+ `.module.scss`): one entry with its facts per status.
- `components/DocumentStatusBadge.tsx`: status as text.
- `components/DocumentDetail.tsx` (+ `.module.scss`): the document page layout; returns to
  Documents once its own document was deleted (`deletion.deletedId`).
- `components/DocumentHeader.tsx`: file name, status, kind, view and download links.
- `components/DetailsForm.tsx`: required details form (amount, currency, date, vendor,
  category, kind).
- `components/ExtrasForm.tsx`: optional data (number, dates, billing period, payment, place).
- `components/BuyerFields.tsx`: buyer name, NIP, address.
- `components/SectionForm.tsx`, `SectionFeedback.tsx`: shared form section with save state.
- `components/LinesEditor.tsx`: generic list editor used by items and VAT lines.
- `components/ItemsList.tsx`, `ItemFields.tsx`: line items (unit enum, discount, line total,
  VAT rate, category with document default, sum difference).
- `components/VatLinesList.tsx`, `VatLineFields.tsx`: VAT breakdown per rate.
- `components/RowActions.tsx`: move up/down and remove buttons per row.
- `components/DeleteDocument.tsx`: delete with confirmation dialog (no navigation of its own;
  the page navigates, see `DocumentDetail.tsx`).

New, `features/uploads`:

- `index.ts`, `types.ts`, `api.ts` (upload with idempotency key and progress, content and size
  checks, file registry), `redux/actions.ts`, `redux/reducer.ts`, `redux/sagas.ts` (queue,
  concurrency, retries, cancellation), `redux/selectors.ts`.
- `components/UploadDropZone.tsx`: picker and drop area with kind choice.
- `components/UploadPanel.tsx` (+ `.module.scss`), `UploadPanelList.tsx`, `UploadPanelRow.tsx`:
  progress panel with totals, per-file state, retry and dismiss.

New, `features/categories`:

- `index.ts`, `types.ts` (tree, Polish label map), `api.ts`, `redux/actions.ts`,
  `redux/reducer.ts`, `redux/sagas.ts`, `redux/selectors.ts`.
- `components/CategoryPicker.tsx` (+ `.module.scss`): searchable modal select with loading and
  error states (filters the loaded tree in memory).
- `components/CategoryOptions.tsx`: both levels as options with a hidden level suffix.
- `components/CategoryAdder.tsx`, `AddCategoryForm.tsx`: add own category.

New, `features/vendors`:

- `index.ts`, `types.ts`, `api.ts`, `redux/actions.ts`, `redux/reducer.ts`, `redux/sagas.ts`
  (debounced, cancelled search), `redux/selectors.ts`.
- `components/VendorPicker.tsx` (+ `.module.scss`): searchable modal select with the debounced
  server search, its status and error shown in the open list; keeps the last typed name for
  "New vendor".
- `components/VendorAdder.tsx`, `NewVendorForm.tsx`, `AddressFields.tsx`: new vendor with NIP.

New, `shared/`:

- `api/callAbortable.ts`: axios call cancelled with the saga.
- `api/failureMessage.ts`: one user message per failure kind.
- `lib/date.ts`, `lib/decimal.ts` (decimal strings per currency digits, no float),
  `lib/text.ts`, `lib/useDraft.ts`, `lib/useEditableList.ts`.
- `ui/search-select-field/SearchSelectField.tsx` (Select, label, trigger button showing the
  value, field messages), `SearchSelectPopover.tsx` (modal popover: Autocomplete, SearchField
  focused on open, optional search status, ListBox with empty state),
  `SearchSelectOption.tsx` (visible text plus a visually hidden level suffix, nested indent),
  `SearchSelectField.module.scss` (the popover scrolls, the search field stays on top).
- `ui/combo-box-field/` (created earlier in this stage): replaced by `search-select-field` and
  deleted by the human, so it is not part of the change.
- `ui/confirm-dialog/ConfirmDialog.tsx` (+ `.module.scss`).
- `ui/field-messages/FieldMessages.tsx` (+ `.module.scss`).
- `ui/file-drop-zone/FileDropZone.tsx` (+ `.module.scss`).
- `ui/form-group/FormGroup.tsx` (+ `.module.scss`), `ui/form/FormActions.tsx`,
  `ui/form/useFocusFirstInvalid.ts` (focuses the first `[aria-invalid="true"]` field or
  `button[data-invalid]` select).
- `ui/live-region/LiveRegion.tsx` (+ `.module.scss`).
- `ui/progress-bar/ProgressBar.tsx` (+ `.module.scss`).
- `ui/select-field/SelectField.tsx` (+ `.module.scss`).
- `ui/status-badge/StatusBadge.tsx` (+ `.module.scss`).
- `ui/toggle-switch/ToggleSwitch.tsx` (+ `.module.scss`).

New, e2e:

- `frontend/e2e/document-helpers.ts`: API helpers (upload, complete, vendor, category ids),
  file fixtures generated in the test, searchable-select helpers (`selectButton`,
  `selectSearch`, `searchIn`, `chooseCategory`, `chooseVendor`), drop and picker helpers;
  re-exports the list helpers.
- `frontend/e2e/list-helpers.ts`: finding entries in the virtualised list (`documentList`,
  `entryLink`, `entryRow`, `revealEntry` with repeated passes from the top).
- `frontend/e2e/uploads.spec.ts`, `bulk-uploads.spec.ts`, `documents.spec.ts`,
  `documents-isolated.spec.ts`, `document-details.spec.ts`, `document-extras.spec.ts`,
  `categories.spec.ts`.

## Tests

Commands (fresh stack):

```
docker compose -f docker-compose.e2e.yml down -v
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v
```

Fix iteration 3: the full suite was run twice on a clean stack (`run --rm --build e2e`, then
`down -v` after each run), because the review finding was a flaky test:

- Run 1: **141 passed (1.9m), 0 failed, 0 skipped**.
- Run 2: **141 passed (2.0m), 0 failed, 0 skipped**. That is 132 in `chromium` (parallel,
  8 workers), 5 in `bulk` and 4 in `isolated`.

In both runs all four `document-saves.spec.ts` tests passed, including "two sections saved at
once are sent in order and both are kept" (the test that was flaky). The new evidence for the
medium findings:

- "quick kind changes are saved in order and the last one wins" now also waits until the
  second PATCH is sent, which happens only after the first answer is applied. It then asserts
  that "Kind saved." is not shown and the select still shows `bill`. The old reducer showed
  "Kind saved." on the first answer.
- New "a document reopened while its save is running shows the saved details": the details
  PUT is delayed by 1.5 s, and the user goes back to Documents and reopens the document while
  the PUT is in flight. The reopened page shows the saved amount and the status Complete. The
  save events are exactly one request and one response, and the API returns the saved amount.

Every test runs axe with the WCAG 2.1 AA tags on the pages and states it adds.

Fix iteration 2 result: 136 passed (2.2m), 0 failed, 0 skipped.

An earlier full run in this session had 126 passed, 1 failed and 9 did not run (the `bulk` and
`isolated` projects depend on `chromium`). The failure was "entries are newest first and show
their facts per status": it compared the bounding boxes of two rows, and the virtualiser had
unmounted one of them. The test now compares `aria-rowindex` (see Summary), passed alone and
then in the full run above.

To prove the new focus test, the focus restore in `DocumentList` was disabled for one run. The
test "a new upload refreshing the list keeps keyboard focus in the list" then failed (focus on
the page body). With the restore back in place it passes.

## Static analysis

Command: `docker compose run --rm frontend npm run qa` (after `npm run format`): **exit 0**
(fix iteration 3, after all source and e2e changes).

- Prettier (`prettier --check .`): "All matched files use Prettier code style!": 0 errors.
- ESLint (`eslint --max-warnings=0 .`, including import-x module boundaries and check-file
  naming): 0 errors, 0 warnings.
- TypeScript (`tsc -p tsconfig.json && tsc -p tsconfig.node.json && tsc -p e2e/tsconfig.json`):
  0 errors.
- jscpd (`jscpd src e2e`): 171 files (scss 35, tsx 72, typescript 64), 11 536 lines,
  "Found 0 clones.", 0 duplicated lines (0.00%): 0 errors.

No tool config was changed and no suppression was added. There is no approved exception.

## Task coverage

| Task | Tests |
|---|---|
| T-27 nginx | `uploads.spec.ts`: "a file of exactly 10 MB uploads through the real stack", "answers that refuse a file are shown on it and never retried" (413 shown as "too large"); `document-details.spec.ts`: "view and download serve the stored bytes with the cookie only"; nginx itself is exercised by the production smoke test (verifier) |
| T-28 shared UI | covered through every spec below (axe on each state, keyboard use); dialog focus trap/restore/Escape in `documents-isolated.spec.ts`: "deleting asks first; Cancel keeps the document, Delete removes it and its file" |
| T-29 module, failure mapping | `bulk-uploads.spec.ts`: "signing out during a batch stops it and leaves no upload data behind", "an expired session during a batch stops it and asks to sign in again"; `documents.spec.ts`: "a status this version does not know shows a neutral label and no error" |
| T-30 upload queue | `bulk-uploads.spec.ts`: "100 dropped files upload 3 at a time while the user keeps working"; `uploads.spec.ts`: "a network error, a 500 and a 429 are retried with the same key, then succeed", "a dropped first answer is retried with the same key and leaves exactly one document", "a file that keeps failing is marked failed after 5 attempts and can be retried", "answers that refuse a file are shown on it and never retried"; sign-out/401 tests above |
| T-31 selection | `uploads.spec.ts`: "a JPEG, a PNG and a PDF upload in the background and become drafts", "the kind defaults to receipt; invoice and bill are recorded as chosen", "a mixed selection reports each invalid file and uploads the valid ones", "dropping files on the upload area queues them"; `bulk-uploads.spec.ts`: "100 files chosen by keyboard: a reload keeps the uploaded ones and sends no more", "100 dropped files upload 3 at a time…" |
| T-32 progress panel | `uploads.spec.ts`: "the panel stays and keeps counting across pages, by keyboard and accessibly", "a file that keeps failing…" (retry); `bulk-uploads.spec.ts`: "100 dropped files…", "100 files chosen by keyboard: a reload keeps the uploaded ones…" |
| T-33 Documents page | `documents.spec.ts`: "the navigation leads to Documents and marks it current", "entries are newest first and show their facts per status", "the list moves by keyboard and opens a document", "a new upload refreshing the list keeps keyboard focus in the list", "the drafts filter shows only drafts and the count of all drafts", "a slow list shows a loading state", "a failed list shows an error with \"Try again\"", "a failed background reload keeps the list and offers \"Try again\"", "switching the filter cancels the list request still running", "a status this version does not know…"; `documents-isolated.spec.ts`: "a user without documents sees the empty state; a filter without match its own", "the draft count follows the server after a draft is completed", "\"Load more\" by keyboard keeps focus, then the end of the list takes it"; `bulk-uploads.spec.ts`: "after loading many pages the list keeps few rows in the page", batched refresh counted in "100 dropped files…"; `layout.spec.ts` (navigation entries) |
| T-34 details form | `document-saves.spec.ts`: "two sections saved at once are sent in order and both are kept", "quick kind changes are saved in order and the last one wins", "a document reopened while its save is running shows the saved details", "an answer arriving after another document was opened stays with its own document"; `document-details.spec.ts`: "a valid form completes a draft and the list shows the expense", "the amount takes as many decimals as the currency has", "invalid values are marked field by field and keep what was typed", "a complete document opens prefilled, saves edits and keeps its file", "the vendor search waits for a pause in typing and cancels the stale request", "a failed vendor search is reported in the open list, which passes axe", "a new vendor needs a valid NIP and completes the document", "a second submit while saving sends no second request, a failed save can be retried"; own categories in `categories.spec.ts` |
| T-35 optional data | `document-extras.spec.ts`: "number, dates, payment, place and buyer save on a draft and show after reload", "a reversed billing period and a bad buyer NIP are field errors; a complete document saves extras" |
| T-36 items and VAT | `document-extras.spec.ts`: "items are added, edited, reordered by keyboard and removed; the default category shows", "a discount or line total above the product is refused; a printed total that differs saves", "VAT lines are added, edited and removed and persist after reload" |
| T-37 view, download, delete | `document-details.spec.ts`: "view and download serve the stored bytes with the cookie only"; `documents-isolated.spec.ts`: "deleting asks first; Cancel keeps the document, Delete removes it and its file" (the only entry deleted leads to the empty state, a valid page); `documents.spec.ts`: "a document deleted elsewhere shows a clear message and refreshes the list" |
| T-43 category picker | `categories.spec.ts`: "the picker lists both levels, names the level and filters as the user types", "the open category list passes axe and keeps the rest of the page inert" (open, filtered and empty-result states; navigation and form buttons inside an `inert` ancestor), "a top-level category can be chosen and fits a 320px screen", "a failed category load shows an error that can be retried", "an own top-level category is selectable at once and used on save", "an own subcategory is selectable at once, a system name clash is a field error" |
| T-38 e2e suite | all specs above; `layout.spec.ts` expects Dashboard and Documents, no assertion loosened or skipped |
| T-39 quality | `npm run qa` exits 0: Prettier, ESLint, tsc and jscpd (0 clones) clean (Static analysis above); this file |
