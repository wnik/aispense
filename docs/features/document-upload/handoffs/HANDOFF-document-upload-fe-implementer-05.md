# HANDOFF document-upload — fe-implementer — 05

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; first FE
implementation). Build bulk background uploads, the Documents page, the document detail (required
details, optional data, items and VAT lines, view/download/delete), the two-level category picker
with "add category", the vendor picker; Playwright e2e tests; `npm run qa` green; write
`docs/features/document-upload/fe-changes.md` (frontmatter + Summary, Changed files, Tests, Static
analysis, Task coverage).

**Read first**: handoff 04 (all of it: sections 3 and 5 describe the documents module's
actions/reducer/selectors/sagas and list components), handoff 01 sections 3 and 5, handoff 03
sections 3 and 5. Architecture FE design: `architecture.md` lines 257-449; contracts 450-540. Plan
FE tasks: `plan.md` lines 220-308. Matrix FE rows: grep `| e2e` in `correctness-matrix.md`.

## 2. Current implementation state

- Shared UI, `features/categories`, `features/vendors`: complete, tsc + eslint clean.
- `features/documents`: types, api, redux (actions, reducer, selectors, sagas), list components:
  tsc + eslint clean (verified this session after fixes).
- Document detail components: all written (see section 4). Last lint run showed only
  `max-lines-per-function` errors (> 60 lines) in DetailsForm, ExtrasForm, ItemFields, LinesEditor;
  DetailsForm and ExtrasForm were then shortened with `useDraft` (not re-linted yet); ItemFields and
  LinesEditor still need shortening (section 8).
- `documents/index.ts` written.
- NOT written: `features/uploads`, app wiring (store, rootSaga, APP_PAGES, routes, AppShell `status`
  slot for the upload panel), e2e specs, fe-changes.md.

## 3. Completed tasks

- Fixed handoff-04 compile/lint errors:
  - `documents/redux/sagas.ts` `loadFirstPage`: one `callAbortable((signal) => Promise.all([fetchDocuments(...signal), fetchSummary(signal)]))` (typed tuple; typed-redux-saga `all` with `callAbortable` generators does not type-check). `all` import removed.
  - `documents/redux/reducer.ts`: pure helpers `withPage(list, page): ListState` and `without(list, id)`
    (no param mutation, no dynamic delete); builder split into `addListCases`, `addDetailCases`,
    `addDeletionCases` (`ActionReducerMapBuilder<DocumentsState>`), plus `sessionEnded` → initial.
- `types.ts`: added `isVatRate`, `isUnitOfMeasure`, `isPaymentMethod` type guards and
  `documentFileUrl(id, 'inline'|'attachment')` → `/api/documents/{id}/file?disposition=…`
  (moved out of api.ts because components may not import api.ts — ESLint `import-x/no-restricted-paths`).
  `fileUrl` was removed from `api.ts`.
- New shared helpers: `shared/lib/text.ts` `blankToNull(text)`; `shared/lib/useEditableList.ts`
  (`Row<T> {key, value}`, `useEditableList(initial)` → `{rows, values(), add, replace(i, value), remove(i), move(i, -1|1)}`);
  `shared/lib/useDraft.ts` (`useDraft(() => initial)` → `{draft, setField(key) => (value) => void}`).
- New components in `features/documents/components/`:
  - `DocumentDetail.module.scss` (classes root, form, rows, header, sectionTitle, fields (auto-fill grid),
    row, rowTitle, actions, links, link, note).
  - `SectionForm.tsx`: `<form noValidate>` with `useId` h2 title, `useFocusFirstInvalid(view.fieldErrors)`,
    children, `SectionFeedback`, `FormActions` (submit); props title, view, saveLabel, savedText, onSubmit(), children.
    Uses `SubmitEvent<HTMLFormElement>` (FormEvent is deprecated → lint error).
  - `DetailsForm.tsx` (h2 "Expense details"; Total amount, Currency select via local `useCurrencyOptions`,
    Expense date `max={todayIso()}`, VendorPicker, CategoryPicker "Category" allowsCreate isRequired;
    "Save details"/"Details saved."; uses useDraft; submit sends vendorId/categoryId '' when unset).
  - `ExtrasForm.tsx`: `<details><summary>More details (optional)</summary>` + SectionForm "More details";
    Document number, 5 date fields (Issue date, Sale date, Payment due date, Billing period from/to;
    error keys `billingPeriod.from/to`), Payment method select (draft holds string; `isPaymentMethod` in toInput),
    AddressFields "Place of purchase" (`placeOfPurchase`), `BuyerFields`; "Save more details"/"More details saved.";
    `toInput` sends nulls for empty fields/groups.
  - `BuyerFields.tsx` (FormGroup "Buyer (invoices)": Buyer name, Buyer tax ID, AddressFields "Buyer address" `buyer.address`).
  - `ItemFields.tsx` (FormGroup "Item n" with RowActions; Description, Quantity, Unit price, Discount,
    Line total, Unit select ("None"+UNIT_LABELS), VAT rate select ("Not set"+labels), CategoryPicker
    "Item category" with description "Empty: the document's category (<label>).") errors `items[i].field`.
  - `VatLineFields.tsx` (FormGroup "VAT line n" with RowActions remove only; Rate, Net, VAT, Gross; errors `vatLines[i].field`).
  - `RowActions.tsx` (buttons "Move up"/"Move down" (accessible names "Move item n up/down") when `order`
    given, "Remove" ("Remove item n" / "Remove VAT line n")).
  - `LinesEditor.tsx` (SectionForm "Items and VAT", difference note from selectItemsDifference, items +
    "Add item", VAT lines + "Add VAT line", "Save items"/"Items saved.").
  - `DocumentStatusBadge.tsx` (status → StatusBadge tone; now used by DocumentListItem and DocumentHeader).
  - `DocumentHeader.tsx` (h2 file name, status badge, links "View file (opens in a new tab)" target _blank
    and "Download file" (download attr), "Kind" select → kindChangeRequested, SectionFeedback "Kind saved.").
  - `DeleteDocument.tsx` (danger "Delete document" → deleteRequested; ConfirmDialog "Delete this document?",
    confirm "Delete"; navigate to DOCUMENTS_PATH when deletion.status succeeded).
  - `DocumentDetail.tsx` (prop id; dispatch detailOpened(id); failed → Alert + TextLink "Back to Documents";
    loading until `document?.id === id` → LoadingStatus "Loading the document…"; else Back link, header,
    DetailsForm/ExtrasForm/LinesEditor keyed by document id, DeleteDocument).
