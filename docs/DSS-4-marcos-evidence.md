# DSS-4 · MARCOS numérico

## Fuentes y alcance

- Stević, Pamučar, Puška y Chatterjee, [artículo original](https://doi.org/10.1016/j.cie.2019.106231).
- Stević y Brković, [aplicación numérica](https://res.mdpi.com/d_attachment/logistics/logistics-04-00004/article_deploy/logistics-04-00004.pdf), ecuaciones 1–12 y tablas 2–5.
- Se conserva la matriz colectiva de medias de expertos, la limpieza de columnas constantes y los pesos efectivos del proveedor anterior. Los pesos retenidos no se vuelven a normalizar. Los criterios de peso cero no participan.
- Los nuevos resultados incorporan `marcosRanking` versión 1, variante `observed-ai-aai-continuous-v1`, y `marcosUtilities`. La evidencia identifica alternativas, criterios, direcciones y pesos, y registra la matriz y las puntuaciones exactas, los grupos de empate y las contribuciones. Los históricos sin esta evidencia mantienen su resultado guardado.

## Cálculo y dominio

La referencia ideal combina los mejores valores observados por criterio y la antiideal los peores. Para beneficios se usa `x/max` y para costes `min/x`. Un coste informativo con peso positivo exige valores estrictamente positivos. Un beneficio informativo exige valores no negativos y máximo positivo. Se comprueba que la utilidad ideal sea positiva antes de dividir.

Se suma la contribución normalizada y ponderada para obtener S. Con A igual a la suma ideal y B a la antiideal, los cocientes originales son K+ = S/A y K− = S/B. Las funciones de la fuente son f(K−) = K+/(K+ + K−) y f(K+) = K−/(K+ + K−). La utilidad aplica la ecuación 10. Con referencias fijas positivas y S positivo, las dos funciones son comunes a las alternativas y la utilidad se simplifica a S(A+B)/(A²+AB+B²). Los cocientes no representan evidencias independientes ni distancias euclídeas.

Cuando B = 0, K− y las dos funciones originales quedan sin definir. DSS aplica explícitamente la extensión continua de la expresión simplificada, S/A. Si S = 0 con B positivo, las funciones originales también quedan sin definir y la extensión da cero. La evidencia distingue estos casos. No se añade épsilon ni se desplazan los datos. Cuando ningún criterio con peso positivo distingue alternativas, la escala definida produce exactamente 2/3 y empate total. Si la normalización plana es indefinida, DSS registra 2/3 como convención neutral, sin cocientes ni preferencia.

Se usan fracciones de los valores decimales registrados. Los empates exactos comparten rango de competición y los identificadores ordenan su presentación. Una proyección histórica MDS se conserva cuando es segura. Se omite con motivo explícito para escalas numéricas extremas.

## Comprobaciones numéricas

- Oráculo de referencia para `[[8,5],[6,4],[4,6]]`, pesos `[.6,.4]`, beneficio y coste. A = 1, B = 17/30 y las utilidades son 6486/8495, 2397/3398 y 799/1699.
- Fila A1 publicada. Con las referencias y pesos de las tablas 2–4, S = 0.8485231072, B = 0.4696415033 y K− = 1.8067464252. f(K−) ≈ 0.320, f(K+) ≈ 0.680 y la utilidad es 0.7377951413, que redondea a 0.738. La sustitución .001 pertenece a la preparación del artículo.
- `[[1,0],[0,1]]` con dos beneficios iguales produce B = 0 y utilidades 0.5 y 0.5. Al añadir `[2,2]` a `[[2,0],[0,2]]` se obtiene 0.5, 0.5 y 1.
- Demo con pesos `[.45,.35,.20]` y direcciones beneficio, coste y beneficio. Estación Norte 0.7486246944, Somera 0.7282396088, Mirador 0.6109667889 y Vega 0.5553178484.
- Se contrastan las ecuaciones originales con el proveedor en entradas regulares, 144 permutaciones de filas y columnas, pesos efectivos, empates, dominios inválidos y valores extremos.

## Análisis y permisos

Summary presenta tres hallazgos concretos en inglés con nombres literales. Interpretation explica contrastes entre criterios y límites de las referencias. El gráfico apila contribuciones normalizadas por criterio e incluye ambas referencias. Una referencia puede coincidir con una alternativa real. Las escalas comparadas se comparten cuando coinciden modelo, identificadores, matriz, direcciones y pesos.

La sensibilidad es de solo lectura y muestra muestras exactas de 0 a 1 en pasos de .01, además del peso oficial si queda fuera de la malla. Se recalculan las dos referencias y los cocientes. El resto de los pesos conserva sus proporciones. Si el criterio seleccionado concentra todo el peso, DSS reparte el resto a partes iguales entre los demás. Las muestras con un criterio informativo inválido quedan vacías. Los segmentos entre muestras sirven para leer el gráfico.

El endpoint comprueba acceso, ejecución aplicada, configuración, evidencia y huella. Rechaza huellas obsoletas, limita tamaño y concurrencia y no guarda escenarios. Con un solo criterio no hay peso que redistribuir. Las ejecuciones ordinarias compatibles v1 conservan su flujo. No se amplían las capacidades, permisos ni el guardado de Lab v2.

## Verificación

- DMS, 147 pruebas focalizadas aprobadas, incluidas MARCOS y regresiones ARAS, EDAS, WASPAS, Borda, TOPSIS, VIKOR y la entrada de matrices compartida. En la prueba HTTP de sensibilidad se ejecuta el trabajador en línea porque el entorno restringido no despierta el bucle de eventos desde hilos. El cálculo del trabajador se prueba por separado.
- Backend, 55 pruebas aprobadas. Incluyen evidencia manipulada, empates, históricos, escenario ordinario, acceso y huella con consultas simuladas, contrato de entrada y regresiones de normalización y escenarios.
- Frontend, 12 pruebas MARCOS y guías aprobadas. Una tanda ampliada ejecutó 49 pruebas aprobadas en nueve archivos. Tres archivos no llegaron a importar por un error de escritura de Vitest. La guía de lógica se aprobó por separado. Quedaron sin ejecutar la interacción completa de la guía y las operaciones de matriz de esa tanda. La validación numérica de entrada se comprobó con los validadores reales y un catálogo limitado a los tipos numéricos.
- El responsable verificó la demo sintética, escenarios v1 EDAS y TOPSIS, 101 muestras de sensibilidad, rechazo de huella obsoleta, escritorio, 390 px, tema claro, teclado y comparación de una a tres ejecuciones. Los resultados y escenarios históricos permanecieron idénticos. Las capturas privadas se gestionan fuera del repositorio.

Comandos principales desde la raíz, con las dependencias de cada proyecto instaladas

```sh
python -m pytest -p no:cacheprovider -q --disable-warnings \
  DecisionModelsService/tests/models/test_marcos_numeric_contract.py \
  DecisionModelsService/tests/api/test_marcos_execution_contract.py \
  DecisionModelsService/tests/models/test_{aras,edas,waspas}_numeric_contract.py \
  DecisionModelsService/tests/models/test_borda_evidence.py \
  DecisionModelsService/tests/models/test_topsis_numeric_contract.py \
  DecisionModelsService/tests/models/test_vikor_numeric_contract.py \
  DecisionModelsService/tests/models/test_matrix_executors.py

cd Backend
npm test -- tests/issues/marcos/marcosEvidence.test.js \
  tests/issues/creation/decisionInputContract.test.js \
  tests/issues/modelExecution/normalizeModelExecutionResult.test.js \
  tests/issues/scenarios/{bordaScenarioCompatibility,vikorScenarioCompatibility}.test.js

cd ../Frontend
npm test -- --maxWorkers=1 --exclude '**/VisualizationReadingGuides.test.jsx' \
  tests/features/finishedIssueDialog/sections/marcos \
  tests/features/finishedIssueDialog/sections/resultsAnalysis/visualizationReadingGuides.test.js
```
