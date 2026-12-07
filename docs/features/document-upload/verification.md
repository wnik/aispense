---
feature: document-upload
stage: verify
status: FAIL
findings: { critical: 1, high: 9, medium: 2, low: 8 }
responsible: be
---

# Verification — document-upload (fix iteration 3)

Handoff check: `handoffs/HANDOFF-document-upload-verifier-01.md` matched the artifacts and the code. The e2e run it left in the background had finished: the reporter printed `141 passed (2.0m)` and the run exited with code 0, and `evidence/e2e/junit.xml` reports `tests="141" failures="0" skipped="0" errors="0"`. This session then tore down the e2e stack and ran the production smoke test, which **failed**.

## Test results

| Suite | Command | Exit | Result |
|---|---|---|---|
| Backend architecture | `docker compose run --rm -v ./docs:/docs backend vendor/bin/phpunit --testdox --log-junit …/backend-junit.xml` | 0 | architecture **8/8** (BoundedContexts 2, DocumentStatusStorage 3, TestStrategy 3) |
| Backend integration | same run | 0 | integration **234/234** (242 tests, 6 683 assertions in total) |
| Backend QA | `docker compose run --rm backend composer qa` | 0 | PSR-4 strict OK, PHP-CS-Fixer 0 files, PHPStan max OK, Deptrac layers 0 / contexts 0 violations, phpcpd no clones, PHPUnit 242 OK |
| Frontend QA | `docker compose run --rm frontend npm run qa` | 0 | Prettier clean, ESLint 0 errors / 0 warnings, tsc 0 errors, jscpd 0 clones |
| End to end | `docker compose -f docker-compose.e2e.yml run --rm --build -e E2E_REPORT_DIR=… e2e` | 0 | e2e **141/141** (chromium 132, bulk 5, isolated 4), 0 flaky, 0 skipped; `down -v` done |
| Production smoke | `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build -e SMOKE_REPORT=… smoke` | **1** | **17 PASS, 1 FAIL, then aborted**: `GET /api/documents/{id}/file serves the stored bytes` got status 403; `down -v` done |

Summary: architecture 8/8, integration 234/234, e2e 141/141, production smoke **FAILED** (17/18 checks reached, the rest not run).

### Production smoke failure: root cause (observed)

- nginx error log: `open() "/app/var/documents/2026/12/01a25133-….png" failed (13: Permission denied)`. The access log shows `GET /api/documents/{id}/file` 403. PHP-FPM itself returned 200 with the `X-Accel-Redirect`.
- `ls -lnR /app/var/documents` in the nginx container: the folders `2026/` and `2026/12/` are `drwxr-x---` owned by `82:82` (`www-data`), and the file is `-rw-r--r--`. `id nginx` gives `uid=101 gid=101`, so nginx cannot get into the folders.
- Cause: `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:154` creates folders with `mkdir($directory, 0o770, true)`, which the FPM umask turns into `0750`. The read-only nginx mount (FR-43, Q-1 answer) therefore cannot read any stored file. This code has been there since d7f8fe5, the first backend implementation. Dev and e2e run as root, which is why e2e passes.
- Effect: in production no user can view or download any document. The smoke script stopped at this check, so these were not observed in production: no `X-Accel-Redirect` leak to the client, the internal-path 404, delete, 401 on upload and download without a session, an upload above 2 MB, and the refusal of an over-limit file.

## Evidence

Reports: [backend JUnit](evidence/backend-junit.xml) · [Playwright HTML report](evidence/e2e/html/index.html) · [Playwright JUnit](evidence/e2e/junit.xml) · [production smoke](evidence/prod-smoke.txt) (**ends with a FAIL**). Backend test names below are test classes in `evidence/backend-junit.xml`. Screenshots are `evidence/e2e/artifacts/<test>/test-finished-1.png`.

