# RELEASE.DSS.GIS.01 — Cierre funcional y experiencia de integración GIS–DSS

## Resultado

**APTO para una demostración de escritorio de los recorridos comprobados.** No es una certificación de producción ni afirma que se hayan validado visualmente todos los estados secundarios.

Checkpoints de entrada en `feat/gis-dss-integration`:

- GIS: `660766a2afbd52eb950a70cdb4e4a2f0c323ca67`
- DSS: `682539a702b246278e0bede25d34e42e90ac1bef`

Checkpoint final del código y validación del hito: DSS `6dfbf57d88e5c07f6e2ec654c0ff64dfe3031b9f`, SHA remoto verificado antes de este apunte documental.

GIS no recibió cambios en este cierre. Sus cambios locales preexistentes en `CartographicLayerPanel.tsx` y `DrawingToolbar.tsx` se dejaron intactos y fuera de cualquier publicación.

## Correcciones confirmadas

- El cliente DSS permite el esquema `objective-comparison-publication-1.1` solo para publicaciones tradicionales sin criterio solar. Los criterios solares siguen requiriendo el esquema 1.3.
- El paso DSS de dominios ya no muestra una falsa alerta de “sin valores GIS” por cada criterio antes de crear el Issue. Presenta una sola nota agrupada sobre la comprobación al crear; conserva los datos parciales y la compatibilidad de rangos disponibles.
- No se modificaron algoritmos, unidades, reglas científicas, persistencia, datos históricos ni contratos de DSS para los Issue publicados.

## Validación

| Comprobación | Resultado |
| --- | --- |
| Integración HTTP FIX04A | PASS, 3/3 escenarios: transferencia, publicación inmutable, elegibilidad, TOPSIS, ARAS y autorización/revocación. Incluye alternativas manuales, proyectos múltiples, geometría derivada, topografía/solar y protección de valores GIS. |
| Regresiones GIS focalizadas | PASS: terreno plano 1/1, hueco de mosaico 1/1, zonal 13/13, criterios objetivos 14/14 y preparación 14/14. |
| DSS cliente de publicación | PASS, 8/8: acepta 1.1 para tradicional y rechaza 1.1 con solar. |
| DSS paso de dominios | PASS, 4/4. ESLint focalizado PASS. |
| Navegador y matriz | PASS: tres áreas sintéticas, siete criterios (incluidos cuatro solares), 21/21 celdas evaluables y concordancia con las fichas GIS. |
| Evaluación final TOPSIS | PASS: Unión derivada 0.74542936 / UI 0.7454; Área 2 0.40968607 / UI 0.4097; Área 1 0.12609610 / UI 0.1261. Se contrastó con cálculo independiente. |
| Issue histórico en GIS | PASS: modo de solo lectura, tres geometrías y snapshots publicados. El Issue conservó Área 1 en 13,38 km² al guardar en el proyecto de trabajo la revisión sintética actualizada a 13,23 km². Se abrió 3D y se regresó a DSS. |
| Build frontend DSS | PASS en `/tmp/cretevalley-dss-gis01-build` (14.265 módulos). Persiste el aviso de chunks >500 kB. No se tocó `Frontend/dist` por su propietario/permisos preexistentes. |
| FIX04A y servicios | PASS: status/verify código 0; diez contenedores E2E arriba. En los stacks habituales, frontends GIS/DSS, GIS OpenAPI, DSS `/api/health`, QWC2, DMS `/health`, Model Forge `/health` y WMS GetCapabilities respondieron HTTP 200; el ping de MongoDB desde el backend DSS fue satisfactorio. |
| Typecheck frontend | No disponible: el `package.json` de DSS no define ese script. |

La evidencia de datos TOPSIS, ARAS y elegibilidad se conserva en `/tmp/cretevalley-fix04a/evidence/`. Se completó la revisión visual real, pero no se archivaron capturas PNG en esta sesión.

## Límites

- La alternativa manual quedó cubierta por el escenario HTTP; no se verificó visualmente que una alternativa manual preexistente sobreviva el ciclo DSS→GIS→DSS.
- La vista histórica visual se comprobó desde un Issue finalizado; las vistas GIS de Issue activo y evaluación no se recorrieron visualmente.
- No se probaron visualmente todos los casos SARAH3 de cobertura parcial/ausente ni todos los fallos temporales de red y sesión.
- No se validaron todos los modelos DSS aparte de TOPSIS y ARAS.

Estos límites no impiden la demostración acotada de los recorridos aprobados, pero deben comunicarse como no comprobados.

## Entorno al cierre

- GIS habitual: <http://localhost:5177/>
- DSS habitual: <http://localhost:5173/dashboard>
- FIX04A GIS: <http://localhost:15177/>
- FIX04A DSS: <http://localhost:15174/dashboard>

Las pilas habituales y FIX04A quedaron levantadas para conservar el escenario sintético. No se ejecutaron `stop` ni `clean`; no se tocaron contenedores de otros proyectos. No se enviaron invitaciones reales, no se modificaron Issues reales, ni se alteraron secretos o volúmenes. No se inició DEMO.03 ni 04D.
