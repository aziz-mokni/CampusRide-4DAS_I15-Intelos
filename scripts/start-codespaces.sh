#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."

: "${CODESPACE_NAME:?Run this script from GitHub Codespaces}"
: "${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:?Codespaces port forwarding is unavailable}"

secret_file=".env.codespaces"
if [[ -f "$secret_file" ]]; then
  KEYCLOAK_ADMIN_PASSWORD="$(< "$secret_file")"
else
  read -r -s -p "Create a unique Keycloak admin password (20+ letters, numbers, . _ -): " KEYCLOAK_ADMIN_PASSWORD
  printf '\n'
  if [[ ! "$KEYCLOAK_ADMIN_PASSWORD" =~ ^[A-Za-z0-9._-]{20,}$ ]]; then
    echo "Password must be at least 20 characters and use only letters, numbers, dot, underscore, or hyphen." >&2
    exit 1
  fi
  printf '%s' "$KEYCLOAK_ADMIN_PASSWORD" > "$secret_file"
  chmod 600 "$secret_file"
fi

export KEYCLOAK_ADMIN_PASSWORD
export KEYCLOAK_ADMIN_USERNAME="${KEYCLOAK_ADMIN_USERNAME:-admin}"
export KEYCLOAK_INTERNAL_BASE_URL="http://keycloak:8080/auth"
export KEYCLOAK_PUBLIC_URL="https://${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/auth"
export KEYCLOAK_ADMIN_URL="https://${CODESPACE_NAME}-8180.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/auth"

npm --prefix frontend ci
npm --prefix frontend run build

compose=(docker compose -f docker-compose.yml -f docker-compose.codespaces.yml)
for service in discovery-server user-auth-service trip-service booking-service reputation-service notification-service meeting-service api-gateway; do
  "${compose[@]}" build "$service"
done
"${compose[@]}" up -d

cat <<EOF

CampusRide URL: https://${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}
Keycloak admin URL (keep this Codespaces port private): ${KEYCLOAK_ADMIN_URL}/admin/

In the Codespaces Ports tab, set port 4200 to Public and leave port 8180 Private.
Update client campusride-api in realm covoiturage with the CampusRide URL:
  Valid redirect URI: https://${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/*
  Post-logout redirect URI: https://${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}/
  Web origin: https://${CODESPACE_NAME}-4200.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN}

The Keycloak admin password is stored only in the ignored file ${secret_file}.
EOF
