# HANDOFF document-upload — fe-implementer — 08

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Bulk background uploads, Documents page, document detail, category and vendor
pickers; Playwright e2e tests; `npm run qa` green; write `docs/features/document-upload/fe-changes.md`
(frontmatter + Summary, Changed files, Tests, Static analysis, Task coverage).

**Read first**: handoff 07 (complete: sections 3, 5, 7 still apply), handoff 06 sections 3 and 5,
handoff 01 sections 3 and 5. Matrix FE rows: grep `| e2e` in `correctness-matrix.md`. Plan FE
tasks: `plan.md` lines 220-308 (T-27..T-39, T-43).

## 2. Current implementation state

- All `src/` code is written and wired (tsc + eslint + build were clean in session 07).
- **The first e2e runs this session found two blocking bugs**: one fixed (vite proxy), one diagnosed
  and NOT yet fixed (`page.items is not iterable`, section 6).
- Specs present: `e2e/document-helpers.ts`, `uploads.spec.ts`, `documents.spec.ts`,
  NEW `document-details.spec.ts`, NEW `document-extras.spec.ts`. None lint/type-checked yet. None
  passed yet, because of the list bug (the Documents page crashes to a blank page).
- Not done: `bulk-uploads.spec.ts`, `documents-isolated.spec.ts`, `playwright.config.ts` projects,
  `layout.spec.ts` update, a green e2e run, `npm run qa`, fe-changes.md.

## 3. Completed tasks (this session)

- **Fixed sign-in in the e2e/dev stack**: `frontend/vite.config.ts` proxy `changeOrigin: true` →
  `false` (with a comment). Cause: the backend's new `SameOriginRequestSubscriber`
  (backend/src/Shared/Infrastructure/Http/) answers 403 `cross_origin_request` when `Origin` !=
  `getSchemeAndHttpHost()`; changeOrigin rewrote Host to `backend:8000`. Verified with a probe: POST
  /api/sessions 204, dashboard shows. Note for fe-changes.md: the **HTTPS dev stack**
  (`DEV_TLS_DIR`, Origin `https://localhost:5173` vs PHP seeing `http`) would still be refused
  unless the backend trusts X-Forwarded-Proto. That is a backend matter; report it as a known
  limitation or a finding for BE. e2e is plain HTTP and works. Production nginx (fastcgi, Host
  kept, HTTPS param) is unaffected.
- Wrote `e2e/document-details.spec.ts` (8 tests): complete a draft (FR-14, FR-36 choose vendor,
  category "Paliwo, subcategory of Transport", list shows "Paliwo — Transport"); JPY "12.5" rejected
  then "1500" → "1500 JPY", KWD "2.125 KWD" (FR-14); invalid values field by field, focus first
  invalid, values kept, axe (FR-15); edit complete doc prefilled + Kind change "Kind saved." +
  reload (FR-16); vendor debounce: one GET /api/vendors after typing "Lidl", then delayed route →
  stale request aborted (FR-36, NFR-21); new vendor with invalid then valid random NIP (FR-37);
  view (popup) + download bytes equal + httpOnly cookie + no token in URLs + cookie header on
  file requests (FR-22, NFR-6); failed save retry + two Enter presses → one PUT (NFR-21).
  Helpers inside: `validNip()`, `invalidNip()`, `chooseVendor`, `chooseCategory`, `fillDetails`,
  `saveDetails`. Line 32 is > Prettier width (prettier will fix).
- Wrote `e2e/document-extras.spec.ts` (5 tests): extras on a draft + reload (FR-38/39/40/41);
  reversed billing period + bad buyer NIP field errors, then save on complete doc (FR-39/41);
  items add/edit/move by keyboard ("Move item 2 up")/remove, default category description
  "Empty: the document's category (Zakupy spożywcze — Jedzenie)", unit "l" / VAT "5 %", difference
  note "Total minus items: 15.50 PLN" (FR-31/32/46); discount and line total above product → field
  errors, printed total 8.99 saves, note 11.01 (FR-46/32); VAT lines add/edit/remove/persist (FR-42).
  Assumptions to verify on run: `toHaveAccessibleDescription` text of the item category combobox;
  the billing-period error lands on "Billing period from/to" (`billingPeriod.from|to` error keys);
  apiCompleteDocument uses category `groceries` = "Zakupy spożywcze — Jedzenie".

## 4. Changed files

This session: `frontend/vite.config.ts` (proxy changeOrigin false), new
`frontend/e2e/document-details.spec.ts`, new `frontend/e2e/document-extras.spec.ts`.
Earlier sessions: handoff 07 section 4 and handoffs 02-06 section 4.

## 5. Important technical decisions

