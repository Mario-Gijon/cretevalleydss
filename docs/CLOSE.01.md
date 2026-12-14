# CLOSE.01 — Cierre de borradores y autoguardado DSS

## Resultado

Se corrigió la sincronización del borrador Create Issue sin sustituir el autoguardado ni cambiar el flujo de navegación. El cambio parte del checkpoint DSS `51f5f65fcb8153be9576f85a342850e26724e00f` en `feat/gis-dss-integration`.

## Defectos reproducidos y correcciones

- **Reversión antes del debounce:** al volver de B a A, el indicador podía quedarse en pendiente. Ahora el estado vuelve a guardado y no se envía una petición cuando A ya coincide con lo confirmado.
- **Reversión durante una escritura:** una respuesta tardía para B podía presentarse como estado final aunque la interfaz ya hubiera vuelto a A. Las escrituras ahora se serializan contra el objetivo más reciente; A se guarda después de completar B.
- **Respuesta de escritura perdida:** se conserva y reintenta la misma operación, con la misma versión e identificador idempotente, antes de enviar cambios posteriores.
- **Guardado inmediato mientras hay una petición activa:** GIS, el guardado inmediato y la creación del Issue esperan la cola serializada y sincronizan el último estado solicitado.
- **Descarte con escritura activa o incierta:** el descarte espera la escritura y reconcilia una respuesta perdida mediante el reintento idempotente. Si se pierde la respuesta de borrado, confirma el estado con una lectura antes de considerarlo completado; si el borrador sigue activo, mantiene el error y permite reintentar.
- **Estado del asistente:** la posición se almacena localmente por cuenta y borrador, evitando que el paso de un borrador identificado se aplique a otro. El cambio de paso no genera una escritura al servidor.

El debounce sigue en 1200 ms; las peticiones siguen serializadas, sujetas al control de versión y sincronizadas antes de abrir GIS y crear el Issue.

## Regresiones

Se añadieron pruebas unitarias y de red controlada para A→B→A antes del debounce y durante una petición activa, edición mientras se guarda, sincronización inmediata, agrupación de cambios, navegación entre pasos, conflicto de versión, respuesta perdida tras escritura en servidor y descarte durante o después de una escritura incierta. Las peticiones se registraron en las pruebas MSW; en el escenario de reversión el servidor terminó en A, versión 5, después de escribir B y A secuencialmente.

El test focalizado de `useCreateIssue` superaba los 30 segundos al cargar la implementación completa del registro de vistas de plugins de evaluación, que realiza un `import.meta.glob` eager ajeno a la lógica del hook. El test unitario ahora aísla ese registro mediante un mock; las 19 pruebas del hook terminan en unos 5 segundos. No se aumentó el timeout ni se desactivaron pruebas.

## Validación y límites

- ESLint focalizado: PASS.
- `git diff --check`: PASS.
- Regresiones focalizadas: PASS, 46 pruebas en cuatro archivos.
- Comprobación visual en navegador: el frontend temporal mostró correctamente el acceso, pero no había sesión autenticada para abrir el asistente; la pestaña habitual estaba en blanco, `localhost:15174` rechazó la conexión desde el entorno de shell y el daemon Docker no era accesible por permisos del socket. No se probaron credenciales ni se reiniciaron servicios. El frontend temporal se detuvo al terminar.
- No se ejecutaron suites generales. No se modificó GIS.

El escenario visual con dos pestañas autenticadas, desconexión real y retorno desde GIS queda sin comprobación manual; los casos de concurrencia, pérdida de respuesta y navegación se cubrieron mediante pruebas focalizadas controladas.
