# HANDOFF-document-upload-be-implementer-15

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file only.** Do NOT re-read handoffs 01–14 or architecture/plan/matrix in full. Plan BE
tasks are `docs/features/document-upload/plan.md` lines 28–218 (T-1..T-26, T-41, T-42); read them
only to write `## Task coverage`. Cumulative changed files: `git status --short --untracked-files=all
backend smoke docker-compose.e2e.yml` (all listed files are this feature's).

## 1. Project goal

Implement the backend of `document-upload` in `backend/`, update `smoke/prod-smoke.sh`, prove every
BE matrix row with integration tests, make `docker compose run --rm -T backend composer qa` exit 0,
write `docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status DONE;
sections Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Handoff 14 matched the code at the start of this session.
- Production code complete. **Last `composer qa` (after all code changes except the smoke script
  edit): exit 0.** PSR-4 OK ("Generated optimized autoload files containing 7525 classes"),
  PHP-CS-Fixer "Found 0 of 191 files that can be fixed", PHPStan "[OK] No errors", PHPMD passed
  (no output), Deptrac layers Violations 0 / Uncovered 0 / Allowed 947 / Errors 0, Deptrac contexts
  Violations 0 / Uncovered 643 / Allowed 174 / Errors 0, phpcpd "No code clones found.", PHPUnit
  "OK (238 tests, 6350 assertions)" Time 00:07.852.
- Only remaining work: two possible test gaps (§7 task 1) and be-changes.md (§7 task 2).

## 3. Completed tasks (this session)

- Fixed the 3 old rest-api test failures:
  - `tests/Integration/Shared/OpenApi/OpenApiDocumentTest.php`: `itListsEveryOperationWithEveryStatus`
    (all 17 operations, ksort both sides), `everyOperationExceptSigningInRequiresTheCookie` (loop),
    `itHasNoTestOrDocsPath` (sorted list of the 12 paths).
  - `tests/Integration/Shared/AccessControlTest.php`: `{id}` replaced by constant
    `SOME_ID = '01937a4e-0000-7000-8000-000000000000'`; asserts the sweep contains
    `GET /api/documents/{id}/file` and `PUT /api/documents/{id}/lines`.
- **Migrations up/down/up with data (T-3, T-41)**, dev DB through the dev server: user
  `migration-check@example.com` created, PNG uploaded (201), vendor (201), details with top-level
  `transport` (200), lines with an item (unit `l`) on subcategory `fuel` (200). Before: users 1,
  documents 1, items 1, vendors 1, categories 56. `migrate prev` → "Migrating down to
  Version20261205143302 ... 1 migrations executed, 7 sql queries"; users row (id 1,
  migration-check@example.com) unchanged. `migrate latest` → "1 migrations executed, 68 sql
  queries"; after: users 1 (same email), documents 0, system categories 56, top-level 18.
  down() order: DROP document_vat_lines, document_items, documents, vendors, DELETE categories
  WHERE parent_id IS NOT NULL, DROP categories, DROP cache_items (documents data is dropped by a
  reverting create-table migration; users kept).
  **Side effect to report to the user:** the first `migrate prev` (before this) ran when the dev DB
  had only `Version20261205143302` applied, so it rolled that one back and dropped the dev `users`
  table; re-created empty by `migrate latest`. Any dev users must be re-created with
  `app:users:create`. Throwaway users were deleted afterwards; dev DB now has no users.
- **Images (T-7, T-21)**: dev image (`docker compose build backend`) and prod image
  (`docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml
  build backend`): both `fileinfo=loaded upload_max_filesize=10M post_max_size=11M
  max_file_uploads=2`; prod `/app/var/documents` owner `www-data`. Smoke stack removed with `down -v`.
- **Bug found and fixed**: on the dev server (`php -S`, dev image has no php.ini) a 12 MB body
  beyond post_max_size returned `HTTP 200`, `text/html`, the PHP startup warning followed by
  `{"code":500,...}` (printed warning broke headers). Kernel replay showed the app correctly throws
  `FileTooLarge`. Fix: `backend/docker/php/zz-uploads.ini` now also sets `display_errors = Off`,
  `log_errors = On` (both images). After rebuild: `HTTP/1.1 413 Content Too Large`,
  `Content-Type: application/json`, `{"code":413,"message":"The file is larger than 10 MB.","reason":"file_too_large"}`
  (request body 12583055 bytes). Production already had display_errors Off (php.ini-production).
- **Timing (NFR-28, T-23)**: prod-mode server (`APP_ENV=prod APP_DEBUG=0 php -S`, inside the dev
  container, local MySQL), 10 000 generated documents (two owners × 5000, half of owner 1 complete),
  50 measured requests each after 10 warm-up, client-measured wall time:
  `GET /api/documents?limit=50` p50 8.5 ms p95 12.1 ms max 16.2;
  `GET /api/documents?status=details_missing&limit=50` p50 9.0 p95 12.4 max 13.4;
  `GET /api/documents/summary` p50 7.8 p95 8.7 max 9.3;
  `PUT /api/documents/{id}/details` p50 10.7 p95 13.7 max 16.9. Budgets 200/300 ms met.
  Generated rows deleted afterwards.
- `smoke/prod-smoke.sh` extended (T-24) — NOT run (needs FE nginx `/_documents/`; the existing
  download check fails before the FE stage): after "lists the draft": POST /api/vendors
  `{"name":"Smoke Shop"}`, GET /api/categories → id of `fuel` (grep `"id":"…","name":"fuel"`),
  PUT details 250.00 PLN today (UTC) → 200 `"status":"complete"`; file download now also checks
  `X-Content-Type-Options: nosniff`, `Content-Disposition` inline, `Cache-Control` private; after
  sign-out: upload and file download are 401 JSON; last: sign in again, 3 MB PNG uploaded (201),
  downloaded byte for byte, deleted; 11 MiB+ PNG refused with 413.
- Throwaway scripts in git-ignored `backend/var/` (cannot be deleted, harmless):
  `nullsafe.php`, `migration-data-check.php`, `post-max-size-check.php`, `post-max-size-kernel.php`,
  `timing-check.php`.

## 4. Changed files (this session)

- `backend/tests/Integration/Shared/OpenApi/OpenApiDocumentTest.php`
- `backend/tests/Integration/Shared/AccessControlTest.php`
- `backend/docker/php/zz-uploads.ini` (display_errors Off, log_errors On)
- `smoke/prod-smoke.sh`
- Config/deps for be-changes.md: composer.json `require` adds `symfony/uid ^7.3` (UUID v7),
  `symfony/rate-limiter ^7.3` (rate limits), `symfony/filesystem ^7.3` (storage adapter);
  `fileinfo` is a bundled PHP extension (already loaded). framework.yaml: cache pool
  `cache.rate_limiter` on doctrine_dbal (table cache_items, shared by replicas), limiters
  `document_upload_user` (token_bucket 200, 120/min), `document_upload_ip` (token_bucket 1000,
  600/min), `document_file_user` (sliding 600/min), `catalog_create_user` (sliding 60/min).
  doctrine.yaml: types `uuid_binary`, `tinyint`, mapping `Document` (xml, src/Document/Infrastructure/Persistence/Doctrine/mapping).
  routes.yaml: 14 routes (summary before {id}; id requirement `[0-9a-f-]{36}`).
  deptrac.contexts.yaml: `Document` + `DocumentContract` layers (Document → DocumentContract,
  IdentityContract, Shared). Dockerfile: copies zz-uploads.ini into dev and prod; prod creates
  `var/documents` owned by www-data. services.yaml (+48 lines, incl. when@test alias
  `test.limiter.catalog_create_user`). `docker-compose.e2e.yml` unchanged (healthcheck
  `/api/users/me` still valid).

## 5. Important technical decisions (new)

- display_errors Off in both images (see §3); dev image rebuild required (`docker compose up -d
  --build backend`) — mention under Summary/Changed files.
- Host folder permissions to document: the host `DOCUMENTS_DIR` (Mac default `./storage/documents`)
  must be writable by the container's www-data (uid 82 on Alpine) in prod; dev server runs as root.

## 6. Known bugs / gaps

- No production bugs known.
- **No test for truly concurrent same-key uploads (FR-12, NFR-17) or concurrent vendor creation
  (FR-36)**: guarded by unique constraints `uniq_documents_owner_idempotency` and vendors unique
  `(owner_id, tax_id)` / name key, plus `UniqueInsert` (catches the duplicate-key violation and
  re-reads). PHPUnit is single-process; sequential retries are tested.
- No test for "DB failure leaves no file" (NFR-16 second half); DraftStore removes the stored file
  when the insert fails; storage failure is tested in UploadSafetyTest.
- Smoke script additions unexecuted (need the FE nginx `/_documents/` internal location).

## 7. Next tasks (in order)

1. Optional, if cheap: a concurrency proof for FR-12/FR-36 — e.g. a test that inserts the
   competing row through a second DBAL connection is NOT allowed (setup via application only);
   otherwise record the gap + static evidence (unique constraint names) in be-changes.md
   `## Task coverage` for T-8/T-12. Do not spend long here.
2. Write `docs/features/document-upload/be-changes.md` with frontmatter
   (`feature: document-upload`, `stage: be`, `status: DONE`) and sections: Summary (endpoints list;
   decisions: DATETIME without precision, PATCH nested objects replace whole, `remainderTotals`
   added to the contract, ExpenseView grouped value objects, sweeper port methods +
   `app:documents:sweep-orphans`-style command (check name in
   `src/Document/Infrastructure/Cli/SweepOrphanedFilesCommand.php`), FORCE INDEX hints on list
   queries (MySQL otherwise picks uniq_documents_owner_idempotency + filesort with few rows),
   catalog limiter test alias, own-category ordering, OpenApiSpec JSON-pointer percent-encoding fix,
   display_errors fix, smoke depends on FE nginx `/_documents/`, dev DB users table side effect,
   throwaway var/ scripts), Changed files (one line each; use the git status list), Tests (command
   `docker compose run --rm -T backend composer qa` / `composer test`: 238 tests, 6350 assertions,
   0 failures; plus migration, image, post_max_size and timing command outputs from §3), Static
   analysis (§2 per-tool results, no exceptions), Task coverage (each T-id → test files/methods;
   test method names are listed by `Grep "public function test" backend/tests/Integration/Document`;
   OpenApiContractTest + DocumentContractCases for T-20; OpenApiDocumentTest; Shared/AccessControlTest;
   DatabaseSchemaTest for T-3; tests/Architecture for T-1/T-5/T-18/T-26).
3. Optionally re-run `docker compose run --rm -T backend composer qa` once more (no code changed
   since the last green run except smoke/prod-smoke.sh, which qa does not cover).

## 8. Exact place where work was interrupted

Had just grepped correctness-matrix.md for "concurren" (FR-12 line 34, FR-36 line 73, NFR-17 line
120 require concurrent cases) and was deciding how to record that gap; be-changes.md not yet
started.
