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

request GET /api/me
[ "$STATUS" = 401 ] && body_has '"code":401' || fail "GET /api/me without a session is 401 JSON"
pass "GET /api/me without a session is 401 JSON"
header 'X-Powered-By' >/dev/null && fail "responses do not reveal the PHP version (X-Powered-By)"
pass "responses do not reveal the PHP version (no X-Powered-By)"

request POST /api/login_check "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"wrong password\"}"
[ "$STATUS" = 401 ] || fail "a wrong password is 401"
pass "a wrong password is 401"

request POST /api/login_check "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\"}"
[ "$STATUS" = 204 ] || fail "signing in is 204"
COOKIE=$(header 'Set-Cookie' | grep '__Host-jwt=')
for flag in 'secure' 'httponly' 'samesite=strict' 'path=/'; do
    echo "$COOKIE" | grep -qi "$flag" || fail "the session cookie has $flag"
done
[ ! -s "$BODY" ] || fail "the sign-in response carries no token"
pass "signing in is 204, sets __Host-jwt (Secure, HttpOnly, SameSite=Strict, Path=/), no token in the body"

request GET /api/me
[ "$STATUS" = 200 ] && body_has "\"email\":\"$SMOKE_EMAIL\"" || fail "GET /api/me with the session cookie returns the user"
pass "GET /api/me with the session cookie returns the user (200)"

request GET /api/no-such-route
[ "$STATUS" = 404 ] && body_has '"code":404' || fail "an unknown API route is 404 JSON"
pass "an unknown API route is 404 JSON"

request POST /api/logout
[ "$STATUS" = 204 ] || fail "logging out is 204"
request GET /api/me
[ "$STATUS" = 401 ] || fail "after logging out GET /api/me is 401"
pass "logging out is 204 and ends the session (GET /api/me is 401)"

say "All production smoke checks passed."
