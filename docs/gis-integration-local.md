# Local GIS publication handoff

The development handoff lets a draft in Create Issue open the GIS at `http://localhost:5177`, select an immutable objective-comparison publication, and return to `http://localhost:5173/dashboard/create` for review. Manual alternatives remain available. Returning without a publication does not change the draft.

The DSS API issues a random handoff state bound to the authenticated user and the saved browser draft context. It expires after eight hours. On return, the authenticated DSS API fetches the publication from `GIS_SERVICE_URL`, displays alternatives and objective values for review, and imports selected alternatives only after confirmation. The Create Issue criteria step can add published objective criteria alongside manual criteria. The browser sends only stable publication, geometry, and criterion IDs. At Issue creation, the DSS fetches each publication again and stores a compact verified snapshot linked to its Alternative and Criterion MongoDB IDs; it does not store geometry or raster data.

Automatic values are resolved per alternative–criterion cell for TOPSIS using `alternativeCriteriaMatrix`. A cell is automatic only when its verified publication snapshot contains a finite value, its units match, and it fits the Issue's `numericContinuous` expression-domain snapshot. Partial coverage is supported: manual alternatives and geographic alternatives without a value remain editable and have no GIS badge. Incompatible measurements remain visible as reference values and their evaluation cells stay editable. Zero is a valid measurement; `null` remains missing. Create Issue shows the available physical range and how many values fit the chosen domain; choose domains whose limits include the measurements and units (for example, area values in hectares), without rescaling them or changing subjective domains.

The verified publication snapshot is the source of truth. The backend restores each automatic cell from that snapshot when an evaluation is read, saved, or submitted, so a browser request cannot replace the value. Cell-level metadata takes precedence; older Issues without it retain the former criterion-wide snapshot behavior. This integration does not migrate or rewrite submitted evaluations, calculated results, or Finished Issues. Traditional Issues without GIS keep their existing behavior. GIS verifies the DSS-issued HttpOnly access cookie and scopes saved projects to its signed user id. DSS publication handoff uses an internal backend token plus the authenticated DSS user id; the browser never receives that token. Existing GIS rows remain unowned until explicitly assigned, and publication readers receive read-only access only after an owner grant. The integration remains local-development-only.

## Configuration and start

This feature is development-only. The API requires `NODE_ENV=development` and `GIS_INTEGRATION_ENABLED=true`; production Compose does not enable or route it. DSS development Compose defaults `DISABLE_OUTBOUND_EMAILS=true`, and invitation sends are also intercepted whenever the GIS development integration is enabled. Keep the local URLs on loopback and configure the same `GIS_INTEGRATION_NETWORK` value in both repositories (default `cretevalleygis-dss-integration`). GIS exposes no new host port for this bridge. The Compose development networks use explicit `/24` subnets by default (`10.254.241.0/24` for the GIS bridge and `10.254.242.0/24` for DSS); override `GIS_INTEGRATION_SUBNET` or `DSS_DEV_NETWORK_SUBNET` if they overlap an existing LAN/VPN route.

1. Copy the normal ignored env files from their examples and fill the DSS backend's local database/auth settings.
2. In GIS `.env`, keep `GIS_INTEGRATION_NETWORK=cretevalleygis-dss-integration` and set `DSS_RETURN_URL=http://localhost:5173/dashboard/create`.
3. Start the GIS backend so Compose creates the internal bridge: `docker compose up --build -d backend`.
4. Start the DSS development stack from its repository: `LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f docker-compose.dev.yml up --build -d`.
5. Open Create Issue in the authenticated DSS at <http://localhost:5173/dashboard/create> and use **Create geographical alternatives** in the Alternatives step.

For local backend-to-backend traffic, DSS uses `GIS_SERVICE_URL=http://gis-backend:7200`. The browser never receives a GIS service URL, JWT, password, or arbitrary return destination. For shared sessions, copy DSS `JWT_SECRET` into GIS `DSS_JWT_SECRET` in ignored local env files and set the same random `GIS_SERVICE_TOKEN` in both backend env files. The GIS development frontend proxies DSS session endpoints over the private Docker network. The bridge is internal; frontend and backend host ports are bound to `127.0.0.1` in development Compose.

## API

All routes require the existing DSS Bearer authentication:

- `POST /api/gis-integration/start` — body `{ "draftContextId": "<uuid>" }`; issues an eight-hour state and configured local GIS URL.
- `POST /api/gis-integration/preview` — body `{ "state": "<opaque-state>", "draftContextId": "<uuid>", "publicationId": "<uuid>" }`; retrieves a sanitized preview from GIS.
- `POST /api/gis-integration/confirm` — same body; re-fetches the publication and consumes the state after confirmation.
- `POST /api/gis-integration/cancel` — body `{ "state": "<opaque-state>", "draftContextId": "<uuid>" }`; consumes a cancelled handoff.

The handoff state is held in memory, so a DSS backend restart invalidates in-progress returns. Each publication response is bounded to 6 MiB, matching the GIS API response limit; the total responses referenced by one Issue are bounded to 8 MiB, and the embedded verified snapshot is capped below MongoDB's 16 MiB document limit. The GIS cookie session is renewed through DSS `/api/auth/refresh`; direct GIS access sends unauthenticated users to the DSS login and returns to GIS without tokens in the URL. `GET /api/objective-comparison-publications/{id}` is available to its owner, administrators, or an explicitly granted DSS account. The owner can create/revoke a reader grant; GIS verifies that target user against the DSS backend first. This development bridge does not authorize public deployment.

