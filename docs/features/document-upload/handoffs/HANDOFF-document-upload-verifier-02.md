# HANDOFF — document-upload — verifier — 02

## 1. Project goal

Verify stage, **fix iteration 4**, of feature `document-upload` (aispense). Write
`docs/features/document-upload/verification.md` with the gate frontmatter (`status`,
`findings`, `responsible` on FAIL) and the sections `## Test results`, `## Evidence`,
`## Code review`, `## Matrix coverage`, `## Regressions`, `## Decision`, `## Iteration log`.
Evidence goes in `docs/features/document-upload/evidence/`. Read-only on code. The current
`verification.md` is the iteration-3 FAIL report and must be overwritten completely.

## 2. Current implementation state

- Backend suite **finished with exit code 0** (background task `bdv0bafse`):
  `docker compose run --rm -v ./docs:/docs backend vendor/bin/phpunit --testdox --log-junit /docs/features/document-upload/evidence/backend-junit.xml`.
  Output file (testdox, test counts):
  `/private/tmp/claude-501/-Users-wojciech--mlx-serve-workspace-aispense/24587523-d1d5-4b2a-8697-d8e347f8f735/tasks/bdv0bafse.output`.
  Its summary line (`OK (N tests, M assertions)`) was not read yet; read the end of that file
  or the `<testsuites>` totals in `evidence/backend-junit.xml` (expected 250 tests, 15558
  assertions, per BE reviewer and quality gate). Do NOT re-run unless the file is unreadable.
- Not yet run in this session: `composer qa`, `npm run qa`, e2e, production smoke.

## 3. Completed tasks

- Read: `progress.md`, the iteration-3 `verification.md`, `HANDOFF-…-verifier-01.md`,
  `be-changes.md` (iteration 4), `code-review-be.md` (iter 4 PASS, 0/0/4/4),
  `security-review.md` (iter 4 PASS, 0/0/1/3), `quality-gate.md` (iter 4 PASS, 0/0/4/9),
  `correctness-matrix.md` (86 IDs: FR-1..FR-47, NFR-1..NFR-39).
- Backend suite run (exit 0), JUnit written to `evidence/backend-junit.xml`.

## 4. Changed files

- `evidence/backend-junit.xml` (rewritten by the backend run).
- This handoff. `verification.md` not yet written.

## 5. Important technical decisions

Iteration 4 (commit `35ac468`, BE only; FE unchanged since `9addca5`) claims to fix all 10
items of the iteration-3 BE fix list. New tests to confirm in the JUnit report and cite:

- Critical 403 fix: `UploadDocumentTest::testStoredFilesAndTheirFoldersAreReadableByTheWebServer`
  (folders 0755, files 0644) + production smoke download (be-changes says 25/25 PASS).
- NFR-33: `ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries`.
- NFR-27/28/30: `ScaleTest::testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets`
  (2141 docs, 6000 items, 3 owners; EXPLAIN on every path; p95 over 40 runs; writes report to
  `SCALE_REPORT`, default `backend/var/scale-report.txt`). To keep the figures as evidence,
  check how `ScaleTest.php` reads `SCALE_REPORT`, then optionally run
  `docker compose run --rm -v ./docs:/docs -e SCALE_REPORT=/docs/features/document-upload/evidence/scale-report.txt backend vendor/bin/phpunit --filter ScaleTest`.
- NFR-32: `DocumentLinesTest::testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems`.
- FR-12/NFR-17/FR-36/NFR-16: `ConcurrentWritesTest` (3 tests: same-key uploads → one doc one
  file; same NIP vendor → one vendor; `testAFailedLinesWriteLeavesThePreviousLines`).
- NFR-10: `ReadsChangeNothingTest::testEveryReadLeavesTheDataUnchanged`.
- NFR-11: `UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData` (extended).

