---
feature: document-upload
stage: be-review
status: PASS
findings: { critical: 0, high: 0, medium: 2, low: 2 }
---

# Backend code review: document-upload (fix iteration 1)

## Summary

**Verdict: PASS.** All three high findings and the medium finding from iteration 0 are fixed. Three of the five low findings are also fixed. No new critical or high findings.

I reviewed the fix commit `3dbb1b1` against the iteration 0 findings:

- **Orphan sweep (was high): fixed.**
  - `FileStorage::nextKeysChangedBefore` now hands out keys in name order after a `.sweep-position` marker. The marker is stored in the month folder, inside the shared documents folder, so the app tier stays stateless.
  - The listing wraps round at the end of the folder, and `SweepWindow` keeps memory bounded by `$limit` with two max-heaps.
  - `SweepOrphanedFilesTest::testSuccessiveRunsReachAnOrphanBeyondTheLimit` proves from the console that an orphan beyond the limit is removed on the next run and that the sweep wraps round.
  - Each test starts from an empty documents folder (`ApiTestCase:39`), so the marker does not leak between tests.
- **Domain invariant (was high): fixed.** `Document::completeDetails` (`Document.php:68-78`) rejects details that are not complete. Combined with the private constructor and the absence of any other way to set details, no sequence of domain calls can now produce a complete document without its five required fields.
- **Table write in a test (was high): fixed.**
  - The test that ran `UPDATE documents` is removed.
  - The new architecture test `DocumentStatusStorageTest` checks three things: the int-backed enum values, the raw `int` status in the aggregate, and that the only path from a stored status number to an API value is `DocumentStatus::codeOf` (no `from`/`tryFrom` anywhere else in `src/`).
  - There is a gap between this and the matrix row; see the medium finding.
- **`symfony/filesystem` (was medium): fixed.**
  - It is removed from `composer.json`, and `composer.lock` is updated with it.
  - The adapter uses native `mkdir`/`rename`/`unlink` and checks every return value.
- **Low findings fixed:** `be-changes.md` no longer claims `fileinfo` detects the type, `DraftStore` closes the stream in a `finally` block, and a future date is now collected with the other violations (new test `testAFutureDateIsReportedTogetherWithTheOtherViolations`).
- **Low findings not fixed:** the migration comment and `DATETIME` precision are left as they are, because `Version20261206164545` is committed. This is consistent with the "never edit a committed migration" rule.

**`docker compose run --rm backend composer qa`**: I ran it myself in this stage, after the fix commit. It exited 0.

| Tool | Result |
|---|---|
| PSR-4 (`dump-autoload --strict-psr`) | 7527 classes, no warnings |
| PHP-CS-Fixer (PSR-12 / PER-CS / Symfony) | 0 of 193 files fixable |
| PHPStan (level max, strict) | No errors |
| PHPMD | No violations (exit 0) |
| Deptrac layers | 0 violations, 0 uncovered (946 allowed) |
| Deptrac contexts | 0 violations (175 allowed) |
| phpcpd | No clones |
| PHPUnit (architecture + integration) | OK: 242 tests, 6683 assertions |

**Tool configs and suppressions** (checked with `git diff main`):

- `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml` and the composer `qa` scripts are unchanged.
- `deptrac.contexts.yaml` only registers `Document` and `DocumentContract`, as `architecture.md` defines.
- There is no `@phpstan-ignore`, baseline, `@SuppressWarnings` or `@codeCoverageIgnore` in `backend/`.
- The `composer.json` changes (`symfony/uid` and `symfony/rate-limiter` in `require`) come with an updated `composer.lock`.

**Smoke and healthcheck:**

- `smoke/prod-smoke.sh` is unchanged since iteration 0, which reviewed it: upload, idempotent replay, list, details, download through nginx, internal location 404, delete, 401, and 413 over 10 MB.
- The healthcheck in `docker-compose.e2e.yml` is unchanged.

**Carried over from iteration 0 (no regressions found):**

- Clean hexagonal layering, with no framework imports in the domain.
- Keyset pagination on `idx_documents_owner_id` and `idx_documents_owner_status_id`, with constant query count and EXPLAIN tests.
- Idempotent upload through the unique key.
- Transactions with `PESSIMISTIC_WRITE` on owned writes.
- Rate limits per user and IP.
- X-Accel-Redirect downloads.
- A same-origin guard.
- Failure paths 401/403/404/409/422/429 are covered.