- FR-1 PASS — UploadDocumentTest; uploads.spec.ts › a JPEG, a PNG and a PDF upload in the background and become drafts — [screenshot](evidence/e2e/artifacts/uploads-a-JPEG-a-PNG-and-a-64d8e-ackground-and-become-drafts-chromium/test-finished-1.png)
- FR-2 PASS — UploadDocumentTest; uploads.spec.ts › a file of exactly 10 MB uploads through the real stack, › answers that refuse a file are shown on it and never retried — [screenshot](evidence/e2e/artifacts/uploads-a-file-of-exactly--b71e7-oads-through-the-real-stack-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/uploads-answers-that-refus-8bb38-own-on-it-and-never-retried-chromium/test-finished-1.png)
- FR-3 PASS — UploadDocumentTest (content sniffing); uploads.spec.ts › a mixed selection reports each invalid file and uploads the valid ones — [screenshot](evidence/e2e/artifacts/uploads-a-mixed-selection--7fff3--and-uploads-the-valid-ones-chromium/test-finished-1.png)
- FR-4 PASS — UploadDocumentTest, UpdateDocumentTest; uploads.spec.ts › the kind defaults to receipt; invoice and bill are recorded as chosen — [screenshot](evidence/e2e/artifacts/uploads-the-kind-defaults--f14d6-bill-are-recorded-as-chosen-chromium/test-finished-1.png)
- FR-5 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time while the user keeps working; › 100 files chosen by keyboard…; uploads.spec.ts › dropping files on the upload area queues them — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png), [screenshot](evidence/e2e/artifacts/uploads-dropping-files-on-the-upload-area-queues-them-chromium/test-finished-1.png)
- FR-6 PASS — UploadDocumentTest; uploads.spec.ts › a mixed selection reports each invalid file and uploads the valid ones — [screenshot](evidence/e2e/artifacts/uploads-a-mixed-selection--7fff3--and-uploads-the-valid-ones-chromium/test-finished-1.png)
- FR-7 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time while the user keeps working — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- FR-8 PASS — uploads.spec.ts › the panel stays and keeps counting across pages, by keyboard and accessibly — [screenshot](evidence/e2e/artifacts/uploads-the-panel-stays-an-5e42a--by-keyboard-and-accessibly-chromium/test-finished-1.png)
- FR-9 PASS — uploads.spec.ts › a network error, a 500 and a 429 are retried with the same key, then succeed; › a file that keeps failing is marked failed after 5 attempts… — [screenshot](evidence/e2e/artifacts/uploads-a-network-error-a--58cfe-h-the-same-key-then-succeed-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/uploads-a-file-that-keeps--27775-attempts-and-can-be-retried-chromium/test-finished-1.png)
- FR-10 PASS — uploads.spec.ts › the panel stays and keeps counting across pages, by keyboard and accessibly — [screenshot](evidence/e2e/artifacts/uploads-the-panel-stays-an-5e42a--by-keyboard-and-accessibly-chromium/test-finished-1.png)
- FR-11 PASS — UploadSafetyTest; bulk-uploads.spec.ts › 100 files chosen by keyboard: a reload keeps the uploaded ones and sends no more — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-files-cho-b9b6b-aded-ones-and-sends-no-more-bulk/test-finished-1.png)
- FR-12 FAIL — UploadDocumentTest (sequential retry) and uploads.spec.ts › a dropped first answer is retried with the same key and leaves exactly one document — [screenshot](evidence/e2e/artifacts/uploads-a-dropped-first-an-22a97-leaves-exactly-one-document-chromium/test-finished-1.png); the criterion's *two concurrent requests with the same key* has no test
- FR-13 PASS — DocumentStatusStorageTest (architecture, 3 tests); documents.spec.ts › a status this version does not know shows a neutral label and no error — [screenshot](evidence/e2e/artifacts/documents-a-status-this-ve-67c78--neutral-label-and-no-error-chromium/test-finished-1.png)
- FR-14 PASS — CompleteDocumentDetailsTest; document-details.spec.ts › a valid form completes…, › the amount takes as many decimals as the currency has — [screenshot](evidence/e2e/artifacts/document-details-a-valid-f-45495--the-list-shows-the-expense-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/document-details-the-amoun-f7255-ecimals-as-the-currency-has-chromium/test-finished-1.png)
- FR-15 PASS — CompleteDocumentDetailsTest; document-details.spec.ts › invalid values are reported per field and keep what was typed — [screenshot](evidence/e2e/artifacts/document-details-invalid-v-cdc48-eld-and-keep-what-was-typed-chromium/test-finished-1.png)
- FR-16 PASS — UpdateDocumentTest; document-details.spec.ts › a complete document opens prefilled, saves edits and keeps its file — [screenshot](evidence/e2e/artifacts/document-details-a-complet-466e2-es-edits-and-keeps-its-file-chromium/test-finished-1.png)
- FR-17 PASS — ListDocumentsTest; documents.spec.ts › the navigation leads to Documents and marks it current; documents-isolated.spec.ts › "Load more" by keyboard keeps focus… — [screenshot](evidence/e2e/artifacts/documents-the-navigation-l-86017-uments-and-marks-it-current-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-isolated--Load-m-b2d3a-he-end-of-the-list-takes-it-isolated/test-finished-1.png)
- FR-18 PASS — ListDocumentsTest; documents.spec.ts › entries are newest first and show their facts per status — [screenshot](evidence/e2e/artifacts/documents-entries-are-newe-9de65-show-their-facts-per-status-chromium/test-finished-1.png)
- FR-19 PASS — ListDocumentsTest; documents.spec.ts › the drafts filter shows only drafts and the count of all drafts; documents-isolated.spec.ts › the draft count follows the server… — [screenshot](evidence/e2e/artifacts/documents-the-drafts-filte-7953d-and-the-count-of-all-drafts-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-isolated-the-dra-0921a--after-a-draft-is-completed-isolated/test-finished-1.png)
- FR-20 PASS — documents.spec.ts › a slow list shows a loading state, › a failed list shows an error with "Try again"; documents-isolated.spec.ts › empty state — [screenshot](evidence/e2e/artifacts/documents-a-slow-list-shows-a-loading-state-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-a-failed-list-shows-an-error-with-Try-again--chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-isolated-a-user--20c11-ilter-without-match-its-own-isolated/test-finished-1.png)
- FR-21 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time… (list requests < 25); documents.spec.ts › a new upload refreshing the list keeps keyboard focus — [screenshot](evidence/e2e/artifacts/documents-a-new-upload-ref-fd811--keyboard-focus-in-the-list-chromium/test-finished-1.png)
- FR-22 FAIL — DocumentFileTest and document-details.spec.ts › view and download serve the stored bytes with the cookie only pass in dev/e2e — [screenshot](evidence/e2e/artifacts/document-details-view-and--47d60--bytes-with-the-cookie-only-chromium/test-finished-1.png); on the production images the download is 403 ([prod-smoke.txt](evidence/prod-smoke.txt) line 19)
- FR-23 PASS — DeleteDocumentTest; documents-isolated.spec.ts › deleting asks first; Cancel keeps the document, Delete removes it and its file — [screenshot](evidence/e2e/artifacts/documents-isolated-deletin-3c0aa-ete-removes-it-and-its-file-isolated/test-finished-1.png)
- FR-24 PASS — Document\AccessControlTest (26 tests), Shared\AccessControlTest
- FR-25 PASS — ExpenseQueryTest; BoundedContextsTest
- FR-26 PASS — UploadDocumentTest, DeleteDocumentTest, SweepOrphanedFilesTest
- FR-27 PASS — smoke upload through nginx and PHP-FPM (prod-smoke.txt line 15); the file was seen on the shared `smoke_documents` volume (`ls -lnR /app/var/documents` in the nginx container)
- FR-28 PASS — OpenApiContractTest, OpenApiDocumentTest
- FR-29 PASS — production upload stored by `www-data` (prod-smoke.txt line 15); the folder mode that stops reads is reported under FR-43 / NFR-24
- FR-30 PASS — bulk-uploads.spec.ts › signing out during a batch stops it…, › an expired session during a batch stops it… — [screenshot](evidence/e2e/artifacts/bulk-uploads-signing-out-d-bc01b-eaves-no-upload-data-behind-bulk/test-finished-1.png), [screenshot](evidence/e2e/artifacts/bulk-uploads-an-expired-se-366e9-t-and-asks-to-sign-in-again-bulk/test-finished-1.png)
- FR-31 PASS — DocumentLinesTest; document-extras.spec.ts › items are added, edited, reordered by keyboard and removed — [screenshot](evidence/e2e/artifacts/document-extras-items-are--c660b--the-default-category-shows-chromium/test-finished-1.png)
- FR-32 PASS — document-extras.spec.ts › a discount or line total above the product is refused; a printed total that differs saves — [screenshot](evidence/e2e/artifacts/document-extras-a-discount-f1184-ed-total-that-differs-saves-chromium/test-finished-1.png)
- FR-33 PASS — DocumentLinesTest; DocumentStatusStorageTest
- FR-34 PASS — DocumentLinesTest
- FR-35 PASS — CategoriesTest; categories.spec.ts › an own top-level…, › an own subcategory…, name clash is a field error — [screenshot](evidence/e2e/artifacts/categories-an-own-top-leve-64a15-le-at-once-and-used-on-save-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/categories-an-own-subcateg-7d63b-name-clash-is-a-field-error-chromium/test-finished-1.png)
- FR-36 FAIL — VendorsTest (sequential) and document-details.spec.ts › the vendor search waits for a pause… — [screenshot](evidence/e2e/artifacts/document-details-the-vendo-0920b-d-cancels-the-stale-request-chromium/test-finished-1.png); the criterion's *two concurrent creations yield one vendor* has no test
- FR-37 PASS — VendorsTest; document-details.spec.ts › a new vendor needs a valid NIP and completes the document — [screenshot](evidence/e2e/artifacts/document-details-a-new-ven-ad5ac--and-completes-the-document-chromium/test-finished-1.png)
- FR-38 PASS — UpdateDocumentTest; document-extras.spec.ts › number, dates, payment, place and buyer… — [screenshot](evidence/e2e/artifacts/document-extras-number-dat-aa130-draft-and-show-after-reload-chromium/test-finished-1.png)
- FR-39 PASS — UpdateDocumentTest; document-extras.spec.ts › a reversed billing period and a bad buyer NIP are field errors… — [screenshot](evidence/e2e/artifacts/document-extras-a-reversed-e7397-plete-document-saves-extras-chromium/test-finished-1.png)
- FR-40 PASS — UpdateDocumentTest; document-extras.spec.ts › number, dates, payment, place and buyer… — [screenshot](evidence/e2e/artifacts/document-extras-number-dat-aa130-draft-and-show-after-reload-chromium/test-finished-1.png)
- FR-41 PASS — UpdateDocumentTest; document-extras.spec.ts › a reversed billing period and a bad buyer NIP… — [screenshot](evidence/e2e/artifacts/document-extras-a-reversed-e7397-plete-document-saves-extras-chromium/test-finished-1.png)
- FR-42 PASS — DocumentLinesTest; document-extras.spec.ts › VAT lines are added, edited and removed and persist after reload — [screenshot](evidence/e2e/artifacts/document-extras-VAT-lines--de0fb-ed-and-persist-after-reload-chromium/test-finished-1.png)
- FR-43 FAIL — DocumentFileTest (empty body + `X-Accel-Redirect`) and the UploadDocumentTest memory assertion pass; the production download through the internal location is 403 Permission denied ([prod-smoke.txt](evidence/prod-smoke.txt)); the internal-path 404 check was not reached
- FR-44 PASS — UploadSafetyTest::testUploadsAreLimitedPerUser, DocumentFileTest::testTooManyFileRequestsAreLimitedPerUser, CategoriesTest::testCreatingCategoriesIsRateLimited, OpenApiContractTest (429 cases for upload, file, vendor and category creation); bulk-uploads.spec.ts › 100 dropped files… (burst of 100 passes) — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- FR-45 PASS — DatabaseSchemaTest, CategoriesTest (56 seeded, one bounded response); migrations ran on the production images (smoke `migrate` service exited 0)
- FR-46 PASS — DocumentLinesTest; document-extras.spec.ts › a discount or line total above the product is refused… — [screenshot](evidence/e2e/artifacts/document-extras-a-discount-f1184-ed-total-that-differs-saves-chromium/test-finished-1.png)
- FR-47 PASS — categories.spec.ts › the picker lists both levels and filters as the user types — [screenshot](evidence/e2e/artifacts/categories-the-picker-list-054bd-d-filters-as-the-user-types-chromium/test-finished-1.png)
- NFR-1 PASS — BoundedContextsTest; `composer qa` Deptrac layers and contexts 0 violations
- NFR-2 PASS — CompleteDocumentDetailsTest, DocumentLinesTest, VendorsTest (domain errors through the API); Deptrac
- NFR-3 PASS — `composer qa` and `npm run qa` exit 0
- NFR-4 PASS — `npm run qa` (tsc strict, ESLint module and naming rules) exit 0
- NFR-5 PASS — `composer qa` exit 0, `npm run qa` exit 0. `git diff main` on the tool configs shows only `deptrac.contexts.yaml` gaining the Document / DocumentContract layers with a stricter ruleset, and `composer.json` adding `symfony/uid` and `symfony/rate-limiter`. No weakening, no new suppressions.
- NFR-6 PASS — SessionTest; users.spec.ts › the token stays in an HttpOnly cookie…; document-details.spec.ts › view and download… with the cookie only — [screenshot](evidence/e2e/artifacts/users-users-session-cookie-0803c--JavaScript-URL-and-storage-chromium/test-finished-1.png)
- NFR-7 PASS — Document\AccessControlTest, CategoriesTest, UploadDocumentTest (owner-scoped key)
- NFR-8 PASS — UploadDocumentTest, CompleteDocumentDetailsTest
- NFR-9 PASS — DocumentFileTest (nosniff, safe Content-Disposition, CSP, `Cache-Control: private`); document-details.spec.ts › view and download… through the e2e nginx — [screenshot](evidence/e2e/artifacts/document-details-view-and--47d60--bytes-with-the-cookie-only-chromium/test-finished-1.png); the production header check was not reached (see FR-43)
- NFR-10 FAIL — ListDocumentsTest::testListingChangesNothing only; no test asserts that GETs on detail, file, summary, categories, vendors or currencies change nothing
- NFR-11 FAIL — SessionLoggingTest, UploadSafetyTest (upload, update, complete only); delete, vendor and category creation, failure paths and the PII fields listed in the criterion are not asserted
- NFR-12 PASS — UploadDocumentTest, DocumentLinesTest, UpdateDocumentTest::testABodyLargerThanTheLimitIsRefused (bounds); bulk-uploads.spec.ts › 100 dropped files… — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- NFR-13 PASS — ApiErrorsTest, UploadDocumentTest; uploads.spec.ts › answers that refuse a file are shown on it and never retried — [screenshot](evidence/e2e/artifacts/uploads-answers-that-refus-8bb38-own-on-it-and-never-retried-chromium/test-finished-1.png)
- NFR-14 PASS — OpenApiContractTest, ApiDocsDevTest, ApiDocsAbsentTest; smoke lines 6-8 and 12-14 (docs 404 in production)
- NFR-15 PASS — DatabaseSchemaTest, DocumentStatusStorageTest
- NFR-16 FAIL — UploadSafetyTest covers storage failure only; database failure leaving no file and a failed multi-step details+items write keeping the previous state are not tested
- NFR-17 FAIL — UploadDocumentTest (sequential replay, `Idempotent-Replayed`); smoke line 16; concurrent same-key requests are not tested
- NFR-18 PASS — DatabaseSchemaTest, CategoriesTest; production `migrate` exited 0
- NFR-19 PASS — CompleteDocumentDetailsTest, CurrenciesTest; document-details.spec.ts › the amount takes as many decimals as the currency has — [screenshot](evidence/e2e/artifacts/document-details-the-amoun-f7255-ecimals-as-the-currency-has-chromium/test-finished-1.png)
- NFR-20 PASS — accessibility.spec.ts (axe, all states), categories.spec.ts › the open category list passes axe…, uploads.spec.ts › the panel… accessibly — [screenshot](evidence/e2e/artifacts/categories-the-open-catego-2e011--the-rest-of-the-page-inert-chromium/test-finished-1.png)
- NFR-21 PASS — documents.spec.ts › switching the filter cancels the list request still running; document-details.spec.ts › a second submit while saving sends no second request… — [screenshot](evidence/e2e/artifacts/documents-switching-the-fi-2dc24--list-request-still-running-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/document-details-a-second--ae05f--failed-save-can-be-retried-chromium/test-finished-1.png)
- NFR-22 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time while the user keeps working — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- NFR-23 PASS — TestStrategyTest; ESLint (no spec files in `src`)
- NFR-24 FAIL — [prod-smoke.txt](evidence/prod-smoke.txt): the download check fails (403) and the run stops; delete, 401s, the >2 MB upload and the over-limit refusal were not reached
- NFR-25 PASS — README diagram present between the markers (architecture stage accepted by the orchestrator)
- NFR-26 PASS — SessionTest, CurrentUserTest, RemovedEndpointsTest; layout, users, keyboard, responsive, accessibility, api-docs specs all pass; smoke lines 2-13 — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--a8f50-the-dashboard-and-documents-chromium/test-finished-1.png)
- NFR-27 FAIL — 100 uploads through the real stack proven by bulk-uploads.spec.ts; the backend proof over thousands of documents and items with several owners does not exist (list tests use ≤ 8 documents)
- NFR-28 FAIL — p95 latency exists only as a hand-made timing table in `be-changes.md:261-271`; no test I could run measures it
- NFR-29 PASS — the smoke stack shares one volume between backend and nginx; no session state (cookie JWT); SweepOrphanedFilesTest
- NFR-30 FAIL — EXPLAIN only for list, filtered list, next page, draft count (ListDocumentsTest) and vendor name search (VendorsTest); idempotency lookup, vendor by tax id, categories by owner/parent, category sum, items and VAT lines by document have none
- NFR-31 PASS — ListDocumentsTest (keyset cursor, bounded limit, invalid cursor refused)
- NFR-32 FAIL — constant query count asserted only in ListDocumentsTest, VendorsTest, CategoriesTest; not for `PUT /api/documents/{id}/lines` (5 vs 100 items) or `GET /api/documents/{id}` (5 vs 100 items)
- NFR-33 FAIL — ExpenseQueryTest has no query-count and no EXPLAIN assertion
- NFR-34 PASS — UploadDocumentTest (10 MB passes, one byte over refused, testABodyLargerThanPhpAcceptsIsAJsonPayloadTooLarge); uploads.spec.ts › a file of exactly 10 MB uploads through the real stack, › answers that refuse a file… (nginx 413) — [screenshot](evidence/e2e/artifacts/uploads-a-file-of-exactly--b71e7-oads-through-the-real-stack-chromium/test-finished-1.png); the production limit checks were not reached
- NFR-35 PASS — DocumentFileTest (`Cache-Control: private`), CategoriesTest (cache headers)
- NFR-36 PASS — UploadDocumentTest (peak memory far below 10 MB), DocumentFileTest (empty body with `X-Accel-Redirect`)
- NFR-37 PASS — bulk-uploads.spec.ts › after loading many pages the list keeps few rows in the page — [screenshot](evidence/e2e/artifacts/bulk-uploads-after-loading-cbcbc--keeps-few-rows-in-the-page-bulk/test-finished-1.png)
- NFR-38 PASS — DocumentStatusStorageTest; documents.spec.ts › a status this version does not know shows a neutral label and no error — [screenshot](evidence/e2e/artifacts/documents-a-status-this-ve-67c78--neutral-label-and-no-error-chromium/test-finished-1.png); `npm run qa` (label map typing)
- NFR-39 PASS — ExpenseQueryTest (top-level sums include subcategories), CategoriesTest (stable keys)

