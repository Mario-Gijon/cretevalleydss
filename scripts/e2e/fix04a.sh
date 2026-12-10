#!/usr/bin/env bash
set -Eeuo pipefail

PROJECT="cretevalley-fix04a"
DSS_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/../.." && pwd)"
GIS_DIR="$(cd -- "$DSS_DIR/../CreteValleyGIS" && pwd)"
BASE_COMPOSE="$DSS_DIR/docker-compose.e2e.yml"
FIX_COMPOSE="$DSS_DIR/docker-compose.fix04a.yml"
RUNTIME_DIR="/tmp/$PROJECT"
ENV_FILE="$RUNTIME_DIR/compose.env"

mkdir -p "$RUNTIME_DIR"
chmod 700 "$RUNTIME_DIR"

ensure_synthetic_environment() {
  if [[ ! -f "$ENV_FILE" ]]; then
    umask 077
    {
      printf 'FIX04A_JWT_SECRET=%s\n' "$(openssl rand -hex 32)"
      printf 'FIX04A_JWT_REFRESH=%s\n' "$(openssl rand -hex 32)"
      printf 'FIX04A_GIS_SERVICE_TOKEN=%s\n' "$(openssl rand -hex 32)"
      printf 'FIX04A_POSTGIS_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 32)"
      printf 'FIX04A_POSTGIS_APP_PASSWORD=%s\n' "$(openssl rand -hex 32)"
    } > "$ENV_FILE"
    chmod 600 "$ENV_FILE"
  fi
  if [[ "$(stat -c '%a' "$ENV_FILE")" != "600" ]]; then
    chmod 600 "$ENV_FILE"
  fi
}

compose() {
  docker compose \
    --project-name "$PROJECT" \
    --project-directory "$DSS_DIR" \
    --env-file "$ENV_FILE" \
    -f "$BASE_COMPOSE" \
    -f "$FIX_COMPOSE" \
    "$@"
}

preflight() {
  [[ "$PROJECT" == "cretevalley-fix04a" ]] || { echo "Unexpected Compose project name." >&2; exit 2; }
  docker info >/dev/null
  git -C "$GIS_DIR" branch --show-current | rg -q '^feat/gis-dss-integration$'
  git -C "$DSS_DIR" branch --show-current | rg -q '^feat/gis-dss-integration$'
  docker volume inspect cretevalleygis_qgis_world_data >/dev/null
  compose config -q
}

wait_health() {
  local service="$1" deadline=$((SECONDS + 180)) container state health
  while (( SECONDS < deadline )); do
    container="$(compose ps --all -q "$service" 2>/dev/null || true)"
    if [[ -n "$container" ]]; then
      state="$(docker inspect --format '{{.State.Status}}' "$container" 2>/dev/null || true)"
      health="$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$container" 2>/dev/null || true)"
      if [[ "$state" == "running" && ( "$health" == "healthy" || "$health" == "none" ) ]]; then
        return 0
      fi
      if [[ "$state" == "exited" || "$state" == "dead" ]]; then
        compose logs --tail=80 "$service" >&2 || true
        echo "$service stopped before becoming ready." >&2
        return 1
      fi
    fi
    sleep 2
  done
  compose logs --tail=80 "$service" >&2 || true
  echo "Timed out waiting for $service." >&2
  return 1
}

wait_url() {
  local url="$1" deadline=$((SECONDS + 120))
  until curl --fail --silent --show-error "$url" -o /dev/null; do
    if (( SECONDS >= deadline )); then
      echo "Timed out waiting for $url" >&2
      return 1
    fi
    sleep 2
  done
}

start_stack() {
  ensure_synthetic_environment
  preflight
  compose up -d --no-build --pull never
  compose --profile migrations run --rm gis-migrate-e2e upgrade head
  for service in mongo-e2e decision-models-service-e2e backend-e2e frontend-e2e \
    gis-postgis-e2e gis-qgis-server-e2e gis-backend-e2e gis-frontend-e2e \
    gis-qwc2-e2e model-forge-e2e; do
    wait_health "$service"
  done
  wait_url http://127.0.0.1:15175/api/health
  wait_url http://127.0.0.1:15174/login
  wait_url http://127.0.0.1:15172/openapi.json
  wait_url http://127.0.0.1:15177/
  compose ps
  printf '\nE2E GIS: http://localhost:15177  DSS: http://localhost:15174\n'
}

