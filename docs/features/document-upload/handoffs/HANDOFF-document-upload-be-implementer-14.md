# HANDOFF-document-upload-be-implementer-14

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file only.** Do NOT re-read handoffs 01–13 or architecture/plan/matrix in full (if
needed: endpoints are architecture.md lines 472–539; matrix checklist is handoff 07 lines 116–144;
cumulative changed files are handoffs 08–13 §4).

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh`, prove
every BE matrix row with integration tests, make `docker compose run --rm -T backend composer qa`
exit 0, write `docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status
DONE; sections Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 13 matched the code at the start of this session.
- Production code complete; no production code changed in this session.
- Last `composer qa` run: PSR-4 OK, PHP-CS-Fixer 0 of 191 files to fix, PHPStan `[OK] No errors`,
  PHPMD passed (no output), Deptrac layers 0 violations (947 allowed), Deptrac contexts
  0 violations (174 allowed, 643 uncovered), phpcpd "No code clones found",
  PHPUnit 238 tests, 6255 assertions, **3 failures**, all in older rest-api tests that hard-code
  the three original operations (see §7 task 1). Every Document test and OpenApiContractTest pass.

## 3. Completed tasks (this session)

- `backend/tests/Integration/Document/DocumentContractCases.php` (new trait,
  `@phpstan-require-extends DocumentTestCase`): `documentContractCases(email)` returns all 67
  Document cases (`uploadCases`, `documentCases`, `documentChangeCases` loops over const
  `CHANGES` for PATCH ''/PUT '/details'/PUT '/lines' building 200/401/403/404/413/422 plus lines
  409, `documentFileCases`, `catalogCases` loops over /api/categories and /api/vendors);
  helpers `changeDocument(email, method, id, suffix, ?body)`, `newDocument`, `uploadSignedIn`,
  `sendSignedIn`, `sendCrossSite` (Sec-Fetch-Site: cross-site), `limitedUser(email, limiter,
  tokens)`, `tooLargeBody()` (300 KiB). Limited users: uploads@, files@, categories@, vendors@.
- `OpenApiContractTest` now extends `DocumentTestCase`, `use DocumentContractCases;`, cases
  `...$this->documentContractCases(self::EMAIL)`; case key parsed with
  `preg_match('/^(\S+) (\S+) (\d{3})$/')` (PHPStan). Passes: 1308 assertions.
- **Bug fixed in test support** `tests/Integration/Support/OpenApiSpec.php::escape()`: the JSON
  pointer segment is now `rawurlencode`d (RFC 6901 §6), because `{id}` in a URI fragment made
  opis/json-schema throw "Invalid schema" for every `/api/documents/{id}` path.
- `smoke/prod-smoke.sh`: after "docs_absent with a session" added a document round trip:
  `upload KEY` function (curl -F multipart, `Idempotency-Key` from /proc/sys/kernel/random/uuid,
  sample PNG via printf), 201 draft, retry 200 + `Idempotent-Replayed`, list
  `?status=details_missing&limit=10`, file download byte-for-byte via nginx (`cmp`), no
  `X-Accel-Redirect` leaked, `GET /_documents/` is 404, DELETE 204 then file 404.
  `docker-compose.e2e.yml` healthcheck unchanged (still `/api/users/me`, fine).
  NOTE: the download check relies on the frontend nginx `internal` location `/_documents/` aliasing
  `/app/var/documents/` (FE stage's scope; not present yet in frontend/).
- `composer cs:fix` run (fixed QueryLogDriver.php, DocumentFileTest.php, DocumentTestCase.php).
- PHPStan errors in tests (143) fixed: `?? null` on decoded-JSON offsets (applied by a temporary
  script `backend/var/nullsafe.php`, git-ignored, cannot be deleted, harmless), plus hand fixes in
  CompleteDocumentDetailsTest (category/parent assertIsArray), DeleteDocumentTest (assertIsNumeric
  count), UpdateDocumentTest, VendorsTest (entry assertIsArray; EXPLAIN now asserts
  `['vendors' => 'idx_vendors_owner_name_key']` in a foreach over `$search`), ListDocumentsTest
  and CategoriesTest (`assertCount`), CategoriesTest (`array_values($hobby)`), ExpenseQueryTest
  (`$documents` typed `array{fuel, transport, groceries}` assigned at once; `items[0] ?? null` +
  assertInstanceOf), DocumentTestCase::explain (`$row['table'] ?? null`).
  VendorsTest's EXPLAIN change has not been run yet (table key `vendors`, no alias in
  DbalVendorSearch SQL); verify it in the next qa run.

