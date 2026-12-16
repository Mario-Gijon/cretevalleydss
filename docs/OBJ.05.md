# OBJ.05 · Validación integral y preparación de activación GIS–DSS

## Dictamen

**Apto con restricciones documentadas.** La integración se ha validado con servicios reales y datos sintéticos aislados. El entorno habitual permanece operativo, con la creación del contrato 2 deshabilitada y el catálogo pendiente de sincronización. No se ha autorizado ni ejecutado la activación.

Antes de activar se requiere autorización explícita, respaldo con restauración verificada, revisión de la simulación del catálogo y aprobación de sus diferencias. Seguir [el procedimiento](OBJ.05-activation-runbook.md) y [la lista de liberación](OBJ.05-release-checklist.md). Los escenarios del contrato 2 siguen bloqueados hasta disponer de su adaptador. La capacidad objetiva se limita a TOPSIS numérico.

## Alcance y referencias

Puntos de partida verificados en `feat/gis-dss-integration` con árboles limpios y referencias remotas coincidentes.

| Repositorio | Commit inicial |
| --- | --- |
| DSS | `9048537bc0e8ea90d68e8782349a70df96de5892` |
| GIS | `02070a6f7f6f925cf424d8176793484299f97235` |

Se revisaron OBJ.01, sus documentos de capacidades y planificación, OBJ.02, OBJ.03 y OBJ.04. Las evidencias de OBJ.04 se contrastaron con nuevas ejecuciones reales y regresiones.

## Auditoría de contratos y flujos

| Área | Comprobación y protección |
| --- | --- |
| Contrato de entrada | `Backend/modules/issues/creation/decisionInputContract.js`, `normalizeCreateIssueInput.js` y `createIssue.js` distinguen la versión 2. La ausencia de versión conserva la ruta histórica. La creación nueva requiere la bandera del backend. |
| Fuentes y elegibilidad | `Backend/modules/gisIntegration/resolveObjectiveCriterionContract.js` verifica identidad, geometría, unidad, valor y elegibilidad frente a GIS. Las publicaciones nuevas contienen la identidad de preparación 1.3. Las históricas se conservan con su esquema y política originales. |
| Instantáneas | `Backend/modules/issues/stateSnapshots/issueStateSnapshot.js` y `Issue.gisIntegration` conservan la selección verificada. La ejecución de un Issue usa la instantánea guardada y evita sustituirla por publicaciones posteriores. |
| Modalidades y matrices | `buildDecisionContext.js`, `objectiveDecisionContract.js` y `decisionPlugins/evaluations/structures/alternativeCriteriaMatrix` separan hojas objetivas de preferencias. Las primeras no necesitan dominio de expresión. Las segundas conservan dominio y validación. La matriz reconstruye las columnas físicas y recibe únicamente preferencias de los expertos. |
| Ponderación y ejecución | `computeIssueEvaluationStage.js`, `buildIssueModelRequestPayload.js` y los adaptadores de ponderación mantienen pesos del creador y de expertos. DMS recibe una matriz colectiva y pesos. No se agregan rankings individuales ni se habilita consenso nuevo. |
| Consultas | `active`, `finished/finishedPayload`, `resultsAnalysis` y `serializeGisDecisionResult.js` conservan resultados guardados. GIS consume la sección opcional mediante `Backend/app/dss_issue_view.py` y `DssIssueAlternativesPanel.tsx`. |
| Catálogo y extensiones | `objectiveValueCapabilities.js`, `modelManifest.mapper.js` y los registros compartidos validan capacidades explícitas y estructuras. Model Forge no infiere una capacidad objetiva ausente. Solo TOPSIS declara ejecución objetiva. |
| Borradores | `Frontend/src/features/createIssue/logic/createIssueDraftState.js` y `Backend/modules/issueDrafts/input.js` preservan modalidad, fuentes, pesos y versión. Se revisaron cambios de modelo y modalidad, importación GIS, navegación y recuperación. |

Se mantuvieron la jerarquía, orden e identificadores de criterios y alternativas, así como Benefit/Cost. La referencia GIS de una hoja experta es informativa. Los valores físicos se muestran de solo lectura y no se duplican en los envíos expertos. Las validaciones rechazan fuentes o unidades alteradas, datos ausentes e incompatibilidades. Los reintentos y revisiones conservan su semántica histórica.

## Matemática

La referencia decimal independiente del ejecutor comprueba norma euclídea por columna, pesos, ideales y antiideales según Benefit/Cost, distancias, puntuación `D− / (D+ + D−)` y rango. Las columnas constantes conservan su peso. Las columnas nulas quedan en cero. Cuando ambos ideales coinciden, las puntuaciones son 0,5, todas las alternativas comparten rango 1 y `discriminates=false`. Se verificaron empates parciales, negativos, decimales, peso cero y rechazo de valores ausentes o no finitos.

