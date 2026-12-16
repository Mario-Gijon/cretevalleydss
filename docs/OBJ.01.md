# OBJ.01 · Auditoría de mediciones objetivas GIS y dominios de expresión DSS

## Resultado

La medición física y la preferencia del experto son entradas distintas. El flujo actual obliga a asignar un dominio de expresión a cada criterio hoja, incluso cuando el usuario elige valores físicos. La automatización de DSS reconoce modelos por la subcadena `topsis` y exige un dominio `numericContinuous`. Un valor fuera de sus límites queda editable como evaluación. Esto permite que una misma columna contenga mediciones y preferencias de significado diferente.

La recomendación es representar explícitamente la modalidad de cada criterio en el contexto de decisión. Los valores físicos verificados se conservan con unidad y procedencia, y los dominios de expresión se reservan para las valoraciones que los necesitan. Las capacidades de cada modelo deben declararse y verificarse mediante contratos versionados. La normalización matemática sigue en DMS.

La propuesta y los hitos se detallan en [OBJ.01-implementation-plan.md](OBJ.01-implementation-plan.md). La matriz de modelos, sus límites y las pruebas sintéticas figuran en [OBJ.01-model-capabilities.md](OBJ.01-model-capabilities.md).

## Alcance y evidencia

Auditoría de lectura del 16 de diciembre de 2026. DSS estaba en `feat/gis-dss-integration`, commit `e91e23cc30a5bb071b6d572d8804e6d0ee5235b0`. GIS estaba en la misma rama, commit `aa9b82ab3c5b573caf8cae7b42245c19bcd85317`. Ambos worktrees estaban limpios al comenzar. Las rutas que empiezan por `Backend`, `Frontend`, `DecisionModelsService` o `ModelForge` se refieren a CreteValleyDSS. Las rutas GIS se indican como tales.

Se contrastaron los registros de código con el manifiesto DMS en ejecución, el catálogo MongoDB en lectura, la publicación GIS referenciada y la pantalla abierta del borrador. Se consultaron las funciones de verificación de fuentes sin guardar el resultado. Una exploración numérica independiente usó matrices sintéticas en memoria. Sus límites figuran en la matriz de capacidades.

