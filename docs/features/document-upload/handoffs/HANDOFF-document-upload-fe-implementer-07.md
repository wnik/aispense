# HANDOFF document-upload — fe-implementer — 07

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Bulk background uploads, Documents page, document detail, category and vendor
pickers; Playwright e2e tests; `npm run qa` green; write `docs/features/document-upload/fe-changes.md`
(frontmatter + Summary, Changed files, Tests, Static analysis, Task coverage).

**Read first**: handoff 06 sections 3, 5 (uploads module, store serialisable-check decision),
handoff 01 sections 3 and 5 (API facts, e2e fault-injection plan), handoff 02 section 5.
Matrix FE rows: grep `| e2e` in `correctness-matrix.md`. Plan FE tasks: `plan.md` lines 220-308
(T-27..T-39, T-43).

## 2. Current implementation state

- All `src/` code is written, wired and **tsc + eslint + vite build clean** (verified this session,
  after the app wiring).
- e2e: `e2e/document-helpers.ts`, `e2e/uploads.spec.ts`, `e2e/documents.spec.ts` written but
  **never run, never linted/type-checked**. Remaining specs not written yet (see section 7).
- Not done: remaining specs, `layout.spec.ts` update, `playwright.config.ts` projects, e2e run,
  `npm run qa`, fe-changes.md.

## 3. Completed tasks

- Deleted unused `selectHasUploads` (uploads/redux/selectors.ts).
- `UploadPanel.tsx` was 64 lines → extracted new `uploads/components/UploadPanelList.tsx`
  (props readonly id, rows, hiddenCount, onRetry; RAC GridList "Files in this upload" + "n more files").
- App wiring: `app/store.ts` (reducers users, categories, vendors, documents, uploads;
  `serializableCheck: { ignoredActions: [filesSelected.type] }` with a comment), `app/rootSaga.ts`
  (all 5 sagas), new `app/pages/DocumentsPage.tsx` (`<Page title="Documents"><DocumentsView
  uploadArea={<UploadDropZone />} /></Page>`), new `app/pages/DocumentPage.tsx` (useParams id, NotFoundPage
  if undefined, `<Page title="Document"><DocumentDetail id={id} /></Page>`), `app/navigation/appPages.ts`
  (Documents entry, lucide `FileText`, `DOCUMENTS_PATH`), `app/routing/AppRoutes.tsx` (route
  `${DOCUMENTS_PATH}/:id` inside AppLayout), `app/layout/AppLayout.tsx` (`status={<UploadPanel />}`).
- `e2e/document-helpers.ts`: PNG/JPEG/PDF buffers, `uniqueName`, `pngFile/jpegFile/pdfFile`,
  `pngOfSize(bytes)`, `textNamedPng`, `manyPngs(count,prefix)`, 429-retrying `apiUpload(page,file,kind)`
  (page.request, Idempotency-Key, expects 201), `apiCreateVendor`, `apiSystemCategoryId(page,'groceries'|'fuel')`,
  `apiComplete`, `apiCompleteDocument`, `apiDocumentCount(page,fileName)`, `mainNavigationLink`,
  `openDocuments`, `documentList` (grid "Documents"), `entryLink`/`entryRow`, `revealEntry` (scrolls the
  virtualised list / clicks Load more until the entry is in the DOM), `openDocument(page,id)`,
  `uploadPanel` (region "Uploads"), `fileProgress`, `totalProgress` ("All uploads"), `chooseFiles`
  (keyboard Enter on "Choose files" + filechooser), `dropFiles` (synthetic DataTransfer drop on region
  "Upload documents"), `trackUploads` (inFlight/peak/sent).
- `e2e/uploads.spec.ts` (10 tests: FR-1, FR-4, FR-6/FR-3/FR-2 client, 10 MB limit file, 413/422 not
  retried (NFR-13), network error+500+429 retried same key with growing delay (FR-9), dropped answer →
  one document (FR-12), 5 attempts → Failed + Retry (FR-9), panel across pages/keyboard/axe/Hide files/
  Dismiss finished (FR-10), drop queues (FR-5 small)).
