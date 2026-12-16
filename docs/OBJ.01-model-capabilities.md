# OBJ.01 · Capacidades de modelos y estructuras

## Alcance y lectura

Inventario del 16 de diciembre de 2026 sobre DSS `e91e23cc` y el manifiesto del DMS en ejecución. La auditoría general está en [OBJ.01.md](OBJ.01.md) y el diseño propuesto en [OBJ.01-implementation-plan.md](OBJ.01-implementation-plan.md).

Las rutas de este documento parten de `CreteValleyDSS`. Los contratos declarados proceden de `DecisionModelsService/models/*/definition.py`, el registro de `DecisionModelsService/registry/model_registry.py` y la respuesta de lectura de `GET /models/manifest`. Los cálculos y sus límites se contrastaron con los ejecutores y los módulos `run.py` de cada modelo. El catálogo MongoDB habitual contiene 18 entradas y el manifiesto activo contiene 16. Las dos discrepancias se detallan al final.

**Hecho comprobado** significa capacidad declarada o comportamiento identificado en el código indicado. **Candidato** significa posibilidad matemática pendiente de contrato, validación e integración. Ningún modelo declara hoy una capacidad específica para mediciones físicas. La automatización actual de DSS depende de una coincidencia de nombre y de la estructura de matriz. Esa coincidencia no demuestra compatibilidad.

## Contratos de evaluación

| Modelo y estado DMS | Estructura | Dominio declarado y homogeneidad | Pesos y dirección declarados | Consenso |
| --- | --- | --- | --- | --- |
| `topsis` · ready | `alternativeCriteriaMatrix` | continuo o discreto, no homogéneo | criterios sí, expertos no, Benefit/Cost sí | no |
| `aras` · ready | matriz | continuo o discreto, no homogéneo | criterios sí, expertos no, Benefit/Cost sí | no |
| `edas` · ready | matriz | continuo o discreto, no homogéneo | criterios sí, expertos no, Benefit/Cost sí | no |
| `marcos` · ready | matriz | continuo o discreto, no homogéneo | criterios sí, expertos no, Benefit/Cost sí | no |
| `vikor` · ready | matriz | continuo o discreto, no homogéneo | criterios sí, expertos no, Benefit/Cost sí | no |
| `waspas` · ready | matriz | continuo o discreto, no homogéneo | criterios y expertos sí, Benefit/Cost sí | no |
| `borda` · ready | matriz | continuo o discreto, no homogéneo | sin pesos de criterios ni expertos, Benefit/Cost sí | no |
| `promethee_vi` · ready | matriz | continuo o discreto, no homogéneo | intervalos de pesos en parámetros, sin indicador de pesos de criterios ni dirección | no |
| `fuzzy_topsis` · ready | matriz | `linguisticFuzzy`, triangular, no homogéneo | pesos fuzzy de criterios, expertos sin pesos, Benefit/Cost sí | no |
| `topsis_2tuple` · ready | matriz | `linguistic2Tuple`, manifiesto no homogéneo, ejecutor exige igual número de etiquetas | criterios y expertos sí, Benefit/Cost sí | no |
| `two_tuple` · ready | matriz | `linguistic2Tuple`, homogéneo | criterios y expertos declarados, dirección declarada con salvedad | no |
| `herrera_viedma_crp` · ready | `alternativePairwiseByCriterion` | continuo restringido a 0–1, no homogéneo | criterios sí, expertos sin pesos, sin Benefit/Cost | sí, también simulación |

En esta tabla matriz equivale a `alternativeCriteriaMatrix`. «No homogéneo» indica lo declarado por el manifiesto, no autorización para mezclar unidades o representaciones en una columna. Los pesos declarados por modelo deben interpretarse junto al ejecutor. Los ocho modelos numéricos admiten actualmente dominios acotados de expresión. Esto no equivale a admitir entradas físicas sin dominio.

