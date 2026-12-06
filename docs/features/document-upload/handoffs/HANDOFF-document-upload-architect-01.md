# Handoff: document-upload, architect, 01

## 1. Project goal

Run the "architecture" stage for feature `document-upload` (bulk background upload of receipts,
invoices and bills as draft documents with status `details_missing`, completed later to `complete`;
idempotent uploads; OCR-ready status). Output: `docs/features/document-upload/architecture.md`
(frontmatter `status: DONE`) plus an updated Mermaid diagram in `README.md` between
`<!-- architecture-diagram:start -->` and `<!-- architecture-diagram:end -->`.

## 2. Current implementation state

- `architecture.md` is **written and complete** (all required sections, 19 ADRs, `status: DONE`).
  Do not rewrite it.
- `README.md` diagram is **NOT yet updated**. Its `## Architecture diagram` section in
  `architecture.md` already describes the intended change, so the README edit must match it.

## 3. Completed tasks

- Read research.md, plan.md, correctness-matrix.md, README.md and the relevant backend/frontend code.
- Wrote `docs/features/document-upload/architecture.md`.

## 4. Changed files

- `docs/features/document-upload/architecture.md` (new)
- this handoff file

## 5. Important technical decisions (all in architecture.md)

Context `Document` (+ `DocumentContract` with `ExpenseQuery`), `Identity/Contract/CurrentUser`,
Shared additions (ValidationFailed, ResourceNotFound, ApiProblem, ApiError reason/violations,
SameOriginRequestSubscriber), endpoints under `/api/documents`, `Idempotency-Key` header,
FE module `src/features/documents` with saga upload queue (3 workers), `UploadPanel` in AppLayout,
files on the `documents` volume `/app/var/documents`.

## 6. Known bugs

None.

## 7. Next tasks

1. Edit `README.md` with the `Edit` tool (never `Write`), only between the markers. Replace the
   block from `    subgraph FE["Frontend: React SPA"]` through the line `    identity --> db`
   (README lines ~59-82) with:

```
    subgraph FE["Frontend: React SPA"]
        app["src/app: router, route guards, app layout, navigation (Dashboard, Documents), dashboard and not-found pages"]
        users["src/features/users: sign-in page, session check, user menu, sign-out"]
        documents["src/features/documents: Documents page (draft or complete status, needs-details filter and count), details form, background upload queue (3 at a time, retries, Idempotency-Key), progress panel"]
        sharedfe["src/shared: design system (SCSS tokens as CSS custom properties, light/dark themes, CSS Modules, React Aria components), API client, API failure kinds"]
    end

    proxy["nginx (prod) / Vite proxy (dev): one origin, TLS, /api, 11 MB body limit"]

    subgraph BE["Backend: Symfony REST API under /api"]
        identity["Identity: users, sessions (/api/sessions), current user (/api/users/me), __Host-jwt cookie auth; Contract: CurrentUser id"]
        document["Document: documents as drafts (details missing) or complete, idempotent upload, owner-only access, file storage port; Contract: complete documents as expenses"]
        shared["Shared kernel: JSON errors with field violations, same-origin check, OpenAPI 3.1 document from code attributes, Swagger UI and spec at /api/docs (dev only)"]
    end

    db[("MySQL")]
    files[("documents volume: /app/var/documents (uploaded files)")]

    user --> app
    app -->|"public API (index.ts)"| users
    app -->|"public API (index.ts)"| documents
    documents -->|"sessionEnded (public API)"| users
    app --> sharedfe
    users --> sharedfe
    documents --> sharedfe
    sharedfe -->|"HTTPS /api + __Host-jwt cookie"| proxy
    developer -->|"HTTPS /api/docs (dev only)"| proxy
    proxy -->|"FastCGI (prod) / HTTP (dev)"| BE
    identity -->|"error schema, OpenAPI attributes"| shared
    document -->|"Identity Contract: CurrentUser"| identity
    document -->|"error schema, OpenAPI attributes"| shared
    identity --> db
    document -->|"documents table (Doctrine)"| db
    document -->|"filesystem adapter"| files
```

2. Then end the stage with a short summary to the user (no other work).

## 8. Exact place where work was interrupted

The `Edit` of `README.md` (step 7.1) was blocked by the handoff hook before it ran; README is unchanged.
