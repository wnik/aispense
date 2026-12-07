---
feature: document-upload
stage: verify
status: PASS
findings: { critical: 0, high: 0, medium: 4, low: 9 }
---

# Verification — document-upload (fix iteration 4)

Handoff check: `handoffs/HANDOFF-document-upload-verifier-03.md` matched the artifacts and the code. It records that every run had already finished, and the files under `evidence/` confirm this. The one open item was the NFR-16 evidence line. It said `UploadSafetyTest` proves that a database failure leaves no file, but that class only covers the storage failure. The database case is proven by `ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile`. That test forces a real duplicate-key violation on the `documents` insert after both requests have stored their file, then checks that the losing request removed its file. It passed in `evidence/backend-junit.xml` with 29 assertions. The NFR-16 lines below now cite it. The handoff also listed these finished runs: `composer qa`, `npm run qa`, the backend suite, the e2e suite, the production smoke test and the scale measurement.

## Test results

| Suite | Command | Exit | Result |
|---|---|---|---|
| Backend architecture | `docker compose run --rm -v ./docs:/docs backend vendor/bin/phpunit --testdox --log-junit /docs/features/document-upload/evidence/backend-junit.xml` | 0 | architecture **8/8** |
| Backend integration | same run | 0 | integration **242/242** (250 tests, 15 558 assertions in total) |
| Backend QA | `docker compose run --rm backend composer qa` | 0 | PSR-4 strict OK; PHP-CS-Fixer 0 of 199 files to fix; PHPStan max: no errors; Deptrac layers 0 violations (948 allowed), contexts 0 violations (175 allowed); phpcpd: no clones; PHPUnit `OK (250 tests, 15558 assertions)` |
| Frontend QA | `docker compose run --rm frontend npm run qa` | 0 | Prettier clean; ESLint `--max-warnings=0` clean; tsc (app, node, e2e) 0 errors; jscpd 0 clones across 171 files |
| End to end | `docker compose -f docker-compose.e2e.yml run --rm --build -e E2E_REPORT_DIR=/docs/features/document-upload/evidence/e2e e2e`, then `down -v` | 0 | e2e **141/141** (`141 passed (2.0m)`; chromium 132, bulk 5, isolated 4), 0 flaky, 0 skipped; `evidence/e2e/junit.xml` reports `tests="141" failures="0" errors="0"` |
| Production smoke | `docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build -e SMOKE_REPORT=/docs/features/document-upload/evidence/prod-smoke.txt smoke`, then `down -v` | 0 | **25/25 PASS**, ends with `All production smoke checks passed.`; `migrate` and `smoke-setup` exited before the backend started |
| Scale measurement | `docker compose run --rm -v ./docs:/docs -e SCALE_REPORT=/docs/features/document-upload/evidence/scale-report.txt backend vendor/bin/phpunit --filter ScaleTest` | 0 | `OK (1 test, 8444 assertions)`; 2 141 documents, 6 000 items, 3 owners; every path uses its index; the worst p95 is 19.7 ms (PUT lines, 200 items) against a 300 ms budget |

Summary: architecture 8/8, integration 242/242, e2e 141/141, production smoke 25/25, scale 1/1.

## Evidence

Reports: [backend JUnit](evidence/backend-junit.xml) · [Playwright HTML report](evidence/e2e/html/index.html) · [Playwright JUnit](evidence/e2e/junit.xml) · [production smoke](evidence/prod-smoke.txt) (ends with "All production smoke checks passed.") · [scale report](evidence/scale-report.txt). Backend test names refer to test classes and methods in `evidence/backend-junit.xml`. Screenshots are the `test-finished-1.png` files from this run. Two e2e tests make API requests only and open no page, so they have no screenshot.

