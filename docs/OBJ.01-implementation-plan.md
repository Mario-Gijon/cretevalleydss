# OBJ.01 · Propuesta y plan de implementación

## Estado y alcance

Documento de diseño para revisión conjunta. Ninguno de los cambios descritos se ha implementado en OBJ.01. La auditoría y las capacidades observadas están en [OBJ.01.md](OBJ.01.md) y [OBJ.01-model-capabilities.md](OBJ.01-model-capabilities.md).

El objetivo es permitir mediciones físicas verificadas sin dominios artificiales de preferencias, manteniendo las estructuras existentes y la interpretación histórica. GIS conserva la responsabilidad científica, DSS define el problema y sus decisiones, y DMS ejecuta los algoritmos.

## Alternativas arquitectónicas

| Criterio | A · Separación explícita en el contexto de decisión | B · Descriptor numérico interno generado por DSS |
| --- | --- | --- |
| Corrección conceptual | Distingue medición física y preferencia desde la configuración hasta el resultado. | Puede representar números sin dominios de usuario si el descriptor expresa su significado. Un dominio continuo sintético volvería a mezclar conceptos. |
| Compatibilidad matemática | Permite validar unidades, elegibilidad y restricciones del modelo por separado. Requiere adaptar consumidores que esperan un dominio en cada hoja. | Facilita adaptar consumidores numéricos si admite valores físicos sin cotas inventadas. No resuelve por sí solo modalidades, procedencia ni ausencias. |
| Decision Plugins | Amplía el contexto y reutiliza los registros de estructuras con validación por modalidad. | Un adaptador de entrada puede alimentar estructuras numéricas existentes. Debe respetar la diferencia entre dominios y descriptores. |
| Complejidad | Requiere revisar creación, validación, evaluación, ejecución y lectura. El cambio queda localizado en contratos compartidos. | Menor cambio aparente en consumidores antiguos, con riesgo de mantener dos representaciones y reglas divergentes. |
| Persistencia | Guarda modalidad, evidencias y versión explícitas. Requiere definir un contrato nuevo sin reescribir registros antiguos. | El descriptor puede derivarse de evidencias congeladas. Si se guarda, debe versionarse y conservar unidad y procedencia. |
| Historia | La versión permite mantener el lector anterior sin inferir modalidades. | Compatible si solo se usa en contratos nuevos. Generarlo para datos antiguos alteraría su interpretación. |
| Extensibilidad | Incorpora capacidades de modelos y otras fuentes objetivas sin dependencias GIS en DMS. | Útil como adaptación interna de modelos que declaren aceptar números físicos. No sirve para modelos fuzzy o lingüísticos sin otro contrato. |
| Model Forge | Puede generar declaraciones explícitas con valor conservador por defecto. | Puede generar adaptadores cuando haya una capacidad declarada. No debe inferirla del nombre ni de la familia. |

**Recomendación**. Adoptar A como representación canónica y permitir B como adaptación interna de consumidores numéricos cuya compatibilidad esté demostrada. B no debe crear dominios de expresión globales ni personalizados. Ninguna opción normaliza valores en GIS. Tampoco se calculan límites de preferencias a partir del mínimo y máximo de las alternativas.

## Contrato propuesto

Los nombres siguientes son ilustrativos y requieren aprobación. Se mantienen los identificadores, la jerarquía, Benefit/Cost y los pesos existentes. La modalidad corresponde a la hoja completa, no a cada celda.

```json
{
  "inputContractVersion": "2",
  "criterion": {
    "id": "irradiation",
    "type": "benefit",
    "evaluationMode": "objective",
    "expressionDomain": null,
    "objective": {
      "unit": "kWh/m²/year",
      "measurements": [
        {
          "alternativeId": "alternative-1",
          "value": 1978.9443359375,
          "source": "verified-publication-reference",
          "eligible": true
        }
      ]
    }
  }
}
```

