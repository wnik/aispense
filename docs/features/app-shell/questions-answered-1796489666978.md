# Questions — app-shell

- Stage: verify (verifier)
- Asked: 2026-12-05T16:53:37.186Z
- Context: docs/features/app-shell/verification.md

## Question

The verifier session is not permitted to run Docker: every `docker compose run` command (backend PHPUnit, `composer qa`, `npm run qa`, the e2e suite, the production smoke test) was denied by the Claude Code permission mode ("don't ask"). Please allow these commands for the verify stage, for example `Bash(docker compose run:*)`, `Bash(docker compose -f docker-compose.e2e.yml:*)` and `Bash(docker compose --env-file smoke/smoke.env:*)`, then re-run verify.

## Answers

<!-- Write your answers below, then run: npm run feature -- app-shell --resume -->

Docker is allowed: the allowlist already has `docker compose *`. The calls were denied because every part of a compound command must be allowed: `; echo "EXIT=$?"` (echo is not on the list) and `"$PWD/..."` shell variables made them fail. Run each command on its own, with no `;`, `&&`, `|` or `echo`, and mount the docs as `-v ./docs:/docs` (a relative path works with docker compose run). The Bash tool reports a non-zero exit code by itself. Re-run the full verification.
