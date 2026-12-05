# Handoff: app-shell, fe-implementer, 04

## 1. Project goal

Run the `fe` stage for feature `app-shell` (fix iteration 0). Deliver in `frontend/`: SCSS design system,
shared UI on react-aria-components (RAC), redesigned sign-in, routing with guards (react-router),
authenticated layout (sidebar desktop / modal drawer mobile, user menu with sign-out), dashboard empty
state, not-found page, Playwright e2e tests for every FE row of `correctness-matrix.md`, `npm run qa`
clean, then `docs/features/app-shell/fe-changes.md` (frontmatter `feature: app-shell`, `stage: fe`,
`status: DONE` or BLOCKED; sections Summary, Changed files, Tests, Static analysis, Task coverage; plus
the T-18 docs: tokens in `src/shared/ui/styles/_tokens.scss`, emitted as custom properties
`--<group>-<name>` with `light-dark()` by `_theme.scss` (`global.scss` imported once by `main.tsx`);
list of shared components (folders under `src/shared/ui/`: alert, app-shell (AppShell, MenuDrawer),
brand, button, card, empty-state, loading-status, nav-list, page, popover-dialog, public-shell,
skip-link, text-field, text-link, styles); how to add a page = page component in `src/app/pages/` +
one `APP_PAGES` entry in `src/app/navigation/appPages.ts`, no layout change; new deps
react-aria-components, react-router, lucide-react, dev sass-embedded, lightningcss, install command
`docker compose run --rm frontend npm install`; the `vite build` gzip size table: initial JS
<= 250 KB gzip, all CSS <= 10 KB gzip).

Sources: `architecture.md` lines 142-419, `correctness-matrix.md` (FE rows lines 23-100), `plan.md`
T-2..T-19 (Task coverage). Handoffs 01-03 hold earlier details.

## 2. Current implementation state

All source code is written. All e2e specs are written. Last full run: 80 passed / 4 failed. After that
run, 3 of the 4 were fixed and verified (app.spec back-after-sign-out; 320px banner overflow fixed in
SCSS). Only remaining failure: `responsive.spec.ts` "the dashboard and its menus fit the width, and
sign-out works" at 320px and 360px. RAC's screen-reader-only `<button aria-label="Dismiss">` inside
the open mobile drawer is not in the viewport (it is clipped by a 1px VisuallyHidden parent).
NOT done yet: the fix below (§8), a full green e2e run, build/format/lint/qa, fe-changes.md.

**BLOCKER, still unresolved:** `frontend/src/app/App.tsx` and `frontend/src/app/styles.css` still exist
(checked with Glob this session). They are obsolete: nothing imports them, but App.tsx imports exports
that were removed, so `tsc`/`npm run qa`/`npm run build` will fail; styles.css is forbidden plain CSS.
Host `rm` via Bash was denied AGAIN this session (don't-ask mode). Do not work around it with docker.
If they still exist at the end, write fe-changes.md with `status: BLOCKED`, `escalate_to: human`,
`blocked_reason`: "Delete the obsolete frontend/src/app/App.tsx and frontend/src/app/styles.css (rm is
denied to the agent); npm run qa fails on them until then." Still run qa and report the exact errors.

## 3. Completed tasks

- Handoff 03 §6 edits to `e2e/app.spec.ts` applied (dataset flag instead of sessionStorage,
  `fillSignInForm`, import).
- `app.spec.ts` "after sign-out, back shows no protected content": now signIn → goto /no-such-page →
  click "Go to the dashboard" → sign out → back (not-found, no nav, no email) → back → /login. PASSES.
  Reason: sign-in and sign-out replace history entries; goto of the same URL also replaces.
- New helpers in `e2e/helpers.ts`: `menuButton(page)` (Menu, exact, includeHidden), `openMobileMenu`
  (returns dialog "Menu"), `tabTo(page, target, limit=15)` (Tab until focused + `expectVisibleFocus`),
  `focusDocumentStart(page)` (body tabIndex -1, focus, remove attribute).
- New `e2e/layout.spec.ts` (FR-13, FR-14 ×2, FR-15 sidebar+drawer, FR-18, FR-19 ×2, NFR-4 landmarks
  desktop+mobile, NFR-4 skip link, NFR-2 Escape on user menu and drawer): ALL PASS.
- New `e2e/keyboard.spec.ts` (NFR-2 keyboard journey desktop + mobile): PASS.
- New `e2e/accessibility.spec.ts` (NFR-1/FR-2: axe light+dark for 10 states: sign-in, sign-in error,
  sign-in loading, session-check loading, session-check error, dashboard, open mobile menu, open user
  menu, sign-out error, not-found; screenshot attached per state): ALL 20 PASS.
- New `e2e/design-system.spec.ts` (FR-1 tokens, FR-2 live theme switch + storage 0, NFR-1 1.4.11
  contrast of field border/focus outline/nav icon in both themes, FR-3 keyboard + visible focus on
  fields, submit, Try again, Account, Menu in both themes): ALL PASS.
- New `e2e/responsive.spec.ts` (NFR-6: no horizontal scroll at 320/360/1280 for sign-in ± error,
  dashboard, open mobile menu, open user menu, not-found; controls reachable at 320/360 incl. Sign out;
  120-char email at 320/360 via `menu.getByText(EMAIL, { exact: true }).evaluate(textContent=...)`,
  `ariaSnapshot()` contains it). All pass except the Dismiss issue.
