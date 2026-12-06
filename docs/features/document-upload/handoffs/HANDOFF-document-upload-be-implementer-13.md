# HANDOFF-document-upload-be-implementer-13

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file only.** Do NOT re-read handoffs 01–12 or architecture/plan/matrix in full (if
needed: endpoints are architecture.md lines 472–539; matrix checklist is handoff 07 lines 116–144).

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status DONE; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 12 matched the code at the start of this session.
- All production code done (handoff 12 §2). This session changed production code only for the
  list index hint (see §5).
- Test files in `backend/tests/Integration/Document/`, **all passing** (run one by one):
  UploadDocumentTest 13, CompleteDocumentDetailsTest 18, UpdateDocumentTest 15,
  DocumentLinesTest 20, ListDocumentsTest 15, DocumentFileTest 5, DeleteDocumentTest 3,
  AccessControlTest 26, CategoriesTest 14, VendorsTest 14, CurrenciesTest 1, ExpenseQueryTest 5,
  SweepOrphanedFilesTest 2, UploadSafetyTest 3.
- NOT done: OpenApiContractTest extension (FAILS now: 67 missing cases), smoke script,
  `composer cs:fix` + `composer qa` (tests/ not yet run through phpstan/cs/phpmd), migrations
  up/down/up record, timing figures, be-changes.md.

## 3. Completed tasks (this session)

- CompleteDocumentDetailsTest fix (handoff 12 §8) applied → 18/18.
- New tests: UpdateDocumentTest (kind; all extras round-trip; null clears; nested replace; buyer
  NIP normalised `PL 526-104-08-28`→`5261040828`, bad checksum 422 `buyer.taxId`; invalid
  data provider incl. due-before-issue, billingPeriod.to, country `Poland`; malformed JSON 422;
  >256 KiB 413 `payload_too_large`), DocumentLinesTest (409 `document_currency_missing`; stored as
  printed; replace/reorder/remove; 0.333×3.00 bound=1.00; `0.001`×1.00 discount 0.01 → 422;
  provider of item errors at `items[1].*`; duplicate/unknown VAT rate; 201 items / 11 VAT lines
  422; exactly 200 OK; other user's category 404), ListDocumentsTest (empty; 7 docs walked in 3
  pages newest first; summary keys; status filter + summary `{draftCount:2,draftCountCapped:false}`;
  invalid limit/cursor/status 422; unknown status 9 via DBAL UPDATE → "unknown"; constant query
  count + EXPLAIN `idx_documents_owner_id` / `idx_documents_owner_status_id`; no OFFSET; GET
  changes nothing), DocumentFileTest (X-Accel-Redirect `/_documents/YYYY/MM/<id>.png`, headers,
  attachment PDF CSP, injection-safe disposition, 422 disposition, 429 per user + independent),
  DeleteDocumentTest (204, file/items/VAT gone, repeat 404, others stay), AccessControlTest (401
  on all 14 routes; other user's doc 404 identical to unknown on 6 routes; other's vendor/category
  404; owner fields ignored; cross-site 403 via Sec-Fetch-Site cross-site / same-site / foreign
  Origin on POST multipart, PATCH, PUT details, PUT lines, DELETE, POST categories; same-origin
  OK), CategoriesTest (56 seeded/18 top-level, parents first; own top-level + sub; ordering: own
  top-level by name, then own subcategories by name; same name 200; invalid 422; system sub name
  taken only under its parent; sub-as-parent 422; unknown parent 404; 200 own then 201st 422;
  429; constant query count; `Cache-Control: no-cache, private`), VendorsTest (NIP normalised,
  checksum, invalid provider, dedupe by tax id / by name case-insensitive, prefix search pages,
  invalid search 422, other user's not merged, EXPLAIN `idx_vendors_owner_name_key` + constant
  count), CurrenciesTest (`max-age=86400, private`, PLN/EUR 2, JPY 0, KWD/BHD 3),
  ExpenseQueryTest (via `static::getContainer()->get(ExpenseQuery::class)`: page newest first
  + nextAfter, only complete, scope top-level incl. subs, documentTotals, itemTotals by effective
  category, remainder never negative, unknown category empty), SweepOrphanedFilesTest (orphan +
  `.part` older than 1 h removed, referenced and fresh kept, output text, `--month=2020-13` and
  `--limit=501` exit 2), UploadSafetyTest (upload 429 per user; storage failure: a plain file at
  documentsDir → `assertErrorJson(500)` and no document; info logs hold ids but no names / PESEL
  / NIP / email).
- Symfony normalises Cache-Control order: `no-store, private`, `no-cache, private`,
  `max-age=86400, private` (tests assert these exact strings).

## 4. Changed files (cumulative)

Handoffs 08–12 §4, plus this session:
- `backend/src/Document/Infrastructure/Persistence/Doctrine/DocumentRows.php` (SUMMARY_JOINS no
  longer starts with ` FROM documents d`; callers add it),
  `DbalDocumentDetailQuery.php` (adds ` FROM documents d`), `DbalDocumentListQuery.php`
  (`FORCE INDEX (idx_documents_owner_id | idx_documents_owner_status_id)` on the page query,
  `FORCE INDEX (idx_documents_owner_status_id)` on the draft count).
