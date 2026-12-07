---
feature: document-upload
stage: fe-review
status: FAIL
findings: { critical: 0, high: 1, medium: 2, low: 3 }
responsible: fe
---

# Frontend code review: document-upload (fix iteration 2)

## Summary

**Verdict: FAIL** (0 critical, 1 high, 2 medium, 3 low), responsible: fe.

All seven findings of the iteration-1 review are fixed in commit `1c78180`. I checked each in the code:

- high 1 and high 2: one `actionChannel` (`saveInOrder`, `documents/redux/sagas.ts:229-234`) now sends the details, extras, lines and kind saves one at a time, and the editor state is kept per section (`documents/types.ts:240`).
- high 3: every save outcome carries its `id` and `section`. The reducer applies an outcome only to the document that is open (`reducer.ts:116,213-235`).
- medium 1: `refreshFailed` keeps the loaded list and offers "Try again" (`sagas.ts:109-125`, `reducer.ts:159`, the RefreshNote in `DocumentsListBody.tsx`).
- medium 2: the `filesSelected` prepare callback registers the files, and the serializable-check exception in `store.ts` is removed.
- low 1 and low 2: the stale comment is gone, and the registry calls go through `yield* call`.

The gate fails on one item only: an end-to-end test that is new in this iteration is flaky. Its text locator also matches a second status message, so the test fails whenever both messages are on screen at once (finding 1). The code under test behaves correctly: the same test passed in the reviewer's first run.

Accepted deviation: architecture.md:345-346 (Data flow) says "takeLeading each / takeEvery(kind)". The code instead serialises all saves of a document through one ordered `actionChannel`. The iteration-1 review asked for this change, and it is safer. The docs stage should record the deviation in implementation.md.

Accepted without a finding, as the architecture allows or the human decided:

- `fileCheck` and `fileRegistry` live in `uploads/api.ts`.
- Category labels are in `categories/types.ts`.
- The list uses the react-aria `Virtualizer` directly.
- The category picker is a modal searchable select (human answer (b)).
- Categories are filtered in memory.
- `useEditableList` and `useFocusKeptAcrossLayouts` hold form and focus state only, no business rules.

Static analysis: the reviewer ran `docker compose run --rm frontend npm run qa` on HEAD `1c78180`. It exited with 0, and no frontend file has changed since.

- Prettier: all matched files use Prettier code style (0 issues).
- ESLint (`--max-warnings=0`; React, Hooks, jsx-a11y strict, SonarJS, import-x, check-file, typescript-eslint strict type-checked): 0 errors, 0 warnings.
- TypeScript strict (`tsconfig.json`, `tsconfig.node.json`, `e2e/tsconfig.json`): 0 errors.
- jscpd: 171 files (scss 35, tsx 72, ts 64), 11 440 lines, 0 clones.
- Tool configs and suppressions:
  - `git diff main...HEAD` shows no change to `eslint.config.js`, `tsconfig*.json`, `.prettierrc.json`, `.jscpd.json` or the `qa` scripts.
  - `frontend/src` has no `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore` or `any`, no non-null assertion and no hiding `as` cast.
  - `localStorage`, `sessionStorage` and `document.cookie` appear only in e2e assertions that check they are not used.

