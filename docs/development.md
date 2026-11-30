# Development Docker Setup

This document covers the local development workflow only.

For production-style local testing and server deployment, see [deployment.md](./deployment.md).

## Workflow

The routine local frontends are DSS at `http://localhost:5173` and GIS at `http://localhost:5177`: keep one instance/tab for each and avoid extra Vite servers. Existing backends and internal services remain on their current local ports. E2E runs may use isolated ports, but stop their containers after the run and keep their data volumes unless deletion is explicitly authorized.

Use the existing development accounts for manual checks; do not create accounts for convenience. Keep `DISABLE_OUTBOUND_EMAILS=true` so testing never sends real invitations. Do not put passwords or signing secrets in source, docs, browser URLs, or commits.

DSS remains the only identity authority. Its `HttpOnly` access cookie is verified by GIS against the same local `JWT_SECRET`; configure `DSS_JWT_SECRET` in the ignored GIS `.env` with the DSS value. A separate random `GIS_SERVICE_TOKEN` is shared only by the two backend `.env` files for private backend-to-backend publication and account verification. Use random local signing keys, not the template values in `.env.example`.

Run the full local stack with Docker:

```bash
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f docker-compose.dev.yml up --build
```

This workflow builds from local source code and keeps the normal development setup:

- Frontend dev server on http://localhost:5173
- Backend API on http://localhost:5000/api
- DecisionModelsService on http://localhost:7000
- ModelForge on http://localhost:7100

Inside Docker networking:

- Backend calls DMS at `http://decision-models-service:7000`
- Backend calls ModelForge at `http://model-forge:7100`
- Frontend dev calls backend with `VITE_API_BACK=http://localhost:5000/api`

## Required env files

Create the local development env files from the safe examples:

```bash
cp Backend/.env.example Backend/.env
cp Frontend/.env.development.example Frontend/.env.development
```

Fill `Backend/.env` locally with your own credentials. Never commit `.env` files.

## Common commands

Start:

```bash
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f docker-compose.dev.yml up --build
```

Restart without rebuilding:

```bash
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f docker-compose.dev.yml up
```

Stop:

```bash
docker compose -f docker-compose.dev.yml down
```

Rebuild after dependency or Dockerfile changes:

```bash
docker compose -f docker-compose.dev.yml build --no-cache
```

The Model Forge development service runs as the host developer's numeric UID/GID
so files created under the repository bind mount remain editable from the host.
The commands above set `LOCAL_UID` and `LOCAL_GID` dynamically; the Compose file
falls back to `1000:1000` when they are not provided.

## Logs

```bash
docker compose -f docker-compose.dev.yml logs -f frontend
docker compose -f docker-compose.dev.yml logs -f backend
docker compose -f docker-compose.dev.yml logs -f decision-models-service
docker compose -f docker-compose.dev.yml logs -f model-forge
```

## Optional health checks

```bash
curl http://localhost:5000/api/health
curl http://localhost:7000/health
curl http://localhost:7100/health
```

## Notes

Hot reload should work through the existing bind mounts and containerized dependency folders.

If you pull new changes that affect dependencies or Dockerfiles, rerun with `--build`.
