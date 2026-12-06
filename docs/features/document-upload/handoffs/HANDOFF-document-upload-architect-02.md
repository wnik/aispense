# Handoff: document-upload, architect, 02 (2026-12-06, revision for hierarchy/discount/unit)

## 1. Project goal

Finish the "architecture" stage for `document-upload`: update `docs/features/document-upload/architecture.md`
(frontmatter `feature: document-upload`, `stage: architecture`, `status: DONE`; nine sections) for the latest
human decisions, and update the Mermaid diagram in `README.md` between `<!-- architecture-diagram:start -->` /
`<!-- architecture-diagram:end -->` (Edit only, never Write; one `flowchart TB`; every label quoted `id["…"]`).

Latest human decisions to design in (research.md FR-45, FR-46, FR-47, NFR-39, Q-11..Q-13):
- Categories: nullable `parent_id`, exactly two levels; seeded taxonomy 56 system rows (18 top-level, 38 sub;
  list in research.md lines 126-141); own categories top-level or under a visible top-level; name unique among
  siblings, may not repeat a visible system name at same level (Q-13); document/item may reference either level;
  filter/sum by top-level includes subcategories (no recursion). UI shows Polish labels for system names.
- Item discount `discount_minor` BIGINT (absent = 0), line total stored as printed; only check
  0 <= discount <= round(q x p) and 0 <= lineTotal <= round(q x p), half up, integer only (Q-12 (b)).
- Unit of measure closed enum TINYINT: pcs=1, kg=2, g=3, l=4, ml=5, kWh=6, m3=7, h=8, service=9, other=10.

## 2. Current implementation state

architecture.md is the complete previous reviewed version (ADR-1..ADR-17) with SOME edits applied (section 3).
README.md diagram is still the OLD app-shell/rest-api version (README.md lines 53-84) — NOT updated.

## 3. Completed tasks (edits already applied to architecture.md)

- Intro "Inputs" paragraph: FR-1..FR-47, NFR-1..NFR-39, Q-1..Q-13, T-1..T-43, commit 19ff942, revision note.
- Overview ASCII: categories line ("two-level tree … searchable CategoryPicker"), Domain/Contract lines.
- `## Architecture diagram` bullets: Document node label mentions two-level categories + ExpenseQuery sums;
  added bullet that hierarchy/discount/unit change labels only.
