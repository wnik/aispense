# HANDOFF-document-upload-be-implementer-02

Stage: `be` (be-implementer), feature `document-upload`, fix iteration 0 (first implementation).

**Read this file AND `HANDOFF-document-upload-be-implementer-01.md` section 5 (the architecture
digest).** Together they make re-reading the big artifacts unnecessary. Two sessions have now
been spent only on reading: START WRITING CODE IMMEDIATELY. Read only the line ranges below,
and only when a detail is missing.

## 1. Project goal

Implement the backend of `document-upload` in `backend/` per `architecture.md`, `plan.md` (BE tasks
T-1..T-26, T-41, T-42) and `correctness-matrix.md` (BE rows), update `smoke/prod-smoke.sh` (T-24)
and, if needed, the backend healthcheck in `docker-compose.e2e.yml`; prove every BE matrix row with
PHPUnit integration tests; make `docker compose run --rm backend composer qa` exit 0; write
`docs/features/document-upload/be-changes.md` (frontmatter `feature: document-upload`, `stage: be`,
`status: DONE|BLOCKED`; sections `## Summary`, `## Changed files`, `## Tests`, `## Static analysis`,
`## Task coverage`). Never commit.

## 2. Current implementation state

Still nothing implemented. No file in `backend/`, `smoke/` or `docker-compose.e2e.yml` changed.
The `composer require` command (next task 1) was blocked by the handoff and did NOT run.

## 3. Completed tasks

Reading only. Everything needed is digested below and in handoff 01 section 5.

## 4. Changed files

Only this handoff file.

## 5. Important technical decisions and facts (new since handoff 01)

### Existing backend (verified by reading; do not re-read unless editing)

- `src/`: `Kernel.php`; `Identity/Infrastructure/{Cli/CreateUserCommand, Http/{CreateSession,
  DeleteCurrentSession,ShowCurrentUser}Controller, Security/{SessionCookie, User}}`;
  `Shared/Infrastructure/{ApiDocs/* (dev only, excluded in services.yaml), Http/{ApiError,
  ApiExceptionSubscriber}, OpenApi/ApiDefinition}`. No `Identity/Contract`, no `Shared/Domain` yet.
- `User` entity (attribute mapping, table `users`, `id INT AUTO_INCREMENT`, `email VARCHAR(180)`
  unique `UNIQ_1483A5E9E7927C74`, `password`); user identifier = e-mail. JWT firewall uses the
  `lexik_jwt` provider (database-less JWT user) → `SecurityCurrentUser` must look up `users.id` by
  e-mail via DBAL.
- `security.yaml`: firewall `api` `^/api` stateless jwt; access_control `^/api` IS_AUTHENTICATED_FULLY
  (so all new routes are protected automatically).
