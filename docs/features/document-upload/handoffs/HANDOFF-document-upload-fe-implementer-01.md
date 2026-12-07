# HANDOFF document-upload — fe-implementer — 01

## 1. Project goal

Run the **fe** stage of feature `document-upload` (orchestrator fix iteration 1, but this is the
**first** FE implementation: `frontend/` has no document-upload code yet, `git status` showed only
orchestrator files changed). Build the frontend of: bulk background uploads (100+ files, picker and
drag and drop, 3 concurrent, retries with the same `Idempotency-Key`, persistent progress panel),
a Documents page (keyset list newest first, status badge, drafts filter + count, load more,
virtualised), a document detail with the required-details form (amount, currency, date, vendor,
category), optional data (number, dates, period, payment method, place of purchase, buyer), items
and VAT lines editor, view/download/delete; two-level category picker with "add category"; vendor
picker with debounced search and create. Plus `frontend/nginx.conf` (T-27), Playwright e2e tests,
`npm run qa` green, and `docs/features/document-upload/fe-changes.md` (frontmatter + sections
Summary, Changed files, Tests, Static analysis, Task coverage).

Plan tasks for FE: T-27, T-28, T-29, T-30, T-31, T-32, T-33, T-43, T-34, T-35, T-36, T-37, T-38, T-39
(`plan.md` lines 220-308). Matrix FE rows: `correctness-matrix.md` (grep `| e2e`).

## 2. Current implementation state

Nothing written yet. Only reading/analysis was done. No file in `frontend/` was changed.

## 3. Completed tasks

None (analysis only). Facts gathered are below so the next session need not re-read everything.

### Facts from architecture.md (read lines 257-449 for FE, 450-540 for contracts)

- Modules: `uploads` (→ documents, users), `documents` (→ categories, vendors, users),
  `categories`, `vendors`. App composes `DocumentsPage` = `<DocumentsView uploadArea={<UploadDropZone/>} />`,
  `AppLayout` renders `<UploadPanel />` in a new optional `status` slot of `AppShell`.
- uploads constants: `MAX_FILE_BYTES = 10_485_760`, `UPLOAD_CONCURRENCY = 3`, `UPLOAD_MAX_ATTEMPTS = 5`,
  `RETRY_DELAYS_MS = [1000,2000,4000,8000]` (+≤20 % jitter, `Retry-After` honoured, cap 60 s),
  `UPLOAD_TIMEOUT_MS = 120_000`, progress in 5 % steps, `DOCUMENTS_REFRESH_THROTTLE_MS = 2000`,
  `PANEL_ROW_LIMIT = 50`. `UploadState = 'waiting'|'uploading'|'done'|'failed'|'rejected'`,
  reasons `too_large|unsupported_type|invalid|rate_limited_exhausted|retries_exhausted`.
  `fileRegistry` = module-level `Map<string, File>` (key = per-file `crypto.randomUUID()` = Idempotency-Key),
  Redux holds descriptors only (entity adapter). Saga: `takeEvery(filesSelected)` check each file
  (size, magic bytes JPEG `FF D8 FF`, PNG `89 50 4E 47 0D 0A 1A 0A`, PDF `25 50 44 46 2D`) → rejected
  or queued into `channel(buffers.expanding())`; 3 forked workers; upload via `eventChannel` with axios
  `onUploadProgress`; retry transient (no response, timeout, 408, 429, 5xx) with same key; 413→too_large,
  415→unsupported_type, other 4xx→invalid; 401 → stop; `throttle(2000, uploadSucceeded)` → `put(documentsChanged())`;
  `takeEvery(uploadRetryRequested)` requeue; root loop: fork pool → `take(sessionEnded)` → cancel → `fileRegistry.clear()`.
  Rows ordered rejected, failed, uploading, waiting, done; ≤ 50 rows + "n more"; "Dismiss finished";
  polite live region summary.
