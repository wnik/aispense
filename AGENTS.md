# AGENTS.md — how agents work in this repository

## Project

**AI Expense (aispense)** is an expense management application. Users scan receipts,
invoices and bills, and get AI-powered visualizations, reports and other insights.

## Pipeline

Features are built by a pipeline of agents driven by a deterministic orchestrator script
(`orchestrator/`). The script, not an agent, decides what runs next.

```
research → [human approval] → plan → matrix → architecture → [human approval] → BE → BE review → FE → FE review
        → security review → quality gate → verify → docs
```

A FAIL at any gate sends the work back to the responsible implementer and re-runs only
the affected gates (see "Routing" below), up to 5 fix iterations. See `README.md` for how
to run it, and `.claude/agents/*.md` for each agent's role, rules and output.

## Rules for every agent

- Write only where your role allows; the orchestrator enforces this:
  - documentation stages and reviewers: `docs/features/<feature>/` only
  - `architect`: `docs/features/<feature>/` and the architecture diagram in `README.md`
    (between the `architecture-diagram` markers only)
  - `be-implementer`: `backend/`, `docs/features/<feature>/`, and the API checks outside
    `backend/`: `smoke/` (production smoke test) and `docker-compose.e2e.yml` (healthcheck)
  - `fe-implementer`: `frontend/` and `docs/features/<feature>/`
- Read the previous artifacts before you start. Do not work from memory.
- Never skip a stage and never do another role's work.
- Fill artifacts in completely: no placeholders (TODO, TBD, FIXME) outside code blocks.
- Never run git commands that change state (commit, push, switch, reset). The orchestrator
  commits after each approved stage, with Conventional Commits.
- Never read or write secrets: `.env*` (except `.env.example`), `*.pem`, `backend/config/jwt/`.

## Artifact contract

Every artifact starts with YAML frontmatter the orchestrator reads to route the pipeline:

```yaml
---
feature: expense-report          # the feature slug
stage: security                  # the stage id (see table below)
status: PASS                     # doc/impl stages: DONE | BLOCKED; gates: PASS | FAIL | BLOCKED
findings: { critical: 0, high: 0, medium: 1, low: 3 }   # gates only
responsible: be                  # gates with FAIL only: be | fe | both
open_questions: 0                # research only: blocking questions; > 0 requires BLOCKED
escalate_to: architect           # BLOCKED only: researcher | planner | architect | human
blocked_reason: "The contract has no way to page expenses by month (FR-3)."   # BLOCKED only
---
```

Then the level-2 sections listed for that agent (`## Section name`, in any order).

| Stage id | Agent | Artifact | Kind |
|---|---|---|---|
| research | researcher | research.md | doc |
| plan | planner | plan.md | doc |
| matrix | matrix-builder | correctness-matrix.md | doc |
| architecture | architect | architecture.md | doc |
| be | be-implementer | be-changes.md (+ code in `backend/`) | impl |
| be-review | code-reviewer-be | code-review-be.md | gate |
| fe | fe-implementer | fe-changes.md (+ code in `frontend/`) | impl |
| fe-review | code-reviewer-fe | code-review-fe.md | gate |
| security | security-reviewer | security-review.md | gate |
| quality-gate | quality-gate | quality-gate.md | gate |
| verify | verifier | verification.md | gate |
| docs | doc-writer | implementation.md | doc |

Files the orchestrator maintains in `docs/features/<feature>/`:

- `state.json`: the pipeline state (queue, iteration, history). Never edit it by hand.
- `progress.md`: a readable view of the state.
- `orchestrator.log.jsonl`: an event log.
- `questions.md`: questions for a human.
- `handoffs/`: context handoffs.

## Architecture diagram

`README.md` holds one Mermaid diagram of the whole system between
`<!-- architecture-diagram:start -->` and `<!-- architecture-diagram:end -->`. The architect
creates or updates it in every architecture stage and records the change in the
`## Architecture diagram` section of `architecture.md`. The orchestrator does not accept a
DONE architecture stage unless the markers hold a non-empty `mermaid` block that renders;
it then regenerates the image `docs/architecture.svg` that `README.md` shows. Never edit
that image by hand.