verify_stack() {
  preflight
  for service in mongo-e2e decision-models-service-e2e backend-e2e frontend-e2e \
    gis-postgis-e2e gis-qgis-server-e2e gis-backend-e2e gis-frontend-e2e \
    gis-qwc2-e2e model-forge-e2e; do
    wait_health "$service"
  done
  wait_url http://127.0.0.1:15175/api/health
  wait_url http://127.0.0.1:15174/login
  wait_url http://127.0.0.1:15172/openapi.json
  wait_url http://127.0.0.1:15177/
  curl --fail --silent 'http://127.0.0.1:15178/ogc/world?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.3.0' -o /dev/null
  docker exec "$(compose ps -q mongo-e2e)" mongosh --quiet --eval 'if (!db.adminCommand({ping: 1}).ok || !db.hello().isWritablePrimary) quit(1)'
  docker exec "$(compose ps -q gis-postgis-e2e)" pg_isready -U cretevalleygis_admin -d cretevalleygis_e2e >/dev/null
  docker exec "$(compose ps -q gis-backend-e2e)" /opt/backend-venv/bin/python -c \
    'import os, psycopg; c=psycopg.connect(host=os.environ["DATABASE_HOST"], dbname=os.environ["DATABASE_NAME"], user=os.environ["DATABASE_USER"], password=os.environ["DATABASE_PASSWORD"]); print(c.execute("select current_database(), current_user").fetchone()); c.close()'
  compose ps
}

run_tests() {
  preflight
  compose exec -T backend-e2e bun run test -- tests/dssGisWorkflow.integration.test.js "$@"
  local gis_container="$(compose ps -q gis-backend-e2e)"
  docker cp "$GIS_DIR/Backend/tests/test_terrain_processing.py" "$gis_container:/tmp/fix04a-test_terrain_processing.py"
  docker cp "$GIS_DIR/Backend/tests/test_zonal_statistics.py" "$gis_container:/tmp/fix04a-test_zonal_statistics.py"
  docker cp "$GIS_DIR/Backend/tests/test_objective_criteria.py" "$gis_container:/tmp/fix04a-test_objective_criteria.py"
  docker cp "$GIS_DIR/Backend/tests/test_issue_preparation.py" "$gis_container:/tmp/fix04a-test_issue_preparation.py"
  docker cp "$GIS_DIR/Backend/tests/fixtures" "$gis_container:/tmp/fixtures"
  docker exec -e PYTHONPATH=/app:/io/scripts -e TERRAIN_TEST_SCRIPTS=/io/scripts \
    "$gis_container" /opt/backend-venv/bin/python /tmp/fix04a-test_terrain_processing.py \
    TerrainProcessingTests.test_flat_surface_keeps_orientation_undefined_and_cache_is_versioned
  docker exec -e PYTHONPATH=/app:/io/scripts -e TERRAIN_TEST_SCRIPTS=/io/scripts \
    "$gis_container" /opt/backend-venv/bin/python /tmp/fix04a-test_terrain_processing.py \
    TerrainProcessingTests.test_source_mosaic_rejects_gaps_and_mixed_nodata_semantics
  docker exec -e PYTHONPATH=/app:/io/scripts -e TERRAIN_TEST_SCRIPTS=/io/scripts \
    "$gis_container" /opt/backend-venv/bin/python /tmp/fix04a-test_zonal_statistics.py ZonalStatisticsTests
  docker exec -e PYTHONPATH=/app:/io/scripts -e TERRAIN_TEST_SCRIPTS=/io/scripts \
    "$gis_container" /opt/backend-venv/bin/python /tmp/fix04a-test_objective_criteria.py ObjectiveCriteriaTests
  docker exec -e PYTHONPATH=/app:/io/scripts -e TERRAIN_TEST_SCRIPTS=/io/scripts \
    "$gis_container" /opt/backend-venv/bin/python /tmp/fix04a-test_issue_preparation.py
  mkdir -p "$RUNTIME_DIR/evidence"
  local container="$(compose ps -q backend-e2e)"
  for file in fix04a-topsis-evidence.json fix04a-aras-evidence.json fix04a-eligibility-matrix.json; do
    if docker exec "$container" test -f "/e2e-data/$file"; then
      docker cp "$container:/e2e-data/$file" "$RUNTIME_DIR/evidence/$file"
    fi
  done
  printf 'Evidence directory: %s/evidence\n' "$RUNTIME_DIR"
}

clean_stack() {
  ensure_synthetic_environment
  preflight
  compose down --volumes --remove-orphans
  rm -f "$ENV_FILE"
  rmdir "$RUNTIME_DIR" 2>/dev/null || true
}

ensure_synthetic_environment
case "${1:-}" in
  start) start_stack ;;
  verify) verify_stack ;;
  test) shift; run_tests "$@" ;;
  status) preflight; compose ps ;;
  logs) preflight; compose logs --tail=200 "${2:-}" ;;
  stop) preflight; compose stop ;;
  clean) clean_stack ;;
  *)
    echo "Usage: $0 {start|verify|test [vitest args...]|status|logs [service]|stop|clean}" >&2
    exit 2
    ;;
esac
