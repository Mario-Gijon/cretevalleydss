# AHP.01 — Ponderación de criterios con AHP

## Resultado

AHP permite comparar criterios, calcular y aplicar pesos durante Create Issue y recoger evaluaciones de expertos. Los cálculos se ejecutan en Decision Models Service (DMS). El DSS valida, remapea y persiste los resultados mediante sus contratos habituales. GIS conserva su código y sus datos.

## Auditoría inicial

Ambos repositorios estaban limpios en `feat/gis-dss-integration`. DSS estaba en `9e3537654d5c5c8fb93103b77b2d6ccd5fbdee29` y GIS en `aa9b82ab3c5b573caf8cae7b42245c19bcd85317`. Se revisaron los worktrees y los servicios habituales. No se modificaron otros worktrees.

La lectura de `issuemodels` en MongoDB identificó un registro persistido llamado **AHP Criteria Weights**, con `apiModelKey` igual a `ahp_criteria_weights`. Su origen de sincronización era `DecisionModelsService`, con `manifestSync.isStale` en `false`. Declaraba `implementationStatus: ready`, `modelKind: criteriaWeighting`, `supportsCreatorCriteriaWeighting: true`, `supportsExpertCriteriaWeighting: true`, la estructura `criteriaPairwiseAHP` y `POST /ahp_criteria_weights`. El registro no demuestra por sí solo si se generó inicialmente con Model Forge.

En el checkpoint auditado faltaban en los registros del DSS la vista y el inicializador de esa estructura, y el servicio de modelos no tenía la implementación activa correspondiente. Se localizó una implementación matemática anterior en el historial local y se adaptó al contrato actual. La capacidad declarada para expertos tampoco disponía de un flujo completo en la versión auditada.

La advertencia procedía del listado global de opciones de `CriteriaWeightingPanel.jsx`. El panel comprobaba `View` y `buildInitialEvaluation` y avisaba sobre cualquier modelo sin esas capacidades, aunque no estuviera seleccionado. Se incorporaron la estructura y el servicio que faltaban. Las advertencias restantes se limitan al método seleccionado y describen la disponibilidad para el usuario.

## Arquitectura y contratos

La estructura genérica `criteriaPairwise` pertenece a `criteriaWeighting`. Comparte la validación de pares, el guardado de borradores y el remapeo de identificadores. `criteriaPairwiseAHP` conserva la clave del registro existente y añade la validación de la escala Saaty. La vista presenta cada par una sola vez, su inversa y la diagonal unitaria. No se usa la estructura de comparación de alternativas. La capacidad opcional `CreatorResultDetails` permite que cada complemento presente sus propios diagnósticos sin incorporarlos al asistente genérico.

El registro descubre las estructuras por sus módulos habituales. El registro de DMS descubre `models/ahp_criteria_weights/definition.py` y publica su endpoint y capacidades en el manifiesto. Se conserva la compatibilidad con los mecanismos de generación e instalación de Model Forge. Sus plantillas y su ciclo de sincronización permanecen sin cambios. No fue necesaria una sincronización de escritura del registro existente.

El contrato de entrada utiliza `modelParameters`, `context.criteria`, `context.structure` y `evaluations[].payload.comparisons`. Cada comparación contiene `criterionId`, `comparedCriterionId` y `value`. Se rechazan pares duplicados, incompletos, desconocidos o fuera de escala. La salida contiene `weightsByCriterion`, `collectiveEvaluations`, `consensusMeasure` y `rawOutput`. Los diagnósticos individuales y la agregación quedan disponibles en la salida colectiva.

La previsualización autenticada `POST /api/issues/criteria-weighting/preview` reutiliza la preparación y validación de solicitudes de creación y el ejecutor genérico. No crea un Issue ni registra un intento de ejecución. Al crear el Issue se remapean los identificadores temporales y se vuelve a ejecutar el modelo mediante el mecanismo de ejecución registrado. El resultado se valida y normaliza antes de persistirlo. Los pesos enviados por el navegador no son la fuente de autoridad.

El borrador conserva la aplicación de la previsualización junto a una firma del modelo, parámetros, criterios y comparaciones. Cambiar nombres o tipos invalida el resultado mostrado. Añadir, eliminar o reordenar identificadores cambia la identidad de inicialización y reinicia las comparaciones. Los pares se identifican por sus IDs, no por posiciones. El DSS existente admite la ponderación de padres en modo experto y de hojas en modo creador. La interfaz mantiene esa distinción.

## Evidencia matemática

DMS construye una matriz positiva recíproca con diagonal 1 y obtiene el vector propio derecho principal normalizado. Valida la escala 1–9 y sus recíprocos, la finitud del vector y el residuo de la ecuación propia. Para tres o más criterios calcula `CI = (λmax − n)/(n − 1)` y `CR = CI/RI`. Un CR superior a 0,10 recomienda revisión y permite continuar. Para uno y dos criterios el índice se declara no aplicable. La tabla RI disponible llega a 15 criterios.

