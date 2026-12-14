# CLOSE.03 — Presentación del flujo GIS–DSS

## Cambios

- Las alternativas de GIS muestran un icono de mapa discreto con ayuda contextual. Los nombres y descripciones largos se pueden consultar completos sin ampliar las filas.
- Los criterios GIS muestran el mismo indicador de procedencia. Los cuatro criterios solares usan etiquetas breves en la lista, los dominios y el resumen; sus nombres persistidos e identificadores científicos permanecen intactos.
- El icono de descarte pendiente en `CreateIssueView.jsx` mantiene la semántica de papelera acordada.
- No se modificaron reglas de edición, datos del Issue, unidades ni contratos GIS–DSS.

## Validación

- ESLint focalizado: aprobado.
- Regresión focalizada de etiquetas solares: aprobada.
- `git diff --check`: aprobado.
- Revisión visual del paso Alternatives con un borrador existente: iconos alineados, tooltip visible y nombres legibles. No se editaron ni guardaron datos del borrador.
- No se pudo recorrer el asistente de seis pasos: el borrador abierto solo tenía las etapas posteriores bloqueadas y no había un borrador sintético mixto separado disponible. Se dejó ese borrador intacto.
- Se intentó la vista de 390 × 844, pero la pestaña conservó el mismo encuadre. El diseño móvil queda sin validación visual confirmada.

No se ejecutaron suites generales. Las comprobaciones de modos de evaluación y persistencia de CLOSE.02.1 no se repitieron.
