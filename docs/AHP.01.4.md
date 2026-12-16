# AHP.01.4 — Selector compacto de la escala Saaty

## Alcance

La matriz CxC conserva su diseño y su cuadrícula compartida con AxA. El control de cada comparación AHP abre un selector compacto anclado a la celda. El selector identifica los criterios de fila y columna, agrupa los valores según cuál tiene mayor importancia y ofrece la igualdad y el borrado de la comparación.

Al elegir un valor, el selector se cierra y la celda recíproca se actualiza de inmediato. El valor elegido queda resaltado al volver a abrirlo. En pantallas estrechas los valores se distribuyen en cuatro columnas. El foco vuelve a la celda al cerrar el selector, también con Escape.

## Implementación

La especialización `criteriaPairwiseAHP` proporciona el selector mediante la extensión opcional de entrada de `CriteriaPairwiseCell`. La entrada predeterminada de CxC y el comportamiento de AxA se mantienen. El constructor compartido transmite el índice de tabulación de DataGrid al control.

Se conservan la escala Saaty, el formato de `comparisons`, la reciprocidad, la validación y la persistencia. Los flujos de creación y evaluación experta y el cálculo de pesos al crear el Issue siguen utilizando las operaciones existentes. No se modificaron los servicios, las bases de datos, el autoguardado ni el catálogo.

## Comprobación visual

En el navegador habitual se comprobó el selector a 1366 × 768 y 390 × 844. En móvil no se produjo desbordamiento horizontal del selector. Se verificaron la apertura con Enter, el foco inicial, la navegación con Tab y el cierre con Escape.

En un borrador de Create Issue se seleccionó 3, se comprobó 1/3 en la celda recíproca y se recargó el borrador para verificar su recuperación. Después se eliminó la comparación, se esperó al autoguardado y se recargó para comprobar ambas celdas vacías. El contenido original del borrador quedó restaurado.

| Resolución | Evidencia |
| --- | --- |
| 1366 × 768 | [Escritorio](evidence/AHP.01.4-desktop.jpg) |
| 390 × 844 | [Móvil](evidence/AHP.01.4-mobile.jpg) |

## Pruebas

- Las pruebas focalizadas de CxC y AHP completaron con 29 pruebas en 3 archivos. Cubren los 17 valores, la reciprocidad, el borrado, la recuperación, el teclado y el modo de solo lectura.
- Las pruebas habituales de AxA completaron con la configuración del repositorio y sin interrupciones. Pasaron 23 pruebas en 4 archivos. La carga de los iconos de MUI prolongó la ejecución.
- ESLint y la compilación de frontend finalizaron correctamente. Vite avisó del tamaño de algunos fragmentos.
- `git diff --check` terminó sin errores.
