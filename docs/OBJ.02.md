# OBJ.02 · Contratos de mediciones objetivas y preferencias

## Alcance

Se incorpora una base de contrato para Issues nuevos. La ausencia de `inputContractVersion` conserva la ruta histórica. La versión 2 distingue las hojas `objective` y `expert`. Los criterios padre siguen organizando y ponderando el problema.

La ejecución objetiva permanece deshabilitada. No se ha implementado el adaptador de ejecución ni se ha cambiado ningún algoritmo, interfaz, autoguardado o dato existente. Tampoco se ha sincronizado el catálogo habitual. TOPSIS numérico es el primer candidato declarado, pendiente de OBJ.04.

## Responsabilidades

GIS conserva las mediciones, unidades, geometrías, calidad, políticas científicas y publicaciones inmutables. DSS verifica las referencias y define modalidades, criterios, Benefit/Cost, dominios, pesos y persistencia. DMS conserva los algoritmos. Decision Plugins declara las estructuras que admiten configurar el contrato. Model Forge transporta metadatos explícitos al generar modelos.

## Contrato de entrada

Ejemplo sintético de los campos relevantes de un Issue mixto. Los identificadores de modelo y dominio representan documentos existentes.

```json
{
  "inputContractVersion": 2,
  "selectedModelId": "0123456789abcdef01234567",
  "alternatives": [
    {
      "id": "a",
      "name": "Área A",
      "gisSource": {
        "provider": "cretevalley-gis",
        "publicationId": "c7a39d4d-0f09-4e87-aac2-a67a1fd84625",
        "geometryId": "a27e810d-4fe5-4ad9-9348-9067f680f4f3"
      }
    },
    {
      "id": "b",
      "name": "Área B",
      "gisSource": {
        "provider": "cretevalley-gis",
        "publicationId": "c7a39d4d-0f09-4e87-aac2-a67a1fd84625",
        "geometryId": "f78e099f-8bef-45e6-a48c-0b6a171ea048"
      }
    }
  ],
  "criteria": [
    {
      "id": "area",
      "name": "Superficie",
      "type": "benefit",
      "evaluationMode": "objective",
      "gisSource": {
        "provider": "cretevalley-gis",
        "publicationId": "c7a39d4d-0f09-4e87-aac2-a67a1fd84625",
        "criterionId": "geometry-area-ha"
      },
      "children": []
    },
    {
      "id": "quality",
      "name": "Calidad percibida",
      "type": "cost",
      "evaluationMode": "expert",
      "children": []
    }
  ],
  "expressionDomainConfig": {
    "mode": "byCriterion",
    "domainsByCriterion": {
      "Calidad percibida": "1123456789abcdef01234567"
    }
  }
}
```

El ejemplo omite los campos generales del Issue. La creación de versión 2 queda bloqueada en las rutas públicas de este hito. Las pruebas internas pueden optar explícitamente por validar el contrato. La ejecución objetiva permanece bloqueada incluso en esas pruebas. Una hoja objetiva requiere una fuente GIS y no acepta valores, unidades ni elegibilidad del cliente. Una hoja experta mantiene su dominio y puede incluir una referencia GIS informativa. La asignación global o por criterio se resuelve únicamente sobre las hojas expertas. Un problema exclusivamente objetivo admite `expressionDomainConfig: null`. Los padres no tienen modalidad.

La respuesta del servidor contiene una representación de medición como la siguiente. Se muestran campos seleccionados con valores sintéticos.

```json
{
  "criterionId": "area",
  "requestedMode": "objective",
  "admittedMode": "objective",
  "modelCompatible": true,
  "creationAllowed": false,
  "unit": "ha",
  "totalAlternatives": 2,
  "eligibleMeasurements": 2,
  "measurements": [
    {
      "alternativeId": "a",
      "referenceValue": 1.42,
      "evaluationValue": 1.42,
      "eligible": true,
      "status": "available",
      "publicationId": "c7a39d4d-0f09-4e87-aac2-a67a1fd84625",
      "geometryId": "a27e810d-4fe5-4ad9-9348-9067f680f4f3",
      "eligibilityPolicyId": "geometry-area-geometry-only-v1",
      "eligibilityPolicyVersion": "objective-evaluation-policy-1.0.0"
    }
  ],
  "blockingIssues": [{ "code": "OBJECTIVE_EXECUTION_NOT_ENABLED", "alternativeId": null }]
}
```

