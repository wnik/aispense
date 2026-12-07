---
feature: document-upload
stage: fe-review
status: PASS
findings: { critical: 0, high: 0, medium: 0, low: 2 }
---

# Frontend code review: document-upload (fix iteration 3)

## Summary

**Verdict: PASS** (0 critical, 0 high, 0 medium, 2 low).

The review covers commit `9addca5`, which addresses the findings of the iteration-2 review. I read the whole diff `1c78180..9addca5` for `frontend/src` and `frontend/e2e`, and the full `documents/redux/reducer.ts` and `documents/redux/sagas.ts`. The iteration-2 findings are resolved as follows:

- **[high] Flaky locator: fixed.** `document-saves.spec.ts:95,96,212`, `document-details.spec.ts:50,309` and `categories.spec.ts:86` now use `{ exact: true }`. The test that failed before, "two sections saved at once are sent in order and both are kept", passed in the reviewer's run.
- **[medium] Section status not tied to the newest change: fixed.** `countSave` (`reducer.ts:124-134`) counts pending saves per document and section. `documentSaved` (`reducer.ts:237-252`) sets "succeeded" only when no newer change of that section is pending. `endSave` (`reducer.ts:149-162`) ignores a refusal that a newer change has superseded, so it no longer clears `requestedKind` too early. The kind test now asserts that "Kind saved." is not shown while the newer change is still in flight (`document-saves.spec.ts:126-129`).
- **[medium] `loadDetail` not ordered with saves: fixed.** `afterPendingSaves` (`sagas.ts:148-152`) waits for the outcomes of every pending save of the document before the GET. Select and `take` run in the same synchronous step, so no outcome can be missed. `takeLatest` still cancels the wait when another document is opened. The new test "a document reopened while its save is running shows the saved details" (`document-saves.spec.ts:149`) passed.
- **[low] Save queue not torn down on sign-out: fixed.** `saveInOrderPerSession` (`sagas.ts:260-266`) cancels the queue on `sessionEnded`, and the `finally` closes the channel. The reducer resets the whole state, including `pendingSaves`, on `sessionEnded` (`reducer.ts:295`), so a cancelled in-flight save leaves no stale pending count behind.
- **[low] `failureText` hid side effects: fixed.** It is split into the pure `saveFailureMessage` (`sagas.ts:204`) and the saga `handleDeletedMeanwhile` (`sagas.ts:214`).
- **[low] Side effects in the `filesSelected` prepare callback: accepted as a deviation, not re-filed.** The implementer is right that `UploadDropZone` may not import `uploads/api.ts`: the enforced direction is `components → redux → api.ts`. `redux/actions.ts` may import `api.ts`, the action stays serialisable, and no `File` enters the store. The docs stage should record this deviation from architecture.md:606, along with the `actionChannel` deviation from architecture.md:345-346 noted in the earlier review.

Two low edge cases remain (see Findings). Neither blocks the gate.

These were accepted earlier and are unchanged:

- `fileCheck` and `fileRegistry` live in `uploads/api.ts`.
- Category labels are in `categories/types.ts`.
- The list uses the react-aria `Virtualizer` directly.
- The category picker is a modal searchable select (human answer (b)).
- Categories are filtered in memory.
- `useEditableList` and `useFocusKeptAcrossLayouts` hold form and focus state only.

### Static analysis

`docker compose run --rm frontend npm run qa` was run by the reviewer on HEAD `9addca5` and exited with 0.

- Prettier: "All matched files use Prettier code style!" (0 issues).
- ESLint (`--max-warnings=0`; React, Hooks, jsx-a11y strict, SonarJS, import-x, check-file, typescript-eslint strict type-checked): 0 errors, 0 warnings.
- TypeScript strict (`tsconfig.json`, `tsconfig.node.json`, `e2e/tsconfig.json`): 0 errors.
- jscpd: 171 files (scss 35, tsx 72, typescript 64), 11 536 lines, "Found 0 clones."
- Tool configs and suppressions:
  - `git diff main...HEAD` shows no change to `eslint.config.js`, `tsconfig*.json`, `.prettierrc.json`, `.jscpd.json`, `package.json` (the `qa` scripts) or `e2e/tsconfig.json`.
  - `frontend/` has no `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore`, `any` or `dangerouslySetInnerHTML`. The only `eslint-disable` text is the warning comment in `eslint.config.js:2`.
  - `localStorage`, `sessionStorage` and `document.cookie` appear only in e2e assertions that check they are not used.