- FR-1 PASS — UploadDocumentTest; uploads.spec.ts › a JPEG, a PNG and a PDF upload in the background and become drafts; smoke "POST /api/documents stores the file as a draft document (201)" — [screenshot](evidence/e2e/artifacts/uploads-a-JPEG-a-PNG-and-a-64d8e-ackground-and-become-drafts-chromium/test-finished-1.png)
- FR-2 PASS — UploadDocumentTest; uploads.spec.ts › a file of exactly 10 MB uploads through the real stack, › answers that refuse a file are shown on it and never retried; smoke "a file over 10 MB is refused (413)" — [screenshot](evidence/e2e/artifacts/uploads-a-file-of-exactly--b71e7-oads-through-the-real-stack-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/uploads-answers-that-refus-8bb38-own-on-it-and-never-retried-chromium/test-finished-1.png)
- FR-3 PASS — UploadDocumentTest (content sniffing); uploads.spec.ts › a mixed selection reports each invalid file and uploads the valid ones — [screenshot](evidence/e2e/artifacts/uploads-a-mixed-selection--7fff3--and-uploads-the-valid-ones-chromium/test-finished-1.png)
- FR-4 PASS — UploadDocumentTest, UpdateDocumentTest; uploads.spec.ts › the kind defaults to receipt; invoice and bill are recorded as chosen — [screenshot](evidence/e2e/artifacts/uploads-the-kind-defaults--f14d6-bill-are-recorded-as-chosen-chromium/test-finished-1.png)
- FR-5 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time while the user keeps working; uploads.spec.ts › dropping files on the upload area queues them — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png), [screenshot](evidence/e2e/artifacts/uploads-dropping-files-on-the-upload-area-queues-them-chromium/test-finished-1.png)
- FR-6 PASS — UploadDocumentTest; uploads.spec.ts › a mixed selection reports each invalid file and uploads the valid ones — [screenshot](evidence/e2e/artifacts/uploads-a-mixed-selection--7fff3--and-uploads-the-valid-ones-chromium/test-finished-1.png)
- FR-7 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time while the user keeps working — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- FR-8 PASS — uploads.spec.ts › the panel stays and keeps counting across pages, by keyboard and accessibly — [screenshot](evidence/e2e/artifacts/uploads-the-panel-stays-an-5e42a--by-keyboard-and-accessibly-chromium/test-finished-1.png)
- FR-9 PASS — uploads.spec.ts › a network error, a 500 and a 429 are retried with the same key, then succeed; › a file that keeps failing is marked failed after 5 attempts and can be retried — [screenshot](evidence/e2e/artifacts/uploads-a-network-error-a--58cfe-h-the-same-key-then-succeed-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/uploads-a-file-that-keeps--27775-attempts-and-can-be-retried-chromium/test-finished-1.png)
- FR-10 PASS — uploads.spec.ts › the panel stays and keeps counting across pages, by keyboard and accessibly — [screenshot](evidence/e2e/artifacts/uploads-the-panel-stays-an-5e42a--by-keyboard-and-accessibly-chromium/test-finished-1.png)
- FR-11 PASS — UploadSafetyTest; bulk-uploads.spec.ts › 100 files chosen by keyboard: a reload keeps the uploaded ones and sends no more — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-files-cho-b9b6b-aded-ones-and-sends-no-more-bulk/test-finished-1.png)
- FR-12 PASS — ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile, UploadDocumentTest (sequential replay); uploads.spec.ts › a dropped first answer is retried with the same key and leaves exactly one document; smoke "a retried upload with the same Idempotency-Key returns the same document (200, Idempotent-Replayed)" — [screenshot](evidence/e2e/artifacts/uploads-a-dropped-first-an-22a97-leaves-exactly-one-document-chromium/test-finished-1.png)
- FR-13 PASS — DocumentStatusStorageTest (architecture); documents.spec.ts › a status this version does not know shows a neutral label and no error — [screenshot](evidence/e2e/artifacts/documents-a-status-this-ve-67c78--neutral-label-and-no-error-chromium/test-finished-1.png)
- FR-14 PASS — CompleteDocumentDetailsTest; document-details.spec.ts › a valid form completes a draft and the list shows the expense, › the amount takes as many decimals as the currency has — [screenshot](evidence/e2e/artifacts/document-details-a-valid-f-45495--the-list-shows-the-expense-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/document-details-the-amoun-f7255-ecimals-as-the-currency-has-chromium/test-finished-1.png)
- FR-15 PASS — CompleteDocumentDetailsTest; document-details.spec.ts › invalid values are marked field by field and keep what was typed — [screenshot](evidence/e2e/artifacts/document-details-invalid-v-cdc48-eld-and-keep-what-was-typed-chromium/test-finished-1.png)
- FR-16 PASS — UpdateDocumentTest; document-details.spec.ts › a complete document opens prefilled, saves edits and keeps its file — [screenshot](evidence/e2e/artifacts/document-details-a-complet-466e2-es-edits-and-keeps-its-file-chromium/test-finished-1.png)
- FR-17 PASS — ListDocumentsTest; documents.spec.ts › the navigation leads to Documents and marks it current; documents-isolated.spec.ts › "Load more" by keyboard keeps focus, then the end of the list takes it — [screenshot](evidence/e2e/artifacts/documents-the-navigation-l-86017-uments-and-marks-it-current-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-isolated--Load-m-b2d3a-he-end-of-the-list-takes-it-isolated/test-finished-1.png)
- FR-18 PASS — ListDocumentsTest; documents.spec.ts › entries are newest first and show their facts per status — [screenshot](evidence/e2e/artifacts/documents-entries-are-newe-9de65-show-their-facts-per-status-chromium/test-finished-1.png)
- FR-19 PASS — ListDocumentsTest; documents.spec.ts › the drafts filter shows only drafts and the count of all drafts; documents-isolated.spec.ts › the draft count follows the server after a draft is completed — [screenshot](evidence/e2e/artifacts/documents-the-drafts-filte-7953d-and-the-count-of-all-drafts-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-isolated-the-dra-0921a--after-a-draft-is-completed-isolated/test-finished-1.png)
- FR-20 PASS — documents.spec.ts › a slow list shows a loading state, › a failed list shows an error with "Try again"; documents-isolated.spec.ts › a user without documents sees the empty state — [screenshot](evidence/e2e/artifacts/documents-a-slow-list-shows-a-loading-state-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-a-failed-list-shows-an-error-with-Try-again--chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/documents-isolated-a-user--20c11-ilter-without-match-its-own-isolated/test-finished-1.png)
- FR-21 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time… (bounded list refreshes); documents.spec.ts › a new upload refreshing the list keeps keyboard focus in the list — [screenshot](evidence/e2e/artifacts/documents-a-new-upload-ref-fd811--keyboard-focus-in-the-list-chromium/test-finished-1.png)
- FR-22 PASS — DocumentFileTest; document-details.spec.ts › view and download serve the stored bytes with the cookie only; on the production images smoke "GET /api/documents/{id}/file serves the stored file byte for byte through nginx (200, image/png, nosniff, inline, private)" — [screenshot](evidence/e2e/artifacts/document-details-view-and--47d60--bytes-with-the-cookie-only-chromium/test-finished-1.png), [prod-smoke.txt](evidence/prod-smoke.txt)
- FR-23 PASS — DeleteDocumentTest; documents-isolated.spec.ts › deleting asks first; Cancel keeps the document, Delete removes it and its file; smoke "DELETE /api/documents/{id} is 204 and the file is gone (404)" — [screenshot](evidence/e2e/artifacts/documents-isolated-deletin-3c0aa-ete-removes-it-and-its-file-isolated/test-finished-1.png)
- FR-24 PASS — Document\AccessControlTest (testEveryRouteNeedsASession, testAnotherUsersDocumentIsNotFoundLikeAnUnknownOne, testCrossSiteWritesAreRefused), Shared\AccessControlTest — [backend JUnit](evidence/backend-junit.xml)
- FR-25 PASS — ExpenseQueryTest; BoundedContextsTest — [backend JUnit](evidence/backend-junit.xml)
- FR-26 PASS — UploadDocumentTest, DeleteDocumentTest, SweepOrphanedFilesTest — [backend JUnit](evidence/backend-junit.xml)
- FR-27 PASS — smoke "a 3 MB file uploads through nginx and PHP-FPM and is stored byte for byte (201)" on the shared `smoke_documents` volume mounted in the backend and nginx — [prod-smoke.txt](evidence/prod-smoke.txt)
- FR-28 PASS — OpenApiContractTest, OpenApiDocumentTest — [backend JUnit](evidence/backend-junit.xml)
- FR-29 PASS — UploadDocumentTest::testStoredFilesAndTheirFoldersAreReadableByTheWebServer (folders 0755, files 0644); production upload by `www-data` then download by nginx — [prod-smoke.txt](evidence/prod-smoke.txt)
- FR-30 PASS — bulk-uploads.spec.ts › signing out during a batch stops it and leaves no upload data behind, › an expired session during a batch stops it and asks to sign in again — [screenshot](evidence/e2e/artifacts/bulk-uploads-signing-out-d-bc01b-eaves-no-upload-data-behind-bulk/test-finished-1.png), [screenshot](evidence/e2e/artifacts/bulk-uploads-an-expired-se-366e9-t-and-asks-to-sign-in-again-bulk/test-finished-1.png)
- FR-31 PASS — DocumentLinesTest; document-extras.spec.ts › items are added, edited, reordered by keyboard and removed; the default category shows — [screenshot](evidence/e2e/artifacts/document-extras-items-are--c660b--the-default-category-shows-chromium/test-finished-1.png)
- FR-32 PASS — DocumentLinesTest; document-extras.spec.ts › a discount or line total above the product is refused; a printed total that differs saves — [screenshot](evidence/e2e/artifacts/document-extras-a-discount-f1184-ed-total-that-differs-saves-chromium/test-finished-1.png)
- FR-33 PASS — DocumentLinesTest; DocumentStatusStorageTest — [backend JUnit](evidence/backend-junit.xml)
- FR-34 PASS — DocumentLinesTest — [backend JUnit](evidence/backend-junit.xml)
- FR-35 PASS — CategoriesTest; categories.spec.ts › an own top-level category is selectable at once and used on save, › an own subcategory is selectable at once, a system name clash is a field error — [screenshot](evidence/e2e/artifacts/categories-an-own-top-leve-64a15-le-at-once-and-used-on-save-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/categories-an-own-subcateg-7d63b-name-clash-is-a-field-error-chromium/test-finished-1.png)
- FR-36 PASS — ConcurrentWritesTest::testConcurrentCreationOfTheSameVendorGivesOneVendor, VendorsTest; document-details.spec.ts › the vendor search waits for a pause in typing and cancels the stale request — [screenshot](evidence/e2e/artifacts/document-details-the-vendo-0920b-d-cancels-the-stale-request-chromium/test-finished-1.png)
- FR-37 PASS — VendorsTest; document-details.spec.ts › a new vendor needs a valid NIP and completes the document — [screenshot](evidence/e2e/artifacts/document-details-a-new-ven-ad5ac--and-completes-the-document-chromium/test-finished-1.png)
- FR-38 PASS — UpdateDocumentTest; document-extras.spec.ts › number, dates, payment, place and buyer save on a draft and show after reload — [screenshot](evidence/e2e/artifacts/document-extras-number-dat-aa130-draft-and-show-after-reload-chromium/test-finished-1.png)
- FR-39 PASS — UpdateDocumentTest; document-extras.spec.ts › a reversed billing period and a bad buyer NIP are field errors; a complete document saves extras — [screenshot](evidence/e2e/artifacts/document-extras-a-reversed-e7397-plete-document-saves-extras-chromium/test-finished-1.png)
- FR-40 PASS — UpdateDocumentTest; document-extras.spec.ts › number, dates, payment, place and buyer save on a draft and show after reload — [screenshot](evidence/e2e/artifacts/document-extras-number-dat-aa130-draft-and-show-after-reload-chromium/test-finished-1.png)
- FR-41 PASS — UpdateDocumentTest; document-extras.spec.ts › a reversed billing period and a bad buyer NIP are field errors… — [screenshot](evidence/e2e/artifacts/document-extras-a-reversed-e7397-plete-document-saves-extras-chromium/test-finished-1.png)
- FR-42 PASS — DocumentLinesTest; document-extras.spec.ts › VAT lines are added, edited and removed and persist after reload — [screenshot](evidence/e2e/artifacts/document-extras-VAT-lines--de0fb-ed-and-persist-after-reload-chromium/test-finished-1.png)
- FR-43 PASS — DocumentFileTest (empty PHP body + `X-Accel-Redirect`); smoke "…serves the stored file byte for byte through nginx…" and "the storage folder is internal to nginx (GET /_documents/ is 404)" — [prod-smoke.txt](evidence/prod-smoke.txt)
- FR-44 PASS — UploadSafetyTest::testUploadsAreLimitedPerUser, DocumentFileTest::testTooManyFileRequestsAreLimitedPerUser, CategoriesTest::testCreatingCategoriesIsRateLimited, OpenApiContractTest (429 cases); bulk-uploads.spec.ts › 100 dropped files… (burst passes) — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- FR-45 PASS — DatabaseSchemaTest, CategoriesTest (56 seeded); migrations ran on the production images (smoke `migrate` exited 0, smoke "…system subcategory fuel completes the document (200)") — [prod-smoke.txt](evidence/prod-smoke.txt)
- FR-46 PASS — DocumentLinesTest; document-extras.spec.ts › a discount or line total above the product is refused; a printed total that differs saves — [screenshot](evidence/e2e/artifacts/document-extras-a-discount-f1184-ed-total-that-differs-saves-chromium/test-finished-1.png)
- FR-47 PASS — categories.spec.ts › the picker lists both levels, names the level and filters as the user types — [screenshot](evidence/e2e/artifacts/categories-the-picker-list-054bd-d-filters-as-the-user-types-chromium/test-finished-1.png)
- NFR-1 PASS — BoundedContextsTest; `composer qa` Deptrac layers and contexts 0 violations — [backend JUnit](evidence/backend-junit.xml)
- NFR-2 PASS — CompleteDocumentDetailsTest, DocumentLinesTest, VendorsTest (domain errors through the API); Deptrac 0 violations — [backend JUnit](evidence/backend-junit.xml)
- NFR-3 PASS — `composer qa` exit 0 and `npm run qa` exit 0 (this run) — [backend JUnit](evidence/backend-junit.xml)
- NFR-4 PASS — `npm run qa` (tsc strict, ESLint module and naming rules) exit 0 (this run) — [e2e HTML report](evidence/e2e/html/index.html)
- NFR-5 PASS — `composer qa` exit 0, `npm run qa` exit 0; no tool config weakened and no suppressions added (security review and quality gate, iteration 4) — [backend JUnit](evidence/backend-junit.xml)
- NFR-6 PASS — SessionTest; users.spec.ts › the token stays in an HttpOnly cookie, out of JavaScript, URL and storage; smoke `__Host-jwt` Secure/HttpOnly/SameSite=Strict check — [screenshot](evidence/e2e/artifacts/users-users-session-cookie-0803c--JavaScript-URL-and-storage-chromium/test-finished-1.png)
- NFR-7 PASS — Document\AccessControlTest, CategoriesTest, UploadDocumentTest (owner-scoped key) — [backend JUnit](evidence/backend-junit.xml)
- NFR-8 PASS — UploadDocumentTest, CompleteDocumentDetailsTest — [backend JUnit](evidence/backend-junit.xml)
- NFR-9 PASS — DocumentFileTest (nosniff, safe Content-Disposition, CSP, `Cache-Control: private`); production headers in smoke "…(200, image/png, nosniff, inline, private)" — [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-10 PASS — ReadsChangeNothingTest::testEveryReadLeavesTheDataUnchanged (every GET: list, detail, file, summary, categories, vendors, currencies), ListDocumentsTest — [backend JUnit](evidence/backend-junit.xml)
- NFR-11 PASS — UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData (extended to delete, vendor and category creation and failure paths), SessionLoggingTest — [backend JUnit](evidence/backend-junit.xml)
- NFR-12 PASS — UploadDocumentTest, DocumentLinesTest, UpdateDocumentTest::testABodyLargerThanTheLimitIsRefused; bulk-uploads.spec.ts › 100 dropped files… — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- NFR-13 PASS — ApiErrorsTest, UploadDocumentTest; uploads.spec.ts › answers that refuse a file are shown on it and never retried; smoke "an unknown API route is 404 JSON" — [screenshot](evidence/e2e/artifacts/uploads-answers-that-refus-8bb38-own-on-it-and-never-retried-chromium/test-finished-1.png)
- NFR-14 PASS — OpenApiContractTest, ApiDocsDevTest, ApiDocsAbsentTest; api-docs.spec.ts › Swagger UI lists every operation…; smoke API docs 404 in production — [screenshot](evidence/e2e/artifacts/api-docs-api-docs-dev-only-7792d-ds-only-from-the-app-origin-chromium/test-finished-1.png)
- NFR-15 PASS — DatabaseSchemaTest, DocumentStatusStorageTest — [backend JUnit](evidence/backend-junit.xml)
- NFR-16 PASS — storage failure: UploadSafetyTest::testAStorageFailureIsAStructuredErrorAndLeavesNoDocument (structured 500, no row); database failure: ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile (real duplicate-key violation after the file was stored; the losing request's file is removed); failed multi-step write: ConcurrentWritesTest::testAFailedLinesWriteLeavesThePreviousLines; delete: DeleteDocumentTest::testADocumentIsDeletedWithItsLinesAndFile, SweepOrphanedFilesTest (no silent orphan) — [backend JUnit](evidence/backend-junit.xml)
- NFR-17 PASS — ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile, UploadDocumentTest (replay, `Idempotent-Replayed`); smoke same-key repeat — [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-18 PASS — DatabaseSchemaTest, CategoriesTest; production `migrate` exited 0 — [backend JUnit](evidence/backend-junit.xml)
- NFR-19 PASS — CompleteDocumentDetailsTest, CurrenciesTest; document-details.spec.ts › the amount takes as many decimals as the currency has — [screenshot](evidence/e2e/artifacts/document-details-the-amoun-f7255-ecimals-as-the-currency-has-chromium/test-finished-1.png)
- NFR-20 PASS — accessibility.spec.ts (axe, both themes, all states); categories.spec.ts › the open category list passes axe and keeps the rest of the page inert; uploads.spec.ts › the panel… accessibly — [screenshot](evidence/e2e/artifacts/categories-the-open-catego-2e011--the-rest-of-the-page-inert-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/accessibility-accessibilit-4bd2e-dashboard-meets-WCAG-2-1-AA-chromium/test-finished-1.png)
- NFR-21 PASS — documents.spec.ts › switching the filter cancels the list request still running; document-details.spec.ts › a second submit while saving sends no second request, a failed save can be retried — [screenshot](evidence/e2e/artifacts/documents-switching-the-fi-2dc24--list-request-still-running-chromium/test-finished-1.png), [screenshot](evidence/e2e/artifacts/document-details-a-second--ae05f--failed-save-can-be-retried-chromium/test-finished-1.png)
- NFR-22 PASS — bulk-uploads.spec.ts › 100 dropped files upload 3 at a time while the user keeps working — [screenshot](evidence/e2e/artifacts/bulk-uploads-100-dropped-f-5cb80-hile-the-user-keeps-working-bulk/test-finished-1.png)
- NFR-23 PASS — TestStrategyTest (architecture); ESLint (no spec files in `src`) — [backend JUnit](evidence/backend-junit.xml)
- NFR-24 PASS — production smoke 25/25: draft upload, same-key repeat, list, details with a system subcategory, download byte for byte through X-Accel with the safety headers, `GET /_documents/` 404, delete with the file gone, 401 without a session, 3 MB upload, over-limit 413 — [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-25 PASS — README diagram present between the markers (architecture stage accepted by the orchestrator) — [e2e HTML report](evidence/e2e/html/index.html)
- NFR-26 PASS — SessionTest, CurrentUserTest, RemovedEndpointsTest; layout, users, app, keyboard, responsive, accessibility, design-system, api-docs specs pass; smoke identity checks — [screenshot](evidence/e2e/artifacts/layout-layout-desktop-the--a8f50-the-dashboard-and-documents-chromium/test-finished-1.png)
- NFR-27 PASS — ScaleTest::testEveryQueryPathUsesItsIndexAndStaysWithinTheLatencyBudgets (2 141 documents, 6 000 items, 3 owners); bulk-uploads.spec.ts › 100 dropped files… — [scale report](evidence/scale-report.txt)
- NFR-28 PASS — ScaleTest: p95 over 40 runs per endpoint, reads ≤ 5.8 ms (budget 200), writes ≤ 19.7 ms (budget 300), measured in the test kernel as an upper bound — [scale report](evidence/scale-report.txt)
- NFR-29 PASS — smoke stack shares one documents volume between backend and nginx; cookie JWT, no session state; SweepOrphanedFilesTest — [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-30 PASS — ScaleTest EXPLAIN on every path (list `idx_documents_owner_id`, drafts and summary `idx_documents_owner_status_id`, idempotent replay `uniq_documents_owner_idempotency`, vendor tax id `uniq_vendors_owner_tax_id`, vendor search `idx_vendors_owner_name_key`, categories `uniq_categories_owner_scope_name`, items and VAT lines by document); ListDocumentsTest, ExpenseQueryTest — [scale report](evidence/scale-report.txt)
- NFR-31 PASS — ListDocumentsTest (keyset cursor, bounded limit, invalid cursor refused); documents-isolated.spec.ts › "Load more"… — [screenshot](evidence/e2e/artifacts/documents-isolated--Load-m-b2d3a-he-end-of-the-list-takes-it-isolated/test-finished-1.png)
- NFR-32 PASS — DocumentLinesTest::testWritingAndReadingLinesRunsTheSameQueriesForFiveAndOneHundredItems; ListDocumentsTest, VendorsTest, CategoriesTest constant query counts — [backend JUnit](evidence/backend-junit.xml)
- NFR-33 PASS — ExpenseQueryTest::testThePageAndTheCategorySumsRunAConstantNumberOfIndexedQueries — [backend JUnit](evidence/backend-junit.xml)
- NFR-34 PASS — UploadDocumentTest (10 MB passes, one byte over refused, PHP limit gives JSON 413); uploads.spec.ts › a file of exactly 10 MB uploads through the real stack; production smoke 3 MB upload and 413 over the limit — [screenshot](evidence/e2e/artifacts/uploads-a-file-of-exactly--b71e7-oads-through-the-real-stack-chromium/test-finished-1.png), [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-35 PASS — DocumentFileTest (`Cache-Control: private`), CategoriesTest (cache headers); smoke download "private" — [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-36 PASS — UploadDocumentTest (peak memory far below 10 MB), DocumentFileTest (empty body with `X-Accel-Redirect`); production byte-for-byte download through nginx — [prod-smoke.txt](evidence/prod-smoke.txt)
- NFR-37 PASS — bulk-uploads.spec.ts › after loading many pages the list keeps few rows in the page — [screenshot](evidence/e2e/artifacts/bulk-uploads-after-loading-cbcbc--keeps-few-rows-in-the-page-bulk/test-finished-1.png)
- NFR-38 PASS — DocumentStatusStorageTest; documents.spec.ts › a status this version does not know shows a neutral label and no error — [screenshot](evidence/e2e/artifacts/documents-a-status-this-ve-67c78--neutral-label-and-no-error-chromium/test-finished-1.png)
- NFR-39 PASS — ExpenseQueryTest (top-level sums include subcategories), CategoriesTest (stable keys) — [backend JUnit](evidence/backend-junit.xml)

## Code review

I reviewed the iteration-4 change (commit `35ac468`, backend only; the frontend is unchanged since `9addca5`) against the iteration-3 fix list. All 10 items are fixed and each has a test that ran and passed in this session. The production download now works: `LocalFileStorage.php:27-28` sets folders to `0o755` and files to `0o644`, applied explicitly with `chmod` (`:179`) so the umask cannot narrow them. The production smoke test confirms this end to end.

**Critical**: none.

**High**: none.

**Medium**

1. [medium] Stored files and folders are world-readable (`backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:27-28`, 0755/0644) so that nginx (uid 101) can read what `www-data` (uid 82) writes. A shared group in the compose files would be tighter. The compose files belong to the human, so this is noted for them. The risk is limited because the folder is mounted only into the backend and nginx containers.
2. [medium] `backend/tests/Integration/Support/ClientProcess.php:9`: the concurrency tests commit rows outside the rolled-back test transaction, so they clean up after themselves.
3. [medium] The orphan sweep checks every file in a month folder on each run (`LocalFileStorage.php:113`). This is fine at the current volumes, but it grows linearly.
4. [medium] The FR-13 and NFR-38 matrix rows say `integration`, but an architecture test (`DocumentStatusStorageTest`) plus e2e prove them.

**Low**

5. [low] `createFolder` can recurse above `documentsDir` (`LocalFileStorage.php:163`).
6. [low] `ClientScript.php:47` has an unused `startAt`.
7. [low] `ClientProcess.php:70` reads stdout before stderr, which could deadlock if a child process writes a lot to stderr.
8. [low] The migration docblock says 12 hex digits where the code uses 8, and the tables mix DATETIME and DATETIME(6).
9. [low] `frontend/src/features/documents/redux/reducer.ts:246` keeps `requestedKind` after it has been used.
10. [low] `reducer.ts:132`: `pendingSaves` has no bound.
11. [low] `DoctrineDocumentRepository.php:35` takes the row lock before the owner check.
12. [low] The media type check is signature-only (`MediaType.php:17`).
13. [low] Multipart CSRF relies on SameSite=Strict only (`UploadDocumentController.php:30`). This is documented.

The standards checks found no violations. Deptrac (layers and contexts), PHPStan max, ESLint strict and jsx-a11y, axe on every page state, and the TestStrategy architecture test are all clean. No suppressions were added and no tool config was weakened.

## Matrix coverage

| Requirement | Test(s) | Result |
|---|---|---|
| FR-1 … FR-11 | UploadDocumentTest, UploadSafetyTest; uploads.spec.ts, bulk-uploads.spec.ts; smoke upload | PASS |
| FR-12 | ConcurrentWritesTest (same key concurrent), UploadDocumentTest; uploads.spec.ts:188; smoke replay | PASS |
| FR-13 | DocumentStatusStorageTest; documents.spec.ts:254 | PASS |
| FR-14 … FR-21 | CompleteDocumentDetailsTest, UpdateDocumentTest, ListDocumentsTest; document-details, documents, documents-isolated specs | PASS |
| FR-22 | DocumentFileTest; document-details.spec.ts:244; production download through nginx | PASS |
| FR-23 … FR-35 | DeleteDocumentTest, AccessControlTest, ExpenseQueryTest, OpenApi tests, UploadDocumentTest (modes), DocumentLinesTest, CategoriesTest; specs; smoke | PASS |
| FR-36 | ConcurrentWritesTest (same vendor concurrent), VendorsTest; document-details.spec.ts:154 | PASS |
| FR-37 … FR-42 | VendorsTest, UpdateDocumentTest, DocumentLinesTest; document-extras.spec.ts | PASS |
| FR-43 | DocumentFileTest; smoke X-Accel download and `/_documents/` 404 | PASS |
| FR-44 … FR-47 | rate-limit tests, DatabaseSchemaTest, CategoriesTest, DocumentLinesTest; bulk, extras, categories specs | PASS |
| NFR-1 … NFR-9 | architecture tests, qa suites, AccessControlTest, DocumentFileTest, SessionTest; users and document-details specs; smoke headers | PASS |
| NFR-10 | ReadsChangeNothingTest | PASS |
| NFR-11 | UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData, SessionLoggingTest | PASS |
| NFR-12 … NFR-15 | bounds tests, ApiErrorsTest, OpenApi tests, DatabaseSchemaTest | PASS |
| NFR-16 | UploadSafetyTest::testAStorageFailureIsAStructuredErrorAndLeavesNoDocument (storage failure), ConcurrentWritesTest::testConcurrentUploadsWithTheSameKeyCreateOneDocumentAndKeepOneFile (database failure through a real duplicate key), ConcurrentWritesTest::testAFailedLinesWriteLeavesThePreviousLines (multi-step write), DeleteDocumentTest, SweepOrphanedFilesTest (delete, no orphan) | PASS |
| NFR-17 | ConcurrentWritesTest, UploadDocumentTest; smoke replay | PASS |
| NFR-18 … NFR-23 | DatabaseSchemaTest, CurrenciesTest, axe, cancellation, bulk specs, TestStrategyTest | PASS |
| NFR-24 | prod-smoke.txt 25/25 | PASS |
| NFR-25, NFR-26 | README diagram; regression specs and identity tests | PASS |
| NFR-27, NFR-28 | ScaleTest; scale-report.txt | PASS |
| NFR-29 | smoke shared volume, stateless | PASS |
| NFR-30 | ScaleTest EXPLAIN on every path; ListDocumentsTest | PASS |
| NFR-31 | ListDocumentsTest | PASS |
| NFR-32 | DocumentLinesTest (5 vs 100 items), list/vendor/category query counts | PASS |
| NFR-33 | ExpenseQueryTest constant indexed queries | PASS |
| NFR-34 … NFR-39 | UploadDocumentTest, DocumentFileTest, CategoriesTest, bulk spec, DocumentStatusStorageTest, ExpenseQueryTest; smoke | PASS |

All 86 matrix IDs (FR-1 … FR-47, NFR-1 … NFR-39) PASS.

## Regressions

None. The identity and session suites (SessionTest, CurrentUserTest, RemovedEndpointsTest, the ApiDocs tests) and the existing e2e specs (layout, users, app, keyboard, responsive, accessibility, design-system, api-docs) all pass. The production smoke identity checks also pass: the app over HTTPS, the HTTP→HTTPS redirect, sign-in, the `__Host-jwt` cookie, `/api/users/me`, sign-out, and API docs 404 in production. The backend went from 242 to 250 tests and the e2e suite stays at 141; no existing test was removed or skipped.

## Decision

**PASS.** Every test suite ran and exited with code 0: architecture 8/8, integration 242/242, e2e 141/141, production smoke 25/25 and the scale measurement. Both QA runs are clean. Every one of the 86 matrix requirements has a passing test with evidence under `evidence/`. For NFR-16, each clause of the matrix criterion is proven by a named test that passed. There are 0 critical and 0 high findings; the 4 medium and 9 low findings do not block. The feature can close.

## Iteration log

| Iteration | Failing gate | What was fixed | What still failed |
|---|---|---|---|
| 0 | BE review FAIL | first implementation | orphan-file sweep, `completeDetails` invariant outside the domain, a test writing to a table directly |
| 1 | FE review FAIL | BE: sweep, domain invariant, test (3dbb1b1); BE review PASS | first FE implementation: FE review findings |
| 2 | FE review FAIL | FE: iteration-1 review findings | flaky locator, section status, `loadDetail` ordering |
| 3 | verify FAIL (`responsible: be`) | FE: locator, section status, load ordering (9addca5); FE review PASS, security PASS, quality gate PASS | production download 403 (critical, folder mode 0750); 9 high backend evidence gaps (concurrency, NFR-10/11/16/27/28/30/32/33) |
| 4 | — | BE (35ac468): folders 0755 and files 0644 set explicitly; ConcurrentWritesTest, ReadsChangeNothingTest, ScaleTest, extended log, query-count and EXPLAIN tests; BE review PASS, security PASS, quality gate PASS | nothing: verify PASS (this run) |