La entrada común de matriz usa identificadores de alternativas, criterios y expertos, criterios con `expressionDomain`, evaluaciones completas por experto y parámetros del modelo. Véanse `DecisionModelsService/models/shared_alternative_matrix.py`, `shared_expression_domains.py`, los esquemas en `schemas/model_requests.py` y el adaptador de DSS `Backend/modules/issues/modelExecution/buildIssueModelRequestPayload.js`. Los ejecutores verifican formas y tipos en distinto grado. La validación directa del servicio no sustituye a la validación de dominio del backend.

## Compatibilidad por modelo de alternativas

| Modelo | Cálculo observado | Medidas físicas y preferencias | Objetivo y experto simultáneos |
| --- | --- | --- | --- |
| TOPSIS | Media aritmética de matrices de expertos, norma euclídea por columna, pesos, ideal y antiideal, distancia y cercanía. | Candidato para magnitudes finitas por criterio si la norma es válida y la escala tiene significado. Preferencias numéricas admitidas con dominio. | Solo como diseño futuro con escala explícita por columna, matriz completa y política de agregación. Hoy la ruta automática puede mezclar fuentes en una columna. |
| ARAS | Suma por columna con alternativa ideal; invierte los valores de Cost y calcula utilidad relativa. Media de expertos. | Candidato condicionado a valores positivos y no nulos, especialmente Cost. Preferencias numéricas positivas si son comparables. | Condicional por columnas completas y con significado de razón. No hay automatización GIS declarada. |
| EDAS | Desviaciones positivas y negativas respecto a la media, divididas por ella, y normalización de sumas ponderadas. Media de expertos. | Candidato con medias positivas y denominadores no nulos. Las preferencias cercanas a cero requieren control específico. | Condicional por criterio. Rechazar columnas con media problemática y definir la política de columnas constantes. |
| MARCOS | Normaliza por mejor valor, usa cocientes para Cost y compara utilidades con ideal y antiideal. Media de expertos. | Candidato con datos positivos y denominadores válidos. Preferencias numéricas solo si sus cocientes son interpretables. | Condicional por criterio, sin sustitución por preferencias en una columna física. |
| VIKOR | Distancias al mejor y peor valor, suma y máximo ponderados, índice Q y condiciones de compromiso. Media de expertos. | Candidato con al menos dos alternativas y control de rangos y denominadores de S y R. Las preferencias numéricas son admisibles con escala justificada. | Condicional. El rango de alternativas forma parte del cálculo y puede producir degeneración. |
| WASPAS | Media ponderada de expertos, normalización por rango a 1–2, suma y producto ponderados y combinación con lambda. | Candidato para valores finitos de columnas variables. Las preferencias numéricas usan el mismo contrato. El producto requiere base válida. | Condicional por criterio completo. La normalización por rango corresponde al algoritmo y no al GIS. |
| Borda | Media de expertos, ordenación por criterio y puntos por posición. Sin pesos de criterios. | Candidato si solo importa el orden y se define el tratamiento de empates. Las preferencias numéricas son ordenables. | Condicional por columna y con política de empates. No conserva magnitudes de diferencias. |
| PROMETHEE VI | Media de expertos, diferencias entre pares, función de preferencia por criterio, umbrales y flujos con intervalos de pesos. | Candidato si se establecen umbrales en la unidad de cada criterio. El ejecutor no recibe tipos Benefit/Cost. | No demostrado. Hace falta definir orientación y umbrales por columna, además de revisar muestreo y reproducibilidad. |
| Fuzzy TOPSIS | Matrices de números triangulares lingüísticos, agregación y distancias fuzzy a ideales con pesos fuzzy. | No acepta una magnitud física escalar como etiqueta o triángulo. Admite preferencias fuzzy de su contrato. | No en la implementación actual. Requeriría un contrato matemático diferente y una transformación explícita aprobada. |
| 2-Tuple TOPSIS | Convierte etiquetas a valores beta, agrega y calcula distancias ponderadas a ideales con dirección. Pesos de expertos y criterios. | No acepta medidas físicas directas. Admite preferencias 2-tuple con escalas válidas. | No demostrado. El nombre contiene `topsis` y activa hoy la comprobación por nombre, pero el dominio numérico exigido impide la ruta normal. |
| 2-Tuple | Agregación de expertos y después de criterios mediante operadores configurables, clasificación por beta. | No acepta escala física. Requiere etiquetas 2-tuple homogéneas. | No. El cálculo requiere la representación lingüística del contrato. |
| Herrera–Viedma CRP | Comparaciones por pares de alternativas por criterio, intensidades recíprocas, agregación, ranking y fases de consenso. | El 0–1 representa preferencia por pares, no magnitud física. No admite valores físicos directos. | No. Las mediciones pueden ser referencia informativa para el juicio por pares. |

