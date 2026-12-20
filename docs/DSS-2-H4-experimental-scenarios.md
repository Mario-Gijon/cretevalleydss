# DSS-2 H4 · Laboratorio, escenarios y comparación

> Registro histórico del hito. Para la interfaz vigente y las convenciones reutilizables, consulta [Decision Plugins and Finished Issue Analysis](decision-plugins-analysis.md).

## Alcance

Experimental Lab aparece como pestaña hermana de Visualizations e Interpretation dentro de Finished Issue > Analysis. La pestaña requiere capacidad `topsisNumericWeightsV1`, autorización de la API, activación y `showLab` con estado `ready` o `partial`. La sensibilidad de H3 conserva su entrada y su comportamiento propios.

El editor permite cambiar un criterio con redistribución proporcional o introducir un vector completo. Run solicita el cálculo exacto a H2. Reset restaura la base sin una petición. La interfaz invalida resultados anteriores al editar y descarta respuestas fuera de orden. Los propietarios pueden guardar escenarios con nombre y descripción.

La comparación utiliza la selección existente de una a tres ejecuciones, incluso cuando hay más disponibles. Las gráficas correspondientes se agrupan por clave. TOPSIS comparte escalas cuando coinciden los identificadores, las direcciones y la matriz numérica. Las demás vistas muestran una advertencia si no se puede establecer una escala común. La base sigue accesible desde la barra de selección. La cuadrícula se apila en pantallas pequeñas. Las etiquetas conservan el color de la ejecución y las alternativas usan colores por identificador. Los datos históricos sin identificadores y los puntos coincidentes usan un color neutro.

## Guardado

`POST /api/issues/:id/scenarios` requiere autenticación y permiso del propietario. El contrato anterior permanece disponible sin `experimentalLab`. La siguiente petición ilustra la estructura. Los identificadores y hashes deben proceder del issue y de la respuesta oficial del laboratorio.

```json
{
  "targetModelId": "111111111111111111111111",
  "scenarioName": "Prioridad de inversión 63%",
  "scenarioDescription": "Comparación de inversión y generación",
  "experimentalLab": {
    "version": 1,
    "base": {
      "version": 1,
      "stageResultId": "222222222222222222222222",
      "executionAttemptId": "333333333333333333333333",
      "modelId": "111111111111111111111111",
      "snapshotHash": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
    },
    "input": {
      "weights": [
        { "criterionId": "inversion", "weight": 0.63 },
        { "criterionId": "generacion", "weight": 0.37 }
      ]
    },
    "hash": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    "requestId": "550e8400-e29b-41d4-a716-446655440000"
  }
}
```

El nombre tiene entre 1 y 120 caracteres después de recortar espacios. La descripción es una cadena de hasta 320 caracteres y puede estar vacía. Se exige el modelo del issue, una base oficial final aplicada, la activación del laboratorio y un contrato TOPSIS numérico admitido. Se rechazan campos adicionales, criterios ausentes o repetidos, pesos no finitos o fuera de `[0,1]`, sumas distintas de uno fuera de la tolerancia `1e-12`, hashes incorrectos y bases obsoletas o de otro issue. El servidor obtiene la matriz y calcula el vector canónico. La petición no admite puntuaciones ni resultados del cliente.

Una respuesta correcta contiene `success: true` y `data: { "status": "ready", "scenarioId": "…" }` con HTTP 201. Una solicitud en curso devuelve HTTP 202 y `data: { "status": "pending" }`, con `Retry-After: 2`. Reenviar el mismo `requestId` con el mismo contenido recupera el escenario. Reutilizarlo con otro contenido produce HTTP 409. Un intento fallido o expirado exige un identificador nuevo. Los errores de validación y autorización utilizan HTTP 400 y 403 respectivamente.

El servidor conserva el snapshot de entrada completo, el resultado estándar, la evidencia numérica y la procedencia en IssueScenario y su intento de ejecución. La reutilización exige coincidencia de base, versión, vector canónico y hash. La base oficial o un escenario previo con evidencia completa se reutilizan sin llamada a DMS. Una muestra H2 contiene puntuaciones y rangos, por lo que, cuando falta la evidencia intermedia, DMS la materializa una vez y el servidor contrasta el resultado con la muestra si coincide. La procedencia distingue estas situaciones y conserva la respuesta de transporte real cuando existe. No se modifican las evaluaciones ni la ejecución base.

## DMS

`POST /experimental-lab/topsis/scenario` acepta únicamente `evidence`, `rankingMode` y `variants`, con una sola variante formada por `hash` y `weights`. La evidencia incluye la base, la matriz ponderada, los ideales, las distancias, las puntuaciones y los rangos. Se valida contra el cálculo TOPSIS compartido. El cuerpo admite hasta 4 MiB, 256 alternativas, 64 criterios y 16.384 celdas. La respuesta contiene `version`, `hash` y `rawOutput` con la evidencia completa. Los modos `ordinal` y `competition` conservan respectivamente la semántica v1 y v2. La guardia general de escenarios v2 permanece activa.

## Archivos

- En Backend se modificaron `controllers/issues/scenarios.controller.js`, `models/IssueScenarios.js`, `modules/issues/scenarios/{createLabIssueScenario,persistScenarioRuns,createIssueScenario}.js`, `modules/issues/modelExecution/executionEvidence.js`, `modules/issues/experimentalLab/experimentalLabService.js`, `modules/issues/resultsAnalysis/buildAnalysisContext.js`, `modules/issues/history/buildIssueHistoryDocument.js` y los serializadores `finishedPayload/serializers/{serializeIssue,serializeScenarios}.js`.
- En DMS se modificaron `api/routers/experimental_lab.py`, `models/topsis/experimental_lab.py`, `models/topsis/analysis/visualizations.py` y `tests/models/test_topsis_h4.py`.
- En la interfaz se modificaron `hooks/{useExperimentalLabAvailability,useFinishedIssueDialogView,useFinishedIssueNavigation}.js`, `sections/experimentalLab/ExperimentalLabSection.jsx`, los componentes y la lógica de `sections/resultsAnalysis`, los gráficos comunes `components/analyticalGraphs` y `services/issue.service.js`.
- Las pruebas nuevas de Backend e interfaz están en `Backend/tests/issues/scenarios/labScenario.integration.test.js`, `Frontend/tests/features/finishedIssueDialog/sections/experimentalLab/experimentalLab.test.jsx` y `sections/resultsAnalysis/compareVisualizationScales.test.js`.

## Verificación

Las pruebas focalizadas usan Mongo temporal en memoria y transporte simulado en el backend. Las pruebas DMS ejercitan la API y el análisis TOPSIS para v1 y v2. Las pruebas de interfaz cubren navegación, permisos de guardado, estados y respuestas obsoletas, selección, escalas y colores. Chromium local verificó las pestañas internas y el foco de teclado a 390 y 1440 píxeles con datos sintéticos. No se alteró el demo ni se ejecutó la suite completa.
