# HANDOFF — document-upload — verifier — 01

## 1. Project goal

Verify stage (fix iteration 3) of feature `document-upload` in aispense. Write
`docs/features/document-upload/verification.md` with the gate frontmatter
(`status`, `findings`, `responsible` on FAIL) and sections `## Test results`, `## Evidence`,
`## Code review`, `## Matrix coverage`, `## Regressions`, `## Decision`, `## Iteration log`.
Evidence lives in `docs/features/document-upload/evidence/`. Read-only on code.

## 2. Current implementation state

Runs done in this session (all by me, results read from exit codes):

| Run | Result |
|---|---|
| Backend `docker compose run --rm -v ./docs:/docs backend vendor/bin/phpunit --testdox --log-junit /docs/features/document-upload/evidence/backend-junit.xml` | exit 0, **OK 242 tests, 6683 assertions** (architecture 8 = BoundedContexts 2 + DocumentStatusStorage 3 + TestStrategy 3; integration 234). JUnit at `evidence/backend-junit.xml`. |
| `docker compose run --rm backend composer qa` | exit 0: PSR-4 7527 classes, CS-Fixer 0/193, PHPStan OK, Deptrac layers 0 violations/0 uncovered (946 allowed), contexts 0 violations (175 allowed), phpcpd no clones, PHPUnit 242 OK |
| `docker compose run --rm frontend npm run qa` | exit 0: Prettier clean, ESLint 0/0, tsc (3 configs) 0, jscpd 0 clones (171 files, 11 536 lines) |
| E2E `docker compose -f docker-compose.e2e.yml run --rm --build -e E2E_REPORT_DIR=/docs/features/document-upload/evidence/e2e e2e` | **STILL RUNNING** in background (task id `bahuhmoyx`, output `/private/tmp/claude-501/-Users-wojciech--mlx-serve-workspace-aispense/ebb95b51-82f0-4d75-b88e-0830976c0981/tasks/bahuhmoyx.output`). At handoff ~120 chromium tests passed, none failed; bulk and isolated projects pending. Expected total 141 (reviewer run). |

Not yet run: `docker compose -f docker-compose.e2e.yml down -v`, production smoke test, smoke `down -v`.

## 3. Completed tasks

- Read: progress.md, correctness-matrix.md (152 rows, 86 IDs), quality-gate.md, code-review-be.md, code-review-fe.md, security-review.md, be-changes.md (timing section lines 250-272).
- Checked backend tests against the matrix scale rows (findings below).
- FE e2e titles mapped (see section 5).

## 4. Changed files

- Created `docs/features/document-upload/evidence/` with `backend-junit.xml` and `e2e/` (artifacts being written by the running e2e).
- This handoff. `verification.md` NOT yet written.

## 5. Important technical decisions

Decision so far: **FAIL, responsible: be** (unless something else turns up in e2e/smoke). Backend P0 requirements whose matrix criteria have no test in the suite (each `[high]`, "requirement without evidence" / scalability "prove it" rule):

1. **NFR-33 (P0)**: no `EXPLAIN` test of the category-sum query. `backend/tests/Integration/Document/ExpenseQueryTest.php` has no query count and no `explain()`; `be-changes.md:321` falsely claims "ExpenseQueryTest (constant query count, EXPLAIN)". Fix: add EXPLAIN + constant-query-count assertions for `documentTotals`/`itemTotals`/`remainderTotals`/`page` of `ExpenseQuery`.
2. **NFR-30 (P0)**: EXPLAIN only for list, filtered list, next page, draft count (`ListDocumentsTest:135-155`) and vendor name search (`VendorsTest:143`). Missing: idempotency lookup `(owner_id, idempotency_key)`, vendor by tax id, categories by owner and parent, category sum, items and VAT lines by `document_id`.
3. **NFR-32 (P0)**: `queriesOf` used only in ListDocuments, Vendors, Categories tests. Missing: identical query count for writing 5 vs 100 items (`PUT /api/documents/{id}/lines`) and for detail reads with 5 vs 100 items (`GET /api/documents/{id}`).
4. **NFR-28 (P0)**: p95 latency exists only as a manual timing table in `be-changes.md:261-271` (10 000 docs, client-timed); no test run by the verifier observes it → claim, not evidence. Fix: a recorded, re-runnable measurement (e.g. an integration test or console command over generated data asserting p95 ≤ 200/300 ms) whose output is kept as evidence.
5. **NFR-27 (P0)**: the "thousands of documents and items, several owners" index proof is absent (list tests use ≤ 8 docs); 100-uploads-under-the-limit is proven only from the FE side (bulk e2e, 100 files through real stack) — accept that part via e2e.
6. **FR-12 / NFR-17 (P0)**: "two concurrent requests with the same key give one row and one file" not tested (only sequential retry `UploadDocumentTest:111-154`). **FR-36 (P0)**: "two concurrent creations yield one vendor" not tested (`VendorsTest:59` is sequential).
7. **NFR-16 (P0)**: only storage failure tested (`UploadSafetyTest:36`). Missing: database failure leaves no file (real constraint), failed details+items multi-step write leaves previous state.
8. **NFR-10 (P0)**: only `ListDocumentsTest::testListingChangesNothing`; GET on detail, file, summary, categories, vendors, currencies not asserted unchanged. Could be medium if judged partial; I planned high (P0 clause untested).
9. **NFR-11 (P1)**: log test (`UploadSafetyTest:48`) covers upload/update/complete only; not delete, vendor/category creation, failure paths, 100 uploads; not vendor name, amount, address, document number, idempotency key, category name. Partial → high (P1 missing clause) or medium; I planned high.
10. **FR-44 (P1)**: "burst of 100 uploads passes" not in BE; covered by e2e `bulk-uploads.spec.ts:84` → accept with e2e evidence.