- `documents/index.ts`: DocumentDetail, DocumentsView, documentsChanged, documentsReducer, documentsSaga,
  documentPath, DOCUMENTS_PATH, KIND_LABELS, types DocumentKind, DocumentsState.

## 4. Changed files

This session: frontend/src/features/documents/{types.ts, api.ts, index.ts (new)},
redux/{reducer.ts, sagas.ts}, components/{DocumentListItem.tsx, DocumentDetail.module.scss, SectionForm,
DetailsForm, ExtrasForm, BuyerFields, ItemFields, VatLineFields, RowActions, LinesEditor,
DocumentStatusBadge, DocumentHeader, DeleteDocument, DocumentDetail}.tsx (all new except DocumentListItem);
frontend/src/shared/lib/{text.ts, useEditableList.ts, useDraft.ts} (new). Earlier: see handoffs 03 and 04.

## 5. Important technical decisions

- Prettier + `eslint --fix` rewrite arrow handlers to block bodies (`() => { x(); }`), which bloats
  components; prefer `setField(key)`-style curried setters to stay under 60 lines per function.
- Components never import `api.ts` (ESLint zone rule); URL builders that components need live in `types.ts`.
- `FormEvent` is deprecated in this React types version → use `SubmitEvent<HTMLFormElement>`.
- Optional data UI uses native `<details>/<summary>` (semantic, keyboard accessible), not RAC Disclosure.
- LinesEditor is keyed by document id only (saving details does not reset unsaved item edits).
- The file view/download are plain same-origin links (cookie auth); no JS handles the file.

## 6. Known bugs

- ItemFields (63 lines) and LinesEditor (75 lines) exceed `max-lines-per-function`; DetailsForm and
  ExtrasForm were shortened but are not re-linted.
- SCSS token names in `DocumentDetail.module.scss` (`radius md`, `border-width thin`, `color primary`,
  `color border-subtle`) are unverified until a Vite build; `ds.token(radius, md)` may need a different map name
  (check `src/shared/ui/styles/_tokens.scss` around line 110).

## 7. Next tasks (in order)

1. Shorten ItemFields (section 8) and LinesEditor: e.g. extract `ItemsList` / `VatLinesList` sub-components
   (each renders its rows + its "Add …" button, props = the `EditableList` + fieldErrors (+ documentCategory)),
   so LinesEditor keeps only state, difference note and SectionForm.
2. Re-run: `docker compose run --rm --no-deps frontend sh -c "npx prettier --write src >/dev/null; npx tsc -p tsconfig.json --noEmit; npx eslint --fix --max-warnings=0 src/shared src/features"` until clean.
3. `features/uploads` (architecture lines 268-308; fileRegistry + fileCheck inside api.ts), then handoff 03
   tasks 4-7: app wiring (store.ts reducers documents/categories/vendors/uploads; rootSaga; APP_PAGES entry
   "Documents" with DOCUMENTS_PATH + a DocumentsPage that renders `<Page title="Documents"><DocumentsView uploadArea={…}/></Page>`;
   a route for `${DOCUMENTS_PATH}/:id` rendering DocumentDetail via useParams (not in navigation);
   upload panel in AppShell `status` slot), e2e specs + layout.spec.ts update, `npm run format` /
   `npm run lint:fix` / `docker compose run --rm frontend npm run qa`, e2e run
   (`docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then `down -v`), fe-changes.md.

## 8. Exact place where work was interrupted

Editing `src/features/documents/components/ItemFields.tsx` to add a curried setter
`const set = <K extends keyof ItemInput>(key: K) => (value: ItemInput[K]): void => { onChange({ ...item, [key]: value }); };`
and use `onChange={set('description')}`, `onChange={set(key)}` for the amount fields,
`onChange={set('categoryId')}`, and `set('unit')(isUnitOfMeasure(value) ? value : null)` /
`set('vatRate')(isVatRate(value) ? value : null)` in the selects. None of those edits were applied
(the file still has the block-bodied `onChange({ ...item, … })` handlers). Then do section 7 task 1.
