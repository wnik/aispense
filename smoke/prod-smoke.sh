#!/bin/sh
# Production smoke test: checks the built production stack (nginx, php-fpm, MySQL, migrations)
# the way a client sees it. Run by docker-compose.smoke.yml; exits non-zero on the first failure.
# Every check is printed, and copied to $SMOKE_REPORT when it is set (evidence for a feature).

BASE=https://localhost
JAR=/tmp/cookies
HEADERS=/tmp/headers
BODY=/tmp/body
REPORT=${SMOKE_REPORT:-/dev/null}
mkdir -p "$(dirname "$REPORT")" 2>/dev/null
: > "$REPORT"

say() { echo "$1" | tee -a "$REPORT"; }
pass() { say "PASS  $1"; }
fail() { say "FAIL  $1"; say "      status=$STATUS body=$(head -c 300 "$BODY")"; exit 1; }

# request METHOD PATH [JSON]: sets STATUS, writes $HEADERS and $BODY, keeps cookies in $JAR.
request() {
    if [ -n "$3" ]; then
        STATUS=$(curl -sk -o "$BODY" -D "$HEADERS" -b "$JAR" -c "$JAR" -X "$1" -H 'Content-Type: application/json' -d "$3" -w '%{http_code}' "$BASE$2")
    else
        STATUS=$(curl -sk -o "$BODY" -D "$HEADERS" -b "$JAR" -c "$JAR" -X "$1" -w '%{http_code}' "$BASE$2")
    fi
}
header() { grep -i "^$1:" "$HEADERS"; }
body_has() { grep -q "$1" "$BODY"; }

# docs_absent WHEN: the API docs (dev only) do not exist in production: 404 JSON for each path.
docs_absent() {
    for path in /api/docs /api/docs/openapi.json /api/docs/assets/swagger-ui-bundle.js; do
        request GET "$path"
        [ "$STATUS" = 404 ] && body_has '"code":404' || fail "GET $path $1 is 404 JSON"
        pass "GET $path $1 is 404 JSON (no API docs in production)"
    done
}

say "Production smoke test, $(date -u +%Y-%m-%dT%H:%M:%SZ)"
for _ in $(seq 1 60); do
    request GET /
    [ "$STATUS" = 200 ] && break
    sleep 2
done

[ "$STATUS" = 200 ] && body_has 'id="root"' || fail "GET / serves the app"
pass "GET / serves the app over HTTPS (200)"

REDIRECT=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' 'http://localhost/expenses?page=2')
[ "$REDIRECT" = "301 https://localhost/expenses?page=2" ] || { STATUS=$REDIRECT; fail "HTTP redirects to HTTPS"; }
pass "HTTP redirects to the same URL over HTTPS (301)"

request GET /api/users/me
[ "$STATUS" = 401 ] && body_has '"code":401' || fail "GET /api/users/me without a session is 401 JSON"
pass "GET /api/users/me without a session is 401 JSON"
header 'X-Powered-By' >/dev/null && fail "responses do not reveal the PHP version (X-Powered-By)"
pass "responses do not reveal the PHP version (no X-Powered-By)"

docs_absent "without a session"

request POST /api/sessions "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"wrong password\"}"
[ "$STATUS" = 401 ] || fail "POST /api/sessions with a wrong password is 401"
pass "POST /api/sessions with a wrong password is 401"

request POST /api/sessions "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\"}"
[ "$STATUS" = 204 ] || fail "POST /api/sessions (sign in) is 204"
COOKIE=$(header 'Set-Cookie' | grep '__Host-jwt=')
for flag in 'secure' 'httponly' 'samesite=strict' 'path=/'; do
    echo "$COOKIE" | grep -qi "$flag" || fail "the session cookie has $flag"
done
echo "$COOKIE" | grep -qi 'domain=' && fail "the session cookie has no Domain attribute"
[ ! -s "$BODY" ] || fail "the sign-in response carries no token"
pass "POST /api/sessions is 204, sets __Host-jwt (Secure, HttpOnly, SameSite=Strict, Path=/, no Domain), no token in the body"

request GET /api/users/me
[ "$STATUS" = 200 ] && body_has "\"email\":\"$SMOKE_EMAIL\"" || fail "GET /api/users/me with the session cookie returns the user"
pass "GET /api/users/me with the session cookie returns the user (200)"

docs_absent "with a session"

request GET /api/no-such-route
[ "$STATUS" = 404 ] && body_has '"code":404' || fail "an unknown API route is 404 JSON"
pass "an unknown API route is 404 JSON"

request DELETE /api/sessions/current
[ "$STATUS" = 204 ] || fail "DELETE /api/sessions/current (sign out) is 204"
request GET /api/users/me
[ "$STATUS" = 401 ] || fail "after signing out GET /api/users/me is 401"
pass "DELETE /api/sessions/current is 204 and ends the session (GET /api/users/me is 401)"

say "All production smoke checks passed."
