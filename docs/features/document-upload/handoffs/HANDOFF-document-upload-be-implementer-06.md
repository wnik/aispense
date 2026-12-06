# HANDOFF-document-upload-be-implementer-06

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file, then section 5 of `HANDOFF-...-01.md` (architecture digest), section 5 of
`HANDOFF-...-02.md` (existing backend facts), sections 4–5 of `HANDOFF-...-03.md`, sections 3 and 5
of `HANDOFF-...-04.md` and section 5 of `HANDOFF-...-05.md`.** Do NOT re-read architecture.md /
plan.md / the matrix in full (endpoints + JSON shapes: architecture.md 450–540; infrastructure
components 167–231). Context fills fast: Grep for signatures, avoid whole-file reads. Vendor code
lives only in the container: inspect it with `docker compose run --rm --no-deps backend grep/sed ...`.

## 1. Project goal

Implement the backend of `document-upload` in `backend/` (architecture.md, plan.md BE tasks
T-1..T-26, T-41, T-42, matrix BE rows), update `smoke/prod-smoke.sh` (and the
`docker-compose.e2e.yml` healthcheck if needed), prove every BE matrix row with integration tests,
make `docker compose run --rm backend composer qa` exit 0, write
`docs/features/document-upload/be-changes.md` (frontmatter feature/stage be/status; sections
Summary, Changed files, Tests, Static analysis, Task coverage). Never commit.

## 2. Current implementation state

- Domain complete (handoffs 03–04). Mappings, schema listener, config, clock/id/storage adapters
  done (handoff 05). Handoff 05 matched the code when this session started.
- **Migration done and verified**: `backend/migrations/Version20261206164545.php` (description,
  `isTransactional(): false`, five tables + `cache_items` + six named FKs, 56-category seed via
  `SYSTEM_TAXONOMY` const, ids `019380000000700080000000` + `%08x` sequence (1..18 top-level in
  seed order, 19..56 subcategories), `created_at '2026-12-06 00:00:00'`, `down()` drops
  document_vat_lines, document_items, documents, vendors, deletes subcategories, drops categories,
  cache_items). `tests/Integration/Shared/DatabaseSchemaTest.php` PASSES (2/2).
- PHPStan on `src migrations`: was clean except one migration error, which was fixed afterwards
  (re-run to confirm).
- Persistence adapters in progress (section 3).
- Still missing: rest of the repositories, Application layer, controllers, routes, tests,
  OpenAPI, smoke, Dockerfile ini, be-changes.md.

## 3. Completed tasks (this session)

- Migration (above) + DatabaseSchemaTest green.
- `CategoryRepository::add(Category): bool` (domain port changed: false = a visible same-name
  category in the same scope won the race).
- `Infrastructure/Persistence/Doctrine/UniqueInsert` (ctor `ManagerRegistry`; `add(object): bool`:
  persist + flush, on `UniqueConstraintViolationException` → `resetManager()` → false). Used for
  documents, vendors and categories instead of DBAL INSERT IGNORE (DRY, simpler).
- `Infrastructure/Persistence/Doctrine/DoctrineDocumentRepository` (ctor `EntityManagerInterface`,
  `UniqueInsert`; `find` guards `UuidFormat::isValid` → null; `owned()` returns null for another
  owner; `lockOwned` uses `LockMode::PESSIMISTIC_WRITE`; `remove` removes + flushes).

## 4. Changed files (cumulative)

- `backend/composer.json`, `backend/composer.lock`, `backend/deptrac.contexts.yaml`,
  `backend/config/packages/doctrine.yaml`, `backend/config/packages/framework.yaml`,
  `backend/config/services.yaml`
- `backend/migrations/Version20261206164545.php`
- `backend/src/Shared/Domain/*`, `backend/src/Shared/Infrastructure/Http/{ApiError,
  ApiExceptionSubscriber, ApiProblem, JsonBody, JsonObject, SameOriginRequestSubscriber,
  ApiCacheControlSubscriber}.php`, `backend/src/Shared/Infrastructure/Persistence/Doctrine/{UuidBinaryType,
  TinyIntType}.php`
- `backend/src/Identity/Contract/CurrentUser.php`,
  `backend/src/Identity/Infrastructure/Security/SecurityCurrentUser.php`
