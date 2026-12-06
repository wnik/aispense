# Handoff: document-upload, architect, 02 (2026-12-06)

## 1. Project goal

Finish the "architecture" stage for `document-upload`: `docs/features/document-upload/architecture.md`
(frontmatter `feature: document-upload`, `stage: architecture`, `status: DONE`; nine sections) plus the
Mermaid diagram in `README.md` between `<!-- architecture-diagram:start -->` / `<!-- architecture-diagram:end -->`
(Edit only, never Write; one `flowchart TB`; every label quoted `id["…"]`).

## 2. Current implementation state

- `architecture.md` is **fully rewritten** (new version, all 9 sections, ADR-1..ADR-17, scale section,
  data contracts, data flow). It is complete except for 4 small corrections below (none applied yet).
- `README.md` diagram is **NOT updated yet** (still app-shell/rest-api version at README.md lines 53-84).

## 3. Completed tasks

- Read handoff 01, research.md (FR-1..FR-44, NFR-1..NFR-38), plan.md (T-1..T-40), matrix IDs (FR/NFR only),
  deptrac.yaml (Domain and Contract depend on nothing; Application only Domain/Contract/PSR),
  deptrac.contexts.yaml, composer.json, nginx.conf, ApiError.php, users migration (users.id INT), e2e compose
  (e2e runs APP_ENV=dev + Vite), frontend package.json (react-aria-components ^1.23).
- Wrote the new architecture.md.

## 4. Changed files

- `docs/features/document-upload/architecture.md` (rewritten)
- this handoff

## 5. Important technical decisions (already in architecture.md)

Context `Document` (+ `DocumentContract`), Identity `Contract/CurrentUser`; ids UUID v7 BINARY(16) incl.
categories (fixed seed literals); TINYINT via custom DBAL `tinyint` type + `mapping_types`; Money + Iso4217
map + `GET /api/currencies`; magic bytes (no fileinfo); nginx `fastcgi_request_buffering on` (ADR-6);
`app.file_delivery` x_accel (prod, test) / stream (dev); idempotency unique (owner_id, idempotency_key) +
sha256 → 200 replay / 409; file-first then row; delete row-first; sweeper CLI by PK lookup; items/VAT lines
via DBAL batch with schema-only mapped rows (ADR-10); keyset id DESC, capped draft count 10 000 on
`/api/documents/summary`; rate limiter on DBAL cache; SameOriginRequestSubscriber; vendors via
`POST /api/vendors` find-or-create (untaxed_name_key unique), details reference vendorId only;
FE modules uploads → documents → categories, vendors; app/pages/DocumentsPage composes.

## 6. Known bugs (in architecture.md, still to fix)

1. Backend Configuration bullet: `app.documents_dir: '%env(default:app.documents_dir_default:DOCUMENTS_DIR_IN_CONTAINER)%'`
   is nonsense → replace with `app.documents_dir: '%kernel.project_dir%/var/documents'` (= `/app/var/documents`,
   the mount of host `DOCUMENTS_DIR`, FR-27).
2. nginx block: CSP uses deprecated `plugin-types` and `sandbox` for all files; browsers refuse sandboxed PDFs.
   Replace with a `map $uri $document_csp` (pdf: `default-src 'none'; frame-ancestors 'none'`; default:
   `default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox`) and `add_header Content-Security-Policy $document_csp always;`
   plus comment `internal; # a direct request answers 404`.
3. "File response headers" paragraph in Data contracts: same per-type CSP split.
4. Risks table row "Polyglot or active PDF…": mention CSP `default-src 'none'` (+ sandbox for images) and that
   PDF scripts run only inside the browser's isolated PDF viewer.

## 7. Next tasks

1. Apply the 4 fixes above with Edit.
2. Edit README.md diagram (only between markers): keep user, developer, app, users, sharedfe, proxy, identity,
   shared, db; add `uploads["src/features/uploads: …"]`, `documentsfe["src/features/documents: …"]`,
   `pickers["src/features/categories + vendors: …"]`, `document["Document: documents with status, vendors,
   categories, items, VAT lines; storage port"]`, `documentContract["Document Contract: ExpenseQuery"]`,
   `identityContract["Identity Contract: CurrentUser"]`, `files[("Shared documents folder /app/var/documents")]`;
   edges: app→uploads, app→documentsfe, uploads→documentsfe, documentsfe→pickers, proxy label "nginx (prod):
   TLS, /api FastCGI, 11 MB uploads, X-Accel-Redirect /_documents" ; document→identityContract ("Contract"),
   document→shared, document→db, document -->|"filesystem adapter writes"| files, proxy -->|"internal location
   reads (read-only)"| files; db label "MySQL: users, documents, vendors, categories, items, VAT lines, rate limits".
3. End with a short summary to the user (mention handoff 01 matched the artifacts).

## 8. Exact place where work was interrupted

architecture.md written; was applying the 4 Edit fixes (none applied). README not touched.
