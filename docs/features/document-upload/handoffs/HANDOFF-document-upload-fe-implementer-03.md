# HANDOFF document-upload — fe-implementer — 03

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Build bulk background uploads, the Documents page, the document detail (required
details, optional data, items and VAT lines, view/download/delete), the two-level category picker
with "add category", the vendor picker; Playwright e2e tests; `npm run qa` green; write
`docs/features/document-upload/fe-changes.md` (frontmatter + Summary, Changed files, Tests, Static
analysis, Task coverage).

**Read first**: handoff 01 sections 3 and 5 (facts about architecture and the frontend, decisions)
and handoff 02 section 5 (decisions). Architecture FE design: `architecture.md` lines 257-449;
contracts lines 450-540. Plan FE tasks: `plan.md` lines 220-308. Matrix FE rows: grep `| e2e` in
`correctness-matrix.md` (FR-1..FR-47, NFR-6, 12, 13, 20, 21, 22, 26, 37, 38).

## 2. Current implementation state

Shared UI complete. `features/categories` and `features/vendors` complete (not yet linted clean).
`features/documents/types.ts` written; the rest of documents, all of uploads, app wiring, e2e tests
and fe-changes.md are not written. A lint/tsc run was in progress (output file not read; see 6).

## 3. Completed tasks

- Handoff 02 step 1 (shared UI) finished:
  - `Button.tsx`: `accessibleName?` → `aria-label`. `AppShell.tsx`: optional `status` slot rendered
    after `</main>` in `<div class=status>`; `AppShell.module.scss` grid areas incl. `status`,
    `.status` sticky bottom.
  - New: `shared/ui/field-messages/FieldMessages.tsx` (+scss; description + RAC FieldError), used by
    TextField and ComboBoxField (their own description/error classes removed).
  - `TextField` now uses FieldMessages (complexity fix).
  - `ComboBoxField`: deprecated `selectedKey/onSelectionChange` on RAC replaced by `value`/`onChange`;
    props now `search?: { inputValue, onInputChange }` (when given: controlled input and
    `defaultFilter: () => true`, i.e. server search; omitted: uncontrolled, in-memory contains
    filter), `selectedKey`, `onSelectionChange`, `children`, `emptyText`, `description?: string | undefined`,
    `errorMessage?`, `isRequired?`.
  - `ToggleSwitch`: rewritten as native `<label><input type="checkbox" role="switch">` (RAC `Switch`
    is deprecated); scss uses `.input` visually hidden + `:checked + .track`.
  - `apiFailure.ts`: `isAxiosError<unknown>(error)` (fixes no-unsafe-assignment).
  - New: `status-badge/StatusBadge.tsx` (`label`, `tone: 'attention'|'done'|'neutral'`, lucide icon +
    text; exports `StatusTone`), `live-region/LiveRegion.tsx` (`message`, visually hidden
    `role="status"`), `progress-bar/ProgressBar.tsx` (`label`, `percent`, `valueText`; RAC ProgressBar),
    `file-drop-zone/FileDropZone.tsx` (`title`, `hint`, `acceptedTypes`, `onFiles(File[])`,
    `children?`; `<section aria-labelledby>` + native dragover/drop + RAC `FileTrigger allowsMultiple`
    wrapping `Button` "Choose files"), `form/useFocusFirstInvalid.ts`
    (`useFocusFirstInvalid<T extends HTMLElement>(fieldErrors) → RefObject<T|null>`, focuses first
    `[aria-invalid="true"]`), `form-group/FormGroup.tsx` (`title`, `children`, `actions?`, `ref?`;
    `div role=group aria-labelledby` + h3), `api/callAbortable.ts`
    (`function* callAbortable<T>(request: (signal) => Promise<T>): SagaIterator<T>`, aborts in
    `finally` when cancelled).