## Code review

**Critical**

1. **[critical] Production downloads are broken.** `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:154` creates storage folders with `0o770`. Under the FPM umask they become `0750` owned by `www-data` (82), and nginx (uid 101) on its read-only mount gets `Permission denied`. Every view and download in production is 403 (FR-22, FR-43, NFR-24 broken; the smoke test fails). The architecture (`architecture.md:229`, `:948`) and `be-changes.md:91` covered only *write* permissions, never nginx *read* access. Dev and e2e run as root, so no test ran into it.

**High**

2. **[high] NFR-33 not proven.** `backend/tests/Integration/Document/ExpenseQueryTest.php` has no query count and no `EXPLAIN`. `be-changes.md:321` wrongly claims "ExpenseQueryTest (constant query count, EXPLAIN)".
3. **[high] NFR-30 not proven** for the idempotency lookup `(owner_id, idempotency_key)`, vendor by tax id, categories by owner and parent, the category sum, and items and VAT lines by `document_id`.
4. **[high] NFR-32 not proven** for writing lines (5 vs 100 items) and reading one document's detail (5 vs 100 items).
5. **[high] NFR-28 has no evidence.** The only p95 figures are a manual table in `be-changes.md`; nothing re-runnable records them.
6. **[high] NFR-27 has no evidence** for the index proof over thousands of documents and items with several owners.
7. **[high] FR-12 / NFR-17 / FR-36 concurrency clauses untested.** No test sends two concurrent same-key uploads (one row, one file) or two concurrent vendor creations (one vendor).
8. **[high] NFR-16 partially untested.** No test covers a database failure leaving no file, or a failed multi-step details+items write keeping the previous state.
9. **[high] NFR-10 partially untested.** Only the list GET is asserted to change nothing.
10. **[high] NFR-11 partially untested.** There are no log assertions for delete, vendor and category creation, or failure paths, and none that the vendor name, amount, address, document number, idempotency key or category name stay out of the logs.

