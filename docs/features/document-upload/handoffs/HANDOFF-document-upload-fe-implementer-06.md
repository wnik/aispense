# HANDOFF document-upload — fe-implementer — 06

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Build bulk background uploads, the Documents page, the document detail, the
category and vendor pickers; Playwright e2e tests; `npm run qa` green; write
`docs/features/document-upload/fe-changes.md` (frontmatter + Summary, Changed files, Tests, Static
analysis, Task coverage).

**Read first**: handoff 01 sections 3 and 5 (architecture/frontend facts, e2e plan), handoff 02
section 5, handoff 03 sections 3 and 5, handoff 04 sections 3 and 5, handoff 05 sections 3 and 5.
Matrix FE rows: grep `| e2e` in `correctness-matrix.md` (FR-1..12, 14..23, 30..32, 35..42, 46, 47;
NFR-6, 12, 13, 20, 21, 22, 26, 37, 38). Plan FE tasks: `plan.md` lines 220-308 (T-27..T-39, T-43).

## 2. Current implementation state

- Shared UI, `features/categories`, `features/vendors`, `features/documents` (incl. all detail
  components): complete and **tsc + eslint clean** (verified this session).
- `features/uploads`: all files written (types, api, redux actions/reducer/selectors/sagas,
  components UploadDropZone, UploadPanel, UploadPanelRow, UploadPanel.module.scss, index.ts).
  Last lint showed only one error (tabIndex on the panel scroll div), which was fixed by switching
  the panel rows to RAC `GridList`; **not re-linted since**.
- NOT done: app wiring, e2e specs, `npm run qa`, e2e run, fe-changes.md.

## 3. Completed tasks

- Handoff 05 task 1: `ItemFields.tsx` uses a top-level `fieldSetter(item, onChange)` curried setter;
  `LinesEditor.tsx` now only holds state + difference note + SectionForm, rows moved to new
  `ItemsList.tsx` (props items: EditableList<ItemInput>, fieldErrors, documentCategory; NEW_ITEM;
  "Add item") and `VatLinesList.tsx` (props vatLines, fieldErrors; NEW_VAT_LINE; "Add VAT line").
  `DetailsForm.tsx` shortened with a top-level `toInput(draft): DetailsInput`.
- `documents/types.ts`: new `KIND_OPTIONS` and `isDocumentKind(value)`; `DocumentHeader.tsx` uses them;
  `documents/index.ts` now exports `documentPath, DOCUMENTS_PATH, isDocumentKind, KIND_OPTIONS`
  (KIND_LABELS no longer exported) + DocumentDetail, DocumentsView, documentsChanged,
  documentsReducer, documentsSaga, types DocumentKind, DocumentsState.
- `shared/ui/button/Button.tsx`: new optional prop `disclosure?: { isExpanded, controls }` →
  `aria-expanded` / `aria-controls`.
- `features/uploads/`:
  - `types.ts`: UploadState, UploadRejectReason, UploadItem {id (= Idempotency-Key), fileName,
    sizeBytes, kind, state, percent, attempt, reason}, UploadsState {items: EntityState, batchKind},
    UploadsRootState, UploadSummary {total, waiting, uploading, done, failed, rejected}; constants
    MAX_FILE_BYTES, UPLOAD_CONCURRENCY=3, UPLOAD_MAX_ATTEMPTS=5, RETRY_DELAYS_MS, RETRY_JITTER=0.2,
    RETRY_AFTER_CAP_MS=60000, UPLOAD_TIMEOUT_MS, PROGRESS_STEP_PERCENT=5,
    DOCUMENTS_REFRESH_THROTTLE_MS=2000, PANEL_ROW_LIMIT=50, ANNOUNCE_INTERVAL_MS=5000,
    ACCEPTED_TYPES, REASON_TEXT (too_large "File too large: the limit is 10 MB.", unsupported_type
    "Not a JPEG, PNG or PDF file.", invalid "The server refused this file.", rate_limited_exhausted,
    retries_exhausted).
  - `api.ts`: module-level `fileRegistry` Map; `registerFiles(files, kind)` → UploadItem[] (crypto.randomUUID);
    `registeredFile`, `forgetFile`, `forgetAllFiles`; `checkFile(file)` (size, magic bytes of the first
    8 bytes); `uploadDocument({file, kind, key}, {signal, onProgress})` POST `/documents` multipart with
    `Idempotency-Key` header, timeout, progress in 5 % steps.
  - `redux/actions.ts`: filesSelected(File[]) (non-serialisable payload!), uploadsAdded(UploadItem[]),
    uploadRejected({id, reason}), uploadStarted({id, attempt}), uploadProgressed({id, percent}),
    uploadSucceeded(id), uploadFailed({id, reason}), uploadRetryRequested(id), finishedDismissed,
    batchKindChanged(kind).
  - `redux/reducer.ts`: exports `uploadsAdapter` (createEntityAdapter) + default reducer; resets on sessionEnded.
  - `redux/selectors.ts`: selectUpload, selectBatchKind, selectUploadSummary (memo), selectPanelRows (memo,
    order rejected, failed, uploading, waiting, done; ≤ 50).
  - `redux/sagas.ts`: eventChannel per attempt (`transferEvents`, buffers.expanding, close → abort),
    `transferOnce`, `settleFailure` (401 stop; non-retryable → uploadRejected; attempt 5 → uploadFailed;
    else delay = Retry-After capped or RETRY_DELAYS_MS + jitter via crypto.getRandomValues),
    `transferWithRetry`, 3 `worker`s on `channel(buffers.expanding())`, `addFiles` (register, uploadsAdded,
    check each → queue or reject), `requeue`; root: `throttle(2000, uploadSucceeded, put(documentsChanged()))`
    then loop fork(runSession) → take(sessionEnded) → cancel → forgetAllFiles.
  - `components/UploadDropZone.tsx` (FileDropZone title "Upload documents", SelectField "Kind of the next
    files" over KIND_OPTIONS, useCallback onFiles → filesSelected), `UploadPanel.tsx` (section h2 "Uploads",
    ghost button "Hide files"/"Show files" with `disclosure`, "Dismiss finished", ProgressBar "All uploads"
    valueText "x of n uploaded", LiveRegion with `useAnnouncement` (interval 5 s while active, immediate at end),
    RAC `GridList aria-label="Files in this upload"` of GridListItem rows, "n more files" text; returns null
    when total is 0), `UploadPanelRow.tsx` (fragment: ProgressBar label = file name, valueText Waiting /
    "45 %"(+", attempt n of 5") / Done / Failed / Refused; reason text; "Retry" button accessibleName
    "Retry <file>" when failed), `UploadPanel.module.scss` (root, header, title, rows (max-height 30vh,
    overflow auto), row ([data-focus-visible] focus ring), reason, more).
  - `index.ts`: UploadDropZone, UploadPanel, filesSelected, uploadsReducer, uploadsSaga, type UploadsState.

