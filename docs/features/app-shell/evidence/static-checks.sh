#!/bin/sh
# Static checks for the app-shell correctness matrix (verify stage).
# Run from the repository root:
#   docker compose run --rm -v ./docs:/docs frontend sh /docs/features/app-shell/evidence/static-checks.sh
# Output: /docs/features/app-shell/evidence/static-checks.txt
# The container has BusyBox grep (no --include), so file sets are selected with find.
# Every search prints its matches; "(no matches)" means the search found nothing.

OUT=/docs/features/app-shell/evidence/static-checks.txt
cd /app || exit 1

search() {
    title="$1"
    shift
    echo "### $title"
    echo "\$ $*"
    result=$("$@" 2>&1)
    if [ -z "$result" ]; then echo "(no matches)"; else echo "$result"; fi
    echo
}

# grep_in <find -name pattern(s) as a find expression string> <grep args...>
grep_in() {
    expr="$1"
    shift
    eval "find src -type f \\( $expr \\) ! -name _tokens.scss" | xargs grep -nE "$@"
}

{
    echo "# Static checks — app-shell (verify stage)"
    echo "Run at: $(date -u +%Y-%m-%dT%H:%M:%SZ), working directory /app (frontend)"
    echo

    echo "## FR-1 Design literals only in the token definition (src/shared/ui/styles/_tokens.scss)"
    search "Colour literals (hex, rgb, hsl, oklch) in .scss/.ts/.tsx outside _tokens.scss" \
        grep_in "-name '*.scss' -o -name '*.ts' -o -name '*.tsx'" "#[0-9a-fA-F]{3,8}([^0-9a-zA-Z_-]|$)|rgba?\(|hsla?\(|oklch\("
    search "Named colours in colour properties of .scss outside _tokens.scss" \
        grep_in "-name '*.scss'" -i "(color|background|border|fill|stroke|outline)[a-z-]*[[:space:]]*:[^;]*(white|black|red|blue|green|gray|grey|yellow|orange|purple|pink)([^a-z-]|$)"
    search "px / rem / em literals in .scss/.ts/.tsx outside _tokens.scss and _breakpoints.scss" \
        sh -c "find src -type f \( -name '*.scss' -o -name '*.ts' -o -name '*.tsx' \) ! -name _tokens.scss ! -name _breakpoints.scss | xargs grep -nE '[0-9]+(\.[0-9]+)?(px|rem|em)([^a-zA-Z]|$)'"
    search "font-family / box-shadow / border-radius values that are not token references (outside _tokens.scss)" \
        sh -c "find src -type f -name '*.scss' ! -name _tokens.scss | xargs grep -nE '^[[:space:]]*(font-family|box-shadow|border-radius)[[:space:]]*:' | grep -vE ':[[:space:]]*(var\(|ds\.|token\(|\\\$|0;|none;|inherit;)'"
    search "Token and theme partials" ls -1 src/shared/ui/styles

    echo "## FR-3 Shared components: dependency direction and importers"
    search "src/shared imports from features or app" \
        sh -c "grep -rnE \"from '@/(features|app)|from '(\.\./)+(features|app)\" src/shared"
    for dir in src/shared/ui/*/; do
        name=$(basename "$dir")
        [ "$name" = "styles" ] && continue
        search "Importers of @/shared/ui/$name (outside its own folder)" \
            sh -c "grep -rln '@/shared/ui/$name/' src | grep -v '^src/shared/ui/$name/'"
    done
    search "Views importing shared controls (sign-in, layout, dashboard)" \
        grep -nE "^import .*@/shared/" src/features/users/components/LoginForm.tsx src/features/users/components/SignInPage.tsx src/features/users/components/UserMenu.tsx src/app/layout/AppLayout.tsx src/app/pages/DashboardPage.tsx

    echo "## FR-6 Sign-in error mapping, NFR-8 sign-out outcome"
    search "sagas.ts (full)" cat -n src/features/users/redux/sagas.ts
    search "apiFailure.ts (full)" cat -n src/shared/api/apiFailure.ts
    search "statusText shown anywhere" grep -rn "statusText" src

    echo "## FR-18 Destinations declared in one place"
    search "appPages.ts (full)" cat -n src/app/navigation/appPages.ts
    search "APP_PAGES users" grep -rn "APP_PAGES" src
    search "Destination paths or labels named in layout components" \
        grep -rnE "Dashboard|Documents|Insights|'/'" src/shared/ui/app-shell src/shared/ui/nav-list src/app/layout

    echo "## NFR-9 No unsanitised HTML, console, secrets, stored password"
    search "dangerouslySetInnerHTML / innerHTML / eval" grep -rnE "dangerouslySetInnerHTML|innerHTML|eval\(" src
    search "console calls" grep -rnE "console\." src
    search "Storage and document.cookie access" grep -rnE "localStorage|sessionStorage|document\.cookie" src
    search "Secret-like strings" grep -rniE "(api[_-]?key|secret|private[_-]?key|BEGIN [A-Z ]*KEY|passwd[[:space:]]*=|token[[:space:]]*=[[:space:]]*['\"])" src
    search "password in state types, reducer, selectors (types.ts:4 is the Credentials form input, not UsersState)" \
        grep -niE "password" src/features/users/types.ts src/features/users/redux/reducer.ts src/features/users/redux/selectors.ts
    search "ESLint rules react/no-danger and no-console in eslint.config.js" grep -nE "no-danger|no-console" eslint.config.js

    echo "## NFR-11 / NFR-12 / NFR-13 suppressions, file types and naming"
    search "Suppressions in src and e2e" \
        grep -rnE "eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck|jscpd:ignore" src e2e
    search "Plain .js/.jsx/.css source files in src" find src -name "*.js" -o -name "*.jsx" -o -name "*.css"
    search "Folders in src that are not kebab-case" sh -c "find src -type d | grep -E '/[^/]*[A-Z_][^/]*$'"
    search ".tsx files whose name is not PascalCase (components)" \
        sh -c "find src -name '*.tsx' ! -name main.tsx | grep -vE '/[A-Z][A-Za-z0-9]*\.tsx$'"
    search ".ts files whose name is not camelCase" \
        sh -c "find src -name '*.ts' ! -name '*.d.ts' | grep -vE '/[a-z][A-Za-z0-9]*\.ts$'"
    search "JSX in .ts files" sh -c "find src -name '*.ts' | xargs grep -lE 'return[[:space:]]*<|=>[[:space:]]*<[A-Za-z]'"
    search "Side effects (HTTP client) outside sagas and api modules" \
        sh -c "grep -rnE 'axios|/api/client' src | grep -vE '^src/features/users/api.ts|^src/shared/api/'"
    search "Old global styles (styles.css, App.tsx)" find src -name "styles.css" -o -name "App.tsx"

    echo "## NFR-15 No unit tests or faked API"
    search "*.test.* or *.spec.* in src" find src -name "*.test.*" -o -name "*.spec.*"
    search "route.fulfill or routeFromHAR in e2e" grep -rnE "route\.fulfill|routeFromHAR|\.fulfill\(" e2e
    search "Skipped or focused tests in e2e" grep -rnE "test\.(only|skip|fixme)|\.only\(|waitForTimeout" e2e

    echo "## NFR-11 Clean install and build"
    search "npm ci --dry-run (lock file consistent)" sh -c "npm ci --dry-run --ignore-scripts 2>&1 | tail -n 3"
    search "Peer dependency overrides in package.json / .npmrc" \
        sh -c "grep -nE 'overrides|legacy-peer-deps|force' package.json .npmrc 2>/dev/null"
    echo "### npm run build"
    npm run build 2>&1
    echo "build exit code: $?"
} > "$OUT" 2>&1

echo "written: $OUT"