- `services.yaml`: `App\` resource `../src/` excluding Kernel and ApiDocs; `when@test` logger =
  `App\Tests\Integration\Support\RecordingLogger` (public; `records(string $level)` returns
  `list<{level,message,context}>`). Add parameters here (`app.documents_dir`, etc.).
- `routes.yaml`: explicit routes (name → path, controller, methods). Add the new ones here, with
  `requirements: { id: '[0-9a-f-]{36}' }`. `when@test` route `test_failure` exists.
- `doctrine.yaml`: only `dbal.url` and orm mapping `IdentitySecurity` (attribute). Add the
  `Document` xml mapping + `dbal.types` + `mapping_types`.
- `framework.yaml`: secret, session true, csrf_protection true, `handle_all_throwables`. Add
  `rate_limiter` and the cache pool here.
- `migrations/Version20261205143302.php`: users table; `isTransactional(): false` pattern;
  description in `getDescription()`. The new migration must follow it (non-transactional).
- `deptrac.yaml`: layers Domain/Application/Infrastructure/Contract by regex
  `^App\\[^\\]+\\<Layer>\\.*` (so `Shared\Domain` is the Domain layer); `Domain: ~`, `Contract: ~`,
  Application → Domain, Contract, Psr; Infrastructure → all + Framework (Symfony|Doctrine|Lexik|OpenApi)
  + Psr. ⇒ Domain may not use Symfony Uid; UUID generation/validation in Domain must be plain PHP
  (regex) and the generator is a port.
- `deptrac.contexts.yaml`: layers Shared, Identity (`^App\\Identity\\(?!Contract\\).*`),
  IdentityContract; ruleset `Shared: ~`, `Identity: [IdentityContract, Shared]`,
  `IdentityContract: [Shared]`. Add `Document`, `DocumentContract` the same way and
  `Document: [DocumentContract, IdentityContract, Shared]`, `DocumentContract: [Shared]`.
- `composer.json`: scripts `qa` = psr4, cs, phpstan (src, tests, migrations; level max, strict,
  checkImplicitMixed, checkBenevolentUnionTypes …), phpmd (src only; cyclomatic ≤ 8, method ≤ 40
  lines, ≤ 5 params, class ≤ 400 lines, ≤ 12 public methods, controversial + design + naming
  (ShortVariable exceptions id, em, i) + unusedcode, StaticAccess allowed), deptrac (both files),
  cpd `--min-lines=5 --min-tokens=50 src`, test.
- `Dockerfile`: dev stage `php:8.5-cli-alpine` (entrypoint runs composer install, keypair, CMD
  migrate + `php -S`); prod stage `php:8.5-fpm-alpine`, `RUN mkdir -p var && chown -R
  www-data:www-data var`. Add `conf.d/zz-uploads.ini` to both and `var/documents` to prod.
- `phpunit.xml.dist`: suites `tests/Architecture`, `tests/Integration`; DAMA extension; test DB
  `mysql-test`; `failOnRisky/Warning/Deprecation`.
- `tests/bootstrap.php`: drops the full test DB and runs all migrations (so migrations are
  exercised on every test run).
- `ApiTestCase` (`tests/Integration/ApiTestCase.php`): `$this->client` (HTTPS on), `createUser($email)`
  via `app:users:create`, `signIn($email)` (POST /api/sessions JSON), `useSessionToken`,
  `jwtCookie`, `assertErrorJson($status)` (asserts keys exactly `['code','message']` — new errors
  with `reason`/`violations` need a new helper, keep this one for old endpoints), `json($response)`.
  Add here: emptying `var/test-documents` in `tearDown`, helpers to upload a file
  (`$this->client->request('POST', '/api/documents', ['kind'=>…], ['file'=> new UploadedFile(path,
  name, mime, null, true)], ['HTTP_IDEMPOTENCY_KEY'=>…])`) and an `assertProblem(status, reason)`.
- `DatabaseSchemaTest` runs `doctrine:schema:validate` and `doctrine:migrations:up-to-date`
  (mapping must equal migrations exactly: index names, column types, comments, defaults; the
  schema-only rows `DocumentItemRow`, `VatLineRow` and the `cache_items` table must be in the
  mapping or excluded via `schema_filter` — prefer mapping; note `cache_items` may need
  `doctrine.dbal.schema_filter: ~^(?!cache_items)~` if it is not mapped; check what the
  architecture intends: it says DoctrineDbalAdapter schema in the migration).
- `OpenApiContractTest`: test 1 asserts the router's `/api` routes equal the documented
  operations; test 2 requires **every documented status except 500 to be provoked** by a case
  `'METHOD /path STATUS' => fn () => Response` in one `$cases` array, and validates headers and
  body against the spec (errors must `$ref` `#/components/schemas/ApiError`; responses with no
  `content` must have an empty body; only `application/json` content is allowed — the file
  endpoint's 200 must therefore be documented WITHOUT content (empty body under x_accel), or the
  test helper needs a small extension). Paths with `{id}`: the case key uses the documented path
  literally (`/api/documents/{id}`) because it is split by spaces into method/path/status and the
  path is used as the spec pointer; the closure sends the real URL. Extend this test (or move the
  document cases into a helper trait/class used by it) — it is in tests/Integration, not
  tests/Architecture, so changing it is allowed.
- `OpenApiSpec::violations($data, $pointer)` validates against the dev-kernel spec.
- `ApiError` (closed schema `code`, `message`) and `ApiExceptionSubscriber` (only
  `HttpExceptionInterface` → status text message; other throwables → logged 500) — extend both per
  handoff 01 (optional `reason`, `violations`).
- `smoke/prod-smoke.sh` (4 KB) and `smoke/smoke.env` exist; not yet read.

### Architecture details read this session (beyond handoff 01)

- architecture.md 92–256 (backend components), 450–599 (data contracts, endpoints, JSON shapes,
  database), 674–736 (hot paths, caching, rate limits) were read; handoff 01 section 5 is accurate.
  Additional points:
  - Caching: `GET /currencies` `private, max-age=86400`; `GET /categories` `private, no-cache`;
    every other API response `private, no-store` (a response subscriber for `/api`), file
    responses `private, no-store`.
  - `GET /categories` order: system first in seed order (parents before children), then own by
    name; one query `WHERE owner_id=? OR owner_id IS NULL`, final order in PHP.
  - `GET /documents/summary` query: `SELECT COUNT(*) FROM (SELECT 1 FROM documents WHERE
    owner_id=? AND status=1 LIMIT 10001) t`.
  - `GET /documents` single query joining vendors, categories c, categories p (parent) by PK,
    `ORDER BY d.id DESC LIMIT n+1`.
  - `PUT …/lines`: 7 queries regardless of item count (FOR UPDATE, categories IN, 2 DELETE,
    2 multi-row INSERT, UPDATE).
  - Large upload test: peak memory < 4 MB over baseline for 10 MB (`memory_get_peak_usage` after
    `memory_reset_peak_usage()`).
  - Rate limiters: `document_upload_user` token_bucket limit 200 rate 120/1 minute;
    `document_upload_ip` token_bucket 1000 rate 600/1 minute; `document_file_user` sliding_window
    600 / 1 minute; `catalog_create_user` sliding_window 60 / 1 minute; storage `cache.rate_limiter`
    pool on `cache.adapter.doctrine_dbal` (table `cache_items`).
  - Database columns/indexes: architecture.md lines 541–599 (read them again when writing the
    XML mappings and the migration; they are exact).
