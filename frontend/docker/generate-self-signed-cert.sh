#!/bin/sh
# Generates a self-signed TLS certificate for localhost (tls.crt, tls.key) in the folder given
# as $1, or in /etc/nginx/certs, unless both files are already there. For local use only: on a
# real host mount a certificate from a trusted CA at the same paths and nothing is generated.
#
# Used by the Vite dev server (docker-compose.yml, folder .certs/) and by nginx in the
# production image (/docker-entrypoint.d/, runs before nginx starts).
set -eu

dir=${1:-/etc/nginx/certs}
if [ -s "$dir/tls.crt" ] && [ -s "$dir/tls.key" ]; then
    exit 0
fi

mkdir -p "$dir"
umask 077
openssl req -x509 -newkey rsa:2048 -sha256 -nodes -days 825 \
    -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost,IP:127.0.0.1,IP:::1" \
    -addext "extendedKeyUsage=serverAuth" \
    -keyout "$dir/tls.key" -out "$dir/tls.crt" 2>/dev/null
chmod 644 "$dir/tls.crt"
echo "Generated a self-signed TLS certificate for localhost in $dir"
