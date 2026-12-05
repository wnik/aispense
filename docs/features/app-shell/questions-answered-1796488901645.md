# Questions — app-shell

- Stage: fe (fe-implementer)
- Asked: 2026-12-05T16:40:51.810Z
- Context: docs/features/app-shell/fe-changes.md

## Question

Delete the obsolete frontend/src/app/App.tsx and frontend/src/app/styles.css (architecture.md marks both DELETED; the agent's rm is denied in don't-ask mode). Until then npm run qa fails: ESLint 5 errors and tsc 5 errors, all in App.tsx, and styles.css breaks the no-plain-CSS rule. Nothing imports either file. Everything else is done: all 84 e2e tests pass and the other tools report 0 errors.

## Answers

<!-- Write your answers below, then run: npm run feature -- app-shell --resume -->

Done: frontend/src/app/App.tsx and frontend/src/app/styles.css are deleted, as architecture.md specifies (nothing imported them). `npm run qa` now reports 0 errors (Prettier, ESLint, tsc, jscpd). Finish the stage: update fe-changes.md (Changed files, Static analysis) and set status DONE.
