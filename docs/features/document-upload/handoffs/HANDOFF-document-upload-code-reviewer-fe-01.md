# HANDOFF-document-upload-code-reviewer-fe-01

## 1. Project goal

Stage `fe-review` (agent code-reviewer-fe), feature `document-upload`, fix iteration 1 (this is the
first FE review; the iteration counter came from the BE review FAIL). Output:
`docs/features/document-upload/code-review-fe.md` with the gate frontmatter (`stage: fe-review`,
`status`, `findings`, `responsible: fe` on FAIL) and sections `## Summary`, `## Findings`
(`[severity] file:line — problem — rule — required action`), `## Task coverage` (T-27..T-39, T-43:
implemented yes/no, tested yes/no). Read-only on code. PASS only with 0 critical and 0 high.

## 2. Current implementation state

- Read: `fe-changes.md` (full), architecture.md lines 257–606 (Frontend components, Data
  contracts), plan.md FE tasks (T-27..T-39, T-43, lines 222–308), progress.md.
- Reviewed code: `frontend/src/features/uploads/{api.ts,types.ts,redux/*}`,
  `frontend/src/features/documents/{api.ts,types.ts,redux/sagas.ts,redux/reducer.ts,redux/selectors.ts}`,
  `components/{SectionForm,SectionFeedback,DocumentDetail,DetailsForm,DocumentHeader}.tsx`,
  `shared/api/callAbortable.ts`, `shared/ui/form/FormActions.tsx`, the app-layer diffs
  (`store.ts`, `rootSaga.ts`, `AppRoutes.tsx`, `AppLayout.tsx`, `appPages.ts`, pages),
  `nginx.conf`, `playwright.config.ts`, `vite.config.ts`, `users/redux/sagas.ts` diff.
- Not yet reviewed: categories module, vendors module (sagas: debounce + abort), documents
  components DocumentsView / DocumentsListBody / DocumentList / DocumentListItem / ExtrasForm /
  LinesEditor / ItemsList / ItemFields / VatLines* / RowActions / DeleteDocument, uploads
  components (UploadPanel, UploadPanelRow, UploadDropZone), shared ui (FileDropZone,
  SearchSelect*, ConfirmDialog, ToggleSwitch, ProgressBar, LiveRegion), `shared/api/apiFailure.ts`,
  `shared/lib/{decimal,date,useDraft,useEditableList}.ts`, e2e specs (skim for weakened assertions).

## 3. Completed tasks

- `docker compose run --rm frontend npm run qa` run by me: **exit 0**. Prettier "All matched files
  use Prettier code style!"; ESLint `--max-warnings=0` clean; tsc (tsconfig, tsconfig.node,
  e2e/tsconfig) clean; jscpd 169 files (scss 35, tsx 72, ts 62), 11 044 lines, 0 clones.
- `git diff --stat main...HEAD -- frontend`: no change to `eslint.config.js`, `tsconfig*.json`,
  `.prettierrc.json`, `.jscpd.json`, `package.json`. Grep of `frontend/src`: no `eslint-disable`,
  `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore`, `any`, non-null assertions,
  `dangerouslySetInnerHTML`, `localStorage`/`sessionStorage`/`document.cookie`/`Authorization`.
  Only cast: `apiFailure.ts:58` `as unknown` (widening, fine); `as const` in reducer.ts:127,
  ItemFields.tsx:44, VatLineFields.tsx:24, StatusBadge.tsx:8 (fine).
- E2E suite started in background by me: `docker compose -f docker-compose.e2e.yml run --rm --build e2e`
  (task id bd2guhxjc), output file
  `/private/tmp/claude-501/-Users-wojciech--mlx-serve-workspace-aispense/ec62a07f-cba5-4d4e-a9f0-c83ae2e67cbc/tasks/bd2guhxjc.output`.
  Result not read yet. fe-changes claims 136 passed (127 chromium, 5 bulk, 4 isolated).

## 4. Changed files

None (reviewer is read-only). Only this handoff was written.

## 5. Important technical decisions

Findings drafted so far (line numbers verified):

- **[high]** `frontend/src/features/documents/redux/sagas.ts:207` — details, extras and lines
  share ONE `takeLeading` watcher (architecture.md line 345 says "takeLeading each"), while the
  Save buttons are disabled only per section (`selectors.ts:40-51` `sectionView`,
  `SectionForm.tsx:52`). Saving Extras while Details is saving: reducer `startSave('extras')`
  (`reducer.ts:109-113,166-168`) sets editor to extras/loading, the saga drops `extrasSubmitted`,
  then the details `documentSaved` (`reducer.ts:170-176`) marks section `extras` as succeeded →
  "Extras saved." is announced although nothing was sent (lost edit) — wrong take effect /
  state machine in reducer+saga. Required: one watcher per section (or one queue) and editor state
  per section, or disable all section saves (and the kind select) while any save runs; add an e2e test.
