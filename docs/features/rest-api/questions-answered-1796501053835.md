# Questions — rest-api

- Stage: research (researcher)
- Asked: 2026-12-05T20:03:02.275Z
- Context: docs/features/rest-api/research.md

## Question

The task requires changing smoke/prod-smoke.sh, but no pipeline role may write smoke/ and the orchestrator does not commit it. Who updates it: (a) a human, or (b) should smoke/ be added to the be-implementer write scope, the orchestrator commit paths and AGENTS.md? See Open questions, OQ-1.

## Answers

<!-- Write your answers below, then run: npm run feature -- rest-api --resume -->

(b). The be-implementer's write scope now includes `smoke/` and `docker-compose.e2e.yml`, the orchestrator commits both, AGENTS.md says so, and the backend reviewer reviews them (commit "feat(orchestrator): let the backend implementer keep the API checks in step"). So the BE stage updates `smoke/prod-smoke.sh` (new endpoints, and 404 checks for the docs and spec paths in production) and the backend healthcheck in `docker-compose.e2e.yml`. Resolve OQ-1 in research.md and continue.