### Condiciones y límites de cada ejecución

- **TOPSIS.** `models/topsis/run.py` y `topsis/executor.py` usan `topsis_method`. Una columna de ceros tiene norma cero. Si todas las alternativas coinciden, las distancias pueden ser cero y la cercanía quedar indefinida. Los negativos finitos funcionan algebraicamente en el ejemplo sintético, pero cambiar el origen puede cambiar las distancias y el ranking. Las unidades se cancelan con factores positivos de escala en una columna no degenerada, no con traslaciones.
- **ARAS.** `models/aras/run.py` y la biblioteca invierten cada valor Cost. Cero en Cost provoca división por cero y sumas nulas pueden invalidar la normalización. Los negativos alteran la interpretación de utilidad relativa. Una columna positiva constante puede ser neutral tras el filtrado. Las salidas no finitas requieren rechazo antes de publicar resultados.
- **EDAS.** `models/edas/run.py` verifica finitud del resultado. Una media nula impide la división; una media negativa cambia el sentido esperado de desviaciones. Incluso con medias positivas, si todas las columnas son constantes, los máximos de desviación pueden ser cero.
- **MARCOS.** `models/marcos/run.py` utiliza cocientes con ideales y antiideales. Ceros pueden anular denominadores y negativos producir utilidades fuera de la interpretación esperada. No basta que el resultado sea finito.
- **VIKOR.** `models/vikor/run.py` devuelve S, R, Q y solución. La protección pequeña del rango por criterio no evita un denominador cero entre valores S o R idénticos. El procedimiento de compromiso de la biblioteca accede a una segunda alternativa.
- **WASPAS.** `models/waspas/run.py` combina matrices mediante pesos de expertos y comprueba la finitud de resultados. La normalización min–max del algoritmo produce bases positivas cuando el rango es distinto de cero. No autoriza usar min–max para crear dominios. Un rango nulo exige tratamiento explícito.
- **Borda.** `models/borda/run.py` convierte suma de posiciones a puntos y ordena descendente. La biblioteca emplea doble `argsort` sin rango compartido para empates. Incluso valores idénticos pueden recibir posiciones distintas, por lo que un orden estable no garantiza un empate correcto.
- **PROMETHEE VI.** `models/promethee_vi/executor.py` valida funciones t1–t7 y mapas de parámetros por criterio. `run.py` envía Q, S, P, F y los límites de pesos a `promethee_vi`. La función instalada usa diferencias fila menos columna, sin parámetro Cost, y muestreo aleatorio. Deben revisarse orientación, umbrales, límites de pesos y reproducibilidad antes de afirmar compatibilidad. La fórmula de muestreo de la biblioteca instalada incluye `W_upper - W_lower + 1`. La auditoría no cambia esa fórmula.
- **Fuzzy TOPSIS.** `models/fuzzy_topsis/executor.py` y `run.py` trabajan con tripletas triangulares y pesos fuzzy. El contrato de dominio exige etiquetas y sus valores. La inversión de Cost exige evitar extremos inferiores nulos. La media de expertos no usa pesos individuales. Los casos con distancias degeneradas requieren validación específica.
- **2-Tuple TOPSIS.** `models/topsis_2tuple/executor.py` valida escalas con al menos tres etiquetas, número impar e igual cantidad entre criterios. `run.py` agrega beta y calcula distancias a ideales. Los límites de alfa y de beta proceden de la representación 2-tuple. Los empates y distancias nulas deben evaluarse según su tratamiento específico. El manifiesto no exige homogeneidad completa, aunque el ejecutor impone estas condiciones.
- **2-Tuple.** `models/two_tuple/executor.py` exige etiquetas comunes mediante `_common_labels`. `run.py` agrega mediante operadores configurados y ordena beta de forma descendente. Los pesos de importancia intervienen cuando se elige media ponderada. Aunque el manifiesto declara dirección, `run_two_tuple` no recibe tipos Benefit/Cost y `_ranking` ordena en sentido descendente. Hace falta aclarar el contrato antes de prometer soporte efectivo de Cost.
- **Herrera–Viedma CRP.** `models/herrera_viedma_crp/executor.py` valida comparaciones en 0–1, reciprocidad y parámetros. La diagonal representa 0,5 y la intensidad recíproca es 1 menos la original. `run.py` produce resultados colectivos y diagnósticos de consenso. No es una matriz de medidas físicas.