- `backend/config/services.yaml` when@test: public alias `test.limiter.catalog_create_user`.
- `backend/tests/Integration/Document/DocumentTestCase.php`: new helpers `queriesOf(uri)`
  (QueryLog reset + GET + 200 assert → statements), `explain(statement): array<table, key>`,
  `exhaustUserLimit(limiter, email, tokens)`, `resetUserLimit(limiter, email)`, private
  `userLimiter()` (user id via `SELECT id FROM users WHERE email = ?`, key `user-<id>`),
  `connection(): Connection`.
- New tests: `UpdateDocumentTest`, `DocumentLinesTest`, `ListDocumentsTest`, `DocumentFileTest`,
  `DeleteDocumentTest`, `AccessControlTest`, `CategoriesTest`, `VendorsTest`, `CurrenciesTest`,
  `ExpenseQueryTest`, `SweepOrphanedFilesTest`, `UploadSafetyTest` (all in
  `backend/tests/Integration/Document/`); `CompleteDocumentDetailsTest` edited.

## 5. Important technical decisions (new)

- **Index hints**: with few rows MySQL picked `uniq_documents_owner_idempotency` (also starts with
  owner_id) and a filesort. `FORCE INDEX` keeps the keyset plan independent of statistics;
  record in be-changes.md (Summary) as a scalability decision.
- Country fields accept any two upper-case letters (format check only), so `XX` is valid.
- Validation runs before the ownership lookup on PUT …/details (an incomplete body to another
  user's doc is 422, identical to an unknown doc); tests send valid details to prove the 404.
- DB-failure-leaves-no-file (NFR-16 second half) has no test; storage failure is tested. Either
  add one or explain under Task coverage (the DraftStore removes the file when the insert fails).

## 6. Known bugs

- None in production code.

## 7. Next tasks (in order)

1. **OpenApiContractTest** (`backend/tests/Integration/Shared/OpenApi/OpenApiContractTest.php`):
   its `$cases` must hold exactly every documented status except 500 (67 new keys, e.g.
   `POST /api/documents 201|200|401|403|409|413|415|422|429`, `GET /api/documents 200|401|422`,
   `GET /api/documents/summary 200|401`, `GET /api/documents/{id} 200|401|404`,
   `PATCH /api/documents/{id} 200|401|403|404|413|422`, `PUT /api/documents/{id}/details
   200|401|403|404|413|422`, `PUT /api/documents/{id}/lines 200|401|403|404|409|413|422`,
   `GET /api/documents/{id}/file 200|401|404|422|429`, `DELETE /api/documents/{id}
   204|401|403|404`, `GET /api/categories 200|401`, `POST /api/categories
   200|201|401|403|404|413|422|429`, `GET /api/vendors 200|401|422`, `POST /api/vendors
   200|201|401|403|413|422|429`, `GET /api/currencies 200|401`). The loop clears cookies before
   each case and keeps the DB across cases (one test). Planned (not yet written) design:
   a trait `backend/tests/Integration/Document/DocumentContractCases.php`
   (`@phpstan-require-extends DocumentTestCase`) with `documentContractCases(string $email):
   array<string, Closure(): Response>` split into `documentCases`, `documentChangeCases` (loop
   over PATCH '' / PUT '/details' / PUT '/lines' building 200/401/403/404/413/422, plus lines
   409), `documentFileCases`, `catalogCases` (loop over /api/categories and /api/vendors for
   201/200 (same name 'Hobby' twice)/401/403/413/429); helpers `newDocument(email)` (signIn +
   uploadDocument with unique png), `changeOwnDocument` (for /lines complete details first; for
   /details with empty body call `completeDetails`), `signedInUpload`, `signedInSend`,
   `crossSite(method, uri, body)` (`HTTP_SEC_FETCH_SITE: cross-site`), `crossSiteUpload`,
   `limitedUser(email, limiter, tokens)` (createUser + signIn + exhaustUserLimit; separate users
   `uploads@`, `files@`, `categories@`, `vendors@example.com`). 413 upload: png padded to 10 MiB+.
   415: content 'plain text'. 422 upload: empty content. 404 details: valid body with own vendor +
   fuel category to an unknown id. Then make `OpenApiContractTest` extend `DocumentTestCase`, use
   the trait and `$cases = [...identity cases..., ...$this->documentContractCases(self::EMAIL)]`.
   Its `signIn` already exists in ApiTestCase; the class's private `post/signedIn/anonymous`
   helpers stay. Run it; fix spec/response mismatches in the controllers' OA attributes if any.
2. `smoke/prod-smoke.sh`: read it first; add an authenticated upload/list/file/delete check if the
   script signs in. `docker-compose.e2e.yml` healthcheck unchanged unless needed.
3. `docker compose run --rm --no-deps backend composer cs:fix`, then
   `docker compose run --rm backend composer qa` until exit 0 (tests/ now included: expect
   PHPStan issues in new tests, e.g. `$document['x']` on mixed; fix with assertIsArray).
4. Migrations up/down/up record (`bin/console doctrine:migrations:migrate prev` / `latest`,
   `--env=test` or dev DB) and timing figures (from the phpunit run) for NFR-28.
5. Write be-changes.md (record: DATETIME without precision, PATCH nested objects replace whole,
   `remainderTotals` added to the contract, ExpenseView grouped value objects, sweeper port
   methods added, FORCE INDEX hints, catalog limiter test alias, own-category ordering).

## 8. Exact place where work was interrupted

About to create `backend/tests/Integration/Document/DocumentContractCases.php` (the Write call
was blocked by the handoff; the file does NOT exist). Start with §7 task 1.