El ejemplo muestra una forma conceptual, con una única celda para ilustrar la representación. Un Issue ejecutable exigiría cobertura de todas las alternativas según la política aprobada. El contrato real debe representar las referencias, política, versiones, calidad y valores ausentes de forma tipada. El valor y la identidad de la fuente se verifican en el servidor. No se confía en un indicador `eligible` enviado por el cliente.

Para una hoja experta se conserva `expressionDomain` y la estructura de evaluación existente. La referencia GIS es informativa y nunca se convierte automáticamente en una valoración. Una hoja objetiva contiene una medición por alternativa, con unidad común, valor original, valor autorizado, procedencia, política científica, cobertura, calidad y referencia inmutable. La dirección Benefit/Cost pertenece al criterio DSS. Se almacenan los motivos de ausencia o inelegibilidad sin usar cero como sustituto.

Los datos publicados se identifican mediante publicación, geometría, revisión y huellas verificadas, junto con las referencias solares específicas cuando proceda. Los detalles de trazabilidad se preservan en el snapshot DSS. Las mediciones manuales, si se aprueban, tendrán un tipo de procedencia diferente y un proceso de revisión explícito.

### Capacidades de modelos

Añadir una declaración versionada al contrato de modelo y su manifiesto, vinculada a la estructura registrada. El contrato debe expresar como mínimo

- Si admite valores objetivos directos y qué representaciones acepta.
- Si admite criterios objetivos y expertos en un mismo problema.
- Las restricciones numéricas relevantes, como positividad, ceros, valores finitos, dirección y unidades.
- La política de datos completos, columnas constantes y empates, cuando el modelo la defina.
- Las condiciones de agregación de expertos y las limitaciones de estructura.
- La versión de la capacidad y del contrato de entrada compatible.

La declaración no equivale por sí sola a validación. El registro de Decision Plugins debe comprobar que la estructura soporta la representación. El backend debe cruzar declaración, versión, criterios y estado de cada medición. La capacidad ausente significa que la ruta objetiva no está habilitada. La interfaz consume la misma respuesta de compatibilidad que aplica el servidor. Se elimina conceptualmente la condición `includes("topsis")` después de disponer de una ruta verificada.

Los modelos existentes conservan sus dominios y campos hasta que se incorpore una capacidad explícita. Model Forge debe poder generar el campo con soporte desactivado por defecto y permitir declarar una capacidad revisada. Un modelo generado no se habilita automáticamente por emplear una estructura numérica.

### Persistencia y ejecución

Se recomienda añadir el contrato solo a Issues nuevos que opten por él. Definir los campos y validadores antes de decidir entre un documento asociado o una estructura embebida. La elección debe equilibrar atomicidad, tamaño y consultas existentes. No alterar los documentos históricos ni generar valores retrospectivos. El diseño no requiere migrar bases de datos durante OBJ.01.

El contexto de decisión debe entregar una representación diferenciada para cada hoja. Los consumidores antiguos continúan usando su contrato. Un adaptador numérico explícito puede materializar valores objetivos en la matriz que espera un modelo compatible. Si necesita una matriz por experto, debe repetir exactamente la medición autorizada y marcar su origen único, sin atribuirla a cada experto. Los pesos de expertos no deben modificar una medición idéntica por agregación. El adaptador debe conservar la evidencia fuera del payload matemático y evitar asignar dominios ficticios.

Para combinar columnas objetivas y subjetivas se requiere un modelo que acepte ambas representaciones y sus reglas de agregación. Cada columna conserva su significado y escala. El algoritmo aplica la normalización que corresponda. En modelos lingüísticos o comparaciones por pares, se mantiene Expert evaluation con referencia GIS hasta que exista una transformación o capacidad específica aprobada. No se deducen comparaciones por pares a partir de medidas físicas.

### Política de ausencias

La política inicial recomendada exige mediciones elegibles y comparables para todas las alternativas de cada criterio objetivo. Una alternativa manual sin medida bloquea ese criterio. El usuario puede aportar una medición verificada si se aprueba esa función, cambiar la composición del problema de forma explícita o pasar toda la columna a evaluación experta. Ninguna opción sustituye silenciosamente un valor por una preferencia.

