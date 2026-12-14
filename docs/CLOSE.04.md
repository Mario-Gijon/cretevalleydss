# CLOSE.04 — Cierre GIS–DSS

## Presentación

- Summary muestra el modo efectivo **Objective values** o **Expert evaluation** en criterios GIS hoja, usando la regla común con Expression domains; categorías GIS organizativas no reciben una etiqueta de celda.
- Los dominios admitidos usan una nota informativa compacta. Los nombres, descripciones, identificadores y datos científicos originales siguen disponibles.
- Se incorpora el ajuste localizado de Expert step móvil: se oculta University en pantallas estrechas y se conserva visible la acción Add. La cabecera móvil deja de repetir el nombre del paso, que ya aparece en el subtítulo.
- `docs/gis-integration-local.md` describe el borrador versionado, el debounce, la sincronización antes de GIS/Issue, el retorno y los límites de despliegue.

## Validación de navegador

- FIX04A autenticado con usuario sintético. Se recuperó el mismo borrador en Expression domain (paso 5/6) y se revisaron los seis pasos en viewports reales de `1920 × 1080`, `1366 × 768` y `390 × 844`.
- Playwright no encontró overflow horizontal del documento en los 18 estados inspeccionados ni errores de página. Durante la navegación entre pasos no se registraron POST, PUT, PATCH ni DELETE.
- En `390 × 844`, la tabla de expertos antes ocultaba la columna Add fuera del ancho visible. Tras el ajuste, la tabla mide 343 px y el botón Add queda visible (x=318–353); University se omite en móvil y se conserva en escritorio.
- El recorrido autenticado abrió GIS con el `dss_draft_id` del borrador; el proyecto sintético y las tres superficies guardadas se listaron y fueron seleccionables. La ficha de GIS confirmó que sus criterios de superficie/perímetro eran evaluables y que los criterios topográficos/solares requerían análisis pendientes.
- No se creó un Issue desde la UI ni se completaron evaluaciones, resolución o la consulta histórica visual en este cierre. Las pruebas HTTP representativas existentes cubrieron publicación, TOPSIS/ARAS y snapshots inmutables (3/3).

## Pruebas y estado técnico

- ESLint focalizado y regresión `createIssueDisplayLabels`: 6/6 aprobadas.
- Build de producción en directorio temporal `/tmp/cretevalley-dss-close04-build`: aprobado. El build estándar en `Frontend/dist` no pudo sustituir assets antiguos por permisos heredados de Docker (`EACCES`); `dist` se dejó intacto.
- `git diff --check`: aprobado.
- GIS: typecheck y build aprobados; regresiones focalizadas en FIX04A: terreno/orientación 2/2, estadísticas zonales 13/13, criterios objetivos 14/14 y preparación GIS–DSS completada.

## Límites de cierre

- El escenario visual es sintético y aislado. Se creó en FIX04A un proyecto con tres superficies; una se renombró y se guardó. No se hicieron análisis topográficos o solares sobre esas superficies, así que el modelo 3D y la selección de criterios solares no pudieron validarse en vivo desde ellas.
- El handoff autenticado abrió el asistente GIS y permitió seleccionar las tres superficies; al final, la pestaña visible volvió a inicio de sesión DSS. Se requiere autenticación manual para retomar la revisión en el navegador.
- FIX04A continúa activo para revisión; no se limpiaron sus servicios ni los datos sintéticos.
- La integración es local de desarrollo. No se certificaron Compose de producción, TLS/proxy inverso, cookies entre dominios públicos ni red universitaria. Los recursos asignados por la Universidad de Jaén siguen sin conocerse.

**Clasificación: preparado para demostración local con límites documentados; no preparado para despliegue.** No se modificaron Issues habituales, publicaciones históricas, credenciales ni datos de producción; no se fusionó a `main` ni se inició CLOSE.05.