Se verificó la disponibilidad de los contenedores habituales de GIS, DSS, bases de datos, QGIS Server, DMS y Model Forge. Los frontends estaban accesibles en [DSS](http://localhost:5173) y [GIS](http://localhost:5177). La pestaña DSS mostraba Create issue, Expression domain, paso 5 de 6. GIS permaneció abierto. No se modificó el borrador ni se creó un Issue definitivo.

Los hechos descritos proceden de código y lecturas puntuales. Los contratos futuros se identifican como propuestas. No se ejecutó una suite ni se validó una implementación futura de extremo a extremo.

## Caso observado

El borrador contiene tres alternativas, dos importadas de GIS y una manual. La matriz tiene tres criterios hoja. Superficie y Perímetro usan Expert evaluation. Irradiación ERA5 óptima usa Objective values con el dominio continuo 0–1. La pantalla mostró `0/2 GIS alternatives fit the domain · 2 outside the domain · 1 manual alternative without GIS values` y el rango publicado `1,978.94–1,978.94 kWh/m²/year`.

| Criterio | Alternativa GIS 1 | Alternativa GIS 2 | Interpretación |
| --- | --- | --- | --- |
| Superficie | 1,4237617113759342 ha | 0,16323833522833403 ha | Referencia para la valoración del experto. |
| Perímetro | 581,1928194199833 m | 162,82867684631 m | Referencia para la valoración del experto. |
| Irradiación ERA5 óptima | 1978,9443359375 kWh/m²/year | 1978,9443359375 kWh/m²/year | Ambos valores exceden el dominio 0–1 y se conservan como referencia. |

La alternativa manual no tiene mediciones GIS. La resolución de fuentes en lectura devuelve `value_outside_domain` para ambas celdas solares, `missing_values` para la alternativa manual y `expert_evaluation_selected` para los criterios de experto. El rango de pantalla se redondea a dos decimales. Los dos valores solares almacenados son exactamente iguales a la precisión publicada.

### Resolución espacial y representatividad

Los dos resultados solares proceden de PVGIS 6 ERA5, plano de inclinación óptima y periodo 2014–2024. Las dos instantáneas declaran cobertura válida del 100 %, una única celda válida, media ponderada igual al mínimo y máximo, varianza cero y advertencia de celda única. Son lecturas de las instantáneas, sin recalcular el análisis.

El raster declarado tiene resolución de 0,1° en EPSG:4326 y datos Float32. En la latitud del ejemplo, el tamaño aproximado es 8,8 km de este a oeste y 11,1 km de norte a sur. Al aplicar la cuadrícula declarada a los vértices de ambos polígonos, las dos geometrías caen en la celda de columna 1763 y fila 372, con índices desde cero. El cálculo de índice usa `floor((lon + 180) / 0.1)` y `floor((75 - lat) / 0.1)`. La extensión y transformación se contrastaron con GIS `QGIS/scripts/solar_products.py` y `Backend/app/solar_zonal_statistics.py`.

El resultado igual es coherente con la resolución nativa y la ponderación por intersección de píxeles. La cobertura completa no demuestra capacidad para distinguir condiciones dentro de esa celda. La política solar permite ese caso con advertencia de representatividad. No se ha encontrado evidencia de un error en GIS ni de que el valor se iguale solo al mostrarlo. Las conclusiones no se extienden a otros productos o geometrías.

Una columna constante no diferencia alternativas por sí sola. Su efecto numérico depende del algoritmo y de las otras columnas. Si se elimina antes de normalizar, también cambia el conjunto efectivo de pesos. La alternativa manual carece de valor, por lo que todavía no se puede afirmar que la columna completa sea constante. No debe asignársele cero.

## Arquitectura actual y responsabilidades

| Componente | Responsabilidad comprobada | Límite que debe conservarse |
| --- | --- | --- |
| GIS | Geometrías, análisis, unidades, procedencia, calidad, elegibilidad y publicaciones inmutables. | No conoce preferencias, pesos, dominios DSS ni modelos de decisión. |
| DSS | Problema, criterios y alternativas, Benefit/Cost, pesos, evaluaciones, validación y persistencia de evidencias. | Verifica referencias y no sustituye las políticas científicas GIS. |
| DMS | Ejecución matemática, normalización, agregación y resultados por modelo. | Recibe entradas del contrato de decisión y no consulta GIS. |
| Decision Plugins | Estructuras de evaluación y ponderación, registros y operaciones de lectura y escritura. | Extensión por capacidades y estructuras existentes. |
| Model Forge | Generación y previsualización de contratos y estructuras de modelos. | Debe conservar la extensibilidad y evitar capacidades implícitas. |

## Dominios de expresión

### Persistencia y asignación

`Backend/models/ExpressionDomain.js` define `owner`, `name`, `typeKey` y `definition`. Un propietario nulo identifica un dominio global. Los índices únicos separan nombres globales y nombres por propietario. `Backend/modules/expressionDomains/globalExpressionDomains.js` define los canónicos continuo 0–1, discreto 0–9 con paso 1, ordinal de cinco etiquetas y fuzzy triangular de cinco etiquetas. Los usuarios pueden mantener dominios propios mediante los flujos de creación y edición del catálogo.

`Backend/models/IssueExpressionDomains.js` guarda una copia del nombre, tipo y definición junto con el dominio fuente y el Issue. El índice único combina Issue y dominio fuente. `createIssueDomainSnapshots.js` deduplica fuentes y crea snapshots. `assignIssueDomainSnapshots.js` enlaza criterios con las copias. `Backend/models/Criteria.js` permite una referencia nula en el esquema, útil para nodos no hoja, pero el flujo actual la exige para cada hoja.

`resolveIssueDomainAssignments.js` acepta asignación global o por criterio. En modo global aplica el mismo identificador a todas las hojas. Por criterio exige exactamente las claves de nombres esperadas y dominios accesibles, globales o del creador. La compatibilidad se verifica contra las entradas del modelo. La homogeneidad declarada exige modo global incluso para hojas GIS.

### Tipos y validación

El registro `expressionDomainTypeCatalog.js` contiene cinco tipos. Las operaciones y definiciones concretas están en `Backend/modules/expressionDomains/types`.

| Tipo | Restricción principal | Uso |
| --- | --- | --- |
| `numericContinuous` | Límites finitos mínimo y máximo, valor dentro del intervalo. | Valoración numérica acotada. |
| `numericDiscrete` | Límites y paso, valor alineado con la escala. | Valoración discreta. |
| `linguisticOrdinal` | Etiqueta perteneciente a la lista ordenada. | Preferencia ordinal. |
| `linguistic2Tuple` | Etiqueta y desplazamiento alfa dentro de los límites de la representación. | Preferencia lingüística 2-tuple. |
| `linguisticFuzzy` | Etiquetas y tripletas triangulares válidas. | Preferencia fuzzy. |

`validateExpressionDomainEvaluation.js` despacha al validador del tipo. `domainCompatibility.js` compara el tipo y restricciones declaradas, incluidos campos de definición y cantidad de etiquetas. La lógica equivalente del frontend permite filtrar y validar antes del envío. La validación del servidor sigue siendo autoritativa. Los dominios de preferencias tienen un significado legítimo para juicios acotados, etiquetas y comparaciones. Un algoritmo numérico necesita valores válidos según su matemática, sin que ello implique crear un dominio de preferencias con mínimo y máximo.

### Lugares que exigen dominio a cada hoja

| Punto del flujo | Evidencia y efecto |
| --- | --- |
| Create Issue, frontend | `Frontend/src/features/createIssue/logic/createIssuePayload.js` y `Frontend/src/utils/domainAssignments.utils.js` exigen asignación compatible a cada hoja. `ExpressionDomainStep.jsx` presenta modo global o por criterio. |
| Entrada de creación | `Backend/modules/issues/creation/normalizeCreateIssueInput.js` exige `expressionDomainConfig` y modo válido. `loadCreateIssueData.js` y `resolveIssueDomainAssignments.js` resuelven todas las hojas. |
| Creación y snapshots | `createIssue.js`, `createIssueDomainSnapshots.js`, `assignIssueDomainSnapshots.js` y `buildIssueDomainConfig.js` construyen las referencias. La creación rechaza una colección vacía de dominios. |
| Contexto de evaluación | `Backend/modules/issues/evaluations/buildDecisionContext.js` exige un snapshot utilizable para las hojas. `evaluationStructureData.js` requiere y serializa las referencias. |
| Edición y envío | `normalizeAlternativeCriteriaMatrix.js` valida tanto el valor automático como el introducido contra el dominio de la hoja. Los validadores tipados también intervienen en las estructuras por pares y operaciones compartidas. |
| Ejecución | `Backend/modules/issues/modelExecution/buildIssueModelRequestPayload.js` incluye `expressionDomain` en cada criterio. `DecisionModelsService/models/shared_alternative_matrix.py` exige un dominio utilizable y matrices completas. `shared_expression_domains.py` resuelve sus representaciones. |
| Escenarios | `Backend/modules/issues/scenarios/buildScenarioExecutionContext.js` y `validateScenarioModelCompatibility.js` mantienen los dominios y verifican compatibilidad del modelo destino. |
| Lectura histórica | `Backend/modules/issues/finished/finishedPayload/serializers/serializeCriteria.js` exige referencia de dominio para hojas. `validation/validateFinishedIssuePayload.js` comprueba referencias existentes. `serializers/serializeExpressionDomains.js` y `serializeEvaluations.js` conservan las evidencias del Issue. |
| Catálogo y generación | `DecisionModelsService/registry/model_definition.py` y los `definition.py` declaran dominios soportados. `Backend/services/modelApi/modelManifest.mapper.js` los transporta. `ModelForge/services/model_scaffold_preview.py` y `model_package_preview.py` generan las declaraciones a partir de la configuración. |

Los modelos de ponderación de criterios usan sus propias estructuras de pesos y comparaciones. El hecho de que no requieran dominios de evaluación de alternativas no elimina la exigencia de dominio del Issue de alternativas. La homogeneidad lingüística puede ser necesaria para un operador como 2-Tuple. Su aplicación indiscriminada a mediciones físicas procede del contrato actual.

## Ciclo GIS–DSS

1. GIS calcula y conserva geometrías, valores y calidad. `GIS Backend/app/objective_criteria.py` define criterios y políticas, `objective_comparisons.py` evalúa elegibilidad y comparabilidad y `solar_objective_criteria.py` trata las instantáneas solares. `solar_zonal_statistics.py` calcula estadísticas por intersección en la cuadrícula nativa.
2. `GIS Backend/app/issue_preparation.py` prepara la selección y publica una instantánea inmutable con identidad, geometrías, versiones y huellas. Las publicaciones se conservan para consulta y verificación posteriores. La publicación no incluye pesos ni preferencias.
3. En DSS, Criteria y Alternatives importan referencias y nombres. El modo Objective values o Expert evaluation se conserva en el borrador. Los criterios padre organizan la jerarquía y no se evalúan directamente.
4. `Backend/modules/gisIntegration/resolveGisIssueSources.js` recupera publicaciones con `gisPublicationClient.js` y comprueba acceso del propietario, identidad, versiones, geometría y procedencia. Los contratos 1.1, 1.2 y 1.3 tienen tratamientos específicos. `solarPublicationContract.js` verifica referencias solares exactas y coherencia de instantáneas. En producción se restringen importaciones heredadas. Se aplican límites de tamaño de respuesta y conjunto.
5. `GET /:id/objective-values`, expuesto por el controlador de borradores y consumido por `issueDraft.service.js`, permite ver referencias verificadas durante Create Issue. `ExpressionDomainStep.jsx` muestra el modo, dominio y rango. Las cargas pendientes, errores y datos desactualizados tienen estados propios.
6. `resolveGisObjectiveCellCompatibility.js` decide la automatización por celda. Exige estructura de matriz, nombre de modelo que contenga `topsis`, dominio continuo y valor elegible dentro del dominio. Compara unidades cuando ambas existen. La política publicada determina `evaluationValue`, con compatibilidad heredada basada en `value` cuando no hay contrato de política.
7. Al crear el Issue, `createIssue.js` vincula los identificadores y guarda el snapshot de fuentes, valores y calidad en `Issue.gisIntegration`, definido en `Backend/models/Issues.js`. También crea las copias de dominios. El contexto de decisión resuelve las hojas y sus identificadores. `buildEmptyAlternativeCriteriaMatrix.js` inicializa la matriz y `normalizeAlternativeCriteriaMatrix.js` impone los valores automáticos verificados en las celdas marcadas. Las demás quedan para evaluación manual dentro del dominio.
8. `saveIssueEvaluationDraft.js` y `submitIssueEvaluation.js` pasan por la estructura registrada y distinguen borrador incompleto de envío completo. `issueEvaluationPersistence.js` gestiona revisiones y evaluaciones. La validación del envío exige valores y evita confiar en valores automáticos enviados por el cliente.
9. `computeIssueEvaluationStage.js` y `buildIssueModelRequestPayload.js` reúnen las evaluaciones y pesos aplicables y construyen el payload para DMS. Las entradas incluyen nombres, identificadores, dirección y dominio. DMS agrega y resuelve según el modelo. El payload actual no expresa por separado una medición objetiva y su procedencia.
10. `Backend/modules/issues/finished/finishedPayload` y `stateSnapshots/issueStateSnapshot.js` reconstruyen o conservan evidencias para consultas. Las revisiones, resultados de etapa, referencias y snapshots deben seguir interpretándose según el contrato con el que se produjeron.

## Estados y discrepancias

| Estado o motivo | Origen y significado | Clasificación |
| --- | --- | --- |
| `numeric_continuous_domain_required` | El adaptador de automatización exige un dominio continuo. | Restricción de implementación. |
| `value_outside_domain` | El validador del dominio rechaza el valor físico. | Artificial para una medición física sin dominio. Legítimo para una preferencia acotada. |
| `unsupported_model_or_structure` | No coincide la regla de nombre y matriz. | Restricción de integración. No demuestra incapacidad matemática. |
| `missing_values` y `missing_source` | Falta una fuente o un número finito autorizado. | Ausencia real para una evaluación objetiva. El mensaje debe identificar la alternativa afectada. |
| `incompatible_units` | Las unidades disponibles difieren según comparación textual. | Riesgo real. No se convierte ni verifica dimensionalmente de forma general. |
| `partial_data` | GIS conserva una referencia parcial, pero la política puede impedir su uso objetivo. | Advertencia científica legítima. |
| `coverage_unverified` | GIS no acredita cobertura. Puede aparecer como estado de datos o motivo de elegibilidad. | Advertencia científica legítima. No se debe promover el valor a elegible. |
| `incomplete_coverage`, `insufficient_representative_samples`, `physical_variable_undefined` | Motivos publicados por GIS según su política y variable. | Restricciones científicas legítimas. |
| `incomparable_scientific_sources` y `comparison_not_resolved` | GIS no puede establecer comparabilidad entre fuentes o productos. | Requiere resolver procedencia o producto. |
| `expert_evaluation_selected` y `criterion_is_parent` | La modalidad es experta o el nodo no es una hoja. | Estados de flujo, sin automatización física. |
| `policy_ineligible` y `missing_reference_value` | Motivo de reserva o falta de valor autorizado. | Mantener el bloqueo y mostrar el motivo científico disponible. |
| `available`, `pending`, `insufficient_data`, `incompatible`, `not_applicable` | Estados de celda publicados por GIS. Disponibilidad no basta por sí sola para elegibilidad. | Interpretar junto con `evaluation_eligible`, `evaluation_value` y comparabilidad. |
| `PUBLICATION_INVALID` y errores de verificación de fuente o geometría | El contrato de publicación, huella o referencia no coincide. | Bloqueo de integridad. Reimportar una fuente válida si procede. |

Los códigos de error HTTP y de integración se generan en `resolveGisIssueSources.js` y `gisPublicationClient.js`. No todos los motivos anteriores nacen en el mismo nivel ni tienen siempre la misma precedencia. Una única celda puede tener varios problemas y la función de compatibilidad devuelve el primer motivo aplicable.

### Paridad entre interfaz y servidor

`Frontend/src/features/createIssue/logic/createIssueDisplayLabels.js` usa la misma coincidencia de nombre y la capacidad de estructura de `Frontend/src/features/decisionPlugins/evaluations/registry.js`. `ExpressionDomainStep.jsx` cuenta referencias visibles, comprueba el dominio local y clasifica ausencia, cobertura y elegibilidad. Su mensaje compara solo alternativas GIS y menciona por separado las manuales.

El backend valida la publicación, decide con el valor de evaluación autorizado según la versión de política y compara unidades. La respuesta para la interfaz de `Backend/controllers/issueDraft.controller.js` expone valor de referencia, elegibilidad y motivo, pero no todos los campos de política y comparabilidad de la fuente. La interfaz valida `cell.value` y no reproduce la comprobación de unidades. También puede clasificar de otro modo valores parciales o no elegibles. No existe paridad exacta. La interfaz no debe decidir qué dato se ejecuta.

La comprobación actual de `numericContinuous` excluye un dominio discreto aun para números alineados. La coincidencia `includes("topsis")` alcanza nombres lingüísticos como 2-Tuple TOPSIS y Fuzzy TOPSIS, aunque sus contratos no admiten números físicos. El manifiesto no declara una capacidad objetiva y el reconocimiento de nombre no acredita una integración válida.

## Consecuencia semántica y datos incompletos

El adaptador actual puede marcar algunas celdas automáticas y otras editables dentro de una misma columna. La normalización valida ambas con el dominio de la hoja. Así se podría entregar una columna con 120 ha, 300 ha y una preferencia 0,8. Aunque los números pasen una validación amplia, no representan la misma magnitud. La política propuesta impide ese resultado.

| Situación | Política propuesta |
| --- | --- |
| Alternativa manual sin medición | Mantener ausencia explícita y bloquear la columna objetiva. Aportar una medición objetiva verificable, excluir expresamente la alternativa del problema si procede, o cambiar todo el criterio a Expert evaluation. |
| Medición no elegible, incompleta o con cobertura no verificada | Conservar como referencia con motivo GIS. No usar como valor objetivo ni ofrecer una anulación silenciosa. Corregir la fuente mediante el flujo GIS autorizado fuera de esta auditoría. |
| Cobertura parcial | Aplicar la política científica publicada. Una futura política distinta requeriría aprobación científica y contrato versionado. |
| Unidad distinta | Rechazar por defecto. Una conversión explícita futura requeriría unidades compatibles, factor versionado y trazabilidad del valor original. |
| Procedencia distinta | Exigir comparabilidad de variable, producto, periodo y método conforme a GIS. Coincidir en unidad no prueba comparabilidad. |
| Medición objetiva manual | Posibilidad de diseño, deshabilitada por defecto. Un responsable autorizado aportaría valor, unidad, fuente verificable, método, fecha, autor y evidencia. DSS registraría revisión y procedencia sin atribuirla a GIS. Si no puede acreditarse comparabilidad, bloquear. |
| Cambio a Expert evaluation | Cambiar la columna completa, pedir dominio y valoraciones correspondientes, conservar GIS como referencia. No convertir valores físicos automáticamente en preferencias. Confirmar el efecto sobre evaluaciones existentes. |
| Modelo con datos incompletos | Solo habilitar si el modelo declara y valida una política matemática concreta de ausencias, su máscara y efecto en la agregación. Ninguno de los contratos de matriz observados lo acredita. |

No imputar valores, rellenar con cero ni usar mínimos o máximos observados para fabricar dominios. Los valores cero legítimos se distinguen de ausencias y se someten a los límites del modelo.

## Experiencia de usuario propuesta

En Criteria se elegiría modalidad por criterio hoja, cerca de Benefit/Cost y manteniendo jerarquía y ponderación. Las acciones colectivas permitirían seleccionar criterios compatibles y ver los excluidos con su motivo. La selección de modelo seguiría condicionando las modalidades disponibles. Expert evaluation mantendría la medición GIS como referencia.

Expression domains mostraría controles solo para las valoraciones que requieren dominio. Las hojas objetivas mostrarían unidad, procedencia, número de mediciones y bloqueos reales. Si no hay dominios necesarios, la navegación podría saltar el paso conservando el estado del borrador y permitiendo volver desde Summary.

Summary distinguiría modalidad, unidad, Benefit/Cost, peso, dominio cuando corresponda y problemas pendientes. Las estructuras de evaluación existentes mostrarían mediciones verificadas de solo lectura y preferencias editables. Las comparaciones por pares y rankings seguirían sus contratos propios. No se propone crear una estructura exclusiva para GIS.

Reutilizar `getCreateIssueCriterionDisplayName` y etiquetas breves existentes para matrices, manteniendo el nombre completo y la identidad en el detalle. Los avisos deben señalar problema y acción posible, agrupar repeticiones y conservar los avisos científicos y matemáticos. Mostrar carga, verificación fallida y fuente desactualizada sin presentar valores previos como verificados.

## Compatibilidad histórica

Los Issues tradicionales, los GIS históricos, los activos y los borradores conservan el contrato original. `Backend/modules/issues/stateSnapshots/issueStateSnapshot.js` congela datos del modelo y dominios, mientras que las revisiones y resultados conservan las entradas y salidas de sus fases. Las publicaciones GIS permanecen inmutables.

La conservación en el documento del Issue y la exposición en cada lector son cuestiones distintas. `buildDecisionContext.js` incorpora a la vista activa parte de `gisIntegration`, mientras que el snapshot de estado citado no copia ese objeto completo. En el lector de Issues terminados, `serializeIssue.js` expone el indicador de alternativas geográficas y `serializeCriteria.js` no incorpora el detalle GIS. No se debe dar por comprobada la exposición histórica de todas las evidencias. OBJ.05 debe contrastar cada lector con el documento y los resultados guardados.

Se recomienda un contrato explícitamente versionado para Issues nuevos. La ausencia de versión identifica la ruta heredada. No se deben inferir modalidades de registros antiguos por el nombre del modelo, el rango numérico o la presencia de GIS. Los resultados calculados se consultan tal como se guardaron. Los escenarios requieren verificar compatibilidad entre versiones antes de reutilizar evaluaciones. No se proponen migraciones en OBJ.01.

## Límites y evidencias pendientes

La lectura del catálogo muestra dos entradas adicionales sin definición DMS activa. Se detallan en la matriz de capacidades. El catálogo no se sincronizó. La compatibilidad de cada modelo con entradas físicas exige pruebas por algoritmo y por contrato, especialmente para valores negativos, ceros, empates, columnas constantes y modelos lingüísticos.

Las pruebas de referencia incluyen `Backend/tests/gisObjectiveSources.test.js`, `gisPublicationClient.test.js`, `dssGisWorkflow.integration.test.js`, `tests/expressionDomains`, `tests/decisionPlugins/structures/alternativeCriteriaMatrix` y `tests/issues/stateSnapshots/issueStateSnapshot.test.js`. GIS dispone de pruebas de políticas y estadísticas solares en su directorio `Backend/tests`. La existencia de estas pruebas no constituye una ejecución satisfactoria en esta auditoría. Las pruebas futuras con escritura deben usar datos sintéticos aislados.

## Decisiones para revisión conjunta

1. Aprobar la separación explícita de modalidades y el contrato versionado para Issues nuevos.
2. Acordar qué modelos se habilitan primero y los criterios matemáticos de rechazo por modelo.
3. Decidir si se aplazan las mediciones objetivas manuales hasta definir autoría, revisión y evidencia.
4. Acordar tratamiento explícito de criterios constantes y empates, junto con el efecto sobre pesos.
5. Confirmar política de escenarios y borradores heredados y el alcance de las capacidades de Model Forge.
6. Resolver las discrepancias del catálogo por un procedimiento separado y autorizado.