- System taxonomy (research.md 126–141), 18 top-level in this order: transport, housing,
  utilities, food, health, insurance, taxes and fees, personal care, children, pets, travel,
  subscriptions, shopping, gifts, clothing, entertainment, education, other. 38 subcategories:
  transport: fuel, public transport, parking, taxi, car service; housing: rent, mortgage,
  renovation, furnishing; utilities: electricity, gas, water, internet, phone; food: groceries,
  restaurants; health: medicines, doctor; insurance: car insurance, home insurance, health
  insurance, life insurance; taxes and fees: taxes, bank fees, official fees; personal care:
  hygiene, cosmetics; children: childcare, toys, school supplies; pets: pet food, veterinary;
  travel: accommodation, tickets; subscriptions: streaming, software; shopping: household goods,
  electronics. Seed with fixed UUID v7 literals (generate them once and hard-code them in the
  migration, e.g. `01938000-0000-7000-8000-0000000000NN` style valid v7 literals with
  monotonically increasing values in seed order).
- Matrix BE rows: the full list (with criteria) was extracted to
  `/Users/wojciech/.claude/projects/-Users-wojciech--mlx-serve-workspace-aispense/599e6d8c-5276-4cfc-a703-6c76dac48c54/tool-results/toolu_01LhuL5uTEqqF9xEt9mbCNaf.txt`
  (may be gone; otherwise `Grep '\| BE \|'` on correctness-matrix.md, output ~24 KB — read it in
  two halves only when writing the tests for a slice). BE IDs: FR-1,2,3,4,6,11,12,13,14,15,16,17,
  18,19,22,23,24,25,26,27,28,29,31,33,34,35,36,37,38,39,40,41,42,43,44,45,46; NFR-1,2,3,5,6,7,8,
  9,10,11,12,13,14,15,16,17,18,19,23,24,25,26,27,28,29,30,31,32,33,34,35,36,38,39. Notable test
  demands: FR-11 aborted request leaves no row/file; FR-12 concurrent same-key → one row
  (simulate with two sequential requests + the unique index, and a replay after the row exists);
  FR-13 a row with an unknown status number (UPDATE through DBAL in the test is acceptable for this
  specific case only if no endpoint can produce it — prefer it as the only exception, explain in
  be-changes.md) is listed as a string without error → the API status mapping must tolerate unknown
  numbers (e.g. `DocumentStatus::tryFrom` → fallback string such as `"unknown"`? read matrix FR-13
  / architecture ADR on status if unsure); NFR-16 storage failure → structured 500 and no row
  (e.g. make the test storage dir read-only), DB failure → no file; NFR-27/28/30/33 EXPLAIN tests
  and timing figures recorded in be-changes.md; NFR-32 constant query counts (use a DBAL
  middleware/`DebugDataHolder` from the doctrine profiler or a counting DBAL middleware registered
  only in `when@test` under `tests/Integration/Support/`); FR-45/NFR-18 up/down/up run recorded
  in be-changes.md.

## 6. Known bugs

None (no code yet).

## 7. Next tasks (in order)

1. `docker compose run --rm backend composer require symfony/uid:^7.4 symfony/rate-limiter:^7.4
   --no-interaction` (check Symfony version in composer.lock: framework-bundle ^7.3; pick the
   constraint composer resolves; add `symfony/lock` only if the limiter demands it).
2. Shared kernel (`Shared/Domain/{Violation, ValidationFailed, ResourceNotFound}`,
   `Shared/Infrastructure/Http/{ApiProblem, JsonBody, SameOriginRequestSubscriber}`, extended
   `ApiError` + `ApiExceptionSubscriber` + `ApiDefinition`, `Persistence/Doctrine/{UuidBinaryType,
   TinyIntType}`, a no-store cache-control subscriber) + `Identity/Contract/CurrentUser` +
   `Identity/Infrastructure/Security/SecurityCurrentUser`; register deptrac context + doctrine
   mapping/types; config parameters.
3. Domain (Document, File, Money, Lines, Vendor, Category, IdGenerator, Clock), XML mappings,
   migration with the 56-row seed (generate the migration with `doctrine:migrations:diff` inside
   `docker compose run --rm backend`, then add comments/seed/`down()`), run
   `DatabaseSchemaTest`.
4. Then the slices of handoff 01 "Next tasks" item 5 with their integration tests, then the
   OpenAPI contract test extension, smoke script, Dockerfile ini, `composer cs:fix`, `composer qa`,
   the migrate up/down/up record, and `be-changes.md`.

Write the next handoff before 50 % context; implement in vertical slices so each handoff leaves
compiling, tested code.

## 8. Exact place where work was interrupted

About to run `composer require symfony/uid symfony/rate-limiter` (next task 1); the command was
blocked and did not run. No code has been written.