Una medición manual requeriría permisos definidos, unidad, fuente, método, fecha, autor y evidencia revisable. DSS conservaría el origen manual y la aprobación. No asignaría elegibilidad científica GIS a datos sin publicación. Se recomienda aplazar su habilitación hasta aprobar responsables y validación de comparabilidad.

Las mediciones parciales, no verificadas o incompatibles conservan su referencia y motivo. Se respeta la política GIS. Una conversión de unidades, si se incorpora, deberá ser explícita, dimensionalmente válida, versionada y trazable. Los modelos con soporte de datos incompletos necesitarían una política propia declarada y pruebas de máscara, agregación y resultados. Ninguno se habilita por defecto.

### Valores constantes y límites

Las columnas constantes no discriminan por sí solas. El efecto depende de la normalización, los pesos y el modelo. Algunos algoritmos producen divisiones por cero y Borda puede asignar posiciones diferentes a empates. El contrato debe definir rechazo, tratamiento neutro o eliminación explícita por modelo, incluyendo el efecto sobre los pesos y el resultado. La política no debe modificar silenciosamente el problema.

Antes de habilitar una capacidad, comprobar valores finitos, ceros, negativos, decimales, escala, orientación, columnas nulas, columnas constantes, empates y número mínimo de alternativas. TOPSIS es un primer candidato por el contrato de matriz y su uso actual, con controles de norma y distancias. La habilitación queda condicionada a pruebas de extremo a extremo. ARAS, EDAS, MARCOS, VIKOR, WASPAS, Borda y PROMETHEE VI requieren sus propias decisiones. La matriz de capacidades detalla los motivos.

## OBJ.02 · Contratos y lógica de backend

**Objetivo**. Introducir el contrato versionado de modalidades, capacidades y evidencias en DSS, con lectura heredada intacta. Mantener el flujo objetivo bloqueado para modelos sin capacidad verificada.

**Archivos previstos**. `Backend/models/Criteria.js`, `IssueExpressionDomains.js` y los modelos de Issue y snapshots según la decisión de persistencia. `Backend/modules/issues/creation/normalizeCreateIssueInput.js`, `loadCreateIssueData.js`, `createIssue.js`, `Backend/modules/expressionDomains/resolveIssueDomainAssignments.js`, `createIssueDomainSnapshots.js` y `assignIssueDomainSnapshots.js`. Revisar `Backend/modules/gisIntegration/resolveGisIssueSources.js` y `resolveGisObjectiveCellCompatibility.js` sin relajar la validación de publicaciones. Extender `DecisionModelsService/registry/model_definition.py`, `Backend/services/modelApi/modelManifest.mapper.js` y el catálogo, con compatibilidad de manifiestos. Ajustar `ModelForge/services/model_scaffold_preview.py` y los esquemas de generación tras aprobar el contrato.

**Dependencias y contratos**. Aprobación de modalidad, procedencia, capacidad, versión y persistencia. Mantener identificadores, permisos, referencias inmutables, modelos de ponderación y el contrato heredado. DMS debe seguir independiente de GIS.

**Riesgos**. Un campo opcional mal interpretado puede habilitar datos físicos en modelos incompatibles. Un cambio en sincronización de catálogo puede modificar visibilidad o modelos históricos. Limitar capacidades a declaraciones explícitas y validar en servidor.

**Pruebas necesarias**. Casos sintéticos de creación tradicional y nueva, asignación global y por criterio, hojas objetivas sin dominio, hojas expertas con dominio, permisos, huellas, versiones, ausencia, unidades y políticas científicas. Referencias `Backend/tests/issues/creation/normalizeCreateIssueInput.test.js`, `issueModelRuntime.test.js`, `Backend/tests/gisObjectiveSources.test.js`, `Backend/tests/expressionDomains` y `DecisionModelsService/tests/manifest`.

**Aceptación**. Un criterio objetivo nuevo no necesita dominio de preferencias. Las rutas heredadas conservan comportamiento. Las referencias no verificadas y las capacidades desconocidas bloquean la ejecución. El catálogo no se altera por inferencia.

