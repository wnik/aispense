---
feature: document-upload
stage: security
status: PASS
findings: { critical: 0, high: 0, medium: 0, low: 3 }
---

# Security review: document-upload (fix iteration 3)

## Summary

I reviewed the backend `Document` context, the shared HTTP layer it adds (`SameOriginRequestSubscriber`, `JsonBody`, `ApiExceptionSubscriber`, `ApiCacheControlSubscriber`), the configuration (`security.yaml`, `framework.yaml` rate limiters, `zz-uploads.ini`, `Dockerfile`), `frontend/nginx.conf`, the compose mounts, and the frontend `documents` and `uploads` modules plus the shared API client. I checked them against OWASP Top 10 2021 and the session, CSRF and upload rules in `AGENTS.md`. There are **no critical, high or medium findings**, so the gate passes. The three low findings below are hardening only.

**Dependencies**
- `docker compose run --rm backend composer audit`: "No security vulnerability advisories found."
- `docker compose run --rm frontend npm audit`: "found 0 vulnerabilities".

**Authentication and session (A07)**
- Every new route is under `^/api`, which `security.yaml:37` restricts to `IS_AUTHENTICATED_FULLY` in the stateless JWT firewall. `AccessControlTest::testEveryRouteNeedsASession` sweeps all the new routes.
- Authentication still uses only the `__Host-jwt` cookie. No new code sets, reads or returns a token.
- The frontend client (`frontend/src/shared/api/client.ts`) handles no token. A search of `frontend/src` found no `localStorage`, `sessionStorage`, `document.cookie` or `Authorization` header.

**Object-level authorization (A01)**
- Every document lookup is owner-scoped:
  - `DoctrineDocumentRepository::findOwned`/`lockOwned` report another owner's document as `null`, which becomes 404.
  - The list, summary and detail SQL all filter on `d.owner_id`.
  - `findByIdempotencyKey` is keyed by `(owner_id, idempotency_key)`.
- Vendors (`DoctrineVendorRepository::exists`, `DbalVendorSearch`) and categories (`findVisible`, `countVisible`: owner or system) are also checked against the owner. That includes item categories in `ReplaceDocumentLines` and the parent in `CreateCategory`.
- Owner fields sent by the client are ignored (`AccessControlTest::testOwnerFieldsSentByTheClientAreIgnored`).
- The status is derived on the server, never taken from the client.
- The `ExpenseQuery` contract returns only the caller's complete documents.

**Injection (A03)**
- All SQL uses bound parameters. The only concatenated parts are integers clamped with `max()`, `LIMIT` values, and index names picked from constants.
- The vendor prefix search escapes `%`, `_` and `\` before `LIKE` (`DbalVendorSearch.php:29`).
- Cursors are base64url JSON. They are depth-limited, versioned and UUID-validated, and owner scoping applies whatever the cursor holds.
- JSON bodies are capped at 256 KiB with depth 16 (`JsonBody`).

**Uploads as untrusted input (A04/A05/A08)**
- Size limits are enforced at every layer:
  - nginx `client_max_body_size 11m`
  - PHP `upload_max_filesize=10M`, `post_max_size=11M`, `max_file_uploads=2`
  - the domain `StoredFile::MAX_BYTES = 10 485 760`; empty files are refused
- The type comes from the content's leading bytes (`MediaType::fromSignature`), never from the name or the client's `Content-Type`.
- The storage key is generated on the server (`Y/m/<uuid v7>.<ext from detected type>`). `LocalFileStorage::pathOf` validates it against `#^\d{4}/\d{2}/[0-9a-f-]{36}\.(jpg|png|pdf)$#D`, so path traversal through the client file name is impossible (`UploadDocumentTest::testClientFileNamesNeverChooseTheStoragePath`).
- The client file name is used only for display. It is reduced to a basename, stripped of control and format characters, checked for valid UTF-8 and cut to 255 characters (`StoredFile::displayName`). For `Content-Disposition` it is encoded through `HeaderUtils::makeDisposition` with an ASCII fallback (`DocumentFileTest::testAFileNameCannotInjectHeaders`).
- Files are stored outside the web root, in the shared `DOCUMENTS_DIR` folder at `/app/var/documents`. The folder is git-ignored (`/storage/` in `.gitignore`) and mounted read-only into nginx.
- Downloads are served only through the `internal` location `/_documents/` after the backend's owner check (`X-Accel-Redirect`). A direct request gets 404.
- Every download carries:
  - a fixed `Content-Type` from the detected type
  - `X-Content-Type-Options: nosniff`
  - `Cache-Control: private, no-store`
  - a restrictive CSP: images get `default-src 'none'; img-src 'self'; frame-ancestors 'none'; sandbox`; PDFs get `default-src 'none'; frame-ancestors 'none'`, because browsers refuse to render sandboxed PDFs

