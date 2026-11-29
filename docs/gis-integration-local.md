# Local GIS publication handoff

The development handoff lets a draft in Create Issue open the GIS at `http://localhost:5177`, select an immutable objective-comparison publication, and return to `http://localhost:5173/dashboard/create` for review. Manual alternatives remain available. Returning without a publication does not change the draft.

The DSS API issues a random, short-lived handoff state bound to the authenticated user and the saved browser draft context. On return, the authenticated DSS API fetches the publication from `GIS_SERVICE_URL`, displays alternatives and objective values for review, and imports selected alternatives only after confirmation. Geographic source IDs, publication IDs, and DSS alternative IDs are stored in the local draft. Criteria values are provenance/preview data only; this flow does not add them to model evaluation inputs or create an Issue record.

## Configuration and start

This feature is development-only. The API requires `NODE_ENV=development` and `GIS_INTEGRATION_ENABLED=true`; production Compose does not enable or route it. Keep the local URLs on loopback and configure the same `GIS_INTEGRATION_NETWORK` value in both repositories (default `cretevalleygis-dss-integration`). GIS exposes no new host port for this bridge. The Compose development networks use explicit `/24` subnets by default (`10.254.241.0/24` for the GIS bridge and `10.254.242.0/24` for DSS); override `GIS_INTEGRATION_SUBNET` or `DSS_DEV_NETWORK_SUBNET` if they overlap an existing LAN/VPN route.

1. Copy the normal ignored env files from their examples and fill the DSS backend's local database/auth settings.
2. In GIS `.env`, keep `GIS_INTEGRATION_NETWORK=cretevalleygis-dss-integration` and set `DSS_RETURN_URL=http://localhost:5173/dashboard/create`.
3. Start the GIS backend so Compose creates the internal bridge: `docker compose up --build -d backend`.
4. Start the DSS development stack from its repository: `LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f docker-compose.dev.yml up --build -d`.
5. Open Create Issue in the authenticated DSS at <http://localhost:5173/dashboard/create> and use **Create geographical alternatives** in the Alternatives step.

For local backend-to-backend traffic, DSS uses `GIS_SERVICE_URL=http://gis-backend:7200`. The browser never receives a GIS service URL, JWT, password, or arbitrary return destination. The bridge is an internal Docker network; frontend and backend host ports are bound to `127.0.0.1` in development Compose.

## API

All routes require the existing DSS Bearer authentication:

- `POST /api/gis-integration/start` — body `{ "draftContextId": "<uuid>" }`; issues a 15-minute state and configured local GIS URL.
- `POST /api/gis-integration/preview` — body `{ "state": "<opaque-state>", "draftContextId": "<uuid>", "publicationId": "<uuid>" }`; retrieves a sanitized preview from GIS.
- `POST /api/gis-integration/confirm` — same body; re-fetches the publication and consumes the state after confirmation.
- `POST /api/gis-integration/cancel` — body `{ "state": "<opaque-state>", "draftContextId": "<uuid>" }`; consumes a cancelled handoff.

The handoff state is held in memory and expires after 15 minutes, so a DSS backend restart invalidates in-progress returns. No shared authentication, public integration endpoint, background job, or permanent Issue is created by the handoff.
