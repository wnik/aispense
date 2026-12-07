# Questions — document-upload

- Stage: fe (fe-implementer)
- Asked: 2026-12-07T15:10:52.593Z
- Context: docs/features/document-upload/fe-changes.md

## Question

Please delete the unused folder frontend/src/shared/ui/combo-box-field/ (ComboBoxField.tsx, ComboBoxOption.tsx, ComboBoxField.module.scss) as you asked in answer (b); the fe-implementer may not delete files (rm is denied). Nothing imports these files any more. jscpd's only 4 clones are between them and their replacement shared/ui/search-select-field/, so npm run qa passes once they are gone. Everything else is done: all 136 e2e tests pass, and Prettier, ESLint and tsc are clean.

## Answers

<!-- Write your answers below, then run: npm run feature -- document-upload --resume -->

Done: the folder `frontend/src/shared/ui/combo-box-field/` is deleted (nothing referenced it). `docker compose run --rm frontend npm run qa` now exits 0 and jscpd finds 0 clones. Update the `## Static analysis` section of `fe-changes.md` with this result, set the stage to DONE and finish.