The diagram is **high-level** (C4 container level): the user, the frontend as one node, the
proxy, one node per backend bounded context, queues and workers, data stores and external
services, with short labels and protocol-only edges. No frontend modules, Shared kernel,
Contracts, layers, classes, endpoints, tables, paths or limits: that detail belongs in
`architecture.md`. The orchestrator enforces at most 15 nodes, node labels up to 50
characters and edge labels up to 25.

## Severity

All reviews and gates use the same scale. Critical and high findings block a gate.

- **critical**: a security vulnerability, data loss or corruption, a broken P0 requirement,
  or the domain layer depending on Symfony or Doctrine.
- **high**: a standards violation (SOLID, hexagonal/DDD, OWASP, WCAG 2.1 AA failure),
  any advanced-rule or scalability-rule violation below, a missing test for a P0/P1 requirement, a unit test
  or a test double of our own code, a requirement without evidence, any error
  from a linter or static analyser, a weakened tool config or a new suppression, or a
  DRY/KISS violation in business logic (domain, application, reducers, sagas).
- **medium**: a maintainability problem, a DRY/KISS violation outside business logic, or a
  missing test for a P2 requirement.
- **low**: style and naming.

## Routing

Routing is in the orchestrator code, not in the agents.

| Gate that FAILs | Re-runs |
|---|---|
| BE review | BE → BE review, then the pipeline continues |
| FE review | FE → FE review, then the pipeline continues |
| security, quality gate, verify (`responsible: be`) | BE → BE review → security → quality gate → verify |
| security, quality gate, verify (`responsible: fe`) | FE → FE review → security → quality gate → verify |
| security, quality gate, verify (`responsible: both`) | BE → BE review → FE → FE review → security → quality gate → verify |

- **Fix iterations**: one iteration is each gate FAIL that sends work back to an
  implementer. After 5, the pipeline halts.
- **BLOCKED with `escalate_to: researcher | planner | architect`**: that stage re-runs
  with the question as input, and every later stage re-runs after it. This is limited
  to 2 automatic escalations.
- **BLOCKED with `escalate_to: human`**: the orchestrator writes `questions.md` and stops
  until a human answers.

## Standards

All agents follow:

- SOLID
- OWASP security practices
- a hexagonal (ports & adapters) backend with Domain-Driven Design
- WCAG 2.1 AA accessibility in the frontend
- frontend in TypeScript (strict): no `.js`/`.jsx` source files, no `any`, no non-null
  assertions or unchecked casts to silence the compiler
- frontend styles in Sass (SCSS), compiled and bundled by Vite for the smallest production
  CSS: no plain `.css` source files; shared SCSS (tokens, mixins, breakpoints) through `@use`
- clean code: DRY, KISS (and YAGNI), small single-purpose units, intention-revealing
  names, explicit types, no dead code
