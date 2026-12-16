# AHP.01.3 — Matriz compartida AxA y CxC

## Implementación

AxA sirvió de referencia visual antes de la extracción. Se revisaron su vista, celda, cuadrícula, operaciones de filas y columnas y estilos compartidos. El historial de Git también contenía una matriz CxC anterior, que utilizaba estilos de AxA. La implementación actual comparte directamente la cuadrícula visual.

En `evaluations/shared/` se extrajeron `PairwiseMatrix`, `PairwiseMatrixCell`, los constructores de filas y columnas y sus estilos. La cuadrícula mantiene la densidad compacta, las cabeceras, la primera columna, la diagonal y los límites visuales de los controles. El ancho queda limitado al contenedor para que DataGrid gestione el desplazamiento horizontal.

AxA conserva sus adaptadores de valores y sus dominios de expresión. CxC utiliza el mismo componente desde `CriteriaPairwiseView` en creación y en evaluación. Su adaptador presenta la escala Saaty, la diagonal unitaria y el valor recíproco. Una celda pendiente permanece vacía. La edición de cualquiera de las dos orientaciones sustituye la única comparación almacenada.

## Contratos y ejecución

Se mantienen los IDs y el payload `comparisons`, la inicialización, la validación, el límite de 15 criterios y los diagnósticos de consistencia. La creación sigue calculando los pesos al finalizar el Issue. La evaluación experta conserva su envío, agregación y cálculo habituales. No se modificaron algoritmos, persistencia, autoguardado, servicios ni datos históricos.

## Evidencias visuales

Las capturas de AxA proceden de una evaluación existente de solo lectura con tres alternativas. Las de CxC muestran el borrador habitual de Create Issue con sus tres criterios GIS y AHP seleccionado. Se comprobaron también 15 criterios con datos sintéticos en una vista aislada, incluyendo la reciprocidad, el modo de solo lectura y el desplazamiento hasta la última columna.

| Resolución | AxA | CxC |
| --- | --- | --- |
| 1920 × 1080 | [AxA](evidence/AHP.01.3-AxA-1920x1080.jpg) | [CxC](evidence/AHP.01.3-CxC-1920x1080.jpg) |
| 1366 × 768 | [AxA](evidence/AHP.01.3-AxA-1366x768.jpg) | [CxC](evidence/AHP.01.3-CxC-1366x768.jpg) |
| 390 × 844 | [AxA](evidence/AHP.01.3-AxA-390x844.jpg) | [CxC](evidence/AHP.01.3-CxC-390x844.jpg) |

## Validación

- Comprobación manual de AxA y CxC en el navegador, incluida la vista móvil y la matriz sintética de 15 criterios.
- Las seis suites focalizadas de AxA, CxC y AHP pasaron con 31 pruebas. Incluyen reciprocidad, borrado, solo lectura, límite y consistencia.
- Para esa ejecución se utilizó una configuración temporal de Vitest que resuelve `AddOutlined` y `DeleteOutline` desde sus módulos originales. Así se evitó transformar todo el catálogo de iconos de MUI. La configuración del repositorio permanece intacta. Las seis pruebas de la vista CxC y las dos de sus operaciones también pasaron con la configuración habitual.
- Las ejecuciones habituales más largas de AxA se interrumpieron durante la transformación del catálogo de iconos. Las pruebas de AxA completaron con la configuración temporal indicada.
- La compilación de frontend y ESLint finalizaron correctamente. Vite avisó del tamaño de algunos fragmentos.
- `git diff --check` terminó sin errores.
