# OBJ.04 · Evaluación y ejecución de criterios objetivos y expertos

## Alcance y estado

TOPSIS numérico admite el contrato de entrada 2 para criterios objetivos, expertos y mixtos. GIS conserva la responsabilidad sobre las mediciones, su unidad y su elegibilidad. DSS conserva la configuración y las instantáneas de la decisión. DMS ejecuta el cálculo matemático. La activación en el entorno habitual queda pendiente de OBJ.05.

La validación se realizó con servicios reales y datos sintéticos en un entorno separado. El catálogo habitual, los Issues y los borradores habituales permanecieron sin cambios.

## Arquitectura y consumidores

| Componente | Responsabilidad |
| --- | --- |
| GIS | Publica mediciones con identidad de preparación, geometría, procedencia y política de elegibilidad. La revisión de nuevas selecciones tradicionales utiliza el contrato 1.3. |
| DSS | Verifica las fuentes al crear el Issue y guarda la instantánea. Construye el contexto, recoge preferencias y conserva los pesos y resultados. |
| Decision Plugins | Reutiliza `alternativeCriteriaMatrix`. Reconstruye las columnas objetivas de la instantánea y guarda únicamente las preferencias expertas. |
| DMS | Ejecuta TOPSIS con la matriz numérica, los pesos y la orientación de cada criterio. La ruta histórica conserva su ejecutor. |
| Model Forge | Mantiene las capacidades declarativas explícitas. Los modelos generados sin capacidad declarada siguen siendo incompatibles. |
| Consulta GIS | Recibe una sección opcional del resultado guardado para Issues terminados de versión 2. Muestra posiciones, puntuaciones, pesos, modalidades y unidades. |

La auditoría cubrió creación, instantáneas, contexto, validación, borradores y envío de evaluaciones, agregación, consenso, ponderación, ejecución, resultados y publicación. La matriz conserva el orden, la jerarquía, los identificadores y la orientación Benefit/Cost. No se asignan dominios de expresión a las hojas objetivas. Las referencias GIS de hojas expertas son informativas y sus preferencias se introducen por separado.

La revisión detectó dos dependencias de integración y se autorizó su adaptación mínima. El contexto GIS descartaba los resultados guardados y el panel carecía de representación. Las publicaciones tradicionales revisadas utilizaban 1.1 sin identidad de preparación. Las nuevas publicaciones revisadas usan 1.3, mientras que los clientes antiguos sin huella conservan el comportamiento 1.1. No se reescriben publicaciones existentes ni se recalculan mediciones.

## Evaluación y ponderación

Las mediciones se recuperan con su precisión almacenada de `Issue.gisIntegration`. El servidor rechaza alteraciones de identificadores, unidades o valores y exige todas las preferencias de las columnas expertas. Una medición común se incorpora una sola vez a la matriz de ejecución. La resolución de un Issue existente utiliza su instantánea y evita reinterpretar publicaciones posteriores.

La comparabilidad conserva la política de OBJ.02. Las fuentes tradicionales requieren una publicación común por columna. Las fuentes solares pueden proceder de publicaciones distintas cuando comparten la huella científica verificada.

La ponderación manual y los pesos iguales del creador conservan su cálculo al crear el Issue. AHP, BWM y Preference Order mantienen sus adaptadores y algoritmos. La ponderación experta conserva su fase de envío y agregación aunque todas las alternativas sean objetivas. Si los pesos y las evaluaciones no requieren expertos, el Issue puede resolverse sin participantes ni evaluaciones ficticias.

TOPSIS numérico agrega las preferencias de cada celda mediante la media aritmética de los expertos y después calcula un ranking colectivo. Las mediciones físicas no reciben pesos de expertos. La capacidad de consenso del modelo permanece desactivada. No se introduce una agregación de rankings individuales ni un proceso nuevo de consenso.

## Política matemática

Para cada columna no nula se calcula la norma euclídea y se divide cada valor por ella. La implementación escala previamente por el máximo absoluto para reducir el riesgo de desbordamiento. Se aplican después los pesos y se construyen el ideal y el antiideal según Benefit o Cost. Para cada alternativa se calcula la puntuación `D− / (D+ + D−)` mediante distancias euclídeas.

Los valores deben ser finitos. Se admiten valores negativos, ceros y pesos nulos si existe algún peso positivo. Una columna de ceros se representa con ceros. Una columna constante conserva su peso y no discrimina. Si ambos ideales coinciden, todas las alternativas reciben 0,5 y rango 1. Las puntuaciones iguales dentro de la tolerancia relativa `1e-12` y absoluta `1e-15` comparten rango. El orden de entrada resuelve la presentación de puntuaciones exactamente iguales.

### Ejemplo independiente

Con filas `[3,4]`, `[4,3]`, `[0,0]`, pesos `[0.6,0.4]` y direcciones Benefit y Cost, ambas normas son 5. El ideal ponderado es `[0.48,0]` y el antiideal `[0,0.32]`. Las distancias calculadas independientemente son las siguientes.

| Alternativa | Distancia al ideal | Distancia al antiideal | Puntuación | Rango |
| --- | ---: | ---: | ---: | ---: |
| 1 | 0.341760149813 | 0.360000000000 | 0.512995786518 | 2 |
| 2 | 0.240000000000 | 0.486621002424 | 0.669704014611 | 1 |
| 3 | 0.480000000000 | 0.320000000000 | 0.400000000000 | 3 |

