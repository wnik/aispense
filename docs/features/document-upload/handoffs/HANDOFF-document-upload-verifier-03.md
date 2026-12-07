# HANDOFF — document-upload — verifier — 03

## 1. Project goal

Verify stage, **fix iteration 4**, of feature `document-upload` (aispense). Output:
`docs/features/document-upload/verification.md` with gate frontmatter and sections Test results,
Evidence, Code review, Matrix coverage, Regressions, Decision, Iteration log. Read-only on code.

## 2. Current implementation state

All runs are done (this session), all exit 0. Do NOT re-run any of them:
- Backend phpunit: 250 tests (architecture 8, integration 242), 15 558 assertions, 0 failures → `evidence/backend-junit.xml`.
- `composer qa`: exit 0 (PSR-4, CS-Fixer 0/199, PHPStan OK, Deptrac 0/0, phpcpd none, PHPUnit OK 250).
- `npm run qa`: exit 0 (Prettier, ESLint 0 warnings, tsc, jscpd 0 clones).
- E2E: 141 passed (2.0m), exit 0; `down -v` done. `evidence/e2e/junit.xml` tests=141 failures=0; `evidence/e2e/html/index.html` exists; screenshots `evidence/e2e/artifacts/<folder>/test-finished-1.png` (139; 2 API-only tests have none). All folder names cited in verification.md were checked with ls/Glob.
- Production smoke: 25/25 PASS, ends "All production smoke checks passed."; `down -v` done → `evidence/prod-smoke.txt`.
- ScaleTest re-run with SCALE_REPORT → `evidence/scale-report.txt` (2141 docs, 6000 items, 3 owners; EXPLAIN indexes per path; worst p95 19.7 ms PUT lines).

## 3. Completed tasks

- Every run above.
- `verification.md` **written in full**: status PASS, findings 0/0/4/9, 86 evidence lines (FR-1..47, NFR-1..39).

## 4. Changed files

- `docs/features/document-upload/verification.md` (rewritten).
- `evidence/backend-junit.xml`, `evidence/e2e/**`, `evidence/prod-smoke.txt`, `evidence/scale-report.txt` (new).

## 5. Important technical decisions

- PASS: all suites green, the iteration-3 critical (prod download 403) is fixed (LocalFileStorage.php:27-28 modes 0755/0644 + chmod :179), and all 9 high evidence gaps have tests that passed.
- One claim is still unchecked: the NFR-16 evidence line says "UploadSafetyTest (storage and database failure leave no file)". UploadSafetyTest has only `testUploadsAreLimitedPerUser`, `testAStorageFailureIsAStructuredErrorAndLeavesNoDocument` and `testTheLogsHoldIdsButNoPersonalData`, so the "database failure" part is not shown there.

## 6. Known bugs

None in the application.

## 7. Next tasks

1. Grep `backend/tests/Integration/Document/` for a test where a database failure after the file is stored leaves no file (e.g. `ConcurrentWritesTest`, `UploadDocumentTest`, or a name containing `Database`/`Rollback`/`NoFile`). Check `correctness-matrix.md` row NFR-16 for its exact criterion.
2. If a test exists and is in `evidence/backend-junit.xml`: fix the NFR-16 line in verification.md (the `## Evidence` line and the `## Matrix coverage` row) so it names that test instead of UploadSafetyTest for the database case. Keep PASS.
3. If no test covers the clause the matrix requires: NFR-16 lacks evidence → [high]. Set `status: FAIL`, `responsible: be`, findings 0/1/4/9, NFR-16 FAIL in Evidence and Matrix coverage, and add a BE fix list item in Decision: "an integration test where a real DB constraint failure after the file is written leaves no file on disk". Update the Iteration log's last row.
4. End the turn.

## 8. Exact place where work was interrupted

`verification.md` was written; I was checking the NFR-16 "database failure" claim (task 7.1) when the handoff came.
