#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
  printf 'DSS deploy: %s\n' "$1" >&2
  exit 1
}

environment=${1:-}
commit_sha=${2:-}
release_id=${3:-}
deploy_root_name=${4:-}
http_bind=${5:-}
http_port=${6:-}

case "$environment" in desarrollo|production) ;; *) fail 'deployment environment is not permitted' ;; esac
[[ $commit_sha =~ ^[[:xdigit:]]{40}$ ]] || fail 'commit SHA is invalid'
[[ $release_id =~ ^${commit_sha}-[0-9]+-[0-9]+$ ]] || fail 'release identifier is invalid'
[[ $deploy_root_name =~ ^[A-Za-z0-9._-]+$ && $deploy_root_name != . && $deploy_root_name != .. ]] \
  || fail 'deployment root must be one directory name under the deployment user home'
[[ $http_bind =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || fail 'HTTP bind address is invalid'
[[ $http_port =~ ^[0-9]{1,5}$ ]] && (( http_port >= 1 && http_port <= 65535 )) \
  || fail 'HTTP port is invalid'

script_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
release=$(cd -- "$script_dir/.." && pwd)
base="$HOME/$deploy_root_name"
root="$base/$environment"
releases="$root/releases"
current="$root/current"
expected_release="$releases/$release_id"
project="cretevalleydss-$environment"

[[ $release == "$expected_release" ]] || fail 'release directory does not match the deployment root'
for path in "$base" "$root" "$releases"; do
  [[ ! -L $path ]] || fail 'deployment path contains a symbolic link'
done
[[ -d $release && ! -L $release ]] || fail 'release directory is missing or unsafe'
[[ -f $release/docker-compose.yml && -f $release/.env.production ]] \
  || fail 'release Compose file or runtime configuration is missing'
[[ $(stat -c '%a' "$release/.env.production" 2>/dev/null) == 600 ]] \
  || fail '.env.production must have mode 0600'
[[ $(cat "$release/.release-sha") == "$commit_sha" ]] || fail 'release SHA metadata is invalid'
[[ $(sed -n 's/^DSS_HTTP_BIND=//p' "$release/.deploy-config") == "$http_bind" ]] \
  || fail 'release bind metadata is invalid'
[[ $(sed -n 's/^DSS_HTTP_PORT=//p' "$release/.deploy-config") == "$http_port" ]] \
  || fail 'release port metadata is invalid'

for key in MONGODB_URI MONGODB_DB_NAME JWT_SECRET JWT_REFRESH ORIGIN_FRONT ORIGIN_BACK DSS_TRUSTED_PROXY_CIDR; do
  grep -Eq "^${key}=.+" "$release/.env.production" || fail 'runtime configuration is missing a required setting'
done
if grep -Eq '^GIS_INTEGRATION_ENABLED=true$' "$release/.env.production"; then
  for key in GIS_FRONTEND_URL GIS_SERVICE_URL GIS_SERVICE_TOKEN; do
    grep -Eq "^${key}=.+" "$release/.env.production" || fail 'GIS integration is enabled but its production configuration is incomplete'
  done
fi
grep -Eq '^OBJECTIVE_DECISION_V2_ENABLED=(true|false)$' "$release/.env.production" \
  || fail 'runtime configuration must explicitly set OBJECTIVE_DECISION_V2_ENABLED to true or false'
if grep -Eq '^[A-Za-z_][A-Za-z0-9_]*=.*<[^>]+>.*$' "$release/.env.production"; then
  fail 'runtime configuration still contains example placeholder values'
fi
command -v docker >/dev/null 2>&1 || fail 'Docker is not installed for the deployment user'
docker compose version >/dev/null 2>&1 || fail 'Docker Compose v2 is required'
command -v flock >/dev/null 2>&1 || fail 'flock is required to serialize deployments on this host'
lock_path="$root/deploy.lock"
[[ ! -L $lock_path ]] || fail 'deployment lock path is a symbolic link'
exec {lock_fd}>"$lock_path"
chmod 600 "$lock_path"
flock -n "$lock_fd" || fail 'another deployment for this environment is already running'
docker info >/dev/null 2>&1 || fail 'deployment user cannot access the Docker daemon without sudo'

dc_for() {
  local directory=$1
  shift
  local tag bind port
  tag=${directory##*/}
  bind=$(sed -n 's/^DSS_HTTP_BIND=//p' "$directory/.deploy-config")
  port=$(sed -n 's/^DSS_HTTP_PORT=//p' "$directory/.deploy-config")
  DSS_DEPLOY_ENV="$environment" \
    DSS_IMAGE_TAG="$tag" \
    DSS_HTTP_BIND="$bind" \
    DSS_HTTP_PORT="$port" \
    docker compose --project-name "$project" --env-file "$directory/.env.production" \
      --file "$directory/docker-compose.yml" "$@"
}

wait_healthy() {
  local directory=$1 attempt service id state health all_healthy
  for ((attempt = 0; attempt < 60; attempt += 1)); do
    all_healthy=1
    for service in frontend backend decision-models-service; do
      id=$(dc_for "$directory" ps -q "$service" 2>/dev/null) || return 1
      if [[ -z $id ]]; then
        all_healthy=0
        continue
      fi
      state=$(docker inspect --format '{{.State.Status}}' "$id" 2>/dev/null) || return 1
      health=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}missing{{end}}' "$id" 2>/dev/null) \
        || return 1
      if [[ $state != running || $health != healthy ]]; then
        all_healthy=0
      fi
    done
    if (( all_healthy == 1 )); then
      return 0
    fi
    sleep 5
  done
  return 1
}

promote_current() {
  local id=$1 temporary="$root/.current-$release_id"
  rm -f -- "$temporary"
  ln -s "releases/$id" "$temporary"
  mv -Tf -- "$temporary" "$current"
}

previous=
[[ $release_id =~ ^[[:xdigit:]]{40}-([0-9]+)-[0-9]+$ ]] || fail 'release pipeline metadata is invalid'
candidate_pipeline=${BASH_REMATCH[1]}
if [[ -L $current ]]; then
  previous_id=$(readlink "$current")
  [[ $previous_id =~ ^releases/[[:xdigit:]]{40}-[0-9]+-[0-9]+$ ]] \
    || fail 'current release link is invalid'
  previous="$base/$environment/$previous_id"
  [[ -d $previous && ! -L $previous && -f $previous/docker-compose.yml \
    && -f $previous/.release-sha && -f $previous/.deploy-config ]] \
    || fail 'previous release is missing or incomplete'
  previous_release_id=${previous_id#releases/}
  [[ $previous_release_id =~ ^[[:xdigit:]]{40}-([0-9]+)-[0-9]+$ ]] \
    || fail 'previous release pipeline metadata is invalid'
  previous_pipeline=${BASH_REMATCH[1]}
  if (( candidate_pipeline > 0 && previous_pipeline > candidate_pipeline )); then
    fail 'this pipeline is older than the current healthy release'
  fi
elif [[ -e $current ]]; then
  fail 'current release path is not a symbolic link'
fi

deployment_started=0
deployment_complete=0
on_exit() {
  local status=$?
  trap - EXIT
  if (( deployment_started == 1 && deployment_complete == 0 )); then
    if [[ -n $previous ]]; then
      printf 'DSS deploy: restoring the previous release\n' >&2
      if dc_for "$previous" up -d --remove-orphans >/dev/null \
        && wait_healthy "$previous"; then
        previous_id=${previous##*/}
        promote_current "$previous_id" \
          && printf 'DSS deploy: previous release is healthy again\n' >&2
      else
        printf 'DSS deploy: rollback health check failed; inspect the Compose project before retrying\n' >&2
      fi
    else
      dc_for "$release" down --remove-orphans >/dev/null 2>&1 || true
      printf 'DSS deploy: first deployment failed; candidate containers were stopped\n' >&2
    fi
  fi
  exit "$status"
}
trap on_exit EXIT

dc_for "$release" config --quiet
printf 'DSS deploy: building the three images for %s\n' "$commit_sha"
dc_for "$release" build --pull
deployment_started=1
dc_for "$release" up -d --remove-orphans
if ! wait_healthy "$release"; then
  fail 'one or more DSS services did not become healthy within 300 seconds'
fi
promote_current "$release_id"
deployment_complete=1
printf 'DSS deploy: frontend, backend, and Decision Models Service are healthy\n'

cleanup_releases() {
  local record id path image_repo
  local current_id keep_previous=0
  local -a records
  current_id=$release_id
  image_repo="local/cretevalleydss-$environment"
  if ! command -v find >/dev/null 2>&1 || ! command -v sort >/dev/null 2>&1; then
    printf 'DSS deploy: warning: release cleanup skipped because find or sort is unavailable\n' >&2
    return 0
  fi
  mapfile -t records < <(find "$releases" -mindepth 1 -maxdepth 1 -type d -printf '%T@ %f\n' 2>/dev/null | sort -rn)
  for record in "${records[@]}"; do
    id=${record#* }
    [[ $id =~ ^[[:xdigit:]]{40}-[0-9]+-[0-9]+$ ]] || continue
    [[ $id == "$current_id" ]] && continue
    if (( keep_previous < 4 )); then
      keep_previous=$((keep_previous + 1))
      continue
    fi
    path="$releases/$id"
    [[ -d $path && ! -L $path ]] || continue
    rm -rf -- "$path" || {
      printf 'DSS deploy: warning: could not remove old code release %s\n' "$id" >&2
      continue
    }
    docker image rm \
      "$image_repo/frontend:$id" \
      "$image_repo/backend:$id" \
      "$image_repo/decision-models-service:$id" >/dev/null 2>&1 \
      || printf 'DSS deploy: warning: some unused images for %s could not be removed\n' "$id" >&2
  done
}

cleanup_releases
