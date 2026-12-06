# HANDOFF-document-upload-be-implementer-12

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then handoff 07 section 5 (lines 116–144 only: the matrix test checklist) and
handoff 10 section 5 (helper/Application signatures).** Do NOT re-read handoffs 01–06, 08, 09, 11
or architecture/plan/matrix in full (endpoints: architecture.md 472–539).

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 11 matched the code at the start of this session.
- ALL production code is done: Domain, Application, persistence, Contract, HTTP (14 controllers),
  routes, services, CLI sweeper, Dockerfile ini. On src + migrations (after `composer cs:fix`):
  PHPStan **No errors**, `composer phpmd` **clean**, `composer deptrac` **0 violations** (both
  files), `composer cpd` **No code clones**, `bin/console lint:container` OK, `debug:router` lists
  all 14 new routes. (Tests/Support files written later were NOT yet run through phpstan/cs — the
  qa run covers `tests/` too, check it.)
- Tests: `tests/Integration/Document/UploadDocumentTest.php` **13/13 pass**;
  `CompleteDocumentDetailsTest.php` 17/18 pass (one test needs the fix in section 8).
- NOT done: remaining test files (section 7), OpenApiContractTest extension (will FAIL now:
  documented routes vs. its `$cases`), smoke script, `composer qa`, migrations up/down/up record,
  be-changes.md.

## 3. Completed tasks (this session)

- `config/routes.yaml`: 14 routes (`api_documents_upload/list/summary/show/update/delete/
  details_complete/lines_replace/file_show`, `api_categories_list/create`, `api_vendors_list/
  create`, `api_currencies_list`); summary before `{id}`; `id: '[0-9a-f-]{36}'`.
- `config/services.yaml`: bind `string $fileDelivery: '%app.file_delivery%'`; aliases for the 7
  Domain ports (DocumentRepository, VendorRepository, CategoryRepository, DocumentLinesRepository,
  FileStorage, IdGenerator, Clock); `when@test`: `App\Tests\Integration\Support\QueryLog` tagged
  `doctrine.middleware`; public aliases `test.limiter.document_upload_user`,
  `test.limiter.document_upload_ip`, `test.limiter.document_file_user` (→ `limiter.*`, type
  `RateLimiterFactoryInterface`; `catalog_create_user` 60/min is exhausted with 61 real POSTs).
- PHPStan fixes: `UploadInput` uses `$request->server->getInt('CONTENT_LENGTH')`; list controllers
  take the last item with `end()`.
- Sweeper: `DocumentRepository::existingIds(list<string>): list<string>` (+ Doctrine impl, one
  `IN` query with `ArrayParameterType::BINARY`); `FileStorage::keysChangedBefore(DateTimeImmutable
  $month, DateTimeImmutable $before, int $limit): list<string>` and
  `removeUnfinishedBefore($month, $before, $limit): int` (+ LocalFileStorage impl, private
  `filesChangedBefore` / `isSweepable`, const `PART_SUFFIX`); `StoredFile::documentIdOf(key)`;
  `Application/SweepOrphanedFiles` (`MAX_FILES` 500, files older than 1 h, `sweep(list<DateTimeImmutable>
  $months, int $limit): array{checked, orphans, unfinished}`, logs `documents.orphans_swept`);
  `Infrastructure/Cli/SweepOrphanedFilesCommand` (`app:documents:sweep-orphans`, `--month=YYYY-MM`
  repeatable, default current + previous month, `--limit` 1–500 default 500, invalid → exit
  INVALID (2) with error text; prints "Checked N files: removed X orphaned and Y unfinished.").
- `backend/docker/php/zz-uploads.ini` (upload_max_filesize 10M, post_max_size 11M,
  max_file_uploads 2), copied in both Dockerfile stages; prod `mkdir -p var/documents` owned by
  www-data. Dev image rebuilt (`docker compose build backend`).
- Test support: `tests/Integration/Support/{QueryLog (Middleware; static reset(), record(),
  statements(): list<{sql, params}> without SAVEPOINT/RELEASE/ROLLBACK/START/COMMIT/SET),
  QueryLogDriver, QueryLogConnection, QueryLogStatement, SampleFiles (png/jpeg/pdf($marker),
  uploaded(content, clientName): UploadedFile test-mode)}.php`.
- `ApiTestCase` new helpers: `tearDown` removes `documentsDir()`; `documentsDir()`;
  `signInAsNewUser(email)` (sign-in returns **204**); `upload(content, clientName='receipt.png',
  ?key, fields=[]): Response` (multipart, random v4 key); `uploadDocument(content, name, kind):
  string id` (asserts 201); `send(method, uri, body=[]): Response` (jsonRequest);
  `assertProblem(status, reason, ?field, ?response): array`; `runCommand(name, input): CommandTester`.
- `tests/Integration/Document/DocumentTestCase.php` (abstract, extends ApiTestCase):
  `categoryId(name, ?parentName)` (from GET /api/categories), `categories()`, `vendorId(name,
  ?taxId)` (POST /api/vendors, 200/201), `completeDetails(id, overrides)` (defaults amount
  12.50 PLN, 2026-11-30, vendor Biedronka, category food/groceries), `document(id)`.
- Seeded category names: top-level e.g. `transport` (fuel, public transport, parking, taxi, car
  service), `food` (groceries, restaurants) — see migration line ~16.

## 4. Changed files (cumulative)