- Context map row: "expense-insights, chat (later)" with category sums.
- Domain table: `Lines\` row (UnitOfMeasure enum, `LineAmountBound::of(Quantity,int)`: whole=intdiv(q,1000),
  frac=q%1000, bound=whole*p+intdiv(frac*p+500,1000), saturate at Money MAX if p > intdiv(MAX, whole));
  `Category\` row (parentId, `siblingScope` = parent id or `CategoryId::TOP_LEVEL_SCOPE` nil UUID,
  `CategoryCatalog::createOwn`, `CategoryScope`, `CategoryTooDeep` 422 parentId, `CategoryNameTaken` 422 name,
  invisible parent 404, same own name in scope => existing (idempotent)).
- Use cases: `CreateCategory` row rewritten (insertIgnore on `uniq_categories_owner_scope_name`, 201 first /
  200 after); `CompleteDocumentDetails` "either level"; `CategoryList` ≤ 256 rows with parentId.
- Contract section rewritten: `page(ownerId, ?categoryId, ?after, limit)`, `documentTotals`, `itemTotals`
  (COALESCE(item.category_id, document.category_id)), `CurrencyTotal`, scope via
  `CategoryRepository::scopeOf()` one query `WHERE id=? OR parent_id=?`; indexes `idx_documents_owner_status_id`
  and `idx_documents_category_owner_status`.
- Configuration: `app.documents_dir: '%kernel.project_dir%/var/documents'` (old known bug 1 fixed).

## 4. Changed files

- `docs/features/document-upload/architecture.md` (partially updated)
- this handoff

## 5. Important technical decisions (new, keep consistent)

- Category id stays UUID v7 BINARY(16) (ADR-2): 56 system rows seeded with fixed UUID v7 literals; reason: own
  categories grow per user, one id type. Update ADR-2 text "nine" -> "56 (18 top-level first, then 38 sub;
  down() deletes children before parents, then drops)".
- New ADR-18 (category hierarchy): `sibling_scope BINARY(16) NOT NULL` (= parent_id or nil UUID) because MySQL
  unique indexes ignore NULL parent_id; unique `uniq_categories_owner_scope_name (owner_id, sibling_scope, name)`
  (collation utf8mb4_0900_ai_ci = case/accent-insensitive sibling rule; system rows owner NULL protected by the
  seed); `idx_categories_parent_id (parent_id)` for FK and scope expansion; FK parent_id -> categories(id)
  RESTRICT. Depth enforced in domain; categories immutable/never moved so depth can't change. Alternatives
  rejected: generated column (schema test round-trip, same as ADR-14), closure table/recursive CTE (YAGNI, 2
  levels), SMALLINT ids.
- New ADR-19 (item bounds): LineAmountBound integer saturating arithmetic, no bcmath; line total as printed.
- documents index: REPLACE `idx_documents_category_id (category_id)` with
  `idx_documents_category_owner_status (category_id, owner_id, status)` — serves the FK and
  `owner_id=? AND status=2 AND category_id IN (…)` (range per IN value).
- Contract `itemTotals` drives from `idx_documents_owner_status_id` then items by
  `uniq_document_items_document_position`; work ∝ the owner's complete documents → risk row: insights may add a
  rollup later.
- Category create rate limit stays `catalog_create_user`.

## 6. Known bugs (still in architecture.md, from the earlier handoff)

1. nginx block (`### nginx` in Frontend components): CSP line uses deprecated `plugin-types` + `sandbox` for all
   files (browsers refuse sandboxed PDFs). Replace with `map $uri $document_csp { ~*\.pdf$ "default-src 'none';
   frame-ancestors 'none'"; default "default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox"; }`
   (map is at http level) and `add_header Content-Security-Policy $document_csp always;`, comment
   `internal; # a direct request answers 404`.
2. "File response headers" paragraph in Data contracts: same per-type CSP split (PHP sets the same values).
3. Risks row "Polyglot or active PDF…": mention CSP `default-src 'none'` (+ sandbox for images) and PDF scripts
   run only inside the browser's isolated PDF viewer.
4. ADR-5 Consequences mention "CSP sandbox" — align with per-type CSP.

## 7. Next tasks (Edit architecture.md, then README)

1. documents `types.ts` bullet: add `UnitOfMeasure` union `'pcs'|'kg'|'g'|'l'|'ml'|'kWh'|'m3'|'h'|'service'|'other'`
   + `UNIT_LABELS` ("szt.", "kg", "godz.", "usł."). (Edit was not applied.)
2. `LinesEditor` bullet: item fields description, quantity, unit Select, unit price, discount, line total as
   printed, VAT rate Select, CategoryPicker (placeholder "Document category"); client hints with same half-up
   rule on bigint. (Not applied.)