- **[high]** `frontend/src/features/documents/redux/sagas.ts:209` + `reducer.ts:169` —
  `takeEvery(kindChangeRequested)` runs concurrently with section saves and with other kind
  changes; each response replaces `detail.document` wholesale (`reducer.ts:171`), so a slower,
  older response overwrites a newer one (stale kind/details shown); `startSave('kind')` also
  clobbers a running details save's `editor` (its button re-enables mid-save). Rule: wrong take
  effect (stale response overwrites newer) = high. Required: serialise document mutations
  (e.g. `actionChannel` + sequential, or takeLatest for kind with abort) and keep per-section save state.
- **[medium]** `frontend/src/features/documents/redux/sagas.ts:98-100` — a failed background
  refresh (`documentsChanged`, e.g. after uploads) puts `listFailed`, replacing a loaded list with
  the error state, and it fires even when the user switched the filter meanwhile (only success is
  guarded at :94). Required: on refresh failure keep the list (report non-blocking) and apply the
  same filter guard.
- **[medium]** `frontend/src/app/store.ts:27-31` / `uploads/redux/actions.ts:14` — `filesSelected`
  carries `File[]` through Redux (serializableCheck ignored for it); architecture.md lines 279 and
  606 specify `fileRegistry.register` in the component and descriptors in the action (ADR-16).
  Not a tool-config weakening (store config, not lint config) but a deviation from the contract.
  Required: register in the drop zone (or a saga-called helper before dispatch) and dispatch
  serialisable descriptors, or get the architect's approval.
- **[low]** `frontend/src/features/uploads/redux/actions.ts:12` — comment refers to
  `FILE_ACTIONS`, which does not exist (stale comment).
- **[low]** `frontend/src/features/uploads/redux/sagas.ts:169,177` and `:120,144` — `registerFiles`
  (random UUIDs, Map writes) and `forgetFile` called directly in sagas instead of through `call`
  effects (side effects not declarative).
- Accepted deviations (not findings unless code shows otherwise): `fileCheck`/`fileRegistry` in
  `uploads/api.ts` (module layout allows only index/types/api at root); category labels in
  `categories/types.ts`; no shared virtual-list (RAC Virtualizer used directly); category picker is a
  modal searchable Select instead of ComboBox (human answer (b), axe aria-hidden-focus); category
  filter in memory (no request → no debounce needed; vendor search is debounced+aborted).
- Checked OK: uploads saga (3 workers on expanding channel, same key per retry, Retry-After cap,
  401 stops, sessionEnded cancels + clears registry, `throttle` refresh), callAbortable via CANCEL,
  `fileUrl` same-origin with cookie only, list `takeLatest`, more `takeLeading`, delete
  `takeLeading` with 404 = gone, DTO types match architecture representations, nginx matches the
  architecture block.

## 6. Known bugs

The two [high] findings above (concurrent document saves). Verdict so far: **FAIL, responsible: fe**.

## 7. Next tasks

1. Read the e2e output file above; record passed/failed counts. Then run
   `docker compose -f docker-compose.e2e.yml down -v` (always, one command, no chaining).
   If the background task is gone, rerun the e2e command in the background.
2. Review the remaining files listed in section 2 against: loading/error/empty states,
   virtualisation/pagination, debounce+cancel (vendors saga: `debounce(300)` + abort; check take
   effects), WCAG (labels, dialog focus, live regions, status not by colour), DRY/KISS, names,
   module boundaries (imports only via `@/features/<module>` index; in-module direction
   components → redux → api → types), no API call from components, typed `yield*` in all sagas
   (categories, vendors).
3. Check `useFocusKeptAcrossLayouts` in `DocumentList.tsx` and `useEditableList.ts` for logic that
   belongs in reducers (business logic in components = high).
4. Write `docs/features/document-upload/code-review-fe.md` with frontmatter (counts from all
   findings), Summary (verdict, e2e result, QA result per tool as in section 3), Findings, Task
   coverage table T-27..T-39, T-43 (all implemented; tested per fe-changes "Task coverage"; mark
   T-34/T-35/T-36 concurrency not tested).

## 8. Exact place where work was interrupted

Had just read `features/documents/{types.ts,api.ts}` and `DocumentHeader.tsx` (kind select dispatches
`kindChangeRequested` with no saving guard, `DocumentHeader.tsx:48-58`), confirming the kind finding.
Next file to open: `frontend/src/features/vendors/redux/sagas.ts`, then the categories module.
