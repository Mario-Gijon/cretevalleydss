# SIMPLIFY.01 · Create Issue

## Resultado

Se recuperó el flujo habitual de seis pasos. Criteria conserva el árbol, la importación GIS, Benefit/Cost y los controles de ponderación. La elección entre evaluación experta y valores objetivos aparece únicamente en Expression domains.

La comparación con la interfaz anterior a OBJ.03 (`5fd77cbd^`) confirmó que los dominios globales y por criterio ya formaban parte del flujo. Ahora se aplican solo a las hojas expertas. Las hojas objetivas muestran las mediciones autorizadas y su unidad sin pedir límites ni una escala de preferencias. Summary conserva sus secciones y la matriz existente mantiene las celdas objetivas de solo lectura.

Los borradores se interpretan automáticamente al abrirlos. Se conservan las modalidades explícitas y los dominios expertos, incluidos los que vuelven a utilizarse al cambiar de modalidad. Si el borrador antiguo no indicaba modalidad, se recupera el comportamiento anterior del modelo. El catálogo actual aporta las capacidades del modelo seleccionado. Cambiar a un modelo incompatible no cambia la modalidad elegida.

TOPSIS numérico sigue siendo el único modelo con capacidad objetiva validada. Se mantienen la verificación autoritativa, las fuentes GIS, la ponderación y la resolución existentes. La importación GIS de borradores conserva las modalidades ya elegidas. No se modificaron algoritmos, GIS, DMS, Model Forge ni mecanismos de activación.

## Comprobaciones

| Comprobación | Resultado |
| --- | --- |
| Regresiones de Create Issue y matriz | 28 archivos, 198 pruebas aprobadas |
| Controles de ponderación y recuperación | 8 archivos, 83 pruebas aprobadas |
| Recuperación final de borradores y modalidades históricas | 2 archivos, 27 pruebas aprobadas |
| Backend de contratos, borradores y resultados | 13 archivos, 119 pruebas aprobadas |
| Backend de ponderación | 5 archivos, 90 pruebas aprobadas |
| Lint, build y `git diff --check` | Correctos. Vite avisó del tamaño de algunos archivos compilados. |

Las pruebas cubren el flujo tradicional, la importación GIS, modalidades mixtas y exclusivas, dominios globales y por criterio, cambios de modelo y recuperación de borradores antiguos. Se comprobaron los controles Manual, AHP, BWM y Preference Order. Las regresiones de compatibilidad histórica y de resolución usan datos aislados.

En el navegador se creó y resolvió un caso sintético mixto con TOPSIS. DSS mostró la clasificación y GIS presentó los resultados, las modalidades y los pesos. Las escrituras de validación se limitaron al entorno aislado.

La comparación de huellas con la referencia anterior mostró cambios en sesiones y borradores habituales, conservando los mismos identificadores. El borrador activo registraba su última actualización a las 23:24 CET del 16 de diciembre, antes de esta intervención. Las huellas de GIS y de las demás colecciones comparadas coincidieron.

## Capturas

| Pantalla | Escritorio | Móvil |
| --- | --- | --- |
| Criteria | [Captura](SIMPLIFY.01-evidence/criteria-desktop.jpg) | [Captura](SIMPLIFY.01-evidence/criteria-mobile.jpg) |
| Expression domains | [Captura](SIMPLIFY.01-evidence/expression-domains-desktop.jpg) | [Captura](SIMPLIFY.01-evidence/expression-domains-mobile.jpg) |
| Summary | [Captura](SIMPLIFY.01-evidence/summary-desktop.jpg) | [Captura](SIMPLIFY.01-evidence/summary-mobile.jpg) |
| Evaluación | [Captura](SIMPLIFY.01-evidence/evaluation-desktop.jpg) | [Captura](SIMPLIFY.01-evidence/evaluation-mobile.jpg) |

Los entornos habituales quedan disponibles en [DSS](http://localhost:5173) y [GIS](http://localhost:5177).