La matriz de tres criterios con comparaciones 2, 6 y 3 produce pesos 0,6, 0,3 y 0,1. El ciclo inconsistente de comparaciones 3 produce `λmax = 13/3` y activa la revisión. La prueba independiente reconstruye la figura 4 de [Ishizaka, Pearman y Nemery, AHPSort](https://pure.port.ac.uk/ws/files/169321/AHPSort_Final.pdf) y contrasta sus pesos con la tabla 4. Los pesos obtenidos son aproximadamente 0,564526, 0,080645, 0,233734, 0,080645 y 0,040450, con CR 0,051191.

Cada experto se resuelve por separado. Cuando hay varios, el servicio MCC existente agrega sus vectores normalizados. Se conservan los pesos y diagnósticos individuales para trazabilidad. El AHP no calcula puntuaciones de alternativas.

## Archivos

Los cambios se limitan a DSS.

- Backend `modules/decisionPlugins/evaluations/structures/criteriaPairwise/` y `criteriaPairwiseAHP/` para registro, validación y remapeo.
- Backend `modules/issues/creation/initialCriteriaWeights/runCriteriaWeightApiModel.js`, `controllers/issues/criteriaWeightingPreview.controller.js` y `routes/issue.route.js` para previsualización y validación de resultados.
- DMS `models/ahp_criteria_weights/` y `models/saaty_scale.py` para definición, contrato, cálculo, ejemplos y especificación matemática.
- Frontend `src/features/decisionPlugins/evaluations/structures/criteriaPairwise/` y `criteriaPairwiseAHP/` para la vista y el registro, y `src/features/decisionPlugins/evaluations/evaluationStructureRegistry.js` para validar la capacidad opcional de presentación.
- Frontend `src/features/createIssue/criteria/components/CreatorCriteriaWeightingPreview.jsx`, `CriteriaWeightingPanel.jsx`, `CriteriaWeightingMccAction.jsx`, `src/features/createIssue/logic/createIssueCriteriaWeightingInitialization.js` y `src/services/issue.service.js` para el asistente y su previsualización.
- Pruebas en `Backend/tests/decisionPlugins/structures/criteriaPairwise.test.js`, `Backend/tests/issues/creation/ahpCriteriaWeighting.integration.test.js`, `DecisionModelsService/tests/models/test_ahp_criteria_weights.py`, `Frontend/tests/features/decisionPlugins/structures/criteriaPairwise/` y `Frontend/tests/features/createIssue/createIssueCriteriaWeightingInitialization.test.js`.
- `Backend/scripts/e2e/seedAhp01.js`, `Frontend/e2e/ahp01.spec.js` y `docs/evidence/AHP.01/` aportan datos sintéticos, recorridos y capturas.

## Validaciones realizadas

| Comprobación | Resultado |
| --- | --- |
| DMS, AHP, Manual, BWM, Preference Order y TOPSIS | 66 pruebas correctas |
| DMS, API dinámica, manifiesto, salud y registros | 44 pruebas correctas |
| Model Forge, suite completa con raíces temporales | 52 pruebas correctas |
| Backend, selección de creación, evaluaciones, Decision Plugins e integración GIS | 32 archivos y 473 pruebas correctas |
| Integración AHP tras ampliar la resolución sintética | 3 pruebas correctas |
| Frontend, selección de registros, vistas y Create Issue | 9 archivos y 56 pruebas correctas |
| Frontend, registros, vistas e inicialización tras el ajuste final | 3 archivos y 17 pruebas correctas |
| Playwright Chromium | 4 pruebas correctas, tres tamaños y dos expertos |
| ESLint, sintaxis JS/Python y `git diff --check` | Correctos |
| Build de producción de Vite | Correcto, con aviso de tamaño de algunos fragmentos |

Los recorridos de navegador cubrieron cálculo, aplicación, recuperación de borrador y creación. La prueba de expertos guardó y recuperó borradores, envió dos evaluaciones y comprobó MCC y la transición a evaluación de alternativas. La integración backend creó un Issue sintético, verificó los IDs persistidos, envió una evaluación de alternativas y comprobó que la resolución recibió esos mismos pesos.

La prueba GIS utilizó una publicación sintética simulada en el cliente HTTP y verificó su procedencia y el remapeo durante la creación. En los servicios habituales se comprobaron las rutas privadas, la coincidencia de las claves compartidas sin mostrarlas, y la respuesta a una identidad inexistente en ambos sentidos. DSS, GIS, DMS, Model Forge y PostGIS respondieron a sus comprobaciones de salud. No se realizaron publicaciones ni escrituras sobre datos históricos.

Las pruebas con escrituras usaron MongoDB temporal en `tmpfs`, una base aislada y servicios temporales de navegador y backend. El DMS ejecutó cálculos sin persistencia. Los recursos temporales creados para la validación se retiraron al terminar. Las aplicaciones habituales siguen operativas.

## Evidencias visuales

- [1920 × 1080](evidence/AHP.01/ahp01-1920.png)
- [1366 × 768](evidence/AHP.01/ahp01-1366.png)
- [390 × 844](evidence/AHP.01/ahp01-390.png)

## Límites

La tabla RI limita AHP a 15 criterios por conjunto. Una comparación completa requiere `n(n−1)/2` juicios. Para conjuntos pequeños no se informa CR. La verificación de una publicación GIS real desde el navegador no se ejecutó sobre datos históricos. La prueba automatizada de esa procedencia usa el contrato sintético descrito arriba.
