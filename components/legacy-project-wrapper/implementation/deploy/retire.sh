#!/usr/bin/env bash
# Decommission only the owner-retired School unit; retain data and credentials.
set -euo pipefail
name=${1:?retired app required}
stage=${2:?stage required}
revision=${3:?revision required}
[[ "$name" == flightschool ]]
[[ "$stage" == /tmp/aviation-flightschool-retire-* ]]
[[ "$revision" =~ ^[a-f0-9]{40}$ ]]
unit=aviation-flightschool.service
site=/etc/caddy/aviation-sites/flightschool.caddy
backup="/var/lib/aviation-retired/flightschool/$revision"
sudo install -d -m 750 "$backup"
for original in "$site" /etc/systemd/system/aviation-flightschool.service; do
  if sudo test -L "$original"; then
    echo 'Retirement refuses a linked configuration' >&2; exit 1
  fi
  if sudo test -f "$original" && ! sudo test -e "$backup/$(basename "$original")"; then
    sudo cp -p "$original" "$backup/$(basename "$original")"
  fi
done
sudo install -m 644 "$stage/site.caddy" "$site"
if ! sudo caddy validate --config /etc/caddy/Caddyfile; then
  if sudo test -f "$backup/flightschool.caddy"; then
    sudo cp -p "$backup/flightschool.caddy" "$site"
  else
    sudo rm -f "$site"
  fi
  echo 'Retirement ingress validation failed; service was not stopped' >&2
  exit 1
fi
sudo systemctl reload caddy
# Keep the validated retirement response even if later shutdown fails.
sudo systemctl disable --now "$unit"
if sudo systemctl is-active --quiet "$unit"; then
  echo 'Retired service remains active' >&2; exit 1
fi
if sudo systemctl is-enabled --quiet "$unit"; then
  echo 'Retired service remains enabled' >&2; exit 1
fi
listeners=$(sudo ss -H -ltn 'sport = :18771')
if [[ -n "$listeners" ]]; then
  echo 'Retired service port still has a listener' >&2; exit 1
fi
running=$(sudo docker ps --filter 'name=^/aviation-flightschool$' --format '{{.ID}}')
if [[ -n "$running" ]]; then
  echo 'Retired School container remains running' >&2; exit 1
fi
echo 'Flight School retired; persistent data, credentials and backups retained'