Carry-over findings for `## Code review` (none blocking unless the runs fail):
- medium (4): world-readable modes 0644/0755 (`backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:27`, needs a shared nginx/php group in compose files → human);
  `backend/tests/Integration/Support/ClientProcess.php:9` commits rows outside the rolled-back
  transaction; sweep stats every file per month (`LocalFileStorage.php:113`);
  FR-13/NFR-38 matrix rows typed `integration` but proven by architecture test
  `DocumentStatusStorageTest` + e2e `documents.spec.ts › a status this version does not know…`.
- low (9): `createFolder` recursion past documentsDir (`LocalFileStorage.php:163`); unused
  `startAt` (`ClientScript.php:47`); stdout-before-stderr deadlock risk (`ClientProcess.php:70`);
  migration docblock 12 vs 8 hex + DATETIME vs DATETIME(6); `frontend/src/features/documents/redux/reducer.ts:246`
  requestedKind; `reducer.ts:132` pendingSaves; `DoctrineDocumentRepository.php:35` lock before
  owner check; signature-only `MediaType.php:17`; multipart CSRF note `UploadDocumentController.php:30`.
  Expected totals if all runs pass: critical 0, high 0, medium 4, low 9.

Evidence-line format and the FE e2e test → matrix mapping (spec titles, screenshot folder
names) are in the iteration-3 `verification.md` `## Evidence` section (still on disk until
overwritten — read it before writing) and in `HANDOFF-…-verifier-01.md` section 5. Verify every
screenshot path with `ls` after the new e2e run. Iteration-3 FAIL lines to flip to PASS if the
new tests pass: FR-12, FR-22, FR-36, FR-43, NFR-10, NFR-11, NFR-16, NFR-17, NFR-24, NFR-27,
NFR-28, NFR-30, NFR-32, NFR-33.

## 6. Known bugs

None observed in this session.

## 7. Next tasks

1. Read the end of the backend output file (section 2): note `OK (N tests, …)` and the
   architecture vs integration counts; grep `evidence/backend-junit.xml` for the new test names.
2. `docker compose run --rm backend composer qa` (exit 0 required, else [high]).
3. `docker compose run --rm frontend npm run qa` (exit 0 required, else [high]).
4. E2E (run in background, ~2-3 min, expect 141 passed):
   `docker compose -f docker-compose.e2e.yml run --rm --build -e E2E_REPORT_DIR=/docs/features/document-upload/evidence/e2e e2e`,
   then `docker compose -f docker-compose.e2e.yml down -v`.
5. Production smoke, last:
   `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build -e SMOKE_REPORT=/docs/features/document-upload/evidence/prod-smoke.txt smoke`,
   then `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml down -v`.
   `evidence/prod-smoke.txt` must end with "All production smoke checks passed." and contain the
   NFR-24 checks (draft upload, same-key repeat, download bytes + headers through X-Accel,
   details with system subcategory, delete, 401s, >2 MB upload, over-limit refused) and
   `GET /_documents/` 404. Any failure = [critical], responsible be.
6. Optionally keep the ScaleTest report as evidence (section 5).
7. `ls` evidence (`evidence/e2e/html/index.html`, `evidence/e2e/junit.xml`, artifacts) for links.
8. Write `verification.md` (PASS if all of the above pass; findings 0/0/4/9). Iteration log:
   iter 0 BE review FAIL (orphan sweep, completeDetails invariant, table write in test) →
   iter 1 BE fixed (3dbb1b1), BE review PASS; FE review FAIL → iter 2 FE review FAIL (flaky
   locator, section status, loadDetail ordering) → iter 3 FE fixed (9addca5), FE review PASS,
   security PASS, QG PASS, verify FAIL (prod download 403 critical + 9 high evidence gaps) →
   iter 4 BE fixed (35ac468), BE review PASS, security PASS, QG PASS, verify = this run.

## 8. Exact place where work was interrupted

Backend phpunit finished (exit 0); its summary line not yet read. Next step is task 1 above,
then `composer qa`.
