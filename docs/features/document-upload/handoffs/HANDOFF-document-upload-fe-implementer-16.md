# Handoff: document-upload, fe-implementer, fix iteration 2

## 1. Project goal

Fix iteration 2 of the `fe` stage. Gate `fe-review` FAILED; fix every critical/high finding in
`docs/features/document-upload/code-review-fe.md` (3 high, 2 medium, 2 low, all frontend), add e2e
tests for them, run `npm run qa` and the e2e suite, then rewrite
`docs/features/document-upload/fe-changes.md` (frontmatter `feature: document-upload`, `stage: fe`,
`status: DONE`; sections Summary, Changed files, Tests, Static analysis, Task coverage) describing
the fixes under "## Changed files" and "## Tests". Do not commit.

## 2. Current implementation state

All source changes for all 7 findings are DONE and `docker compose run --rm frontend npm run qa`
exited 0 after them (Prettier clean; ESLint 0 errors/0 warnings; tsc for tsconfig.json,
tsconfig.node.json and e2e/tsconfig.json 0 errors; jscpd 169 files, 11 218 lines, 0 clones).
The new e2e tests are NOT written yet (see 7), and the e2e suite has NOT been run.

## 3. Completed tasks (review findings)

- [high 1] details/extras/lines saves shared one `takeLeading` + one editor state → now one
  `actionChannel` queue for every change and per-section editor state.
- [high 2] `takeEvery(kindChangeRequested)` race → kind changes go through the same ordered queue;
  the select shows `detail.requestedKind ?? document.kind` while saving.
- [high 3] save response after opening another document → every change action carries the
  document `id`; outcome actions carry `id` + `section`; reducer ignores outcomes for a document
  that is not open (only updates its list entry); `deleted` likewise only resets detail/deletion
  when that document is open.
- [medium 1] refresh failure no longer puts `listFailed`; new `refreshFailed` sets
  `list.refreshError` (only when the same filter is still shown); `DocumentsListBody` shows an
  `Alert` ("We couldn't update the list; it may be out of date. …") with "Try again" above the kept
  entries.
- [medium 2] `filesSelected` now built with a `prepare` callback in `uploads/redux/actions.ts` that
  calls `registerFiles(files)` (api.ts) and carries only serialisable `SelectedFile[]`
  descriptors; the `serializableCheck.ignoredActions` in `app/store.ts` is removed.