El validador integral calcula por separado las distancias a partir de las matrices colectivas y las contrasta con las puntuaciones guardadas. Las pruebas de DMS cubren magnitudes distintas, decimales, negativos, valores no finitos, constantes, ceros, pesos nulos y empates.

## Validación integral

El script `Backend/scripts/validate-obj04-isolated.js` exige las variables de identificación del entorno aislado y usa las API públicas de DSS y GIS, además del DMS real. Crea usuarios, proyectos y publicaciones sintéticos en las bases separadas. Sus comprobaciones incluyen la lectura posterior de resultados y la autorización de acceso.

| Caso | Resultado |
| --- | --- |
| A | Tres alternativas GIS, tres criterios físicos, unidades distintas, Benefit/Cost y pesos del creador. Creación, resolución y consulta sin evaluaciones expertas. |
| B | Dos criterios físicos y una hoja experta. Dos expertos envían preferencias distintas. Se verifican la media, la inmutabilidad y el resultado. |
| C | Hojas objetivas con ponderación experta. Se completa la fase de pesos y se resuelve sin preferencias de alternativas. |
| D | Hojas expertas con referencias GIS informativas y dominios numéricos. Evaluación y resolución existentes. |
| E | La alternativa manual sin medida bloquea la creación. Las pruebas del contrato cubren también unidades incompatibles y mediciones no elegibles. |
| F | El DMS real resuelve columnas constantes y nulas, empates parciales y matrices indistinguibles. |
| G | Issue tradicional, Issue GIS heredado, resultados y borradores se recuperan con su interpretación histórica. Se verificó la lectura tras reiniciar servicios. |
| H | Se rechazan valores y unidades manipulados, identificadores y referencias incorrectos, modelo incompatible, versión no admitida y accesos sin permisos. |

También se creó un Issue objetivo desde Chromium sin expertos. Se verificó su resolución y consulta posterior. Las pruebas GIS con PostGIS comprobaron la publicación antigua, la revisada y el rechazo de una huella caducada. Los registros sintéticos del entorno aislado se conservaron.

Tras habilitar la capacidad en el código se sincronizó el manifiesto por la ruta normal en la base aislada. Solo TOPSIS quedó habilitado. Se repitieron los casos A–H mediante la creación pública y se verificó la recuperación después de reiniciar DSS, GIS y DMS.

### Regresiones y comprobaciones estáticas

| Comprobación | Resultado |
| --- | --- |
| Backend DSS | 1.229 pruebas correctas. Tres pruebas del flujo UX12 se omiten sin sus variables de entorno aislado. La integración OBJ.04 se ejecutó por separado contra los servicios reales. |
| Frontend DSS | 1.144 pruebas correctas en tres partes completas de 53 archivos cada una. |
| DMS | 443 pruebas correctas. Se emitieron avisos de dependencias matemáticas. |
| Model Forge | 62 pruebas correctas. |
| GIS | 24 pruebas de contrato y consulta, más 3 pruebas reales de publicación con PostGIS aislado. |
| Estática | Lint de DSS, builds de DSS y GIS, comprobación de tipos GIS y `git diff --check` correctos. Los builds emitieron avisos de tamaño de algunos archivos JavaScript. |

### Evidencias visuales

- [Evaluación mixta](OBJ.04-evidence/evaluation-mixed.png)
- [Evaluación exclusivamente objetiva](OBJ.04-evidence/evaluation-objective.png)
- [Resultado DSS](OBJ.04-evidence/result-dss.png)
- [Resultado GIS](OBJ.04-evidence/result-gis.png)
- [Creación bloqueada por una medida ausente](OBJ.04-evidence/creation-blocked.png)

## Compatibilidad y activación

Los Issues sin versión mantienen sus dominios, evaluaciones y resultados históricos. Los escenarios con contrato 2 permanecen bloqueados hasta disponer de un adaptador compatible. Los modelos sin capacidad explícita no admiten creación con el contrato nuevo.

La capacidad declarativa de TOPSIS especifica contrato 2, representación `physicalNumeric`, estructura `alternativeCriteriaMatrix`, modalidad mixta, valores finitos de cualquier signo y rechazo de datos ausentes. Las políticas de constantes y empates se delegan a la validación del modelo. La ejecución pública del flujo requiere además la bandera de entorno de DSS.

Para OBJ.05, tras la revisión y autorización de activación en el entorno habitual, se deberá

1. Actualizar conjuntamente GIS, DSS y DMS y comprobar la disponibilidad de los servicios.
2. Revisar el manifiesto y ejecutar la simulación de sincronización del catálogo en DSS.
3. Sincronizar el manifiesto mediante la acción administrativa confirmada y verificar que solo TOPSIS numérico queda habilitado para la versión 2.
4. Configurar `OBJECTIVE_DECISION_V2_ENABLED=true` en el backend y `VITE_OBJECTIVE_DECISION_V2_ENABLED=true` al construir el frontend.
5. Comprobar la revisión de nuevas publicaciones y la creación controlada antes de abrir el flujo a usuarios.

En OBJ.04 no se sincronizó el catálogo habitual ni se activaron sus banderas. Las publicaciones históricas sin identidad verificable pueden utilizarse como referencia experta cuando corresponda. Para utilizarlas objetivamente se necesita una nueva revisión y publicación autorizada. Quedan fuera de alcance otros modelos, escenarios de versión 2 y nuevas estrategias de consenso.
