# DSS-4 · Evidencia VIKOR hasta Puerta B

## T0 · Base y alcance

La base verificada fue `db0497ed4f4f95c8fad0dce73bbe1302d5764638` en `feat/dss-2-base`. Se revisaron las notas [H2](DSS-2-H2-experimental-lab.md), [H3](DSS-2-H3-analysis.md) y [H4](DSS-2-H4-experimental-scenarios.md). Se conservaron TOPSIS, su demo y el candidato UJA.

Las pruebas focalizadas de ponderación de Manual, AHP, BWM y Preference Order incluyeron las rutas de un experto, varios expertos y agregación MCC cuando correspondía. Pasaron 71 pruebas en DecisionModelsService. Pasaron también 23 pruebas focalizadas de Backend y el guion `scripts/tests/dss2-analysis.test.mjs`. Las pruebas de escenarios verifican un destino VIKOR compatible con v1 y rechazan v2, estados activos o incompletos, estructuras, dominios y consenso incompatibles. Las pruebas existentes de Lab cubren activación y permisos mediante dobles de prueba. No se ejecutó una suite que requiriera Mongo.

Paco verificó por separado el proyecto sintético, `mongo-dss2/dss2rs/cretevalley_dss2_synthetic` y la respuesta HTTP 200 en 5173. En este contexto el acceso directo a Docker estaba denegado y el navegador compartido no estaba disponible. No se iniciaron servicios, no se consultaron datos de Mongo y no se ampliaron permisos. La verificación de Paco precede a estos cambios. La aplicación en 5173 queda pendiente de comprobar con esta rama.

## V1 · Referencia y cálculo