Handoffs 08/09/10/11 section 4, plus this session: `backend/config/routes.yaml`,
`backend/config/services.yaml`, `backend/Dockerfile`, `backend/docker/php/zz-uploads.ini` (new),
`backend/src/Document/Domain/Document/DocumentRepository.php`,
`backend/src/Document/Domain/File/{FileStorage,StoredFile}.php`,
`backend/src/Document/Application/SweepOrphanedFiles.php` (new),
`backend/src/Document/Infrastructure/Cli/SweepOrphanedFilesCommand.php` (new),
`backend/src/Document/Infrastructure/Persistence/Doctrine/DoctrineDocumentRepository.php`,
`backend/src/Document/Infrastructure/Storage/LocalFileStorage.php`,
`backend/src/Document/Infrastructure/Http/{UploadInput,ListDocumentsController,ListVendorsController,UploadedFileContent}.php`,
`backend/tests/Integration/ApiTestCase.php`, `backend/tests/Integration/Support/{QueryLog,
QueryLogDriver,QueryLogConnection,QueryLogStatement,SampleFiles}.php` (new),
`backend/tests/Integration/Document/{DocumentTestCase,UploadDocumentTest,CompleteDocumentDetailsTest}.php` (new).

## 5. Important technical decisions (new)

- Error body: `{code, message, reason?, violations?: [{field, message}]}`; amount is only
  validated when the currency is valid (so a bad currency hides the amount violation — by design).
- Cross-site check fires only when `Sec-Fetch-Site` is present and not `same-origin`, or `Origin`
  differs; tests without these headers pass.
- In test env `app.file_delivery` = x_accel → GET …/file returns empty 200 with
  `X-Accel-Redirect: /_documents/<key>`.
- Upload peak memory test (FR-43) lives in `UploadDocumentTest::testAFileOfExactlyTenMegabytes…`
  (peak increase < 5 MB for a 10 MB file) — passes.
- Test run command for one file: `docker compose run --rm backend vendor/bin/phpunit tests/Integration/Document/<File>.php`.

## 6. Known bugs

- None in production code found so far.

## 7. Next tasks (in order)

1. Apply the fix of section 8 and re-run `CompleteDocumentDetailsTest`.
2. More test files in `tests/Integration/Document/` (extend `DocumentTestCase`), per the checklist
   in handoff 07 §5: `UpdateDocumentTest` (PATCH kind + extras FR-38–41: documentNumber,
   issue/sale/due dates, billingPeriod {from,to}, paymentMethod, placeOfPurchase
   {street,postalCode,city,country}, buyer {name,taxId,address}; null clears; nested replace),
   `DocumentLinesTest` (PUT …/lines `{items:[{description,quantity,unit,unitPrice,discount,
   lineTotal,vatRate,categoryId}], vatLines:[{rate,net,vat,gross}]}`; FR-31/42/46 bounds,
   `0.333`, discount = product with lineTotal 0; lines before currency → 409
   `document_currency_missing`; >200 items 422), `ListDocumentsTest` (keyset pages, status
   filter, invalid cursor/limit 422, summary `draftCount`, unknown status code via DBAL UPDATE →
   "unknown", QueryLog constant count + EXPLAIN index names), `DocumentFileTest` (X-Accel-Redirect,
   nosniff, CSP, Content-Disposition inline/attachment, bad disposition 422, Cache-Control private
   no-store, 429 via `test.limiter.document_file_user`), `DeleteDocumentTest` (204, file gone,
   repeat 404), `AccessControlTest` for documents (other user 404 on every route, 401 without
   cookie on every new route, owner fields ignored, cross-site 403 on POST/PUT/PATCH/DELETE incl.
   multipart), `CategoriesTest` (56 seeded, 18 top/38 sub, own top-level + sub, duplicate 200,
   system name 422, sub-as-parent 422, other's 404, `private, no-cache`, 61st create → 429),
   `VendorsTest` (NIP checksum, `PL` + dashes normalised, dedupe 200, search prefix + pages,
   other's 404), `CurrenciesTest` (`private, max-age=86400`), `ExpenseQueryTest` (Contract via
   `static::getContainer()->get(ExpenseQuery::class)`), `SweepOrphanedFilesTest` (touch() file
   mtime 2 h back; orphan removed, referenced kept, `.part` removed, bad month exit 2),
   `UploadRateLimitTest` (consume `test.limiter.document_upload_user` via
   `->create('<ownerId>')->consume(200)`; check `DocumentRateLimits` for the key format first),
   storage failure (chmod test dir read-only → 500 structured, no row), logs without PII
   (RecordingLogger `records('info')`).
3. Extend `tests/Integration/Shared/OpenApi/OpenApiContractTest.php` `$cases` for every
   documented status except 500 of the 14 operations (read the file first).
4. `smoke/prod-smoke.sh` (add an authenticated upload/list/file/delete check if the script signs
   in; read it first), `docker-compose.e2e.yml` healthcheck unchanged unless needed.
5. `docker compose run --rm --no-deps backend composer cs:fix`, then
   `docker compose run --rm backend composer qa` until exit 0.
6. Migrations up/down/up record (`bin/console doctrine:migrations:migrate prev` / `latest` on the
   test DB or dev DB) and timing figures; write be-changes.md (record: DATETIME without precision,
   PATCH nested objects replace whole, `remainderTotals` added to the contract, ExpenseView grouped
   value objects, sweeper port methods added).

## 8. Exact place where work was interrupted

`CompleteDocumentDetailsTest::testAllViolationsAreReportedAtOnce` fails because an invalid currency
suppresses the amount check. The planned (not yet applied) edit: send
`['amount' => '0', 'currency' => 'PLN', 'expenseDate' => 'x']` and assert fields
`amount` (via assertProblem) plus `expenseDate`, `vendorId`, `categoryId` (drop `currency` from the
loop). Everything else in that file passes.
