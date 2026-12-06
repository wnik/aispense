---
feature: document-upload
stage: be-review
status: FAIL
findings: { critical: 0, high: 3, medium: 1, low: 5 }
responsible: be
---

# Backend code review: document-upload (fix iteration 0)

## Summary

**Verdict: FAIL.** There are 3 high findings: an orphan sweep that never reaches files past the first 500 in a month folder, an aggregate that does not enforce its own "complete" invariant, and an integration test that sets up data by writing to a table. There are no critical findings. Everything else is in good shape:

- The layering is clean: no Symfony or Doctrine in the domain, Deptrac layers report 0 violations, and the only change to `deptrac.contexts.yaml` registers `Document` and `DocumentContract`.
- Upload idempotency works through the unique key plus `UniqueInsert`, and `DraftStore` deletes the file if recording the document fails.
- Owned writes run in a transaction with `PESSIMISTIC_WRITE`.
- The list uses keyset pagination on `idx_documents_owner_id` and `idx_documents_owner_status_id`, with a capped count.
- Rate limits are per user and per IP, with state in the shared database cache.
- Downloads use X-Accel-Redirect with the target built only from the validated storage key, plus `nosniff`, a CSP and a header-safe `Content-Disposition`.
- A same-origin guard runs before the firewall.
- The migration matches `architecture.md`: index and FK names, column COMMENTs, the 56 seeded categories (18 top-level and 38 subcategories), and a `down()` that drops the tables in reverse FK order.

**`docker compose run --rm backend composer qa`** was run by this reviewer and exited 0. The run was in the first session of this stage (see `handoffs/HANDOFF-document-upload-code-reviewer-be-01.md`). No backend file has changed since: `git status` shows only orchestrator files modified.

| Tool | Result |
|---|---|
| PSR-4 (`dump-autoload --strict-psr`) | 7525 classes, no warnings |
| PHP-CS-Fixer (PSR-12 / PER-CS / Symfony) | 0 of 191 files fixable |
| PHPStan (level max, strict) | No errors |
| PHPMD | No violations |
| Deptrac layers | 0 violations (947 allowed, 0 uncovered) |
| Deptrac contexts | 0 violations (174 allowed) |
| phpcpd | No clones |
| PHPUnit (architecture + integration) | OK: 238 tests, 6350 assertions |

**Tool configs and suppressions:**

- `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml` and the composer `qa` scripts are unchanged.
- There is no `@phpstan-ignore`, baseline, `@SuppressWarnings` or `@codeCoverageIgnore` in `backend/`.
- `composer.json` changed together with `composer.lock`, and the new packages are in `require`.

**Tests:** the tests drive the application from the outside only. Coverage of failure paths is thorough:

- `AccessControlTest` checks 401 on all 14 routes.
- It checks 404 for another user's document, vendor and category, and that this 404 is the same as for an unknown id.
- It checks 403 for cross-site writes.
- 422 data providers exist on every endpoint, and 409 and 429 are covered.

The one exception is the table write in `ListDocumentsTest` (see Findings).

**Smoke and healthcheck:**

- `smoke/prod-smoke.sh` covers upload, idempotent replay, list, details, download through nginx (no leaked `X-Accel-Redirect`, `nosniff`, `private`), the internal `/_documents/` being 404, delete, 401 without a session, a 3 MB upload and 413 over 10 MB.
- The healthcheck in `docker-compose.e2e.yml` is unchanged.

## Findings