Los modelos numéricos aceptan decimales dentro del contrato de expresión. El dominio discreto exige alineación con el paso y no representa cualquier decimal. La posibilidad de números negativos o cero en un dominio es independiente de la validez matemática del método. En los modelos lingüísticos los decimales internos pertenecen a la representación, no a unidades físicas.

En todas las matrices actuales faltan reglas para valores ausentes en el contrato de ejecución. `shared_alternative_matrix.py` exige matrices completas y coherentes con los identificadores. No se debe inferir soporte de datos incompletos a partir de una función de normalización. Los métodos sin consenso pueden agregar varios expertos sin generar nuevas rondas. Solo Herrera–Viedma declara consenso y simulación en el manifiesto observado.

## Comprobación numérica aislada

Se ejecutó una exploración sintética en memoria con la biblioteca `pyDecision` instalada en DMS, versión 5.1.8, sin llamar a endpoints de ejecución ni guardar resultados en la aplicación. La dependencia del repositorio admite versiones desde 4.7.5, por lo que el comportamiento debe comprobarse de nuevo si cambia la versión. No es una suite ni una validación de extremo a extremo.

Se usaron tres alternativas, dos criterios de dirección máximo y mínimo, pesos iguales y matrices positivas, con ceros, negativas, con una columna constante, totalmente constantes y totalmente nulas. Para los casos que lo utilizan se aplicó `utils/clean_matrix.py` antes de la función. Ejemplos de entrada

- Positiva, filas [2, 5], [4, 3], [6, 1].
- Con ceros, [0, 0], [4, 3], [6, 1].
- Negativa, [-3, -5], [-1, -3], [2, -1].
- Columna constante, [2, 5], [2, 3], [2, 1].
- Todas constantes, tres filas [2, 5]. Todas nulas, tres filas [0, 0].

| Función de biblioteca | Resultado observado |
| --- | --- |
| TOPSIS | Resultados finitos en los tres primeros casos. Todas constantes o nulas producen NaN. |
| ARAS | Los ejemplos positivo y constante son finitos. El cero en Cost y las matrices nulas generan valores no finitos. El caso negativo ensayado también falla. |
| EDAS | Los ejemplos positivo y con ceros son finitos. El negativo genera infinitos y NaN. Todas constantes o nulas fallan. |
| MARCOS | El ejemplo negativo produce valores finitos pero de interpretación dudosa, incluyendo puntuaciones superiores a 1. El caso con cero falla. |
| VIKOR | Los ejemplos positivos, con ceros y negativos dan resultados finitos en esta prueba. El negativo produce Q iguales. Todas constantes o nulas fallan. |
| WASPAS | Los ejemplos variables dan resultados finitos. Todas constantes o nulas generan NaN. |
| Borda | Las funciones de ordenación producen valores finitos incluso con empates, sin garantía de posiciones compartidas. |

