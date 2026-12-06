# aispense — AI Expense

An expense management application. Users scan receipts, invoices and bills, and get
AI-powered visualizations, reports and other insights.

## Quick start

You need only Docker.

```sh
docker compose up --build
```

Open https://localhost:5173. The first start installs dependencies, generates a dev JWT key
pair (`backend/config/jwt/`, gitignored), a self-signed TLS certificate for localhost
(`frontend/.certs/`, gitignored) and applies the database migrations.

The browser warns about the self-signed certificate. To trust it once on macOS:

```sh
sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain frontend/.certs/tls.crt
```

Delete `frontend/.certs/` to get a new certificate on the next start.

There is no sign-up yet. Create a user:

```sh
printf '%s\n' 'your-password' | docker compose run --rm -T backend bin/console app:users:create you@example.com
```

| Service | URL |
|---|---|
| Frontend (Vite, `/api` proxied to the backend) | https://localhost:5173 |
| Backend (Symfony) | http://localhost:8000 |
| MySQL (`aispense` / `aispense`) | localhost:3306 |

## Architecture

![Architecture diagram](docs/architecture.svg)

React 19 + Redux Toolkit + redux-saga (TypeScript) in `frontend/`; PHP 8.5 + Symfony 7 +
Doctrine + MySQL 8.4 in `backend/`, hexagonal with one folder per bounded context. The
JWT lives only in an HttpOnly `__Host-jwt` cookie. Rules and standards: `AGENTS.md`.

The diagram is generated from the Mermaid source below, which the architect agent updates
in every feature. After editing it by hand (only between the markers), run
`npm run diagram` in `orchestrator/`.

<details>
<summary>Mermaid source</summary>

<!-- architecture-diagram:start -->
```mermaid
flowchart TB
    user(["User (browser)"])
    developer(["Developer (browser, dev only): Swagger UI"])

    subgraph FE["Frontend: React SPA"]
        app["src/app: router, route guards, app layout with upload panel slot, navigation, dashboard, Documents and not-found pages"]
        users["src/features/users: sign-in page, session check, user menu, sign-out"]
        uploads["src/features/uploads: background upload queue, retries, progress panel"]
        documentsfe["src/features/documents: Documents page, status, drafts filter, details/items forms"]
        pickers["src/features/categories + vendors: two-level category picker, vendor search"]
        sharedfe["src/shared: design system (SCSS tokens as CSS custom properties, light/dark themes, CSS Modules, React Aria components), API client"]
    end

    proxy["nginx (prod) / Vite proxy (dev): TLS, /api, 11 MB uploads, X-Accel-Redirect /_documents"]

    subgraph BE["Backend: Symfony REST API under /api"]
        identity["Identity: users, sessions (/api/sessions), current user (/api/users/me), __Host-jwt cookie auth, OpenAPI descriptions of its endpoints"]
        identityContract["Identity Contract: CurrentUser"]
        document["Document: documents with status, vendors, two-level categories, items, VAT lines; storage port"]
        documentContract["Document Contract: ExpenseQuery (complete documents, sums by category)"]
        shared["Shared kernel: JSON errors, OpenAPI 3.1 document from code attributes, Swagger UI and spec at /api/docs (dev only)"]
    end

    db[("MySQL: users, documents, vendors, categories (two levels), items, VAT lines, rate limits")]
    files[("Shared documents folder /app/var/documents")]

    user --> app
    app -->|"public API (index.ts)"| users
    app -->|"public API (index.ts)"| uploads
    app -->|"public API (index.ts)"| documentsfe
    uploads -->|"public API (index.ts)"| documentsfe
    documentsfe -->|"public API (index.ts)"| pickers
    app --> sharedfe
    users --> sharedfe
    uploads --> sharedfe
    documentsfe --> sharedfe
    pickers --> sharedfe
    sharedfe -->|"HTTPS /api + __Host-jwt cookie"| proxy
    developer -->|"HTTPS /api/docs (dev only)"| proxy
    proxy -->|"FastCGI (prod) / HTTP (dev)"| BE
    proxy -->|"internal location reads (read-only)"| files
    identity -.->|"implements"| identityContract
    identity -->|"error schema, OpenAPI attributes"| shared
    identity --> db
    document -->|"Contract"| identityContract
    document -.->|"implements"| documentContract
    document -->|"error schema, OpenAPI attributes, Doctrine types"| shared
    document --> db
    document -->|"filesystem adapter writes"| files
```
<!-- architecture-diagram:end -->

</details>

## Everyday commands

