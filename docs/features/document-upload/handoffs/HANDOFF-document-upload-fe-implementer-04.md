# HANDOFF document-upload — fe-implementer — 04

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Build bulk background uploads, the Documents page, the document detail (required
details, optional data, items and VAT lines, view/download/delete), the two-level category picker
with "add category", the vendor picker; Playwright e2e tests; `npm run qa` green; write
`docs/features/document-upload/fe-changes.md` (frontmatter + Summary, Changed files, Tests, Static
analysis, Task coverage).

**Read first**: handoff 01 sections 3 and 5 (architecture and frontend facts, decisions), handoff 02
section 5, handoff 03 sections 3 and 5. Architecture FE design: `architecture.md` lines 257-449;
contracts 450-540. Plan FE tasks: `plan.md` lines 220-308. Matrix FE rows: grep `| e2e` in
`correctness-matrix.md` (FR-1..12, 14..23, 30..32, 35..42, 46, 47; NFR-6, 12, 13, 20, 21, 22, 26,
37, 38).

## 2. Current implementation state

Shared UI, `features/categories`, `features/vendors` are complete and were **tsc + eslint clean**
(`src/shared src/features`) before the documents work started. `features/documents`: types, api,
redux (actions, reducer, selectors, sagas) and the list components are written but **not yet
compiled or linted**. Document detail components, `features/uploads`, app wiring, e2e tests and
fe-changes.md are not written.

## 3. Completed tasks

- Handoff 03 task 1 (lint fixes), all done and verified clean:
  - `ComboBoxField` props `errorMessage?: string | null | undefined`, `isRequired?: boolean | undefined`.
  - New `categories/components/CategoryAdder.tsx` (owns `isAdding`, "Add category" ghost button ↔
    `AddCategoryForm`); `CategoryPicker` uses `{allowsCreate === true ? <CategoryAdder onAdded={onChange}/> : null}`,
    no default params (props `errorMessage?`, `description?`, `isRequired?`, `allowsCreate?` all `| undefined`).
  - `AddCategoryForm`: local hook `useParentOptions()`, uses new `FormActions`, `fieldErrors['name']`.
  - New `shared/ui/form/FormActions.tsx` (props `saveLabel`, `isSaving`, `onSave?` (absent → `type=submit`),
    `onCancel?` → "Cancel" secondary button; shows "Saving…" and disables while saving).
  - New `vendors/components/VendorAdder.tsx` ("New vendor" ↔ `NewVendorForm`, props `initialName`, `onAdded`);
    `VendorPicker` uses local hook `useVendorOptions(value)` + VendorAdder; `NewVendorForm` uses FormActions.
  - `FileDropZone`: drag/drop now via native listeners in a local hook `useFileDrop(onFiles)` (ref +
    addEventListener dragover/dragleave/drop), no JSX handlers on `<section>` (jsx-a11y). Note
    `onFiles` is an effect dependency: callers should pass a stable callback (useCallback).
- New `shared/lib/date.ts`: `todayIso()` (Europe/Warsaw, YYYY-MM-DD), `formatDateTime(iso)` (en-GB medium date + short time, Warsaw).
- `features/documents/types.ts`: `deletion` is now `{ isConfirming, status, error, deletedName }`.
- `features/documents/api.ts`: `ListQuery {draftsOnly, cursor}`, `fetchDocuments(query, signal)` (limit 25,
  `status=details_missing` when draftsOnly), `fetchSummary`, `fetchDocument(id, signal)`, `putDetails`,
  `patchDocument` (Content-Type `application/merge-patch+json`), `putLines`, `deleteDocument`,
  `fetchCurrencies(signal)`, `fileUrl(id, 'inline'|'attachment')` → `/api/documents/{id}/file?disposition=…`.
- `documents/redux/actions.ts`: listRequested({draftsOnly}), listLoaded, listFailed, moreRequested,
  moreLoaded, moreFailed, summaryLoaded, documentsChanged, detailOpened(id), detailLoaded, detailFailed,
  currenciesLoaded, detailsSubmitted(DetailsInput), extrasSubmitted(ExtrasInput), linesSubmitted(LinesInput),
  kindChangeRequested(DocumentKind), documentSaved(DocumentDto), saveRejected(fieldErrors), saveFailed(msg),
  deleteRequested, deleteCancelled, deleteConfirmed, deleted(DocumentSummaryDto), deleteFailed(msg).