- [low 1] stale `FILE_ACTIONS` comment replaced.
- [low 2] `registeredFile`, `forgetFile`, `forgetAllFiles` now called via `yield* call(...)` in
  `uploads/redux/sagas.ts`; `registerFiles` moved out of the saga (into the action's prepare).

## 4. Changed files

- `frontend/src/features/documents/types.ts`: `SectionState`; `editor: Record<EditorSection, SectionState>`; `list.refreshError`; `detail.requestedKind: DocumentKind | null`.
- `frontend/src/features/documents/redux/actions.ts`: `Change<Input> {id, input}` payloads for `detailsSubmitted`/`extrasSubmitted`/`linesSubmitted`/`kindChangeRequested`; `Outcome<Result> {id, section, result}` for `documentSaved`/`saveRejected`/`saveFailed`; new `refreshFailed`.
- `frontend/src/features/documents/redux/reducer.ts`: `idleSection`/`idleEditor` per section; `isOpen(state,id)`, `startSave(section)` (only for the open doc), `endSave`; `kindChangeRequested` sets `requestedKind`; new `addSaveOutcomeCases` (guards by id, clears `requestedKind` when the saved kind matches or the kind save fails); `refreshFailed` case; `listLoaded` clears `refreshError`; `deleted` guarded by `isOpen`.
- `frontend/src/features/documents/redux/selectors.ts`: `sectionView(editor, section)` reads `editor[section]`; new `selectRequestedKind`.
- `frontend/src/features/documents/redux/sagas.ts`: `isAnyOf` `isChange`; `sectionOf`, `sendChange` (uses `payload.id`), `failureText` (404: `documentGone` only if that document is open, else `documentsChanged`), `save(change)`; `saveInOrder` = `actionChannel(isChange)` loop with `call(save, …)`, started by `fork` in `documentsSaga` (replaces the takeLeading/takeEvery save watchers); `isStillShown(draftsOnly)`; `refresh` puts `refreshFailed` on failure; constant `REFRESH_FAILED`.
- `frontend/src/features/documents/components/DetailsForm.tsx`, `ExtrasForm.tsx`, `LinesEditor.tsx`: dispatch `{ id: document.id, input }`.
- `frontend/src/features/documents/components/DocumentHeader.tsx`: select value `shownKind = selectRequestedKind ?? document.kind`; dispatch `kindChangeRequested({ id, input })` when value differs from `shownKind`.
- `frontend/src/features/documents/components/SectionForm.tsx`: submit ignored while `view.isSaving` (no duplicate of a section in the queue).
- `frontend/src/features/documents/components/DocumentsListBody.tsx`: `RefreshNote` component; note shown above the list and the empty states.
- `frontend/src/features/uploads/types.ts`: new `SelectedFile { id, fileName, sizeBytes }`.
- `frontend/src/features/uploads/api.ts`: `registerFiles(files): SelectedFile[]` (no kind).
- `frontend/src/features/uploads/redux/actions.ts`: `filesSelected` with prepare callback → `registerFiles`; imports `@/features/uploads/api`.
- `frontend/src/features/uploads/redux/sagas.ts`: `addFiles` builds `UploadItem`s from descriptors + `selectBatchKind`; `call` wrappers.
- `frontend/src/features/uploads/index.ts`: no longer exports `filesSelected`.
- `frontend/src/app/store.ts`: plain `getDefaultMiddleware({ thunk: false })`.

## 5. Important technical decisions

- Serialising all document mutations in one `actionChannel` (reviewer's suggested option)
  instead of disabling controls: disabling the focused kind select would drop keyboard focus
  (WCAG). Order guarantees the newest change's answer is applied last. This deviates from
  architecture.md's "takeLeading each / takeEvery(kind)" table — explain it in fe-changes.md
  (the review asked for exactly this fix).
- No cancellation of a save when another document opens: the change still reaches its own
  document (id in payload); only the UI update is skipped. No data loss, no wrong-document write.
- `filesSelected` prepare callback is the only way to register files before dispatch without the
  component importing `api.ts` (ESLint layer rule components → redux → api).

## 6. Known bugs

None known in code. E2E not yet run; the previous run (reviewer) passed all chromium tests.
`e2e/document-details.spec.ts` "a document deleted elsewhere…" in `documents.spec.ts` relies on a
kind change 404 → alert on the open page — still supported (`failureText` → `documentGone`).

## 7. Next tasks

1. Create `frontend/e2e/form-helpers.ts` exporting `amountField(page)`, `fillDetails(page, amount,
   currency, vendor)` (moved verbatim from `document-details.spec.ts`, imports `chooseCategory`,
   `chooseVendor`, `detailsForm` from `./document-helpers`), `extrasForm(page)` and
   `openMoreDetails(page)` (moved from `document-extras.spec.ts`). Then remove those local
   functions from both specs, import them from `./form-helpers`, and drop unused imports
   (`Locator`, `chooseVendor` in details spec; check `Locator`/`expect` still used in extras).
2. New `frontend/e2e/document-saves.spec.ts` (signIn in beforeEach), using `page.route(... route.continue())` only to DELAY real requests (existing convention):
   - two sections at once: delay `PUT /api/documents/{id}/details` ~1.5 s; fill details, Save
     details; open More details, fill "Document number", expect "Save more details" enabled, click;
     record request/response events of PUT and PATCH for that id; expect "Details saved." and
     "More details saved."; expect order [PUT req, PUT resp, PATCH req, PATCH resp]; reload →
     amount and document number persisted, status "Complete"; axe.
   - quick kind changes: delay PATCH ~1 s; selectOption('invoice') then ('bill'); select shows
     bill at once; PATCH bodies sent in order invoice then bill, the second only after the first
     answered; "Kind saved."; reload → bill; API GET kind === 'bill'.
   - answer after another document opened: uploads A and B; open A, fill details; hold A's PUT with
     a deferred promise; Save; go to B via in-app navigation ("Back to Documents", `revealEntry`,
     click its link — NOT `page.goto`, which reloads the app); release; wait for the response;
     B's h2 is B's file name, amount field empty, "Details missing", no "Details saved."; API: A
     complete, B details_missing; change B's kind → "Kind saved.", API: B invoice, A receipt.
3. `frontend/e2e/documents.spec.ts`: test "a failed background reload keeps the list and offers
   Try again": upload one file via API, openDocuments, revealEntry; route LIST_ROUTE aborting GET
   only (`route.fallback()` for POST); `dropFiles(page,[pngFile()])`; expect alert text "We
   couldn't update the list" (timeout 20 s); the earlier entry still shown; axe; unroute; click
   "Try again"; dropped entry appears, note gone.
4. `docker compose run --rm frontend npm run format`, then `npm run qa` (must exit 0).
5. `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then
   `docker compose -f docker-compose.e2e.yml down -v`; record passed/failed counts.
6. Rewrite `docs/features/document-upload/fe-changes.md` (read the existing one first and keep its
   task coverage; add an iteration-2 part to Changed files and Tests; paste qa results).

## 8. Exact place where work was interrupted

Step 7.1: the Write of `frontend/e2e/form-helpers.ts` and the edits to
`document-details.spec.ts` / `document-extras.spec.ts` were blocked by the handoff and NOT
applied; both specs are unchanged from the start of this session.