`DecisionModelsService/tests/models/test_topsis_decimal_reference.py` añade ocho casos con referencia independiente. Se contrastaron además ocho casos contra el DMS real con aritmética decimal de 60 dígitos, incluida la media de dos expertos en una matriz mixta. Los algoritmos históricos no se modificaron.

## Recorridos reales aislados

Se reutilizó el proyecto Docker de OBJ.04, con MongoDB, PostGIS, GIS, DSS, DMS y Model Forge separados del entorno habitual. El script `Backend/scripts/validate-obj04-isolated.js` crea únicamente datos sintéticos. Se verificaron creación, validación, evaluación, resolución, consulta, publicación y acceso no autorizado.

| Caso | Resultado |
| --- | --- |
| A | Tres alternativas físicas, pesos del creador y resolución sin expertos. |
| B | Matriz mixta, dos expertos, media colectiva y rechazo de cambios en las mediciones. |
| C | Pesos de expertos con criterios objetivos, sin preferencias ficticias. |
| D | Solo preferencias expertas, con referencias GIS informativas y dominios numéricos. |
| E y H | Rechazo de datos incompletos, versiones, modelos, referencias y accesos inválidos. |
| F | DMS real con columnas constantes y nulas, empates parciales y ausencia de discriminación. |
| G | Issue tradicional y GIS heredado, resultados y borradores recuperables después de reiniciar servicios. |

Se creó además un Issue sintético completamente empatado para comprobar su consulta en DSS y GIS. Los contenedores aislados de OBJ.04 quedaron activos y sus volúmenes se conservaron. La ejecución UX12 necesitó una base PostGIS sintética adicional. Sus contenedores se detuvieron al terminar y sus volúmenes se conservaron. No se ejecutó una migración sobre datos habituales.

Las huellas por documento de 15 colecciones aisladas se compararon antes y después. Ningún documento preexistente cambió. Se admitieron las inserciones sintéticas del recorrido. La comparación no incluye sesiones, notificaciones ni auditoría.

## Entorno habitual en lectura

