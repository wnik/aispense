# HANDOFF — document-upload — code-reviewer-fe — 02

## 1. Project goal

The fe-review stage of feature `document-upload`, fix iteration 2. Review the frontend fixes of
iteration 2 against the previous review (`code-review-fe.md`, iteration 1: 3 high, 2 medium,
2 low). Run `npm run qa` and the e2e suite yourself. Then write
`docs/features/document-upload/code-review-fe.md` with the gate frontmatter (status PASS only
with 0 critical and 0 high) and the sections `## Summary`, `## Findings` and `## Task coverage`.
Code is read-only.

## 2. Current implementation state

The review of the code is finished and all findings are decided (section 7). The new
`code-review-fe.md` has **not** been written yet. The file on disk is still the iteration-1
review; overwrite it completely.

## 3. Completed tasks

- Read progress.md, the iteration-1 review, fe-changes.md and the diff `4aabf94..1c78180`
  (iteration-2 fixes) of the documents and uploads modules, store.ts and the new
  `e2e/document-saves.spec.ts`.
- All 7 earlier findings were verified as fixed:
  - high 1 and high 2: one `actionChannel` (`saveInOrder`, `documents/redux/sagas.ts:229-234`)
    serialises details, extras, lines and kind; editor state is per section (`types.ts:240`).
  - high 3: outcomes carry `id`/`section`, and the reducer applies them only if
    `isOpen` (`reducer.ts:116,213-235`).
  - medium 1: `refreshFailed` keeps the list (`sagas.ts:109-125`, `reducer.ts:159`,
    `DocumentsListBody.tsx` RefreshNote).
  - medium 2: the `filesSelected` prepare callback registers the files, and the
    serializableCheck exception is removed.
  - low 1 and low 2: fixed (registry calls go through `yield* call`).
- `docker compose run --rm frontend npm run qa`: **exit 0**. Prettier: all files formatted.
  ESLint `--max-warnings=0`: 0 errors and 0 warnings. tsc on tsconfig.json, tsconfig.node.json
  and e2e/tsconfig.json: 0 errors. jscpd: 171 files (scss 35, tsx 72, ts 64), 11 440 lines,
  0 clones.
- `git diff main...HEAD` shows no change to eslint.config.js, the tsconfigs, .prettierrc.json,
  .jscpd.json or package.json. There is no eslint-disable, ts-ignore, ts-expect-error,
  jscpd:ignore or `any`, and no non-null assertion or `as` cast in src. `localStorage`,
  `sessionStorage` and `document.cookie` appear only in e2e assertions of absence.
- ExtrasForm does not send `kind`, so there is no kind clobber. The forms are keyed by
  document id (`DocumentDetail.tsx:49-51`).
- E2E: the first attempt failed because a leftover stack's backend would not start. I ran
  `down -v --remove-orphans` and restarted the suite (background task, 140 tests, 8 workers).
  At the interruption about 117 tests had passed and none had failed. They include the three
  `document-saves.spec.ts` tests and "a failed background reload keeps the list and offers
  \"Try again\"".

## 4. Changed files

None by this stage yet. Only this handoff file has been written.

## 5. Important technical decisions

- Accepted without a finding: the ordered `actionChannel` replaces architecture.md's Data flow
  "takeLeading each / takeEvery(kind)" (architecture.md:345-346). The iteration-1 review asked
  for this, and it is safer. Note in the Summary that the docs stage should record the
  deviation.
- Also accepted, as in iteration 1: fileCheck and fileRegistry in `uploads/api.ts`, category
  labels in categories/types.ts, the direct RAC Virtualizer, the modal searchable category
  picker (human answer (b)), category filtering in memory, and the
  useEditableList/useFocusKeptAcrossLayouts hooks.