La respuesta completa incluye las demás alternativas, las huellas, versiones, procedencia y advertencias. Una hoja experta conserva su `expressionDomain` en el documento de criterio y no convierte las referencias GIS en evaluaciones de expertos.

## Persistencia y compatibilidad

El Issue guarda la versión y los criterios hoja guardan su modalidad. Las referencias de dominio siguen apuntando a snapshots reales para las hojas expertas. Las hojas objetivas permiten una referencia nula. El snapshot GIS existente del Issue conserva los valores de referencia y evaluación, estado, elegibilidad, unidad, procedencia, políticas y referencias a geometrías y publicaciones. En la versión 2 se añaden las versiones de definición y catálogo, el método disponible y la huella de preparación. Las evidencias se guardan en la misma transacción del Issue y se conserva el límite de tamaño del snapshot GIS.

Esta representación reutiliza las referencias existentes y evita un segundo documento de mediciones. La creación captura la versión, las modalidades y la capacidad del modelo en el snapshot de estado para los Issues de versión 2. Los documentos históricos no se migran ni se reinterpretan. Las pruebas verifican la persistencia experta de versión 2 y el rechazo previo a cualquier escritura de un Issue objetivo. La persistencia objetiva completa queda preparada, pero su creación no se habilita todavía.

## Capacidades

El manifiesto DMS y el catálogo DSS aceptan opcionalmente `objectiveValueCapabilities`. Su ausencia significa falta de soporte. La declaración candidata de TOPSIS numérico contiene la versión 1, el contrato de entrada 2, la representación `physicalNumeric`, la estructura `alternativeCriteriaMatrix`, soporte mixto, finitud, signo sujeto a validación del modelo y rechazo de ausencias. Las políticas de constantes y empates quedan para la validación del modelo. `executionEnabled` es falso.

El backend valida la declaración y exige también que la estructura admita la versión de configuración. Para habilitar ejecución se exige además una implementación de ejecución de esa versión en la estructura. La estructura actual carece deliberadamente de ella. No se infiere soporte a partir del nombre del modelo. No se ha sincronizado el catálogo habitual, por lo que la declaración DMS no implica que el catálogo local ya la contenga.

Model Forge acepta la declaración opcional en el contrato de generación y la conserva en la definición generada. El valor predeterminado es nulo. Los modelos antiguos, de ponderación y generados sin declaración permanecen deshabilitados.

## Verificación y respuesta de compatibilidad

El servidor vuelve a obtener las publicaciones con la identidad del usuario y las comprobaciones GIS existentes. Para la ruta nueva exige una publicación de preparación reconocida, huella y revisión geométrica, versión de definición y catálogo, unidad, valores finitos, elegibilidad y política verificadas. Se conservan las comprobaciones específicas de las instantáneas solares. Las publicaciones antiguas sin evidencia suficiente no habilitan esta ruta.

Una alternativa manual sin medida bloquea la columna. El cero es un valor legítimo. No se realizan conversiones, imputaciones ni sustituciones por preferencias. Las unidades y políticas deben ser compatibles. Para fuentes no solares se exige conservadoramente una misma publicación por columna. Las fuentes solares pueden proceder de publicaciones distintas si comparten la huella de compatibilidad científica verificada. Se informan columnas constantes, de ceros, empates y matrices objetivas sin discriminación. No se eliminan criterios ni se ajustan pesos.

La consulta de solo lectura de referencias objetivas del borrador admite `?contractVersion=2` para devolver modalidades, compatibilidad del modelo, recuentos, medidas verificadas, bloqueos y advertencias. Sin el parámetro conserva la respuesta heredada. El borrador habitual no se modifica. Los errores y códigos permiten identificar el criterio y, cuando corresponde, la alternativa.