[Opricovic y Tzeng, 2004, tablas 1 y 3](https://doi.org/10.1016/S0377-2217(03)00020-1). La matriz publicada usa riesgo como coste y altitud como beneficio, pesos 0,5 y v = 0,5.

| Alternativa | S | R | Q | 1−Q |
| --- | ---: | ---: | ---: | ---: |
| A1 | 1/2 | 1/2 | 1 | 0 |
| A2 | 3/8 | 1/4 | 0 | 1 |
| A3 | 1/2 | 1/2 | 1 | 0 |

C1 exige una diferencia entre los dos primeros Q de al menos 1/(n−1), aquí 1/2. C2 exige que el primero por Q minimice S o R. Ambas condiciones se cumplen y el compromiso publicado contiene solo A2. En pyDecision 4.9.4 se observó `solution=[A2,A1,A3]`. Paco confirmó la discrepancia en 5.1.8 y la concordancia de S/R/Q en ambas versiones. No se usa el proveedor como oráculo.

El núcleo para ejecuciones nuevas usa fracciones de las entradas decimales y conserva el resultado estándar 1−Q. Se prueban las cuatro combinaciones C1/C2, la frontera, beneficio/coste, v = 0/1, un criterio, permutaciones, datos inválidos y comparación con el proveedor en casos válidos. Los rangos S y R planos se prueban con `[[1,1],[0,2],[2,0]]` y `[[1,0,0],[0,1,1],[0,0,1]]`. Los valores esperados de la extensión proceden de un oráculo independiente.

### Extensión DSS autorizada

Un criterio constante de peso positivo aporta cero a S/R. Un término S o R plano y activo aporta cero a Q, sin redistribuir pesos ni v. Si interviene un término plano activo, `solution=[]` y el análisis identifica la extensión DSS. Si todos los Q son iguales, no se declara ganador ni compromiso. Un solo candidato sigue rechazado porque C1 requiere al menos dos alternativas.

Las ejecuciones nuevas incluyen `rawOutput.vikorRanking` versión 1 con rangos de competición, índices e identificadores de líderes y últimas posiciones. La igualdad se determina con Q racional antes de convertirlo a JSON. La tolerancia absoluta 1e−12 se usa para comprobar la coherencia de los números serializados, sin agrupar valores por su redondeo visible. Un empate parcial conserva todos los líderes. Si C1 falla, el conjunto se calcula por el umbral estricto del artículo. Si C1 pasa y C2 falla, un empate que obligue a elegir arbitrariamente el segundo deja `solution=[]`.

Las matrices de expertos coincidentes tienen una proyección de distancia cero. El adaptador VIKOR conserva el formato de la gráfica y evita ejecutar MDS sobre un rango nulo.

Final Result usa la evidencia versionada solo para VIKOR. Si todos los Q coinciden, las filas son azules. En los demás casos, los líderes son verdes, las últimas posiciones rojas y las intermedias azules. Estos colores expresan posición por Q y no pertenencia al conjunto de compromiso. Un marcador incompleto impide mostrar ese resultado. Los históricos sin marcador conservan su presentación anterior.

## V2 y V3 · Evidencia y sensibilidad

El análisis lee la ejecución y fase guardadas, sus identificadores, direcciones, pesos, v y S/R/Q. Comprueba coherencia con la matriz y con 1−Q. Una evidencia ausente, discrepante o no finita no habilita conclusiones. No se vuelve a ejecutar el modelo al abrir el resultado. Una discrepancia histórica de `solution` impide certificar su compromiso.

La sensibilidad de v mantiene matriz y pesos fijos. Q es afín en v y sus cruces y fronteras de ventaja se calculan a partir de las rectas. La vista usa precisión de coma flotante y retiene la certificación cerca de fronteras o empates ambiguos. El laboratorio requiere abrir la vista previa y no guarda datos. No se habilita el guardado VIKOR porque las guardas existentes del laboratorio admiten TOPSIS numérico. Si se desea guardar desde esta vista, Paco y Mario deben decidir un flujo autorizado específico.

Queda sin política para un único candidato. Admitirlo como resultado sin discriminación cambiaría la validación actual. Se mantiene el rechazo hasta una decisión expresa.

## V4 · Demostración sintética y pruebas

La prueba de renderizado de Summary verifica estos tres textos de un caso sintético con `[[10,10,10],[4,2,4],[0,0,0]]`, pesos 0,325/0,35/0,325 y v = 0,5.

1. North design has the lowest S, while Central design has the lowest R.
2. The verified compromise set contains North design, Central design. The advantage condition fails and the stability condition passes.
3. At v = 0.5, Q weights normalized S at 50.0% and normalized R at 50.0%.

El ejemplo de empate reproducible está en [vikor-tie-demo.json](../DecisionModelsService/tests/fixtures/vikor-tie-demo.json). Por la ruta `POST /vikor` produce rangos 1, 1, 3, 4, 4. Las pruebas de la vista verifican verde, verde, azul, rojo, rojo. Se prueban también empate total, parcial superior e inferior, casi empate y permutaciones.

Las pruebas de persistencia validan el esquema Mongoose en memoria y la serialización real del resultado terminado. No sustituyen una escritura en Mongo. Las pruebas de comparación cubren una, dos y tres selecciones heterogéneas. Las pruebas de interfaz usan jsdom y ejercitan el teclado en temas claro y oscuro. Queda pendiente comprobar el diseño real en 390 px y escritorio, los temas y el teclado en navegador. No hay capturas disponibles. El navegador local no pudo iniciarse por una restricción del entorno y el navegador compartido no estaba disponible.

La compilación final de Frontend terminó en 22,13 s. Pasaron 68 pruebas focalizadas de VIKOR en 12,07 s. Las cuatro pruebas de la ruta HTTP se repitieron con la aplicación registrada completa en 11,99 s. Pasaron las 6 pruebas de persistencia, las 7 de compatibilidad y las pruebas nuevas de presentación y sensibilidad. Una comparación contra la base confirmó 17 fallos previos en gráficos, Visualizations y creación de issues. La prueba anterior de sensibilidad TOPSIS presenta otro fallo idéntico en la base. La suite completa de interfaz quedó incompleta.

El entorno local de pruebas usó paquetes disponibles en caché, entre ellos Python 3.12, pyDecision 4.9.4, NumPy 1.26.4, scikit-learn 1.7.1, FastAPI 0.115.12 y HTTPX 0.29.0. FastAPI y HTTPX difieren de las versiones fijadas en `requirements.txt`. No se modificaron dependencias ni archivos de bloqueo.

La comparación de interfaz contra la base reprodujo 13 fallos en `AnalyticalGraph.test.jsx`, 2 en `VisualizationsPanel.test.jsx`, uno en `createIssueDraftState.test.js`, uno en `createIssuePayload.test.js` y uno en `CriterionSensitivity.test.jsx`. Los primeros 17 conservaron sus nombres y cantidades al comparar ambas ramas. La prueba de sensibilidad anterior busca el texto «Exact sample values» y el elemento lo expone como etiqueta accesible.

Las pruebas nuevas se encuentran en `DecisionModelsService/tests/{api,models,results_analysis}`, `Backend/tests/issues/scenarios` y `Frontend/tests/features/finishedIssueDialog/sections`. Las pruebas de VIKOR se ejecutan con `python -m pytest -q tests/api/test_vikor_execution_contract.py tests/models/test_vikor_numeric_contract.py tests/models/test_vikor_reference.py tests/results_analysis/test_vikor_analysis.py` desde DecisionModelsService.

Medición local del núcleo numérico sin proyección ni HTTP, con matrices sintéticas y semilla fija.

| Matriz | Repeticiones | Mediana | Máximo | JSON numérico |
| --- | ---: | ---: | ---: | ---: |
| 3 × 3 | 100 | 0,34 ms | 0,61 ms | 515 B |
| 30 × 8 | 20 | 2,07 ms | 6,66 ms | 3296 B |
| 100 × 20 | 5 | 16,17 ms | 16,74 ms | 10345 B |

La lectura de límites de Codex mostró 12 % usado de la ventana de 5 horas y 8 % de la semanal. Son límites compartidos de la cuenta y no miden el consumo de esta tarea. No se usaron créditos ni reinicios.

## Verificación posterior en el entorno local aislado

La demo 5173 sirvió el checkout local. El DMS respondió por `POST /vikor` con los rangos `1,1,3,4,4` y evidencia versionada. El Backend se verificó contra `mongo-dss2`, base sintética `cretevalley_dss2_synthetic` y réplica `dss2rs`. El creador y cinco expertos sintéticos por caso usaron las rutas habituales; no hubo carga directa en Mongo.

- **Capacidad, coste y acceso** (`6b284db9df874bb1ce8b4174`): resultado oficial v=0,5 y dos escenarios clásicos v1 (v=0 y v=1), con los pesos originales y ambos confirmados por relectura. Verificados en Chromium los tres Key Findings literales anteriores, sensibilidad, previsualización, entrada de teclado y comparación 1/2/3 en 1440 y 390 px, en el tema habitual oscuro, sin errores JavaScript ni desbordamiento global en los recorridos. Interpretación accesible; tema claro cubierto en las pruebas de componentes, no en esta sesión de navegador.
- **Empates de capacidad** (`6b284da7df874bb1ce8b412f`): relectura del resultado persistido `1,1,3,4,4`, dos líderes y dos últimos. Colores computados en 1440/390 px: verde, verde, azul, rojo, rojo.
- **Empate total** (`6b284e42df874bb1ce8b41cf`): marca persistida `no-discrimination`, cinco rangos compartidos y sin IDs de líder ni de última posición. Chromium escritorio: cinco filas azules y mensaje sin líder ni última posición únicos.
- La demo TOPSIS siguió mostrando el ranking, sin estilos exclusivos de VIKOR. La previsualización VIKOR no guarda; los dos escenarios se crearon por el flujo clásico, sin cambiar guardas. La suite global de interfaz sigue incompleta; los fallos focalizados reproducidos en la base no equivalen a certificar toda la suite. No hay publicación. Puerta B queda pendiente de la validación de Mario.

## Lab preview display

The VIKOR Lab changes only the strategy coefficient. While a new signed preview is pending or unavailable, the last confirmed ranking stays visible with its coefficient clearly identified. Saving remains disabled until the current coefficient has a confirmed preview. Ranking rows retain their native groups and respect reduced-motion preferences when reordered. Criterion weight sensitivity remains a separate read-only view and cannot be saved as a Lab scenario.