- All of handoff 07 section 5 still applies (projects plan, isolated + bulk specs, fault injections).
- Debug method that works fast: probe the running e2e stack with an inline script:
  `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e node -e "<playwright script>"`
  (listen to `pageerror`, `console`, `response`). Run a subset of specs without rebuilding:
  `docker compose -f docker-compose.e2e.yml run --rm --no-deps e2e npx playwright test e2e/<spec> --reporter=line`
  (the stack from the first `--build` run is still up; Vite reloads `vite.config.ts` by itself).
  Summarise failures with grep on the output file (`^\s+[0-9]+\) \[chromium\]|Error:|Locator:`).
- Upload rate limit: bucket 200, refill 120/min per user. Keep bulk specs to ~100 + small batches.
- UI facts confirmed in code this session: SelectField is a native `<select>` (use
  `selectOption`); ComboBoxField is a RAC ComboBox with `menuTrigger="focus"`, toggle button
  "Show <label> options", empty text "No category matches." / "No vendor matches."; vendor search
  GET `/api/vendors?q=` (starts-with), debounce 300 ms (takeLatest + delay + callAbortable);
  FormGroup is `role="group"` named by its title; SectionForm is a `<form>` named by its h2;
  FormActions Cancel button "Cancel"; AddressFields labels Street, Postal code, City, "Country code
  (e.g. PL)" in a fieldset with the legend; VatLineFields group "VAT line n", Rate/Net/VAT/Gross,
  remove "Remove VAT line n"; RowActions "Move item n up/down", "Remove item n"; constants:
  LIST_PAGE_SIZE 25, UPLOAD_CONCURRENCY 3, UPLOAD_MAX_ATTEMPTS 5, PANEL_ROW_LIMIT 50,
  DOCUMENTS_REFRESH_THROTTLE_MS 2000, ANNOUNCE_INTERVAL_MS 5000.

## 6. Known bugs

- **BLOCKER, not fixed**: opening Documents crashes the app: `TypeError: page.items is not
  iterable` in `withPage` (`frontend/src/features/documents/redux/reducer.ts:72`, called from the
  list-success case ~line 104 of the built module). `fetchDocuments` in
  `frontend/src/features/documents/api.ts:22-33` returns `res.data` typed `DocumentPageDto`; the
  real GET /api/documents body evidently does not have `items` at the top level (or a different
  action/payload reaches `withPage`). Next step: check the real response shape (probe:
  `page.request.get('/api/documents?limit=2')` after sign-in, print the JSON) and the contract in
  `architecture.md` (Data contracts, GET /api/documents), and the saga that dispatches the list
  success (documents/redux/sagas.ts) — the payload may be wrapped or the saga may pass the wrong
  value. Also double-check `apiDocumentCount` in document-helpers.ts and documents.spec.ts
  `serverDraftCount` / NFR-38 rewrite (`body.items`) against the real shape.
- Unlinted e2e files (handoff 07 section 6 list still applies: import order in uploads.spec.ts,
  `revealEntry` complexity, unused imports such as `trackUploads`).
- `layout.spec.ts` still expects Dashboard only → will fail.

## 7. Next tasks (in order)

1. Fix the `page.items` crash (section 6), then rerun
   `e2e/uploads.spec.ts e2e/documents.spec.ts e2e/document-details.spec.ts e2e/document-extras.spec.ts`
   on the live stack and fix failures until green.
2. Write `e2e/bulk-uploads.spec.ts` and `e2e/documents-isolated.spec.ts` (handoff 07 section 5);
   update `playwright.config.ts` projects (chromium ignores both; `bulk` depends on chromium;
   `isolated` depends on bulk; both `fullyParallel: false`). NFR-37 can be asserted in the bulk
   spec after the 100 uploads (load pages, count `documentList(page).getByRole('row')` bounded).
3. Update `layout.spec.ts` (`expectOnlyDashboardDestination` → Dashboard and Documents, no
   "Insights"); nothing else loosened.
4. `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src e2e >/dev/null; npx tsc -p e2e/tsconfig.json; npx eslint --fix --max-warnings=0 src e2e"` until clean
   (if `sh -c` is denied, run `npm run format`, `npm run lint:fix` separately).
5. Full run: `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then
   `docker compose -f docker-compose.e2e.yml down -v`.
6. `docker compose run --rm frontend npm run qa` until exit 0.
7. Write `docs/features/document-upload/fe-changes.md` (deviations from handoff 07 task 7, plus the
   vite proxy change and the HTTPS-dev Origin limitation from section 3).

## 8. Exact place where work was interrupted

Had just read `documents/redux/reducer.ts` lines 40-114 and the `fetchDocuments` signature in
`documents/api.ts` to fix the `page.items is not iterable` crash. Was about to probe the real
GET /api/documents response shape and compare with architecture.md and documents/redux/sagas.ts.
The e2e stack (`aispense-e2e`) is still running; `bulk-uploads.spec.ts` was being planned (not
created).