La prueba aislada no demuestra elegibilidad científica, aceptación del payload ni corrección general. `clean_matrix` elimina columnas con rango exactamente cero si queda alguna variable. Si todas son constantes conserva todas. Filtra pesos y tipos en los mismos índices sin renormalizar pesos. Lo usan TOPSIS, ARAS, EDAS, MARCOS, VIKOR, WASPAS y Borda. PROMETHEE VI y los modelos lingüísticos tienen rutas propias. Los resultados pueden depender de la escala, de la proximidad numérica a cero y del tratamiento de los empates. No debe aplicarse una política universal sin verificar cada modelo.

## Modelos de ponderación de criterios

Estos modelos son `criteriaWeighting` y no evalúan alternativas. No declaran dominios de expresión de alternativas en el manifiesto, no requieren Benefit/Cost para ponderar y no declaran consenso. No deben anunciar soporte para mediciones físicas de alternativas.

| Identificador ready | Estructura | Entrada y resultado |
| --- | --- | --- |
| `manual_criteria_weights` | `manualCriteriaWeights` | Pesos aportados por el usuario entre 0 y 1, con suma validada próxima a 1. |
| `bwm` | `bestWorstCriteria` | Mejor y peor criterio y comparaciones de importancia, con escala y consistencia propias. |
| `preference_order_criteria_weights` | `criteriaPreferenceOrder` | Orden de preferencia de criterios convertido a pesos por el método implementado. |
| `ahp_criteria_weights` | `criteriaPairwiseAHP` | Comparaciones CxC en escala Saaty, reciprocidad, pesos y comprobación de consistencia. |

Sus definiciones, ejecutores y pruebas están en `DecisionModelsService/models/<identificador>/` y `DecisionModelsService/tests/models/test_*criteria_weights*`, `test_bwm_contract.py`. Los cuatro modelos admiten ponderación creator-side y expert-side. Los flujos conservan sus estructuras y contratos. La estructura genérica `criteriaPairwise` también está registrada y no se identifica como estructura de alternativas del manifiesto actual.

## Discrepancias de catálogo

El manifiesto activo contiene doce modelos de tipo issue y cuatro de ponderación, todos con estado `ready`. El catálogo MongoDB leído contiene además `topsis_sort_2016` y `ahp_sort_i`. No aparecen en el manifiesto ni tienen `definition.py` ejecutable en sus directorios de fuente. Sus entradas de catálogo no acreditan un endpoint operativo. La primera referencia una matriz numérica y la segunda una estructura `ahpSortAlternativeProfiles` sin registro operativo encontrado, junto con `numericSaaty`. La mera presencia de la entrada no permite declarar soporte.

El sincronizador y el catálogo se encuentran en `Backend/services/modelApi/modelManifestSync.js`, `modelManifest.mapper.js` y `Backend/models/IssueModels.js`. No se modificó ni sincronizó el catálogo durante la auditoría. Conviene resolver estas entradas por el procedimiento normal de administración antes de ofrecerlas como ejecutables, preservando las referencias históricas.

## Evidencias para la fase posterior

- `DecisionModelsService/tests/models/test_shared_alternative_matrix.py` y `test_shared_expression_domains.py` cubren contratos compartidos.
- `DecisionModelsService/tests/models/test_matrix_executors.py`, `test_fuzzy_topsis_run.py`, `test_topsis_2tuple_contract.py`, `test_topsis_2tuple_executor.py`, `test_topsis_2tuple_run.py`, `test_two_tuple_executor.py` y `test_herrera_viedma_pairwise_contract.py` son puntos de partida para regresiones.
- `DecisionModelsService/tests/manifest/test_model_manifest_service.py` y `tests/api/test_model_manifest_api.py` cubren la exposición del manifiesto. En DSS existen `Backend/tests/modelManifestClient.test.js` y `Backend/tests/services/modelManifest.mapper.test.js`.
- Las pruebas existentes se inspeccionaron como referencias. Su presencia no implica que se hayan ejecutado en OBJ.01. La exploración numérica anterior fue independiente y no produjo cambios persistidos.