End-to-end tests: the reviewer ran `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then `down -v`.

- First run: it was killed at a context handoff after 133 of 140 tests, all of which had passed. The three `document-saves.spec.ts` tests were among them.
- Second run, on a clean stack: **exit 1**. Result: 130 passed, 1 failed, 9 did not run.
  - The failed test is `document-saves.spec.ts:79` "two sections saved at once are sent in order and both are kept".
  - Playwright reports a strict-mode violation: `getByText('Details saved.')` resolved to 2 elements, "Details saved." and "More details saved.".
  - The 9 tests that did not run are in the `bulk` and `isolated` projects, which depend on the chromium project, so the failure blocked them.

## Findings

- [high] frontend/e2e/document-saves.spec.ts:95 — `page.getByText('Details saved.')` is not exact, so it matches by substring and also finds the "More details saved." status. This test makes both saves at once, so both messages can be shown together, and the locator then fails in strict mode. The test is flaky: it passed in the first run and failed in the second, and its failure blocked 9 dependent tests. The same loose locator at `:182` (`toHaveCount(0)`) would also count "More details saved." — a failing and flaky e2e test, so a P0/P1 requirement (T-34/T-35 concurrent saves) is without reliable evidence (AGENTS.md Verification) — use `{ exact: true }` or a role-scoped locator, such as the section's status region, at `:95` and `:182`, then run the whole suite until it passes.
- [medium] frontend/src/features/documents/redux/reducer.ts:221 — a section's status is not tied to its newest request. With two queued kind changes (invoice, then bill), the first `documentSaved` marks `editor.kind` as succeeded and announces "Kind saved." while bill is still being sent. If the older change fails, `endSave` (`reducer.ts:134-137`) clears `requestedKind`, so the select jumps back to the stored kind until the newer answer arrives — loading/error states must reflect the real state (AGENTS.md advanced rules, frontend) — settle a section's status only on the outcome of its newest change (count pending changes per section, or compare with the latest requested kind).
- [medium] frontend/src/features/documents/redux/sagas.ts:143 — `loadDetail` (on `detailOpened`, `sagas.ts:263`) is not ordered with the save queue. If the user leaves a document and reopens it while its save is in flight, the GET can read the state from before the save and answer after `documentSaved`. `detailLoaded` (`reducer.ts:184-191`) then overwrites the saved document. The forms (`useDraft`, set up once) start from stale values, so a later save can write old values back — a stale response overwrites newer state (narrow window) — load the detail after the pending changes of that id (for example through the same channel), or ignore a `detailLoaded` older than the `updatedAt` already held.
- [low] frontend/src/features/uploads/redux/actions.ts:15 — the `filesSelected` prepare callback has side effects: it writes to the registry Map and calls `crypto.randomUUID`. That makes the action creator impure, and architecture.md:606 puts the registration in UploadDropZone — side-effect placement / architecture contract — register the files in the component or the dispatching handler, then dispatch the descriptors.
- [low] frontend/src/features/documents/redux/sagas.ts:229 — `saveInOrder` is not cancelled or flushed on `sessionEnded`, so changes queued before sign-out are still sent afterwards. They get 401 or 404 and nothing is applied, but the uploads module guarantees that nothing is sent after sign-out — consistent session teardown across modules — restart the channel per session, as the uploads saga does.
- [low] frontend/src/features/documents/redux/sagas.ts:191 — the name `failureText` hides that the function also dispatches `documentGone` and `documentsChanged` — intention-revealing names (clean code) — split the side effects from the message, or rename the function.

## Task coverage

| Task | Implemented | Tested |
|---|---|---|
| T-27 nginx (upload limit, X-Accel internal location) | yes | yes (`uploads.spec.ts` 10 MB and 413; `document-details.spec.ts` view/download) |
| T-28 shared UI (drop zone, dialog, toggle, progress, live region, search select) | yes | yes (axe on every state; dialog focus in `documents-isolated.spec.ts`, which did not run in the second run, see Summary) |
| T-29 uploads module, failure mapping | yes | yes (`bulk-uploads.spec.ts` sign-out and 401; unknown status in `documents.spec.ts`) |
| T-30 upload queue (concurrency, retry, idempotency key) | yes | yes (`bulk-uploads.spec.ts`, `uploads.spec.ts` retry tests) |
| T-31 file selection (picker, drop, per-file rejection) | yes | yes (`uploads.spec.ts`, `bulk-uploads.spec.ts`) |
| T-32 progress panel across pages | yes | yes (`uploads.spec.ts` panel test, `bulk-uploads.spec.ts`) |
| T-33 Documents list (filter, count, pagination, states, refresh failure) | yes | yes (`documents.spec.ts`, including "a failed background reload keeps the list…") |
| T-34 details form (kind, amount, currency, date, vendor, category) | yes | partly: `document-details.spec.ts` passes. In `document-saves.spec.ts`, "quick kind changes…" and "an answer arriving after another document was opened…" pass, but "two sections saved at once…" is flaky (finding 1) |
| T-35 optional data (extras) | yes | partly: `document-extras.spec.ts` passes; the overlapping-save test is flaky (finding 1) |
| T-36 items and VAT lines | yes | yes (`document-extras.spec.ts`; ordering through the shared save channel) |
| T-37 view, download, delete | yes | yes (`document-details.spec.ts`, `documents-isolated.spec.ts`, `documents.spec.ts`) |
| T-43 categories and vendors (hierarchy picker, add category, vendor search/add) | yes | yes (`categories.spec.ts`, `document-details.spec.ts` vendor tests) |
| T-38 e2e suite | yes | no: the suite does not pass reliably (finding 1) |
| T-39 quality (`npm run qa`) | yes | yes (exit 0, reviewer run) |