**Medium**

11. [medium] `LocalFileStorage` sweep scans the month folder linearly per call (carried over from the BE review).
12. [medium] `be-changes.md:321` misreports the test coverage (see 2): the documentation does not match the code.

**Low**

13. [low] The migration docblock says 12 hex digits where the code uses 8 (BE review).
14. [low] `DATETIME` vs `DATETIME(6)` inconsistency between tables (BE review).
15. [low] `frontend/src/features/documents/redux/reducer.ts:246` keeps `requestedKind` after it has been used (FE review).
16. [low] `reducer.ts:132` `pendingSaves` has no bound (FE review).
17. [low] `lockOwned` is taken before the owner check (security review).
18. [low] The media type check is signature-only (security review).
19. [low] Multipart CSRF relies on SameSite=Strict only; documented (security review).
20. [low] The FR-13 / NFR-38 matrix rows say `integration` but are proven by an architecture test plus e2e.

The frontend has no new findings. Its static checks are clean, and all 141 e2e tests pass against the dev stack.

## Matrix coverage

| Requirement | Test(s) | Result |
|---|---|---|
| FR-1 … FR-11 | UploadDocumentTest, UploadSafetyTest; uploads.spec.ts, bulk-uploads.spec.ts | PASS |
| FR-12 | UploadDocumentTest (sequential); uploads.spec.ts:188 — concurrent clause missing | FAIL |
| FR-13 | DocumentStatusStorageTest; documents.spec.ts:254 | PASS |
| FR-14 … FR-21 | CompleteDocumentDetailsTest, UpdateDocumentTest, ListDocumentsTest; document-details, documents, documents-isolated specs | PASS |
| FR-22 | DocumentFileTest; document-details.spec.ts:244 — production download 403 | FAIL |
| FR-23 … FR-35 | DeleteDocumentTest, AccessControlTest, ExpenseQueryTest, OpenApi tests, DocumentLinesTest, CategoriesTest; specs; smoke upload | PASS |
| FR-36 | VendorsTest (sequential); document-details.spec.ts:154 — concurrent clause missing | FAIL |
| FR-37 … FR-42 | VendorsTest, UpdateDocumentTest, DocumentLinesTest; document-extras.spec.ts | PASS |
| FR-43 | DocumentFileTest, UploadDocumentTest; production smoke download 403 | FAIL |
| FR-44 … FR-47 | rate-limit tests, DatabaseSchemaTest, CategoriesTest, DocumentLinesTest; bulk, extras, categories specs | PASS |
| NFR-1 … NFR-9 | Architecture tests, qa suites, AccessControlTest, DocumentFileTest, SessionTest; users and document-details specs | PASS |
| NFR-10 | ListDocumentsTest only | FAIL |
| NFR-11 | SessionLoggingTest, UploadSafetyTest (partial) | FAIL |
| NFR-12 … NFR-15 | bounds, ApiErrorsTest, OpenApi tests, DatabaseSchemaTest | PASS |
| NFR-16 | UploadSafetyTest (storage failure only) | FAIL |
| NFR-17 | sequential replay only | FAIL |
| NFR-18 … NFR-23 | DatabaseSchemaTest, CurrenciesTest, axe, cancellation, bulk specs, TestStrategyTest | PASS |
| NFR-24 | prod-smoke.txt — FAIL at download | FAIL |
| NFR-25, NFR-26 | README diagram; regression specs and identity tests | PASS |
| NFR-27, NFR-28 | no backend proof at scale; no recorded p95 | FAIL |
| NFR-29 | smoke shared volume, stateless | PASS |
| NFR-30, NFR-32, NFR-33 | EXPLAIN / query count only on some paths | FAIL |
| NFR-31, NFR-34 … NFR-39 | ListDocumentsTest, UploadDocumentTest, DocumentFileTest, bulk spec, DocumentStatusStorageTest, ExpenseQueryTest | PASS |