- `backend/src/Document/Domain/**`
- `backend/src/Document/Infrastructure/Persistence/Doctrine/{DocumentSchema, UniqueInsert,
  DoctrineDocumentRepository}.php`, `mapping/*.orm.xml`,
  `backend/src/Document/Infrastructure/{Id/SymfonyUuidV7Generator, Clock/SystemClock,
  Storage/LocalFileStorage}.php`

## 5. Important technical decisions (new)

- **`string $fileDelivery` binding was REMOVED from `services.yaml` `_defaults.bind`** because no
  service used it and the container refused to compile. Re-add
  `string $fileDelivery: '%app.file_delivery%'` together with `FileResponseFactory`
  (the parameter `app.file_delivery` and its `when@dev: stream` override are still defined).
- **DATETIME(6) is not possible**: DBAL 4 MySQL platform always emits `DATETIME` (no precision
  support), so `created_at`/`updated_at` are `DATETIME` (seconds). Ordering uses the UUID v7 id,
  so nothing depends on sub-second times. Record this deviation from architecture.md 548/574 in
  be-changes.md Summary.
- **Implicit FK indexes**: DBAL adds `IDX_…` indexes for FKs not spanned by a single-column index
  (documents.category_id, document_items.document_id, document_vat_lines.document_id) on BOTH the
  mapping side and the introspected-DB side, so they need not and must not be in the migration;
  the migration omits them and DatabaseSchemaTest passes. Do not add index-dropping code.
- `EntityManagerInterface` is injected directly (Symfony's lazy EM proxy survives
  `resetManager()`), `UniqueInsert` handles the reset.
- PHPMD UnusedFormalParameter risk: interface implementations must use every parameter (e.g.
  `save(Document $document)` should call `persist($document)` before `flush()`).

## 6. Known bugs

- `DoctrineDocumentRepository::save()` ignores its `$document` parameter (PHPMD
  UnusedFormalParameter). Fix: add `$this->entityManager->persist($document);` before `flush()`
  (the edit was blocked by the handoff).

## 7. Next tasks (in order)

1. Apply the `save()` fix above.
2. `DoctrineVendorRepository` (`addOrFindExisting`: `UniqueInsert::add`, on false re-read by
   `(ownerId, taxId)` when taxId present else `(ownerId, untaxedNameKey)`; `exists(id, owner)`
   with UuidFormat guard), `DoctrineCategoryRepository` (`findVisible` owner_id = ? OR NULL,
   `countVisible` DBAL `SELECT COUNT(*) FROM categories WHERE id IN (?) AND (owner_id=? OR owner_id
   IS NULL)` with `Uuid::fromString()->toBinary()` + `ArrayParameterType::BINARY`, `ownCount`,
   `findVisibleNamed(owner, scope, name)` relying on `utf8mb4_0900_ai_ci`, `add` via UniqueInsert),
   `DbalDocumentLinesRepository::replace` (2 DELETE + one multi-row INSERT per table, table names
   from `DocumentSchema::ITEMS_TABLE/VAT_LINES_TABLE`), Application port `TransactionRunner`
   (`Document/Application/TransactionRunner`, `run(callable(): T): T`) + adapter
   `DoctrineTransactionRunner` (`wrapInTransaction`).
3. Run `docker compose run --rm --no-deps backend vendor/bin/phpstan analyse src migrations
   --no-progress --memory-limit=1G`.
4. Application use cases, controllers (`#[AsController]`, OpenAPI attributes), routes
   (`config/routes.yaml`, `{id}` requirement `[0-9a-f-]{36}`), integration tests per slice
   (handoff 01 section 7 item 5; ApiTestCase helpers per handoff 02), OpenAPI contract test
   extension, smoke script, Dockerfile ini, `composer cs:fix`, `composer qa`, migrate
   up/down/up record (`bin/console doctrine:migrations:migrate prev` / `migrate` on the dev DB
   with a user, document and item present), be-changes.md.

## 8. Exact place where work was interrupted

Had just created `DoctrineDocumentRepository.php` and was applying the `save()` persist fix
(section 6) when the handoff was required. Next action: that edit, then section 7 task 2.