- `documents/redux/reducer.ts`: as the actions; `startSave(section)` sets editor {section, loading};
  documentSaved updates detail + list entry (`toSummary`); deleted removes from list, resets detail,
  sets `deletion.deletedName = fileName`; detailOpened resets editor and deletion; sessionEnded → initial.
- `documents/redux/selectors.ts`: selectList, selectListEntries (memo), selectSummary, selectDetail,
  selectEditor, `SectionView` + `sectionView(editor, section)` → {isSaving, isSaved, fieldErrors (stable
  NO_ERRORS when other section), error}, selectDeletion, selectCurrencies, selectItemsDifference (memo,
  bigint via `shared/lib/decimal.ts`, digits = fraction digits of `amount`; null without amount/items).
- `documents/redux/sagas.ts`: listRequested takeLatest (first page + summary in `all`, both `callAbortable`);
  moreRequested takeLeading; documentsChanged takeLatest → refresh only when list status succeeded;
  detailOpened takeLatest (currencies once, then fetchDocument; 404 → detailFailed(DOCUMENT_GONE) + documentsChanged);
  details/extras/lines takeLeading one `save` (sendSection picks putDetails/putLines/patchDocument by `.match`),
  kindChangeRequested takeEvery same `save`; 422 → saveRejected(fieldErrorsOf); 404 → saveFailed + documentGone;
  reason `document_currency_missing` → "Save the total amount and currency first, then add items.";
  deleteConfirmed takeLeading: 204 or 404 → deleted(document) + documentsChanged; else deleteFailed.
- Components written: `DocumentListItem.tsx` (+scss; article with StatusBadge (tone attention/done/neutral),
  complete: vendor, amount+currency, meta "date · category label · kind"; draft: file name, "Kind · uploaded <time>";
  react-router Link "Complete details"/"Open" with aria-label "<action>: <fileName>"; sub-components
  ExpenseFacts, DraftFacts in the same file), `DocumentList.tsx` (+scss; RAC `Virtualizer layout={ListLayout}
  layoutOptions={{estimatedRowSize: 96, gap: 8}}` around `GridList aria-label="Documents"` with
  `GridListItem textValue=fileName`; scroll box height min(36rem, 70vh)), `DocumentsView.tsx` (+scss;
  local `draftsOnly` state, effect dispatches listRequested on [draftsOnly]; section "Your documents" h2;
  ToggleSwitch "Only documents needing details (n[+])"; LiveRegion "<file> was deleted."; DocumentsListBody),
  `DocumentsListBody.tsx` (loading LoadingStatus "Loading documents…", failed Alert + "Try again", empty states
  "No documents yet" / "No documents need details", list + LiveRegion "n documents shown." + MoreControl:
  "Load more"/"Loading more…" button or focusable "All documents are shown." that takes focus after the last page),
  `SectionFeedback.tsx` (view, savedText: Alert for error, Alert "Some values need your attention…" when field
  errors, LiveRegion saved text).

## 4. Changed files

Earlier handoffs: see handoff 03 section 4. This session: src/shared/ui/combo-box-field/ComboBoxField.tsx;
src/shared/ui/form/FormActions.tsx (new); src/shared/ui/file-drop-zone/FileDropZone.tsx;
src/shared/lib/date.ts (new); src/features/categories/components/{CategoryPicker, AddCategoryForm,
CategoryAdder (new)}.tsx; src/features/vendors/components/{VendorPicker, NewVendorForm, VendorAdder (new)}.tsx;
src/features/documents/types.ts; new: documents/api.ts, redux/{actions,reducer,selectors,sagas}.ts,
components/{DocumentListItem, DocumentList, DocumentsView, DocumentsListBody, SectionFeedback}.tsx,
DocumentListItem.module.scss, DocumentList.module.scss, DocumentsView.module.scss.

## 5. Important technical decisions

- Server owns form validation; forms are `<form noValidate>`, submit dispatches, 422 → fields, focus via
  `useFocusFirstInvalid(view.fieldErrors)` on the form ref.