- Endpoints: `POST /api/documents` multipart `file`, `kind`, header `Idempotency-Key` (201, replay 200);
  `GET /api/documents?status=details_missing&limit=25&cursor=` → `{items, nextCursor}`;
  `GET /api/documents/summary` → `{draftCount, draftCountCapped}`; `GET /api/documents/{id}`;
  `PATCH /api/documents/{id}` (merge-patch: kind, documentNumber, issueDate, saleDate, dueDate,
  billingPeriod{from,to}, paymentMethod cash|card|transfer|other, placeOfPurchase Address, buyer{name,taxId,address}; null clears);
  `PUT /api/documents/{id}/details` `{amount, currency?, expenseDate, vendorId, categoryId}`;
  `PUT /api/documents/{id}/lines` `{items:[{description, quantity, unit?, unitPrice, discount?, lineTotal, vatRate?, categoryId?}], vatLines:[{rate, net, vat, gross}]}`
  (409 `document_currency_missing` when no currency); `GET /api/documents/{id}/file?disposition=inline|attachment`;
  `DELETE /api/documents/{id}` 204; `GET /api/categories` → `{items:[{id,name,parentId,system}]}`;
  `POST /api/categories {name, parentId?}` 201 new / 200 existing, 422 name/parentId, 404 parent;
  `GET /api/vendors?q=&limit=` → `{items:[{id,name,taxId}], nextCursor}`; `POST /api/vendors {name, taxId?, address?}` 201/200;
  `GET /api/currencies` → `{items:[{code, minorDigits}]}`.
- Representations: architecture.md lines 501-528 (DocumentSummary: id, status, kind, uploadedAt,
  fileName, contentType, expenseDate, amount, currency, vendor{id,name}, category{id,name,system,parent{id,name}|null};
  Document adds updatedAt, sizeBytes, vendor.taxId/address, documentNumber, issueDate, saleDate, dueDate,
  billingPeriod, paymentMethod, placeOfPurchase, buyer, items[{id, position, description, quantity, unit,
  unitPrice, discount, lineTotal, vatRate, category}], vatLines[{rate, net, vat, gross}]). Address
  `{street, postalCode, city, country}`. ApiError `{code, message, reason?, violations?: [{field, message}]}`.
- Enum API strings: unit `pcs,kg,g,l,ml,kWh,m3,h,service,other` (labels szt., kg, g, l, ml, kWh, m³, godz., usł., inne);
  vatRate `"23","8","5","0","zw","np"`; status `details_missing|complete|(other string → label "Processing")`
  (backend lists unknown stored numbers as `unknown`).
- Violation field names (backend): `amount`, `currency`, `expenseDate`, `vendorId`, `categoryId`,
  `items[i].<field>`, `vatLines[i].<field>` (e.g. `vatLines[i].rate`), `billingPeriod.from|to`,
  `buyer.name`, `buyer.taxId`, `buyer.address.<field>`, `placeOfPurchase.<field>` (assumed), `name`, `parentId`, `taxId`.
- Taxonomy (56 system keys): transport (fuel, public transport, parking, taxi, car service); housing
  (rent, mortgage, renovation, furnishing); utilities (electricity, gas, water, internet, phone); food
  (groceries, restaurants); health (medicines, doctor); insurance (car insurance, home insurance, health
  insurance, life insurance); taxes and fees (taxes, bank fees, official fees); personal care (hygiene,
  cosmetics); children (childcare, toys, school supplies); pets (pet food, veterinary); travel
  (accommodation, tickets); subscriptions (streaming, software); shopping (household goods, electronics);
  gifts, clothing, entertainment, education, other (no children). `SYSTEM_CATEGORY_LABELS` maps keys →
  Polish labels, fallback to name.
- nginx block to add (architecture.md lines 431-448): `map $uri $document_csp` (pdf: `default-src 'none'; frame-ancestors 'none'`,
  default: `default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox`), `client_max_body_size 11m;`,
  `client_body_buffer_size 128k;`, `fastcgi_read_timeout 60s` in `/api/`, `location /_documents/ { internal; alias /app/var/documents/;
  add_header X-Content-Type-Options nosniff always; add_header Content-Security-Policy $document_csp always;
  add_header Cache-Control "private, no-store" always; }`, `location /assets/ { Cache-Control public, max-age=31536000, immutable }`.
  `map` must be at http level: nginx.conf is copied to `conf.d/default.conf`, so put `map` and the two
  `client_*` directives at the top of the file outside `server {}`.

### Facts about the existing frontend

- `shared/api/client.ts` (axios `api`, baseURL `/api`, `connectSession` 401 interceptor);
  `shared/api/apiFailure.ts` (`toApiFailure` → kinds unauthorized|unreachable|server + serverMessage) —
  must be extended (validation, notFound, conflict, tooLarge, unsupportedType, rateLimited, forbidden,
  rejected; fields status, reason, violations, retryAfterMs; `isRetryable`). `users/redux/sagas.ts`
  `loginErrorMessage` has an exhaustive switch over the kinds: rewrite it with ifs + default when kinds are added.
