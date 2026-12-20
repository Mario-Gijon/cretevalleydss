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
