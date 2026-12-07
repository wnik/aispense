# HANDOFF — document-upload — code-reviewer-be — 02

## 1. Project goal

Run the `be-review` stage for feature `document-upload`, fix iteration 4. That iteration was triggered by a verify FAIL: see the "BE fix list" in `verification.md`, lines 196-207, which has 10 items. The output is `docs/features/document-upload/code-review-be.md`. It needs the gate frontmatter (`status`, `findings`, plus `responsible: be` on FAIL) and the sections `## Summary`, `## Findings` and `## Task coverage`. It replaces the iteration 1 review that is in that file now. PASS is allowed only with 0 critical and 0 high findings.

## 2. Current implementation state

The review is almost finished. All evidence is gathered. **Only the artifact is left to write.**

## 3. Completed tasks

- **`composer qa`:** I ran `docker compose run --rm backend composer qa` myself and it exited 0.
  - PSR-4: 7533 classes, no warnings.
  - PHP-CS-Fixer: 0 of 199 files fixable.
  - PHPStan: `[OK] No errors`.
  - PHPMD: passed (exit 0).
  - Deptrac layers: 0 violations, 0 uncovered, 948 allowed.
  - Deptrac contexts: 0 violations, 175 allowed.
  - phpcpd: no clones.
  - PHPUnit: OK, 250 tests, 15558 assertions, 23.3 s, 102.5 MB.
- **Tool configs** (`git diff main`): `phpstan.dist.neon`, `phpmd.xml`, `.php-cs-fixer.dist.php`, `deptrac.yaml` and `phpunit.xml.dist` are unchanged. `tests/Architecture` only adds `DocumentStatusStorageTest` (from iteration 1). `deptrac.contexts.yaml` only registers Document. There is no `@phpstan-ignore`, `@SuppressWarnings`, `@codeCoverageIgnore` or `createMock`/`createStub` in `backend/` outside vendor.
- **Fix commit `35ac468`** (production code):
  - `composer.json` adds `symfony/filesystem ^7.3` to `require`, and the lock is updated (polyfill-mbstring bump). This is OK.
  - `DbalExpenseQuery` uses `FORCE INDEX` hints (`idx_documents_category_owner_status`, `idx_documents_owner_status_id`). This is OK.
  - `DbalCategoryList` forces `FORCE INDEX (uniq_categories_owner_scope_name)`. This is OK.
  - `LocalFileStorage`: folders `0755` and files `0644` with an explicit `chmod`, and a recursive `createFolder` that uses Symfony `Filesystem::mkdir`.
- **Test files reviewed:**
  - `ConcurrentWritesTest`, `ClientProcess`, `ClientScript`, `DatabaseLock`: `DatabaseLock` uses locking SELECTs only and `KILL`; it never writes.
  - `ScaleTest`: all data is created through the API.
  - `ReadsChangeNothingTest`, `ExpenseQueryTest` (new test), `DocumentLinesTest` (new test), `UploadDocumentTest` (mode test), `UploadSafetyTest` (extended log test), `DocumentTestCase` (`plan`, `assertNoFullScan`), `ApiTestCase` (`tearDown` restart).
- **Coverage:** all 10 items of the verification BE fix list are addressed with tests. be-changes reports a production smoke result of 25/25 PASS. The smoke script and the e2e healthcheck are unchanged in this commit.

## 4. Changed files

Only this handoff file. `code-review-be.md` has not been rewritten yet.

## 5. Important technical decisions

The verdict is **PASS**, with no critical and no high findings. Planned findings:

- [medium] `backend/tests/Integration/Support/ClientProcess.php:9-14` and `ConcurrentWritesTest.php:12-16`: client processes commit their rows outside the rolled-back test transaction. Users, documents and vendors with random e-mails stay in the test DB until the bootstrap empties it at the next run. This breaks "each test rolled back" isolation within a run. Rule: Verification, test isolation. Action: delete the committed rows through the API (`DELETE /api/documents/{id}`) at the end of the test, or document the exception.
- [medium] `backend/src/Document/Infrastructure/Storage/LocalFileStorage.php:27-28`: files with document PII are `0644` and folders `0755`, so they are world-readable on the host. A group-based `0640`/`0750` with a shared group for nginx would be least privilege. `architecture.md:948` does not specify modes. Rule: OWASP least privilege. Action: the architect or security reviewer should decide; otherwise record the reason in `architecture.md`. The security stage should look at this.
- [low] `LocalFileStorage.php:163-175`: `createFolder` recurses with `dirname` beyond `documentsDir`, and `Filesystem::mkdir` is already recursive. Rule: KISS. Action: stop the recursion at `documentsDir`.
- [low] `ClientScript.php:47-50` and `ClientProcess.php:32`: the `startAt` option is never used by any test. Rule: YAGNI / dead code. Action: remove it.
- [low] `ClientProcess.php:70-71`: it reads stdout to EOF before stderr, so a child that writes more than the pipe buffer to stderr can deadlock. Rule: robustness. Action: read with `stream_select`, or redirect stderr to a file.
- Carry over the iteration 1 lows on the migration (comment `%08x` and `DATETIME` vs `DATETIME(6)`). They are still unfixable because the migration is committed.
- The iteration 1 medium on the matrix row FR-13 / NFR-38 type (verifier side) is still open. The iteration 1 medium on the sweep's O(files in month) I/O is still open too, as `LocalFileStorage.php:113-120`.

Totals if all of the above are kept: critical 0, high 0, medium 4, low 4.

## 6. Known bugs

None found that block the gate.

## 7. Next tasks

1. Write `docs/features/document-upload/code-review-be.md` with this frontmatter:

   ```yaml
   feature: document-upload
   stage: be-review
   status: PASS
   findings: { critical: 0, high: 0, medium: 4, low: 4 }
   ```

   No `responsible` field, because the status is PASS.
2. `## Summary`: the verdict, each of the 10 fix-list items with its test, and the QA table above.
3. `## Findings`: the list above.
4. `## Task coverage`: the iteration 1 table (T-1 to T-26, T-41, T-42), all yes/yes. T-24 smoke is now run, with 25/25 reported by the implementer. Add the new tests to T-8 (concurrent), T-12, T-16/NFR-16, T-22, T-23 and T-15 (the nginx-readable mode test).

## 8. Exact place where work was interrupted

I had just grepped `architecture.md` for file permissions and index hints. Only line 948 matched (it covers the host folder being writable by `www-data`), and no mode is specified. The next step is writing the artifact.