- The iteration-3 diff adds no non-null assertion and no `as` cast.

### End-to-end tests

The reviewer ran `docker compose -f docker-compose.e2e.yml run --rm --build e2e` on a clean stack, then `docker compose -f docker-compose.e2e.yml down -v`.

- Result: **exit 0, 141 passed (2.0m), 0 failed, 0 flaky, 0 skipped.** This covers the `chromium`, `bulk` and `isolated` projects.
- All four `document-saves.spec.ts` tests passed (lines 79, 112, 149 and 174).

## Findings

- [low] frontend/src/features/documents/redux/reducer.ts:246 — `requestedKind` is cleared on any answer whose kind equals it, not only on the answer to the newest kind change. Example: the user picks invoice, then bill, then invoice again. The first answer (invoice) clears `requestedKind`. The second answer (bill) then makes the select show "bill" while the last change (invoice) is still being sent. The display corrects itself on the final answer — loading state should reflect the newest change (AGENTS.md advanced rules, frontend; same class as the iteration-2 medium, narrower case) — clear `requestedKind` only when the `kind` section has no pending saves left (`stillPending === 0`).
- [low] frontend/src/features/documents/redux/reducer.ts:132 — `countSave` keeps an entry in `pendingSaves` for every document saved in the session, even when all its counts are back at 0. The map is reset only on sign-out. This is harmless but unbounded within a session (clean code/KISS) — delete the document's entry when all its section counts reach 0.

## Task coverage

| Task | Implemented | Tested |
|---|---|---|
| T-27 nginx (upload limit, X-Accel internal location) | yes | yes (`uploads.spec.ts` 10 MB and 413; `document-details.spec.ts` view/download; nginx itself by the verifier's smoke test) |
| T-28 shared UI (drop zone, dialog, toggle, progress, live region, search select) | yes | yes (axe on every state; dialog focus in `documents-isolated.spec.ts`) |
| T-29 uploads module, failure mapping | yes | yes (`bulk-uploads.spec.ts` sign-out and 401; unknown status in `documents.spec.ts`) |
| T-30 upload queue (concurrency, retry, idempotency key) | yes | yes (`bulk-uploads.spec.ts`, `uploads.spec.ts` retry tests) |
| T-31 file selection (picker, drop, per-file rejection) | yes | yes (`uploads.spec.ts`, `bulk-uploads.spec.ts`) |
| T-32 progress panel across pages | yes | yes (`uploads.spec.ts` panel test, `bulk-uploads.spec.ts`) |
| T-33 Documents list (filter, count, pagination, states, refresh failure) | yes | yes (`documents.spec.ts`, `documents-isolated.spec.ts`, `bulk-uploads.spec.ts`) |
| T-34 details form (kind, amount, currency, date, vendor, category) | yes | yes (`document-details.spec.ts`; all four `document-saves.spec.ts` tests, including the reopen-during-save test) |
| T-35 optional data (extras) | yes | yes (`document-extras.spec.ts`; `document-saves.spec.ts:79` overlapping saves) |
| T-36 items and VAT lines | yes | yes (`document-extras.spec.ts`) |
| T-37 view, download, delete | yes | yes (`document-details.spec.ts`, `documents-isolated.spec.ts`, `documents.spec.ts`) |
| T-43 categories and vendors (hierarchy picker, add category, vendor search/add) | yes | yes (`categories.spec.ts`, `document-details.spec.ts` vendor tests) |
| T-38 e2e suite | yes | yes (141/141 passed, reviewer run) |
| T-39 quality (`npm run qa`) | yes | yes (exit 0, reviewer run) |