- The plan's FE tasks are T-27..T-39 and T-43 (plan.md:222-306). Reuse the task coverage table
  of the iteration-1 review. T-34/T-35/T-36 are now fully tested by `document-saves.spec.ts`
  ("two sections saved at once…", "quick kind changes…", "an answer arriving after another
  document was opened…"). T-33 now also has "a failed background reload keeps the list…".

## 6. Known bugs (the findings, final: 0 critical, 0 high, 2 medium, 3 low → PASS)

- [medium] frontend/src/features/documents/redux/reducer.ts:221 — the section status is not
  tied to the newest request. With two queued kind changes (invoice, then bill), the first
  `documentSaved` sets `editor.kind` to succeeded and "Kind saved." is announced while bill is
  still being sent. If the older change fails, `endSave` (`reducer.ts:134-137`) clears
  `requestedKind`, so the select jumps back to the stored kind until the newer answer arrives.
  Rule: loading/error states (AGENTS.md advanced rules, frontend). Fix: settle a section's
  status only on the outcome of its newest change (count pending changes per section, or
  compare against the latest requested kind).
- [medium] frontend/src/features/documents/redux/sagas.ts:143 — `loadDetail` (on
  `detailOpened`, `sagas.ts:263`) is not ordered with the save queue. If the user leaves a
  document and reopens it while its save is in flight, the GET can read the state before the
  save and answer after `documentSaved`. `detailLoaded` (`reducer.ts:184-191`) then overwrites
  the saved document, and the forms (`useDraft`, initialised once) start from stale values, so
  a later save can write old values back. Rule: a stale response overwrites newer state
  (narrow window, so medium). Fix: load the detail after the pending changes of that id (for
  example through the same channel), or ignore a `detailLoaded` older than the held
  `updatedAt`.
- [low] frontend/src/features/uploads/redux/actions.ts:15 — the `filesSelected` prepare
  callback has side effects (writes to the registry Map, `crypto.randomUUID`), which makes the
  action creator impure. architecture.md:606 puts registration in UploadDropZone. Rule:
  side-effect placement / architecture contract. Fix: register in the component or the
  dispatching handler, then dispatch the descriptors.
- [low] frontend/src/features/documents/redux/sagas.ts:229 — `saveInOrder` is not cancelled or
  flushed on `sessionEnded`, so changes queued before sign-out are still sent afterwards.
  They get 401 or 404 and nothing is applied, but the uploads module guarantees nothing is
  sent after sign-out (FR-30 style). Fix: restart the channel per session, as the uploads saga
  does.
- [low] frontend/src/features/documents/redux/sagas.ts:191 — the name `failureText` hides its
  side effects (`documentGone`, `documentsChanged`). Rule: intention-revealing names. Fix:
  split the side effects from the message, or rename.

## 7. Next tasks

1. Get the e2e result. The background run by the previous session may be gone. Check
   `docker compose -f docker-compose.e2e.yml ps -a`. If you cannot read the final result, run
   `docker compose -f docker-compose.e2e.yml down -v --remove-orphans`, then
   `docker compose -f docker-compose.e2e.yml run --rm --build e2e` (about 3 min; expected
   140 tests), then `docker compose -f docker-compose.e2e.yml down -v`. If a test fails,
   add a [high] finding and set FAIL, responsible: fe.
2. Write `docs/features/document-upload/code-review-fe.md` with frontmatter `feature:
   document-upload`, `stage: fe-review`, `status: PASS` and `findings: { critical: 0, high: 0,
   medium: 2, low: 3 }`, unless e2e fails. Include the Summary (verdict, qa results per tool
   from section 3, the e2e result, the verified fixes, the accepted deviations), the Findings
   (section 6, one per line) and the Task coverage table (section 5).
3. Run `docker compose -f docker-compose.e2e.yml down -v` at the end.

## 8. Exact place where work was interrupted

The e2e suite was running in the background (task id b8j1af2ee, output in
`/private/tmp/claude-501/-Users-wojciech--mlx-serve-workspace-aispense/8e858f50-75c0-4730-af1f-6ceabc7e2550/tasks/b8j1af2ee.output`).
About 117 of 140 tests had passed, ending at `uploads.spec.ts` "dropping files on the upload
area queues them". The `bulk` and `isolated` projects had not run yet. Nothing else is pending.