- shared/ui: Alert(message, action), Button(children, variant primary|secondary|ghost, type, isDisabled, icon, onPress) —
  add `danger` variant; EmptyState(icon,title,text) — add optional action; LoadingStatus(message, role=status);
  Page(title, children; focuses h1); TextField(label,value,onChange,type,autoComplete,isRequired) — extend
  (inputMode, description, errorMessage/isInvalid with `validationBehavior="aria"`); PopoverDialog; Card; NavList;
  AppShell(navigation, account, children) — add optional `status` slot; MenuDrawer shows Modal usage.
  Styles: `@use '@/shared/ui/styles' as ds;` `ds.token(space, 2)`, groups color, space, font-size, font-weight,
  radius, shadow, border-width, focus, icon-size, duration, layout, opacity, layer; mixins `ds.focus-ring`,
  `ds.surface`, `ds.icon`, `ds.media-up(md)`. `cssClass(styles, 'name')` throws on unknown class.
- app: `store.ts` (combineReducers users), `rootSaga.ts` (`all([call(usersSaga)])`), `navigation/appPages.ts`
  (APP_PAGES drives routes and nav; add Documents with lucide icon), `routing/paths.ts`, `routing/AppRoutes.tsx`
  (add detail route `/documents/:id` inside AppLayout), `layout/AppLayout.tsx`.
- ESLint: complexity 8, cognitive 10, ≤60 lines/function, ≤4 params, ≤300 lines/file, max-depth 3,
  max-nested-callbacks 3, sonarjs no-duplicate-string threshold 3 (off in e2e), func-style declaration,
  components as function declarations, import order alphabetised with no blank lines, inside a module
  use full alias `@/features/<m>/...`, other modules only `@/features/<m>`; feature root only
  index.ts/api.ts/types.ts; components/ only .tsx; redux/ only actions/reducer/sagas/selectors.
- react-aria-components 1.23.0 in the container: `Virtualizer`, `ListLayout` (options `rowSize`,
  `estimatedRowSize`), `GridList`, `GridListItem`, `GridListLoadMoreItem`, `ComboBox`, `ListBox`,
  `ListBoxItem`, `ListBoxSection`, `Header`, `Switch`, `ProgressBar`, `Modal`, `ModalOverlay`, `Dialog`,
  `Disclosure`, `DisclosurePanel`, `FileTrigger`, `DropZone`, `useFilter` exist. Host `frontend/node_modules`
  is empty; inspect packages with `docker compose run --rm --no-deps frontend sh -c "..."`.
- e2e: `e2e/helpers.ts` (signIn, expectNoWcagViolations, countRequests, throttleNetwork, delaySessionCheck,
  blockSessionCheck with `route.abort('connectionfailed')`, expectNoHorizontalScroll, tabTo, NARROW/MOBILE/DESKTOP).
  `e2e/layout.spec.ts` asserts only Dashboard (`expectOnlyDashboardDestination`, lines 29-34): change it to
  expect Dashboard and Documents (2 links), nothing else loosened.
- e2e stack: one user `e2e@example.com`, backend `php -S` in APP_ENV=dev (file delivery `stream`), Vite dev
  proxy `/api` → backend; MySQL tmpfs. Upload rate limit per user: token bucket 200, refill 120/min → the
  suite's uploads share it; client retries 429 honouring Retry-After; API helpers in tests must retry 429 too.

## 4. Changed files

None yet.

## 5. Important technical decisions (taken, not yet implemented)

- Server is the single owner of validation rules for the forms: forms submit, saga maps 422 violations
  to field errors, focus moves to the first invalid field (no duplicated client rules, KISS/DRY). The only
  client checks are the upload pre-checks (size, magic bytes) required so invalid files are not sent.
- Native `<select>` (labelled) for kind, currency, unit, VAT rate, payment method, parent category;
  `<input type="date" max=today>` for dates; react-aria `ComboBox` for category and vendor pickers;
  react-aria `Switch` for the drafts filter; react-aria `Modal` + `Dialog role="alertdialog"` for delete;
  `Disclosure` for the optional-data section; `ProgressBar` with labels in the panel.
