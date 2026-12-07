---
feature: document-upload
stage: fe-review
status: FAIL
findings: { critical: 0, high: 3, medium: 2, low: 2 }
responsible: fe
---

# Frontend code review: document-upload (fix iteration 1)

## Summary

**Verdict: FAIL** (0 critical, 3 high, 2 medium, 2 low), responsible: fe.

The frontend implements every FE task of the plan (T-27..T-39, T-43). The module layout,
the boundaries (`app → features → shared`, imports only through `@/features/<module>`), the
typed `yield*` sagas, the upload queue (3 workers, same idempotency key per retry, Retry-After
cap, 401 stops the batch, sign-out clears the file registry), the cookie-only session, the
virtualised list with keyset "Load more", and the loading, error and empty states are all sound.
The debounced and aborted vendor search (`takeLatest` + `delay`) is also correct.

The verdict rests on how the document detail page saves. The details, extras and items
sections and the kind select can send overlapping mutations of one document. The saga's take
effects and the single shared `editor` state then lose an edit while announcing it as saved,
or let an older response overwrite a newer one. A save response that arrives after the user
has opened another document replaces that document's content. No e2e test covers concurrent
saves.

Static analysis (`docker compose run --rm frontend npm run qa`, run by the reviewer, exit 0):

- Prettier: "All matched files use Prettier code style!": 0 issues.
- ESLint (`--max-warnings=0`, React, Hooks, jsx-a11y strict, SonarJS, import-x, check-file,
  typescript-eslint strict type-checked): 0 errors, 0 warnings.
- TypeScript strict (`tsconfig.json`, `tsconfig.node.json`, `e2e/tsconfig.json`): 0 errors.
- jscpd: 169 files (scss 35, tsx 72, ts 62), 11 044 lines, 0 clones.
- No change to `eslint.config.js`, `tsconfig*.json`, `.prettierrc.json`, `.jscpd.json` or the
  `qa` scripts on this branch (`git diff main...HEAD`). No `eslint-disable`, `@ts-ignore`,
  `@ts-expect-error`, `jscpd:ignore`, `any`, non-null assertion, `dangerouslySetInnerHTML`, or
  use of `localStorage`, `sessionStorage`, `document.cookie` or `Authorization` in `frontend/src`.
  The only casts are `as unknown` (widening, `shared/api/apiFailure.ts:58`) and `as const`.
- E2E specs: no `test.skip`, `test.fixme`, `test.only`, `test.fail` or `waitForTimeout`.

End-to-end tests (`docker compose -f docker-compose.e2e.yml run --rm --build e2e`, run by the
reviewer): the first run was interrupted at a context handoff after the 127 chromium-project
tests had all passed. The `bulk` and `isolated` projects had not run, so the stack was torn down
(`down -v`) and the suite restarted. Result of the restarted run: **in progress when this
file was written** (136 tests, 8 workers; every test reported so far passed). This line is
updated with the final count once the run ends.

## Findings