- SCSS fix for the 320px overflow (was 32px): `src/shared/ui/app-shell/AppShell.module.scss` `.banner`
  now `flex-wrap: wrap; gap: space 2; padding: space 2 space 3`, and from md up `gap: space 3; padding:
  space 2 space 4`. `src/shared/ui/button/Button.module.scss` ghost variant `padding-inline: space 3`.

## 4. Changed files

Earlier handoffs: package.json, package-lock.json, index.html, vite.config.ts, eslint.config.js
(NO_CSS_IMPORTS only), everything under `src/shared/ui/`, `src/shared/api/apiFailure.ts`, all of
`src/features/users/` (types, redux/*, components/LoginForm(+scss), SignInPage, SessionGate,
UserMenu(+scss), index.ts), `src/main.tsx`, `src/app/routing/{paths.ts,AppRoutes.tsx,
RequireSignedIn.tsx,RequireSignedOut.tsx}`, `src/app/navigation/appPages.ts`,
`src/app/layout/AppLayout.tsx`, `src/app/pages/{DashboardPage.tsx,NotFoundPage.tsx}`,
`e2e/helpers.ts`, `e2e/app.spec.ts`, `e2e/users.spec.ts`.
This session: `e2e/app.spec.ts`, `e2e/helpers.ts`, new `e2e/layout.spec.ts`, `e2e/keyboard.spec.ts`,
`e2e/accessibility.spec.ts`, `e2e/design-system.spec.ts`, `e2e/responsive.spec.ts`,
`src/shared/ui/app-shell/AppShell.module.scss`, `src/shared/ui/button/Button.module.scss`.
To delete (blocked): `src/app/App.tsx`, `src/app/styles.css`. `store.ts`, `rootSaga.ts` unchanged.

## 5. Important technical decisions

- Session-check delay uses `page.route('**/api/me')` + timeout + `route.continue()` (real answer, not
  a stub); CDP throttling on reload would slow every Vite module. Sign-in/out slowness uses CDP
  throttling after load. Explain this in fe-changes.md (no `route.fulfill` anywhere).
- Responsive "controls reachable" skips controls that are not drawn (screen-reader-only: RAC Dismiss,
  skip link until focused).
- Running e2e: ALWAYS `docker compose -f docker-compose.e2e.yml down -v` before a new run, otherwise
  the backend fails with "A user with this e-mail address already exists". Single file:
  `docker compose -f docker-compose.e2e.yml run --rm e2e npx playwright test e2e/responsive.spec.ts`
  (`-g` cannot contain `›`; use `-g "320px.*dashboard"`). Bash redirection to the scratchpad and
  `run_in_background` were denied; run in the foreground and pipe to `grep`/`tail`.
- A full run takes ~32s of tests (84 tests) plus stack start.

## 6. Known bugs

- The Dismiss failure in responsive.spec.ts (fix in §8).
- `helpers.ts` `tabTo` calls `expectVisibleFocus`, which is declared further down in the file. If
  ESLint reports no-use-before-define, move `tabTo`/`focusDocumentStart` below `expectVisibleFocus`.
- qa not run yet: expect Prettier reformatting in the new specs (run `npm run format`, `npm run
  lint:fix`), and possibly lint findings in e2e (e.g. sonarjs, unnecessary conditions).

## 7. Next tasks

1. Apply §8 edit, rerun `e2e/responsive.spec.ts` (down -v first).
2. Glob for `src/app/App.tsx` / `src/app/styles.css`.
3. `docker compose run --rm frontend npm run format`, `... npm run lint:fix`, `... npm run qa` and fix
   everything except errors caused by App.tsx/styles.css; `docker compose run --rm frontend npm run
   build` (copy the gzip size table; build fails only if App.tsx is still compiled — it is not imported,
   so vite build should work; tsc in qa will still fail on it).
4. Full run: `docker compose -f docker-compose.e2e.yml down -v`, then
   `docker compose -f docker-compose.e2e.yml run --rm --build e2e`, then `down -v`. Record pass/fail
   counts.
5. Write `docs/features/app-shell/fe-changes.md` (Task coverage maps T-2..T-19 to spec files:
   users.spec (FR-4/5/6, FR-11, FR-16/17, NFR-7/8/9, NFR-15), app.spec (FR-7..FR-12, NFR-3/4 titles),
   layout.spec, keyboard.spec, accessibility.spec, design-system.spec, responsive.spec). BLOCKED/human
   if the two obsolete files remain.

## 8. Exact place where work was interrupted

About to edit `frontend/e2e/responsive.spec.ts` function `isDrawn`: replace its body with an ancestor
walk, so a control counts as not drawn when it or any ancestor has width <= 1, height <= 1 or
bottom <= 0:

```ts
return control.evaluate((element) => {
    for (let node: Element | null = element; node !== null; node = node.parentElement) {
        const box = node.getBoundingClientRect();
        if (box.width <= 1 || box.height <= 1 || box.bottom <= 0) {
            return false;
        }
    }
    return true;
});
```

Caution: `html`/`body` have full size, so the walk is safe; the open drawer's modal overlay is
full-screen.