- Drop zone: own `section` with native `onDragOver`/`onDrop` (Playwright can dispatch a synthetic `drop`
  with a `DataTransfer`) plus react-aria `FileTrigger` "Choose files" button (test via `filechooser` event after keyboard Enter).
- Documents list: react-aria `Virtualizer` + `ListLayout({ estimatedRowSize })` over `GridList` in a fixed-height
  scroll container; "Load more" button below; after loading keep focus on the button and announce
  "n more documents loaded"; when no more pages, replace with a focusable text "All documents are shown".
- Document detail as a route `/documents/:id` (reload-safe). The documents module owns `DOCUMENTS_PATH`
  and `documentPath(id)` constants in its `types.ts`, exported via index; `app/routing/paths.ts` re-uses them.
- Items difference (FR-32) computed in a memoised selector over the saved document, with decimal strings
  parsed to `bigint` minor units in a generic `shared/lib/decimal.ts` (digits = fraction length of the
  document's `amount` string, which the server formats with the currency's digits).
- Fault injection in e2e only where the matrix requires a fault the real stack cannot produce: forward the
  real request with `route.fetch()` and then abort or replace the status (500, 429 with `Retry-After: 1`,
  dropped response for FR-12), `route.abort('connectionfailed')` for the list error state (precedent in
  helpers.ts), delays with `route.continue()` for loading states. Empty state ("a new user") and unknown
  status (NFR-38) cannot be produced with the single shared e2e user: plan is to rewrite the real response
  (`route.fetch()` + `route.fulfill({ response, json })`) and state this openly in fe-changes.md as a
  limitation (a second e2e user would need `docker-compose.e2e.yml`, owned by the BE side).
- Save uploads in tests: combine the 100-file drag-and-drop test with the sign-out test (drop 100, see
  total 100, sign out, assert no upload request after sign-out) to stay under the rate-limit bucket.

## 6. Known bugs

None (no code yet).

## 7. Next tasks (in order)

1. `frontend/nginx.conf` (T-27) as in section 3.
2. `shared/api/apiFailure.ts` extension + users saga switch fix; `shared/lib/decimal.ts`.
3. shared/ui: Button `danger`, EmptyState action, TextField (inputMode, description, errorMessage,
   isInvalid, ref/focus for first error), AppShell `status` slot, new folders: `file-drop-zone`, `progress-bar`,
   `select-field` (native), `date-field`, `switch`, `modal-dialog`, `status-badge`, `live-region`,
   `virtual-list`, `combo-box` (only what is used). SCSS modules with tokens.
4. `features/categories` (types incl. labels map, api, redux, CategoryPicker, AddCategoryForm, index).
5. `features/vendors` (api, redux with `debounce(300)` + abort, VendorPicker with create, index).
6. `features/documents` (types, api, redux list/summary/detail/editor/deletion/currencies, components
   DocumentsView, DocumentList, DocumentListItem, DocumentDetail, DetailsForm, ExtrasForm, AddressFields,
   LinesEditor, DeleteDocumentDialog, index).
7. `features/uploads` (types, api, fileRegistry/fileCheck — note: feature root allows only index/api/types,
   so put the registry and checks in `api.ts` or `types.ts`-free helpers inside `api.ts`; redux, UploadDropZone,
   UploadPanel, UploadPanelRow, index).
8. app: paths, appPages (Documents, lucide `FileText`), AppRoutes detail route, DocumentsPage, DocumentPage,
   AppLayout panel slot, store (4 reducers), rootSaga (4 sagas).
9. e2e: `e2e/uploads.spec.ts`, `e2e/documents.spec.ts`, `e2e/document-details.spec.ts` (+ helper file for
   fixture generation: tiny valid JPEG/PNG/PDF buffers, 10.5 MB buffer, text named `.png`; API upload helper
   retrying 429), update `layout.spec.ts`. Run `docker compose -f docker-compose.e2e.yml run --rm --build e2e`,
   then `docker compose -f docker-compose.e2e.yml down -v`.
10. `npm run format`, `npm run lint:fix`, then `docker compose run --rm frontend npm run qa` until exit 0.
11. Write `docs/features/document-upload/fe-changes.md`.

## 8. Exact place where work was interrupted

Right after grepping the backend for violation field names (`backend/src/Document/...`), before writing
any code. Start with step 1 of "Next tasks".