- [high] frontend/src/features/documents/redux/sagas.ts:207 — details, extras and items saves share one `takeLeading` watcher, while Save is disabled only for the section being saved (`selectors.ts:40-51` `sectionView`, `SectionForm.tsx:52`). Pressing "Save extras" while details are saving runs `startSave('extras')` (`reducer.ts:109-113,166-168`), and the saga drops `extrasSubmitted`. Then the details response (`documentSaved`, `reducer.ts:170-176`) marks section `extras` as succeeded, so "Extras saved." is announced although nothing was sent, and the user's edit is lost silently — wrong take effect / state machine in the reducer and saga (architecture.md: "takeLeading each") — one watcher per section with per-section editor state, or disable every section save and the kind select while any save runs; add an e2e test for overlapping saves.
- [high] frontend/src/features/documents/redux/sagas.ts:209 — `takeEvery(kindChangeRequested)` runs alongside other kind changes and section saves. Each response replaces `detail.document` whole (`reducer.ts:171`), so a slower, older response overwrites a newer one and shows a stale kind and stale details. `startSave('kind')` (`reducer.ts:169`) also replaces a running details save's `editor` and re-enables its Save button mid-request — wrong take effect: a stale response can overwrite a newer one — serialise mutations of a document (for example an `actionChannel` consumed one at a time, or `takeLatest` with abort for kind) and keep save state per section; add an e2e test.
- [high] frontend/src/features/documents/redux/reducer.ts:170 — `documentSaved` stores the response in `detail.document` without checking `payload.id === state.detail.id`, and `save` (`sagas.ts:165-171`) is not cancelled when another document opens (`detailOpened` cancels only `loadDetail`). If document A's save answers after the user has opened document B, B's page shows A's data, and a later save sends A's values to B's id (`sagas.ts:166`) — stale response overwrites newer state, risk of wrong data saved — ignore a `documentSaved` whose id is not the open document (or cancel pending saves on `detailOpened`); add an e2e test.
- [medium] frontend/src/features/documents/redux/sagas.ts:98 — a failed background refresh (`documentsChanged`, for example after uploads finish) puts `listFailed`, which replaces a loaded list with the error state. It does so even when the user has switched the filter meanwhile; only the success path is guarded (`:94`) — loading/error states: a background failure must not discard shown data — on refresh failure keep the list (report the failure without blocking it) and apply the same filter guard.
- [medium] frontend/src/app/store.ts:27 — `filesSelected` (`features/uploads/redux/actions.ts:14`) carries `File[]` through Redux, with the serializable check turned off for that action. architecture.md (Frontend components, ADR-16) says the component registers the files in `fileRegistry` and dispatches serialisable descriptors — deviation from the architecture contract — register the files before dispatch and send descriptors, or get the architect's approval for the deviation.
- [low] frontend/src/features/uploads/redux/actions.ts:12 — the comment refers to `FILE_ACTIONS`, which does not exist — clean code: no stale comments — fix or remove the comment.
- [low] frontend/src/features/uploads/redux/sagas.ts:169 — `registerFiles` (random UUIDs, Map writes; also `:177`) and `forgetFile` (`:120`, `:144`) are called directly in sagas instead of through `call` effects — side effects in sagas should be declarative effects — wrap them in `call`.

Accepted without a finding, as the architecture allows or the human decided:

- `fileCheck` and `fileRegistry` live in `uploads/api.ts`.
- Category labels are in `categories/types.ts`.
- The list uses the react-aria `Virtualizer` directly.
- The category picker is a modal searchable select (human answer (b)).
- The category search filters in memory (no request, so no debounce is needed).
- `useEditableList` and `useFocusKeptAcrossLayouts` hold form and focus state only, no business rules.

## Task coverage

| Task | Implemented | Tested |
|---|---|---|
| T-27 nginx (upload limit, X-Accel internal location) | yes | yes (`uploads.spec.ts` 10 MB and 413; `document-details.spec.ts` view/download) |
| T-28 shared UI (drop zone, dialog, toggle, progress, live region, search select) | yes | yes (axe on every state; dialog focus in `documents-isolated.spec.ts`) |
| T-29 uploads module, failure mapping | yes | yes (`bulk-uploads.spec.ts` sign-out and 401; unknown status in `documents.spec.ts`) |
| T-30 upload queue (concurrency, retry, idempotency key) | yes | yes (`bulk-uploads.spec.ts`, `uploads.spec.ts` retry tests) |
| T-31 file selection (picker, drop, per-file rejection) | yes | yes (`uploads.spec.ts`, `bulk-uploads.spec.ts`) |
| T-32 progress panel across pages | yes | yes (`uploads.spec.ts` panel test, `bulk-uploads.spec.ts`) |
| T-33 Documents list (filter, count, pagination, states) | yes | yes (`documents.spec.ts`) |
| T-34 details form (kind, amount, currency, date, vendor, category) | yes | partly: single saves tested in `document-details.spec.ts`; concurrent kind/section saves not tested (findings 1–3) |
| T-35 optional data (extras) | yes | partly: `document-extras.spec.ts`; overlapping saves with other sections not tested |
| T-36 items and VAT lines | yes | partly: `document-extras.spec.ts`; overlapping saves with other sections not tested |
| T-37 view, download, delete | yes | yes (`document-details.spec.ts`, `documents-isolated.spec.ts`, `documents.spec.ts`) |
| T-43 categories and vendors (hierarchy picker, add category, vendor search/add) | yes | yes (`categories.spec.ts`, `document-details.spec.ts` vendor tests) |
| T-38 e2e suite | yes | yes (all specs; no skipped or loosened assertion found) |
| T-39 quality (`npm run qa`) | yes | yes (exit 0, reviewer run) |
