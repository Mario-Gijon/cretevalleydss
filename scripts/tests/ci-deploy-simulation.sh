#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

fail() {
  printf 'CI deploy simulation: %s\n' "$1" >&2
  exit 1
}

repo_root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)
commit_sha=${DSS_SIM_COMMIT_SHA:-$(git -C "$repo_root" rev-parse HEAD)}
[[ $commit_sha =~ ^[[:xdigit:]]{40}$ ]] || fail 'DSS_SIM_COMMIT_SHA must identify a local commit'

for tool in bash git ssh-keygen tar mktemp install; do
  command -v "$tool" >/dev/null 2>&1 || fail "required local command '$tool' is missing"
done

test_root=$(mktemp -d "${TMPDIR:-/tmp}/cretevalleydss-ci-sim.XXXXXXXX")
trap 'rm -rf -- "$test_root"' EXIT
fake_bin="$test_root/bin"
remote_home="$test_root/remote-home"
mkdir -m 700 "$fake_bin" "$remote_home"

cat > "$fake_bin/ssh" <<'SSH'
#!/usr/bin/env bash
set -Eeuo pipefail
while (($#)); do
  case "$1" in
    -p|-i|-o) shift 2 ;;
    *) break ;;
  esac
done
[[ ${1:-} == deployer@deploy.local ]] || exit 90
shift
export HOME=$FAKE_REMOTE_HOME
if [[ ${1:-} == sh && ${2:-} == -s ]]; then
  shift 3
  exec /bin/sh -s -- "$@"
fi
[[ $# == 1 ]] || exit 91
exec /bin/sh -c "$1"
SSH

cat > "$fake_bin/docker" <<'DOCKER'
#!/usr/bin/env bash
set -Eeuo pipefail
if [[ ${1:-} == compose ]]; then
  arguments="$*"
  printf 'compose tag=%s args=%s\n' "${DSS_IMAGE_TAG:-none}" "$arguments" >> "$FAKE_DOCKER_LOG"
  if [[ " $arguments " == *" version "* ]]; then
    printf 'Docker Compose version v2.simulation\n'
    exit 0
  fi
  if [[ " $arguments " == *" ps -q "* ]]; then
    printf 'simulated-%s\n' "${arguments##* }"
    exit 0
  fi
  if [[ " $arguments " == *" up "* && -n ${FAKE_DOCKER_FAIL_TAG:-} \
      && ${DSS_IMAGE_TAG:-} == "$FAKE_DOCKER_FAIL_TAG" ]]; then
    exit 42
  fi
  exit 0
fi
if [[ ${1:-} == inspect ]]; then
  case "${3:-}" in
    *State.Status*) printf 'running\n' ;;
    *State.Health*) printf 'healthy\n' ;;
    *) exit 92 ;;
  esac
  exit 0
fi
if [[ ${1:-} == image && ${2:-} == rm ]]; then
  printf 'image rm %s\n' "${*:3}" >> "$FAKE_DOCKER_LOG"
  exit 0
fi
if [[ ${1:-} == info ]]; then
  exit 0
fi
exit 93
DOCKER
chmod 700 "$fake_bin/ssh" "$fake_bin/docker"

ssh_key="$test_root/deploy-key"
ssh-keygen -q -t ed25519 -N '' -f "$ssh_key"
public_key=$(ssh-keygen -y -f "$ssh_key")
known_hosts="$test_root/known_hosts"
printf 'deploy.local %s\n' "$public_key" > "$known_hosts"
env_file="$test_root/runtime.env"
cat > "$env_file" <<'ENVIRONMENT'
MONGODB_URI=mongodb://synthetic.invalid/cretevalleydss
MONGODB_DB_NAME=synthetic_development
JWT_SECRET=synthetic-access-secret
JWT_REFRESH=synthetic-refresh-secret
ORIGIN_FRONT=https://synthetic.example.test
ORIGIN_BACK=https://synthetic.example.test
DSS_TRUSTED_PROXY_CIDR=198.19.30.10/32
OBJECTIVE_DECISION_V2_ENABLED=false
ENVIRONMENT

docker_log="$test_root/docker.log"
: > "$docker_log"

run_deploy() {
  local job_id=$1 fail_tag=${2:-}
  env \
    PATH="$fake_bin:$PATH" \
    FAKE_REMOTE_HOME="$remote_home" \
    FAKE_DOCKER_LOG="$docker_log" \
    FAKE_DOCKER_FAIL_TAG="$fail_tag" \
    CI_PIPELINE_SOURCE=push \
    CI_COMMIT_BRANCH=desarrollo \
    CI_ENVIRONMENT_NAME=desarrollo \
    CI_JOB_NAME=deploy_dss_desarrollo \
    CI_COMMIT_REF_PROTECTED=true \
    CI_COMMIT_SHA="$commit_sha" \
    CI_PIPELINE_ID=23001 \
    CI_JOB_ID="$job_id" \
    DSS_SSH_HOST=deploy.local \
    DSS_SSH_USER=deployer \
    DSS_SSH_PORT=22 \
    DSS_DEPLOY_ROOT=simulation-root \
    DSS_HTTP_BIND=127.0.0.1 \
    DSS_HTTP_PORT=19001 \
    DSS_SSH_PRIVATE_KEY="$ssh_key" \
    DSS_SSH_KNOWN_HOSTS="$known_hosts" \
    DSS_ENV_FILE="$env_file" \
    bash "$repo_root/scripts/ci-deploy.sh" desarrollo
}

release_root="$remote_home/simulation-root/desarrollo"
first_id="$commit_sha-23001-1"
second_id="$commit_sha-23001-2"
failed_id="$commit_sha-23001-3"

run_deploy 1
first_release="$release_root/releases/$first_id"
[[ -d $first_release ]] || fail 'first release was not extracted and prepared'
cmp -s "$env_file" "$first_release/.env.production" || fail 'private runtime file was not preserved'
[[ $(stat -c '%a' "$first_release/.env.production") == 600 ]] || fail 'runtime file mode is not 0600'
[[ $(cat "$first_release/.release-sha") == "$commit_sha" ]] || fail 'release SHA metadata is incorrect'
[[ $(readlink "$release_root/current") == "releases/$first_id" ]] || fail 'first release was not promoted'

run_deploy 2
[[ -d "$release_root/releases/$first_id" && -d "$release_root/releases/$second_id" ]] \
  || fail 'repeating the same SHA removed a release needed for rollback'
[[ $(readlink "$release_root/current") == "releases/$second_id" ]] || fail 'second release was not promoted'

if run_deploy 3 "$failed_id"; then
  fail 'the simulated candidate failure unexpectedly succeeded'
fi
[[ $(readlink "$release_root/current") == "releases/$second_id" ]] \
  || fail 'rollback did not restore the previous release'
grep -F "compose tag=$second_id args=compose" "$docker_log" | grep -F ' up -d --remove-orphans' >/dev/null \
  || fail 'rollback did not start the previous release-specific image tag'
if grep -F 'image rm' "$docker_log" >/dev/null; then
  fail 'a repeated SHA deployment removed a rollback image'
fi

printf 'CI deploy simulation passed: transfer, protected config, extraction, same-SHA retry, and rollback.\n'