```sh
# Backend: lint + static analysis + tests / tests only
docker compose run --rm backend composer qa
docker compose run --rm backend composer test

# Frontend: format + lint + type check + copy-paste check
docker compose run --rm frontend npm run qa

# End-to-end tests (Playwright + axe), report in frontend/e2e-report/
docker compose -f docker-compose.e2e.yml run --rm --build e2e
docker compose -f docker-compose.e2e.yml down -v

# Production smoke test (production images, throwaway secrets)
docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml run --rm --build smoke
docker compose --env-file smoke/smoke.env -f docker-compose.prod.yml -f docker-compose.smoke.yml down -v

# Database migration after changing an entity (review it before committing)
docker compose run --rm backend bin/console doctrine:migrations:diff
```

There are no unit tests: everything is tested against the running application. All
commands must pass with zero errors, and their configs must not be weakened. Details in
`AGENTS.md`.

## Production

```sh
# Once: generate the two secrets into .env (gitignored; keep it, the database needs the same password)
printf 'APP_SECRET=%s\nMYSQL_PASSWORD=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" > .env

docker compose -f docker-compose.prod.yml up --build -d
```

The app is at https://localhost (http://localhost redirects there): nginx serves the
frontend over HTTPS and passes `/api` to PHP-FPM. The first start generates the JWT key pair
(in the `jwt_keys` volume) and a self-signed certificate for localhost (in the `tls_certs`
volume), and every start applies pending migrations before the backend starts. On a real
host, put the CA-issued certificate in the `tls_certs` volume (mounted at
`/etc/nginx/certs`) as `tls.crt` (full chain) and `tls.key`; nothing is generated then.
Create a user like in the quick start, with `-f docker-compose.prod.yml` and `php bin/console`.

## Building features with agents

An orchestrator runs a pipeline of Claude agents for every feature:

```
research → [your approval] → plan → matrix → architecture → [your approval] → BE → BE review → FE → FE review
        → security review → quality gate → verify → docs
```

```sh
cd orchestrator && npm install     # needs Node.js 22.18+

npm run feature -- expense-report --task "Monthly expense report exportable as CSV"
npm run feature -- expense-report --resume --approve    # after reviewing research.md, then architecture.md
npm run feature -- expense-report --status
```

The agents run through the Claude Agent SDK, which uses Claude Code's own sign-in: if you
are signed in to Claude Code (CLI or IDE extension), the runs use your Claude subscription
and its usage limits, with no API key. To use the Anthropic API instead, set
`ANTHROPIC_API_KEY`. On a subscription the cost the orchestrator reports (and `--max-cost`)
is an API-price estimate, not a charge; if a usage limit stops a run, `--resume` it later.

Each run stops with an exit code:

- `0`: done.
- `1`: halted. Read `docs/features/<feature>/progress.md`, fix the cause, then `--resume`
  (add `--reset-limits` if a limit stopped it: it resets the fix iterations, the escalations and
  the handoff count of the stage that stopped).
- `2`: waiting for you. Approve with `--resume --approve` (or ask for changes with
  `--resume --revise "..."`), or answer `questions.md` and
  `--resume`.

| Option | Meaning |
|---|---|
| `--auto` | Do not stop for the approvals (requirements and architecture) |
| `--revise "<changes>"` | With `--resume` at an approval: send that stage (research or architecture) back with these changes; it stops for approval again |
| `--revise "<changes>" --from <stage>` | With `--resume` at any point before the feature is done: change the requirements or the design and restart at `research`, `plan`, `matrix` or `architecture`; every later stage reruns and it stops for approval again |
| `--commit` | Commit each approved stage on `feature/<feature>` |
| `--max-cost <usd>` | Stop when the total cost reaches this amount |
| `--model <id>` / `AISPENSE_MODEL` | Overrides the `model:` of every agent (by default each agent uses the model in its frontmatter) |
| `--repo-context "<text>"` | Extra context for every agent |
| `AISPENSE_HANDOFF_AT` (50) | Context used (%) that triggers a handoff to a fresh session |
| `AISPENSE_HANDOFF_AT_IMPL` (70) | The same for the implementation stages (`be`, `fe`), which read every design artifact first |

Everything is in `docs/features/<feature>/`: artifacts, `state.json`, `progress.md` and
handoffs. A stage may hand off up to 6 times (20 for `be` and `fe`). Gates that fail send
the work back to the implementer (up to 5 times), and
agents are confined to their own folders by hooks. The pipeline rules are in `AGENTS.md`,
the agents in `.claude/agents/`, and the orchestrator in `orchestrator/src/`
(`npm run typecheck && npm test`).