## Decisiones respecto a OBJ.01

Se adopta la alternativa A. Se usa `evaluationMode` por hoja y la evidencia GIS embebida existente. Se restringe la comparación entre publicaciones no solares hasta disponer de una equivalencia científica explícita. No se introduce aún el descriptor numérico interno ni el adaptador de ejecución propuesto. Los consumidores históricos continúan usando sus dominios y sus contratos actuales.

## Archivos

- Contrato y creación en `Backend/modules/issues/creation/`, modelos `Criteria.js`, `Issues.js` y snapshot en `Backend/modules/issues/stateSnapshots/issueStateSnapshot.js`.
- Asignación en `Backend/modules/expressionDomains/assignIssueDomainSnapshots.js`.
- Fuentes y validación en `Backend/modules/gisIntegration/resolveGisIssueSources.js` y `resolveObjectiveCriterionContract.js`, consulta en `Backend/controllers/issueDraft.controller.js`.
- Capacidades en `Backend/modules/decisionPlugins/objectiveValueCapabilities.js`, la estructura `alternativeCriteriaMatrix`, `Backend/services/modelApi/modelManifest.mapper.js`, `Backend/models/IssueModels.js` y `Backend/modules/admin/modelCatalog/modelCatalog.js`.
- DMS en `registry/model_definition.py`, `registry/objective_value_capabilities.py`, `services/model_manifest_service.py` y `models/topsis/definition.py`.
- Model Forge en `schemas/scaffold_model.py`, `schemas/objective_value_capabilities.py`, `services/model_scaffold_preview.py` y `templates/model/definition.py.template`.
- Pruebas nuevas en `Backend/tests/issues/creation/decisionInputContract*.test.js`, `Backend/tests/services/objectiveManifestSync.integration.test.js`, `DecisionModelsService/tests/registry/test_objective_value_capabilities.py` y `ModelForge/tests/services/test_objective_value_capabilities.py`. Se actualizan las pruebas del catálogo y de organización de la matriz.

## Validación

Las pruebas con escrituras de backend utilizan réplicas MongoDB temporales y datos sintéticos. Se verificaron creación heredada, ponderación, asignación de dominios, Decision Plugins, fuentes GIS simuladas y trazabilidad de la versión nueva. DMS y Model Forge se comprobaron con sus suites completas. La validación entre los servicios habituales se limitó a lecturas de salud y autenticación compartida. No se creó una publicación GIS ni un Issue real.

- Backend, selección de creación, ponderación, estructuras, dominios, catálogo, snapshots y fuentes GIS — 639 pruebas correctas en 50 archivos.
- DMS — 432 pruebas correctas. La suite emitió advertencias de scikit-learn y pyDecision en cálculos históricos.
- Model Forge — 62 pruebas correctas.
- Frontend, selección de contratos, importación GIS, matrices y dominios — 91 pruebas correctas. ESLint finalizó sin errores.
- La comprobación sintáctica de JavaScript y Python y `git diff --check` finalizaron correctamente. La sincronización del catálogo se probó únicamente con manifiestos y MongoDB sintéticos.
- Los endpoints de salud de GIS, PostGIS, DSS, DMS y Model Forge y los dos frontends respondieron correctamente. La lectura de MongoDB y la autenticación compartida en ambos sentidos se comprobaron sin escrituras. La consulta de una publicación inexistente devolvió 404 después de autenticarse.

## Pendiente

OBJ.03 deberá consumir la respuesta de compatibilidad y presentar las incidencias sin duplicar la validación. OBJ.04 deberá validar el adaptador y los consumidores antes de habilitar ejecución, consulta y resultados. Debe comprobar normalización TOPSIS, columnas constantes, normas nulas, empates, distancias degeneradas, agregación mixta y conservación de pesos. Cualquier activación requerirá una declaración validada y la sincronización normal del catálogo cuando corresponda. No se han iniciado esos hitos.