- backend: PSR-4 autoloading (`App\` → `backend/src/`, `App\Tests\` → `backend/tests/`:
  one class per file, the file named after the class, the directory path matching the
  namespace) and PSR-12 / PER-CS coding style (PSR-1 naming: `PascalCase` classes,
  `camelCase` methods and properties, `UPPER_SNAKE_CASE` constants)
- frontend, the equivalents: ES modules only, one component or module per file named after
  its main export (`PascalCase.tsx` for components, `camelCase.ts` for actions, reducers, sagas and
  services, `kebab-case` folders, JSX only in `.tsx`), imports first and ordered; Prettier
  formatting and ESLint naming rules (`camelCase` identifiers, `PascalCase` components,
  `use*` hooks, components as function declarations)
- backend structure: one folder per bounded context in `src/<Context>/`, each with
  `Domain/`, `Application/`, `Infrastructure/` and an optional `Contract/` (its public API);
  contexts use each other only through a `Contract/` or integration events, plus the
  `Shared/` kernel, which holds no business rules
- backend API: REST under `/api`: resources named by plural nouns, HTTP methods for the
  action, standard status codes, JSON bodies; every endpoint is described in an OpenAPI 3.1
  spec generated from the code, and an integration test proves the spec matches the API;
  Swagger UI and the spec are served in the dev environment only
- frontend structure: one folder per business module in `src/features/<module>/`:
  `index.ts` (public API), `types.ts`, `api.ts`, `components/` and `redux/` with
  `actions.ts`, `reducer.ts`, `sagas.ts` and `selectors.ts` (end-to-end tests in `e2e/`);
  Redux Toolkit for the store, actions and reducers, redux-saga (typed-redux-saga) for every
  side effect; inside a module dependencies point `components → redux → api.ts → types.ts`;
  across the app they point `app → features → shared`; modules use each other only through
  `@/features/<module>`
- both: `.editorconfig` (UTF-8, LF, 4-space indent, final newline)

Violations are findings at the severity above.

## Static analysis and linters

Every implementer runs these before finishing; reviewers, the quality gate and the verifier
run them again. Each must report zero errors (ESLint: zero warnings too).

| Side | One command | Tools (config file) |
|---|---|---|
| backend | `docker compose run --rm backend composer qa` | PSR-4 check (`composer dump-autoload --strict-psr`), PHP-CS-Fixer with PSR-12, PER-CS and Symfony rules (`.php-cs-fixer.dist.php`), PHPStan level max + strict, Symfony, Doctrine and PHPUnit rules (`phpstan.dist.neon`), PHPMD (`phpmd.xml`), Deptrac layer rules (`deptrac.yaml`) and bounded-context rules (`deptrac.contexts.yaml`), phpcpd, PHPUnit: architecture and integration tests (needs `mysql-test`, started automatically) |
| frontend | `docker compose run --rm frontend npm run qa` | Prettier (`.prettierrc.json`), ESLint with React, Hooks, jsx-a11y strict, SonarJS, import-x (module rules) and check-file (file and folder naming) (`eslint.config.js`), TypeScript strict (`tsconfig.json`), typescript-eslint strict type-checked, jscpd (`.jscpd.json`) |

- Fix the code, never the tool: do not change these configs or scripts to make a change
  pass, and do not add suppressions (`@phpstan-ignore`, baselines, `@SuppressWarnings`,
  `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `jscpd:ignore`). A rule that is
  wrong for a case goes to a human (`escalate_to: human`).
- Limits the tools enforce (KISS): cyclomatic complexity ≤ 8; backend methods ≤ 40 lines
  and ≤ 5 parameters; frontend functions ≤ 60 lines, ≤ 4 parameters, cognitive
  complexity ≤ 10, files ≤ 300 lines. Copy-paste detection (DRY) allows no clones of
  5+ lines.
- Implementers report each tool's result in the `## Static analysis` section of
  `be-changes.md` / `fe-changes.md`.

## Verification: tests and evidence

Everything we build is proven empirically, against the running application. There are no unit
tests and no test doubles of our own code.

| Side | Tests | Command |
|---|---|---|
| backend | Integration tests in `backend/tests/Integration/` (extend `ApiTestCase`): the real kernel, HTTP stack, security, console and the MySQL test database, each test rolled back. Architecture tests in `backend/tests/Architecture/`. | `docker compose run --rm backend composer test` |
| frontend | End-to-end tests in `frontend/e2e/<module>.spec.ts` (Playwright, Chromium): a real browser against the real app, API and an in-memory MySQL (`docker-compose.e2e.yml`); WCAG 2.1 AA checked with axe. | `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then `docker compose -f docker-compose.e2e.yml down -v` |

- Tests drive the application from the outside (HTTP, console, the browser) and assert what a
  client or user observes: status, body, headers, cookies, later responses, the page, logs.
- An external service (OCR, AI provider, storage) may be faked only at its network boundary.
- Enforced: `tests/Architecture/TestStrategyTest` (backend: only Architecture/ and Integration/,
  no `createMock`/`createStub`/`getMockBuilder`/`prophesize`), ESLint (no `*.test.*`/`*.spec.*`
  in `frontend/src`), the orchestrator (matrix test types).
- Every requirement has a row in `correctness-matrix.md` with test type `integration`, `e2e`,
  `architecture` or `static` and a criterion you can observe. The orchestrator rejects any other
  test type.
- The verifier runs every suite, then a production smoke test (`docker-compose.smoke.yml`: the
  production images and compose file with throwaway secrets, checked over HTTP by
  `smoke/prod-smoke.sh`), and keeps the evidence in `docs/features/<feature>/evidence/`
  (backend JUnit XML; the Playwright HTML report, JUnit XML and a screenshot of every test;
  `prod-smoke.txt`). Its
  `## Evidence` section has a PASS line per matrix ID linking that evidence; the orchestrator
  rejects a PASS verification without it or without a passed `prod-smoke.txt`.

