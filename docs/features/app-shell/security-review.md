---
feature: app-shell
stage: security
status: PASS
findings: { critical: 0, high: 0, medium: 2, low: 2 }
---

# Security review: app-shell

## Summary

**Result: PASS.** There are no critical or high findings.

The feature is frontend-only. Nothing under `backend/` differs from `main`. It adds no endpoint, so there is no new authentication, authorisation or object-level access surface. The only other non-`src` change is one `color-scheme` meta tag in `frontend/index.html`. The feature uses three existing endpoints: `POST /api/login_check`, `GET /api/me` and `POST /api/logout`. The existing `SessionTest` and `ApiErrorsTest` integration tests prove them (be-changes.md).

What was checked:

- **Session handling (A07, A02).** The JWT stays only in the `__Host-jwt` cookie.
  - The cookie is `HttpOnly`, `Secure` and `SameSite=Strict`; `SessionTest` proves the flags and that the sign-in body is empty.
  - `frontend/src/shared/api/client.ts` sets no `Authorization` header and handles no token.
  - `frontend/src/features/users/api.ts` never reads the token from a response.
  - Nothing in `frontend/src` reads `localStorage`, `sessionStorage` or `document.cookie` (grep).
  - `users.spec.ts` asserts the cookie flags, that `document.cookie` holds no token and that storage is empty.
  - Sign-out resets the whole users slice to `signedOut` (`reducer.ts:62`), so no previous user's data stays in memory.
- **CSRF (A01).** State changes use `POST` only: login is `api.post` with a JSON body, and logout is `api.post`. `GET /api/me` only reads. `logoutRequiresPost` proves that `GET /api/logout` returns 405.
- **Open redirect (A01).** `RequireSignedOut.tsx:12-21` reads no query parameter and always navigates to `HOME_PATH`. Two tests prove that `?redirect=https://example.com` cannot leave the app: `users.spec.ts:131` and `app.spec.ts:131`.
- **Route guards (A01).** `SessionGate` renders no route until `GET /api/me` answers. `RequireSignedIn` guards every page in `APP_PAGES`. Authorisation is still enforced by the API (401 without a cookie). The client-side guards are only for user experience, which is correct.
- **XSS (A03).** Every dynamic value is rendered as a React text node:
  - the user's email in `UserMenu.tsx:23`;
  - the server's 401 `message` in `LoginForm.tsx:51` through `Alert`;
  - fixed strings in the sagas.

  No `dangerouslySetInnerHTML`, `innerHTML`, `eval` or `window.location` sink is used, and no `href` is built from data. The only `href` is the constant `#main-content` in `SkipLink.tsx:9`.
- **Error and information disclosure (A04, A09).**
  - `apiFailure.ts` classifies failures. Apart from the 401 sign-in message, the sagas show only fixed messages, never server details or stack traces.
  - There are no `console.*` calls in `src` (ESLint `no-console`).
  - The password lives only in `LoginForm` local state and the `loginRequested` payload. No reducer case stores it (`reducer.ts:37-40`).
- **Secrets (A02, A05).** There are no secrets in code or the client bundle. `vite.config.ts` reads only `DEV_TLS_DIR`, a path used at dev-server start and not exposed through `import.meta.env`.
- **Third-party origins (A08).** The new runtime libraries (react-aria-components, react-router, lucide-react) are bundled, so no CDN or remote font is loaded. `users.spec.ts` asserts that every request goes to the app origin.
- **Dependencies (A06).**

  | Command | Result |
  |---|---|
  | `docker compose run --rm frontend npm audit --omit=dev` | found 0 vulnerabilities |
  | `docker compose run --rm frontend npm audit` | found 0 vulnerabilities |
  | `docker compose run --rm backend composer audit` | No security vulnerability advisories found |

- **Uploads.** This feature has no file upload (document-upload is a later feature), so there is no file type, size or storage surface to review.

Two medium findings are existing hardening gaps. The plan (`plan.md:15`, `plan.md:168`) and architecture ADR-11 put them out of scope with the human's approval, so they do not block this gate. They are listed so that a later feature picks them up before uploads add more attack surface.

## Findings

- [medium] backend/config/packages/security.yaml:18 — A07 Identification and Authentication Failures — `json_login` has no login throttling, so passwords can be brute-forced or sprayed without limit. This gap already exists and was put out of scope with the human's approval (plan.md:168, ADR-11) — add Symfony `login_throttling` (per IP and per username), with a 429 state on the sign-in page, in a follow-up feature.
- [medium] frontend/nginx.conf:10 — A05 Security Misconfiguration — the production server sends no security headers: no `Content-Security-Policy` (`frame-ancestors`), `Strict-Transport-Security`, `X-Content-Type-Options: nosniff` or `Referrer-Policy`. The sign-in page can therefore be framed (clickjacking), and nothing limits the damage of a future XSS. This gap already exists and was put out of scope (plan.md:15, ADR-11) — add these headers in nginx in a follow-up, before document-upload adds untrusted files.
- [low] frontend/src/app/store.ts:14 — A05 Security Misconfiguration — `configureStore` leaves `devTools` at its default, which is enabled in production builds. With the Redux DevTools extension installed, the `loginRequested` action log shows the typed password in plain text, for example on a shared machine — set `devTools: import.meta.env.DEV`.
- [low] docs/features/app-shell/fe-changes.md:16 — A01 Broken Access Control (documentation accuracy) — fe-changes.md says that a `redirect` parameter "can only point inside the app" and that `RequireSignedOut` follows "a same-origin `redirect`". The code reads no redirect parameter at all (`RequireSignedOut.tsx:8-21`), which is safer. A reader could add a redirect feature believing one is already validated — correct the wording in fe-changes.md (line 16 and the `RequireSignedOut.tsx` entry under "Changed files").
