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

# upload KEY: POST /api/documents with the sample PNG (multipart, as the browser sends it).
upload() {
    STATUS=$(curl -sk -o "$BODY" -D "$HEADERS" -b "$JAR" -c "$JAR" -X POST -H "Idempotency-Key: $1" \
        -F 'kind=invoice' -F "file=@$SAMPLE;filename=smoke.png" -w '%{http_code}' "$BASE/api/documents")
}
SAMPLE=/tmp/smoke.png
printf '\211PNG\r\n\032\n\000\000\000\rIHDR\000\000\000\001\000\000\000\001\010\002\000\000\000\220wS\336smoke' > "$SAMPLE"
KEY=$(cat /proc/sys/kernel/random/uuid)

upload "$KEY"
DOCUMENT=$(grep -o '"id":"[0-9a-f-]*"' "$BODY" | head -1 | cut -d'"' -f4)
[ "$STATUS" = 201 ] && [ -n "$DOCUMENT" ] && body_has '"status":"details_missing"' || fail "POST /api/documents stores a draft (201)"
pass "POST /api/documents stores the file as a draft document (201)"

upload "$KEY"
[ "$STATUS" = 200 ] && body_has "\"id\":\"$DOCUMENT\"" && header 'Idempotent-Replayed' >/dev/null || fail "a retried upload returns the same document (200)"
pass "a retried upload with the same Idempotency-Key returns the same document (200, Idempotent-Replayed)"

request GET '/api/documents?status=details_missing&limit=10'
[ "$STATUS" = 200 ] && body_has "\"id\":\"$DOCUMENT\"" || fail "GET /api/documents lists the draft"
pass "GET /api/documents lists the draft (200)"

request POST /api/vendors '{"name":"Smoke Shop"}'
VENDOR=$(grep -o '"id":"[0-9a-f-]*"' "$BODY" | head -1 | cut -d'"' -f4)
[ "$STATUS" = 201 ] || [ "$STATUS" = 200 ] || fail "POST /api/vendors finds or creates the vendor"
request GET /api/categories
FUEL=$(grep -o '"id":"[0-9a-f-]*","name":"fuel"' "$BODY" | head -1 | cut -d'"' -f4)
[ "$STATUS" = 200 ] && [ -n "$FUEL" ] || fail "GET /api/categories lists the system subcategory fuel"
request PUT "/api/documents/$DOCUMENT/details" "{\"amount\":\"250.00\",\"currency\":\"PLN\",\"expenseDate\":\"$(date -u +%F)\",\"vendorId\":\"$VENDOR\",\"categoryId\":\"$FUEL\"}"
[ "$STATUS" = 200 ] && body_has '"status":"complete"' && body_has '"amount":"250.00"' || fail "PUT /api/documents/{id}/details completes the document"
pass "PUT /api/documents/{id}/details with a vendor and the system subcategory fuel completes the document (200)"

STATUS=$(curl -sk -o /tmp/downloaded -D "$HEADERS" -b "$JAR" -w '%{http_code}' "$BASE/api/documents/$DOCUMENT/file")
[ "$STATUS" = 200 ] && cmp -s "$SAMPLE" /tmp/downloaded && header 'Content-Type' | grep -q 'image/png' || fail "GET /api/documents/{id}/file serves the stored bytes"
header 'X-Accel-Redirect' >/dev/null && fail "the internal X-Accel-Redirect path is not sent to the client"
header 'X-Content-Type-Options' | grep -qi 'nosniff' || fail "the file response has X-Content-Type-Options: nosniff"
header 'Content-Disposition' | grep -qi 'inline' || fail "the file response has a Content-Disposition"
header 'Cache-Control' | grep -qi 'private' || fail "the file response is privately cached"
pass "GET /api/documents/{id}/file serves the stored file byte for byte through nginx (200, image/png, nosniff, inline, private)"

request GET /_documents/
[ "$STATUS" = 404 ] || fail "the storage folder is not reachable from outside (/_documents/ is 404)"
pass "the storage folder is internal to nginx (GET /_documents/ is 404)"

request DELETE "/api/documents/$DOCUMENT"
[ "$STATUS" = 204 ] || fail "DELETE /api/documents/{id} is 204"
request GET "/api/documents/$DOCUMENT/file"
[ "$STATUS" = 404 ] && body_has '"code":404' || fail "a deleted document's file is 404"
pass "DELETE /api/documents/{id} is 204 and the file is gone (404)"

request GET /api/no-such-route
[ "$STATUS" = 404 ] && body_has '"code":404' || fail "an unknown API route is 404 JSON"
pass "an unknown API route is 404 JSON"

request DELETE /api/sessions/current
[ "$STATUS" = 204 ] || fail "DELETE /api/sessions/current (sign out) is 204"
request GET /api/users/me
[ "$STATUS" = 401 ] || fail "after signing out GET /api/users/me is 401"
pass "DELETE /api/sessions/current is 204 and ends the session (GET /api/users/me is 401)"

upload "$(cat /proc/sys/kernel/random/uuid)"
[ "$STATUS" = 401 ] && body_has '"code":401' || fail "POST /api/documents without a session is 401 JSON"
request GET "/api/documents/$DOCUMENT/file"
[ "$STATUS" = 401 ] && body_has '"code":401' || fail "GET /api/documents/{id}/file without a session is 401 JSON"
pass "without a session, upload and download are 401 JSON"

# Last: large bodies pass nginx and PHP-FPM onto the documents volume (needs the frontend nginx
# body limit and its internal /_documents/ location).
request POST /api/sessions "{\"email\":\"$SMOKE_EMAIL\",\"password\":\"$SMOKE_PASSWORD\"}"
[ "$STATUS" = 204 ] || fail "signing in again is 204"
SAMPLE=/tmp/smoke-large.png
{ printf '\211PNG\r\n\032\n\000\000\000\rIHDR\000\000\000\001\000\000\000\001\010\002\000\000\000\220wS\336'; head -c 3145728 /dev/zero; } > "$SAMPLE"
upload "$(cat /proc/sys/kernel/random/uuid)"
LARGE=$(grep -o '"id":"[0-9a-f-]*"' "$BODY" | head -1 | cut -d'"' -f4)
[ "$STATUS" = 201 ] && [ -n "$LARGE" ] || fail "a 3 MB file uploads through nginx and PHP-FPM (201)"
STATUS=$(curl -sk -o /tmp/downloaded -b "$JAR" -w '%{http_code}' "$BASE/api/documents/$LARGE/file")
[ "$STATUS" = 200 ] && cmp -s "$SAMPLE" /tmp/downloaded || fail "the 3 MB file is stored byte for byte"
request DELETE "/api/documents/$LARGE"
pass "a 3 MB file uploads through nginx and PHP-FPM and is stored byte for byte (201)"

SAMPLE=/tmp/smoke-too-large.png
{ printf '\211PNG\r\n\032\n\000\000\000\rIHDR\000\000\000\001\000\000\000\001\010\002\000\000\000\220wS\336'; head -c 11534336 /dev/zero; } > "$SAMPLE"
upload "$(cat /proc/sys/kernel/random/uuid)"
[ "$STATUS" = 413 ] || fail "a file over 10 MB is refused (413)"
pass "a file over 10 MB is refused (413)"

say "All production smoke checks passed."