- `features/categories/`: `types.ts` (CategoryDto, CategoryRef, CategoryListDto, NewCategory,
  CategoryNode, RequestStatus, CategoriesState {ids, byId, status, error, create {status,
  fieldErrors, error, createdId}}, CategoriesRootState, `SYSTEM_CATEGORY_LABELS` (56 names verified
  against `backend/migrations/Version20261206164545.php`), `categoryLabel(name, system)`,
  `categoryRefLabel(ref)` → "Paliwo — Transport"); `api.ts` (fetchCategories(signal), createCategory);
  `redux/actions.ts` (categoriesRequested/Loaded/Failed, categoryCreateRequested/Created/Rejected/
  Failed/Reset); `reducer.ts` (resets on `sessionEnded`, upsert on create); `selectors.ts`
  (selectCategories, selectCategoryCreate, selectCategoryTree, selectTopLevelCategories);
  `sagas.ts` (takeLeading load-once, takeLeading create; 422 → field errors; 404 → parentId error +
  reload); `components/CategoryPicker.tsx` (props label, value, onChange, errorMessage?, description?,
  isRequired?, allowsCreate?; dispatches categoriesRequested on mount; error Alert with "Try again";
  "Add category" ghost button reveals AddCategoryForm), `CategoryOptions.tsx` (sections per
  top-level; option aria-label "X, main category" / "Y, subcategory of X"),
  `AddCategoryForm.tsx` (FormGroup "New category": "Category name", "Parent category" select with
  "None: top-level category", buttons "Save category"/"Cancel"), `CategoryPicker.module.scss`;
  `index.ts` exports CategoryPicker, categoriesReducer, categoriesSaga, categoryRefLabel, types
  CategoriesState, CategoryRef.