**Pendiente de aprobación**. Forma de persistencia, versión del contrato, alcance inicial de capacidades y política de medición manual.

## OBJ.03 · Configuración y Create Issue

**Objetivo**. Configurar modalidad por hoja en Criteria, reducir controles innecesarios y mostrar problemas accionables. Mantener estilos MUI, navegación y recuperación de borradores.

**Archivos previstos**. `Frontend/src/features/createIssue/criteria/CriteriaStep.jsx`, `expressionDomains/ExpressionDomainStep.jsx`, `logic/createIssueDisplayLabels.js`, `logic/createIssuePayload.js`, `Frontend/src/utils/domainAssignments.utils.js`, componentes de Summary y servicios de borrador. `Backend/controllers/issueDraft.controller.js` debe exponer una respuesta de compatibilidad coherente con la validación del servidor. Reutilizar etiquetas breves existentes.

**Dependencias y contratos**. OBJ.02 y respuesta de capacidades versionada. Preservar Benefit/Cost, jerarquía, ponderación, identificadores, carga de fuentes y navegación del borrador. No alterar el autoguardado como parte del diseño inicial.

**Riesgos**. Divergencia entre mensajes y servidor, selección masiva que afecte criterios incompatibles o pérdida de estado al saltar un paso. Mostrar la decisión efectiva del servidor, previsualizar el alcance de acciones colectivas y conservar el estado de navegación.

**Pruebas necesarias**. Casos de interfaz para dos alternativas GIS y una manual, modalidad mixta por criterio, fuente pendiente o desactualizada, error de verificación, modelo no compatible, todos los criterios objetivos y borradores heredados. Comprobar escritorio y móvil con datos sintéticos. Contrastar la respuesta de compatibilidad con los mensajes visibles.

**Aceptación**. Las hojas objetivas no piden dominio. Los dominios se solicitan para las hojas que los necesitan. El paso se omite solo cuando no queda configuración pendiente. Summary distingue modalidad, unidad, dirección, peso, dominio aplicable y problemas reales. Cambiar modalidad requiere tratar explícitamente las valoraciones previas.

**Pendiente de aprobación**. Ubicación final del selector, alcance de acciones colectivas y confirmación de cambios que invaliden evaluaciones.

## OBJ.04 · Evaluación y resolución

**Objetivo**. Integrar la representación aprobada en estructuras y ejecución sin duplicar componentes ni algoritmos. Habilitar primero un modelo numérico validado.

**Archivos previstos**. `Backend/modules/decisionPlugins/evaluations/evaluationStructureRegistry.js`, operaciones de `structures/alternativeCriteriaMatrix`, `Backend/modules/issues/evaluations/buildDecisionContext.js`, `evaluationStructureData.js`, `saveIssueEvaluationDraft.js` y `submitIssueEvaluation.js`. Revisar `Backend/modules/issues/modelExecution/buildIssueModelRequestPayload.js`, `normalizeEvaluationsPayload.js` y `Backend/modules/issues/computation/computeIssueEvaluationStage.js`. En DMS, `models/shared_alternative_matrix.py`, `shared_expression_domains.py` y ejecutores del modelo habilitado. En frontend, `Frontend/src/features/decisionPlugins/evaluations/structures/alternativeCriteriaMatrix` y su registro. Los cambios de Model Forge deben limitarse a contratos y plantillas aprobados.

**Dependencias y contratos**. OBJ.02 y selección validada en OBJ.03. Conservar lectura y escritura de estructuras existentes, validación de borrador y envío, agregación, historial y resultados. Los modelos reciben valores y metadatos de decisión necesarios sin consultar GIS.

**Riesgos**. Mezclar valores físicos con preferencias, cambiar el peso efectivo al eliminar constantes, o convertir medidas repetidas en juicios independientes. La validación por columna y el control por modelo deben impedirlo. Revisar los límites matemáticos de cada implementación.

