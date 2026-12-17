#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
  printf 'DSS deploy: %s\n' "$1" >&2
  exit 1
}

environment=${1:-${DSS_DEPLOY_ENV:-}}
case "$environment" in desarrollo|production) ;; *) fail 'set DSS_DEPLOY_ENV to desarrollo or production' ;; esac
[[ ${DSS_DEPLOY_ROOT:-} =~ ^[A-Za-z0-9._-]+$ && $DSS_DEPLOY_ROOT != . && $DSS_DEPLOY_ROOT != .. ]] \
  || fail 'DSS_DEPLOY_ROOT must be one directory name under the deployment user home'
[[ ${DSS_HTTP_BIND:-} =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || fail 'set DSS_HTTP_BIND to the approved IPv4 bind address'
[[ ${DSS_HTTP_PORT:-} =~ ^[0-9]{1,5}$ ]] \
  && (( DSS_HTTP_PORT >= 1 && DSS_HTTP_PORT <= 65535 )) \
  || fail 'set DSS_HTTP_PORT to the port assigned for this environment'

for tool in git tar install; do
  command -v "$tool" >/dev/null 2>&1 || fail "required command '$tool' is missing"
done

environment_file=${DSS_ENV_FILE:-.env.production}
[[ -f $environment_file && ! -L $environment_file && -s $environment_file ]] \
  || fail 'provide a non-empty environment file through DSS_ENV_FILE'
commit_sha=$(git rev-parse HEAD)
[[ $commit_sha =~ ^[[:xdigit:]]{40}$ ]] || fail 'the current Git commit SHA is invalid'
release_id="${commit_sha}-0-$(date +%s)"
base="$HOME/$DSS_DEPLOY_ROOT"
root="$base/$environment"
stage="$root/releases/.$release_id.tmp"
release="$root/releases/$release_id"

[[ ! -L $base && ! -L $root && ! -L $root/releases ]] || fail 'deployment path contains a symbolic link'
mkdir -m 700 -p "$base" "$root/releases"
chmod 700 "$base" "$root" "$root/releases"
[[ ! -e $stage && ! -e $release ]] || fail 'release identifier already exists'
mkdir -m 700 "$stage"
cleanup() {
  [[ ! -L $root && ! -L $root/releases ]] || return 0
  rm -rf -- "$stage"
}
trap cleanup EXIT HUP INT TERM
git archive --format=tar "$commit_sha" | tar -xf - -C "$stage"
install -m 600 -- "$environment_file" "$stage/.env.production"
printf '%s\n' "$commit_sha" > "$stage/.release-sha"
printf 'DSS_HTTP_BIND=%s\nDSS_HTTP_PORT=%s\n' "$DSS_HTTP_BIND" "$DSS_HTTP_PORT" > "$stage/.deploy-config"
chmod 600 "$stage/.release-sha" "$stage/.deploy-config"
mv "$stage" "$release"
trap - EXIT HUP INT TERM
exec bash "$release/scripts/deploy-remote.sh" \
  "$environment" "$commit_sha" "$release_id" "$DSS_DEPLOY_ROOT" "$DSS_HTTP_BIND" "$DSS_HTTP_PORT"