## Advanced rules

- No N+1 queries (eager loading or batching).
- Pagination on list endpoints.
- Transaction boundaries on multi-step writes.
- Schema changes only through reviewed, reversible Doctrine migrations that keep existing data.
- Idempotent mutations.
- Authentication by the JWT in an HttpOnly, Secure, SameSite=Strict cookie (`__Host-jwt`);
  no token in JavaScript, response bodies, headers or URLs; no state change on `GET`.
- Structured errors with correct status codes.
- Structured logging without PII or secrets.
- Domain invariants enforced in the domain layer.
- Frontend: loading, error and empty states; pagination or virtualization; debounced and
  cancelled inputs.

## Scalability and performance

Every architecture is designed for heavy traffic from the start: of the designs that meet the
requirements, choose the one that scales out and does the least work per request, and justify
it in an ADR. Unless the research sets other targets as NFRs, design for:

- **Load**: 100 000 active users, 1 000 API requests/s at peak, bursts of 100+ concurrent
  uploads per user, and data that grows without bound (millions of rows per table).
- **Latency budgets** (server time at p95, at peak load): reads ≤ 200 ms, writes ≤ 300 ms;
  anything slower runs asynchronously.

Rules:

- **Stateless app tier**: any number of backend and worker replicas behind the proxy; no
  local disk, memory or session state that another replica would need. Files go through a
  storage port to one shared location: the host folder mounted at `/app/var/documents`
  (`DOCUMENTS_DIR`, on the Mac by default `./storage/documents`), the same for every replica
  and worker; never a container's own filesystem. The port keeps the adapter replaceable
  (e.g. by S3) without changing the domain.
- **Async heavy work**: uploads processing, OCR, AI calls, reports, e-mails and other slow or
  retryable work go through a queue (Symfony Messenger) with idempotent handlers, retries and
  a failure transport; the request only validates, records and enqueues.
- **Large payloads are streamed**, never buffered whole in PHP memory: uploads streamed to the
  storage folder, downloads served by nginx from that folder (`X-Accel-Redirect` to an
  `internal` location, after the backend checks access) or streamed.
- **Every query path is indexed**: each `WHERE`, `JOIN` and `ORDER BY` of a list or lookup is
  served by an index named in the architecture; no full scans, no `OFFSET` deep pagination on
  growing tables: use keyset (cursor) pagination with a bounded page size.
- **Bounded work per request**: a constant number of queries per request regardless of data
  size (no N+1), bounded request and response sizes, batch writes, no unbounded loops over
  user data in a request.
- **Cache what is safe to cache**: immutable or rarely changing data and static assets
  (HTTP caching headers, hashed asset names); a cache never serves one user's data to another.
- **Protect shared resources**: rate limits per user and IP on expensive and public
  endpoints, timeouts and limits on every outbound call, connection reuse.
- **Prove it where it is observable**: integration tests assert that list endpoints keep a
  constant query count as data grows and that their queries use an index (`EXPLAIN`).

## Context handoff

A session hands off when it reaches **50% of its context window**, an implementation session
(`be-implementer`, `fe-implementer`) at **70%**, because it must read every design artifact
before it starts. Measure the threshold as context used; change it with `AISPENSE_HANDOFF_AT`
and `AISPENSE_HANDOFF_AT_IMPL`.

- **Automatic under the orchestrator.** It measures usage after every model response, sends
  `CONTEXT HANDOFF REQUIRED` with a file path, blocks other tools until the handoff is
  written, then starts a fresh session of the same agent that reads the handoff first.
- **Manual runs.** Follow `.claude/skills/handoff/SKILL.md` yourself.

Handoffs are numbered: `docs/features/<feature>/handoffs/HANDOFF-<feature>-<agent>-NN.md`.

## Commit conventions

The orchestrator commits with `--commit` on a `feature/<feature>` branch. When committing
by hand, use Conventional Commits: `<type>(<scope>): <description>`, for example
`feat(expense-report): implement backend` or `fix(auth): fix email validation`.