**Pruebas necesarias**. Matrices sintéticas con varios expertos, direcciones Benefit/Cost, unidades y valores negativos, cero, decimales, empates, constantes y ausencias. Verificar que la celda objetiva es de solo lectura y que el servidor rechaza alteraciones. Comprobar payload y resultado DMS, coherencia de pesos, revisiones y escenarios. Referencias `Backend/tests/decisionPlugins/structures/alternativeCriteriaMatrix`, `Backend/tests/issues/evaluations` y `DecisionModelsService/tests/models/test_matrix_executors.py`.

**Aceptación**. Ninguna columna mezcla fuentes semánticamente distintas. El modelo habilitado recibe el mismo valor autorizado que muestra DSS. Las preferencias siguen editables dentro de su dominio. Los casos degenerados se bloquean o resuelven según una política probada. Los otros modelos permanecen deshabilitados para la ruta objetiva hasta su validación.

**Pendiente de aprobación**. Modelo inicial, tratamiento de constantes y empates, política de orientación y pesos, y alcance de cambios en DMS.

## OBJ.05 · Compatibilidad y validación integral

**Objetivo**. Verificar recorridos nuevos y heredados, resultados reproducibles y extensibilidad del catálogo antes de estabilizar.

**Archivos previstos**. `Backend/modules/issues/finished/finishedPayload`, `stateSnapshots/issueStateSnapshot.js`, `scenarios/buildScenarioExecutionContext.js` y `validateScenarioModelCompatibility.js`. Revisar lectores de Issues activos y terminados, contratos DMS, manifiesto, generadores Model Forge y pruebas existentes. No migrar automáticamente registros antiguos.

**Dependencias y contratos**. Hitos anteriores aprobados. Los Issues sin versión nueva se leen con su interpretación histórica. Los snapshots y resultados guardados siguen siendo la fuente de las consultas. Los escenarios deben rechazar reutilización entre contratos incompatibles o exigir una nueva evaluación explícita.

**Riesgos**. Regresiones en AHP, modelos lingüísticos, modelos generados y consultas históricas. También hay riesgo de divergencia entre versiones de manifiesto y bibliotecas numéricas. Mantener pruebas de contrato y casos de referencia sin reinterpretar resultados antiguos.

**Pruebas necesarias**. Regresiones de Issues tradicionales, GIS históricos, activos, borradores y resultados terminados. Probar restauración de borrador, lectura histórica, escenarios, pesos manuales, BWM, orden de preferencia y AHP, matrices y comparaciones por pares. Validar modelos generados con capacidades ausentes y explícitas. Referencias `Backend/tests/issues/scenarios/scenarioCriteriaExpressionDomains.test.js`, `Backend/tests/issues/stateSnapshots/issueStateSnapshot.test.js`, `Backend/tests/issues/creation/ahpCriteriaWeighting.integration.test.js`, `Backend/tests/dssGisWorkflow.integration.test.js`, `DecisionModelsService/tests/manifest` y `ModelForge/tests`. Usar entornos sintéticos aislados para toda escritura.

**Aceptación**. Pruebas focalizadas e integrales completas con evidencias, resultados históricos sin cambios, y ausencia de degradación de los flujos AHP. La interfaz y el servidor coinciden en elegibilidad y mensajes. Los modelos habilitados cumplen sus condiciones matemáticas y de procedencia. Se requiere revisión antes de ampliar capacidades.

**Pendiente de aprobación**. Criterios de liberación, política de escenarios entre versiones, alcance de los modelos adicionales y resolución separada del catálogo divergente.

## Orden y revisión

El orden OBJ.02, OBJ.03, OBJ.04 y OBJ.05 mantiene los contratos antes de la interfaz y la ejecución. OBJ.04 debe validar la matemática antes de habilitar modelos adicionales. Las comprobaciones de compatibilidad se incorporan a cada hito y se repiten de forma integral en OBJ.05. No se propone reorganizar los hitos.

La decisión conjunta de OBJ.01 debe preceder a cualquier implementación. La aprobación de una arquitectura no habilita automáticamente una migración, un despliegue o una modificación de datos históricos.