## Findings

- [medium] backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:62-80 — `nextKeysChangedBefore` iterates and `stat`s every file in the month folder on every run to pick the next `$limit` names. Memory is bounded, but each sweep run does O(files in month) I/O, which at the expected millions of files a month makes each cron run slow and grows with the data. — Scalability rules (work that grows with data; this is a background job, not a request, hence medium) — When the folder grows, consider a cheaper progression, for example sweeping candidates derived from the database side or sharded sub-folders. Otherwise, record in `architecture.md` that the sweep cost is linear in the month's file count.
- [medium] docs/features/document-upload/correctness-matrix.md:36 (FR-13; also NFR-38 line 149 for the FE) — The criterion "a document stored with an unknown status number is returned by the list as a string without error" is typed `integration`. The only way to observe it from outside is to seed the table, which the test rules forbid. The BE now proves it with the architecture test `backend/tests/Architecture/DocumentStatusStorageTest.php`, so the matrix type and the evidence disagree, and the FE e2e row NFR-38 will meet the same conflict. — Verification rules (every requirement evidenced with its matrix test type) — Have the matrix stage record the `architecture` evidence for this clause of FR-13 and decide how NFR-38 is evidenced, so the verifier does not reject the row. No backend code change is needed.
- [low] backend/migrations/Version20261206164545.php:36 — The docblock still says "the last 12 hex digits count up", but `seedId` formats 8 (`%08x`). It is left unchanged because the migration is committed. — Clean code: accurate comments — Accept, or correct it in a later migration-free cleanup if the migration is ever regenerated before merge to `main`.
- [low] backend/migrations/Version20261206164545.php:49-51 — `created_at`/`updated_at` are `DATETIME`, while `architecture.md` specifies `DATETIME(6)`. `be-changes.md` now records second precision; ordering uses the UUID v7 id. — Conformance with the architecture — The architect should align `architecture.md` with second precision, or a new migration should add precision 6.

## Task coverage

| Task | Implemented | Tested | Notes |
|---|---|---|---|
| T-1 Domain core | yes | yes | The `completeDetails` invariant is now enforced; `CompleteDocumentDetailsTest` |
| T-2 Other concepts (vendor, NIP, dates, buyer, lines) | yes | yes | |
| T-3 Persistence and migration | yes | yes | `DatabaseSchemaTest` |
| T-4 Storage port and adapter | yes | yes | Native file functions; resumable listing |
| T-5 Owner identity through IdentityContract | yes | yes | |
| T-6 Structured errors | yes | yes | A future date is now reported with the other violations |
| T-7 Upload | yes | yes | `UploadDocumentTest` |
| T-8 Idempotent upload | yes | yes | Replay and conflict tested |
| T-9 List, filter, count, read | yes | yes | Keyset pagination, constant query count, EXPLAIN |
| T-10 Details and kind | yes | yes | |
| T-11 Categories | yes | yes | |
| T-12 Vendors | yes | yes | |
| T-13 Optional data | yes | yes | |
| T-14 Items and VAT lines | yes | yes | |
| T-15 View and download | yes | yes | |
| T-16 Delete and orphan sweep | yes | yes | `testSuccessiveRunsReachAnOrphanBeyondTheLimit` proves progress past the limit |
| T-17 CSRF / same-origin | yes | yes | |
| T-18 Expense contract | yes | yes | |
| T-19 Rate limits | yes | yes | |
| T-20 OpenAPI | yes | yes | |
| T-21 Upload limits and image | yes | yes | |
| T-22 Logging without PII | yes | yes | |
| T-23 Scale proof | yes | yes | |
| T-24 Production smoke | yes | no | Needs the FE nginx `/_documents/` location (T-27); the verifier runs it |
| T-25 OCR readiness | yes | yes | Architecture test `DocumentStatusStorageTest`; see the medium finding on the matrix type |
| T-26 Quality | yes | yes | `composer qa` green (run by this reviewer) |
| T-41 Seeded taxonomy | yes | yes | 56 = 18 + 38 |
| T-42 Item amounts and unit | yes | yes | |
