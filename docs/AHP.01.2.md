# AHP.01.2 — Catálogo de ponderación en el entorno habitual

## Diagnóstico

Se reprodujo la ausencia de BWM, Preference Order, AHP y MCC en el borrador abierto de Create Issue, con tres criterios hoja. Tras recargar DSS se recuperaron las tarjetas y MCC. El mismo borrador siguió disponible.

El estado del catálogo del cliente estaba vacío o incompleto en la vista inicial. `IssuesDataProvider` carga el catálogo al montarse y, si falla alguna de las solicitudes agrupadas, vacía el contexto. Una respuesta sin la estructura esperada también deja vacía la lista de ponderación. Las tarjetas y MCC dependen de esa lista. No se conservó la respuesta de red de la carga inicial, por lo que no se pudo determinar qué solicitud falló o qué respuesta recibió esa instancia del cliente. El endpoint autenticado respondió correctamente antes y después de recargar. Los logs contenían un aviso anterior de token caducado, sin evidencia suficiente para atribuirle la incidencia.

El borrador presentaba además un bucle de autoguardado. DSS conserva campos de versiones anteriores del asistente al combinar actualizaciones parciales. El cliente comparaba el objeto completo devuelto con el enviado, incluidos campos antiguos como `expertWeights` y el orden de las claves. La comparación impedía reconocer el guardado y provocaba nuevas escrituras. La versión del borrador aumentaba repetidamente. Esta incidencia de guardado está confirmada, aunque no se ha demostrado que causara la carga inicial incompleta del catálogo.

## Manifiesto y catálogo

La conexión habitual utiliza la base `cretevalleydss_develop` y el servicio privado `decision-models-service:7000`. El manifiesto devolvió 16 modelos y no publicó un campo de versión. MongoDB contenía 18 registros. Los cuatro modelos de ponderación tenían los siguientes valores antes y después de la recuperación.

| Modelo | `apiModelKey` | ID de MongoDB | `evaluationStructureKey` |
| --- | --- | --- | --- |
| Manual Criteria Weights | `manual_criteria_weights` | `6a3037264621bce623d1e5f2` | `manualCriteriaWeights` |
| BWM | `bwm` | `6a2aa1d3a8af45990bfe0db7` | `bestWorstCriteria` |
| Preference Order | `preference_order_criteria_weights` | `6a7f0fc0b378b84e42b8ee6d` | `criteriaPreferenceOrder` |
| AHP Criteria Weights | `ahp_criteria_weights` | `6adf9db6f1f52f1de841da3a` | `criteriaPairwiseAHP` |

En los cuatro registros, `modelKind` era `criteriaWeighting`, `visibleInCriteriaWeighting` era `true`, `manifestSync.isStale` era `false` e `implementationStatus` era `ready`. Las capacidades `supportsCreatorCriteriaWeighting` y `supportsExpertCriteriaWeighting` eran `true`. El manifiesto confirmó las estructuras y capacidades.

El diagnóstico oficial en modo simulación encontró 16 coincidencias, ningún modelo ausente ni campos de ejecución inválidos. Dos modelos antiguos, `topsis_sort_2016` y `ahp_sort_i`, estaban protegidos por referencias históricas. Las diferencias técnicas de ejemplos o parámetros detectadas en siete modelos no afectaban a la visibilidad ni a las capacidades de estos cuatro métodos. No se ejecutó una sincronización ni se modificó la colección.

El GET autenticado de `/api/issues/models` devolvió HTTP 200 tanto antes como después de la recarga. En ambos casos contenía 14 elementos en `models` y los cuatro registros anteriores en `criteriaWeightingModels`. La consulta se realizó con una sesión activa validada, sin exponer el token. No se observaron errores de consola durante la comprobación final.

## Corrección y comprobación manual

`Frontend/src/features/createIssue/hooks/useIssueDraftAutosave.js` reconoce los campos enviados en la respuesta del servidor y compara las claves de forma estable. Si el servidor cambia un valor enviado, detiene el guardado con un conflicto. Se añadieron dos regresiones en `Frontend/tests/features/createIssue/useIssueDraftAutosave.test.jsx`.

En el navegador habitual se seleccionaron por separado BWM, Preference Order y AHP. Se comprobaron los controles de mejor y peor criterio, el orden de preferencia y las comparaciones por pares, respectivamente. MCC apareció cuando el método admitía ponderación por expertos. Se restauró la selección Manual con pesos iguales, se esperó la confirmación de guardado y se recargó el borrador. La vista quedó en Criteria con las cuatro tarjetas y MCC. La versión final permaneció estable en dos lecturas consecutivas.

![Criteria en el entorno habitual con Manual, BWM, Preference Order, AHP y MCC](evidence/AHP.01.2-criteria.jpg)

No se creó un Issue definitivo ni se modificaron publicaciones GIS, datos históricos, credenciales o algoritmos. El borrador activo se actualizó mediante el guardado normal durante la comprobación. Su versión ya había aumentado considerablemente por el bucle y se conservó sin retrocederla manualmente.

## Pruebas y límites

- Las dos suites de autoguardado pasaron con 18 pruebas.
- Las ejecuciones adicionales de Criteria se detuvieron por su duración. Una ejecución limitada a 60 segundos de las dos suites de lógica terminó sin resultados. La validación de los métodos se completó en el navegador habitual.
- El lint y la compilación de la interfaz finalizaron correctamente. Vite avisó del tamaño de algunos fragmentos.
- La evidencia visual procede del navegador y del borrador habituales. No se capturó la respuesta de red de la carga inicial, por lo que su desencadenante exacto sigue sin confirmarse.
