# HANDOFF document-upload — fe-implementer — 02

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1; it is the first FE
implementation). Build the frontend of bulk background uploads, the Documents page, the document
detail (required details, optional data, items and VAT lines, view/download/delete), the two-level
category picker with "add category", the vendor picker; `frontend/nginx.conf`; Playwright e2e tests;
`npm run qa` green; `docs/features/document-upload/fe-changes.md` (frontmatter + Summary, Changed
files, Tests, Static analysis, Task coverage).

**Read `handoffs/HANDOFF-document-upload-fe-implementer-01.md` first**: its sections 3 ("Facts from
architecture.md", "Facts about the existing frontend") and 5 (decisions) are still valid and are not
repeated here. Plan FE tasks: `plan.md` lines 220-308. Matrix FE rows: grep `| e2e` in
`correctness-matrix.md` (FR-1..FR-47 user-facing, NFR-6, 12, 13, 20, 21, 22, 26, 37, 38).

## 2. Current implementation state

Step 1 (nginx) and step 2 (shared API, decimal) of handoff 01's "Next tasks" are done. Step 3
(shared UI) is about 60 % done. No feature module, app wiring, e2e test or fe-changes.md yet.
Nothing has been run through `npm run qa` or the e2e stack yet, so the written files are untested.

## 3. Completed tasks

- T-27 `frontend/nginx.conf`: `map $uri $document_csp`, `client_max_body_size 11m`,
  `client_body_buffer_size 128k` at the top (http context, the file is copied to
  `conf.d/default.conf` per `frontend/Dockerfile`); `fastcgi_read_timeout 60s` in `/api/`;
  `location /_documents/ { internal; alias /app/var/documents/; nosniff, CSP $document_csp,
  Cache-Control "private, no-store" (all `always`) }`; `location /assets/` immutable cache.
- `shared/api/apiFailure.ts` extended: kinds `unauthorized|unreachable|server|validation|notFound|
  conflict|tooLarge|unsupportedType|rateLimited|forbidden|rejected` (status map; other 4xx →
  `rejected`; ≥500 → `server`); fields `status`, `serverMessage`, `reason`, `violations`
  (`FieldViolation {field, message}`), `retryAfterMs` (from `retry-after` header); exports
  `toApiFailure`, `isRetryable` (unreachable, rateLimited, server, 408), `fieldErrorsOf(failure)` →
  `Record<field, message>`. Uses `propertyOf()` with `Reflect.get(...) as unknown` (no other casts).
- `shared/api/failureMessage.ts` (new): `UNREACHABLE_MESSAGE`, `SERVER_ERROR_MESSAGE`,
  `RATE_LIMITED_MESSAGE`, `failureMessage(failure)`.
- `features/users/redux/sagas.ts`: `loginErrorMessage` rewritten with `if`s (no exhaustive switch);
  its UNREACHABLE/SERVER_ERROR constants replaced by the shared ones (import added).
- `shared/lib/decimal.ts` (new): `fractionDigits(value)`, `toMinorUnits(value, digits): bigint|null`,
  `formatMinorUnits(minor, digits)`.
- `shared/ui/styles/_mixins.scss`: new mixins `field`, `field-label`, `field-control`,
  `field-hint($color: text-muted)`, `visually-hidden`.
- `shared/ui/text-field/TextField.tsx` + `.module.scss` rewritten: props label, value, onChange,
  type? (`email|password|text|date`, default text), autoComplete? (default off), isRequired?,
  inputMode? (`decimal|text`), description?, max?, maxLength?, errorMessage? (`string|null`:
  passing it, even null, switches to `validationBehavior="aria"` = server-validated; omitted =
  native as in LoginForm). Classes root, label, input, description, error.
- `shared/ui/select-field/SelectField.tsx` + scss (new): native `<select>` with `useId` label,
  props label, value, onChange, options `SelectOption[] {value,label}` (exported type), isDisabled?,
  errorMessage? (aria-invalid + aria-describedby).
- `shared/ui/combo-box-field/` (new): `ComboBoxField.tsx` (RAC ComboBox, props label, inputValue,
  onInputChange, selectedKey, onSelectionChange(string|null), children, emptyText, description?,
  errorMessage?, isRequired?; `menuTrigger="focus"`, `allowsEmptyCollection`, chevron button
  "Show <label> options", Popover + ListBox with renderEmptyState), `ComboBoxOption.tsx` (id, text,
  accessibleName? → aria-label), `ComboBoxSection.tsx` (id, title, children; RAC ListBoxSection +
  Header), `ComboBoxField.module.scss` (shared by all three). Static children → RAC default
  "contains" filter on `textValue` filters in memory (category picker, no request per keystroke).
- `shared/ui/toggle-switch/ToggleSwitch.tsx` + scss (new): RAC `Switch`, props label, isSelected, onChange.
- `shared/ui/confirm-dialog/ConfirmDialog.tsx` + scss (new): controlled `ModalOverlay`
  (isDismissable unless pending) + `Dialog role="alertdialog"`, `Heading slot="title"`; props
  isOpen, title, message, confirmLabel, isPending, error, onConfirm, onCancel; buttons Cancel
  (secondary) and confirm (`variant="danger"`).
- `shared/ui/button/Button.tsx`: `ButtonVariant` now includes `'danger'`;
  `Button.module.scss` has the `[data-variant='danger']` block (on-primary on danger).
- `shared/ui/empty-state/EmptyState.tsx`: optional `action?: ReactNode` rendered after the text.

## 4. Changed files

frontend/nginx.conf; src/shared/api/apiFailure.ts; src/shared/api/failureMessage.ts (new);
src/shared/lib/decimal.ts (new); src/features/users/redux/sagas.ts;
src/shared/ui/styles/_mixins.scss; src/shared/ui/text-field/TextField.tsx + TextField.module.scss;
src/shared/ui/select-field/SelectField.tsx + SelectField.module.scss (new);
src/shared/ui/combo-box-field/ComboBoxField.tsx, ComboBoxOption.tsx, ComboBoxSection.tsx,
ComboBoxField.module.scss (new); src/shared/ui/toggle-switch/ToggleSwitch.tsx + scss (new);
src/shared/ui/confirm-dialog/ConfirmDialog.tsx + scss (new); src/shared/ui/button/Button.tsx +
Button.module.scss; src/shared/ui/empty-state/EmptyState.tsx.

## 5. Important technical decisions (in addition to handoff 01 section 5)

- Feature roots may hold only `index.ts`, `api.ts`, `types.ts` (ESLint). So architecture's
  `fileRegistry.ts`, `fileCheck.ts` (uploads) go into `features/uploads/api.ts` and
  `categoryLabels.ts` (SYSTEM_CATEGORY_LABELS, `categoryLabel`) goes into
  `features/categories/types.ts`; state the deviation in fe-changes.md.
- No shared `virtual-list` / `reorderable-list` component: only one user each (KISS). DocumentList
  uses RAC `Virtualizer` + `ListLayout` (`estimatedRowSize`) over `GridList`
  (`keyboardNavigationBehavior="tab"` exists in this RAC version) in a fixed-height scroll box, each
  row holding a react-router `Link` ("Complete details" for drafts, "Open" otherwise). LinesEditor
  has "Move up"/"Move down" buttons per item. State both in fe-changes.md.
- Category labels: Polish labels from the front-end map (architecture), subcategory shown as
  "<label> — <parent label>", option `accessibleName` "Paliwo, subcategory of Transport" /
  "Transport, main category". Verify the 56 system names against the backend seed
  (grep the migration in `backend/migrations/` for the category names) before writing the map.
- Category "Add category" and vendor "New vendor" are separate buttons next to the comboboxes that
  reveal an inline form (not an option inside the list).
- Server owns form validation (422 → `fieldErrorsOf` → field errors); after a 422 focus the first
  `[aria-invalid="true"]` inside the form: planned hook `shared/ui/form/useFocusFirstInvalid.ts`
  (not yet written).
- Upload rate limit in e2e (token bucket 200, refill 120/min per user; catalog create
  (categories+vendors) 60/min per user): only ONE test lets 100 files finish (drop test: concurrency,
  batched list refresh, NFR-22); the 100-file picker test reloads right after "total 100" (FR-11);
  the sign-out test signs out after a few uploads (FR-30).
- The e2e backend runs `php -S` (single process): concurrent uploads are serialised server-side;
  count in-flight requests in the browser (request/requestfinished/requestfailed events).

## 6. Known bugs

None known; nothing has been compiled or linted yet. Expect to fix TS/ESLint issues on first
`npm run qa` (e.g. Reflect.get cast, RAC prop types, prettier formatting).

## 7. Next tasks (in order)

1. Finish step 3 (shared UI) — these edits were attempted but NOT applied:
   - `Button.tsx`: add optional prop `accessibleName?: string` spread as
     `{...(accessibleName === undefined ? {} : { 'aria-label': accessibleName })}`.
   - `AppShell.tsx`: optional `status?: ReactNode` prop, destructure it, render
     `<div className={cssClass(styles, 'status')}>{status}</div>` after `</main>`;
     `AppShell.module.scss`: add grid area `status` (mobile `'banner' 'main' 'status'`, rows
     `auto 1fr auto`; md up `'banner banner' 'sidebar main' 'sidebar status'`), `.status
     { grid-area: status; position: sticky; bottom: 0; z-index: layer sticky; min-width: 0 }`.
   - New: `status-badge/StatusBadge.tsx` (icon + text, tone prop), `live-region/LiveRegion.tsx`
     (polite `role="status"` text), `progress-bar/ProgressBar.tsx` (RAC ProgressBar with label and
     value text), `file-drop-zone/FileDropZone.tsx` (section with native onDragOver/onDrop +
     RAC `FileTrigger allowsMultiple acceptedFileTypes` with a "Choose files" Button; calls
     `onFiles(File[])`), `form/useFocusFirstInvalid.ts`. SCSS modules with tokens.
2. `features/categories` (types incl. labels map, api, redux, CategoryPicker, AddCategoryForm, index).
3. `features/vendors` (api, redux with `debounce(300)` + AbortController in `finally`, VendorPicker
   with "New vendor" form: name, tax id, address; index).
4. `features/documents` (see handoff 01 + architecture.md lines 310-366).
5. `features/uploads` (architecture.md lines 268-308; registry and checks in api.ts).
6. app: `routing/paths.ts` (DOCUMENTS_PATH), `navigation/appPages.ts` (Documents, lucide
   `FileText`), `AppRoutes.tsx` (detail route `/documents/:id` inside AppLayout),
   `pages/DocumentsPage.tsx` (`<DocumentsView uploadArea={<UploadDropZone />} />`),
   `pages/DocumentPage.tsx`, `AppLayout.tsx` (`status={<UploadPanel />}`), `store.ts`
   (uploads, documents, categories, vendors reducers), `rootSaga.ts` (4 sagas).
7. e2e: `e2e/uploads.spec.ts`, `e2e/documents.spec.ts`, `e2e/document-details.spec.ts`, a fixtures
   helper (tiny JPEG/PNG/PDF buffers, 10.5 MB buffer, text named `.png`, API upload helper that
   retries 429), update `layout.spec.ts` (`expectOnlyDashboardDestination` → Dashboard and
   Documents, 2 links; nothing else loosened). Run
   `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then
   `docker compose -f docker-compose.e2e.yml down -v`.
8. `docker compose run --rm frontend npm run format`, `... npm run lint:fix`, then
   `docker compose run --rm frontend npm run qa` until exit 0.
9. Write `docs/features/document-upload/fe-changes.md`.

## 8. Exact place where work was interrupted

Inside step 3: right after updating `Button.module.scss` (danger) and `EmptyState.tsx` (action).
The next edits — `Button.tsx` `accessibleName` prop and the `AppShell` `status` slot — were NOT
applied. Continue with task 1 of "Next tasks".
