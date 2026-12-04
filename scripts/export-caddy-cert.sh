#!/bin/sh
# Copies Caddy's local root certificate to where the Expo config plugin
# expects it. Run after `docker compose up` (Caddy creates it on first start).
# The certificate is public (no private key), but it's different on every
# machine, so it is gitignored.
set -e
cd "$(dirname "$0")/.."

mkdir -p nuclearMushroom/certs
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt \
  nuclearMushroom/certs/caddy-root.crt

echo "Saved nuclearMushroom/certs/caddy-root.crt"
echo "Rebuild the Android app (npm run android) so it trusts this certificate."