## Borrador y recuperación de Create Issue

Create Issue recupera el borrador activo del servidor autenticado mediante `GET /api/auth/gis/drafts/current`. El cliente conserva el `id` y la versión del borrador y envía cambios de datos con `PATCH /api/auth/gis/drafts/{id}`; las operaciones llevan versión e identificador de operación para serializar actualizaciones, detectar conflictos y reconciliar reintentos idempotentes. El autoguardado espera 1,2 s y compara un snapshot de los datos del Issue: el paso activo y el contexto transitorio GIS quedan fuera del snapshot, por lo que navegar no escribe al servidor. Guardar manualmente, iniciar la transferencia GIS y crear el Issue sincronizan primero los datos pendientes.

El paso del asistente se guarda localmente con una clave asociada a la cuenta y al id del borrador actual. Al volver de GIS, la API restaura la selección revisada en el mismo borrador; no crea una publicación por sí sola. El handoff requiere estado firmado por servidor, vinculado a la cuenta y al `draftContextId`, dura ocho horas y se consume al confirmar o cancelar. Un conflicto de versión bloquea nuevas escrituras hasta que el usuario recargue el estado guardado; los fallos de red conservan el borrador y ofrecen reintento. El descarte borra primero el borrador remoto y no debe reutilizarse un identificador anterior para empezar uno nuevo.


## Consulta conjunta de Issues en GIS

Los Issues con alternativas geográficas muestran un único botón **View alternatives in GIS** en Active Issue, evaluación y Finished Issue. El enlace solo contiene el ID del Issue y abre la ventana GIS nombrada; no transporta JWT, contraseñas ni el token interno. Las alternativas manuales y los Issues tradicionales conservan el flujo existente.

Al cargar la vista, GIS presenta sus geometrías publicadas inmutables y los valores de criterios objetivos guardados al crear el Issue. El DSS comprueba assertUserCanAccessIssue en cada solicitud interna; GIS resuelve cada alternativa mediante el ID de alternativa DSS, UUID de publicación y UUID de geometría. No se consulta el permiso general del propietario sobre un proyecto ni el conjunto completo de una publicación. Esto permite importaciones parciales y varias publicaciones en un Issue, y conserva la forma original aunque cambie el proyecto de trabajo GIS.

La vista GIS es de solo lectura: no ofrece herramientas para editar, borrar o volver a publicar las alternativas. Las alternativas sin geometría se etiquetan como manuales. Se puede cambiar la cartografía actual y alternar el visor general 3D; las geometrías/valores son históricos, pero no se archiva un modelo de elevación histórico. **Volver al DSS** conserva la ventana de evaluación y sus cambios pendientes.

Mantén el backend GIS unido a la red privada cretevalleygis-dss-integration y DSS_GIS_ISSUE_CONTEXT_URL apuntando al endpoint interno del DSS. La cookie HttpOnly permite renovar la sesión con el endpoint DSS existente. No expongas este puente en una instancia pública.

## Guion local de demostración

Para un Issue sintético nuevo, combina dos alternativas manuales con dos alternativas geográficas importadas desde una publicación confirmada. Añade criterios GIS de superficie y perímetro y al menos un criterio subjetivo. En la matriz, las celdas GIS compatibles se completan y bloquean por separado; las alternativas manuales o sin dato conservan campos editables. El selector de dominios informa del rango publicado: configura un dominio numérico que cubra las unidades físicas antes de crear el Issue. Usa únicamente cuentas locales existentes, mantén `DISABLE_OUTBOUND_EMAILS=true` y no reutilices Issues reales ni Issues con evaluaciones entregadas.

## Presentación vigente del asistente

Los criterios GIS hoja muestran en Summary su modo efectivo: **Objective values** solo cuando TOPSIS con `alternativeCriteriaMatrix` admite la automatización y el borrador conserva esa opción; los demás casos muestran **Expert evaluation**. Los nodos GIS organizativos con hijos no reciben una etiqueta de celda. La etiqueta no modifica el criterio, los pesos ni la referencia publicada.

Las ayudas de procedencia permiten consultar el nombre y la descripción completos; las etiquetas solares breves no sustituyen los identificadores, las unidades ni la fuente guardada. Expression domains indica los dominios admitidos mediante una nota compacta. Una medición solar válida basada en una celda nativa se identifica como limitación de representatividad, no como una advertencia de cobertura. Los avisos de cobertura parcial, ausencia de datos e incompatibilidad conservan su tratamiento existente.

## Límite de despliegue

La integración descrita es de desarrollo local. `docker-compose.yml` de DSS no habilita ni enruta el puente GIS; el `compose.yaml` de GIS es el entorno Vite local ligado a loopback. Las cookies, los orígenes, TLS/proxy inverso, DNS, redes y URLs públicas no se han certificado para producción. Antes de desplegar GIS–DSS en un servidor compartido se requiere conocer los recursos asignados, definir el perímetro de red y orígenes públicos, revisar cookies/CORS, provisionar secretos fuera del repositorio y diseñar un Compose de producción que exponga explícitamente el puente interno. El Compose de desarrollo no debe publicarse como configuración de servidor.