- Per-section save state via `sectionView(editor, section)` (plain function in selectors.ts) + `SectionFeedback`.
- Documents filter is local component state (not Redux) to avoid a double dispatch; list reloads on toggle.
- `refresh` (documentsChanged) replaces the list with the first page (loaded extra pages are dropped).
- Possible lint issue: several files hold small helper components (DocumentListItem, DocumentsListBody);
  if ESLint forbids multiple components per file, move them into their own `.tsx` files.
- GridList default keyboard behaviour (arrows; ArrowRight into the row's link). If links inside
  GridListItem misbehave, fall back to a bounded plain `<ul>` with "Load more" (state it in fe-changes.md).

## 6. Known bugs

- Documents code not yet compiled/linted. Run:
  `docker compose run --rm --no-deps frontend sh -c "npx tsc -p tsconfig.json --noEmit; npx eslint --fix --max-warnings=0 src/shared src/features"`.

## 7. Next tasks (in order)

1. Write `documents/components/DetailsForm.tsx` — it was drafted but NOT saved: `<form noValidate>` with h2
   "Expense details"; local state from the document (amount, currency default `DEFAULT_CURRENCY`, expenseDate,
   vendor `VendorChoice|null` = document.vendor, categoryId); local hook `useCurrencyOptions(current)` over
   `selectCurrencies` (adds current if missing); TextField "Total amount" (inputMode decimal, isRequired,
   description), SelectField "Currency", TextField "Expense date" type date `max={todayIso()}`, `VendorPicker`
   (errorMessage `errors['vendorId']`), `CategoryPicker label="Category" allowsCreate isRequired`
   (`errors['categoryId']`); `SectionFeedback savedText="Details saved."`; `FormActions saveLabel="Save details"`
   (submit). Uses `DocumentDetail.module.scss` classes `form`, `sectionTitle`, `actions`.
2. `ExtrasForm.tsx` (RAC Disclosure "More details (optional)", collapsed): Document number, Issue/Sale/Due date,
   Billing period from/to, Payment method select ("Not set" + PAYMENT_METHOD_LABELS), `AddressFields` "Place of
   purchase" errorPath `placeOfPurchase`, Buyer name / tax id + AddressFields errorPath `buyer.address`; empty → null;
   billingPeriod both empty → null; buyer all empty → null; "Save more details" → extrasSubmitted. Split into
   sub-files if > 60 lines/function.
3. `LinesEditor.tsx` + `ItemFields.tsx` + `VatLinesFields.tsx`: items (description, quantity, unit select "None" +
   UNIT_LABELS, unit price, discount, line total, VAT rate select, CategoryPicker "Item category" with description
   "Empty: the document's category (<label>)"), buttons "Move up"/"Move down"/"Remove item n" (accessibleName),
   "Add item", VAT lines (rate, net, vat, gross, remove, "Add VAT line"), difference text from
   selectItemsDifference, "Save items" → linesSubmitted; errors `items[i].field`, `vatLines[i].field`.
4. `DocumentDetail.tsx` (+ `DocumentDetail.module.scss`): prop `id`; effect dispatch detailOpened(id); loading /
   error (Alert + link back to DOCUMENTS_PATH) / loaded: file name h2, StatusBadge, kind SelectField
   (kindChangeRequested), links "View file" (fileUrl inline, target _blank, rel noopener) and "Download"
   (attachment), DetailsForm (key=document.id), ExtrasForm, LinesEditor, "Delete document" danger button
   (deleteRequested) + `ConfirmDialog` (title "Delete this document?", message naming fileName, confirm "Delete",
   isPending, error, onConfirm deleteConfirmed, onCancel deleteCancelled); on deletion.status succeeded
   `useNavigate()(DOCUMENTS_PATH)`.
5. `documents/index.ts`: DocumentsView, DocumentDetail, documentsReducer, documentsSaga, documentsChanged,
   DOCUMENTS_PATH, documentPath, KIND_LABELS, types DocumentKind, DocumentsState.
6. `features/uploads` (architecture lines 268-308; fileRegistry + fileCheck inside api.ts), then handoff 03 tasks
   4-7: app wiring, e2e specs + layout.spec.ts, `npm run format` / `lint:fix` / `qa`, fe-changes.md.

## 8. Exact place where work was interrupted

About to create `src/features/documents/components/DetailsForm.tsx` (task 1 above); the write did not happen.
Run the tsc/eslint check from section 6 first, then continue with task 1.