- `e2e/documents.spec.ts` (nav current desktop + mobile, entries newest first + facts per status incl.
  "Paliwo — Transport" (FR-17/18), keyboard open, drafts filter (FR-19), count follows server, loading,
  error + Try again (FR-20), filter switch cancels running list request (NFR-21), unknown status →
  "Processing" via rewritten real list response (NFR-38, state as limitation)). `LIST_ROUTE` is a URL
  predicate `url.pathname === '/api/documents'`.

## 4. Changed files

This session: frontend/src/features/uploads/redux/selectors.ts, uploads/components/UploadPanel.tsx,
new uploads/components/UploadPanelList.tsx; frontend/src/app/{store.ts, rootSaga.ts,
navigation/appPages.ts, routing/AppRoutes.tsx, layout/AppLayout.tsx}; new app/pages/{DocumentsPage,
DocumentPage}.tsx; new frontend/e2e/{document-helpers.ts, uploads.spec.ts, documents.spec.ts}.
Earlier sessions: handoffs 02-06 section 4 (shared/ui/*, shared/api/*, shared/lib/*, features/
{categories,vendors,documents,uploads}/**, users/redux/sagas.ts, nginx.conf).

## 5. Important technical decisions

- e2e isolation: one shared user, parallel tests. Each test uses unique file/vendor/category names and
  finds its entries with `revealEntry`. Plan for `playwright.config.ts` (allowed to change; not a
  forbidden config): projects `chromium` (testIgnore bulk-uploads and documents-isolated specs),
  `bulk` (testMatch `bulk-uploads.spec.ts`, `dependencies: ['chromium']`, `fullyParallel: false`),
  `isolated` (testMatch `documents-isolated.spec.ts`, `dependencies: ['bulk']`, `fullyParallel: false`).
- `documents-isolated.spec.ts` (runs alone at the end): delete all the user's documents via API
  (paginate GET /api/documents?limit=100, DELETE each) → real empty state "No documents yet" + axe;
  upload+complete one → drafts filter shows "No documents need details"; upload 26 → Load more by
  keyboard keeps focus on the button, then "All documents are shown." gets focus (FR-17, FR-20);
  delete via dialog (cancel changes nothing; confirm → back on list, live region "<file> was deleted.").
- `bulk-uploads.spec.ts`: drop 100 (`manyPngs`) with Documents page open → total "100 of 100 uploaded",
  `trackUploads().peak() <= 3` (FR-7, NFR-12), interaction during upload (navigate Dashboard and back) is
  quick (NFR-22), panel rows ≤ 50 + "50 more files"-style text, list GET requests far below 100 (FR-21),
  rows in DOM bounded after loading pages (NFR-37); picker 100 via keyboard → total 100 then reload →
  done files remain, no more uploads after reload (FR-5, FR-11); sign-out mid-batch → no POST after
  sign-out, panel gone after signing in again (FR-30); forced 401 (fulfill 401 on an upload) stops queue.
  Upload rate limit: bucket 200, refill 120/min per user; catalog create 60/min.
- Remaining fault-injection: only where the stack cannot produce the fault (state it in fe-changes.md):
  FR-9 timeout (120 s client timeout) not exercised — same code path as a network error; nginx 413
  simulated by fulfilling 413 (e2e stack uses Vite dev, not nginx).
- UI facts for the detail specs: detail page h1 "Document", h2 = file name; links "View file (opens in
  a new tab)", "Download file"; select "Kind" ("Kind saved."); form "Expense details": "Total amount",
  select "Currency", "Expense date" (type date), combobox "Vendor" (+ button "New vendor" → group "New
  vendor": "Vendor name", "Tax ID (NIP)", "Save vendor"), combobox "Category" (options named
  "Paliwo, subcategory of Transport" / "Transport, main category"; text "Paliwo — Transport"; button
  "Add category" → group "New category": "Category name", select "Parent category" ("None: top-level
  category"), "Save category"); submit "Save details", announces "Details saved."; error alert "Some
  values need your attention. See the marked fields."; first invalid field gets focus.
  `<details>` summary "More details (optional)" → form "More details": "Document number", "Issue date",
  "Sale date", "Payment due date", "Billing period from", "Billing period to", select "Payment method"
  ("Not set", Cash, Card, ...), address group "Place of purchase", group "Buyer (invoices)" ("Buyer name",
  "Buyer tax ID"), submit "Save more details" ("More details saved.").
  Form "Items and VAT": groups "Item n" (Description, Quantity, Unit (None, szt. ...), Unit price,
  Discount, Line total, VAT rate (Not set ...), "Item category" combobox with description "Empty: the
  document's category (...)"), buttons "Move item n up/down", "Remove item n", "Add item", "Add VAT line"
  (VAT fields Rate, Net, VAT, Gross), note "Total minus items: x PLN. ..." , submit "Save items"
  ("Items saved."). Delete: button "Delete document" → alertdialog "Delete this document?", "Delete" /
  cancel button, then navigates to /documents.

## 6. Known bugs

- New e2e files are unlinted/unchecked: expect prettier fixes, maybe import-order (`apiDocumentCount`,
  `mainNavigationLink` are out of alphabetical order in uploads.spec.ts imports), `complexity`/
  `cognitive-complexity` in `revealEntry`, unused imports (`heading` in documents.spec, `trackUploads`
  not yet used). Possible assumptions to verify on the first run: `page.request` sends the `__Host-jwt`
  cookie on http://localhost; JPEG base64 accepted by the backend signature check; `requestfailed` fires
  for the aborted list request; RAC Switch role "switch" with the label as name.
- `layout.spec.ts` still asserts Dashboard only (lines 29-34, tests at 56 and 154) → will fail.

## 7. Next tasks (in order)

1. Write `e2e/document-details.spec.ts` (FR-14 incl. JPY 0 / KWD 3 digits, FR-15, FR-16, FR-35, FR-36
   (count GET /api/vendors after typing: one request after debounce, earlier ones aborted), FR-37, FR-47
   (picker keyboard, filter, empty result "No category matches.", error state via aborted
   GET /api/categories, 320 px no horizontal scroll), FR-22 + NFR-6 (download bytes equal upload via
   `page.waitForEvent('download')`; cookie httpOnly via `context.cookies()`; `document.cookie` lacks it;
   URLs have no token), NFR-21 double submit (two clicks → one PUT)), and `e2e/document-extras.spec.ts`
   (FR-38..42, FR-31/32/46: items add/edit/move by keyboard/remove, difference note, discount > product
   field error, VAT lines persist after reload).
2. Write `e2e/bulk-uploads.spec.ts` and `e2e/documents-isolated.spec.ts` (section 5); update
   `playwright.config.ts` projects (section 5).
3. Update `layout.spec.ts`: `expectOnlyDashboardDestination` → expect 2 links Dashboard and Documents,
   no "Insights" link; rename test titles accordingly. Nothing else loosened.
4. `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src e2e >/dev/null; npx tsc -p e2e/tsconfig.json; npx eslint --fix --max-warnings=0 src e2e"` until clean.
5. Run `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, fix, then
   `docker compose -f docker-compose.e2e.yml down -v`.
6. `docker compose run --rm frontend npm run qa` until exit 0 (jscpd covers `src e2e`).
7. Write `docs/features/document-upload/fe-changes.md` (deviations: fileRegistry/fileCheck in
   uploads/api.ts, categoryLabels in categories/types.ts, store serialisable-check ignore of
   filesSelected, no shared virtual-list, fault injections and the NFR-38 rewrite as limitations).

## 8. Exact place where work was interrupted

Had just read `AddCategoryForm.tsx` and `CategoryOptions.tsx` to write
`e2e/document-details.spec.ts` (not created yet). Next: create that file (task 7.1).
