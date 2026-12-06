# Handoff: document-upload, code-reviewer-be, 01

## 1. Project goal

Run the be-review gate for the feature `document-upload` (fix iteration 0). The output is
`docs/features/document-upload/code-review-be.md`. It needs this frontmatter:
`feature: document-upload`, `stage: be-review`, `status: PASS|FAIL|BLOCKED`,
`findings: {critical, high, medium, low}` and `responsible: be` when the status is FAIL.
It needs the sections `## Summary`, `## Findings` and `## Task coverage`.

The review is read-only on code. Each finding is one line:
`[severity] file:line — problem — rule violated — required action`.
The status may be PASS only with zero critical and zero high findings.

## 2. Current implementation state

- The backend is implemented in the new bounded context `backend/src/Document/`. It is the last
  commit `d7f8fe5`; compare it with `git diff main...HEAD -- backend smoke docker-compose.e2e.yml`.
  182 files changed.
- I ran `docker compose run --rm backend composer qa` myself and it exited 0:
  - PSR-4: 7525 classes, no warnings.
  - PHP-CS-Fixer: 0 of 191 files fixable.
  - PHPStan: [OK] No errors.
  - PHPMD: no output.
  - Deptrac layers: 0 violations, 947 allowed, 0 uncovered.
  - Deptrac contexts: 0 violations, 174 allowed, 643 uncovered.
  - phpcpd: no clones.
  - PHPUnit: OK (238 tests, 6350 assertions).
- Tool configs (`phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml`) are
  unchanged.
- `deptrac.contexts.yaml` only registers `Document` and `DocumentContract`, which is allowed.
- There is no `@phpstan-ignore`, `@SuppressWarnings` or `@codeCoverageIgnore` in `backend/`.
- `composer.json` changed together with `composer.lock`. The new packages are in `require`, not
  `require-dev`.

## 3. Completed tasks

- Read `be-changes.md` (full), `plan.md` lines 24–219 (all backend tasks T-1..T-26, T-41,
  T-42) and `architecture.md`:
  - lines 112–256: the Document context, application use cases and configuration
  - lines 541–740: the database, data flow, hot paths and rate limits
  - ADR-5 and ADR-7 (lines 789–813)
- Reviewed these files: `UploadDocument`, `DraftStore`, `MediaType`, `UploadedFileContent`,
  `StoredFile`, `LocalFileStorage`, `SweepOrphanedFiles`, `DeleteDocument`, `Document`,
  `ExpenseDetails`, `CompleteDocumentDetails`, `DetailsInput`, `OwnedDocuments`,
  `DoctrineDocumentRepository`, `ReplaceDocumentLines`, `UniqueInsert`, `DbalDocumentListQuery`
  and `UploadDocumentController`.

## 4. Changed files

- No code was changed (read-only).
- Only this handoff file was written.
- `code-review-be.md` is not written yet.

## 5. Important technical decisions

Findings drafted so far. Line numbers were checked when the files were read.

- **[high]** `backend/src/Document/Application/SweepOrphanedFiles.php:43` together with
  `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:92-109`.
  - Problem: `keysChangedBefore` returns the first `$limit` (≤ 500) files older than 1 h in
    readdir order. Almost all of them are referenced. So every run re-checks the same first 500
    files, and an orphan further down a month folder is never removed once the folder holds more
    than 500 files (production volume is about 2 M files a month).
  - Rule: T-16 / NFR-16 (no silent orphan, bounded reconciliation) and the Scalability rules.
  - Required action: make the sweep progress through the folder with a cursor or resume marker
    (for example name-ordered keys after the last checked key), or count only candidates not
    already checked.
- **[high]** `backend/src/Document/Domain/Document/Document.php:66-73`.
  - Problem: `completeDetails()` accepts any `ExpenseDetails`, including partial ones (the public
    constructor allows nulls for OCR). On a complete document, partial details leave status
    `complete` with missing fields. The aggregate does not enforce "complete ⇔ all five set"
    (`architecture.md` line 118), and `ExpenseQuery` could then return null amounts.
  - Rule: Advanced rules, "Domain invariants enforced in the domain layer".
  - Required action: reject incomplete details in `completeDetails`, or derive the status from
    the details both ways.
