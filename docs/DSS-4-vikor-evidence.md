# DSS-4 · Evidencia VIKOR

## V1 · Referencia y límites

Referencia [Opricovic y Tzeng (2004), tablas 1 y 3](https://doi.org/10.1016/S0377-2217(03)00020-1). La matriz publicada usa riesgo (coste) y altitud (beneficio), pesos 0,5 y v = 0,5. El ejemplo de prueba usa `[[1,3000],[2,3750],[5,4500]]`. La normalización lineal orienta cada criterio hacia su mejor valor observado. S suma las desventajas ponderadas, R toma su máximo y Q combina ambos rangos normalizados con v. Menor Q es preferible. El resultado estándar representa `1−Q` por separado.

| Alternativa | S | R | Q | 1−Q |
| --- | ---: | ---: | ---: | ---: |
| A1 | 1/2 | 1/2 | 1 | 0 |
| A2 | 3/8 | 1/4 | 0 | 1 |
| A3 | 1/2 | 1/2 | 1 | 0 |

C1 exige una diferencia entre los dos primeros Q de al menos 1/(n−1), aquí 1/2. C2 exige que el primero por Q también minimice S o R. Ambas condiciones se cumplen y el conjunto publicado contiene A2. En pyDecision 4.9.4 se observó `solution = [A2,A1,A3]` como conjunto de índices, con A1 y A3 empatadas al final. Paco confirmó la discrepancia en 5.1.8 y la concordancia de S/R/Q en ambas versiones. No se modifica la resolución oficial. La evidencia de compromiso no se publica como válida.

Las matrices de prueba `[[1,1],[0,2],[2,0]]` y `[[1,0,0],[0,1,1],[0,0,1]]`, con todos los criterios de beneficio y pesos iguales, producen respectivamente rango S nulo y rango R nulo. El proveedor devuelve Q no finito. El oráculo registra estos casos como indefinidos. También cubre columnas constantes, datos incompletos, una y dos alternativas, un criterio, v = 0/1, empates, permutaciones y la frontera de C1. Los cuatro estados C1/C2 se prueban de forma aislada.

**Decisión pendiente para Paco y Mario.** ¿Qué política se acuerda para columnas constantes y rangos S/R nulos? ¿Debe una corrección futura de `solution` modificar el resultado oficial mediante una autorización separada? Hasta resolverlo no se certifica el compromiso discrepante ni se derivan experimentos de Q no finito.

Prueba reproducible con la dependencia del proyecto y `pytest -q tests/models/test_vikor_reference.py` desde DecisionModelsService. La prueba independiente utiliza fracciones y no invoca pyDecision para obtener sus valores esperados.

## Núcleo nativo · Solo ejecuciones nuevas

La autorización posterior permite sustituir pyDecision para nuevas ejecuciones VIKOR. `numeric_contract.py` calcula las fracciones desde la representación decimal de las entradas y aplica C1/C2 sin redondear las comparaciones. La ruta, el identificador, los campos de salida y la representación estándar `1−Q` se conservan. Los empates de presentación mantienen el orden de entrada. Los históricos no se recalculan.

La prueba del ejemplo publicado obtiene ahora `solution = [A2]`. Los casos válidos comparan S/R/Q con el oráculo independiente y con el proveedor anterior. La lista de compromiso se compara con el oráculo, ya que el proveedor anterior presenta la discrepancia documentada.

**Política pendiente de Paco y Mario.** Las ejecuciones nuevas rechazan explícitamente los casos indefinidos. Se propone revisar estas alternativas antes de habilitarlas:

- Criterio constante, por ejemplo `[[1,0],[1,1]]`. Omitirlo manteniendo los demás pesos evita dividir por cero y reduce S/R. Renormalizar cambiaría S/R. Hay que acordar qué interpretación se acepta.
- Rango S o R nulo, como las dos matrices anteriores. Se propone declarar Q y compromiso indisponibles hasta acordar si puede omitirse el término constante y cómo tratar los extremos de v.
- Empate en el segundo puesto cuando C1 pasa y C2 falla. Se propone incluir todas las alternativas empatadas en ese puesto. La selección de una por orden de entrada cambiaría con una permutación.
- Una sola alternativa. Se propone mostrarla sin comparación ni compromiso VIKOR. El umbral 1/(n−1) no está definido.

¿Acepta Paco estas políticas y sus efectos, o deben mantenerse rechazadas? No se activan sin una decisión explícita.