**CSRF and HTTP methods**
- No state change happens on `GET`. Writes use `POST`/`PATCH`/`PUT`/`DELETE`.
- `SameOriginRequestSubscriber` runs before the firewall and refuses any write that carries `Sec-Fetch-Site` other than `same-origin`, or a foreign `Origin` (`AccessControlTest::testCrossSiteWritesAreRefused`).
- The Vite dev proxy keeps `changeOrigin: false`, so dev behaves like production.

**Rate limiting and resource protection (A04)**
- Per-user and per-IP token buckets limit uploads. Per-user limits cover file downloads and the creation of vendors and categories.
- The limiter state is shared in the database cache, so every replica counts against the same limits. A 429 carries `Retry-After`.
- The client IP is `REMOTE_ADDR`, which comes from nginx over FastCGI and is not taken from a header the client controls.

**Logging and secrets (A09/A02)**
- Log contexts hold only ids, sizes, media type, reason codes and outcomes. They never include file names, vendor names, NIPs, amounts or addresses (`UploadSafetyTest::testTheLogsHoldIdsButNoPersonalData`).
- The unhandled-exception log records the class and path, not the message.
- `display_errors=Off` stops PHP warnings from leaking into responses.
- No secrets are in the new code, configuration or frontend bundle.

**XSS (A03, frontend)**
- React renders every user-controlled value, such as `fileName`, vendor and category names, as text. There is no `dangerouslySetInnerHTML`.
- File links are built with `encodeURIComponent(id)` and a fixed disposition value. The "view" link uses `rel="noopener noreferrer"`.

## Findings

- [low] backend/src/Document/Infrastructure/Persistence/Doctrine/DoctrineDocumentRepository.php:35 — A01 Broken Access Control — `lockOwned()` takes the `PESSIMISTIC_WRITE` row lock on the document id first and checks the owner only afterwards, so a user who knows another user's document id can make the server lock that row for the length of their own rejected transaction (nothing leaks, because the answer is still 404, and UUID v7 ids are not guessable, so the impact is negligible) — required action: lock only owned rows by putting the owner in the locking query, e.g. `SELECT … WHERE id = ? AND owner_id = ? FOR UPDATE`.
- [low] backend/src/Document/Domain/File/MediaType.php:17 — A04 Insecure Design — the content check compares only the leading signature bytes (`FF D8 FF`, the PNG magic, `%PDF-`), so a file with a valid prefix and arbitrary content after it is accepted and stored; serving is safe (fixed `Content-Type`, `nosniff`, and CSP with a sandbox for images), but the upcoming document-ocr worker will parse these files — required action: in document-ocr, treat stored files as hostile input, parse them in the worker with bounded time and memory, and reject files that do not decode as the detected type; no change is needed in this feature.
- [low] backend/src/Document/Infrastructure/Http/UploadDocumentController.php:30 — A01 Broken Access Control (CSRF) — `POST /api/documents` takes `multipart/form-data`, a CORS "simple" content type, instead of a JSON body; the architecture requires it to stream 10 MB files, and cross-site use is blocked three ways: the `SameSite=Strict` cookie, `SameOriginRequestSubscriber` (`Sec-Fetch-Site`/`Origin`), and the required `Idempotency-Key` request header, which an HTML form cannot send and which forces a CORS preflight for `fetch` — required action: keep the `Idempotency-Key` requirement and `AccessControlTest::testCrossSiteWritesAreRefused` covering the upload route; never make the header optional, and never accept a form-encoded body on the JSON endpoints.