## 4. Changed files

This session: frontend/src/features/documents/{types.ts, index.ts}, components/{ItemFields, LinesEditor,
DetailsForm, DocumentHeader}.tsx, new components/{ItemsList, VatLinesList}.tsx;
frontend/src/shared/ui/button/Button.tsx; new frontend/src/features/uploads/** (all files in section 3).
Earlier sessions: see handoffs 02-05 section 4.

## 5. Important technical decisions

- `filesSelected` carries `File[]` (Redux must not hold Files, but the component may not call api.ts);
  the saga registers them and puts serialisable `uploadsAdded`. **store.ts must ignore this action in
  the serialisable check**: `getDefaultMiddleware({ thunk: false, serializableCheck: { ignoredActions:
  [filesSelected.type] } })` (import `filesSelected` from `@/features/uploads`). State it in fe-changes.md.
- Panel rows are a RAC GridList (focusable rows) so the 30vh scroll box is keyboard reachable without a
  tabIndex on a non-interactive element (jsx-a11y). Panel expanded by default.
- Retry delay jitter uses `crypto.getRandomValues` (sonarjs pseudo-random rule).
- Deviation to report: architecture's `fileRegistry.ts` / `fileCheck.ts` live in `uploads/api.ts`
  (ESLint allows only index/api/types at a module root).

## 6. Known bugs

- `uploads/redux/selectors.ts`: `selectHasUploads` is unused (dead code) — delete it (the edit was blocked
  by the handoff). `UploadPanelRow.tsx` no longer uses class `row` (fine) — check unused imports.
- Uploads not yet re-linted after the GridList change; possible issues: `useCallback` returning dispatch
  result (no-confusing-void-expression, eslint --fix may handle), `takeEvery(type, worker, queue)` typing,
  `put(queue, id)` typing, `eventChannel` import style (`import type { SagaIterator }` duplicated import
  from 'redux-saga' — merge into one import line).
- SCSS tokens: radius `sm`/`md`/`full` exist; DocumentDetail.module.scss tokens still unverified until Vite build.

## 7. Next tasks (in order)

1. Delete `selectHasUploads` from `uploads/redux/selectors.ts`; re-run
   `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src >/dev/null; npx tsc -p tsconfig.json --noEmit; npx eslint --fix --max-warnings=0 src"` until clean.
2. App wiring: `app/store.ts` reducers `documents`, `categories`, `vendors`, `uploads` + serializableCheck
   ignore (section 5); `app/rootSaga.ts` `all([call(usersSaga), call(categoriesSaga), call(vendorsSaga),
   call(documentsSaga), call(uploadsSaga)])`; `app/pages/DocumentsPage.tsx` (`<Page title="Documents">
   <DocumentsView uploadArea={<UploadDropZone />} /></Page>`), `app/pages/DocumentPage.tsx` (useParams id →
   `<Page title="Document"><DocumentDetail id={id} /></Page>`, NotFound when no id); `appPages.ts` add
   `{ to: DOCUMENTS_PATH, label: 'Documents', icon: FileText, Page: DocumentsPage }`; `AppRoutes.tsx`
   add `<Route path={`${DOCUMENTS_PATH}/:id`} element={<DocumentPage />} />` inside AppLayout;
   `AppLayout.tsx` `status={<UploadPanel />}` on AppShell. Check `Page` props in `shared/ui/page/Page.tsx`.
3. e2e (handoff 01 section 3 "e2e" + section 5 fault-injection plan, handoff 02 section 5 rate-limit plan):
   `e2e/fixtures.ts` (tiny JPEG/PNG/PDF buffers, 10.5 MB buffer, text named `.png`, API upload helper retrying 429),
   `e2e/uploads.spec.ts`, `e2e/documents.spec.ts`, `e2e/document-details.spec.ts`; update `layout.spec.ts`
   (expect Dashboard and Documents only). Run `docker compose -f docker-compose.e2e.yml run --rm --build e2e`,
   then `docker compose -f docker-compose.e2e.yml down -v`.
4. `docker compose run --rm frontend npm run format`, `npm run lint:fix`, `npm run qa` until exit 0 (jscpd too).
5. Write `docs/features/document-upload/fe-changes.md`.

## 8. Exact place where work was interrupted

About to delete `export const selectHasUploads …` (3 lines) from
`frontend/src/features/uploads/redux/selectors.ts`; then re-lint (task 1 above).