| Servicio | URL y estado |
| --- | --- |
| DSS | [Frontend](http://localhost:5173), [API de salud](http://localhost:5000/api/health) · HTTP 200 |
| GIS | [Frontend](http://localhost:5177), [API de salud](http://localhost:7200/health) · HTTP 200 |
| DMS | [Salud](http://localhost:7000/health) · HTTP 200 |
| Model Forge | [Salud](http://localhost:7100/health) · HTTP 200 |
| Persistencia y mapa | MongoDB y PostGIS accesibles, volúmenes conservados. QGIS Server y QWC2 en ejecución. |

El backend GIS habitual se ejecuta desde una imagen existente. La corrección de código queda en el repositorio y se validó en pruebas aisladas. No se reconstruyó ni desplegó la imagen habitual durante OBJ.05. Antes de activar hay que confirmar que la imagen aprobada contiene el lector actualizado.

La sesión compartida GIS–DSS respondió 200 y la lectura autenticada de una publicación GIS respondió 200. La lectura sin token y el acceso directo no autenticado a la API de creación respondieron 401. Una petición autenticada válida con la bandera deshabilitada se comprobó en una instancia aislada y respondió 400 con `DECISION_INPUT_CONTRACT_DISABLED`, sin crear un Issue.

`OBJECTIVE_DECISION_V2_ENABLED` y `VITE_OBJECTIVE_DECISION_V2_ENABLED` permanecieron deshabilitadas. Se verificó la configuración efectiva del frontend servido. `executionEnabled=true` en la definición DMS de TOPSIS declara capacidad del modelo y no habilita por sí solo la creación. El catálogo habitual aún carece de esa declaración.

Se compararon huellas de las colecciones habituales de alternativas, borradores, evaluaciones, dominios, modelos, Issues, resultados, participaciones y usuarios. No hubo cambios. En GIS se compararon las huellas agregadas de geometrías, análisis, publicaciones, comparaciones y proyectos. Tampoco hubo cambios. La comprobación de borradores habituales fue de lectura y no se editó ninguno.

## Simulación del catálogo habitual

La simulación de `runModelManifestDryRun` se ejecutó dos veces en lectura con el manifiesto DMS actual. Hay 18 modelos almacenados, 16 entradas sincronizables y 16 coincidencias. No hay altas ni candidatos a eliminación, campos de ejecución inválidos o diferencias de visibilidad local. `topsis_sort_2016` y `ahp_sort_i` no tienen definición activa en el manifiesto y están referenciados por Issues. La simulación los marca como eliminaciones bloqueadas. Sus identificadores y referencias permanecen intactos.

La tabla detalla los ocho registros con diferencias técnicas. Los campos ausentes pasarían a objetos vacíos salvo la capacidad de TOPSIS. Los nombres indican rutas del documento del modelo.

| Modelo | Campos que cambiarían al sincronizar |
| --- | --- |
| `ahp_criteria_weights` | `request.example.modelParameters` |
| `borda` | `request.example.modelParameters` |
| `manual_criteria_weights` | `request.example.modelParameters` |
| `preference_order_criteria_weights` | `request.example.modelParameters` |
| `herrera_viedma_crp` | `response.example.data.rawOutput.diagnostics.changes`, `response.example.data.rawOutput.suggested_next_evaluations` |
| `topsis` | `objectiveValueCapabilities` pasa de nulo a versión 1 con contrato 2, `physicalNumeric`, `alternativeCriteriaMatrix`, soporte mixto, valores finitos de cualquier signo, rechazo de ausentes y validación del modelo para constantes y empates. `executionEnabled=true`. |
| `topsis_2tuple` | `response.example.data.plotsGraphic`, `response.example.data.rawOutput.plots_graphic` |
| `two_tuple` | `parameters[0].default.options`, `parameters[1].default.options`, `request.example.modelParameters.criteriaAggregation.options`, `request.example.modelParameters.expertAggregation.options`, `response.example.data.plotsGraphic`, `response.example.data.rawOutput.criteria_aggregation.options`, `response.example.data.rawOutput.expert_aggregation.options` |

La prueba aislada `objectiveManifestSync.integration.test.js` comprueba que una segunda sincronización deja los documentos iguales. La sincronización administrativa puede eliminar modelos gestionados ausentes y sin referencias. Antes de autorizarla se deben revisar de nuevo los candidatos y referencias. No se sincronizó el catálogo habitual.

## Regresiones y evidencias

| Comprobación | Resultado |
| --- | --- |
| Backend DSS | 1.229 aprobadas y 3 omitidas en la suite general. Las 3 UX12 se ejecutaron después con MongoDB y PostGIS aislados y aprobaron. La primera tentativa carecía de la variable de integración y se repitió correctamente. |
| Frontend DSS | 1.146 aprobadas en tres ejecuciones completas. 48 pruebas focalizadas posteriores aprobadas. Lint y build aprobados. |
| GIS | 27 pruebas de contratos y publicación con PostGIS aprobadas. Build y comprobación de tipos aprobados. |
| DMS | 451 aprobadas, incluidos los casos decimales. Se emitieron advertencias de dependencias y visualización. |
| Model Forge | 62 aprobadas. |
| Idempotencia | Regresión de sincronización aislada aprobada. |
| Formato | `git diff --check` en ambos repositorios. |

El build DSS se repitió con salida temporal porque el directorio `Frontend/dist` existente no permitía escritura al usuario del proceso. No se cambiaron sus permisos ni sus archivos.

Las capturas proceden de Chromium con usuarios sintéticos. Se inspeccionaron las vistas de escritorio y móvil.

| Vista | Escritorio | Móvil |
| --- | --- | --- |
| Matriz mixta | [DSS](OBJ.05-evidence/mixed-desktop.png) | [DSS](OBJ.05-evidence/mixed-mobile.png) |
| Escenarios bloqueados | [DSS](OBJ.05-evidence/scenarios-desktop.png) | [DSS](OBJ.05-evidence/scenarios-mobile.png) |
| Empate sin discriminación | [DSS](OBJ.05-evidence/tie-desktop.png) | [DSS](OBJ.05-evidence/tie-mobile.png) |
| Resultado publicado | [GIS](OBJ.05-evidence/gis-tie-desktop.png) | [GIS](OBJ.05-evidence/gis-tie-mobile.png) |

## Defectos corregidos y límites

La vista de modelos ofrecía crear escenarios que el backend ya rechazaba para el contrato 2. La interfaz ahora explica la limitación y conserva el acceso a los resultados guardados. La indicación de empate se perdía al publicar en GIS. El resultado transmite el indicador opcional almacenado y ambas interfaces explican la ausencia de discriminación. Se añadieron regresiones sin recalcular resultados ni cambiar el diseño de las matrices.

Las advertencias de dependencias, el tamaño de algunos fragmentos del build y la carga de cartografía externa no bloquearon las comprobaciones. Los escenarios del contrato 2, la ampliación a otros modelos objetivos y cualquier activación quedan pendientes de trabajos o autorizaciones independientes. No se modificaron credenciales, CI/CD, publicaciones históricas ni datos habituales.
