# Questions — document-upload

- Stage: research (researcher)
- Asked: 2026-12-05T21:10:04.600Z
- Context: docs/features/document-upload/research.md

## Question

Document files must live on a Docker volume in dev and prod, but no pipeline role may write docker-compose.yml or docker-compose.prod.yml. Who adds the volume: (a) you, before resuming (state the mount path), or (b) extend the be-implementer write scope, the orchestrator commit paths and AGENTS.md to those two files? See Open questions, OQ-1.

## Answers

<!-- Write your answers below, then run: npm run feature -- document-upload --resume -->

(a). A human added a named volume `documents` mounted at `/app/var/documents` on the `backend` service in both `docker-compose.yml` and `docker-compose.prod.yml` (commit "chore(docker): add a documents volume for uploaded files"). Use that path for the filesystem storage adapter (configure it, do not hard-code it). The compose files stay outside the pipeline's write scope. In prod, php-fpm runs as www-data: the prod stage of `backend/Dockerfile` (in the backend scope) must create `/app/var/documents` owned by www-data so the empty volume inherits that ownership; the production smoke test must prove an upload works. In the e2e stack (no volume) files land in the bind-mounted `backend/var/documents`, which is gitignored. Resolve OQ-1 in research.md and continue.
