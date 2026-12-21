# DSS-4 · ARAS numérico

## Fuente y cálculo

Zavadskas y Turskis, *A new additive ratio assessment (ARAS) method in multicriteria decision-making* (2010), [artículo original](https://journals.vilniustech.lt/index.php/TEDE/article/download/5850/5093), [DOI](https://doi.org/10.3846/tede.2010.10), ecuaciones 4–10.

DSS construye el ideal con el mejor valor observado de cada criterio. Puede combinar valores de alternativas distintas y, por tanto, no tiene por qué ser una alternativa viable. El artículo también admite un ideal externo. Esta entrega utiliza exclusivamente el ideal observado.

Para cada criterio retenido se incorpora la fila ideal a la suma de la columna. En beneficios se divide cada valor por esa suma. En costes se toma primero el recíproco de cada valor, incluido el ideal, y después se divide por la suma de recíprocos. Se multiplica cada valor normalizado por su peso y se suman las contribuciones para obtener `S_i` y `S_0`. La utilidad es `K_i = S_i / S_0`. Los cálculos y la comparación de empates usan fracciones exactas de los decimales recibidos y de las medias de expertos.

El proveedor local pyDecision también incorpora el ideal en el denominador, invierte costes y divide por la utilidad del ideal. Coincide con el núcleo nativo en el ejemplo regular probado. Su opción gráfica está activada por defecto, entrega identificadores posicionales y no valida ceros. El núcleo nativo evita depender de esas convenciones y conserva los identificadores del problema.

## Dominio y empates

- Se ignoran los criterios con peso cero. Cuando hay variación entre los criterios con peso positivo, se conservan solo los informativos. Es el filtrado histórico de columnas constantes, aplicado después de excluir pesos cero. Los pesos retenidos conservan su valor registrado.
- Un coste informativo con peso exige valores estrictamente positivos. Un beneficio informativo exige valores no negativos y suma positiva. No se desplazan valores, no se toma su valor absoluto y no se añade épsilon. Un criterio inválido de peso cero no altera el cálculo.
- Sin variación ponderada no hay alternativa preferida. Si la escala plana está definida, el cociente da uno para todas las alternativas. Si la escala plana está indefinida, DSS registra uno como convención de igualdad con el ideal, con `scaleDefined = false` y sin sumas calculadas. No se presenta como un cociente definido ni como recomendación.
- Las puntuaciones exactamente iguales comparten rango de competición. Los identificadores ordenan las filas empatadas de forma estable. La visualización redondeada nunca establece un empate. También puede haber utilidades iguales con perfiles distintos.
- Se conserva el contrato de evaluación numérica v1 y v2, incluidos los valores objetivos y los criterios evaluados por expertos. Las ejecuciones nuevas incorporan `arasRanking.version = 1` y `arasUtilities`. Los resultados antiguos sin esa evidencia se muestran tal como se guardaron, sin recalcular ni atribuirles grupos de empate nuevos.

## Oráculos y contraejemplos

Con `[[8,5],[6,4],[4,6]]`, direcciones máximo/mínimo y pesos `[0.6,0.4]`, el ideal es `[8,4]`. Los denominadores son 26 y 13/15. La utilidad ideal es 3/10, las sumas son 18/65, 33/130 y 11/65, y las razones resultan 12/13, 11/13 y 22/39. La mejor alternativa no alcanza uno. Las pruebas permutan alternativas y criterios, comprueban estos valores exactos y contrastan un oráculo independiente.

Las tablas 1–3 del artículo emplean un ideal externo. Con los datos impresos de la tabla 1 y ese ideal, el cálculo independiente da aproximadamente 0,776220518 para la sala 8 y 0,773368944 para la sala 9. La tabla 3 publica 0,7727 y 0,7734. La iluminación 400 de la sala 8 en la tabla 1 parece discrepar del valor normalizado 0,0825 de la tabla 2, compatible con 390. Cambiar hipotéticamente solo ese dato a 390 reproduce aproximadamente 0,772684874 y 0,773422659. Se mantienen los datos impresos en la prueba del artículo y se verifica el ideal observado de DSS por separado. La hipótesis no corrige la fuente.

Las pruebas también cubren costes cero o negativos, beneficios negativos y cero, pesos inválidos o nulos, constantes positivas e indefinidas, empates parciales y totales, diferencias pequeñas, entradas v2 y evidencia manipulada.

## Presentación y acceso

Summary muestra tres hallazgos narrativos en texto plano. Analysis muestra contribuciones normalizadas y ponderadas por criterio, junto al ideal observado, y una sensibilidad de pesos. Interpretation explica ventajas, compensaciones y límites respecto al ideal de esta ejecución. Solo compara evaluaciones de expertos cuando están registradas e identificadas. No infiere consenso ni influencia.

Las barras de contribuciones se comparan con escala común únicamente cuando coinciden las alternativas, los criterios, las direcciones y la matriz exacta de referencia. Los valores quedan disponibles para lectores de pantalla. La sensibilidad ofrece navegación por teclado y muestras con sus valores. No se interpretan las líneas entre muestras como cálculos exactos.

El acceso autenticado comprueba permisos sobre la cuestión, ejecución aplicada, modelo, petición, resultado y evidencia del snapshot. La primera consulta devuelve una huella que se exige en las consultas siguientes. Las muestras exactas varían un criterio y redistribuyen proporcionalmente los demás. Incluyen la cuadrícula de 0 a 1 con paso 0,01 y el peso oficial si queda fuera de ella. Si un peso activa un criterio fuera del dominio, la muestra queda indefinida y aparece un hueco. Se limitan las dimensiones, el tamaño de petición y las solicitudes simultáneas. La consulta no guarda escenarios ni modifica la ejecución.

Experimental Lab y su guardado específico quedan aislados. El contrato vigente admite TOPSIS y VIKOR y requiere su propia validación y persistencia de previsualizaciones. No se amplía esa lista. Los escenarios ordinarios v1 compatibles siguen el flujo y las guardas existentes. Los escenarios v2 conservan la restricción vigente. No hay migraciones ni cambios a resultados almacenados.

## Verificación

Se ejecutaron 147 pruebas de Decision Models Service, 46 de backend y 69 de frontend en la selección de regresión. Tras los últimos ajustes de texto se repitieron las 10 pruebas ARAS/EDAS de frontend y se completó la compilación de producción. Las pruebas de backend usaron MongoDB temporal aislado. Incluyen permisos, snapshots obsoletos, evidencia alterada, históricos, escenarios y ausencia de escrituras durante sensibilidad. Las regresiones incluyen Borda, EDAS, TOPSIS y VIKOR según sus contratos. Los avisos de MDS de scikit-learn y de Mongoose proceden de pruebas existentes.

Comandos principales desde la raíz, con las dependencias de cada proyecto instaladas.

```sh
python -m pytest -p no:cacheprovider -q --disable-warnings \
  DecisionModelsService/tests/models/test_aras_numeric_contract.py \
  DecisionModelsService/tests/api/test_aras_execution_contract.py \
  DecisionModelsService/tests/models/test_edas_numeric_contract.py \
  DecisionModelsService/tests/api/test_edas_execution_contract.py \
  DecisionModelsService/tests/models/test_borda_evidence.py \
  DecisionModelsService/tests/models/test_topsis_numeric_contract.py \
  DecisionModelsService/tests/models/test_vikor_numeric_contract.py \
  DecisionModelsService/tests/results_analysis/test_topsis_analysis.py \
  DecisionModelsService/tests/results_analysis/test_vikor_analysis.py \
  DecisionModelsService/tests/models/test_matrix_executors.py

cd Backend
npm test -- tests/issues/aras/arasEvidence.integration.test.js \
  tests/issues/edas/edasEvidence.integration.test.js \
  tests/issues/modelExecution/bordaRanking.integration.test.js \
  tests/issues/scenarios/vikorRankingPersistence.test.js \
  tests/issues/scenarios/bordaScenarioCompatibility.test.js \
  tests/issues/scenarios/vikorScenarioCompatibility.test.js \
  tests/issues/modelExecution/normalizeModelExecutionResult.test.js

cd ../Frontend
npm test -- --maxWorkers=1 tests/features/finishedIssueDialog/sections/aras \
  tests/features/finishedIssueDialog/sections/edas
npm run build
```

La selección adicional de frontend comprende ranking y evidencia Borda, ranking y sensibilidad VIKOR, comparación de escenarios, relaciones entre alternativas y decoración compartida. La comprobación del servidor real comunicada por el responsable de la demo confirmó 101 muestras, cambios de líder con el peso de coste y rechazo HTTP 409 de una huella falsa. También confirmó la respuesta EDAS después de extraer las comprobaciones compartidas.

## Pendientes y límites

La revisión visual de la demo sintética, sus capturas privadas y la aceptación en escritorio, 390 px y temas corresponden al responsable de la demo. Este cambio no crea ni modifica datos de demostración. La ampliación de Experimental Lab para ARAS requiere un contrato específico y queda fuera de esta entrega. No se incluyen publicación ni despliegue.
