#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
  printf 'DSS deploy: %s\n' "$1" >&2
  exit 1
}

environment=${1:-}
case "$environment" in
  desarrollo)
    expected_branch=desarrollo
    expected_job=deploy_dss_desarrollo
    ;;
  production)
    expected_branch=main
    expected_job=deploy_dss_production
    ;;
  *) fail 'deployment environment is not permitted' ;;
esac

[[ ${CI_PIPELINE_SOURCE:-} == push \
  && ${CI_COMMIT_BRANCH:-} == "$expected_branch" \
  && ${CI_ENVIRONMENT_NAME:-} == "$environment" \
  && ${CI_JOB_NAME:-} == "$expected_job" \
  && ${CI_COMMIT_REF_PROTECTED:-} == true ]] \
  || fail 'deployment is restricted to its matching GitLab push job and branch'

for tool in bash git ssh ssh-keygen tar mktemp install; do
  command -v "$tool" >/dev/null 2>&1 || fail "required runner command '$tool' is missing"
done

[[ ${CI_COMMIT_SHA:-} =~ ^[[:xdigit:]]{40}$ ]] || fail 'CI_COMMIT_SHA is missing or invalid'
[[ ${CI_PIPELINE_ID:-} =~ ^[0-9]+$ && ${CI_JOB_ID:-} =~ ^[0-9]+$ ]] \
  || fail 'GitLab pipeline and job identifiers are missing or invalid'
[[ ${DSS_SSH_HOST:-} =~ ^[A-Za-z0-9][A-Za-z0-9.-]*$ ]] \
  || fail 'DSS_SSH_HOST must be a hostname or IPv4 address'
[[ ${DSS_SSH_USER:-} =~ ^[A-Za-z_][A-Za-z0-9_.-]*$ ]] \
  || fail 'DSS_SSH_USER has an invalid format'
[[ ${DSS_SSH_PORT:-} =~ ^[0-9]{1,5}$ ]] \
  && (( DSS_SSH_PORT >= 1 && DSS_SSH_PORT <= 65535 )) \
  || fail 'DSS_SSH_PORT must be between 1 and 65535'
[[ ${DSS_DEPLOY_ROOT:-} =~ ^[A-Za-z0-9._-]+$ && $DSS_DEPLOY_ROOT != . && $DSS_DEPLOY_ROOT != .. ]] \
  || fail 'DSS_DEPLOY_ROOT must be one directory name under the deployment user home'