3. Replace the whole `### src/features/categories/` subsection (currently 5 lines, "Select grouped System /
   Yours") with: index.ts (`CategoryPicker`, reducer, saga, `CategoryRef`); types.ts (`CategoryDto {id,name,
   parentId,system}`, `CategoryNode`, state); `categoryLabels.ts` `SYSTEM_CATEGORY_LABELS` (56 names → Polish
   labels, fallback to name); api.ts `fetchCategories(signal)`, `createCategory({name,parentId})`; actions;
   reducer (entity adapter, upsert, reset on sessionEnded); selectors `selectCategoryTree`,
   `selectTopLevelCategories`, `selectCategoryLabel(id)` ("Paliwo — Transport"); sagas takeLeading load once,
   takeLeading create (201/200 select, 422 field errors, 404 parent gone); components `CategoryPicker`
   (react-aria ComboBox, one Section per top-level, top-level selectable as first option, subcategory
   "label — parent", aria-label names level, in-memory contains filter on label + parent label, ≤256 options,
   no request) and `AddCategoryForm` (name + optional parent Select of top-level "None: top-level"). FR-35,
   FR-45, FR-47, NFR-20. (Not applied.)
4. Data contracts: Fixed values add `unit` row (pcs=1..other=10; API "kWh" exact case), discount rule, remove
   "unit 16" from Text bounds; Endpoints: `PUT …/lines` items add `discount?` and unit enum; `GET /categories`
   → `{items:[{id,name,parentId,system}]}` (system first, then own; ≤ 256); `POST /categories` `{name,
   parentId?}` → 201 / 200 existing / 404 parent / 422 (name taken by system, too deep, limit); Representations:
   category `{id,name,system,parent:{id,name}|null}` in summary/detail; item `"unit":"pcs"`, `"discount":"0.50"`;
   list query adds `LEFT JOIN categories p ON p.id = c.parent_id`.
   Database: categories table rewrite (id, owner_id INT NULL, parent_id BINARY(16) NULL, sibling_scope
   BINARY(16) NOT NULL, name VARCHAR(50), created_at; uniq_categories_owner_scope_name, idx_categories_parent_id,
   FK parent RESTRICT; seed 56 fixed literals parents first); documents index change (section 5);
   document_items: `unit TINYINT UNSIGNED NULL COMMENT 'pcs=1, kg=2, g=3, l=4, ml=5, kWh=6, m3=7, h=8,
   service=9, other=10'`, `discount_minor BIGINT NOT NULL DEFAULT 0`.
5. Data flow: "Complete details" add category tree / create own with parentId.
6. Scalability: hot paths `GET /categories` (≤256 rows, `uniq_categories_owner_scope_name` ref_or_null),
   `POST /categories` (parent PK, own count covering prefix, findInScope on unique, insert ignore), Contract sums
   (`idx_documents_category_owner_status`, scope query PK + idx_categories_parent_id); list query adds parent
   join (eq_ref PK); load model categories ≤ 200 own + 56 system; NFR-33 EXPLAIN test also for documentTotals.
7. ADRs: update ADR-2 (56 seed), ADR-3 (add unit column), ADR-5 (CSP); add ADR-18, ADR-19 (section 5).
8. Risks: add taxonomy names permanent keys (labels in FE map); collation vs normalisation of category names;
   itemTotals cost for heavy users; look-alike own categories; fix bug 3.
9. README diagram: keep user, developer, app, users, sharedfe, proxy, identity, shared, db; add
   `uploads["src/features/uploads: background upload queue, retries, progress panel"]`,
   `documentsfe["src/features/documents: Documents page, status, drafts filter, details/items forms"]`,
   `pickers["src/features/categories + vendors: two-level category picker, vendor search"]`,
   `document["Document: documents with status, vendors, two-level categories, items, VAT lines; storage port"]`,
   `documentContract["Document Contract: ExpenseQuery (complete documents, sums by category)"]`,
   `identityContract["Identity Contract: CurrentUser"]`, `files[("Shared documents folder /app/var/documents")]`;
   edges app→uploads, app→documentsfe, uploads→documentsfe, documentsfe→pickers, all → sharedfe; proxy label
   "nginx (prod) / Vite proxy (dev): TLS, /api, 11 MB uploads, X-Accel-Redirect /_documents";
   document -->|"Contract"| identityContract, document→shared, document→db,
   document -->|"filesystem adapter writes"| files, proxy -->|"internal location reads (read-only)"| files,
   documentContract -.->|"implemented by"| document (or document --> documentContract);
   db label "MySQL: users, documents, vendors, categories (two levels), items, VAT lines, rate limits".
10. Final check: grep architecture.md for "nine", "unit VARCHAR", "idx_documents_category_id", "plugin-types",
    "TODO/TBD" and fix leftovers. End with a short summary to the user.

## 8. Exact place where work was interrupted

Just after the Contract + Configuration edits. The three frontend edits of next tasks 1-3 were attempted but
NOT applied (blocked by the handoff hook). Nothing in Data contracts, Data flow, Scalability, ADRs, Risks or
README has been changed for this revision yet.