## 4. Changed files (this session, add to handoffs 08–13 §4)

- new `backend/tests/Integration/Document/DocumentContractCases.php`
- `backend/tests/Integration/Shared/OpenApi/OpenApiContractTest.php`
- `backend/tests/Integration/Support/OpenApiSpec.php`
- `smoke/prod-smoke.sh`
- test files edited for PHPStan: AccessControlTest, CategoriesTest, CompleteDocumentDetailsTest,
  CurrenciesTest, DeleteDocumentTest, DocumentLinesTest, ListDocumentsTest, UpdateDocumentTest,
  UploadDocumentTest, UploadSafetyTest, VendorsTest, ExpenseQueryTest, DocumentTestCase (all in
  `backend/tests/Integration/Document/`), plus cs-fixed `tests/Integration/Support/QueryLogDriver.php`,
  DocumentFileTest.

## 5. Important technical decisions (new)

- Contract-test case design above; the DB is kept across cases (one test), cookies cleared per case.
- OpenApiSpec pointer percent-encoding (test support bug, not a spec change).

## 6. Known bugs

- None in production code. 3 failing older tests (§7 task 1).

## 7. Next tasks (in order)

1. Update the rest-api tests that assume only three operations (allowed: they are tests, not tool
   config; record in be-changes.md):
   - `backend/tests/Integration/Shared/OpenApi/OpenApiDocumentTest.php`
     `itListsTheThreeOperationsWithEveryStatus` (rename e.g. `itListsEveryOperationWithEveryStatus`)
     expects exact map; actual adds the 14 Document operations (statuses listed in qa output:
     POST /api/documents 201,200,401,403,409,413,415,422,429,500; GET /api/documents 200,401,422,500;
     GET /api/documents/summary 200,401,500; GET /api/documents/{id} 200,401,404,500;
     PATCH /api/documents/{id} 200,401,403,404,413,422,500; DELETE /api/documents/{id}
     204,401,403,404,500; PUT …/details 200,401,403,404,413,422,500; PUT …/lines
     200,401,403,404,409,413,422,500; GET …/file 200,401,404,422,429,500; GET /api/categories
     200,401,500; POST /api/categories 201,200,401,403,404,413,422,429,500; GET /api/vendors
     200,401,422,500; POST /api/vendors 201,200,401,403,413,422,429,500; GET /api/currencies
     200,401,500). Order in the spec is not alphabetical: compare after `ksort` on both sides.
     `itHasNoTestOrDocsPath`: compare sorted path lists (add the 9 document paths; assert no
     path contains `/test` or `/docs`). `onlySignOutAndTheCurrentUserRequireTheCookie`: still
     passes; optionally extend to "every operation except POST /api/sessions requires the cookie".
   - `backend/tests/Integration/Shared/AccessControlTest.php::onlySigningInIsServedWithoutASession`
     asserts no `{` in route paths: replace parameters with a fixed UUID instead, e.g.
     `$path = str_replace('{id}', '01937a4e-0000-7000-8000-000000000000', $route->getPath());`
     then assert no `{` remains; use `$path` in the request and `$swept`.
2. `docker compose run --rm -T backend composer qa` until exit 0 (save the per-tool summary).
3. Migrations up/down/up record: `docker compose run --rm backend bin/console
   doctrine:migrations:migrate prev --no-interaction` then `... migrate latest --no-interaction`
   (dev DB), and timing figures from the phpunit run (whole suite ~7.6 s) for NFR-28.
4. Write `docs/features/document-upload/be-changes.md` (record: DATETIME without precision, PATCH
   nested objects replace whole, `remainderTotals` added to the contract, ExpenseView grouped value
   objects, sweeper port methods added, FORCE INDEX hints on list queries (MySQL otherwise picks
   uniq_documents_owner_idempotency + filesort with few rows), catalog limiter test alias
   `test.limiter.catalog_create_user`, own-category ordering, OpenApiSpec pointer encoding fix,
   smoke round trip depending on FE nginx `/_documents/`, DB-failure-leaves-no-file has no test
   (DraftStore removes the file when the insert fails; storage failure is tested in
   UploadSafetyTest), temporary ignored `backend/var/nullsafe.php`). Task coverage: map each BE
   task of plan.md to its tests (test files listed in handoff 13 §2 + OpenApiContractTest).

## 8. Exact place where work was interrupted

Had just read `OpenApiDocumentTest.php` and `Shared/AccessControlTest.php` to fix the 3 failures
(§7 task 1); no edits made to them yet.