- **[medium]** `backend/composer.json:20` (`symfony/filesystem`) and
  `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:13,29`.
  - Problem: this runtime dependency is not in the architecture (line 231 says
    "symfony/uid, symfony/rate-limiter. Nothing else"). It is also created with `new Filesystem()`
    rather than injected.
  - Rule: KISS/YAGNI outside the domain, and the architecture.
  - Required action: use native PHP calls or have the architect record the dependency.
- **[low]** `docs/features/document-upload/be-changes.md:61` (and Changed files).
  - Problem: it claims `fileinfo` is used for content-type detection. The code uses magic bytes
    (`MediaType::fromSignature`, ADR-5) and nothing in `src/` calls finfo.
  - Rule: an accurate change report.
  - Required action: correct `be-changes.md`.
- **[low]** `backend/src/Document/Application/DraftStore.php:37`.
  - Problem: the stream returned by `$content->stream()` is never `fclose`d.
  - Required action: close it after `put`.
- **[low]** `backend/src/Document/Application/DetailsInput.php:45`.
  - Problem: the future-date check runs only after the other fields are valid, so a future date
    is not reported together with other violations.
  - Required action: check it inside the collector.
- Things checked and found OK:
  - The upload idempotency uses the unique key plus `UniqueInsert` and resets the entity
    manager.
  - `DraftStore` compensates by deleting the file.
  - `OwnedDocuments` uses a transaction and `PESSIMISTIC_WRITE`.
  - The list is keyset with `FORCE INDEX` on the indexes the architecture names (the hint is a
    query hint, not a suppression).
  - The count is capped.
  - Rate limits are configured as in the architecture.
  - The domain has no Symfony or Doctrine imports (Deptrac layers report 0 violations).

## 6. Known bugs

These are the findings in section 5. None of them is a tool error.

## 7. Next tasks

1. Briefly review the remaining hot-path code:
   - `backend/migrations/Version20261206164545.php`: `down()`, index names against
     `architecture.md` lines 541–599, the `categories.sibling_scope` column and
     `uniq_categories_owner_scope_name`, `vendors.untaxed_name_key`, column COMMENTs.
   - `Infrastructure/Http/FileResponseFactory.php`: the X-Accel target only from the stored key,
     the headers, and the `stream` fallback in dev.
   - `Infrastructure/Http/RateLimit/DocumentRateLimits.php`.
   - `Infrastructure/Contract/DbalExpenseQuery.php`: remainder never negative, scope query
     without recursion.
   - `Domain/Category/CategoryCatalog.php` and `Application/CreateCategory.php`: depth,
     visibility, sibling name.
   - `Domain/Lines/LineAmountBound.php`: integer half-up rounding, overflow saturation.
   - `Shared/Infrastructure/Http/SameOriginRequestSubscriber.php`.
   - `Shared/` additions: no business rules.
   - `smoke/prod-smoke.sh` (git diff).
   - The healthcheck in `docker-compose.e2e.yml`, which is unchanged.
2. Spot-check the tests in `backend/tests/Integration/Document/`:
   - no data set up by writing to tables (grep for `executeStatement` and `INSERT INTO` in the
     tests; note that `ListDocumentsTest` generating thousands of rows or an unknown status
     number may write directly; judge whether that is a seeding of an "unknown status" that the
     API cannot produce)
   - 401/403/404/422 failure paths for P0/P1 tasks
3. Write `docs/features/document-upload/code-review-be.md`:
   - `## Summary` with the verdict and the QA results above.
   - `## Findings` with the lines above plus any new ones.
   - `## Task coverage`: a table of T-1..T-26, T-41 and T-42 with implemented yes/no and tested
     yes/no, based on the be-changes.md task table (all are implemented and tested, except that
     T-24 was not run and is left to the verifier, and T-8/T-12 concurrency is guarded
     statically).
   - With the two high findings so far, the status is **FAIL** with `responsible: be`, unless
     re-verification disproves them.

## 8. Exact place where work was interrupted

I had just read `backend/src/Document/Infrastructure/Http/UploadDocumentController.php` (it is
fine: rate limit before parsing, 201 with `Location`, 200 with `Idempotent-Replayed`). The next
file was the migration `backend/migrations/Version20261206164545.php`.