- `features/vendors/`: `types.ts` (Address, VendorDto, VendorChoice {id,name}, VendorPageDto,
  NewVendor, VendorsState {query, results, status, error, create {status, fieldErrors, error,
  created}}, VendorsRootState, VENDOR_SEARCH_DEBOUNCE_MS=300, VENDOR_SEARCH_LIMIT=10, EMPTY_ADDRESS);
  `api.ts` (searchVendors(q, signal), createVendor); redux actions (vendorQueryChanged, vendorsFound,
  vendorSearchFailed, vendorCreate*), reducer (resets on sessionEnded), selectors (selectVendors,
  selectVendorCreate), sagas (`takeLatest(vendorQueryChanged)` + `delay(300)` + callAbortable =
  debounced and cancelled; takeLeading create); components `AddressFields.tsx` (fieldset/legend,
  Street, Postal code, City, "Country code (e.g. PL)"; props legend, value, onChange, fieldErrors,
  errorPath → errors `${errorPath}.${key}`), `NewVendorForm.tsx` (FormGroup "New vendor": "Vendor
  name", "Tax ID (NIP)", AddressFields "Registered address" errorPath `address`; "Save vendor"),
  `VendorPicker.tsx` (props value: VendorChoice|null, onChange, errorMessage?; label "Vendor";
  controlled search; options = results plus the current value; "New vendor" button),
  `VendorPicker.module.scss`; `index.ts` exports AddressFields, VendorPicker, vendorsReducer,
  vendorsSaga, EMPTY_ADDRESS, types Address, VendorChoice, VendorsState.
- `features/documents/types.ts`: kinds/status/payment/vat/unit unions; DOCUMENTS_PATH,
  LIST_PAGE_SIZE=25, DEFAULT_CURRENCY, documentPath(id); KIND_LABELS, PAYMENT_METHOD_LABELS,
  VAT_RATE_LABELS, UNIT_LABELS, statusLabel (unknown → "Processing"); DTOs DocumentSummaryDto,
  ItemDto, VatLineDto, BillingPeriod, Buyer, DocumentDto, DocumentPageDto, SummaryDto, CurrencyDto;
  inputs DetailsInput, ExtrasInput, ItemInput, LinesInput; EditorSection; DocumentsState (list
  {status, draftsOnly, ids, byId, nextCursor, moreStatus, error}, summary, detail, editor, deletion
  {status, error, deletedName}, currencies); DocumentsRootState.

## 4. Changed files

Earlier (handoff 02): frontend/nginx.conf; src/shared/api/apiFailure.ts; src/shared/api/failureMessage.ts;
src/shared/lib/decimal.ts; src/features/users/redux/sagas.ts; src/shared/ui/styles/_mixins.scss;
text-field, select-field, combo-box-field (3 tsx + scss), toggle-switch, confirm-dialog, button,
empty-state. This session: Button.tsx, AppShell.tsx + scss, TextField.tsx + scss, ComboBoxField.tsx
+ scss, ToggleSwitch.tsx + scss, apiFailure.ts; new shared: field-messages, status-badge,
live-region, progress-bar, file-drop-zone, form/useFocusFirstInvalid.ts, form-group,
api/callAbortable.ts; new src/features/categories/** and src/features/vendors/** (all files listed
in 3); src/features/documents/types.ts. Prettier `--write src` has been run once.

## 5. Important technical decisions

- Category labels are Polish per architecture; option text for a subcategory "Paliwo — Transport".
  The matrix FR-47 wording "fuel, transport" is met by the accessible name "Paliwo, subcategory of
  Transport"; state this in fe-changes.md.
- Pickers' "add" forms are `FormGroup` divs (not nested `<form>`), submit buttons "Save category" /
  "Save vendor", opener buttons "Add category" / "New vendor".
- Vendor search debounce = `takeLatest` + `delay(300)` + `callAbortable` (cancels the timer and
  aborts the stale request). Use the same pattern for any other debounced input.
- Categories state uses `ids/byId` (server order) instead of an entity adapter; documents list too.
- jscpd config: threshold 1 %, minLines 5, minTokens 50, formats ts/tsx/css/scss — watch for clones
  between the categories/vendors create sagas/reducers and the picker scss roots.

## 6. Known bugs

- A background run `prettier --write src; tsc --noEmit; eslint src/shared src/features` exited 1;
  its output was not read. Re-run: `docker compose run --rm --no-deps frontend sh -c "npx tsc -p
  tsconfig.json --noEmit; npx eslint --max-warnings=0 src/shared src/features"` and fix what it reports.
- Possible issues to check: `callAbortable` return type `SagaIterator<T>` with `yield*`; RAC
  ComboBox `value`/`onChange` typing; `FormGroup` `ref` prop (React 19); `Object.fromEntries` in
  categories reducer; `.sort` on filtered arrays in selectors.

## 7. Next tasks (in order)

1. Run the check in 6 and fix all errors.
2. `features/documents`: api.ts (fetchDocuments({status,cursor,limit}, signal), fetchSummary,
   fetchDocument, putDetails, patchDocument, putLines, deleteDocument, fetchCurrencies,
   fileUrl(id, disposition) = `/api/documents/${id}/file?disposition=...`); redux actions/reducer/
   selectors (incl. selectItemsDifference with `shared/lib/decimal.ts`)/sagas per architecture lines
   325-348 (list takeLatest + callAbortable, more takeLeading, documentsChanged takeLatest, detail,
   details/extras/lines takeLeading with 422 → `fieldErrorsOf`, 409 `document_currency_missing`
   message, kind takeEvery, delete takeLeading 204/404, currencies once); components DocumentsView
   (ToggleSwitch "Only documents needing details (n)", list, Load more, loading/empty/filtered-empty/
   error states, `uploadArea` slot), DocumentList (RAC Virtualizer + ListLayout + GridList), 
   DocumentListItem (StatusBadge; link "Complete details"/"Open" to documentPath), DocumentDetail
   (view/download links, kind SelectField, DetailsForm, ExtrasForm (Disclosure), LinesEditor,
   ConfirmDialog delete), index.ts (DocumentsView, DocumentDetail, documentsReducer, documentsSaga,
   documentsChanged, DOCUMENTS_PATH, documentPath, KIND_LABELS, types DocumentKind, DocumentsState).
3. `features/uploads` (architecture lines 268-308; fileRegistry + fileCheck inside api.ts).
4. app wiring (paths, appPages Documents + lucide FileText, AppRoutes `/documents/:id`,
   DocumentsPage, DocumentPage, AppLayout status={<UploadPanel/>}, store, rootSaga).
5. e2e specs + fixtures + layout.spec.ts update (handoff 02 step 7); run the e2e stack and `down -v`.
6. `npm run format`, `npm run lint:fix`, `npm run qa` until exit 0.
7. Write fe-changes.md.

## 8. Exact place where work was interrupted

Just after writing `src/features/documents/types.ts`, about to read the output of the background
lint/tsc run (task file no longer relevant; re-run the command in 6). Continue with task 1.