## Regressions

No regressions in existing behaviour. The identity and session suites (SessionTest, CurrentUserTest, RemovedEndpointsTest, ApiDocs tests) and the existing e2e specs (layout, users, app, keyboard, responsive, accessibility, design-system, api-docs) all pass, and production smoke checks 1-13 (app over HTTPS, redirect, sign-in, cookie, `/api/users/me`, API docs 404) pass. The production failure is in new functionality (document download), not a regression.

## Decision

**FAIL — responsible: be.** One critical finding (production downloads are broken) and nine high ones (P0/P1 requirements without evidence).

### BE fix list

1. **Storage permissions (critical).** Make stored folders readable by the nginx container's read-only mount. For example, create folders as `0o755` and files as `0o644`, and set the mode explicitly with `chmod` after `mkdir` and after the atomic rename so the umask cannot narrow it. Alternatively, use a shared group that nginx belongs to, if the architecture prefers that; document the choice in `be-changes.md`. Then run the production smoke test to the end: every NFR-24 check must PASS, including the download with identical bytes and the safety headers, no `X-Accel-Redirect` leaked to the client, `GET /_documents/` 404, delete, 401s without a session, the >2 MB upload and the over-limit refusal. Record it in `be-changes.md`.
2. **NFR-33.** In `ExpenseQueryTest`, assert a constant query count as the data grows, and that `EXPLAIN` uses the named index for the category-sum queries (`documentTotals`, `itemTotals`, `remainderTotals`, `page`).
3. **NFR-30.** Add `EXPLAIN` assertions for the idempotency lookup `(owner_id, idempotency_key)`, vendor by tax id, categories by owner and parent, and items and VAT lines by `document_id`.
4. **NFR-32.** Assert identical query counts for `PUT /api/documents/{id}/lines` with 5 vs 100 items, and for `GET /api/documents/{id}` with 5 vs 100 items.
5. **NFR-27 / NFR-28.** Add a re-runnable measurement: an integration test or console command over generated data (thousands of documents and items, several owners). It asserts index use and p95 ≤ 200 ms for reads and ≤ 300 ms for writes, and its output is kept so the verifier can re-run it.
6. **FR-12 / NFR-17 / FR-36.** Add integration tests that fire two concurrent requests (for example two processes or parallel curl handles against the kernel's HTTP stack): the same idempotency key gives one row and one stored file, and concurrent creation of the same vendor gives one vendor.
7. **NFR-16.** Test that a database failure (a real constraint violation) after the file is stored leaves no file. Test that a failed multi-step details+items write leaves the previous state unchanged.
8. **NFR-10.** Assert that every GET endpoint (detail, file, summary, categories, vendors, currencies) leaves the database unchanged.
9. **NFR-11.** Extend the log assertions to delete, vendor and category creation, and the failure paths. Assert that the vendor name, amount, address, document number, idempotency key and category name never appear in the logs.
10. Correct `be-changes.md:321` so it lists what each test actually asserts.

### FE fix list

None required. The FE lows (15, 16) may be addressed later.

## Iteration log

| Iteration | Failing gate | What was fixed | What still failed |
|---|---|---|---|
| 0 | BE review FAIL | — (first implementation) | orphan-file sweep, `completeDetails` invariant outside the domain, a test writing to a table directly |
| 1 | — | BE: sweep, domain invariant, test fixed (3dbb1b1); BE review PASS | FE review FAIL (first FE implementation) |
| 2 | FE review FAIL | FE: review findings of iteration 1 | flaky locator, section status, `loadDetail` ordering → FE review FAIL |
| 3 | FE review FAIL → PASS | FE: locator, section status, load ordering (9addca5); FE review PASS, security PASS, quality gate PASS | **verify FAIL (this run)**: production download 403 (critical), 9 backend evidence gaps (high) |