Accepted / not findings:
- FR-13 and NFR-38 unknown status: evidence is `tests/Architecture/DocumentStatusStorageTest` (3 tests) + e2e `documents.spec.ts:254` "a status this version does not know shows a neutral label and no error" (quality gate asked verifier to cite these). Note as low (matrix type mismatch).
- Carry over open medium/low from reviews: LocalFileStorage sweep linear (medium), migration docblock 12 vs 8 hex (low), DATETIME vs DATETIME(6) (low), reducer.ts:246 requestedKind (low), reducer.ts:132 pendingSaves unbounded (low), security lows (lockOwned before owner check, signature-only MediaType, multipart CSRF note).
- be-changes.md:321 false claim → also a medium/low doc accuracy finding.

FE e2e test → matrix mapping (spec:line):
- uploads.spec.ts: 63 JPEG/PNG/PDF drafts (FR-1); 79 kind default (FR-4); 96 mixed selection (FR-3, FR-6, FR-2 client); 122 exactly 10 MB (FR-2); 128 refusals not retried (FR-9, NFR-13, FR-2 nginx 413); 153 network/500/429 retried same key (FR-9); 188 dropped answer one document (FR-12 FE); 211 failed after 5 attempts (FR-9); 240 panel across pages (FR-10, FR-8, NFR-20); 279 drop queues (FR-5).
- bulk-uploads.spec.ts: 84 100 dropped, 3 at a time, list requests < 25, bounded panel rows, responsive (FR-5, FR-7, FR-21, NFR-12, NFR-22, FR-44 burst); 116 many pages few rows (NFR-37); 135 100 by keyboard + reload (FR-5 picker, FR-11); 160 sign-out stops batch (FR-30); 176 expired session (FR-30).
- documents.spec.ts: 47 / 58 nav (FR-17, NFR-26); 70 newest first facts per status (FR-18, FR-17); 108 keyboard list; 119 focus kept; 135 drafts filter/count (FR-19); 163 deleted elsewhere (FR-23); 187 loading, 198 error, 211 background reload (FR-20); 235 filter cancels request (NFR-21); 254 unknown status (NFR-38, FR-13).
- documents-isolated.spec.ts: 52 empty / filtered empty (FR-20); 70 count after complete (FR-19); 88 load more focus (FR-17); 112 delete dialog (FR-23).
- document-details.spec.ts: 57 valid form completes (FR-14); 79 currency digits (FR-14); 101 field errors (FR-15); 128 edit complete (FR-16); 154 vendor debounce/cancel (FR-36, NFR-21); 199 vendor search error axe; 210 new vendor NIP (FR-37, FR-36); 244 view/download cookie only (FR-22, NFR-6); 283 no double submit (NFR-21).
- document-extras.spec.ts: 48 number/dates/payment/place/buyer (FR-38, FR-39, FR-40, FR-41); 79 reversed period, bad buyer NIP (FR-39, FR-41); 111 items keyboard reorder (FR-31); 162 discount/line total (FR-46, FR-32); 193 VAT lines (FR-42).
- document-saves.spec.ts: 79, 112, 149, 174 save ordering.
- categories.spec.ts: 105 picker both levels filter (FR-47); 151 axe open list; 177 top-level 320px; 193 failed load retry; 215 own top-level (FR-35); 231 own subcategory, clash (FR-35).
- Existing: layout, users, app, keyboard, responsive, accessibility, design-system, api-docs (NFR-26 regressions).

Screenshot paths: `evidence/e2e/artifacts/<folder>/test-finished-1.png` (folder names like `uploads-a-JPEG-a-PNG-and-a-64d8e-ackground-and-become-drafts-chromium`); verify exact filenames with `ls` before linking. HTML report expected at `evidence/e2e/html/index.html`.

## 6. Known bugs

None in the run itself. The backend gaps above are test-coverage gaps, not observed failures.

## 7. Next tasks

1. Wait for e2e task `bahuhmoyx` to finish; read its exit code and the summary (`N passed`, failed/flaky/skipped). If the task is gone, re-run the e2e command once.
2. `docker compose -f docker-compose.e2e.yml down -v`.
3. Production smoke: `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build -e SMOKE_REPORT=/docs/features/document-upload/evidence/prod-smoke.txt smoke`, then `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml down -v`. Read `evidence/prod-smoke.txt`; any failure is `[critical]`. Check it contains the NFR-24 checks (upload draft, same-key repeat, download bytes + headers via X-Accel, details with system subcategory, delete, 401s, >2 MB upload, over-limit refused) and the internal-path 404 (FR-43, NFR-9, FR-27, FR-29).
4. `ls` evidence/e2e (html/index.html, junit xml, artifacts) to get exact link paths.
5. Write `verification.md`: status FAIL, responsible be, findings count (≈9 high from section 5 + carried medium/low), Evidence lines per matrix ID (PASS where proven, FAIL for NFR-27/28/30/32/33, FR-12, FR-36, NFR-10, NFR-11, NFR-16, NFR-17), BE fix list per section 5, FE: none (unless e2e/smoke fail). Iteration log from progress.md: iter 0 BE review FAIL (orphan sweep, completeDetails invariant, table write in test; fixed in 3dbb1b1) → iter 1 BE review PASS; FE iter 1 review FAIL → iter 2 FAIL (flaky locator, section status, loadDetail ordering) → iter 3 PASS (9addca5); security PASS, quality gate PASS; verify iter 3 = this run.

## 8. Exact place where work was interrupted

E2E suite running in background (task `bahuhmoyx`, ~120 of ~141 tests passed, 0 failed so far). Backend tests, backend qa and frontend qa all completed with exit 0. Smoke test not started. `verification.md` not written.