[[ ${DSS_HTTP_BIND:-} =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] \
  || fail 'DSS_HTTP_BIND must be an IPv4 address'
IFS=. read -r bind_a bind_b bind_c bind_d <<< "$DSS_HTTP_BIND"
for octet in "$bind_a" "$bind_b" "$bind_c" "$bind_d"; do
  (( 10#$octet <= 255 )) || fail 'DSS_HTTP_BIND contains an invalid IPv4 octet'
done
[[ ${DSS_HTTP_PORT:-} =~ ^[0-9]{1,5}$ ]] \
  && (( DSS_HTTP_PORT >= 1 && DSS_HTTP_PORT <= 65535 )) \
  || fail 'DSS_HTTP_PORT must be between 1 and 65535'

require_file_variable() {
  local name=$1 path=${!1:-}
  [[ -n $path && -f $path && ! -L $path && -s $path ]] \
    || fail "$name must be a non-empty GitLab File variable"
}

require_file_variable DSS_SSH_PRIVATE_KEY
require_file_variable DSS_SSH_KNOWN_HOSTS
require_file_variable DSS_ENV_FILE
if git ls-files --error-unmatch -- .env.production >/dev/null 2>&1; then
  fail '.env.production must never be tracked in the repository'
fi
ssh-keygen -y -f "$DSS_SSH_PRIVATE_KEY" </dev/null >/dev/null 2>&1 \
  || fail 'DSS_SSH_PRIVATE_KEY is invalid or requires a passphrase'
ssh-keygen -lf "$DSS_SSH_KNOWN_HOSTS" >/dev/null 2>&1 \
  || fail 'DSS_SSH_KNOWN_HOSTS is not a valid known_hosts file'
known_host=$DSS_SSH_HOST
if [[ $DSS_SSH_PORT != 22 ]]; then
  known_host="[$DSS_SSH_HOST]:$DSS_SSH_PORT"
fi
ssh-keygen -F "$known_host" -f "$DSS_SSH_KNOWN_HOSTS" >/dev/null 2>&1 \
  || fail 'DSS_SSH_KNOWN_HOSTS has no verified key for DSS_SSH_HOST and DSS_SSH_PORT'

for key in MONGODB_URI MONGODB_DB_NAME JWT_SECRET JWT_REFRESH ORIGIN_FRONT ORIGIN_BACK DSS_TRUSTED_PROXY_CIDR; do
  grep -Eq "^${key}=.+" "$DSS_ENV_FILE" || fail 'DSS_ENV_FILE is missing a required runtime setting'
done
if grep -Eq '^GIS_INTEGRATION_ENABLED=true$' "$DSS_ENV_FILE"; then
  for key in GIS_FRONTEND_URL GIS_SERVICE_URL GIS_SERVICE_TOKEN; do
    grep -Eq "^${key}=.+" "$DSS_ENV_FILE" || fail 'GIS integration is enabled but DSS_ENV_FILE is incomplete'
  done
fi
grep -Eq '^OBJECTIVE_DECISION_V2_ENABLED=(true|false)$' "$DSS_ENV_FILE" \
  || fail 'DSS_ENV_FILE must explicitly set OBJECTIVE_DECISION_V2_ENABLED to true or false'
if grep -Eq '^[A-Za-z_][A-Za-z0-9_]*=.*<[^>]+>.*$' "$DSS_ENV_FILE"; then
  fail 'DSS_ENV_FILE still contains example placeholder values'
fi

release_id="${CI_COMMIT_SHA}-${CI_PIPELINE_ID}-${CI_JOB_ID}"
target="$DSS_SSH_USER@$DSS_SSH_HOST"
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/cretevalleydss-deploy.XXXXXXXX")
cleanup() {
  rm -rf -- "$work_dir"
}
trap cleanup EXIT

git archive --format=tar --output="$work_dir/source.tar" "$CI_COMMIT_SHA"
install -m 600 -- "$DSS_ENV_FILE" "$work_dir/.env.production"
tar -C "$work_dir" -cf "$work_dir/bundle.tar" source.tar .env.production

ssh_remote() {
  ssh \
    -p "$DSS_SSH_PORT" \
    -i "$DSS_SSH_PRIVATE_KEY" \
    -o IdentitiesOnly=yes \
    -o BatchMode=yes \
    -o ConnectTimeout=15 \
    -o ServerAliveInterval=20 \
    -o ServerAliveCountMax=3 \
    -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$DSS_SSH_KNOWN_HOSTS" \
    -o GlobalKnownHostsFile=/dev/null \
    "$@"
}

remote_upload="set -eu; umask 077; base=\"\$HOME/$DSS_DEPLOY_ROOT\"; root=\"\$base/$environment\"; test ! -L \"\$base\" && test ! -L \"\$root\"; mkdir -m 700 -p \"\$base\" \"\$root/incoming\"; chmod 700 \"\$base\" \"\$root\" \"\$root/incoming\"; test ! -L \"\$root/incoming\"; bundle=\"\$root/incoming/$release_id.tar\"; temporary=\"\$root/incoming/.$release_id.tmp\"; test ! -e \"\$bundle\" && test ! -e \"\$temporary\"; trap 'rm -f -- \"\$temporary\"' EXIT HUP INT TERM; cat > \"\$temporary\"; test -s \"\$temporary\"; mv \"\$temporary\" \"\$bundle\"; trap - EXIT HUP INT TERM"
cat "$work_dir/bundle.tar" | ssh_remote "$target" "$remote_upload"

ssh_remote "$target" sh -s -- \
  "$environment" "$CI_COMMIT_SHA" "$release_id" "$DSS_DEPLOY_ROOT" "$DSS_HTTP_BIND" "$DSS_HTTP_PORT" <<'REMOTE'
set -eu
umask 077

environment=$1
commit_sha=$2
release_id=$3
deploy_root_name=$4
http_bind=$5
http_port=$6

case "$environment" in desarrollo|production) ;; *) exit 1 ;; esac
case "$commit_sha" in *[!a-fA-F0-9]*|'') exit 1 ;; esac
case "$release_id" in "$commit_sha"-[0-9]*-[0-9]*) ;; *) exit 1 ;; esac
case "$deploy_root_name" in *[!A-Za-z0-9._-]*|''|.|..) exit 1 ;; esac
case "$http_bind" in *[!0-9.]*|'') exit 1 ;; esac
case "$http_port" in *[!0-9]*|'') exit 1 ;; esac

base="$HOME/$deploy_root_name"
root="$base/$environment"
incoming="$root/incoming/$release_id.tar"
release="$root/releases/$release_id"
temporary="$root/releases/.$release_id.tmp"

test ! -L "$base" && test ! -L "$root" && test ! -L "$root/incoming" && test ! -L "$root/releases"
mkdir -m 700 -p "$base" "$root/incoming" "$root/releases"
chmod 700 "$base" "$root" "$root/incoming" "$root/releases"
test -f "$incoming" && test ! -L "$incoming"
test ! -e "$release" && test ! -e "$temporary"
mkdir -m 700 "$temporary"
environment_payload="$root/incoming/.$release_id.env"
test ! -e "$environment_payload"
cleanup() {
  test ! -L "$root" && test ! -L "$root/releases" || return 0
  rm -rf -- "$temporary"
  rm -f -- "$environment_payload"
  rm -f -- "$incoming"
}
trap cleanup EXIT HUP INT TERM
tar -xf "$incoming" -C "$temporary"
test -f "$temporary/.env.production" && test ! -L "$temporary/.env.production" \
  && test -s "$temporary/.env.production"
mv "$temporary/.env.production" "$environment_payload"
test -f "$temporary/source.tar" && test ! -L "$temporary/source.tar"
tar -xf "$temporary/source.tar" -C "$temporary"
rm -f -- "$temporary/source.tar"
rm -rf -- "$temporary/.env.production"
install -m 600 -- "$environment_payload" "$temporary/.env.production"
rm -f -- "$environment_payload"
chmod 600 "$temporary/.env.production"
printf '%s\n' "$commit_sha" > "$temporary/.release-sha"
printf 'DSS_HTTP_BIND=%s\nDSS_HTTP_PORT=%s\n' "$http_bind" "$http_port" > "$temporary/.deploy-config"
chmod 600 "$temporary/.release-sha" "$temporary/.deploy-config"
mv "$temporary" "$release"
trap - EXIT HUP INT TERM
rm -f -- "$incoming"
exec bash "$release/scripts/deploy-remote.sh" \
  "$environment" "$commit_sha" "$release_id" "$deploy_root_name" "$http_bind" "$http_port"
REMOTE