- [high] backend/src/Document/Application/SweepOrphanedFiles.php:43 (with backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:92-109) — `keysChangedBefore` returns the first `$limit` (≤ 500) files older than 1 h in readdir order. Almost all of them are referenced, so every run re-checks the same first 500 files. Once a month folder holds more than 500 files (production expects millions of files a month), an orphan further down is never removed. — T-16 / NFR-16 (no silent orphan, bounded reconciliation) and the Scalability rules (bounded work that still makes progress) — Make the sweep progress through the folder: resume from a cursor or marker (for example name-ordered keys after the last checked key, persisted between runs), or check further batches until `$limit` candidates are found. Add a test with more files than the limit and an orphan beyond it.
- [high] backend/src/Document/Domain/Document/Document.php:66-73 — `completeDetails()` accepts any `ExpenseDetails`, including partial ones (the public `ExpenseDetails` constructor allows nulls, for OCR). Partial details on an already complete document leave status `complete` with missing fields. So the aggregate does not enforce "complete ⇔ the five required fields are set" (`architecture.md` line 118), and `ExpenseQuery` could then read null amounts or categories. — Advanced rules: domain invariants enforced in the domain layer — In `Document`, reject incomplete details for a complete document, or derive the status from the details in both directions, so that no sequence of domain calls can produce a complete document without its required fields.
- [high] backend/tests/Integration/Document/ListDocumentsTest.php:126 — `testAStatusUnknownToThisVersionIsListedAsUnknown` sets up its data with `UPDATE documents SET status = 9`, a direct table write in an integration test. — Verification rules (tests drive the application from the outside; no data set up by writing to tables) — Remove the table write. Prove the forward-compatible status handling without seeding the table, for example by an architecture test over the int-backed status mapping and the "unknown" fallback. If no observable way exists, record the exception in `correctness-matrix.md` through the matrix/architect stage instead of writing to the table in the test.
- [medium] backend/composer.json:20 and backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:13,29 — The runtime dependency `symfony/filesystem` is not in the architecture (`architecture.md` line 231: "symfony/uid, symfony/rate-limiter. Nothing else"), and the adapter creates it with `new Filesystem()` instead of having it injected. — KISS/YAGNI outside business logic; the architecture's dependency list — Use native `mkdir`/`rename`/`unlink` in the adapter, or have the architect record the dependency and inject it.
- [low] docs/features/document-upload/be-changes.md:61 — The report says `fileinfo` detects the content type, but the code uses magic bytes (`MediaType::fromSignature`, ADR-5) and nothing in `src/` calls finfo. — Accurate change report — Correct `be-changes.md` (and its Changed files entry).
- [low] backend/src/Document/Application/DraftStore.php:37 — The stream returned by `$content->stream()` is never `fclose`d. — Clean code (resource handling) — Close the stream after `put`, in a `finally` block.
- [low] backend/src/Document/Application/DetailsInput.php:45 — The future-date check runs only after the other fields are valid, so a future date is not reported together with the other violations. — Structured errors (all violations at once) — Check the date inside the violation collector.
- [low] backend/migrations/Version20261206164545.php:37 — The docblock says "the last 12 hex digits count up", but `seedId` formats 8 hex digits (`%08x`) after a 24-digit prefix. — Clean code: accurate comments — Correct the comment.
- [low] backend/migrations/Version20261206164545.php:49-51 — `created_at` and `updated_at` are `DATETIME`, while `architecture.md` (lines 548 and 574) specifies `DATETIME(6)`. This is harmless for ordering, because the list orders by the UUID v7 id. — Conformance with the architecture — Map them with precision 6 in a new migration, or record second precision in the architecture.

## Task coverage

| Task | Implemented | Tested | Notes |
|---|---|---|---|
| T-1 Domain core | yes | yes | High finding on the `Document::completeDetails` invariant |
| T-2 Other concepts (vendor, NIP, dates, buyer, lines) | yes | yes | |
| T-3 Persistence and migration | yes | yes | `DatabaseSchemaTest`; up/down/up run |
| T-4 Storage port and adapter | yes | yes | |
| T-5 Owner identity through IdentityContract | yes | yes | |
| T-6 Structured errors | yes | yes | |
| T-7 Upload | yes | yes | `UploadDocumentTest` |
| T-8 Idempotent upload | yes | yes | Concurrency is guarded by the unique key; replay and conflict are tested |
| T-9 List, filter, count, read | yes | yes | Keyset pagination, constant query count, EXPLAIN |
| T-10 Details and kind | yes | yes | |
| T-11 Categories | yes | yes | |
| T-12 Vendors | yes | yes | Concurrency is guarded by unique indexes |
| T-13 Optional data | yes | yes | |
| T-14 Items and VAT lines | yes | yes | |
| T-15 View and download | yes | yes | |
| T-16 Delete and orphan sweep | yes | yes | High finding: the sweep does not progress past the first 500 files of a month |
| T-17 CSRF / same-origin | yes | yes | |
| T-18 Expense contract | yes | yes | |
| T-19 Rate limits | yes | yes | |
| T-20 OpenAPI | yes | yes | |
| T-21 Upload limits and image | yes | yes | |
| T-22 Logging without PII | yes | yes | |
| T-23 Scale proof | yes | yes | |
| T-24 Production smoke | yes | no | Extended, but not run in this stage; it needs the FE nginx `/_documents/` location (T-27), so the verifier runs it |
| T-25 OCR readiness | yes | yes | High finding: its test writes to the table |
| T-26 Quality | yes | yes | `composer qa` green |
| T-41 Seeded taxonomy | yes | yes | 56 = 18 + 38 |
| T-42 Item amounts and unit | yes | yes | |
