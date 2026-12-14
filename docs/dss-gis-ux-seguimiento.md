# Seguimiento DSS–GIS UX.2 a UX.12

Referencia de requisitos: especificación UX del 1 de diciembre de 2026, 14 páginas. Ejecutar en orden, validar y publicar cada hito en `feat/gis-dss-integration` antes de seguir.

| Hito | Estado | Entrega |
| --- | --- | --- |
| UX.2 | Publicado, acceso autenticado verificado visualmente | Login, identidad compartida, renovación, retorno y borrador por cuenta |
| UX.3 | Publicado | Propiedad y proyecto obligatorio |
| UX.4 | Publicado, validado en UX.12 | Borrador privado, compartido y versionado |
| UX.5 | Publicado | Selector multiproyecto |
| UX.6 | Publicado, validado en UX.12 | Compatibilidad y cobertura |
| UX.7 | Publicado, validado en UX.12 | Transferencia bidireccional |
| UX.8 | Publicado | Espacio GIS del Issue |
| UX.9 | Publicado | Autorización de creador y expertos |
| UX.10 | Publicado | Gestor de proyectos e Issues |
| UX.11 | Publicado | Herramientas y navegación por contexto |
| UX.12 | Completo | Validación integral, regresiones y cierre |

Punto de partida remoto y local confirmado: DSS `5209d6d9ce09a52ecc1f204bc1007bc95b5fdb39`, GIS `d659fec7fe8ff4d33726b44df24392d1233de4f4`. La modificación ajena de DrawingToolbar.tsx se preserva fuera de los commits. Usar ambos checkouts originales. Mantener servicios, datos y correo según el entorno existente. No fusionar a main ni iniciar 04C.

## UX.2

El GIS descartaba el destino al pedir login y trataba fallos de red como credenciales inválidas. El DSS solo aceptaba el GIS general como retorno. Mantener la cookie compartida, el estado opaco ligado a usuario y el backend DSS como fuente de identidad. En UX.2 se verifica el contexto de traspaso existente; el borrador persistente del servidor corresponde a UX.4.

### Punto de recuperación

- Checkpoint local GIS: `cdfd25e6b134bc177e958e68dc697ce091c2db31`. El checkpoint DSS es el commit que incorpora este documento. Los commits de UX.2 ya estaban publicados. El remoto se verificó en DSS `2d066649` (incluye `f3c9552a`) y GIS `cdfd25e`.
- El retorno permite únicamente el origen GIS configurado, la raíz y los parámetros validados de Issue o de traspaso. El contexto de borrador se verifica con la sesión DSS por API antes de entrar al GIS. Al cambiar de identidad se desmonta el espacio privado y se cancelan solicitudes GIS pendientes.
- El registro sigue en DSS. El retorno tras activación se conserva si se continúa en la misma pestaña, mediante almacenamiento temporal y validación al consumirlo. El enlace de correo abierto en otra pestaña no puede recuperar ese dato.
- El borrador local anterior sin propietario se mantiene en `prevCreateIssueData`. No se lee ni se atribuye automáticamente. Los borradores editados ahora se guardan bajo la cuenta autenticada. Prever recuperación explícita del anterior en UX.4.
- Configurar orígenes HTTPS de forma explícita fuera de desarrollo. El traspaso local anterior sigue sujeto a su bandera de desarrollo. La topología de cookies en un despliegue HTTPS y la activación por correo quedan sin validar aquí.

### Evidencia disponible

| Comprobación | Resultado |
| --- | --- |
| Compilación DSS y GIS | Ambas aprobadas, con avisos de tamaño de bundle |
| Backend DSS, perfil, transporte, traspaso y consulta de Issue | 37 pruebas aprobadas |
| Frontend DSS, destinos y registro | 19 pruebas aprobadas |
| Frontend GIS, renovación, 401/403/404/red, cambio de identidad y bucle | 7 pruebas aprobadas |
| Frontend GIS, API de proyectos y de comparaciones | Ambas suites aprobadas |
| DSS, controlador del asistente | 18 aprobadas y 1 fallida, la expectativa de una carga útil sin IDs de alternativa difiere de la carga real |
| Línea base DSS extraída con git archive | Fallos reproducidos en `gisAlternativeImport.test.js`, `finishedIssueShellResponsive.test.js` y el caso de creación de `useCreateIssue.test.jsx` |
| Servicios locales | DSS 5173/5000 y GIS 5177/7200 responden, QGIS 8085 responde, modelos 7000/7100 activos, PostGIS saludable y MongoDB activo |
| Navegador | El navegador integrado abrió el GIS desde el menú de DSS con la sesión compartida y mostró el selector autenticado sin otro login. Se conservó la sesión existente. El login desde sesión ausente, el registro, el retorno a borrador/Issue, la expiración y el logout todavía dependen de la evidencia automatizada disponible |

### Reanudación

Continuar con UX.3 desde los checkouts originales. Mantener el cambio ajeno de DrawingToolbar.tsx fuera del índice. Registrar en UX.12 las comprobaciones visuales de identidad aún pendientes.

## UX.3

GIS `2720b74` verificado en `origin/feat/gis-dss-integration`. El selector inicial exige elegir proyecto y no restaura el último. La cabecera muestra el espacio activo y el menú de usuario vuelve a abrir el gestor. El cambio de mapa conserva la protección de guardado y exige terminar o cancelar trazados en curso. Las rutas por proyecto comprueban propietario también para recursos secundarios, y la administración puede consultar recursos legacy sin propietario. Los proyectos nuevos conservan la asignación desde sesión. Una asignación legacy requiere una intervención administrativa explícita en almacenamiento, sin migración en este hito.

Los trabajos de análisis nuevos se aíslan por cuenta y, cuando proceden de una geometría guardada, siguen requiriendo acceso al proyecto. Los modelos de un Issue se solicitan por la ruta del Issue y la alternativa, autorizada por DSS en cada petición. El servidor conserva los análisis históricos y las publicaciones existentes. Los manifiestos de trabajos transitorios anteriores sin propietario solo se recuperan por sus referencias persistentes autorizadas.

- Navegador integrado: selector al recargar, Escape mantiene el selector, apertura del proyecto QA existente, nombre en cabecera, herramientas tras abrir y gestor accesible desde cuenta. No se modificaron proyectos ni se usó una segunda cuenta real.
- GIS: compilación completa y suites de proyectos, comparaciones, análisis persistentes y sesión aprobadas. Backend: 68 aprobadas y 21 omitidas. Las omitidas requieren una API con PostGIS desechable y no apuntaron a la base de trabajo. Los casos con dos identidades y legacy se verificaron con fixtures sin persistencia.
- El backend GIS se reconstruyó y arrancó sobre los volúmenes existentes. Se preservó el cambio ajeno de `DrawingToolbar.tsx`.

Siguiente hito: UX.4, entidad de borrador en MongoDB y consumo de la versión final usando la transacción existente de creación.

## UX.4

GIS `dc817f9` verificado en remoto. DSS persiste un borrador activo por propietario en MongoDB, con UUID, versión y estado. DSS escribe el asistente por el transporte autenticado existente. GIS usa su cookie, origen permitido y API DSS para la selección provisional. El borrador local atribuible se migra si no hay borrador remoto y se retira de la caché tras confirmación. La clave sin propietario se conserva. Abrir la pantalla vacía no crea un registro en servidor hasta la primera edición.

Cada guardado exige versión y un identificador de operación reutilizable ante fallo de red. El asistente informa del error o conflicto, espera al guardar antes de salir hacia GIS y ofrece descarte explícito. La creación consume la carga de la versión guardada dentro de la transacción existente de Issues. Un reintento devuelve el Issue ya confirmado sin repetir invitaciones. Los endpoints antiguos mantienen su contrato.

- Backend DSS: 15 aprobadas para borradores, traspaso y transacciones, con réplica MongoDB desechable y dos usuarios sintéticos. Se verificaron persistencia compartida, origen, aislamiento, versiones, reintento, descarte, rollback y reenvío de creación.
- Frontend DSS: 2 pruebas específicas de guardado aprobadas. En las suites de retorno y asistente, 37 aprobadas y 1 fallo de línea base conocido de `useCreateIssue.test.jsx`. Ambos frontends compilaron. Las 7 pruebas de sesión GIS pasaron.
- Navegador integrado: DSS abre el asistente desde Create con la sesión existente. La edición visual de geometrías en el mismo borrador depende del selector de UX.5. Probar ida y vuelta y una creación final con fixtures aislados en UX.12.

Siguiente hito: UX.5, explorar proyectos y mantener selección, revisiones y paso en el borrador compartido.

## UX.5

GIS `441d500` verificado en remoto. El selector se abre desde el gestor obligatorio o la cuenta GIS, sin requerir mapa activo. Usa carpetas con carga bajo demanda, búsqueda, identificación por proyecto y geometría, y selección ordenada con versión. «Ver proyecto» usa el visor normal y sus protecciones de cambio. Reabrir carga la selección confirmada de MongoDB. Un elemento cambiado exige aceptar la versión actual y uno inaccesible o eliminado debe retirarse antes de continuar.

- Navegador integrado: apertura desde el selector obligatorio, listado de proyectos, expansión y carga de dos geometrías QA, y «Ver proyecto» abre su visor con herramientas. Se evitó editar borradores o geometrías de la cuenta en el entorno de trabajo.
- Build GIS y prueba de identidades homónimas, orden y versiones aprobados. UX.4 cubre persistencia y conflicto con una réplica desechable. La selección multiproyecto escrita y reabierta en navegador queda para UX.12.
- El resumen de UX.5 permite reabrir el borrador en DSS. UX.6 añade el paso de criterios y UX.7 obtiene publicaciones y transfiere fuentes verificadas.

Continuar por UX.6 desde el catálogo de criterios implementados y los análisis persistentes.

## UX.6

GIS `55836a4` verificado en remoto. El catálogo del backend publica el tipo de geometría admitido para cada criterio vigente. El diálogo añade el paso de criterios, agrupa hojas, distingue incompatibilidad y ausencia, y muestra recuentos y matriz en el resumen. El backend comprueba propietarios, geometrías, versión y catálogo antes de calcular con las mismas métricas y análisis de Comparaciones. El catálogo actual admite métricas de área y análisis zonales. Punto y línea se conservan como alternativas y no reciben métricas sin implementación. La transferencia y la adaptación al modelo DSS se completan en UX.7.

- GIS backend: 70 pruebas aprobadas y 21 omitidas por requerir PostGIS desechable. Se verificaron dos proyectos, punto incompatible, superficie real en hectáreas, elevación ausente como valor nulo, recurso ajeno y versión cambiada.
- Build GIS y suites de catálogo y comparaciones aprobados. Se reconstruyó solamente el backend GIS, conservando datos y volúmenes.
- Para llegar a criterios en el navegador es necesario persistir una selección. La matriz sobre una cuenta de prueba aislada queda para UX.12. La validación no hizo escrituras de prueba contra el borrador de trabajo.

Continuar por UX.7 con publicación inmutable, transferencia segura y conservación de manuales.

## UX.7

GIS `a31dc15` verificado en remoto. Desde DSS se confirma el guardado y se abre GIS con el ID del borrador validado por sesión. La entrada GIS usa el borrador activo si existe y aplica TOPSIS solo al iniciar uno nuevo si está disponible. El resumen genera desde datos verificados por backend y retorna al mismo asistente. Añadir y reemplazar solo afectan a las fuentes GIS generadas, preservando el modelo y los elementos manuales. Las hojas generadas son planas y editables en DSS, con tipo inicial Beneficio, igual que el control existente.

Las publicaciones por proyecto se escriben juntas en PostGIS con IDs deterministas para el mismo borrador, versión y contenido. Permanecen fuera del gestor de Comparaciones. El borrador aplica los resultados con una única actualización versionada en MongoDB. Un conflicto posterior a publicar puede dejar publicaciones inmutables de esa versión sin referencia, sin alterar el borrador. El mismo reintento reutiliza las publicaciones. No se crea un Issue ni se envían invitaciones al transferir. Los valores finales se verifican contra las publicaciones autorizadas, con equivalencia semántica entre proyectos.

- DSS: 20 pruebas de borradores, fusión, referencias GIS y traspaso aprobadas. GIS: 72 aprobadas y 21 omitidas por requerir PostGIS desechable. Ambos frontends compilaron. Se verificaron idempotencia, restricciones de servicio, orden multiproyecto, nombres homónimos, modelo de criterio único y preservación de manuales.
- Navegador: un borrador inexistente llega a la salida segura con acceso a GIS general. La transferencia autenticada completa y la creación final no se ejecutaron contra los datos de trabajo. Se conservan para UX.12.

Continuar por UX.8 con la vista virtual estrictamente geográfica y la procedencia verificada al finalizar.

## UX.8

GIS `8fcc2bc` verificado en remoto. Al finalizar, DSS conserva por alternativa el ID definitivo, la publicación, el proyecto, el tipo, la revisión y la huella de la geometría cuando están disponibles. Los valores conservan origen, estado, unidad y procedencia del análisis. La vista GIS resuelve solo las geometrías seleccionadas desde publicaciones append-only, verifica las referencias y omite alternativas manuales y descartadas. Las referencias históricas sin metadatos nuevos siguen accesibles. Se restauró el contrato de normalización de alternativas manuales en DSS.

- Navegador integrado: un Issue QA histórico pasó de 4 alternativas en DSS a 2 geográficas en la consulta GIS. Se verificaron la tabla con valores y unidades, los detalles publicados y la ausencia de herramientas de edición.
- DSS: 16 pruebas aprobadas de normalización, contexto y fuentes. GIS: 73 aprobadas y 21 omitidas. Las pruebas confirman que el visor no consulta geometrías editables, detecta referencias incongruentes, filtra manuales y no impone un límite fijo de 100 alternativas. Compilación GIS aprobada.
- La modificación o eliminación real de un proyecto de origen debe probarse con PostGIS desechable. El origen QA existente se conservó.

Continuar por UX.9, autorización vigente y revocación en las operaciones de consulta.

## UX.9

GIS `21ddee2` verificado en remoto. Cada lectura geográfica protegida consulta el permiso vigente del DSS para el propietario o experto aceptado, incluidos detalles, estadísticas y modelo 3D. Las respuestas privadas evitan caché y el visor revalida al recuperar el foco. Si se rechaza el acceso, se retiran geometrías, valores, detalles y modelo de la interfaz. Las publicaciones completas se consultan por autor (o administración legacy sin propietario). Se retiró el acceso directo por concesiones estáticas, sin borrar concesiones históricas almacenadas. El acceso de expertos pasa por las alternativas definitivas del Issue.

- DSS: 18 pruebas aprobadas de propietario, experto aceptado, invitación pendiente o rechazada, usuario ajeno, revocación y ocultación. GIS: 73 aprobadas y 21 omitidas. Compilación GIS aprobada.
- Navegador: la cuenta creadora conserva el Issue geográfico QA y un Issue inexistente muestra error sin alternativas ni detalles. Faltó una segunda cuenta real autorizada para observar una revocación en dos pestañas. Las pruebas usaron fixtures.

Continuar por UX.10 con el catálogo DSS de Issues geográficos autorizados.

## UX.10

GIS `72937a9` verificado en remoto. El gestor unifica Mis proyectos y Mis Issues. El listado privado procede de DSS y muestra nombre, rol, estado y número de alternativas geográficas. Incluye búsqueda literal, paginación y estados de carga, vacío y error. Se omiten Issues ajenos, invitaciones pendientes o rechazadas, Issues ocultos y alternativas solo manuales. Abrir un Issue desde un proyecto activa la protección de cambios pendientes.

- Navegador integrado: selector inicial, cambio a Mis Issues, búsqueda de un Issue finalizado y apertura directa de su consulta con dos alternativas geográficas y rol de creador.
- DSS: 12 pruebas aprobadas de catálogo y autorización, con fixtures en MongoDB desechable. Se comprobó que la revocación retira el Issue del catálogo. Compilación GIS aprobada.

Continuar por UX.11 con herramientas de consulta, navegación contextual y simplificación de los detalles.

## UX.11

GIS `c6a2a6a` verificado en remoto. En consulta de Issue se reutilizan las interacciones de medición temporal sin conectar dibujo, selección editable o modificación. En proyecto siguen disponibles las herramientas completas. El contexto activo aparece en cabecera, el menú permite salir al gestor o DSS y los datos del Issue se comparan en una tabla plegable. Los detalles ordinarios esconden IDs y revisiones. La procedencia y la ayuda breve se consultan mediante iconos con foco, puntero y tacto.

- Navegador integrado: un Issue finalizado mostró exploración, distancia y superficie, sin controles de dibujo o edición. Medición de 3,02 km completada y borrada de la capa temporal. Se abrió la ayuda y se comprobó la carga del visor 3D y el retorno a 2D.
- Build GIS aprobado. `DrawingToolbar.tsx` ajeno continúa fuera de los commits. Verificar responsive, temas y pruebas integrales en UX.12.

Siguiente paso: UX.12 con servicios de prueba aislados cuando hagan falta escrituras.

## UX.12

GIS `801355c7db9d4b8b1a59f162a88c5b05f03aa80c` verificado en `origin/feat/gis-dss-integration`. El commit que incorpora esta sección cierra UX.12 en DSS.

Las comprobaciones de esta sección completan las pendientes de UX.2 a UX.11. Se usaron cuentas y geometrías sintéticas en MongoDB y PostGIS desechables con la aplicación real. Los servicios habituales conservaron sus datos y sesiones. Para las pruebas de relieve, se preparó el entorno GIS temporal con el DEM público de Copernicus y la capa pública Natural Earth 1:10m de tierras emergidas.

- DSS conserva el formato de creación directa anterior y devuelve el ID del Issue en la finalización versionada. La creación no repite invitaciones ni Issues tras un reenvío. La opción de desactivar correos se aplica también fuera de desarrollo. Las rutas de sesión, traspaso y borradores respetan los límites entre rutas, controladores y dominio.
- DSS conserva procedencia y proyecto al reabrir el borrador, y la adaptación de dominios consulta el registro de Decision Plugins. El diálogo finalizado usa el nombre del Issue para su etiqueta accesible. Se corrigieron las pruebas de regresión de alternativas manuales y GIS, fechas, límites de módulos, enrutador y cabecera adaptable.
- GIS permite descartar el borrador activo e iniciar otro desde su entrada independiente mediante confirmación explícita. Si la selección de la versión sigue generada, el resumen puede reabrir el asistente sin volver a publicarla. En móvil el resumen y la matriz usan el espacio necesario y conservan las acciones visibles. Se hicieron visibles los bloqueos al salir mientras hay escrituras pendientes. Se amplió la prueba de destinos codificados.

| Comprobación | Evidencia |
| --- | --- |
| Identidad y retorno | Navegador integrado con acceso directo, registro visible con destino conservado, cambio de cuenta, cierre de sesión y regreso al borrador tras acceder. Pruebas de renovación y expiración, rechazo de variantes codificadas, red y prevención de bucles. |
| Propiedad y contexto | Gestor obligatorio, recursos secundarios, aislamiento por proyecto, autor de publicaciones y rol administrativo legacy. Las APIs rechazan referencias privadas de otro usuario. |
| Borradores y selector | Recuperación de selección, paso, orden y criterios al volver del mapa y tras nueva sesión. Dos proyectos con geometrías homónimas. Confirmación de reemplazo y cancelación comprobadas en navegador. Conflicto, recuperación de escritura, descarte, transacción y versión exacta por API. |
| Criterios, modelos y transferencia | Navegador con desactivación de Superficie al mezclar punto y área y resumen con unidades y ausencia explícita. Pruebas para modelos de criterio único y plano, conservación de manuales y generación aun sin criterios GIS. En HTTP real, una revisión antigua devuelve `412` y la selección actualizada se genera correctamente. |
| Creación e histórico | DSS → GIS → DSS y GIS → DSS comprobados. Cero Issues e invitaciones antes de finalizar. Los reenvíos entregan el mismo Issue con una invitación registrada. Se rechazó editar el Issue mediante GIS, y el visor siguió devolviendo el mismo contenido tras renombrar o borrar los orígenes. |
| Expertos y seguridad | Propietario y experto aceptado consultan la instantánea. Pendiente, rechazado, ajeno y revocado pierden acceso según el caso. La prueba HTTP verifica rechazo tras revocar, incluida la petición del modelo 3D. El experto no accede a la publicación completa por ID. |
| Interfaz e histórico | Gestor Mis proyectos / Mis Issues, búsqueda, contexto activo, teclado, tooltips, temas, resumen y matriz a 390 × 844. Un Issue histórico mantuvo dos alternativas GIS de cuatro alternativas DSS. Medición temporal, retirada de la medición, visor 3D y vuelta a 2D comprobados. |

La suite completa GIS ejecutó 94 pruebas con la API autenticada, el esquema PostGIS y el relieve real. Las 94 pasaron. También pasaron los ocho comandos de pruebas de frontend GIS, con 56 casos de malla y siete de sesión. Las compilaciones de ambos frontends pasaron. El backend DSS pasó 1 094 pruebas en la suite general y omitió la prueba HTTP aislada por configuración. Esa prueba pasó de forma separada con ambos servicios y sus bases desechables. La suite general del frontend DSS pasó 1 061 pruebas en 151 archivos. Las 146 pruebas enfocadas de frontend DSS también pasaron.

La última ejecución de Playwright pasó 8 de 8 recorridos sobre la compilación DSS y el backend aislado. Incluyó autenticación, creación, invitación, permisos, evaluaciones, pesos y resolución con Borda y 2-tupla. La primera ejecución descubrió expectativas obsoletas de la vista finalizada y una interacción inestable con el menú de notificaciones. Se actualizó la cobertura para usar el nombre accesible, los rótulos vigentes y la activación del menú mediante teclado. Tras el ajuste del nombre accesible, las 18 pruebas enfocadas del diálogo finalizado y la compilación volvieron a pasar.

La entrega conserva los puertos DSS 5173/5000, GIS 5177/7200, QGIS 8085 y modelos 7000/7100. La base de trabajo no se empleó para operaciones destructivas. `DrawingToolbar.tsx` sigue como cambio local ajeno. Las pruebas de cuenta múltiple y revocación se hicieron con fixtures y sin una segunda cuenta real autorizada. El recorrido visual de registro se detuvo antes de enviar el correo. La activación por correo y la topología de cookies en HTTPS de producción quedan fuera de la evidencia local. Los tamaños de algunos paquetes siguen generando avisos de compilación.

### Reproducir la validación

- DSS ejecuta las suites generales con `npm --prefix Backend test` y `npm --prefix Frontend test -- --maxWorkers=4`. El stack `docker-compose.e2e.yml` usa puertos 5174/5001 y aloja sus propios datos de prueba. `Frontend/e2e/README.md` documenta los fixtures y el comando de Playwright.
- Para `Backend/tests/dssGisWorkflow.integration.test.js`, inicia un backend GIS de loopback sobre PostGIS desechable y apunta su callback al puerto temporal `UX12_DISPOSABLE_DSS_PORT`. Configura `UX12_DISPOSABLE_GIS_URL` y `GIS_SERVICE_URL` con la URL GIS desechable, los secretos y el origen de prueba coherentes en ambos servicios, `GIS_INTEGRATION_ENABLED=true` y `DISABLE_OUTBOUND_EMAILS=true`. Ejecuta `npm --prefix Backend test -- tests/dssGisWorkflow.integration.test.js`. La prueba inicia DSS con una réplica MongoDB en memoria.
- GIS documenta en `docs/manual-desarrollo.md` la base de prueba, el origen de la API temporal, los fixtures firmados y los requisitos de relieve. `Frontend/package.json` contiene los comandos de sesión, persistencia, criterios, comparaciones y terreno.

El trabajo termina en UX.12. Para recuperar el estado, compara `HEAD` de ambos repositorios con `git ls-remote origin refs/heads/feat/gis-dss-integration` y vuelve a ejecutar solo la comprobación que corresponda sobre servicios desechables.

## UX.12.1 — Revisión final de generación GIS–DSS

Revisada la ruta append desde la publicación de GIS hasta la verificación de fuentes al crear el Issue. La alternativa conservaba solo el ID de su primera publicación, mientras que los criterios ampliaban su ámbito a publicaciones posteriores. Al añadir criterios a geometrías ya importadas, la verificación podía buscar la celda en una publicación distinta y marcarla `missing_source`. Ampliar el ámbito de un criterio existente también podía cambiar silenciosamente sus valores a los de un análisis publicado más tarde.

- DSS conserva una lista ordenada de publicaciones inmutables por alternativa y criterio. Append añade referencias solo cuando una geometría nueva necesita cobertura para un criterio existente, o cuando un criterio nuevo necesita valores para alternativas conservadas. Al resolver cada celda, DSS busca primero la publicación previa que contiene la geometría y que pertenece al ámbito del criterio. Los valores antiguos quedan ligados a su snapshot; `replace` asocia las alternativas gestionadas a la publicación actual de forma explícita.
- Las referencias de publicaciones pasan por la normalización y el payload final de Create Issue. Se conservan etiquetas, IDs y criterios manuales; un criterio GIS manual con el mismo ID se reutiliza sin generar un duplicado. Se limita cada lista de referencias a 200 para respetar el contrato de entrada existente.
- Cuando el modelo seleccionado es multicriterio, usa ponderación de criterios y no es TOPSIS, los criterios GIS se agrupan por la categoría publicada en nodos padres con criterios hoja. TOPSIS y modelos que no usan ponderación conservan criterios planos. Se mantiene la forma de árbol que ya procesa DSS y sus Decision Plugins, sin cambiar esos plugins. Si la estructura manual existente no admite una ponderación válida en padres, la generación deja los criterios planos.

| Comprobación | Resultado |
| --- | --- |
| Append y publicación inmutable | Prueba de regresión con cinco geometrías de dos proyectos, incluidas varias geometrías del mismo proyecto, reimportación y criterios nuevos. Verifica valores antiguos preservados, celdas GIS disponibles y publicación actual solo para criterios nuevos. |
| Actualización de análisis | Prueba de append repetido conserva la publicación y valores previos. La prueba de replace verifica que se seleccionen las publicaciones actualizadas. |
| Criterios jerárquicos | Prueba por categorías para modelo ponderado y multicriterio; casos planos para TOPSIS y modelo sin ponderación. Se preservan criterios y alternativas manuales. |
| DSS backend | Suite completa: 1 100 pruebas aprobadas; 1 omitida, correspondiente al flujo HTTP que requiere `UX12_DISPOSABLE_GIS_URL`, `UX12_DISPOSABLE_DSS_PORT` y servicios desechables. No se conectó a las bases activas para generar datos. |
| DSS frontend | 14 pruebas enfocadas aprobadas para el payload, incluida la lista de publicaciones de cada alternativa. Build de producción aprobado; permanece el aviso existente de paquetes mayores a 500 kB. |
| Navegador | DSS y GIS permanecieron abiertos y accesibles. Se inspeccionó la consulta GIS de solo lectura existente; no se ejecutó una transferencia visual contra el borrador o las publicaciones de trabajo. |

UX.12.1 queda implementado y validado con pruebas aisladas. Seguir en `feat/gis-dss-integration`; no fusionar a `main` ni iniciar 04C.

## UX.12.2 — Unificación cartográfica (completado)

Implementación publicada sobre la rama `feat/gis-dss-integration`: GIS `04a6832`, PNOA `73748d7` y regresión de cobertura `25feaf7`; DSS conserva el guardado append `201fd313`. La actualización previa de seguimiento es `fb4834ca`. Se preserva sin incluir el cambio local preexistente de `Frontend/src/components/DrawingToolbar.tsx`; no se hicieron escrituras en las bases o volúmenes de trabajo.

- 12.2A: Natural Earth usa solicitudes y texturas transparentes por capa, separadas del mapa base. Se añadió panel cartográfico reutilizable al visor aislado para satélite, NASA e información geográfica, con visibilidad, estado, opacidad y orden por capa. El 1 dic 2026 también se trasladaron elevación, sombreado, pendientes y orientación al mismo panel, preservando la disponibilidad reportada por el modelo; el cálculo y la geometría del terreno no cambian.
- 12.2B: curvas globales generadas bajo demanda por teselas visibles desde el DEM Terrarium compartido por 2D/3D, con cota de teselas, concurrencia acotada, abortado y caché. La extracción de marching squares evalúa solo las cotas atravesadas por cada celda, evitando recorrer la tesela completa para cada nivel. Las curvas se dibujan como GeoJSON sobre la superficie de MapLibre en 3D y como vectoriales en OpenLayers 2D; opacidad, maestras, etiquetas, color, grosor, orden, intervalo y resolución se conservan entre vistas. No se simulan cotas en píxeles sin datos.
- 12.2C: el append de DSS verifica revisión y huella geométrica de cada alternativa frente a su publicación inmutable; cambios no reemplazados devuelven conflicto explícito y la resolución de celdas no mezcla análisis de huellas distintas. Las regresiones focalizadas DSS pasan: 12 pruebas.
- Validación ejecutada durante la recuperación: GIS `npm run typecheck` aprobado, `npm run build` aprobado (aviso de paquetes grandes ya conocido), `npm run test:global-terrain-contours` aprobado; DSS `npm test -- --run tests/issueDraftGeneration.test.js` aprobó 12 pruebas.
- La prueba Python `tests.test_issue_preparation` no pudo importar porque el intérprete activo carece de `fastapi`. No se instalaron dependencias. La shell aislada no alcanza los servicios locales, pero el navegador integrado sí pudo cargar GIS por `localhost:5177`.
- QA visual GIS: proyecto sintético `Test`, solo lectura. En 2D se activaron y comprobaron las curvas al 70 % y resolución DEM z7; se verificaron apagado/encendido y la vista 3D. En 3D se reprodujo estado `Desactivadas` con el control encendido: el callback del mapa 2D inactivo sobrescribía el estado del mapa 3D. Los callbacks ahora se filtran por modo activo; tras compilar en caliente, las curvas aparecieron sobre el relieve y el panel indicó `Disponible · 50 m · DEM z7`. Opacidad y centro se restauraron a sus valores originales y a Creta al terminar.
- QA PNOA: en la vista 2D se centró temporalmente el mapa en Madrid y se seleccionó PNOA. Se observó la ortofoto y la atribución `PNOA Máxima Actualidad · CC BY 4.0 scne.es`; el panel identificó PNOA como fuente visible con estado `Disponible`. Se restauró modo automático, satélite desactivado y el centro inicial. El servicio oficial intercala Sentinel-2 a escalas pequeñas y ortofoto PNOA al acercar. El intercambio de fuente ahora acepta teselas válidas aunque haya errores en otras; reporta cobertura parcial en lugar de ocultar toda la fuente. Falta observar explícitamente una zona con teselas fallidas para verificar el estado parcial.
- Corrección adicional PNOA (`73748d7`): se reprodujeron teselas blancas al elegir PNOA fuera de España y se cambió la resolución para volver a Sentinel global fuera de la cobertura PNOA. El regreso a la zona española vuelve a PNOA. `npm run test:high-resolution-imagery` pasa; visualmente se comprobó en la aplicación PNOA en Madrid y el respaldo Sentinel en Creta. La preferencia volvió a automática con la capa apagada.
- Se centralizó el estado de teselas satelitales en una función usada por OpenLayers 2D y MapLibre 3D. La regresión focalizada verifica cobertura completa, parcial y fallida; sigue faltando observar una respuesta parcial real del servicio durante QA visual.
- Validación de regresión actualizada: `npm run test:terrain-model` pasa 56 verificaciones; `npm run test:global-terrain-contours` pasa; `npm run typecheck` y `npm run build` pasan. `Backend/tests/test_issue_preparation.py` pasa 5 pruebas en un proceso aislado que sustituye solo el import de `app.main` por constantes, ya que el host no tiene las dependencias nativas `osgeo` y `numpy`; esa prueba no ejecuta raster/GDAL.
- QA visual adicional: la vista global GIS conserva el aspecto en los temas claro y oscuro; se restauró oscuro. DSS y GIS están abiertas. El área guardada `Área 2` del proyecto sintético `Test` no tiene análisis asociado, por lo que `Ver terreno en 3D` está deshabilitado. La lectura del historial confirmó que no hay análisis guardado para su revisión. No se inició un análisis porque escribiría en la base activa.
- La base PostGIS identificada como `cretevalleygis_hito03b5b1_test` está vacía y sin conexiones activas; no hay servicio de pruebas desechable ya levantado. No se abrió ni modificó otra base. El navegador integrado no permitió cambiar el ancho del viewport para una prueba visual móvil; las reglas CSS compactas a 520 px sí están definidas, pero no se afirman como validadas visualmente.

UX.12.2 queda implementado, probado y publicado en `feat/gis-dss-integration`. Los requisitos con QA visual no disponible se comprobaron con pruebas focalizadas y revisión de implementación, conforme a la instrucción de preservar la base de trabajo:

- El visor aislado no se pudo abrir sobre un análisis real: `Test / Área 2` no tiene análisis guardado y «Ver terreno en 3D» está deshabilitado. La suite `test:terrain-model` valida 56 casos de malla, recorte, NoData, datos temáticos y curvas del modelo. No se generó un análisis en la base activa ni se pobló la base de pruebas vacía.
- La interfaz compacta responsive se comprobó en sus reglas CSS para 520 px; el navegador integrado no permitió emular ese ancho, por lo que la captura móvil queda sin verificar visualmente. Temas claro y oscuro sí se observaron en la vista 2D.
- La cobertura PNOA mixta se representa mediante la misma lógica de estado probada como disponible, parcial y error en el script `test:high-resolution-imagery`; no se forzó un fallo del servicio real. La ortofoto PNOA en zona española y el fallback Sentinel fuera de cobertura sí se observaron en el navegador.
- La ejecución directa de `tests.test_issue_preparation` necesita `osgeo`/`numpy` nativos, ausentes en el host. Las cinco pruebas focalizadas pasaron con un stub de importación limitado al proceso; no se atribuye a esa ejecución cobertura de GDAL/raster.

El build GIS mantiene el aviso de chunks >500 kB. No fusionar a `main` ni iniciar 04C. No se modificaron bases ni volúmenes de trabajo y `DrawingToolbar.tsx` sigue preservado fuera de los commits.

## UX.12.2.1 — Consolidación del panel aislado (completado)

GIS `bc64634` publicado en `feat/gis-dss-integration`. El visor aislado comparte las secciones `MAPAS BASE`, `CAPAS VISUALES`, `INFORMACIÓN GEOGRÁFICA` y `CAPAS ACTIVAS`. Natural, elevación, sombreado, pendientes y orientación aparecen como representaciones base exclusivas del modelo; el terreno no admite componerlas como capas transparentes independientes sin cambiar su representación. Las curvas del modelo entran en Información geográfica y Capas activas, con visibilidad, intervalo, maestras, opacidad y orden compartido. Los límites de la alternativa y la malla triangular permanecen en `MODELO 3D`.

`removeTextureLayer` solicita un fotograma de Three.js en el mismo ciclo de eliminación. Se cubren fuentes sin cobertura, solicitudes pendientes duplicadas y carreras al ocultar y volver a mostrar una capa; si la opacidad cambia durante una solicitud, el material nuevo usa el valor más reciente. La comprobación visual apagó Satélite sin mover la cámara y observó la retirada inmediata de la textura; los cambios rápidos terminaron con la capa oculta sin que una respuesta tardía la reactivara.

Las curvas globales incluyen celdas compartidas con las teselas este y sur cuando ambas teselas están visibles. Las pruebas verifican las coordenadas coincidentes en los bordes. Un presupuesto común de 120.000 cruces estimados adapta la equidistancia para la vista completa y comunica el intervalo efectivo. **Corrección de medición (UX.12.2.2):** el script anterior solo generaba una geometría y luego estimaba el trabajo de 36 referencias al mismo DEM; por ello, la cifra de 103.608 cruces estimados no respaldaba la afirmación de 103.608 segmentos generados en 0,66 s. La medición reproducible completa y sus cifras sustitutas figuran abajo. La caché LRU queda limitada a 32 entradas y 360.000 segmentos.

- Regresiones: `npm run test:global-terrain-contours` aprobada; cubre teselas contiguas al este y al sur, ajuste de intervalo en montaña y presupuesto para 36 teselas. `npm run test:terrain-model` aprobó 56 comprobaciones. `npm run test:high-resolution-imagery` aprobada.
- GIS: `npm run typecheck` y `npm run build` aprobados. Persiste el aviso de bundles mayores de 500 kB.
- QA visual de solo lectura: Issue finalizado `Hito 03C.3 GIS TOPSIS completo 20261130`, alternativa `Jaén Oeste (prueba 03C.3)`, con 15.488 muestras válidas del DEM Copernicus GLO-30 y geometría recortada. Se observaron los cinco temas base y los ajustes de curvas. La interfaz advierte que la elevación es actual y no constituye evidencia topográfica histórica del Issue; se preservaron las publicaciones y se restauraron las preferencias visuales tras la prueba.
- DSS y GIS quedan abiertos en el navegador integrado. El cambio local ajeno de `Frontend/src/components/DrawingToolbar.tsx` no se incluyó en el commit. No hubo escrituras en datos de trabajo, publicaciones, bases de datos ni volúmenes.

UX.12.2.1 queda implementado, probado y publicado. Continuar en `feat/gis-dss-integration`; no fusionar a `main` ni iniciar 04C.

## UX.12.2.2 — Benchmark y caché de curvas (completado)

Corrección GIS sobre `feat/gis-dss-integration`. El benchmark de `Frontend/scripts/test-global-terrain-contours.mjs` construye 36 arrays DEM independientes en una cuadrícula 6×6. Una función determinista de elevación usa coordenadas globales de píxel para mantener muestras continuas entre teselas. Se elige una sola equidistancia a partir del trabajo de las 36 teselas y sus celdas compartidas; luego se genera y mide cada colección GeoJSON real con vecinos este, sur y sureste. La prueba cuenta los segmentos desde las líneas generadas, de forma separada del estimador de presupuesto.

Resultado de la ejecución final de regresión:

| Métrica | Resultado |
| --- | ---: |
| Intervalo solicitado / efectivo común | 5 m / 500 m |
| Cruces de nivel estimados para control del presupuesto | 111.332 / 120.000 |
| Segmentos de geometría generados realmente (36 teselas) | 111.331 |
| Tiempo de generación de las 36 geometrías | 331 ms |
| Tiempo de firma determinista de los 36 DEM | 13 ms |

Los tiempos son una medición local, no un umbral de rendimiento. La lectura anterior de 103.608 cruces del script no correspondía a 103.608 segmentos ni a una generación de 36 geometrías; queda sustituida por estas mediciones.

La caché anterior solo distinguía si había arrays vecinos. Ahora la clave incorpora una firma determinista de validez y elevación de todas las muestras propias y de las muestras de borde realmente usadas: columna oeste de la tesela este, fila norte de la tesela sur y esquina noroeste de la tesela sureste. Una muestra inválida se firma como tal, sin depender de un array no vacío. `stats.failedRequests` en la tesela propia o cualquiera de sus vecinos impide leer o escribir la geometría en caché mientras los datos estén incompletos; al recuperarse una solicitud, cambian la clave y la geometría se recalcula. El cálculo de firmas recorre cada DEM una vez por lote y reutiliza su resultado para las teselas vecinas. La LRU sigue limitada a 32 entradas y 360.000 segmentos, y omite una colección individual que por sí sola excedería el límite.

Las regresiones reproducen vecino este y sur fallido y recuperado, continuidad en ambos bordes, cambios de elevación con validez conservada, cambios de validez y de elevaciones propias, rechazo de resultados asociados a solicitudes fallidas, orden LRU y límites de entradas y segmentos. El benchmark también verifica continuidad de los datos sintéticos en 6×6, una equidistancia común, el presupuesto que incluye celdas compartidas y que se generaron las 36 colecciones.

| Comprobación GIS | Resultado |
| --- | --- |
| `npm run test:global-terrain-contours` | Aprobada. 36 DEM: 111.332 cruces estimados, 111.331 segmentos, intervalo común 500 m, 331 ms de generación y 13 ms para firmas. |
| `npm run test:terrain-model` | Aprobada: 56 comprobaciones; la prueba de curvas del modelo generó 3.364 segmentos en 120 ms. |
| `npm run test:high-resolution-imagery` | Aprobada. |
| `npm run typecheck` | Aprobada. |
| `npm run build` | Aprobada; continúa el aviso ya conocido de chunks JavaScript mayores de 500 kB. |

### Docker Compose

Ambos proyectos permanecen activos. DSS `http://localhost:5173` respondió 200; `/api/health`, DecisionModelsService y ModelForge también respondieron 200. DecisionModelsService y ModelForge muestran estado `healthy`. GIS `http://localhost:5177` respondió 200; `/health` y `/health/database` respondieron 200 y confirmaron PostgreSQL y PostGIS disponibles. El frontend, backend, PostGIS, QGIS Server y QWC2 están levantados; el servicio de preparación `qgis-world-data` terminó correctamente con código 0. GIS publica QWC2 en 5176, QGIS Server en 8085 y la API en 7200; DSS publica la API en 5000, DecisionModelsService en 7000 y ModelForge en 7100.

El inicializador `qgis-world-data` reutilizó los datos Natural Earth, Copernicus, NOAA ETOPO y derivados ya presentes y reportó 0 bytes descargados. Como parte normal de esa inicialización, regeneró la configuración `world.qgs` y sus manifiestos en el volumen QGIS; no se ejecutaron limpiezas o eliminación de volúmenes, ni escrituras de trabajo en PostGIS, publicaciones DSS o datos de usuario. Los volúmenes permanecen conectados y ambos Compose siguen activos.

El árbol GIS mantiene intacto y sin incluir el cambio local ajeno de `Frontend/src/components/DrawingToolbar.tsx`. DSS solo incorpora este seguimiento. Los commits correctivos se publican separados en `feat/gis-dss-integration`; no fusionar a `main` ni iniciar 04C.

## Corrección de retorno GIS desde sesión DSS (1 dic 2026)

La primera corrección hizo que DSS preservara el `returnTo` GIS validado cuando ya había sesión, pero la reproducción con la sesión real mostró que eso no bastaba: DSS aceptaba el token compartido (200) y GIS lo rechazaba como inválido (401). Se compararon los JWT de ambos backends sin imprimirlos y se confirmó que `DSS_JWT_SECRET` de la configuración local ignorada de GIS no coincidía con `JWT_SECRET` de DSS. Se sincronizó el valor local y se recreó únicamente el backend GIS, sin dependencias ni volúmenes. La API GIS pasó a responder 200 y a confirmar la misma identidad que DSS.

La ruta DSS conserva ahora el destino GIS solo si coincide con la URL GIS configurada y pasa la validación existente de host, protocolo y parámetros; los cambios de backend pendientes siguen teniendo prioridad y conservan su propio flujo.

La lectura de logs también mostró un error DNS temporal `ENOTFOUND dss-backend` durante el arranque separado de GIS y DSS. Con ambos Compose activos el alias se resuelve en la red compartida. La interfaz GIS se recargó en el navegador integrado y mostró el selector «Elegir espacio de trabajo» autenticado. Se eliminó después la página diagnóstica temporal. No se modificaron datos ni volúmenes para esta corrección.

- DSS `tests/routing/appRouteDecisions.test.js` y `tests/features/auth/gisLoginReturn.test.js`: 27 pruebas aprobadas, incluida la precedencia de cambios de backend y el rechazo de retornos externos o duplicados.
- `bun run build` en el frontend DSS: aprobado; persiste el aviso conocido de chunks mayores de 500 kB.
- Navegador integrado: después de sincronizar secretos, `/dss-auth/gis/me` y `/api/auth/me` devolvieron 200 y sus identidades coincidieron; GIS abrió el selector de espacios. El valor secreto permanece únicamente en los archivos `.env` ignorados y no se añadió al repositorio.

## AUD.1A — Auditoría de autenticación compartida DSS–GIS (completada)

### Causas confirmadas

- `719efe69` corrige la conservación del destino GIS validado cuando DSS ya tiene una sesión. La reproducción previa confirmó que esa corrección no bastaba: `DSS_JWT_SECRET` en el `.env` local ignorado de GIS no coincidía con `JWT_SECRET` de DSS. Esa causa ya se documentó y corrigió en la sección anterior; los dos contenedores vuelven a verificar el mismo JWT.
- Al introducir la verificación de cuenta actual en GIS apareció una segunda desalineación de entorno: GIS tenía `GIS_SERVICE_TOKEN`, pero faltaba en `CreteValleyDSS/Backend/.env`, de modo que no llegaba al backend DSS. El endpoint de verificación interna rechazaba la llamada. Se copió el valor ya configurado en GIS al `.env` local ignorado de DSS; las credenciales se compararon solo en memoria y nunca se imprimieron ni versionaron. La verificación de JWT y la autenticación interna ahora coinciden en ambos contenedores.
- `session.ts` trataba un 401 del API GIS igual que un 401 de `/auth/gis/me` en DSS. Después de que DSS aceptaba el token, un rechazo de GIS volvía a intentar la renovación DSS y podía acabar en otro salto a login. GIS distingue ahora ese rechazo de una expiración real; muestra un error de verificación y no reinicia el ciclo de login. Los fallos 502/503 de comunicación tampoco se clasifican como sesión expirada.
- El backend GIS aceptaba la firma y el rol incluidos en el JWT, pero no comprobaba la vigencia actual de la cuenta. Esto dejaba hasta 15 minutos de acceso con un rol obsoleto o una cuenta eliminada. GIS consulta ahora el endpoint DSS autenticado por servicio y usa el rol vigente.
- La URL canónica local es `http://localhost:5177`, con DSS en `http://localhost:5173`. Las cookies son host-only: localhost comparte cookies entre puertos, pero `127.0.0.1` es otro host y no las recibe. El recorrido con `127.0.0.1` llevó a la pantalla de login DSS y no produjo un bucle; para continuar automáticamente hay que usar localhost. El Origin mutador GIS también exige el origen canónico exacto.
- Se observó `ENOTFOUND dss-backend` durante un arranque separado anterior. Una vez conectados ambos servicios a la red Compose compartida, el alias se resuelve; la navegación y la carga de Issues se validaron tras el arranque. Una caída real posterior se mantiene como 503/error recuperable, no como login.

### Política implementada y controles

- JWT HS256 con `uid` y `exp` obligatorios. El access token dura 15 minutos; el refresh token, 30 días. Las cookies son `HttpOnly`, `Path=/`, host-only; access `SameSite=Lax`, refresh `SameSite=Strict`, y `Secure` se activa en producción. Se conservan las opciones existentes y el proxy de Vite `/dss-auth` sigue reenviando a DSS.
- En cada miss de autorización GIS consulta `GET /api/auth/gis/users/:userId` mediante el secreto interno de servicio. La respuesta debe confirmar un usuario activo y verificado, el mismo ID y un rol `user` o `admin`; GIS ignora el rol viejo firmado en el JWT y aplica el rol vigente. Una cuenta ausente, eliminada o no confirmada recibe 401. Una respuesta inválida, mala configuración o indisponibilidad DSS recibe 503 y deniega la operación.
- Para evitar una consulta Mongo por cada operación GIS, el estado del usuario se guarda en una LRU de proceso con máximo 4.096 entradas y TTL estricto de 15 segundos. El vencimiento no usa stale-if-error: si DSS no puede confirmar al usuario al terminar el TTL, la petición falla cerrada con 503. Esto solo cubre la API autenticada; teselas cartográficas públicas servidas por QGIS, PNOA y sus proxies no pasan por esta comprobación. El permiso experto de Issue no se cachea: DSS vuelve a comprobar la participación al cargar el catálogo y el contexto de cada Issue.
- Los tokens `GIS_SERVICE_TOKEN` solo se aceptan en GIS para `GET /api/objective-comparison-publications/{uuid}` y `POST /api/issue-preparation/publications`, con ID de actor de 24 hexadecimales y cuenta DSS vigente. No se acepta un rol de actor en cabeceras. Las comparaciones de secreto mantienen longitud comprobada y comparación constante.
- GIS conserva la validación CSRF por `Origin` exacto en POST/PUT/PATCH/DELETE; falta de Origin y `127.0.0.1:5177` se rechazan. Las llamadas internas autorizadas son la única excepción y deben tener token y ruta permitida. DSS mantiene su allowlist CORS, cookies SameSite y su validador de destinos GIS; no se relajó ninguna de esas protecciones.
- DSS y GIS borran las cookies compartidas al cerrar sesión. GIS cancela peticiones protegidas pendientes y revalida al recuperar foco/visibilidad y cada 30 segundos. DSS ya revalida la identidad compartida al recuperar foco: si cambia o la cookie de sesión se revoca al cerrar sesión, limpia la sesión local. Los retornos externos, parámetros duplicados y contextos no reconocidos siguen rechazados.

### Pruebas y validación

| Comprobación | Resultado |
| --- | --- |
| GIS `Backend/tests/test_shared_auth.py` en contenedor efímero con GDAL | 11 pruebas aprobadas: firma/expiración, rol actual, cuenta revocada, fallo DSS cerrado, TTL de 15 s, error al vencer caché, LRU acotada, allowlist interna, CSRF/Origin y ownership. |
| GIS `Frontend/scripts/test-shared-session.mjs` | Aprobada: renovación única, 401 GIS después de DSS sin bucle, identidad y rol coincidentes, errores de red, cancelación de peticiones y retornos conocidos. |
| GIS `npm run build` | Aprobado; persiste el aviso preexistente de bundles mayores de 500 kB. |
| DSS `tests/gisIssueCatalog.test.js`, `tests/gisIntegration.test.js`, `tests/auth/authTransport.test.js` | 19 pruebas aprobadas. Incluyen cuenta sintética, cambio de rol, eliminación/desactivación, revocación directa del acceso de experto, sesión compartida, login GIS, y atributos/limpieza de cookies. |
| DSS `tests/issueDrafts.test.js` | 3 pruebas aprobadas en MongoMemoryReplSet temporal. |
| DSS `Frontend/tests/routing/appRouteDecisions.test.js` y `Frontend/tests/features/auth/gisLoginReturn.test.js` | 27 pruebas aprobadas; retornos GIS permitidos y destinos externos rechazados. |
| Navegador integrado | Después de corregir las dos variables locales, abrir GIS desde el menú DSS cargó el selector autenticado sin regreso a DSS. Se abrieron en solo lectura un Issue activo y uno finalizado, ambos con sus dos alternativas; después se restauró GIS a su selector y quedaron abiertas las dos pestañas originales. La visita directa a `127.0.0.1` mostró login DSS por la separación host-only, sin ciclo de redirección. |
| Docker Compose | Los servicios DSS, GIS, PostGIS, QGIS, QWC2, DecisionModelsService y ModelForge seguían activos; endpoints locales de salud y frontends respondieron 200. No se reiniciaron bases ni se tocaron volúmenes o publicaciones. |

No se cerró sesión ni se cambió de identidad en la cuenta real del navegador. Los cambios de rol, eliminación y revocación se probaron únicamente con usuarios/Issues sintéticos en MongoMemoryReplSet; el cierre de cookies se cubre en pruebas de transporte. La validez de un access JWT ya copiado fuera del navegador queda limitada por su expiración de 15 minutos: no hay una blacklist de tokens por sesión; el cierre de sesión normal borra las cookies compartidas y los proveedores de ambas aplicaciones revalidan al recibir foco.

La prueba visual y la configuración inspeccionada corresponden al entorno local con ambas aplicaciones bajo el host `localhost`. Las cookies permanecen host-only porque no se configuró el atributo `Domain`; compartir puertos funciona, pero producción con DSS y GIS en hosts distintos necesitará publicar ambos bajo el mismo hostname o definir y revisar explícitamente un dominio de cookie común, estrechamente acotado. Los ejemplos de producción no fijan dominios GIS ni una política `Domain`, por lo que la integración entre hosts de producción queda sin verificar; no se amplió el alcance de las cookies sin conocer esos hosts.

GIS `2b5cf33` queda publicado en `feat/gis-dss-integration`. El commit DSS de este seguimiento y pruebas se publica por separado. Se preservó `DrawingToolbar.tsx` sin añadirlo al commit; las configuraciones `.env` siguen ignoradas. AUD.1A se cierra; ver la sección AUD.1B posterior. No fusionar a `main` ni iniciar 04C.

## AUD.1A.1 — Gestión y revocación segura de sesiones DSS–GIS (implementación y validación)

Cada login verificado crea en Mongo una familia persistente de sesión con identificador propio, versión de autenticación, generación del refresh, expiración por inactividad, y únicamente el SHA-256 del refresh vigente y el hash previo para resolver concurrencia. Hay índices de usuario/estado, hash único y TTL de expiración. Las sesiones de dispositivos distintos son independientes.

La renovación compara y rota el hash mediante una actualización condicional atómica. Dos renovaciones con el token anterior durante una ventana de 30 segundos reciben el mismo refresh sucesor determinista; fuera de la ventana, reutilizar un refresh previo revoca la familia. La inactividad vence a los 30 días. Logout es idempotente y revoca la sesión identificada por las cookies firmadas antes de borrarlas; `POST /api/auth/logout-all` incrementa `authVersion` y revoca las familias del usuario en la misma transacción. Cambio de contraseña, eliminación/desactivación administrativa y borrado de cuenta también elevan la versión o revocan las sesiones en transacción.

DSS valida el estado de sesión en sus middlewares, no solo la firma del access JWT. GIS requiere `sid` y `av` en el JWT compartido y consulta DSS mediante `GIS_SERVICE_TOKEN` en cada solicitud autenticada, sin caché; usa el rol vigente devuelto por DSS y rechaza una sesión revocada o una respuesta no verificable. Un fallo de comunicación falla cerrado como indisponibilidad, no como autenticación válida. El endpoint de sesión es de solo lectura y no almacena respuestas en caché. Los JWT sin identificador de sesión emitidos antes de este cambio requieren volver a iniciar sesión: no tienen una sesión persistida revocable que se pueda asociar con seguridad.

La rotación mantiene las cookies HttpOnly, SameSite y Secure según entorno, así como CORS/Origin existentes. El login vuelve a comprobar usuario activo y confirmado dentro de la transacción que registra la sesión. No se guardan tokens en claro ni se escriben en logs.

### Validación

| Comprobación | Resultado |
| --- | --- |
| DSS `Backend`: suite completa `npm test -- --run` | 112 archivos aprobados, 1 omitido; 1.115 pruebas aprobadas, 1 omitida (183 s). |
| DSS `Backend`: sesiones y fuentes GIS históricas | 2 archivos, 16 pruebas aprobadas; incluye login, hashes, rotación, doble refresh simultáneo, detección de reutilización, logout/repetición, password, revocación global, múltiples sesiones, usuarios legacy y endpoint GIS. |
| DSS `Frontend`: suite completa | 151 archivos y 1.064 pruebas aprobadas (705 s). |
| DSS frontend build | Aprobado en salida temporal `/tmp/cretevalley-dss-aud-1a-1-build`. El `dist` local contiene un artefacto `nobody:nobody` que impide que Vite vacíe el directorio por defecto; no se cambiaron sus permisos ni se borró. Se mantiene el aviso de chunks mayores de 500 kB. |
| GIS `Backend/tests/test_shared_auth.py` en contenedor efímero | 12 pruebas aprobadas. Incluye rechazo inmediato tras revocación y validación de sesión DSS vigente. |
| GIS `Frontend/scripts/test-shared-session.mjs` | Aprobada: renovación, invalidación compartida y manejo del estado de autenticación entre DSS y GIS. |
| GIS frontend `npm run build` | Aprobado, incluye `tsc --noEmit`; se mantiene el aviso existente de chunks cartográficos mayores de 500 kB. |
| Revisión de configuración y API entre servicios | GIS consulta `GET /api/auth/gis/sessions/:sessionId?userId=…&authVersion=…` con servicio autenticado; llamadas con IDs ficticios reciben rechazo esperado. Compose incluye `DSS_AUTH_SESSION_URL`. |
| Navegador integrado | DSS abrió el dashboard. GIS cargó el selector de espacios autenticado desde la pestaña directa, sin regresar en bucle a DSS. No se ingresaron credenciales, no se cerró la sesión real y no se editaron Issues, publicaciones ni datos; el logout y la recuperación se verifican con usuarios/DB temporales en pruebas. |

El directorio `Frontend/src/components/DrawingToolbar.tsx` de GIS ya tenía un cambio local ajeno y permanece intacto y fuera del commit. No se modificaron bases de datos ni volúmenes de usuario. Ambos servicios quedaron levantados. Las suites completas de DSS y las pruebas focalizadas de integración GIS, junto con los builds, terminaron correctamente; los diffs no contienen configuraciones `.env`, bases ni volúmenes. Los commits de implementación publicados y verificados en `origin/feat/gis-dss-integration` son DSS `85ab738f5305d6abe4f03085ad63fc440393db6e` y GIS `e9a397cb4bb3e5f29ae6d9420717a08573f06f83`. AUD.1A.1 queda cerrado; véase la continuación de seguridad AUD.1B. Mantener el trabajo en `feat/gis-dss-integration`; no fusionar a `main` ni comenzar 04C.

## AUD.1B — Seguridad, privacidad y aislamiento GIS (completado)

### Hallazgos y correcciones

- **Fallo explotable:** los trabajos regionales de terreno usaban como identificador una huella determinista de nombre de área y extensión. Cualquier usuario GIS autenticado que obtuviera o reconstruyera ese identificador podía consultar estado/resultados y pedir derivados; el API no vinculaba el trabajo con el propietario. Las respuestas incluían extensión, nombre, tiempos y rutas de los artefactos, y los conflictos revelaban el ID del trabajo activo. Esto permitía acceso cruzado a metadatos de trabajo y consumo de la cola global, aunque el ráster Copernicus reutilizado fuera público.
- GIS separa ahora el identificador de caché pública del identificador opaco del trabajo. Cada respuesta de terreno tiene un manejador vinculado a la identidad DSS actual; estado, resultado y solicitud de derivados exigen propietario y usan 404 uniforme para propietario incorrecto, trabajo inexistente o ID manipulado. Los conflictos no revelan identificadores. Reutilizar DEM y derivados públicos crea un manejador por usuario, con nombre/extensión/timestamps propios; al sincronizar derivados compartidos se conservan los metadatos propios del manejador.
- Se conserva el único worker existente. Un trabajo no comparte ID ni estado de ejecución entre usuarios; la cola global y el 409 genérico siguen acotando concurrencia. Los manejadores terminales se retienen en memoria con LRU limitada a 1.024 entradas. Tras reiniciar el backend se puede recuperar una región con un nuevo POST desde la caché persistente; los antiguos IDs en memoria dejan de resolver.
- Los archivos de caché no se exponen mediante una ruta de descarga arbitraria; los IDs de región aceptados para cargar manifests son hexadecimales de 16 caracteres y los manejadores públicos, de 32. Se comprobaron los endpoints y las rutas de publicación: no hay endpoints de cancelación o descarga de terreno. El QGIS Server comparte cartografía y productos derivados de DEM público; los análisis y sus rutas permanecen detrás del control de propietario. No se alteraron permisos del volumen, ficheros persistentes, rásteres ni publicaciones.
- Proyectos y geometrías persistentes comprueban `owner_user_id` en rutas primarias y secundarias. Los análisis transitorios requieren ámbito `user:{id}` y vuelven a verificar el proyecto cuando están vinculados a él. El visor de Issues vuelve a pedir a DSS el contexto autorizado del usuario y consulta exclusivamente snapshots de la publicación inmutable, no `gis.geometries`; la tabla de publicaciones no tiene FK a proyectos o geometrías que pueda romper su historial al eliminar el proyecto fuente. No se confundieron estos permisos de proyecto con la lectura de un Issue autorizado.
- El límite previo de 8 MiB se aplicaba solo a mutaciones de `/api/projects`. Ahora se aplica a todos los POST/PATCH/PUT de `/api/`, con rechazo antes de parsear JSON, y no limita GET ni WMS. El análisis zonal rechaza geometrías sobre 50.000 vértices —el límite del modelo de terreno— antes de la validación topológica costosa. Se mantienen los límites existentes de 10.000 vértices para entrada de buffer/intersección, 50.000 en resultados geométricos, 50.000 en geometrías GeoJSON persistidas, 4° y 16 teselas en preparación, 30 millones de píxeles, snapshots/publicaciones acotados y un solo trabajo activo.
- La caché de DEM y los archivos de análisis persistente se conservan: no es seguro borrar rásteres sin una referencia completa desde análisis guardados e Issues históricos. No se incorporó un barrido de ficheros porque la misma raíz contiene cachés públicas y rásteres referenciados por análisis históricos; el LRU solo acota los metadatos privados en memoria. No se añadieron sistemas de cola, permisos genéricos o microservicios.

### Pruebas y estado del entorno

| Comprobación | Resultado |
| --- | --- |
| GIS backend en contenedor desechable, sin red ni volúmenes | 35 pruebas: autorización de manejadores (incluido usuario B sin estado/resultado/derivados de A, acceso normal de A, reutilización de caché pública, metadatos de cada usuario, conflicto sin ID y path traversal), body limit, geometría zonal, autenticación/propiedad, snapshots de Issues y validación GeoJSON. Aprobadas. |
| GIS backend adicional, contenedor desechable | 48 pruebas de persistencia/huella, concurrencia de manifests, modelo de terreno sintético GDAL, preparación de Issues, criterios y errores de persistencia. Aprobadas; no se conectó a PostGIS. |
| GIS frontend | `test:terrain-model` (56 comprobaciones), `test:global-terrain-contours` (teselas contiguas y benchmark 6×6: 111.332 cruces estimados, 111.331 segmentos, intervalo 500 m), proyección, imágenes de alta resolución, sesión compartida y paridad de criterios: aprobadas. |
| GIS tipo y producción | `npm run typecheck` aprobado. Build de producción con salida en `/tmp/cretevalley-gis-aud1b-build` aprobado; continúa el aviso existente de paquetes mayores de 500 kB. |
| DSS/GIS Compose y navegador | Los servicios GIS (frontend, backend saludable, PostGIS saludable, QGIS Server y QWC2) estaban activos. DSS frontend y backend estaban activos; Decision Models y Model Forge, saludables. `/health`, `/health/database` y `/api/health` respondieron 200 dentro de los contenedores. Las pestañas integradas cargaron DSS Dashboard con Issues y GIS selector con proyectos; la comprobación fue de solo lectura. |
| Datos y pruebas de API | Las pruebas usaron usuarios, geometrías, cachés y rásteres sintéticos. No se escribió en bases reales, no se reutilizaron volúmenes para pruebas y no se ejecutaron suites API que crean proyectos sobre PostGIS. La continuidad del Issue histórico se verifica por la consulta exclusiva a snapshots y la ausencia de FK fuente; no se ejecutó una eliminación real. |

No se implementó una cancelación porque no existe tal ruta; por tanto, un usuario no puede cancelar el trabajo de otro. Los procesos de terreno no tienen una API de descarga de ficheros; el resultado JSON de un manejador propio sí incluye las rutas locales necesarias para la cartografía. Los identificadores de trabajo en memoria caducan al reiniciar el backend, mientras que la región pública puede recuperarse reenviando la misma preparación. Las cachés de DEM y rásteres históricos se mantienen sin política de expiración para evitar romper análisis y visualizaciones publicadas.

GIS `d86756a63790e62eefc87acd7b753eaad150a861` está publicado en `feat/gis-dss-integration`; esta actualización de seguimiento se publica en un commit DSS separado. Ambos SHA remotos se comprobarán antes de cerrar. El cambio local ajeno de `Frontend/src/components/DrawingToolbar.tsx` permanece intacto y sin incluir. No se modificaron `.env`, bases, volúmenes ni Decision Plugins. AUD.1B queda cerrado; no fusionar a `main` ni comenzar AUD.2 o 04C.

## AUD.2 — Integridad analítica GIS–DSS (completada)

### Hallazgos y correcciones

- El cálculo zonal clasificaba como `available` cualquier estadística con al menos un píxel válido. No aplicaba las máscaras internas o externas GDAL, no identificaba que el polígono saliera de la huella física del ráster y no distinguía una única muestra de una descripción espacial completa. Se añadía una advertencia bajo 90 %, aunque no se utilizaba como política de bloqueo.
- Las publicaciones conservaban la calidad disponible, pero el estado de cada celda no expresaba cobertura parcial. El cruce GIS–DSS descartaba el valor numérico parcial como si no existiera y la interfaz no diferenciaba una medición parcial de una celda sin valor.
- Las celdas ahora aplican la máscara GDAL además de NoData y valores no finitos. La cobertura de la huella se mide geométricamente en área equivalente, aparte de la aproximación por centros de píxel. Las métricas se marcan `partial_data` cuando hay muestras válidas pero celdas inválidas, la geometría sale del ráster o solo hay una muestra; cero sigue siendo un valor válido. Se eliminó el corte porcentual 90 %. El error `1e-6` que se usa al comparar la cobertura con 100 % es únicamente tolerancia numérica de reproyección.
- Se conserva el estadístico numérico parcial para revisión experta junto con recuentos, porcentaje de cobertura, resolución, CRS, NoData, fuente y fecha/versión raster cuando GDAL los proporciona. GIS publica las celdas parciales con ese estado y fecha de cálculo. La tarjeta de publicación separa valores parciales de celdas sin valor.
- DSS conserva esos valores como referencia, pero los asigna a evaluación automática solo si el estado es `available` y el modelo, estructura, unidad y dominio ya son compatibles. `partial_data` permanece editable/manual y se almacena con su calidad, advertencias, fecha, huella y versión analítica. Las diferencias conocidas de resolución, producto, versión o fecha entre alternativas convierten las celdas numéricas afectadas en parciales; los CRS proyectados distintos por sí solos no las invalidan.
- El resultado zonal cambia a esquema 1.1. Los análisis 1.0 ya guardados se conservan; no califican como análisis compatibles para generar valores nuevos bajo la política actual. Las publicaciones históricas siguen siendo snapshots inmutables y se leen sin reconstruir datos actuales. Las publicaciones nuevas exponen `partial_value_count` y usan esquema 1.1.
- Se mantienen las fórmulas estadísticas, clasificación de pendientes/orientación, superficie/perímetro esféricos con paridad OpenLayers y las conversiones métricas por CRS existentes. La distribución sigue ponderada por celdas de la cuadrícula, que comparte área al trabajar en una sola rejilla proyectada. La integración de alternativas objetivas continúa limitada a `Polygon` y `MultiPolygon`: puntos y líneas no reciben valores artificiales. No se modificaron Decision Plugins ni reglas TOPSIS.

### Pruebas y estado del entorno

| Comprobación | Resultado |
| --- | --- |
| GIS backend unitario, contenedor desechable sin red ni volúmenes | 121 casos ejecutados: 100 aprobados y 21 pruebas de PostGIS omitidas porque requieren una base temporal dedicada. Incluye nuevos GeoTIFF sintéticos: cero, máscara GDAL interna, NoData parcial/total, píxel único, borde de ráster, hueco, MultiPolygon, CRS/resolución, procedencia y celda/publicación parcial. |
| GIS frontend | `npm run typecheck`, `test:objective-criteria`, `test:terrain-model` (56 comprobaciones) y build de producción en `/tmp/cretevalley-gis-aud2-build`: aprobados. Persiste el aviso conocido de chunks cartográficos mayores de 500 kB. |
| DSS backend | `npm test`: 112 archivos aprobados, 1 omitido; 1.118 pruebas aprobadas y 1 omitida. Incluye publicación sintética parcial, valor cero, procedencia, compatibilidad automática y preservación en snapshots. |
| DSS frontend | `npm test`: 151 archivos y 1.064 pruebas aprobados. Build de producción en `/tmp/cretevalley-dss-aud2-build` aprobado; persiste el aviso conocido de chunks mayores de 500 kB. |
| API/PostGIS y datos | No se usaron bases reales, volúmenes, publicaciones ni cachés de usuario. Las pruebas API de PostGIS se omitieron sin una base desechable; los fixtures y la prueba GDAL usaron archivos temporales. No se hicieron cambios a `DrawingToolbar.tsx`. |

### Límites restantes

- No se ejecutó el flujo HTTP de publicación contra una base PostGIS desechable, ni se eliminó un proyecto de prueba; las pruebas de API que lo requieren quedaron omitidas deliberadamente para no tocar los datos reales. Los snapshots históricos y las referencias de append/replace se comprobaron mediante pruebas unitarias.
- No siempre hay fecha o versión del producto en los metadatos TIFF. En esos casos se conservan fecha de cálculo, huella, producto, resolución, CRS y versión del algoritmo, sin inventar una fecha de origen.
- Una sola celda válida no caracteriza variabilidad espacial y queda como parcial. No se fija un mínimo general para dos o más muestras; sus recuentos y resolución quedan visibles para que el experto valore la representatividad.
- El método zonal continúa seleccionando centros de píxel. Su cobertura de superficie es una aproximación y no una integración de la fracción exacta de cada celda que interseca el polígono.

GIS está publicado en `feat/gis-dss-integration` con el commit `72d570567fbaf74de537f8a8902c1e0ce84af63d`; DSS publicó el traspaso de calidad/procedencia con `b35c7a1c8b493f083b62c753af9f7b839309dcbf`. Este commit de seguimiento registra ambos puntos de recuperación. No se fusiona con `main`, no se modifica `DrawingToolbar.tsx` ni se inicia AUD.3A, AUD.3B, AUD.4 o 04C.

## AUD.3A — Consolidación de interfaz y preferencias GIS (completada; validación visual bloqueada por el entorno)

### Hallazgos y correcciones

- Las preferencias numéricas leían `Number(localStorage.getItem(...))`; una clave ausente (`null`) se convertía en `0`. GIS separa ahora los estados ausente, válido e inválido: conserva cero explícito, aplica el valor predeterminado cuando falta el dato o no cumple el rango y valida booleanos, opciones, color, opacidades, curvas y ajustes temáticos.
- La migración del antiguo mapa base «satellite» podía sobrescribir una preferencia válida de visibilidad de la ortofoto. Ahora mantiene el valor explícito y solo aplica la visibilidad de migración cuando falta o es inválido.
- La opacidad del relieve o de la ortofoto durante una descarga de alta resolución recreaba la solicitud pendiente. El ajuste de opacidad se actualiza sin reiniciar esa descarga; la fuente NASA del mapa 2D también conserva sus teselas cargadas cuando solo cambian opacidad o visibilidad y conserva el estado «disponible».
- El visor de Issues no conservaba de forma explícita la visibilidad y selección al recuperar foco o volver desde DSS. Guarda únicamente IDs y preferencias visuales por Issue en `sessionStorage`, revalida al recuperar foco/visibilidad, conserva las alternativas aún autorizadas, activa las nuevas, elimina las retiradas y descarta preferencias y geometrías visuales al revocarse el acceso. Oculta y limpia la capa mientras revalida; las peticiones antiguas o canceladas no pueden volver a dibujar datos.
- Se mantienen independientes las preferencias del mapa global, terreno general y modelo aislado. No se cambió la estructura de paneles ni se añadieron paneles o texto explicativo.

### Pruebas y estado

| Comprobación | Resultado |
| --- | --- |
| GIS `test:display-preferences` | Aprobada: preferencias ausentes/inválidas, opacidad cero, elecciones y temas, foco, retorno desde DSS, alternativas añadidas/retiradas, cambio de Issue, visibilidad rápida, respuestas obsoletas, revocación y fallos de imagen. |
| GIS `test:high-resolution-imagery` | Aprobada: cobertura completa, parcial y error sin teselas utilizables. |
| GIS frontend `typecheck` y build de producción en `/tmp/cretevalley-gis-aud3a-final2-build` | Aprobados. Persiste el aviso conocido de paquetes mayores de 500 kB. |
| GIS frontend ejecutado durante la continuación | También aprobados `test:terrain-model` (56 comprobaciones), `test:global-terrain-contours` (teselas contiguas y coste montañoso), proyección de coordenadas, sesión compartida, paridad de criterios, comparaciones objetivas, análisis persistentes y API de proyectos. |
| DSS | Sin cambios de aplicación; solo se actualizará este seguimiento, por lo que no se repitieron sus pruebas ni compilación. |
| Compose y navegador integrado | No disponibles: Docker y containerd estaban detenidos. El intento de arranque no pudo acceder al bus de sistema de este entorno; `sudo -n` requiere una contraseña. DSS `localhost:5173` y GIS `localhost:5177` rechazaron la conexión. Por ello no se pudo validar visualmente el mapa, el terreno 3D, un Issue histórico, los temas ni el foco en navegador. No se arrancaron contenedores ni se tocaron variables privadas, bases, publicaciones o volúmenes. |

El cambio local ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` permanece intacto y excluido. No se modificó código de la aplicación DSS, `.env`, bases, publicaciones, volúmenes ni Decision Plugins. GIS publicó AUD.3A en `feat/gis-dss-integration` con `369af8760bef2afa45e2790b06241e69a1f8124f`; este seguimiento DSS se publica en un commit separado. AUD.3A queda cerrada con la limitación visual descrita; no fusionar con `main` ni comenzar AUD.3B, AUD.4 o 04C.

## AUD.3B — Consolidación cartográfica y curvas de nivel (completada)

### Hallazgos y correcciones

- Las teselas vecinas solicitadas que fallaban se representaban como estado ausente (`undefined`), igual que una tesela que deliberadamente no se pidió. La política de caché podía conservar geometría generada sin el borde disponible y servirla después de recuperar la tesela. Se introdujeron estados explícitos para vecina no solicitada, solicitud fallida y vecina cargada (completa o parcial). Solo se cachea una geometría cuando no hubo fallos de solicitudes propias o de vecinos solicitados. Las teselas parciales sin errores de red siguen siendo válidas y se firman con sus muestras y máscara de validez.
- Los casos ambiguos de Marching Squares se conectaban a partir del promedio de las cuatro esquinas; para un DEM bilineal asimétrico esto puede elegir la topología equivocada y romper la continuidad. La conexión ahora usa el determinante bilineal; un saddle exacto conecta las cuatro ramas en su punto crítico interpolado. Las intersecciones duplicadas en esquinas a nivel exacto se consolidan para evitar segmentos degenerados. Las celdas con NoData siguen sin interpolarse.
- Se añadieron regresiones para cambios de elevación y validez en la esquina compartida de la tesela sureste, vecinas solicitadas fallidas frente a no solicitadas, recuperación de vecinas este y sur, ambas conectividades de saddle, rotaciones, reflexión, saddle exacto, esquinas a nivel y NoData.
- Se conserva la implementación global y sus límites existentes. La comprobación de montaña sigue usando 36 teselas en una cuadrícula 6×6; no se sustituyó el algoritmo ni se aumentaron sus presupuestos.

### Pruebas y estado del entorno

| Comprobación | Resultado |
| --- | --- |
| GIS test:global-terrain-contours | Aprobada. Continuidad este/sur, fallo y recuperación de vecino, invalidación de caché por muestras y regresiones bilineales. Benchmark 6×6 de montaña: intervalo solicitado 5 m, común efectivo 500 m, 111.332 cruces estimados, 111.330 segmentos, 267 ms de generación, 12 ms para firmas y 4 teselas DEM retenidas. |
| GIS test:terrain-model | Aprobada: 56 comprobaciones; la prueba adicional de curvas de malla produjo 3.364 segmentos en 80,5 ms. |
| GIS coordenadas, imágenes de alta resolución y preferencias de visualización | test:terrain-coordinate-projection, test:high-resolution-imagery y test:display-preferences aprobadas. |
| GIS typecheck y build | Aprobados. Build de producción con salida temporal /tmp/cretevalley-gis-aud3b-build; permanece el aviso conocido de paquetes cartográficos mayores de 500 kB. |
| Navegador integrado | Se validó el mapa 2D y el visor 3D aislado con el Issue histórico finalizado “Hito 03C.3 GIS TOPSIS completo 20261130”, alternativa “Jaén Oeste (prueba 03C.3)”; el proyecto Test no fue la única comprobación. En 2D se vieron líneas y cotas a distintas escalas. En 3D se comprobaron intervalos solicitados 20, 50 y 100 m; para la resolución y extensión del modelo la separación efectiva se ajustó a 100 m cuando correspondía. Las curvas se dibujaron sobre el terreno, con PNOA Máxima Actualidad activo y 15.488/15.488 muestras válidas de Copernicus DEM GLO-30. Se cambiaron temporalmente visibilidad, intervalo, color, grosor y opacidad para comprobar su respuesta, y luego se restauraron la visibilidad y las preferencias iniciales. También se revisaron las capas activas y el cambio entre el mapa global y el visor aislado. El Issue es de solo lectura; no se modificaron geometrías, análisis ni publicación. |
| DSS/GIS, Docker y consola del navegador | Los Compose existentes ya estaban activos; GIS: frontend y QWC2 arriba, backend saludable, PostGIS saludable y QGIS Server arriba. DSS: frontend y backend arriba; Decision Models y Model Forge saludables. Puertos habituales 5177/5173 publicados localmente. Las pestañas integradas cargaron DSS dashboard e Issue GIS; tras volver de la pestaña DSS, GIS continuó en el Issue sin redirección ni errores de JavaScript. OpenFreeMap devolvió cinco avisos 404 de rangos de glifos Open Sans, que MapLibre resolvió localmente y no impidieron renderizar el mapa ni las curvas. |

DSS no requiere cambios de aplicación en AUD.3B. El cambio ajeno y preexistente de CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx permanece intacto y excluido. No se modificaron bases de datos, publicaciones históricas, volúmenes, .env ni Decision Plugins. GIS publicó las correcciones y pruebas en feat/gis-dss-integration con e4e7da7. Este seguimiento registra el commit de recuperación de GIS. No fusionar con main ni comenzar AUD.4 o 04C.

## AUD.4 — Validación integral y cierre DSS–GIS (completado)

### Resultado

AUD.1A, AUD.1A.1, AUD.1B, AUD.2, AUD.3A y AUD.3B quedan cerrados con sus hallazgos, cambios y limitaciones registrados en las secciones anteriores. La validación de extremo a extremo no encontró defectos bloqueantes adicionales de seguridad, permisos, integridad de análisis o conservación de publicaciones. La base actual es suficientemente sólida para retomar 04C posteriormente; AUD.4 no inicia 04C ni fusiona con `main`.

No se requirieron cambios de código de aplicación. Se corrigieron fixtures de prueba para incluir `sid`/`authVersion`, probar explícitamente datos GIS parciales y mantener las pruebas aisladas de variables externas; se hizo portable una aserción de ruta del backend DSS para los contenedores con raíz `/app`. Los correos salientes permanecieron desactivados en el entorno de ejecución. No se tocaron Decision Plugins, `.env`, bases, publicaciones históricas ni volúmenes de usuario. El cambio ajeno preexistente en `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` se preserva fuera del commit.

### Pruebas finales

| Área | Resultado |
| --- | --- |
| GIS backend + PostGIS desechable | 121 pruebas aprobadas. Incluye las 21 comprobaciones que requerían PostGIS y pruebas HTTP reales sobre esquema temporal. El reinicio de un backend desechable recuperó una solicitud como `completed` con `partial_data` y su ID de análisis. |
| HTTP DSS–GIS | La prueba integral `dssGisWorkflow.integration.test.js` aprobó con MongoDB en memoria y GIS/PostGIS desechables: Issue con alternativas de proyectos distintos, sincronización de criterios, append idempotente, preservación de entrada manual, publicación inmutable, revocación del experto y borrado del proyecto de origen sin pérdida de la publicación. La comparación objetiva HTTP también aprobó sus 2 casos, incluida medición parcial con valor, calidad y procedencia. |
| DSS backend | Suite completa en entorno E2E desechable: 112 archivos y 1.118 pruebas aprobadas; 1 prueba omitida en la suite general, ejecutada por separado mediante la integración HTTP y aprobada. La primera ejecución desde el host no pudo abrir el listener de prueba (`EPERM`, 66 errores de entorno); se repitió dentro del contenedor desechable y pasó. |
| DSS frontend | 151 archivos y 1.064 pruebas aprobadas. |
| Playwright DSS | 8 recorridos aprobados: login/logout, creación de Issue, evaluación, invitación, ponderación, aislamiento de permisos, resolución Borda y resolución 2-tuple. Se usaron cuentas y base E2E sintéticas. |
| GIS frontend | Aprobados los 11 comandos disponibles de prueba: terreno 3D, curvas globales, proyección, imágenes de alta resolución, persistencia, sesión compartida, proyectos, análisis persistentes, criterios, comparaciones y preferencias. `npm run typecheck` y build de producción aprobados. |
| Builds DSS/GIS | Builds de producción aprobados. Se mantienen los avisos ya conocidos de paquetes cartográficos mayores de 500 kB; no se inició una optimización de bundles. El frontend DSS no define un script separado de typecheck. |

La prueba integral cubrió datos de criterio completos, parciales y ausentes; append/replace y la conservación de criterios y alternativas manuales; creación de Issue desde DSS con fuentes GIS multiproyecto; evaluación, autorización/revocación y consulta de snapshot histórico. Se usaron exclusivamente MongoDB/PostGIS y usuarios sintéticos para operaciones mutables. Las comprobaciones de sesiones y revocación individual/global se ejecutaron con identidades temporales; no se cerró ni cambió la identidad real del navegador.

### Validación visual

En el navegador integrado se revisaron las pestañas de DSS y GIS con un Issue histórico finalizado que tenía modelo y datos reales de lectura. Se comprobaron mapa global 2D y 3D, visor aislado y `Con entorno`, capas Sentinel, PNOA y NASA, opacidad y orden, curvas globales y del modelo, navegación entre alternativas, recuperación del foco, y temas claro/oscuro. Se observaron curvas continuas en teselas vecinas; el benchmark cartográfico de montaña 6×6 retuvo 4 teselas DEM y generó 111.330 segmentos en aproximadamente 531 ms (intervalo común efectivo de 500 m). Las preferencias temporales se restauraron. No hubo errores de JavaScript. No se editó el Issue ni su publicación.

El control de tamaño del navegador no aplicó el viewport móvil solicitado; el modo responsive queda sin verificación visual en esta sesión. Las vistas de escritorio quedaron comprobadas. Las pestañas originales DSS (`5173`) y GIS (`5177`) permanecen abiertas.

### Recursos, operación y límites

- Se mantienen un único worker GIS, el límite de 8 MiB para mutaciones API, los topes geométricos/raster existentes, y la caché LRU de 1.024 manejadores de trabajos. La caché frontend de curvas mantiene sus topes de 32 colecciones y 360.000 segmentos. Abortos y solicitudes obsoletas se verificaron con las pruebas de preferencias y sesión.
- No se borran automáticamente DEM ni rásteres históricos porque pueden estar referenciados por análisis y publicaciones. Los registros de trabajos completados en memoria pueden permanecer durante la vida del proceso; una política de caducidad segura y el rate limiting de entrada quedan aplazados para una necesidad de despliegue medida, no son bloqueos de uso local.
- Los dos Compose normales permanecieron levantados y se verificaron de nuevo después de limpiar las pruebas: DSS frontend 5173/backend 5000; Decision Models y Model Forge saludables. GIS frontend 5177/backend 7200 saludable, PostGIS saludable, QGIS Server 8085 y QWC2 arriba. Los contenedores y volúmenes creados solo para AUD.4 se retiraron; los servicios, datos y volúmenes normales no se detuvieron ni alteraron.
- Los comandos de reproducción son `python -m unittest discover -s /app/tests -v` para GIS en su contenedor de prueba; `bun run test` en `CreteValleyDSS/Backend`; `bun run test -- --maxWorkers=1` en `CreteValleyDSS/Frontend`; `npm run test:e2e` con `E2E_BASE_URL` apuntando al frontend E2E; y `npm --prefix Backend test -- tests/dssGisWorkflow.integration.test.js` con Mongo/PostGIS desechables y variables de integración de prueba. En `CreteValleyGIS/Frontend`, ejecutar `npm run typecheck`, `npm run build` y los 11 scripts `test:*` enumerados en `package.json`. Los scripts de integración mutables deben ejecutarse únicamente contra la red y datos desechables descritos en el setup E2E; mantener `DISABLE_OUTBOUND_EMAILS=true`.

SHA de código/pruebas de cierre publicados en `feat/gis-dss-integration`: GIS `6ad030a0c28882880d83e953f47243d2c92a0ba9`; DSS `65c2876c9542f509758aa439a0b88e993ed2e5bf`. Este registro se publica en un commit documental independiente de DSS; su SHA final se confirma en el informe de cierre. No se fusiona con `main`, no se modifica `DrawingToolbar.tsx` y no se comienza 04C.

## FIX.NASA.1 — Disponibilidad y selección de imágenes NASA GIBS (completado)

### Causa y correcciones

- El visor aislado podía inicializar NASA con la fecha UTC actual antes de consultar el dominio temporal del producto. El 3 de diciembre de 2026 MODIS Terra todavía no publicaba observaciones para esa fecha: NASA GIBS ofrecía como última fecha el 2 de diciembre. Solicitar la fecha futura devolvía una tesela ausente. No era un problema de CORS, CRS, resolución ni composición Three.js.
- Una fecha publicada tampoco garantiza cobertura en cada tesela. En Jaén, la tesela MODIS Terra del 2 de diciembre devolvió un JPEG negro sin observación; el estado anterior interpretaba el HTTP 200 como imagen disponible. Para el 2 de noviembre, las teselas de Jaén sí contenían imagen. El visor ahora distingue una fecha ausente del catálogo, un JPEG sin cobertura local y un error real de descarga.
- GIS consulta `DescribeDomains` de NASA GIBS al activar una fuente, selecciona su fecha más reciente que ya comenzó en UTC y respeta las fechas históricas manuales. Al cambiar de producto conserva la fecha si su dominio la incluye; si no, selecciona expresamente la última publicada. Un catálogo vacío válido se diferencia de un XML inválido o de un error de red.
- Se detectan imágenes vacías muestreando píxeles de los JPEG GIBS. OpenLayers agrega la cobertura de las teselas visibles; MapLibre comprueba la tesela que cubre el centro y vuelve a comprobarla al mover el mapa. Las solicitudes obsoletas se cancelan. Se agregó reintento de descarga/consulta sin reiniciar el mapa o visor. El visor Three.js elimina la textura anterior al cambiar la fecha, evita conservar una imagen de otra fecha y pide renderizado al completar o retirar la capa.
- Los estados visibles distinguen consulta de fechas, descarga, disponible, cobertura parcial, sin observaciones, zona sin cobertura y error de conexión. Los cinco productos usan sus identificadores oficiales, `GoogleMapsCompatible_Level9`, JPEG y su zoom nativo máximo 9; las atribuciones indican NASA GIBS · ESDIS. Las resoluciones nominales son 250 m al nadir para MODIS y 375 m al nadir para VIIRS.

### Productos y metadatos oficiales comprobados

Se revisaron [GetCapabilities WMTS de NASA GIBS](https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&REQUEST=GetCapabilities&VERSION=1.0.0), `DescribeDomains` temporal y teselas reales el 3 de diciembre de 2026. Los dominios reportaron:

| Producto | Capa oficial | Resolución nominal | Última fecha reportada |
| --- | --- | --- | --- |
| MODIS Terra | `MODIS_Terra_CorrectedReflectance_TrueColor` | 250 m | 2026-12-02 |
| MODIS Aqua | `MODIS_Aqua_CorrectedReflectance_TrueColor` | 250 m | 2026-12-03 |
| VIIRS Suomi NPP | `VIIRS_SNPP_CorrectedReflectance_TrueColor` | 375 m | 2026-11-02 |
| VIIRS NOAA-20 | `VIIRS_NOAA20_CorrectedReflectance_TrueColor` | 375 m | 2026-12-03 |
| VIIRS NOAA-21 | `VIIRS_NOAA21_CorrectedReflectance_TrueColor` | 375 m | 2026-12-03 |

Los cinco productos estuvieron presentes en GetCapabilities con JPEG y la matriz nativa indicada. Se solicitaron teselas reales en Jaén (z9/x250/y197) para el 2 de noviembre; los cinco devolvieron imagen con datos. Se comprobó CORS en la respuesta. Las imágenes RGB son visualizaciones satelitales; la resolución nominal y los huecos por nubes/adquisición no permiten interpretarlas como bandas analíticas continuas.

### Pruebas y validación visual

| Comprobación | Resultado |
| --- | --- |
| GIS `npm run test:nasa-gibs` | Aprobada. Productos y aliases, matriz/formatos/zoom, rangos temporales, fecha actual no publicada, fecha manual, cambio de producto, catálogo vacío frente a metadatos inválidos, tesela negra, tesela 404, fallo 503, reintento recuperado, cancelación de solicitud obsoleta, coordenadas Jaén y opacidad 0/100. |
| GIS typecheck y build de producción | `npm run typecheck` y `npm run build` aprobados. Se mantiene el aviso conocido de paquetes cartográficos mayores de 500 kB. |
| GIS regresiones relacionadas | Aprobados `test:high-resolution-imagery`, `test:terrain-coordinate-projection`, `test:terrain-model` (56 comprobaciones) y `test:display-preferences`. |
| Navegador integrado, mapa global 2D | MODIS Aqua del 2026-11-02 se vio renderizado sobre el mapa 2D. Se probó opacidad 0 % y 100 %. Con Terra el selector mostró automáticamente 2026-12-02; en la zona de Jaén el estado indicó «Zona sin cobertura», correctamente. |
| Navegador integrado, mapa global 3D | MODIS Aqua del 2026-11-02 se vio sobre el relieve MapLibre. Se ocultó temporalmente Sentinel para comprobar la capa NASA independientemente, sin cambiar la cámara. Estado «Imagen disponible». |
| Navegador integrado, visor Three.js | Se utilizó el Issue finalizado y con modelo «Hito 03C.3 GIS TOPSIS completo 20261130», alternativa Jaén Oeste, no el proyecto Test. Terra seleccionó 2026-12-02 al activarse; el visor indicó cobertura local ausente. Con fecha manual 2026-11-02 se vio la textura NASA sobre el modelo, tanto aislado como con entorno. Se probaron opacidad 0/100, cambio de producto con conservación de fecha y apagado de capa sin mover la cámara. El modelo usado tiene 18,53 km², 2,3 veces el área orientativa de 8,17 km²: representa el mismo orden de superficie, pero no es una geometría de exactamente ese tamaño. |
| DSS/GIS y operación | Los frontends locales respondieron HTTP 200 en `5173` y `5177`. Los Compose normales estaban activos y saludables donde corresponde; ambas pestañas integradas quedaron abiertas. Se restauraron a su estado previo las preferencias visuales temporales. No se modificaron Issues, análisis, publicaciones ni datos. |

### Límites y publicación

Los estados de cobertura del mapa 2D agregan las teselas visibles; el visor aislado clasifica el conjunto de teselas recortadas al modelo. El estado MapLibre consulta una tesela representativa del centro, por lo que describe el centro del mapa y no calcula el porcentaje de cobertura de todo el viewport. La clasificación negra se limita a estas capas GIBS True Color JPEG; no se aplica a otras fuentes. Las observaciones de fecha y cobertura cambian en NASA GIBS y deben consultarse en vivo, no tratarse como catálogo estático.

GIS implementa FIX.NASA.1 en el commit `0792e6716b36ddb43cb416daf0eeb1ac6924dac0` de `feat/gis-dss-integration`; este seguimiento se publica en un commit DSS independiente, cuyo SHA se incluye en el informe de cierre. El cambio local ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` quedó intacto y excluido. No se modificaron `.env`, bases, volúmenes, Decision Plugins ni publicaciones. No se fusiona con `main` ni se inicia 04C. SHA remoto GIS verificado: `0792e6716b36ddb43cb416daf0eeb1ac6924dac0`.

## GEO.1 — Ampliación territorial de operaciones geométricas GIS (completado)

### Hallazgo y estrategia geométrica

- Las operaciones `union`, `intersection` y `difference` reutilizaban la proyección métrica UTM local de los buffers. Además, rechazaban cada geometría o extensión conjunta mayor de 4° y cualquier resultado de más de 500 km. Ese tope estaba acoplado a la proyección métrica de buffers y bloqueaba las áreas provinciales y regionales válidas de GIS.
- Las superposiciones ahora transforman ambos polígonos a EPSG:3857, ejecutan GEOS en un único plano común y devuelven GeoJSON WGS84. Esta elección sigue la proyección y los segmentos rectos del mapa OpenLayers para que el resultado topológico corresponda a lo que se dibuja y selecciona en la interfaz; no declara las aristas geodésicas. El panel identifica el plano de cálculo y muestra superficie y perímetro calculados por las métricas esféricas existentes.
- Las operaciones admiten extensiones provinciales, nacionales y entre zonas UTM, siempre que los vértices estén dentro del dominio de Web Mercator y ningún segmento cruce el antimeridiano. Se admiten componentes MultiPolygon separados a ambos lados del antimeridiano; no se interpreta un segmento entre ellos como un cruce continuo. Se rechazan latitudes fuera de ±85,05112878°, donde EPSG:3857 deja de representar el territorio.
- Se conservan huecos y componentes Polygon/MultiPolygon; la intersección que solo comparte borde o vértice se informa como superficie vacía y, si GEOS devuelve componentes de menor dimensión junto con superficies, se conservan las superficies y se informa de los elementos omitidos. Los insumos no se reparan ni se mutan silenciosamente.

### Límites de entrada y separación de procesos

- Cada geometría mantiene el contrato de persistencia GIS de hasta 50.000 vértices y 6 MiB de GeoJSON; el par puede tener hasta 100.000 vértices combinados. La salida topológica mantiene el máximo de persistencia de 50.000 vértices. Continúa vigente el límite general de 8 MiB del cuerpo de petición.
- Los buffers siguen en su CRS métrico local y conservan la distancia máxima de 50 km, el máximo de extensión de 4° por lado, las latitudes soportadas y el límite de 500 km para el resultado del buffer. No se ampliaron estos topes.
- Los límites raster de análisis de terreno tampoco cambian: extensión configurada, teselas por ejecución y cantidad de píxeles proyectados continúan rechazando trabajos que excedan su presupuesto. Las respuestas API distinguen ese rechazo raster de la posibilidad de guardar la geometría vectorial y cubren tanto `/api/analysis/jobs` como `/api/terrain/jobs`.
- Los fallos distinguen entrada GeoJSON/topología inválida, complejidad excesiva, región fuera de la proyección, resultado superficial vacío y error del motor GEOS. No se relajaron la validación ni los topes de persistencia.

### Pruebas y comprobación visual

| Comprobación | Resultado |
| --- | --- |
| GIS suite backend | 141 pruebas aprobadas; 23 omitidas por requerir servicios externos. La suite se ejecutó en un contenedor sin red, con el código montado en solo lectura. Incluye extensión conjunta mayor de 4°, múltiples zonas UTM y escala nacional, antimeridiano/polos, límites de complejidad, buffers y topes raster. |
| GEO.1 geometría | 17 regresiones aprobadas para unión/intersección/diferencia, geometrías disjuntas, solo contacto, contención, huecos, componentes MultiPolygon, reutilización, antimeridiano y límites polares. |
| Integración PostGIS | 10 pruebas aprobadas contra servicios y base desechables: unión grande, persistencia, lectura, reutilización posterior, límites y regresiones API. Ninguna prueba usó la base de trabajo. |
| GIS frontend | `npm run typecheck` y `npm run build` aprobados. Se mantiene el aviso conocido de Vite sobre paquetes cartográficos mayores de 500 kB. |
| Navegador GIS, áreas guardadas 4 y 5 | La vista previa ya no rechazó el par de áreas centrales de España por superar 4°. Unión: 89.204,04 km² y 1 polígono; intersección: 7.045,74 km²; diferencia A−B: 51.573,84 km². No se confirmó «Añadir área» ni se cambió ninguna publicación. |
| Navegador GIS, MultiPolygon | Dos geometrías temporales disjuntas dieron una unión de 1.073,81 km² y 2 polígonos. Tras la comprobación, se eliminaron únicamente esas áreas temporales con autorización expresa; el panel vuelve a mostrar solo las áreas guardadas 4 y 5, sin vista previa. |
| Servicios y estado | GIS y DSS permanecieron abiertos. GIS backend y PostGIS reportaron estado saludable; se preservaron los servicios, bases, volúmenes y datos persistentes de ambos proyectos. |

### Publicación y límites conocidos

La topología de GEOS es plana en EPSG:3857 y puede tener distorsión métrica creciente a altas latitudes; no se usa esa área proyectada para presentar superficie o perímetro. Las métricas mostradas siguen siendo estimaciones esféricas. Los cruces del antimeridiano y las regiones polares requieren otro flujo y se rechazan con un mensaje explícito. Los buffers y los análisis raster conservan sus propios CRS y límites.

GIS publicó GEO.1 en `feat/gis-dss-integration`: `3f64d51` (`feat(gis): expand bounded vector overlays`) y `0ea40f1` (`test(gis): cover terrain raster validation limits`). No hubo cambios de aplicación en DSS; este commit registra el seguimiento. El cambio local ajeno y preexistente de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` sigue intacto y excluido. No se modificaron `.env`, bases de trabajo, publicaciones históricas, volúmenes, Decision Plugins, `main` ni 04C.

## GEO.1.1 — Separación de límites de complejidad de buffers y overlays (completado)

### Hallazgo y corrección

La revisión detectó que GEO.1 había vinculado `MAX_GEOMETRY_VERTICES` al límite de persistencia (50.000). Como `_load_and_validate_geometry()` es compartida, los buffers también pasaron accidentalmente de su límite previo de 10.000 a 50.000 vértices. Se añadió `MAX_BUFFER_INPUT_VERTICES = 10_000` y un máximo de entrada explícito al validador compartido. El buffer aplica el tope antes de `IsValid`, transformaciones y GEOS; la validación estructural compartida mantiene primero el rechazo seguro del máximo de persistencia. Los mensajes de complejidad ahora nombran el máximo de la operación que falla.

La revisión del antimeridiano confirmó que las entradas de buffer ya rechazaban segmentos que lo cruzan. En el resultado, una geometría generada alrededor de 179,9° se rechazaba como topológicamente inválida antes de informar del cruce. Se adelantó la comprobación de segmentos al antimeridiano en la validación de salida: la protección se mantiene y el motivo se comunica directamente. No cambió el CRS ni la semántica topológica de GEO.1.

### Límites definitivos

| Operación/contrato | Límite |
| --- | --- |
| Buffer, vértices de entrada | 10.000 |
| Overlay, vértices por geometría de entrada | 50.000 |
| Overlay binario, vértices combinados de entrada | 100.000 |
| Overlay, vértices de salida | 50.000 |
| Persistencia, vértices y tamaño por geometría | 50.000 y 6 MiB |
| Cuerpo HTTP general | 8 MiB |
| Buffer, distancia/extensión de entrada/extensión de salida | 50 km / 4° por lado / 500 km |
| Análisis raster | Sin cambios: extensiones, teselas y píxeles mantienen sus topes configurados |

### Pruebas y estado

- GIS backend completo: **144 pruebas, 23 omitidas** por requerir servicios externos. La suite corrió sin red y con código y pruebas montados en solo lectura; no hubo fallos.
- Regresiones geométricas: **18 aprobadas**. Incluyen buffer válido justo en 10.000, rechazos en 10.001 y más de 50.000 con mensaje de 10.000, overlay aceptado por encima de 10.000, rechazo overlay por encima de 50.000 con mensaje de 50.000, buffers de puntos/líneas/polígonos, antimeridiano en entrada y salida, y protecciones previas de distancia, extensión angular/métrica y raster. Las regresiones de extensión de GEO.1 siguen pasando dentro de la suite completa.
- HTTP real en una instancia backend desechable, aislada sin red externa ni base de datos, con JWT y verificador DSS sintéticos: **10.000 vértices → 200**; **10.001 → 422**, con el mensaje `el límite de entrada ... es 10,000 vértices`. No se enviaron datos al backend normal ni se accedió a ninguna base.
- Se reconstruyó y recreó únicamente el backend GIS para probar el código actual; terminó saludable. GIS frontend, PostGIS y servicios DSS siguieron activos. No se repitieron pruebas visuales, frontend o suites DSS: GEO.1.1 solo cambia límites de procesamiento en backend.
- Sin limitaciones pendientes ni cambio de UI. El antimeridiano y los límites geográficos documentados por GEO.1 se conservan.

GIS publicó GEO.1.1 en `feat/gis-dss-integration`: `aaa73ee48944e25625204a7f5e515798a920483d` (`fix(gis): preserve buffer input complexity limit`). Este registro se publica en un commit independiente de DSS. El cambio local ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` sigue excluido e intacto; no se modificaron `.env`, bases, publicaciones ni volúmenes. No se fusiona con `main` ni se inicia GEO.2, GEO.3, GEO.4 o 04C.

## GEO.2 — Diferencia simétrica y operaciones geométricas múltiples (completado)

### Alcance y semántica

GIS amplía el panel de operaciones geométricas con unión, intersección, diferencia principal menos exclusiones y diferencia simétrica. Las salidas son nuevas geometrías independientes; las originales no se alteran. Se conservan Polygon/MultiPolygon, huecos y componentes separados. Una salida sin superficie informa `result_status: "empty"` y no se puede añadir como área. Los cálculos siguen usando OGR/GEOS en EPSG:3857, con medidas de superficie y perímetro calculadas por las métricas esféricas existentes.

- Unión múltiple: `A ∪ B ∪ ...`; solapes contados una sola vez.
- Intersección múltiple: `A ∩ B ∩ ...`; el cálculo termina al aparecer una combinación vacía.
- Diferencia: `A − (B ∪ C ∪ ...)`; el primer elemento es el área principal y todos los restantes son exclusiones.
- Diferencia simétrica: `A △ B`; se limita a exactamente dos geometrías.

### Contratos y protección de recursos

- El contrato binario existente permanece en `POST /api/geometry/overlay`, con `operation`, `geometry_a` y `geometry_b`; conserva `union`, `intersection` y `difference`.
- `POST /api/geometry/overlay/multiple` acepta `{"operation":"union|intersection|difference|symmetric_difference","geometries":[...]}` en orden. Unión/intersección/diferencia necesitan 2–20 geometrías superficiales; diferencia simétrica necesita exactamente 2.
- Cada entrada acepta hasta 50.000 vértices y 6 MiB; el conjunto de entradas se limita a 100.000 vértices. La estructura, los tipos y el presupuesto combinado se validan antes de las comprobaciones topológicas; no se reparan ni simplifican entradas.
- El cuerpo HTTP mantiene su protección de 8 MiB y la ruta múltiple pasa por el mismo middleware, autenticación, permisos y sanitización de errores que las rutas existentes.
- Cada operación sucesiva limita resultados intermedios a 100.000 vértices; el resultado final mantiene el límite de persistencia de 50.000 vértices y se vuelve a validar con el contrato completo, incluidos tamaño serializado y geometría GeoJSON persistible.
- Unión de exclusiones usa `UnionCascaded()` y unión múltiple usa el mismo mecanismo eficiente. Intersección y diferencia conservan su semántica explícita y se ejecutan sin reproyectar cada resultado intermedio.
- Se mantienen EPSG:3857 y las protecciones de GEO.1 frente a segmentos que cruzan el antimeridiano y latitudes fuera de Web Mercator. Los topes de buffer (10.000 vértices, 50 km, 4° y 500 km) y los topes de análisis raster no cambian.

### Interfaz, estado y persistencia

El panel existente admite seleccionar entre dos y veinte áreas para unión/intersección; presenta selector principal y exclusiones para diferencia, y exactamente dos operandos para diferencia simétrica. Muestra superficie, perímetro, polígonos, CRS y advertencias en la vista previa. Añadir confirma una nueva área; cancelar elimina la vista previa. La identidad de la vista previa incorpora operación, orden e IDs, revisiones geométricas y contexto de proyecto/sesión. La edición o eliminación de operandos, el cambio de proyecto, el cierre del panel o respuestas asíncronas tardías invalidan la vista previa y bloquean la confirmación obsoleta. Se reutiliza el guardado GIS existente; no hubo migraciones ni cambios de aplicación DSS.

### Pruebas y validación real

| Comprobación | Resultado |
| --- | --- |
| Suite backend GIS completa | **154 pruebas ejecutadas, 0 fallidas, 24 omitidas** por requerir dependencias/servicios externos. Corrió aislada y con montajes de solo lectura. Incluye semántica múltiple, límites de vértices, resultados intermedios, vacío, entradas inválidas, antimeridiano/polos y regresiones de overlays, buffers y análisis raster. |
| Integración HTTP/PostGIS desechable | **11 aprobadas, 0 fallidas**. Base PostGIS aislada y temporal, sin volúmenes persistentes; creó, leyó y reutilizó geometrías sintéticas; comprobó compatibilidad binaria, nueva ruta y rechazo de diferencia simétrica con cardinalidad incorrecta. |
| Frontend | `npm run test:geometry-operations`: **5 aprobadas, 0 fallidas**. `npm run typecheck` y `npm run build`: aprobados. El build conserva el aviso conocido de Vite sobre un paquete cartográfico mayor de 500 kB. |
| Navegador, cuatro operaciones | En el visor temporal se ejecutaron unión con tres entradas y salida MultiPolygon (10.003,25 km²; 2 polígonos), intersección múltiple (88,18 km²; 1 polígono), diferencia A menos dos exclusiones (4.698,05 km²; 1 polígono con huecos) y diferencia simétrica de dos entradas (6.110,11 km²; 2 polígonos). También se canceló una vista previa sin añadirla. |
| Guardado, recarga y reutilización visual | Se dibujaron tres áreas sintéticas en un proyecto desechable, se generó una unión MultiPolygon de 3.179,89 km² y 2 polígonos, se añadió y guardó, y se guardaron las entradas. Tras recargar, el proyecto recuperó las cuatro geometrías como guardadas; se reutilizó el resultado junto con una de sus áreas y se observó una nueva vista previa correcta. El entorno de prueba se aisló de la base y los volúmenes de trabajo. |
| Servicios GIS/DSS | Los servicios habituales permanecieron activos; se levantaron además una API y una UI temporales conectadas solo a la base PostGIS desechable para la validación. |

### Publicación y preservación

La guía técnica GIS se actualizó para reflejar los contratos, límites y CRS vigentes. GIS publicó la implementación en `35488a1b250cdfad4dbc1013328be6d00b150f2e`, en `feat/gis-dss-integration`; este registro se publica en un commit DSS independiente de la misma rama. El cambio preexistente y ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` se conservó intacto y queda fuera del commit. No se modificaron `.env`, secretos, bases de trabajo, publicaciones históricas, Decision Plugins ni volúmenes. No se fusiona con `main` ni se inicia GEO.3, GEO.4 o 04C.

## GEO.2.1 — Coherencia de la selección de áreas en operaciones geométricas (completado)

### Causa y corrección

Al desaparecer el área principal, el selector mostraba la primera geometría disponible como alternativa mientras el estado mantenía el ID eliminado. También se normalizaba la selección solo al representarla, por lo que IDs ausentes podían ocupar plazas del límite de 20 áreas/19 exclusiones. GIS ahora normaliza y sincroniza las selecciones con las áreas disponibles: no sustituye automáticamente el principal eliminado, limpia los IDs inexistentes y duplicados, excluye el principal de las exclusiones y libera las plazas de selección. El selector muestra una opción vacía, la descripción solicita una elección explícita y no se puede generar hasta tener una selección válida. La transición a diferencia simétrica conserva una selección de más de dos para que el usuario la reduzca expresamente.

El guard de vista previa existente mantiene operación, IDs ordenados, revisiones y contexto. La eliminación o cambio de selección limpia la vista previa; la verificación de identidad y tokens del hook bloquea respuestas tardías y confirmaciones obsoletas. No se modificaron el hook ni el backend, contratos API o límites.

### Pruebas y validación

- `npm run test:geometry-operations`: **8 aprobadas, 0 fallidas**. Cubre principal y exclusiones eliminados, deduplicación, plazas liberadas y no resurrección de IDs, cambio de principal, transiciones con cardinalidades distintas, invalidación de identidad, solicitudes tardías y confirmación vigente.
- `npm run typecheck` y `npm run build`: aprobados. Se mantiene el aviso conocido de Vite sobre un paquete cartográfico mayor de 500 kB.
- Navegador en proyecto QA sintético con cuatro áreas sin guardar: al borrar el principal con diferencia abierta, el selector quedó vacío, la descripción pidió elegir un principal, las exclusiones no pudieron activarse y la generación quedó deshabilitada. Elegir otro principal retiró esa misma área de las exclusiones. Borrar una exclusión y luego un operando seleccionado de unión actualizó contadores y selecciones; después se pudo añadir y seleccionar una nueva geometría. Se retiraron todas las áreas sintéticas y no se guardó ninguna.
- La petición de vista previa desde la aplicación GIS normal devolvió `Not Found`, por lo que no se pudo comprobar en navegador la retirada de una capa de vista previa ya generada. La prueba determinista de identidad/tokens sí cubre el rechazo de una respuesta obsoleta; no se repitieron pruebas de backend/PostGIS porque no hubo cambios en esos componentes.

Los servicios normales GIS y DSS permanecieron activos; ambos frontends respondieron HTTP 200. No se modificaron datos guardados, bases, volúmenes, publicaciones, secretos ni `.env`. El cambio ajeno de `DrawingToolbar.tsx` permaneció fuera del commit. GEO.2.1 se publica en `feat/gis-dss-integration`; no se fusiona con `main` ni se inicia GEO.3, GEO.4 o 04C.

## GEO.2.2 — Backend GIS habitual y cierre de validación geométrica (completado con limitaciones)

### Causa confirmada y corrección

El proxy del frontend habitual apuntaba correctamente a `http://backend:7200`; no era un 404 del proxy ni de autenticación. La imagen del contenedor backend habitual estaba obsoleta: su OpenAPI solo registraba `POST /api/geometry/overlay`, el módulo cargado no tenía `create_multiple_overlay` y sus registros mostraban `POST /api/geometry/overlay/multiple` con 404. La comprobación de origen y sesión mostró por separado 403 sin origen permitido y 401 sin sesión DSS; esos estados no se interpretaron como ausencia de ruta.

Se reconstruyó y recreó únicamente el servicio `backend` con el Compose existente, sin reiniciar dependencias ni modificar volúmenes o datos. El contenedor `cretevalleygis-backend-1` quedó `running/healthy` con imagen `sha256:ae2f2a3b6ec19f26932129dd19c31cb39f2c611bc4778385f10bc59130a25700`. En ejecución, `create_multiple_overlay` está disponible y OpenAPI registra las rutas binaria y múltiple. El proxy GIS sigue usando el servicio `backend:7200`.

### Validación en el servicio y el navegador habituales

Con una sesión DSS legítima, el panel GIS habitual ejecutó diez solicitudes de vista previa autenticadas a `/api/geometry/overlay/multiple`; los registros del backend muestran diez respuestas HTTP 200. En el visor se observaron estos resultados:

| Operación | Resultado visible |
| --- | --- |
| Unión de tres geometrías | Válida, 9.571,92 km², 2 polígonos |
| Intersección de tres geometrías disjuntas en común | `empty`, mensaje de superficie común vacía |
| Intersección de dos geometrías solapadas | Válida, 855,9 km², 1 polígono |
| Diferencia de un principal y dos exclusiones | Válida, 2.984,28 km², 1 polígono |
| Diferencia simétrica de dos operandos | Válida, 5.991,3 km², 2 polígonos |

La vista previa se representó en el mapa y se retiró al cancelar. Al eliminar un operando de una diferencia múltiple, la vista previa desapareció y se deshabilitó la generación hasta completar una selección válida. Al eliminar el principal, el selector quedó vacío y también se deshabilitó la generación. Después se eligió explícitamente otro principal; el cambio invalidó la vista previa anterior y una nueva diferencia con dos geometrías produjo 644,77 km² y 1 polígono. Se eliminaron todas las geometrías temporales: el proyecto QA volvió a mostrar cero elementos y ninguno se guardó ni se añadió como resultado.

### Pruebas y alcance pendiente

- `npm run test:geometry-operations`: **8 aprobadas, 0 fallidas**. Incluye selección, principal y exclusiones eliminados, cambio de principal, revisión geométrica, cambio de contexto, cancelación, respuesta tardía e identidad de confirmación.
- Las comprobaciones de integración PostGIS existentes de GEO.2 (11 aprobadas) ya cubren compatibilidad binaria y cardinalidad simétrica inválida; no se repitieron porque GEO.2.2 no cambió código.
- La ruta binaria está registrada y protegida: un POST local sintético sin sesión a ambas rutas recibió 401 `A valid DSS session is required`. La interfaz normal actual solo llama a la ruta múltiple, así que no se pudo observar un cálculo autenticado contra `/api/geometry/overlay` desde el navegador sin extraer o exponer credenciales. La unión con dos operandos sí se validó visualmente por la ruta múltiple.
- No se cambió de proyecto ni se editó un operando mientras había una vista previa activa; hacerlo requería abandonar el proyecto QA sintético o cerrar la vista previa para abrir el editor. La invalidación por revisión/contexto y las respuestas canceladas o tardías permanecen cubiertas por las ocho pruebas de frontend. No se realizó una petición HTTP autenticada de cardinalidad inválida; se conserva la cobertura PostGIS existente y la interfaz deshabilita selecciones incompletas.

GIS y DSS permanecieron abiertos; el backend GIS habitual terminó saludable. No hubo cambios de código GIS ni commit GIS: `DrawingToolbar.tsx` permanece intacto y ajeno a esta tarea. Se actualiza solo este seguimiento en DSS. No se modificaron publicaciones, geometrías guardadas, bases de trabajo, `.env`, secretos o volúmenes; no se fusiona `main` ni se inicia GEO.3, GEO.4 o 04C.

## GEO.3A — Buffers interiores y exteriores (completado)

### Alcance y semántica

Se amplió el endpoint existente `POST /api/geometry/buffer` con `direction: "outward" | "inward"`; si se omite, conserva `outward` y el comportamiento anterior. `distance_m` sigue siendo una magnitud positiva. El exterior admite Point, LineString, Polygon y MultiPolygon y mantiene la superficie original; el interior solo admite Polygon y MultiPolygon y pasa una distancia negativa a OGR/GEOS. Los huecos se amplían, los componentes pueden desaparecer y una superficie puede separarse en varios polígonos. No se reparan ni simplifican geometrías.

La respuesta declara dirección y `result_status` (`success` o `empty`). Un resultado válido solo puede ser Polygon/MultiPolygon; una reducción que elimina la superficie devuelve explícitamente `geometry: null`, `result_geometry_type: null` y una advertencia, sin botón para añadir. No se requiere migración ni se cambian contratos de DSS.

### Backend, límites e interfaz

Se reutilizan GDAL/OGR/GEOS y el CRS métrico local UTM seleccionado para el área. La operación es plana en dicha proyección; no se presenta como buffer geodésico global ni usa EPSG:3857 para calcular distancias. Se mantienen los límites: 10.000 vértices de entrada, distancia máxima de 50 km, 4° por lado, extensión métrica de salida de 500 km, persistencia de 50.000 vértices y 6 MiB, y cuerpo HTTP de 8 MiB. Se valida la salida métrica, su transformación y el GeoJSON serializado; los excesos se rechazan con error comprensible. Continúan los rechazos de regiones polares y cruces del antimeridiano.

La ficha existente ofrece Exterior/Interior solo en superficies y únicamente Exterior para puntos/líneas. La vista previa muestra métricas de superficie solo cuando proceden, diferencia con signo verbal, perímetro, número de polígonos, distancia, dirección y CRS. La identidad incluye elemento, revisión, tipo, dirección, distancia y contexto; los cambios, cancelaciones y respuestas tardías invalidan el resultado y la confirmación vuelve a verificar la identidad. El resultado se incorpora como elemento independiente y sigue el guardado existente, sin cambiar el origen.

### Pruebas y validación

- Backend GIS completo: `unittest discover -s /app/tests -v`, **166 casos, 26 omitidos por requerir una API/PostGIS/datos externos configurados, resto aprobado**. Incluye las regresiones unitarias de distancias, áreas, huecos, desaparición y división de componentes, tipos, CRS, antimeridiano, regiones polares y complejidad.
- Integración HTTP en backend y PostGIS desechables: **2/2 aprobadas**. Cubren compatibilidad sin `direction`, interior/exterior, resultado vacío, tipos/distancias inválidos, sesión ausente, límite HTTP de 8 MiB, guardado, recarga, preservación del origen y reutilización del resultado en unión múltiple. La base temporal no usó volúmenes; se retiró al terminar.
- Frontend: `npm run test:geometry-buffer` **4/4**, `npm run test:geometry-operations` **8/8**, `npm run typecheck` y `npm run build` aprobados. Vite mantiene el aviso de paquete cartográfico mayor de 500 kB.
- GIS habitual, con sesión DSS legítima: se observaron en el mapa buffers exteriores de punto, línea y polígono, una reducción interior, el cambio de un polígono con cuello estrecho a **dos componentes**, el resultado vacío para una superficie pequeña, y la retirada inmediata de la vista previa al cambiar distancia o dirección y al cancelar. La UI omitió el área original de punto/línea y mostró el CRS; se corrigió una advertencia vacía duplicada detectada durante esta revisión.
- Validador visual aislado con autenticación DSS legítima y PostGIS temporal: una superficie sintética con hueco produjo un buffer interior cuyo hueco aumenta; se añadió como área, se guardó, se recargó desde la base temporal y se reutilizó en la vista previa de unión GEO.2. Se descartó toda la base temporal. En GIS habitual se usó el proyecto QA vacío solo con elementos locales sin guardar; al terminar se descartaron en la interfaz y el proyecto volvió a mostrar cero elementos.

Las comprobaciones visuales de GEO.2 sobre edición de operandos durante una vista previa y cambio de proyecto, así como las comprobaciones HTTP autenticadas de cardinalidad inválida que quedaron pendientes, se mantienen previstas para GEO.4 y **no se declaran realizadas en GEO.3A**. Tampoco se ejecutaron suites que requieren los datos raster externos; las pruebas omitidas conservan sus razones.

### Publicación y datos

El backend GIS habitual se reconstruyó y recreó sin reiniciar dependencias; la PostGIS y los volúmenes normales se conservaron. Se verificaron desde el navegador solicitudes autenticadas reales y representación de resultados en el mapa. El frontend GIS y DSS permanecen abiertos. No se guardaron geometrías de prueba en proyectos habituales, ni se alteraron datos de trabajo o publicaciones históricas. Se conserva sin incluir el cambio local ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx`.

Commit GIS de GEO.3A publicado en `feat/gis-dss-integration`: `f25737b8f6108437ec122998c376e678467a9784`. Este registro queda publicado en el commit DSS que incorpora esta sección. No se fusiona con `main` ni se inicia GEO.3B, GEO.3C, GEO.3D, GEO.4 o 04C. GEO.3B queda a la espera de la revisión externa indicada en el encargo.

## GEO.3B — Envolvente convexa (completado)

### Alcance y contrato

Se añadió `POST /api/geometry/convex-hull`, con un cuerpo `{"geometries":[...]}` independiente de los contratos de overlays. Admite entre 1 y 20 geometrías GeoJSON `Point`, `LineString`, `Polygon` o `MultiPolygon`. OGR/GEOS calcula `ConvexHull()` de una colección reunida, sin unión topológica previa, buffer artificial, modificación de los originales ni algoritmo geométrico propio. El resultado correcto es Polygon, independiente y persistible. Unión, intersección, diferencia y diferencia simétrica permanecen limitadas a superficies con sus cardinalidades anteriores.

La topología se define en el plano EPSG:3857 del mapa; no es convexidad geodésica. La envolvente puede cubrir territorio adicional, rellenar huecos y eliminar concavidades. Superficie y perímetro visibles siguen usando las estimaciones esféricas existentes. Se mantienen los rechazos del dominio Web Mercator y de entradas que cruzan el antimeridiano; también se rechaza una envolvente cuyos segmentos transformados introduzcan un nuevo cruce, sin envolver o partir el globo.

Cada entrada conserva el máximo de persistencia de 50.000 vértices y 6 MiB; el total se limita a 100.000 vértices. La salida permite hasta 50.000 vértices y 6 MiB, se valida con el contrato completo de persistencia y el cuerpo HTTP sigue limitado a 8 MiB. No se reparan, simplifican ni truncan geometrías. Una envolvente degenerada Point/LineString devuelve HTTP 200, `result_status: "empty"`, geometría nula y advertencia; la interfaz no ofrece añadirla. Los errores de entrada siguen siendo 422 y la indisponibilidad de GEOS conserva 503.

El panel permite una o varias geometrías, indica su tipo y cantidad, comunica brevemente la expansión territorial y conserva superficies al pasar de Convex Hull a un overlay, retirando puntos y líneas con aviso. El flujo normal muestra la superficie, perímetro, polígonos, CRS y vértices de salida (incluido el cierre del anillo); confirma un área independiente mediante `addSurfaceGeometryFromGeoJSON()`. No se cambió código DSS ni el contrato de referencias geográficas: los resultados pueden guardarse, recuperarse y reutilizarse mediante los flujos GIS existentes.

### Pruebas y evidencia

- Backend GIS completo: **178 pruebas; 28 omitidas** por requerir servicios externos, raster o una base PostGIS configurada; el resto aprobó. Las regresiones GEO.3B unitarias de geometría fueron **45/45**.
- HTTP/PostGIS desechable: **2/2 aprobadas**. Cubren autorización y control de origen, cardinalidad y sanitización, límite HTTP de 8 MiB, rechazo de puntos en overlays existentes, geometría degenerada, escritura/lectura del resultado y reutilización en overlay/buffer con fuentes originales intactas. La base temporal no utilizó volúmenes y se retiró al terminar.
- Frontend: `npm run test:geometry-operations` **9/9**, `npm run test:geometry-buffer` **4/4**, `npm run typecheck` y `npm run build` aprobados. Vite conserva su aviso existente sobre paquetes cartográficos mayores de 500 kB.
- GIS habitual, con sesión legítima, ejecutó solicitudes reales autenticadas a la nueva ruta; ocho respuestas quedaron registradas como HTTP 200. El backend se reconstruyó y recreó sin reiniciar DSS, PostGIS, QGIS ni otros servicios; OpenAPI publica la ruta y el contenedor quedó saludable con la imagen `sha256:45885daae3850e1a4deb434e4389a4fa989dc1ff49ac14b4892bb5d69aa89195`.
- Navegador integrado: un área cóncava pasó de 1.049,44 km² a una envolvente de 1.400,46 km²; dos superficies disjuntas dieron 6.218,37 km², 1 polígono y 8 vértices contando el cierre; tres puntos dieron un polígono; una línea no colineal dio un polígono; y una mezcla de dos superficies, punto y línea produjo 11.856,5 km². Un único punto mostró estado vacío sin botón de incorporación. La selección mixta cambió a unión conservando dos superficies y retirando dos elementos incompatibles. Al eliminar un operando durante una vista previa, esta se retiró y la operación quedó deshabilitada por cardinalidad. También se confirmó el resultado de dos superficies como área nueva independiente, sin guardarlo.
- Tras la comprobación se retiraron todas las geometrías sintéticas sin guardar; el proyecto QA volvió a **0 elementos**. No se cambió ninguna geometría persistida ni publicación. Las pestañas GIS y DSS permanecieron abiertas.

### Seguimiento y publicación

La validación de persistencia y reutilización se ejecutó en PostGIS desechable; deliberadamente no se guardó ni recargó ningún resultado en la base de trabajo. Siguen pendientes para GEO.4 la edición de un operando durante una solicitud activa, el cambio de proyecto con una vista previa activa y la prueba HTTP autenticada de cardinalidad inválida en el endpoint binario de overlays que se anotaron en GEO.2.2. La eliminación de un operando con una vista previa visible sí quedó comprobada en GEO.3B. No se inicia GEO.3C, GEO.3D, GEO.4 ni 04C.

GIS publicó GEO.3B en `feat/gis-dss-integration`: `e37a63e28040061f4a193f2f739b4c52793a7530` (`feat(gis): add convex hull geometry operations`). Este registro se publica en el commit DSS que incorpora esta sección. El cambio local ajeno y preexistente de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` se conservó intacto y excluido. No se modificaron secretos, `.env`, bases o volúmenes habituales, Decision Plugins, `main` ni publicaciones históricas. GEO.3B se detiene aquí a la espera de revisión externa antes de GEO.3C.

## GEO.3C — Simplificación con preservación topológica (completado)

### Operación y contrato

GIS incorpora `POST /api/geometry/simplify`, que acepta exactamente una geometría GeoJSON `Polygon` o `MultiPolygon` y una tolerancia positiva, finita y de hasta 50.000 m proyectados. La ruta ejecuta `OGR Geometry.SimplifyPreserveTopology()` de GEOS sobre una copia transformada a EPSG:3857; no emplea simplificación sin preservación, algoritmos propios ni reparación automática. La geometría original no se modifica.

La respuesta declara operación, geometría y tipo, estado, EPSG de cálculo, tolerancia, número de vértices antes y después y advertencias. El resultado debe ser válido, no vacío, mantener el mismo tipo y número de componentes, y preservar el número de huecos asociado a cada componente. La validación se repite tras serializar a GeoJSON. La simplificación no promete conservar área, perímetro, contención, límites compartidos ni distancias terrestres: la tolerancia se mide en el plano Web Mercator y su distorsión depende de la latitud. Un segmento que introduzca un cruce incompatible del antimeridiano se rechaza.

Se mantienen los límites de persistencia de 50.000 vértices y 6 MiB para entrada y salida, y el límite de 8 MiB del cuerpo HTTP. Las solicitudes inválidas devuelven 422 y la ausencia de la primitiva GEOS, 503. La ruta usa la autenticación, el control de origen y la sanitización compartidos. La UI exige una sola superficie; al cambiar desde una operación múltiple conserva la selección para que el usuario la reduzca expresamente. Ofrece m/km, informa el máximo y muestra tolerancia, EPSG, vértices retirados y reducción, cambios estimados de superficie y perímetro, componentes y advertencias. Un resultado sin reducción puede previsualizarse, pero no añadirse. Cambiar parámetros, geometría, revisión u operación invalida la vista previa y las respuestas tardías; confirmar añade una geometría independiente a través del flujo ya existente.

### Pruebas y validación

- Regresiones GIS de geometría: **63/63 aprobadas**. Cubren reducción y caso sin reducción, Polygon y MultiPolygon, concavidad, huecos y asignación a componentes, geometrías nacionales que atraviesan zonas UTM, detalles estrechos, tolerancias inválidas y máximas, límites de complejidad, antimeridiano y resultados de motor inválidos.
- Backend GIS completo en contenedor sin montar datos de trabajo: **188 pruebas, 29 omitidas** por servicios externos, PostGIS o datos raster; el resto aprobó.
- Integración HTTP con API y PostGIS desechables: **16/16 aprobadas**, incluyendo autenticación, origen permitido, validación de esquema, sanitización, límite HTTP, persistencia, recarga y reutilización del resultado. Los contenedores temporales se retiraron; no se usó ningún volumen de datos habitual.
- Frontend: `npm run test:geometry-simplification` **5/5**, `npm run test:geometry-operations` **9/9**, `npm run test:geometry-buffer` **4/4**, `npm run typecheck` y `npm run build` aprobados. Vite mantiene el aviso conocido de paquetes cartográficos mayores de 500 kB.
- Navegador GIS habitual, proyecto QA sintético y sesión activa: una superficie compleja se redujo de **25 a 5 vértices** (80 %), con superficie estimada de 2.010,56 a 1.741,20 km² y perímetro de 244,59 a 166,91 km. Se comprobó que la geometría fuente permaneció disponible y que el resultado se añadió como figura independiente sin guardar. Cambiar tolerancia retiró la vista previa; la conversión de metros a kilómetros conservó su equivalencia. Cambiar a simplificación desde una selección de dos superficies mantuvo ambas y dejó la generación inhabilitada hasta reducirla manualmente a una.
- Una diferencia sintética entre cuadrados produjo un área con hueco: a 5 km la vista previa indicó **10 vértices, sin reducción**, superficie y perímetro sin cambios, y deshabilitó la incorporación. La unión de dos cuadrados disjuntos produjo un `MultiPolygon` de **dos componentes**; su vista previa a 1 km mantuvo ambos componentes y 10 vértices, también sin reducción. La selección de un componente o hueco distinto queda además cubierta por las pruebas de backend.
- Se retiraron las siete geometrías sintéticas sin guardar y GIS volvió a **0 elementos**. DSS y GIS respondieron en sus pestañas y permanecen abiertas. El backend GIS habitual quedó saludable con la imagen `sha256:195d423d8dd2fa75451d13bbda630646fda7a7254b879425e58d0b22a109ff0a`; se verificó HTTP 200 para salud y frontends, y OpenAPI incluye la ruta nueva.

### Seguimiento y publicación

La documentación técnica GIS está en `CreteValleyGIS/docs/manual-desarrollo.md`. El cambio local ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` sigue sin incluirse ni alterarse. No se modificaron las bases ni los volúmenes habituales, `.env`, secretos, geometrías persistidas, publicaciones históricas o Decision Plugins. Se conservan para GEO.4 los casos de cambio de proyecto/edición durante una solicitud activa y la verificación HTTP autenticada del endpoint binario de overlays que ya estaban anotados en GEO.2.2. No se fusiona con `main` ni se inicia GEO.3D, GEO.4 o 04C; GEO.3C se detiene aquí para revisión externa antes del siguiente hito.

GIS publicó GEO.3C en `feat/gis-dss-integration`: `8af1a21a10f6487b403962ded85ae94ba5f2b47b` (`feat(gis): add topology-preserving geometry simplification`). Este registro se publica en un commit DSS independiente de la misma rama. No se inicia el siguiente hito hasta completar la revisión externa.

## GEO.3C.1 — Conservación del MultiPolygon de un componente (completado)

### Causa y corrección

La revisión confirmó que el serializador genérico extrae los componentes de una superficie y entrega directamente como `Polygon` el único componente que encuentra. Por separado, la versión GDAL/OGR instalada también devuelve `Polygon` al aplicar `SimplifyPreserveTopology()` a un `MultiPolygon` válido de un componente, incluso cuando conserva un hueco. Para dos componentes devuelve `MultiPolygon`. La comprobación de tipo de GEO.3C detectaba la discrepancia correctamente, pero rechazaba ese resultado válido.

La simplificación reenvuelve de forma segura el `Polygon` devuelto por GEOS en un contenedor OGR `MultiPolygon` cuando la fuente era un MultiPolygon de un componente. `AddGeometry()` conserva las coordenadas y anillos de la copia simplificada. El serializador reutilizado tiene ahora una opción de conservar el contenedor; solo se activa desde la ruta de simplificación para entradas MultiPolygon. Así se mantiene el tipo GeoJSON tras serializar tanto si GEOS devuelve Polygon como MultiPolygon. La comprobación posterior sigue validando tipo, componente, huecos y recuento de vértices. No cambia el comportamiento de Polygon ni las respuestas de overlays, envolvente convexa o buffers.

### Pruebas y validación

- Cinco pruebas backend dirigidas pasaron: MultiPolygon de un componente complejo con simplificación efectiva, mismo caso sin reducción, Polygon ordinario, MultiPolygon de dos componentes con hueco y el contrato de respuesta existente de los dos endpoints de overlay. La prueba del caso complejo compara las coordenadas serializadas con la salida OGR sin envolver y verifica que el envoltorio no altera coordenadas ni hueco.
- Suite completa GIS: **192 pruebas; 30 omitidas** por requerir servicios externos, PostGIS o datos raster; todas las restantes aprobaron.
- API y PostGIS desechables: **17/17 pruebas de integración aprobadas**. La nueva prueba envió un MultiPolygon con anillo exterior complejo y un hueco a `POST /api/geometry/simplify`; recibió HTTP 200 y GeoJSON MultiPolygon de un componente con los recuentos correctos y reducción efectiva. Guardó el resultado, lo recuperó como MultiPolygon y lo reutilizó en la unión de un overlay. La geometría original se recuperó idéntica y los endpoints binario y múltiple de overlay conservaron su contrato de seis campos. No se montaron volúmenes de datos; solo se usaron montajes de solo lectura para scripts y fixtures, y los contenedores temporales se retiraron automáticamente.
- El backend GIS habitual se actualizó reconstruyendo y recreando solo `backend` con `docker compose up -d --no-deps backend`. Quedó saludable; `/health` y OpenAPI respondieron HTTP 200 y OpenAPI conserva `/api/geometry/simplify`. GIS y DSS respondieron HTTP 200. PostGIS mantuvo el mismo contenedor (`bea5344747a13c52d973061ceb3ef35e9e46e7bb684c58662574d319f7b9bf70`) y el volumen `cretevalleygis_postgis_data`.

### Documentación y publicación

GIS actualizó `CreteValleyGIS/docs/manual-desarrollo.md` con el comportamiento de GDAL/GEOS y la conservación del envoltorio MultiPolygon. No hubo cambios de frontend. No se escribieron geometrías sintéticas en los proyectos habituales ni se alteraron datos reales, publicaciones históricas, `.env`, secretos o credenciales. `DrawingToolbar.tsx` sigue como único cambio local ajeno y permanece excluido.

GIS publicó GEO.3C.1 en `feat/gis-dss-integration`: commit `e922dd63d2f0eff101da14f8d2fe2559a3a35a9a` (`fix(gis): preserve single-component multipolygon simplification`). Este registro se publica en un commit DSS independiente. No se fusiona con `main` ni se inicia GEO.3D, GEO.4 o 04C; GEO.3C.1 se detiene aquí a la espera de revisión externa.

## GEO.3D.0 — Viabilidad del motor local de división (completado)

La revisión técnica aprobó la división local con OGR/GEOS, sin dependencia de `ST_Split`, Shapely ni una librería nueva. En el entorno GIS, GDAL **3.8.4** y GEOS **3.12.1** exponen la unión de linework consigo mismo como operación de noding; `Polygonize()` genera las caras resultantes. GEO.3D.0 no modificó código ni datos: su diseño se implementó en GEO.3D.1 y los cambios de estabilidad encontrados al medir anillos densos se registran a continuación.

## GEO.3D.1 — Motor geométrico y API de división de superficies (completado)

### Motor y contrato

GIS incorpora `POST /api/geometry/split`. Acepta una superficie `Polygon` o `MultiPolygon` y de 1 a 20 cortadores `LineString`/`MultiLineString`; el esquema Pydantic prohíbe campos adicionales. `MultiLineString` solo se admite en esta operación y no amplía los tipos persistibles. Una respuesta efectiva entrega una lista determinista de `Polygon` WGS84 independientes, con `piece_index`, `vertex_count`, recuentos de superficie fuente y CRS de procesamiento `EPSG:3857`. No crea identificadores de persistencia ni guarda el resultado. Una tangencia, contacto puntual, corte exterior o linework que no cierra caras devuelve HTTP 200 `no_split`, lista vacía y advertencias; no presenta la fuente como pieza nueva.

El motor valida estructura, posición, geografía, topología y presupuestos antes de las operaciones caras. Proyecta copias a EPSG:3857 y añade al linework los anillos completos del límite y las líneas originales. GEOS nodifica y disuelve cruces y segmentos coincidentes mediante `Union(linework, linework)`; `Polygonize()` obtiene las caras candidatas y el motor filtra las que pertenecen a la superficie. La intersección corte–superficie se conserva para detectar contactos lineales y construir advertencias, pero no se usa como coordenadas de conexión: las pruebas densas mostraron brechas subnanométricas al calcular extremos en una operación y volver a nodificarlos en otra. El noding conjunto de las líneas originales y el borde conecta los extremos exactamente y no aplica snap, desplazamiento, prolongación ni reparación silenciosa. Los cortes abiertos no cierran una cara por sí solos. Los componentes no divididos de un MultiPolygon se incluyen cuando otra componente sí se divide.

Se validan piezas no vacías, Polygon válido, área positiva, pérdida, expansión, diferencia simétrica, solapamiento y desplazamiento del envelope, antes y después de serializar como GeoJSON persistible y reproyectar. La tolerancia de área es `min(0,001, max(1e-12, source_area × 1e-12)) m²`; el desplazamiento de los extremos del envelope no puede superar `1e-6 m`. La comparación suma de áreas–unión solo es señal positiva de solapamiento: si rebasa la tolerancia se confirma con intersecciones entre piezas, ordenadas por envelope. Las pruebas con anillos densos mostraron que la diferencia puede ser ligeramente negativa por el cálculo de área; la detección real no usa esa diferencia negativa como fallo y mantiene separadas las comprobaciones de cobertura, expansión y diferencia simétrica. Las pruebas negativas inyectan pérdida, expansión y piezas solapadas y verifican rechazo.

| Presupuesto | Límite |
| --- | ---: |
| Geometrías de corte / líneas internas agregadas | 20 |
| Vértices de superficie / salida agregada | 50.000 posiciones entre todas las piezas |
| Vértices de corte agregados | 10.000 |
| Persistencia individual por pieza | 50.000 posiciones y 6 MiB de GeoJSON |
| Vértices intermedios | 100.000 |
| Caras candidatas y piezas | 100 |
| JSON de salida agregado | 6 MiB entre todas las piezas |
| Cuerpo HTTP | 8 MiB |

El backend aplica autenticación, control de origen, sanitización de errores y límite HTTP compartidos; ausencia de sesión devuelve 401, origen rechazado 403, cuerpo excesivo 413, entrada o resultado incompatible 422 y motor no disponible/ocupado 503. Se serializa la operación de división por proceso con un bloqueo no concurrente. El endpoint no usa PostGIS para calcular ni escribe en la base; las piezas pueden persistirse individualmente mediante el API de geometrías existente. No hay migración ni interfaz en este hito.

### Pruebas y rendimiento

- Suite completa GIS, ejecutada sobre código final en contenedor de solo lectura, con red desactivada, una CPU y 768 MiB: **209 pruebas, 32 omitidas por requerir servicios externos/datos configurados; restantes aprobadas**. Incluye cortes verticales, horizontales, diagonales, cruzados y cerrados; huecos; contactos sin división; Polygon/MultiPolygon; presupuesto de entrada/intermedio/salida; piezas estrechas; extensiones nacionales y alta latitud; serialización; regresiones de operaciones geométricas anteriores. Se añadió regresión de noding y conservación a **45.000 vértices**. Los avisos OGR de autointersección corresponden a fixtures inválidos deliberados; el benchmark del motor no produjo advertencias SWIG.
- API/PostGIS temporal: **19/19 pruebas aprobadas** en red interna desechable y base respaldada solo por tmpfs. Se verificaron éxito y `no_split`, OpenAPI, esquema estricto, cardinalidad, 401/403/413/422 y sanitización. Cada pieza se guardó individualmente, se recuperó y se unió; diferencias en ambas direcciones confirmaron reconstrucción de la fuente y esta permaneció intacta. También se reutilizaron piezas en envolvente convexa, buffer, simplificación y overlays. La autenticación usó JWT y proveedor DSS de fixture con secretos efímeros. Contenedores, red y base temporales se retiraron.
- Rendimiento progresivo aislado, polígono regular y un corte: 1.000 vértices → **0,043 s / 77,3 MiB RSS**, dos piezas y 1.005 vértices; 10.000 → media de **0,377 s** en cinco repeticiones / 104,0 MiB, resultado estable; 25.000 → **1,911 s / 132,7 MiB**; 45.000 → **4,803 s / 174,5 MiB**, dos piezas y 45.005 vértices. Un caso de 48.000 vértices se rechazó de forma segura al superar 100.000 vértices en la diferencia simétrica tras serialización (2,163 s / 179,5 MiB). La memoria es el máximo RSS del proceso, no una medición aislada de GEOS. Son mediciones sintéticas, no un compromiso de latencia; la complejidad de intersecciones y validación puede reducir el límite efectivo por debajo de 50.000.

### Validación del entorno habitual, documentación y límites

Después de aprobar pruebas se reconstruyó y recreó únicamente `backend` GIS. Quedó saludable; `/health`, OpenAPI, GIS frontend (`5177`) y DSS frontend (`5173`) devolvieron HTTP 200. OpenAPI registra `/api/geometry/split` y los hashes del código ejecutado coinciden con el checkout: `geometry_operations.py` `1c30ecd08b285b3c7e467e2f19844ca5682c80f460d3c75eeeb7e8b52182a3bc`; `main.py` `ee353670139e9d68467d030dbf5845366be97eed952332af7719b28fb405f79d`. Se conservó el contenedor PostGIS `bea5344747a13c52d973061ceb3ef35e9e46e7bb684c58662574d319f7b9bf70` y el volumen `cretevalleygis_postgis_data`; los frontends y el backend DSS conservaron su identidad.

No se envió una petición sintética autenticada al backend habitual porque eso requeriría utilizar una sesión privada o cargar credenciales de los archivos `.env`. La ejecución HTTP/PostGIS completa se validó con autenticación de prueba contra servicios desechables. No procede revisión visual todavía: GEO.3D.1 no añade UI; queda prevista para el hito de interfaz. Se actualizaron `CreteValleyGIS/docs/manual-desarrollo.md` y este seguimiento. `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` continúa como cambio local ajeno y queda fuera de publicación. No se cambiaron `.env`, secretos, datos persistidos, publicaciones, bases ni volúmenes habituales.

Siguen pendientes para GEO.4 las comprobaciones visuales de GEO.2 durante edición de operandos/vista previa y cambio de proyecto, y las solicitudes HTTP autenticadas de cardinalidad inválida que ya estaban anotadas en GEO.2.2. Este hito no las declara realizadas. Tampoco se fusiona con `main` ni se inicia GEO.3D.2, GEO.3D.3, GEO.3D.4, GEO.4 o 04C.

GIS publicó GEO.3D.1 en `feat/gis-dss-integration`: commit `ef663d4b743199351abd36303e47de0f7231492a` (`feat(gis): add bounded polygon splitting operations`). Este seguimiento se publica en un commit DSS independiente. La rama queda a la espera de revisión externa antes de iniciar GEO.3D.2.

## GEO.3D.1.1 — Robustez del noding y validación de particiones (completado)

### Complejidad antes del noding

La revisión identificó que los límites de vértices por sí solos no acotaban las interacciones cuadráticas de una línea con muchos segmentos retrazados o de envelopes coincidentes. Antes de proyectar, intersectar cortes con la superficie o nodificar, GIS ahora estima las interacciones con un barrido de envelopes de segmentos del corte y de los anillos exteriores e interiores de la fuente. El estimador incluye encuentros de una línea consigo misma, no calcula intersecciones exactas ni materializa parejas y detiene la solicitud al rebasar **250.000 comparaciones** o **10.000 parejas candidatas**. Los rechazos conservadores dan HTTP 422 comprensible y no exponen coordenadas. Las pruebas instrumentadas confirman que el rechazo ocurre antes de `Intersection`, `Union` o `Polygonize`.

El coste del estimador quedó acotado y medido para cortes densos normales y patológicos. Este preflight limita su propio trabajo, no es un límite absoluto de memoria o duración durante las operaciones posteriores de GEOS; la comprobación de 100 caras también ocurre después de que `Polygonize()` devuelve el resultado.

### Integridad de las piezas y serialización

La validación de solapamiento ahora examina independientemente todas las parejas de hasta 100 piezas cuyos envelopes se cruzan en ambos ejes, aunque el residuo entre la suma de áreas y la unión sea negativo por redondeo. La suma de superficies usa `math.fsum()` como comprobación independiente. Las intersecciones de área cero permiten piezas con bordes o vértices compartidos; las piezas con envelopes coincidentes se contrastan por WKB y, cuando su intersección cae bajo la tolerancia, por diferencia simétrica topológica para identificar duplicados diminutos sin rechazar un mero residuo pequeño.

Tras convertir cada pieza a GeoJSON WGS84, GIS vuelve a leerla y verifica que siga siendo un `Polygon` válido, sus coordenadas geográficas, el antimeridiano y el dominio de latitud de Web Mercator antes de reproyectar y comprobar de nuevo la partición. No se alteró el contrato de la API, ni se añaden mínimos de área, reparación o filtrado de piezas positivas.

### Pruebas y mediciones

- Pruebas focalizadas del motor: **74/74 aprobadas**.
- Suite completa del backend GIS: **216 ejecutadas, 32 omitidas y el resto aprobadas**. Los avisos de autointersección proceden de fixtures inválidos; apareció además un aviso benigno de consulta de persistencia con SQLSTATE 42601.
- Integración HTTP/PostGIS desechable: **19/19 aprobadas**, incluido el HTTP 422 sanitizado por exceso de interacciones y los casos previos de división, persistencia, recarga, reconstrucción y reutilización. Los servicios, red y datos de esta integración se eliminaron al finalizar.
- Las pruebas de regresión cubren cortes sencillos sobre límites densos, la regresión de 45.000 vértices, varias líneas cruzadas, autocruces, líneas duplicadas, huecos, límites de comparaciones/candidatas, rechazos antes de primitivas GEOS costosas, solapes con residuo de área negativo y múltiples residuos sub-tolerancia, duplicados diminutos con anillo en orden inverso, bordes y vértices compartidos, y validación del GeoJSON serializado. La integración HTTP ejercita además el flujo desechable de persistencia y recuperación ya existente.

Medición sintética progresiva, aislada a una CPU y 768 MiB; el RSS es el pico del proceso y no memoria exclusiva de GEOS:

| Vértices / segmentos | Comparaciones / candidatas | Preflight | Operación completa | Pico RSS |
| ---: | ---: | ---: | ---: | ---: |
| 1.000 | 999 / 2 | 0,0059 s | 0,0471 s | 76,7 MiB |
| 10.000 | 9.999 / 2 | 0,0292 s | media 0,4154 s (5 ejecuciones) | 104,9 MiB |
| 25.000 | 24.999 / 2 | 0,0761 s | 2,0995 s | 133,4 MiB |
| 45.000 | 44.999 / 2 | 0,1432 s | 5,0935 s | 180,1 MiB |

Un corte retrazado de 2.001 vértices fue rechazado al superar 10.000 candidatas en 0,0151 s (75,0 MiB RSS); otro corte de 3.000 vértices superó 250.000 comparaciones en 0,0333 s (75,4 MiB RSS). Son datos sintéticos, no garantías de latencia; los envelopes pueden sobreestimar interacciones geométricas reales.

### Servicio, alcance y publicación

Después de las pruebas se reconstruyó y recreó únicamente el backend GIS habitual. En esa validación el backend quedó saludable, `/health` y OpenAPI respondieron HTTP 200 y la especificación incluyó `/api/geometry/split`; los hashes desplegados de `geometry_operations.py` y `main.py` coincidieron con el código probado. GIS y DSS frontends respondieron HTTP 200. PostGIS conservó el mismo contenedor y volumen. En esta reanudación, el acceso local de lectura a Docker y a los puertos localhost está bloqueado por el entorno de ejecución, por lo que no se pudo repetir esa consulta de estado; no se modificaron servicios en esta sesión.

No se envió una petición sintética autenticada al servicio habitual para evitar usar una sesión privada o credenciales de `.env`; el flujo HTTP completo se probó con autenticación de fixture en servicios efímeros. No hubo cambios de UI. Se actualizaron `CreteValleyGIS/docs/manual-desarrollo.md` y este seguimiento. `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` sigue como cambio local ajeno y se excluye del commit. No se modificaron `.env`, secretos, datos persistidos, publicaciones históricas, bases ni volúmenes.

Este hito no resuelve ni declara completadas las comprobaciones aún pendientes para GEO.4. No se inicia otro hito, no se fusiona con `main` ni se comienza 04C; GEO.3D.1.1 queda a la espera de revisión externa.

GIS publicó GEO.3D.1.1 en `feat/gis-dss-integration`: commit `f69cf9e` (`fix(gis): strengthen split complexity and partition validation`). Este registro se publica en un commit DSS independiente de la misma rama.

## GEO.3D.2 — Interfaz y captura de líneas de corte temporales (completado)

### Estado inicial y alcance

Se recuperó la rama `feat/gis-dss-integration` en ambos repositorios, con heads locales y remotos iguales a los checkpoints indicados: GIS `f69cf9e056c4eed33feaa2b067610eaf52570fb2` y DSS `86a5dd3390e64bf1f17305dff12c2e4d2ebe8bc9`. Se encontró únicamente el cambio ajeno previo de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx`; se preservó y excluyó de la publicación. GEO.3D.2 añadió la interfaz local de preparación y captura. No cambió backend, API, persistencia, límites ni datos del proyecto.

### Funcionalidad y arquitectura

- `useGeometrySplit` mantiene una fuente/capa OpenLayers y una interacción Draw LineString temporales, estables y fuera de `drawingTools.elements`. `GeometrySplitPanel` permite elegir una superficie Polygon/MultiPolygon, iniciar/terminar, cancelar, deshacer un vértice, encuadrar/eliminar cortes y limpiar la colección. Se muestran nombre, tipo, área y presupuestos.
- Los cortes pueden ser abiertos, quebrados, cerrados, cruzados y comenzar o terminar fuera del área; no se recortan, prolongan, ajustan ni reparan. Se serializan como LineString 2D WGS84.
- El máximo de 20 líneas y 10.000 vértices agregados se aplica también mientras se dibuja; se requieren dos posiciones distintas. Se validan coordenadas finitas, dominio Web Mercator y cruce del antimeridiano. Eliminar cortes recupera presupuesto; IDs y nombres no se reciclan durante la sesión.
- La identidad preparada incorpora ID/tipo/revisión de superficie, proyecto o espacio temporal, generación de sesión, revisión de colección y coordenadas/IDs de los cortes. La instantánea `geometry`/`cut_lines` es validada y profunda. No se envía al backend ni produce piezas en este hito.
- App arbitra la exclusión con dibujo ordinario, edición, selección, medición e inspector. El panel/cambio de pestaña, la herramienta ordinaria, 3D, visor aislado, proyecto, sesión, fuente y ciclo de vida de mapa cierran la interacción y limpian el estado temporal. `MapView` recibe la capa estable auxiliar. `DrawingToolbar.tsx` permanece intacto y no se añadió dependencia.

### Pruebas y validación visual

- `npm run test:geometry-split`: **7/7 aprobadas** (líneas válidas/inválidas, límites y recuperación de presupuesto, WGS84/antimeridiano, Polygon/MultiPolygon en la instantánea, invalidación de identidad y copias profundas). Son pruebas puras; no se presentan como pruebas del ciclo de vida real de OpenLayers.
- Regresiones existentes: `test:geometry-operations` **9/9**, `test:geometry-buffer` **4/4** y `test:geometry-simplification` **5/5** aprobadas. `npm run typecheck` y `npm run build` terminaron correctamente. Vite conserva su aviso sobre chunks JavaScript mayores de 500 kB.
- Validación visual real en GIS sobre `Proyecto QA integración DSS-GIS 20261201`: un Polygon temporal sin guardar permitió dibujar líneas simples, quebradas, cerradas y cruzadas; se comprobaron terminar, Escape sin perder cortes ya completados, Ctrl+Z, borrar individual/todos, presupuestos, preparación de entradas, cierre/reapertura, limpieza al cambiar pestaña y al ocultar el panel, compatibilidad con la herramienta ordinaria de línea, presencia de una sola geometría en el listado ordinario y entrada en 3D sin la herramienta.
- El proyecto QA solo contenía un Polygon adecuado; no hubo una fuente MultiPolygon disponible para validación visual. El cambio visual de proyecto y la edición/borrado de la fuente no se ejercitaron en navegador. El hook cierra por cambios de contexto y descarta la selección al detectar que la fuente cambió o desapareció; las pruebas puras verifican las claves de identidad de proyecto, sesión y revisión, pero no simulan esas transiciones del hook. No se afirmó una prueba de integración automatizada del hook.
- GIS (`http://localhost:5177/`) y DSS (`http://localhost:5173/dashboard/active`) cargaron en sus pestañas del navegador integrado. Las comprobaciones desde terminal a ambos puertos, `/health` y `/openapi.json` fueron bloqueadas por el aislamiento de red local de este entorno; no se reiniciaron contenedores ni servicios. El código frontend no contiene llamadas a `/api/geometry/split`.

### Datos, limitaciones y publicación

Los cortes no tienen persistencia, no aparecen en geometrías ordinarias y no pueden importarse a DSS. No se guardó ni alteró ninguna geometría, análisis, publicación, base, volumen, secreto o dato histórico. La única geometría creada para la prueba fue el Polygon temporal `Área 1` del proyecto QA; se retiró al finalizar. La funcionalidad de cálculo y creación de piezas sigue reservada a GEO.3D.3. Para GEO.3D.4 se mantienen la revisión del coste residual dentro de GEOS y el aviso SQLSTATE 42601. También permanecen los chequeos reservados para GEO.4 del historial de GEO.2/GEO.2.2.

GIS publicó la implementación en `feat/gis-dss-integration`: commit `4d1c628e6e9a1d2050d05bcc484fad8d61864af8` (`feat(gis): add temporary polygon split drawing tools`). El seguimiento se publicó por separado en DSS como commit `cc1e64c5c9e8029d2c31764918cba6002e1e0550` (`docs: record GEO.3D.2 split drawing tools`). Se verificó que cada SHA local coincide con `refs/heads/feat/gis-dss-integration` en su repositorio remoto. No se fusiona con `main` ni se inicia GEO.3D.3, GEO.3D.4, GEO.4 o 04C; GEO.3D.2 se detiene a la espera de revisión externa.

## GEO.3D.3 — Cálculo, vista previa y creación de piezas independientes (completado)

### Recuperación y alcance

Se continuó sobre `feat/gis-dss-integration` desde GIS `4d1c628e6e9a1d2050d05bcc484fad8d61864af8` y DSS `b5c9cddd0b0698250ad058d5ac4e682ac69bcaca`. La modificación preexistente y ajena de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` se conservó sin incluirla en el commit. GEO.3D.3 completa la llamada al endpoint ya publicado por GEO.3D.1 y la interfaz temporal de GEO.3D.2. No cambia el backend ni la base de datos.

### Cálculo, validación y concurrencia

- **Calcular división** envía explícitamente una copia profunda mediante `protectedFetch` y `AbortController` a `POST /api/geometry/split`; no hay sondeo, cálculo automático durante el trazado ni escritura en persistencia. Cancelar invalida la generación de la petición y aborta el fetch del navegador; no se presupone que GEOS detenga trabajo que ya comenzó en el servidor.
- La respuesta se consume como texto y se valida sin casts: operación, tipo y componentes fuente, CRS, estado, `no_split` coherente, índices secuenciales, máximo de 100 piezas, 50.000 posiciones y 6 MiB agregados en la respuesta, además de los límites de persistencia de cada pieza (50.000 posiciones y 6 MiB de GeoJSON). También se validan Polygon con cierres y coordenadas compatibles, recuentos por pieza/total y métricas de área/perímetro finitas y positivas. Un elemento inválido rechaza el conjunto entero. Se presentan avisos y errores HTTP/red/JSON en mensajes acotados, sin coordenadas ni cuerpos arbitrarios y sin reintento automático.
- La clave de vigencia contiene la fuente y revisión, proyecto o espacio temporal, generación de sesión y revisión/IDs/coordenadas de cortes. Se vuelve a validar después de esperas asíncronas y antes de publicar o confirmar; se bloquean duplicados, confirmaciones concurrentes y resultados obsoletos. `no_split` conserva fuente y cortes, informa el motivo y no ofrece insertar piezas.

### Previsualización e inserción local

- Una fuente vectorial temporal separada dibuja cada Polygon con relleno semitransparente, borde, color y etiqueta; va encima del dibujo ordinario y debajo de los cortes, y no aparece en el modo Issue de solo lectura. El panel compacto lista área, perímetro, vértices sin cierres, CRS, fuente, cortes y advertencias; permite mostrar/ocultar cortes, encuadrar/resaltar piezas, cambiar el nombre base (máximo de almacenamiento 120 caracteres) y descartar la vista previa conservando el origen y los cortes.
- La confirmación explícita **Añadir N áreas** valida identidad y nombres y convierte todo el lote antes de modificar el mapa. Los Polygon se insertan como entidades locales independientes con IDs reales; la fuente queda intacta. La colección, selección y contadores se actualizan de forma coherente. Si falla la inserción parcial, se retiran solo las entidades del lote y se restaura la selección previa, dejando la vista previa lista para reintentar. No se crea persistencia, no se invoca el endpoint de guardado y no se fabrican IDs de servidor.

### Pruebas y revisión visual

- `npm run test:geometry-split` **7/7**, `test:geometry-split-result` **6/6**, `test:geometry-operations` **9/9**, `test:geometry-buffer` **4/4** y `test:geometry-simplification` **5/5**; total **31/31 aprobadas**. Incluyen validación de respuesta, `no_split`, cuerpos y nombres acotados, errores por estado, identidad y resultados tardíos, inserción por lote, rollback parcial, selección y preservación de la geometría fuente. `npm run build` pasó con TypeScript. Vite mantiene la advertencia de chunks JavaScript mayores de 500 kB.
- Validación visual real en GIS, contra el servicio habitual y sobre un Polygon QA temporal: un corte produjo dos piezas, dos cortes produjeron tres, la línea exterior devolvió `no_split`, y se comprobaron descarte/recálculo, alternancia de cortes, encuadre/resaltado, renombrado e inserción local conjunta. La fuente permaneció intacta y no se pulsó **Guardar**. Para poder revisar el resultado, continúan visibles en la sesión GIS cuatro geometrías sintéticas con estado **Sin guardar** (fuente QA y tres resultados); no forman parte del proyecto persistido. La comprobación visual fue Polygon; no había fuente MultiPolygon con huecos para probar en navegador. Los errores HTTP y las respuestas grandes se verificaron con pruebas locales del validador, no provocándolos contra el servicio habitual.
- El ancho del panel de operaciones se adaptó al viewport estrecho del navegador integrado para mantener un área de mapa dibujable. DSS y GIS permanecieron abiertos en sus pestañas y no se alteraron sus datos persistidos, análisis, publicaciones, base, volúmenes o secretos.

GIS registró el código y su manual en el commit `a5ef999b35e2a38bcd2f66d59fc64c82fe2f52ab` (`feat(gis): add polygon split previews and batch area creation`). El seguimiento de DSS se publica en un commit independiente de la misma rama. Permanecen para GEO.3D.4 la revisión documentada del coste residual dentro de GEOS y el aviso SQLSTATE 42601; también siguen pendientes los chequeos reservados para GEO.4. No se fusiona `main` ni se inicia GEO.3D.4, GEO.4 o 04C.

## GEO.3D.4 — Consolidación, integración y robustez de división (completado para revisión externa)

### Recuperación y cambios

Se continuó en `feat/gis-dss-integration` desde los checkpoints remotos GIS `a5ef999b35e2a38bcd2f66d59fc64c82fe2f52ab` y DSS `d67c2328dc85c87cb8a0b9fcfb7c47d8fdb7c59a`. El cambio previo de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` se conservó intacto y no se incluyó. No se tocó `main`, Decision Plugins ni 04C.

- La caché global de estilos ya no conserva el punto interior de una geometría anterior: la etiqueta se calcula desde la feature actual. Se conservan paleta, relleno semitransparente, contornos y realce.
- Una única función mantiene sincronizados React y la visibilidad efectiva de la capa de cortes. Preparación recupera los cortes al descartar, iniciar o eliminar, invalidar, cancelar o recibir `no_split`/error. Una vista previa vigente aún permite ocultarlos.
- `executeGeometrySplitRequest()` contiene el flujo fetch/lectura/validación del hook. La prueba A/B cancela A, inicia B, entrega A tarde y confirma que solo B puede publicarse. Se ejercitan body read cancelado, cambios de proyecto/fuente/cortes/sesión, cierre y las guardas de doble cálculo/confirmación. El aborto del cliente no garantiza interrumpir GEOS en el servidor.
- La prueba de integración API ahora comprueba IDs/nombres/tipos GeoJSON y recuperación independiente de la fuente y cada pieza. Reconstruye mediante unión, verifica diferencia vacía en ambas direcciones y reutiliza una pieza en intersección/diferencia, buffer, envolvente convexa y simplificación. Las pruebas de lote mantienen el rollback y la selección anterior ante fallos.

### Pruebas y validación

- Backend GIS completo en contenedor sin red: **216 ejecutadas, 32 omitidas, resultado OK**. El directorio auxiliar de terreno usa exclusivamente `/tmp` del contenedor.
- Integración HTTP/PostGIS: **19/19 aprobadas** contra PostGIS temporal en tmpfs, con migraciones y un verificador DSS sintético dentro de una red interna. Se comprobaron `200 success`, `200 no_split`, `401`, `403`, `413` y `422`; el `503` de cálculo concurrente/motor se prueba con las pruebas backend unitarias. No se usaron las credenciales de DSS/GIS habitual. Los contenedores y la red temporal se retiraron.
- Frontend: `test:geometry-split` **7**, `test:geometry-split-result` **8**, `test:geometry-split-request` **4**, operaciones **9**, buffer **4**, simplificación **5**; todas aprobadas. También pasaron persistencia API, sesión compartida, análisis persistentes, criterios, comparaciones, preferencias, alta resolución y NASA GIBS.
- `npm run typecheck` y `npm run build` aprobados; Vite conserva la advertencia de chunks superiores a 500 kB.

Validación visual real en la aplicación GIS, con sesión vigente y en el proyecto explícitamente sintético `Proyecto QA integración DSS-GIS 20261201`: el proyecto tenía 0 entidades guardadas. Se creó `Área 1` sin guardar. Un corte vertical produjo 2 piezas; se ocultaron los cortes y al descartar se confirmó visualmente su restauración. Un corte horizontal adicional sobre esa misma fuente produjo 4 piezas. Las etiquetas 1–4 aparecieron dentro de sus geometrías actuales; también se comprobó encuadre y realce. **Añadir 4 áreas** creó las cuatro piezas seleccionadas y cada una figura como **Sin guardar**; la fuente quedó intacta. No se pulsó **Guardar**. Estado visible final: fuente sintética y cuatro piezas locales, cinco geometrías sin guardar; no se eliminó ninguna.

La lectura de código recorrió las transiciones de fuente, workspace/proyecto/sesión, pestaña, herramienta ordinaria, 3D/visor aislado, desmontaje y mapa sustituido. La herramienta se abrió de nuevo sobre la misma fuente para repetir el cálculo después de la actualización de desarrollo; las solicitudes controladas verifican invalidez y respuestas tardías. No se cambió de usuario ni se invalidó la sesión real. No se guardó ni eliminó dato de trabajo.

### Coste residual de GEOS

Mediciones en procesos desechables independientes, con 1 CPU, 768 MiB, red desactivada y límite externo de 90 s; RSS es el pico de todo el proceso.

| Caso | Preflight | Total | Pico RSS | Resultado |
| --- | ---: | ---: | ---: | --- |
| 1.000 vértices, corte simple | 0,0071 s | 0,1041 s | 77,57 MiB | 2 piezas |
| 10.000 vértices, corte simple | 0,0308 s | 0,4620 s | 99,14 MiB | 2 piezas |
| 25.000 vértices, corte simple | 0,0881 s | 1,2673 s | 130,36 MiB | 2 piezas |
| 45.000 vértices, perfil regional anterior | 0,1443 s | 5,0658 s | 182,65 MiB | 2 piezas |
| 45.000 vértices, Polygon geográficamente amplio | 0,1482 s | 2,5024 s | 173,76 MiB | Rechazo por 100.000 vértices intermedios en diferencia simétrica |
| Dos cortes cruzados, 10.000 vértices | 0,0291 s | 0,5946 s | 100,22 MiB | 4 piezas |
| Tres huecos, cortes cruzados | 0,0326 s | 0,7537 s | 99,79 MiB | Caso completado |
| MultiPolygon, 10.000 vértices combinados | 0,0331 s | 0,4750 s | 99,78 MiB | 3 piezas |
| Cuadrícula de cortes, hasta 81 piezas | 0,0073 s | 0,1889 s | 80,77 MiB | 81 piezas |
| Entrada rechazada por preflight | 0,0106 s | 0,0251 s | 75,10 MiB | 10.001 parejas candidatas, antes del noding |

El caso regional de 45.000 vértices y el caso de 81 piezas finalizaron dentro de recursos. Una forma amplia de 45.000 vértices se rechaza limpiamente al rebasar el presupuesto existente; no se ampliaron presupuestos. No se afirma un límite absoluto de memoria/duración dentro de GEOS.

### SQLSTATE 42601 y estado de servicios

El aviso se rastreó a `Backend/tests/test_projects_error_mapping.py::test_unrelated_sql_errors_remain_internal_errors`, que inyecta deliberadamente `psycopg.errors.SyntaxError("invalid query")` y verifica la respuesta HTTP 500 para un error SQL no clasificado. No ejecuta SQL ni consulta/modifica datos: el logger informa el error sintético. No hay evidencia de sintaxis defectuosa de una consulta real.

GIS (`http://localhost:5177/`) se validó en el navegador; DSS (`http://localhost:5173/dashboard/active`) permaneció accesible y abierto. Los servicios habituales se mantuvieron operativos y no se reiniciaron. La base/volumen PostGIS habitual no se conectó a las pruebas; se conservaron el volumen `cretevalleygis_postgis_data`, los datos históricos y todas las publicaciones.

Limitaciones: no se pudo aplicar un viewport estrecho mediante el navegador integrado disponible; la sesión manual se comprobó a 2.128 × 944. MultiPolygon con huecos se ejercitó en backend, no visualmente. Las transiciones de cambio real de usuario/proyecto y expiración de sesión no se hicieron sobre la sesión activa; se cubrieron mediante identidad, respuestas controladas y revisión de rutas. La suite dejó 32 pruebas omitidas por sus condiciones existentes, mientras la integración de proyectos y división se ejecutó por separado contra su propia base temporal.

GIS publicó el código y este manual en `feat/gis-dss-integration`: `4a79dffdd5851c235c730877579330add3346a67`. No se fusiona `main` ni se inicia GEO.4 o 04C; GEO.3D.4 queda a la espera de revisión externa.

## GEO.4 — Consolidación y validación integral de operaciones geométricas (cierre local)

### Alcance y recuperación

Se continuó sobre los repositorios originales y la rama feat/gis-dss-integration, sin worktrees ni cambios en main. El GIS partía del commit local 4a79dffdd5851c235c730877579330add3346a67 y DSS de 73f38f2e9e1f0c514f673fb17a2dcd7214708574. El cambio previo de DrawingToolbar.tsx en GIS es ajeno y se preserva fuera de este hito. No cambió código DSS, Decision Plugins, secretos, datos persistentes o publicaciones.

### Matriz de operaciones y contratos

| Grupo | Tipos y semántica | Límites y persistencia | Estado de cierre |
| --- | --- | --- | --- |
| Overlays binarios: unión, intersección, diferencia | Polygon/MultiPolygon; EPSG:3857; diferencia A − B. Endpoint binario con geometry_a y geometry_b obligatorios. | Presupuestos vectoriales independientes de buffer/raster; entrada por geometría 50.000 vértices/6 MiB, agregados e intermedios 100.000, request 8 MiB; salida compatible con persistencia 50.000 vértices/6 MiB. | **Aprobada**: tres previews visuales y HTTP binario 200 autenticado en integración anterior. **No ejecutada**: guardar/recargar derivado en GEO.4. |
| Overlays múltiples: unión, intersección, diferencia | Lista de 2–20 superficies; diferencia = primer elemento menos unión de los restantes. Diferencia simétrica requiere exactamente 2. | Conserva límites vectoriales, validación finita/2D, geometría válida, antimeridiano y dominio Web Mercator; no hereda límites raster. | **Aprobada**: preview visual simétrico y cardinalidad inválida en integración previa. **No ejecutada**: test HTTP adicional, cadena persistente. |
| Buffer exterior | Point, LineString, Polygon y MultiPolygon en CRS métrico local. | 10.000 posiciones de entrada, distancia máxima 50 km, extensión geográfica 4°, extensión de salida 500 km; resultado sujeto a persistencia. | **Aprobada**: 4 pruebas frontend. **No ejecutada**: secuencia visual/persistente GEO.4. |
| Buffer interior | Polygon/MultiPolygon; puede reducir, separar o hacer desaparecer superficies. | Mismo CRS y presupuestos específicos del buffer; sin relajar umbrales. | **Aprobada**: suite de buffer. **No ejecutada**: extremos topológicos visuales en esta revisión. |
| Envolvente convexa | 1–20 geometrías de punto, línea o superficie; resultados degenerados no se fuerzan a Polygon. | 100.000 vértices agregados y límite de persistencia para la superficie. | **Aprobada**: preview real y suite automatizada de operaciones. **No ejecutada**: combinaciones degeneradas visuales. |
| Simplificación | Polygon/MultiPolygon, componentes simples/múltiples; tolerancia en metros proyectados EPSG:3857. | Máximo 50.000 m; sin reducción no se permite añadir un duplicado. | **Aprobada**: 5 pruebas y preview sin reducción que mantuvo Añadir desactivado. **No ejecutada**: inspección visual de huecos/MultiPolygon. |
| División | Superficies, cortes múltiples/cruzados/cerrados, huecos y MultiPolygon bajo el contrato existente. | 20 cortes; 10.000 vértices de corte; 100.000 intermedios; 100 piezas; 50.000 posiciones y 6 MiB agregados entre todas las piezas; cada pieza conserva además sus límites individuales de persistencia de 50.000 posiciones/6 MiB. | **Aprobada**: pruebas 7/9/4 y regresión controlada de inserción parcial; GEO.3D.4 documenta validación previa. **No ejecutada**: guardar/recargar en GEO.4. |

Las geometrías de entrada se conservan; los resultados son nuevas geometrías. No se añadieron operaciones ni se alteraron límites, precisión, motor o semántica. El detalle de esta matriz y la implementación está también en docs/manual-desarrollo.md del GIS.

### Hallazgos y correcciones

1. **Vista previa al cerrar el panel, reproducida.** Al cerrar/reabrir Capas persistía un overlay temporal. App ahora limpia la fuente de vista previa y cierra el panel geométrico al cerrar el panel lateral o cambiar a pestaña incompatible. Prueba visual posterior: la vista previa no reaparece.
2. **Solicitud antigua ante selección inválida, defensa añadida.** Los controles habituales están bloqueados durante carga, así que no se pudo reproducir desde la UI el camino de respuesta obsoleta. La invalidación nueva incrementa el token y aborta la petición activa; una regresión de helper confirma que su token anterior ya no es vigente. No se presenta como integración del hook.
3. **Inserción parcial de la división, reproducida con fallo controlado.** Al fallar VectorSource.addFeatures después de una inserción parcial, se limpian piezas, identidad y resultado, se oculta la capa y no se publica el resultado; la geometría fuente y los cortes siguen disponibles. Test de regresión verificado.
4. Contexto de operación alineado con proyecto/espacio temporal, sesión/generación e Issue; buffers/operaciones sincronizan su identidad antes de pintar.

### Pendientes de GEO.2/GEO.2.2, clasificados

- Cerrar panel o cambiar a pestaña incompatible con preview: **Aprobado visualmente**, la vista previa desaparece y no reaparece.
- Cambiar operación/selección en el flujo ordinario: **Aprobado** por pruebas existentes de helper/selección; no demuestra todos los ciclos React/OpenLayers.
- Editar o eliminar operando con preview: **No ejecutado**.
- Editar o eliminar operando durante solicitud activa: **No ejecutado visualmente**; la regresión del helper confirma que una solicitud invalidada no queda vigente, pero no es integración del hook.
- Cambiar proyecto con preview o durante una solicitud: **No ejecutado**.
- HTTP binario autenticado 200: **Aprobado** en integración anterior.
- Operando binario ausente, lista múltiple ausente/corta, simétrica con cardinalidad no válida y 401/403 de la ruta binaria: **No ejecutado** en el test nuevo. La sintaxis del test pasó.
- Defectos fallidos al cierre: **Ninguno reproducido que siga abierto**. Los casos no observados permanecen no ejecutados, no se declaran aprobados.

### Pruebas y estado verificable

- Frontend GIS: geometry-operations 10/10; split-result 9/9; split 7/7; buffer 4/4; simplification 5/5; split-request 4/4. También pasaron persistencia, sesión compartida, análisis persistentes, criterios, comparaciones, preferencias, pruebas de terreno/curvas/proyección, alta resolución y NASA GIBS. typecheck y build aprobados (aviso Vite de chunks >500 kB).
- Nuevo test HTTP de operandos requeridos, cardinalidad, autenticación/origen: sintaxis Python correcta; ejecución **pendiente**. La suite backend (216, 32 omitidas) y la integración HTTP/PostGIS anterior (19/19) corresponden a GEO.3D.4 y son evidencia previa, no ejecución nueva en este hito.
- No se ejecutó backend en GEO.4: Docker devolvió permiso denegado en /var/run/docker.sock y FastAPI no está instalado en Python del host. No se instaló nada ni se eludió la restricción. No se hicieron suites DSS ya que no hubo cambios DSS ni un Mongo/DSS desechable.
- El browser real mostró unión (~9.006,54 km²), intersección (~1.112,91 km²), diferencia (~3.956,48 km²), diferencia simétrica de 2 componentes (~7.893,63 km²) y envolvente convexa (~10.329,85 km²). Simplificación de 5 vértices sin reducción mantuvo deshabilitada la adición. Cierre del panel y cambio de pestaña descartaron el preview.
- No se completaron cadenas con buffer, guardado/recarga de salidas, análisis raster ni alternativa geográfica DSS. Esos flujos quedan **no ejecutados**, no se marcan aprobados. No se alteró una geometría fuente ni se añadió un resultado al proyecto.

### Estado de entorno y datos

GIS y DSS permanecieron abiertos y accesibles en el navegador; no se reiniciaron. La restricción de Docker impidió inspeccionar contenedores, OpenAPI desplegado, hashes de servicio y volumen; no se afirma correspondencia del runtime con este código. El viewport estrecho no pudo configurarse y la validación visual se hizo a 2128×944. MultiPolygon con huecos no se comprobó visualmente en esta revisión. Cambios de proyecto durante una solicitud activa, edición/borrado de operando durante carga y cambios reales de sesión tampoco se probaron en la sesión habitual.

El proyecto sintético Proyecto QA integración DSS-GIS 20261201 tenía 0 entidades guardadas. Se dibujaron dos polígonos locales de prueba, Área 1 y Área 2, todavía Sin guardar; no se confirmó guardar ni eliminar. Las cinco geometrías temporales creadas en la sesión anterior GEO.3D.4 dejaron de verse tras una recarga/HMR de desarrollo; no se guardaron ni se borraron manualmente. El volumen, datos históricos, alternativas manuales y publicaciones inmutables se preservaron. No se tocó DrawingToolbar.tsx.

### Publicación y continuidad

GIS publicó código, regresiones y manual en feat/gis-dss-integration mediante 70dc7c5befbd1efcef43335d72ea97d462e04eae (fix(gis): consolidate geometry operations and lifecycle validation). git ls-remote confirmó que refs/heads/feat/gis-dss-integration apunta al mismo SHA. La salida de red ordinaria no resolvía github.com; el push autorizado se completó con acceso de red y no usó force push. Este seguimiento se publica en DSS en commit independiente de la misma rama. GEO.4 queda documentado con limitaciones explícitas para revisión externa. No fusionar con main ni comenzar 04C hasta revisión externa.

## GEO.4.1 — Cierre de validaciones pendientes del bloque geométrico

### Recuperación y acceso a los servicios

Se continuó sobre `feat/gis-dss-integration` en los repositorios originales: GIS `70dc7c5befbd1efcef43335d72ea97d462e04eae` y DSS `a6c7000f6ce375dd81e9fe9b2d97c9053b9b870f`. `DrawingToolbar.tsx` sigue como único cambio local ajeno en GIS, preservado y fuera de los cambios publicados.

El acceso ordinario al socket Docker fue denegado. Se solicitó y obtuvo acceso mediante el mecanismo autorizado de Codex, sin cambiar permisos del socket, usar `sudo` ni instalar dependencias en el host. Esto permitió ejecutar pruebas sobre PostGIS y Mongo temporales en una red interna, con ambas bases en `tmpfs`, sin puertos publicados y sin montajes de datos persistentes. Tras las pruebas se retiraron contenedores, red e imagen de prueba; no se usó `down -v` ni `prune`.

### Contrato HTTP y ciclo de vida de previews

La tabla de división se corrige: **50.000 posiciones agregadas entre todas las piezas**, **6 MiB de JSON de respuesta agregado** y, adicionalmente, límites individuales de persistencia de 50.000 posiciones y 6 MiB de GeoJSON para cada pieza. No cambió ningún límite en código.

Contra el stack HTTP/PostGIS desechable pasó `test_binary_overlay_http_contract_requires_named_operands_and_authentication` y la suite completa `test_projects_api_integration.py`: **20/20**. Se validaron overlay binario autenticado con 200, operandos requeridos ausentes, lista de geometrías ausente, cardinalidad inválida, diferencia simétrica con cardinalidad no válida, 401, 403 y sanitización. No se encontró un defecto del contrato ni una expectativa incorrecta del test.

Pruebas reales del navegador integrado, con geometrías sintéticas sin guardar:

- Editar el operando principal durante el preview retiró la salida y su tarjeta; el área cambió de 5.050,06 a 5.412,56 km².
- Eliminar el operando de exclusión retiró la vista previa, informó que faltaban exclusiones y deshabilitó la generación.
- Con una previsualización activa se cambió al proyecto sintético vacío `Issue 1`; el proyecto mostró 0 elementos y ningún resultado anterior. Luego se volvió al proyecto QA vacío.
- Después de invalidar la operación no existía una acción **Añadir área** que pudiera confirmarse y no se incorporó geometría al proyecto.

No se ejecutó una respuesta retenida HTTP durante una solicitud activa porque el navegador integrado no expone interceptación de red. La prueba `test:geometry-operations` pasó **10/10**, incluidas las comprobaciones de identidad para operación, orden, revisión, borrado y contexto, respuesta tardía y aborto/token de petición. La revisión de `useGeometryOperations` y `GeometryOperationsPanel` confirma las guardas antes de publicar y confirmar. Esto es cobertura de helper y código, no una prueba integrada de React con respuesta controlada.

### Flujo representativo de geometría derivada a DSS

La prueba oficial `dssGisWorkflow.integration.test.js` pasó junto con una variante temporal de validación (**2/2**). La variante intersectó superficies sintéticas por HTTP, guardó la geometría derivada, la recargó y comprobó igualdad GeoJSON. Después la importó como alternativa geográfica a un Issue nuevo dentro de Mongo desechable. El snapshot mantuvo la geometría, `geometryId`, nombre de origen y publicación; la geometría de otro proyecto conservó su identidad. `geometry-area-ha` devolvió un valor positivo con unidad ha y estado disponible. Las operaciones y fixtures quedaron en las bases temporales; no se modificaron Issues reales ni alternativas manuales persistentes, Decision Plugins o publicaciones históricas.

El entorno no tenía rásteres de prueba (`.tif`, `.vrt` u otros) ni una región de terreno configurada. Por eso no se ejecutó análisis raster. El flujo derivado excluyó criterios no disponibles; la prueba oficial aparte comprueba que una elevación no analizada mantiene estado `pending` y valor `null`, no una métrica supuesta.

### Servicios, datos y limitaciones

Después de limpiar el stack temporal, los contenedores habituales de GIS backend y PostGIS figuraban saludables; frontend GIS, QGIS Server y backend/frontend DSS seguían activos. No se reinició ningún servicio habitual. El proyecto QA quedó activo con 0 elementos guardados. Las validaciones visuales usaron geometrías locales temporales; no se modificaron bases habituales, volúmenes, datos de trabajo, publicaciones, secretos o archivos `.env`. No se modificó código de producto.

Quedan no disponibles la comprobación de respuesta HTTP controlada durante una petición activa y el análisis raster sin datos configurados. GEO.4.1 queda listo para revisión externa. Detenerse aquí: no fusionar con `main` ni iniciar 04C.

## 04C.1A — Adquisición verificable de productos solares

Se continuó sobre los checkpoints de rama: GIS `57453a5710a7ab40cf390a857774ec2f81c00a2d` y DSS `68c9e71e37d12a91689b8763ed1a18f62ac7a09e`, ambos confirmados en `feat/gis-dss-integration`. El único cambio local ajeno sigue siendo `DrawingToolbar.tsx`; se preservó sin editarlo ni incluirlo. DSS no recibió cambios de producto, análisis, criterios ni Decision Plugins.

### Productos y evidencia de adquisición

Se descargaron los dos paquetes oficiales estáticos PVGIS 6 2014–2024: irradiación (`24.572.126` bytes) y rendimiento (`24.698.352` bytes). El total fue `49.270.478` bytes; ambos MD5 publicados por JRC y SHA-256 calculados localmente se registraron en el manual GIS. Cada paquete contiene cuatro GeoTIFF: ERA5 y SARAH3, en plano horizontal y plano de inclinación óptima. Los ocho son Float32 numéricos, EPSG:4326, una banda, NoData `-9999`; los metadatos completos, cobertura por coordenadas, unidades, licencias, checksums y muestras están en [docs/manual-desarrollo.md — 04C.1A](../../CreteValleyGIS/docs/manual-desarrollo.md).

ERA5 respondió con valores válidos en los siete puntos terrestres muestreados, con extensión latitudinal 75°N–57,5°S; el punto marítimo fue NoData. SARAH3 respondió con valores en Jaén, Creta y Marrakech; Chile, Australia, Indonesia y Canadá estaban fuera de su extensión. No se rellenaron datos SARAH3 con ERA5.

### Identidad y calidad

El JRC describe irradiación como kWh/m², mientras el GeoTIFF etiqueta kWh/m²/year; su descripción `inclined` también se repite en los archivos horizontales. Para rendimiento, el registro dice kWh/kWp y los TIFF `kWh/year`. Ambos valores de unidad se conservan explícitamente con advertencia. Las muestras no se convirtieron, no se multiplicaron por superficie y no se incorporaron a DSS. Antes de análisis se debe acordar el tratamiento de esas discrepancias con la fuente.

Con GDAL 3.8.4 se crearon COG temporales lossless, con DEFLATE, bloques de 512 y tres overviews. La comprobación comparó todos los valores nativos por bloques y la georreferenciación: ocho de ocho conservaron valores exactos. El total de archivos extraídos más preparados fue `231.024.387` bytes, bajo el máximo de 512 MiB. No se modificó el volumen habitual `qgis_world_data`, PostGIS ni servicios locales. Los productos de prueba quedaron en `/tmp` y ningún ráster se añadió a Git.

### Herramienta y pruebas

GIS añade `QGIS/scripts/acquire_solar_products.py` y 18 pruebas sin dependencia de red. El script usa un catálogo de URLs oficiales fijo, presupuesto de 100 MiB, máximo de 180 segundos por transferencia, verificación del tamaño, checksums, ZIP, rutas de extracción, metadatos GDAL y COG. Genera un manifiesto con identidad estable, fuente, período, unidades de catálogo y TIFF, resolución, extensión, NoData, cobertura, hashes y pasos de preparación. Las descargas incompletas se reanudan con `Range` validado por `Content-Range`; si el servidor ignora `Range`, se reinician desde cero. El presupuesto también contabiliza los bytes de archivos parciales de ejecuciones anteriores. Es idempotente para bundles válidos, publica desde staging atómico y no se ejecuta durante el arranque de GIS. Las 18 pruebas pasaron en la imagen QGIS existente con red desactivada; la versión final también revalidó en solo lectura y sin red los bundles temporales completos: cuatro activos de irradiación y cuatro de rendimiento.

La prueba real adicional del método HTTP interno del script fue rechazada por revisión automática al solicitar una descarga redundante de `24.572.126` bytes, bajo un límite agregado evaluado como 50 MiB. El encargo 04C.1A autoriza 100 MiB; no se intentó eludir el rechazo. Las descargas iniciales reales sí llegaron desde los enlaces oficiales y pasaron tamaño, HTTPS, MD5 y SHA-256. El transporte del script queda cubierto por pruebas controladas, no por una segunda transferencia real.

### GSA y continuidad

04C.pre había revisado la descarga regional de Grecia de GSA (42.811.088 bytes; datos del período hasta 2018). La [FAQ de GSA](https://globalsolaratlas.info/support/faq) declara CC BY 4.0 y atribución; las páginas regionales añaden condiciones obligatorias y vinculantes. La página oficial de términos no fue legible durante esta revisión, por lo que no se determina el alcance concreto para transformación, redistribución, WMS o uso comercial. GSA sigue como candidato y no se incorporó al catálogo ejecutable.

04C.1B completó el catálogo y su integración de backend; véase el apartado siguiente. La preparación de la visualización queda para 04C.2, pendiente de revisión externa de este hito.

## 04C.1B — Catálogo de productos solares e integración con el backend GIS

Se continuó sobre `feat/gis-dss-integration`: GIS partió de `47b16f96231dd2ca70bb25a872e98bad65d1923a` y DSS de `09829da342fc00fcebded70be014e644a6a83055`. El cambio ajeno local de `DrawingToolbar.tsx` se preservó. GIS publicó el commit `38e81fbcc87f98ea5607c81adfc5ff6d914e38c8` (`feat(gis): integrate verified solar raster product catalog`) mediante push normal.

### Arquitectura y catálogo

GIS comparte ahora una única definición de producto entre `QGIS/scripts/solar_products.py`, `QGIS/scripts/acquire_solar_products.py` y `Backend/app/solar_catalog.py`. Se mantienen los ocho IDs de 04C.1A para irradiación y rendimiento PVGIS 6 2014–2024, en fuentes ERA5/SARAH3 y planos horizontal/óptimo. El endpoint autenticado de solo lectura `GET /api/solar/products` enumera los ocho conocidos, incluidos los no instalados, con metadatos de fuente, variable, plano, unidad, período, cobertura, resolución de cuadrícula publicada, NoData, licencia, atribución, procedencia, advertencias, disponibilidad y habilitación analítica. OpenAPI publica el contrato.

La respuesta separa la presencia física del estado semántico. Los estados de disponibilidad son `not_installed`, `installation_incomplete`, `installed_unverified`, `installed_verified`, `corrupt_or_incompatible` y `storage_unavailable`. El catálogo no acepta rutas/URLs del cliente, no expone rutas internas o hashes locales, no lee píxeles y no descarga ni recorre directorios al arrancar o atender consultas. `SOLAR_PRODUCTS_ROOT=/io/data/solar` queda dentro del volumen de datos existente; 04C.1B no instaló productos en ese volumen, no cambió su definición, no modificó bases ni ejecutó migraciones.

### Interpretación semántica y verificación

La [ficha JRC](https://data.jrc.ec.europa.eu/dataset/131b88ed-74b7-4ceb-81da-b48b49a47ce1) define la irradiación media anual 2014–2024 en kWh/m². La [documentación geoespacial del JRC](https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/general-information/geospatial-data-download_en) la sitúa como promedio anual de largo plazo derivado de datos horarios; el GeoTIFF etiqueta kWh/m²/year. Se adopta, como inferencia explícita de estas fuentes, kWh/m²/year para habilitar analíticamente irradiación sin cambiar valores. Unidad de catálogo y etiqueta TIFF continúan registradas por separado.

La misma [ficha JRC](https://data.jrc.ec.europa.eu/dataset/131b88ed-74b7-4ceb-81da-b48b49a47ce1) declara kWh/kWp para el rendimiento específico y el modelo fotovoltaico PVGIS 2025 de silicio cristalino con pérdidas del 14 %, mientras los TIFF declaran kWh/year. La documentación consultada no demuestra qué capacidad normalizada representa la etiqueta del raster. Los productos de rendimiento se conservan en el catálogo, pero quedan `pending_review`, sin unidad analítica y sin habilitación para criterios numéricos. Se preserva también la descripción original `inclined` de los TIFF horizontales como advertencia; la identidad del plano sigue los subconjuntos JRC y nombres de archivo.

La verificación administrativa valida la identidad autorizada de cada activo, SHA-256 fijado y MD5 publicado del ZIP; hashea incrementalmente miembros del ZIP y exige coincidencia byte a byte del TIFF original con su entrada y con el manifiesto; valida metadatos/cobertura GDAL, el COG y todos sus valores nativos. Los manifiestos no aportan rutas ejecutables. El sidecar `verification.json` guarda el hash del manifiesto e inode/tamaño/mtime/ctime de los archivos esperados; GIS compara esas firmas ligeras por consulta e invalida el estado si falta o cambia un archivo. La verificación exhaustiva no se repite en el endpoint.

### Pruebas y estado del entorno

Las suites ejecutadas con contenedores desechables, red desconectada y almacenamiento efímero aprobaron **20/20** pruebas nuevas del catálogo backend y **18/18** regresiones de adquisición. La validación HTTP de autenticación/middleware se hizo por ASGI en proceso y OpenAPI en la app; no se afirma una prueba contra un servidor desplegado. Los bundles reales previos en `/tmp/04c1a-pvgis-acquired-final` se validaron montados en solo lectura: cuatro activos por paquete y vínculo original–ZIP correcto. Una copia temporal en `tmpfs` fue reconocida por backend como 8/8 `installed_verified`, con cuatro de irradiación habilitados y cuatro de rendimiento pendientes. No se descargaron de nuevo los datos.

No se reiniciaron ni modificaron servicios habituales, bases, volúmenes, secretos, `.env`, publicaciones, archivos raster ni Decision Plugins. GIS conserva intacto y excluido el cambio local ajeno de `DrawingToolbar.tsx`. DSS no tuvo cambios de producto ni pruebas de suite; solo se actualiza este seguimiento. El manual GIS documenta catálogo, API, almacenamiento, unidades, integridad, pruebas y preparación cartográfica.

### Continuidad

04C.2 podrá conectar cada ID fijo a una capa cartográfica con etiquetas compactas de variable/fuente/plano/período, atribución JRC y NoData transparente. Los COG sirven para la representación; las operaciones numéricas deben leer el original o la resolución nativa del COG, nunca overviews. No se mezclarán las fuentes ni se rellenarán huecos SARAH3 con ERA5. WMS, proyecto QGIS, frontend, zonales y criterios DSS permanecen sin implementar. No iniciar 04C.2 hasta revisión externa.

## 04C.2A — Instalación solar y publicación WMS

GIS y DSS continúan en `feat/gis-dss-integration`. GIS partió del checkpoint `38e81fbcc87f98ea5607c81adfc5ff6d914e38c8` y publicó `e14ba69b81ef6851f37e5efa0eae2bcb0ef4cb7b` (`feat(gis): publish verified solar irradiation WMS layers`). DSS no recibió cambios de producto: este registro conserva el seguimiento del hito. El cambio ajeno local `Frontend/src/components/DrawingToolbar.tsx` en GIS se preservó y quedó fuera del commit.

### Instalación y proyecto

Se reutilizaron los bundles PVGIS 6 2014–2024 ya preparados en `/tmp/04c1a-pvgis-acquired-final`, sin nuevas descargas. Se validaron el ZIP fijado, las cuatro imágenes originales y la equivalencia por valores nativos con los COG. Solo se instalaron los cuatro activos de irradiación en el volumen existente `qgis_world_data`, bajo `/io/data/solar/PVGIS6/1.0.0/irradiation/2014-2024/`. No se instaló ni publicó rendimiento fotovoltaico, ni se incorporaron rásteres a Git.

Se regeneró `verification.json` en su ubicación final después de copiar y fijar permisos, y luego se generó `/io/data/solar/solar.qgs` con su adjunto `solar_attachments.zip` y el registro administrativo privado `solar-project.json`. El script `QGIS/scripts/prepare-solar-project.py` acepta únicamente las definiciones fijas del catálogo, excluye bundles ausentes o sin verificar, emplea rutas relativas y protege un proyecto ajeno. Las cuatro capas son COG PVGIS: ERA5 y SARAH3, en los planos horizontal y de inclinación óptima. El proyecto es independiente de Natural Earth y de los proyectos de terreno.

### Servicio y contrato

QGIS Server sirve las capas mediante el alias existente `/qgis/ogc/solar`. Sus IDs WMS estables corresponden a los cuatro IDs de irradiación `pvgis6.annual_irradiation.{era5|sarah3}.{horizontal|optimal_surface_tilt}.2014-2024`; el manual GIS contiene las cuatro cadenas completas y ejemplos de capacidades y GetMap. `GET /api/solar/products` añade el objeto `cartographic` separado de disponibilidad del ráster y habilitación analítica. Solo declara `available=true` cuando el bundle está verificado y coinciden el registro del proyecto, QGS, adjunto, estilo, nombre de capa y manifiesto. El endpoint no devuelve rutas ni hashes. Las cuatro capas de irradiación aparecen publicadas; los productos de rendimiento permanecen no autorizados para cartografía y no se habilitan para análisis.

Las cuatro capas comparten la escala absoluta de 865,344–2606,178 kWh/m²/year derivada de los percentiles 2–98 de los píxeles válidos combinados. Así se mantiene comparable el mismo valor entre fuentes y planos; los valores externos usan el color extremo. NoData `-9999` es transparente y no se convierte en cero. No se convierte ni suaviza ningún valor. La licencia, atribución, fuente, plano, período, resolución angular, extensión y límites de cobertura se documentan en el proyecto y en `docs/manual-desarrollo.md` de GIS.

### Validación

Las suites aisladas, sin red ni acceso a datos persistentes, aprobaron **18/18** pruebas de adquisición, **4/4** del proyecto PyQGIS y **21/21** del catálogo backend. En QGIS Server desechable se validaron capacidades, cuatro capas, cuatro leyendas, CRS EPSG:4326/EPSG:3857, orden de ejes, errores de capa desconocida, 28 solicitudes de lugares, límites y NoData, así como mapas mundiales, regionales y locales a 256 y 512 píxeles. La cobertura fue 4/4 en Jaén, Creta y Marrakech; 2/4 en Chile, Australia, Indonesia y Canadá porque SARAH3 queda fuera de su extensión. Un punto marítimo y una muestra fuera de ERA5 fueron transparentes. No se completaron huecos entre fuentes.

La validación de rendimiento desechable (1 CPU/1 GiB) registró 0,097–0,284 s mundial, 0,045–0,116 s regional y 0,032–0,128 s local; el RSS QGIS muestreado fue 219 MiB inicial y 287 MiB máximo observado. Los cuatro COG contienen tres overviews cada uno. La validación visual se realizó en el navegador GIS con una respuesta WMS real SARAH3 sobre el Mediterráneo occidental: se comprobó la rejilla, el recorte terrestre y la transparencia marina.

En el entorno habitual se recreó únicamente `cretevalleygis-backend-1`, que terminó saludable, para cargar el catálogo actualizado. QGIS Server no se reinició: GetCapabilities, cuatro GetMap EPSG:4326, un GetMap EPSG:3857, GetLegendGraphic y error sanitizado para una capa desconocida respondieron correctamente. Una solicitud sin sesión al catálogo devuelve 401; la sesión legítima del navegador GIS mostró los cuatro productos instalados, verificados y publicados. Los contenedores de GIS frontend, QGIS Server, PostGIS, DSS backend y DSS frontend conservaron sus identidades y siguieron activos. El inventario de los 649 archivos de cartografía base y terreno mantuvo el hash previo. No se tocaron bases, publicaciones, secretos, `.env`, volúmenes ajenos ni datos de trabajo.

### Continuidad

El manual GIS registra la instalación, proyecto, servicio, estilos, cobertura, pruebas, rendimiento, servicios y limitaciones. Para 04C.2B queda preparado el consumo de `cartographic.available`, `wms_layer_name`, `wms_service_url` y `legend`: grupo compacto **Energía solar**, selector de variable/fuente/plano, visibilidad, opacidad, leyenda, período, resolución, atribución y cobertura; una capa activa por vez, independiente del terreno y las geometrías. OpenLayers podrá consumir el WMS en 2D; MapLibre 3D se valorará por separado. La interfaz no se implementa en 04C.2A.

Este cierre esperó revisión externa. 04C.2B se completó después de su aprobación; no iniciar 04C.3 ni fusionar con `main` hasta revisión externa.

## 04C.2B — Integración de capas solares en la interfaz GIS

### Estado y publicación

El trabajo partió de GIS `e14ba69b81ef6851f37e5efa0eae2bcb0ef4cb7b` y DSS `48e35491d659dad574a92024c6b07fdbff3cba49`, ambos en `feat/gis-dss-integration`. GIS publicó `afe5818cfd61b5121da91aef38f37d96705fc419` (`feat(gis): integrate solar irradiation layers into map controls`) mediante push normal. DSS solo recibe este registro de seguimiento; no se modificaron sus componentes de producto, análisis, criterios, Decision Plugins ni publicaciones.

Se preservó sin editar y excluido del commit el cambio local ajeno `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx`.

### Implementación

La aplicación GIS integra un único elemento cartográfico solar de irradiación alimentado por `GET /api/solar/products` mediante `protectedFetch`. El frontend valida el contrato, las identidades de producto y la leyenda, y solo habilita las cuatro publicaciones WMS autorizadas. La URL debe ser el proxy local `/qgis/ogc/solar`. `AbortController` e identidad de petición descartan respuestas obsoletas; no se repiten consultas en cada movimiento de mapa ni se descargan rásteres desde el frontend.

El grupo **Energía solar** mantiene controles compactos de fuente ERA5/SARAH3, plano horizontal/óptimo, visibilidad, opacidad, leyenda, periodo, resolución, extensión, atribución y procedencia. La leyenda y posiciones de los stops salen del catálogo; muestra `kWh/m²/año`, no interpreta NoData como cero y aclara que la respuesta WMS no verifica por sí sola la cobertura de cada píxel. Las preferencias validadas sobreviven a la recarga; estado inicial/fallback: solar oculta, ERA5, horizontal y 65 %.

En 2D, OpenLayers mantiene una única capa `ImageWMS`, respeta visibilidad, extensión, opacidad, atribución y orden. El orden visible salta capas ocultas y conserva la identidad solar al cambiar de producto. Geometrías, marcadores, mediciones y previews permanecen sobre las capas cartográficas. Las vistas 3D que no admiten irradiación omiten el ID solar, sin alterar las preferencias globales; las herramientas del modelo aislado siguen separadas.

La corrección defensiva localizada verifica que la raíz JSON de `solar-project.json` sea un objeto antes de usar `.get()`. Para `null`, listas, cadenas o números, el catálogo devuelve un producto no disponible en lugar de HTTP 500. `prepare-solar-project.py` también rechaza sustituir un registro malformado o no gestionado. No se cambiaron límites ni archivos de datos.

### Validación y pruebas

| Área | Evidencia |
| --- | --- |
| Catálogo y API | La interfaz autenticada cargó los cuatro productos cartográficos publicados. Tras el rebuild, `/health` y `/health/database` devolvieron 200; el catálogo sin sesión devolvió 401. |
| Cobertura visual | Jaén, Creta y Marrakech: ERA5 y SARAH3 disponibles. Santiago y Sídney: ERA5 disponible y SARAH3 fuera de extensión, sin fallback entre fuentes. El punto marítimo `0°, −15°` mantiene NoData transparente; el muestreo WMS de 04C.2A confirmó alfa 0. |
| Orden y controles | WMS real visible; fuente/plano, opacidad 0/50/100 y cambio rápido ERA5 → SARAH3 → ERA5 verificados. Dos geometrías sintéticas ya existentes siguieron visibles por encima del WMS. Recarga recuperó solar oculto, ERA5 horizontal y opacidad 65 %. No se creó ni modificó geometría. |
| 3D global | El relieve cargó en el visor 3D y el panel omitió la capa solar. Al regresar a 2D, la capa cartográfica continuó disponible. |
| Issue histórico y modelo aislado | Issue sintético de solo lectura `DSS-GIS per-cell demo 20261130`, alternativa `Jaén Oeste (prueba 03C.3)`: DEM Copernicus GLO-30, 15.488/15.488 muestras. El modelo se abrió y cerró; conserva capas compatibles y no incluye solar. No se cambió la publicación ni la geometría. |
| Frontend | `test:solar-map`, `test:display-preferences`, `test:high-resolution-imagery`, `test:nasa-gibs`, `test:global-terrain-contours`, `test:terrain-coordinate-projection`, `test:terrain-model`, `typecheck` y `build` aprobados. Contornos: 111.330 segmentos en 1.374 ms para 36 teselas montañosas; la build informa chunks mayores de 500 kB, sin error. |
| Backend/QGIS | `test_solar_catalog.py`: 22/22; `test_solar_product_acquisition.py` + `test_solar_project.py`: 23/23, en contenedores desechables sin red. Incluyen raíces JSON malformadas, autenticación, contratación y seguridad de publicación. |

La validación visual se hizo en el navegador GIS con WMS real y datos sintéticos preexistentes; no es un mockup. No se guardaron áreas de prueba nuevas. La inspección del Issue se mantuvo en solo lectura.

### Servicios y límites del hito

Se reconstruyó y recreó únicamente `cretevalleygis-backend-1`, para cargar la corrección probada; su contenedor quedó saludable (`37f76706ea2b`). QGIS Server (`c7a1a9559d36`), PostGIS (`bea5344747a1`), frontend GIS (`01e4f3bb47ea`) y servicios DSS siguieron activos, sin reinicio. No se tocaron bases, volúmenes, datos de trabajo, archivos `.env`, secretos o publicaciones históricas.

La vista solar es cartográfica y actual; no se añaden análisis zonales ni criterios DSS. Los datos no se alteran y no se cambia ningún Decision Plugin. La limitación de tamaño de chunks se deja registrada; no se ejecutó una suite DSS porque no cambió código DSS.

04C.2B queda publicado y listo para revisión externa. Detenerse aquí; no fusionar con `main` ni iniciar 04C.3 hasta recibir revisión.

## 04C.3A — Motor interno de estadísticas zonales de irradiación

### Checkpoint y alcance

Continuación en los repositorios originales y rama `feat/gis-dss-integration`. GIS parte de `afe5818cfd61b5121da91aef38f37d96705fc419`; DSS parte de `a1c728f84a4618f4385a0b4db0fe63f04418cd9e`. Se preservó el cambio local ajeno `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx`; quedó sin editar y excluido. DSS solo incorpora este seguimiento, sin cambios de producto, análisis, alternativas, Decision Plugins o publicaciones.

GIS publicó mediante push normal `3e85118837c4abae2ad9ce2a7a456384da67cd4d` (`feat(gis): add area-weighted solar zonal statistics`); el SHA completo remoto coincide con el local. El commit GIS incluye motor, 27 regresiones y manual. Este commit DSS contiene únicamente el seguimiento del hito.

GIS implementa la función interna `calculate_solar_zonal_statistics(geometry_geojson, product_id)` en `Backend/app/solar_zonal_statistics.py`. No se añadió endpoint, frontend, persistencia solar, migración ni dependencia. La función admite Polygon/MultiPolygon válido WGS84 2D; aplica límites de 6 MiB/50.000 posiciones y mantiene antimeridiano no soportado. Resuelve solo los cuatro IDs de irradiación aprobados mediante el catálogo verificado y lee el GeoTIFF original a resolución nativa. No usa COG, overviews, WMS, RGB, remuestreo, mezcla de fuentes ni rendimiento fotovoltaico.

### Algoritmo y contrato

La ponderación usa intersecciones de área en metros cuadrados en CEA elipsoidal global WGS84 (`lat_ts=0`). Se densifican aristas lon/lat con tolerancia de desviación muestreada 0,10 m; cada límite de celda PVGIS se convierte en rectángulo CEA, cuya altura cambia con la latitud. OGR/GEOS calcula las intersecciones reales; huecos se respetan y una celda de MultiPolygon se cuenta una vez. Intersecciones menores que `max(10⁻⁶ m², 10⁻¹² × área de celda)` se tratan como cero para suprimir slivers de redondeo. La reconciliación de superficies usa `max(0,000001 m² (1 mm²), 5×10⁻⁹ × área de referencia)`.

El contrato interno versión 1.0 identifica algoritmo, producto, original verificado y manifiesto por SHA-256 sin revelar ruta. Devuelve media, mínimo, máximo, varianza y desviación estándar poblacionales ponderadas, cobertura, recuentos, calidad y representatividad. Registra la unidad analítica y la etiqueta realmente observada en la banda; en el original instalado la etiqueta está vacía y la unidad procede de la semántica JRC ya aprobada en catálogo, sin conversión del valor. Áreas se acumulan en Float64 con `math.fsum`; NoData, máscaras inválidas y valores no finitos se excluyen y cero sigue siendo válido. `available`, `partial_data` y `no_data` describen disponibilidad de superficie; `none`, `single_cell` y `multiple_cells` separan representatividad de cobertura.

Presupuestos: 100.000 celdas candidatas, 250.000 vértices proyectados, presupuesto de memoria estimada 256 MiB y 15 s cooperativos. El preflight de memoria reserva 96 MiB de runtime, cuenta 160 bytes por vértice densificado, 128 por celda candidata y 128 por vértice de entrada (≈151 MiB en los máximos configurados). El preflight de ventana sucede antes de densificación/overlay; no se puede interrumpir una única llamada nativa de GDAL/GEOS. El backend se mantiene en 1 CPU/768 MiB y se rechaza el exceso sin resultados parciales.

### Validación efectuada

| Área | Resultado |
| --- | --- |
| Casos sintéticos | `test_solar_zonal_statistics.py`: 27/27 aprobados en contenedor desechable sin red. Incluye geometría, áreas/latitudes, huecos, MultiPolygon, bordes y slivers, NoData/máscaras, límites, productos, presupuesto, invariantes y estabilidad. Expectativas de área de rectángulos independientes y analíticas. |
| Datos instalados | 28 combinaciones reales: cuatro originales × Jaén, Creta, Marrakech, Santiago, Sídney, Atlántico y frontera España–Francia. Referencia separada leyó valores nativos GDAL y derivó áreas con fórmula CEA; recuentos, min/max/media/varianza y superficies coincidieron dentro de tolerancia. |
| Cobertura | SARAH3 en Santiago/Sídney devuelve `no_data`, sin fallback; Atlántico devuelve `no_data`. Polígono que cruza el borde occidental de SARAH3: 75 % de extensión, `partial_data`, coherente con la referencia. |
| Operación GEO derivada | `create_overlay("intersection", ...)` produjo una superficie sintética que se analizó directamente con SARAH3 (`available`, dos celdas), sin guardar geometría. |
| Mediciones 1 CPU/768 MiB | 1 celda: 0,0054 s; región de 100 celdas: 0,0082 s; hueco/64 candidatas: 0,0081 s; polígono/1.000 posiciones: 0,0174 s; región/6.400 candidatas: 0,3432 s; 160.000 celdas rechazadas en 0,0035 s. RSS máximo observado 113,1 MiB; no es prueba de carga. |
| Regresiones | **146/146** aprobadas en una ejecución aislada: `test_solar_zonal_statistics`, `test_zonal_statistics`, `test_zonal_statistics_validation`, `test_geometry_operations`, `test_geometry_operation_errors`, `test_geojson_validation` y `test_solar_catalog`. Incluye los 27 casos solares. No se repitieron auditorías ajenas ni suites DSS. |

El motor se probó solo en contenedores desechables: código y volumen solar montados en solo lectura, red desconectada, almacenamiento temporal efímero. No se reiniciaron servicios habituales ni se modificaron rásteres, bases, volúmenes, secretos, `.env`, publicaciones o datos de trabajo. El acceso ordinario al socket Docker fue denegado; se obtuvo autorización de ejecución de solo lectura y de los contenedores de prueba sin modificar permisos del host.

### Continuidad 04C.3B propuesta, no iniciada

Propuesta: endpoint autenticado `POST /api/solar/zonal-statistics` con `{geometry, product_id}` únicamente; el cliente no envía rutas. Devuelve el contrato interno sin persistir. El adaptador HTTP mapearía geometría inválida a 422, ID desconocido a 404, producto no disponible/no autorizado a 409, presupuesto a 413 y errores internos a 500 sanitizado. No decidir elegibilidad DSS ni crear criterios hasta revisar cobertura y representatividad. Este seguimiento no inicia 04C.3B ni autoriza el siguiente hito; esperar revisión externa.

## 04C.3B.1 — API de estadísticas zonales solares y robustez

### Checkpoint y alcance

Continuación en los repositorios originales y rama `feat/gis-dss-integration`: GIS partió de `3e85118837c4abae2ad9ce2a7a456384da67cd4d`; DSS partió de `1b2384e09391e0ad7de44aaaf10b6ec79ca9c0b7`. Se preservó el cambio local ajeno `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx`, que no se editó ni se incluirá en el commit. GIS publicó `d8c0a0c962a8d4a2e4ec31391ac31d1faffb5ed4`; este commit DSS actualiza solo el seguimiento del hito.

GIS añadió `POST /api/solar/zonal-statistics`, autenticado mediante la sesión compartida DSS y el origen canónico GIS. El cuerpo estricto acepta exclusivamente `geometry` Polygon/MultiPolygon y `product_id`; su esquema OpenAPI documenta ambos campos obligatorios y el modelo de respuesta tipado. El adaptador reutiliza el catálogo y motor existente. Un ID desconocido da 404; un producto conocido no aprobado, no instalado o no verificado da 409; petición inválida, presupuesto excedido, fallo interno y concurrencia se expresan como 422, 413, 500 y 503, respectivamente. Los mensajes no reflejan coordenadas, cuerpos, rutas ni detalles nativos. Se mantiene el límite de 6 MiB/50.000 posiciones para GeoJSON y 8 MiB para el cuerpo API.

El contrato de resultado interno versión 1.0, las estadísticas nulas, la identidad SHA-256 sin ruta y los cuatro únicos productos analíticos permanecen vigentes. No hay persistencia, fuente alternativa, rendimiento fotovoltaico, migración, dependencia nueva, cambio DSS ni modificación de Decision Plugins.

### Robustez del motor y concurrencia

Se reprodujo que el piso de intersección por celda de `max(10⁻⁶ m², 10⁻¹² × área de celda)` podía tratar como `no_data` una parcela completa de área positiva menor que ese piso. Se limita ahora por `10⁻¹² × área total de geometría`; la tolerancia de cobertura/reconciliación es `max(8 × ulp(área de referencia), min(10⁻⁶ m², 5 × 10⁻⁹ × área de referencia))`. Así se conserva la supresión de slivers numéricos sin convertir áreas pequeñas válidas o coberturas fraccionarias en cero; los bordes compartidos siguen aportando cero superficie.

El plazo cooperativo de 15 s se verifica tras las operaciones nativas, lecturas raster, recorridos de celdas, retornos de área vacía y antes de emitir el resultado. Una única operación nativa no se puede cancelar de forma segura. El endpoint síncrono corre en el pool de hilos FastAPI; un lock no bloqueante por proceso rechaza una segunda estadística activa con 503 y se mantiene hasta que termina el worker, incluso ante error. No se crea cola, worker propio, Redis ni gestor global y el lock no coordina procesos distintos.

### Validación efectuada

| Área | Resultado |
| --- | --- |
| Motor sintético | `test_solar_zonal_statistics.py`: 30/30 aprobados; nuevas regresiones para parcela positiva subumbral, cobertura parcial de superficie diminuta y vencimiento de presupuesto después de la intersección nativa. |
| HTTP por ASGI | `test_solar_zonal_api.py`: 7/7 aprobados en `app.main.app`, con sesión/origen de prueba y verificación DSS aislada. Incluye solicitud válida y `no_data` con estadísticas nulas, campos extra/ausentes, desconocido, rendimiento no autorizado, fuente no disponible, errores sanitizados, presupuesto, 401/403/413, lock concurrente y OpenAPI. |
| Datos GIS reales | Solicitudes ASGI al endpoint autenticado contra el volumen solar instalado y montado en solo lectura: Jaén SARAH3, Creta ERA5, ambos productos de plano óptimo, Santiago ERA5, Santiago SARAH3 (`no_data`), un cruce parcial del borde oeste SARAH3 y geometría derivada de una intersección GEO (`available`). |
| Regresiones existentes | **194 pruebas ejecutadas; 174 aprobadas y 20 omitidas** por `test_projects_api_integration.py`, que requiere `API_TEST_BASE_URL` y una base PostGIS desechable. Se incluyeron catálogo solar, zonales solares/topográficas, GeoJSON, operaciones geométricas y errores, límite de cuerpo y autenticación compartida. |
| Publicación y servicios | Tras las pruebas aisladas se reconstruyó/recreó solo el backend GIS (`37f76706ea2b` → `59d22d7b1397`). `/health` y `/health/database`: 200; OpenAPI incluye la ruta y los dos campos; catálogo y POST sin sesión: 401; WMS `GetCapabilities`: 200 y contiene la capa SARAH3. |

El intento de POST autenticado desde la pestaña GIS del navegador no pudo completarse: la evaluación de página disponible opera en modo de solo lectura y no expone `fetch`. No se extrajo ni copió la sesión. La sustitución ejecutada fue la prueba ASGI del `app.main.app`, con JWT de prueba y verificación DSS aislada, contra el volumen real de productos en solo lectura; se considera validación de aplicación, no una llamada del usuario real al backend activo. La llamada con sesión real queda como limitación.

Las pruebas se ejecutaron con 1 CPU/768 MiB, red desconectada, código fuente de solo lectura y volumen `/io/data` de solo lectura; las carpetas temporales se montaron bajo `/tmp`. No se tocaron los datos de trabajo, PostGIS habitual, otros volúmenes o servicios, secretos, `.env`, publicaciones, Decision Plugins ni `DrawingToolbar.tsx`. DSS solo incluye este seguimiento. 04C.3B.2 y el frontend no se iniciaron.

## 04C.3B.2 — Interfaz de análisis zonal solar

### Estado

El hito continuó en `feat/gis-dss-integration` desde GIS `d8c0a0c962a8d4a2e4ec31391ac31d1faffb5ed4` y DSS `594eb0ac2c9e4048b9c8d38ca973d828af6b9936`. GIS incorpora el motor robusto, cliente autenticado, validador de contrato, caché temporal en memoria y panel solar en detalles de geometría. DSS solo registra el avance; no cambió su código de producto.

### Motor y experiencia GIS

El algoritmo solar se identifica como `1.0.1`; el esquema público sigue en `1.0`. La tolerancia de conciliación es `max(64 × ulp(área), min(10⁻⁶ m², 5×10⁻⁹ × área))`. El plazo conserva `budget_exceeded` tras `Intersects`, `Intersection` y medida de área, para que el endpoint devuelva 413; fallos nativos OGR/GEOS mantienen su clasificación de procesamiento.

La ficha ofrece los cuatro productos PVGIS analíticos aprobados. `protectedFetch` envía solo geometría y `product_id`; el frontend valida el contrato y muestra estadísticas ponderadas, cobertura, representatividad y procedencia. La caché temporal se asocia a producto, superficie/revisión, sesión, proyecto e Issue. Se limpia al editar, borrar o cambiar de contexto, no se guarda en el proyecto y no afecta al análisis topográfico.

### Validación y límites

| Área | Evidencia |
| --- | --- |
| Backend | 36/36 pruebas del motor, 7/7 API y 22/22 catálogo aprobadas en contenedores/fixtures aislados. `test_projects_api_integration.py` aprobó 20/20 en stack y PostGIS desechables. |
| Frontend | `test:solar-analysis`, `test:solar-map`, `test:display-preferences`, pruebas seleccionadas de topografía y operaciones geométricas, `typecheck` y `build` aprobados. La build avisa de chunks >500 kB. |
| Sesión real | El navegador GIS ya autenticado ejecutó el POST contra el backend habitual; se verificaron los estados HTTP 200 en registros filtrados por método/ruta/estado, sin leer cookies, cabeceras ni cuerpos. La respuesta se vio en la ficha. |
| Jaén | SARAH3 horizontal 1.892,6; ERA5 horizontal 1.833,9; SARAH3 inclinación óptima 2.187,7 kWh/m²/año. La parcela de una celda muestra advertencia de representatividad y cambiar de producto conserva el resultado anterior en memoria. |
| Creta/GEO | ERA5 en superficie sintética: 1.881,1; intersección GEO de dos áreas produjo polígono temporal de 2,34 km² y 1.879,8 kWh/m²/año, con 100 % de cobertura. |
| Chile/cobertura | Santiago SARAH3 devolvió `no_data`, sin fallback; ERA5 elegido manualmente devolvió 2.093,4. Una geometría en el borde occidental SARAH3 mostró 50 % de cobertura válida y separó área exterior de NoData. |
| Ciclo | Edición y eliminación invalidaron resultados; el cambio 2D→3D→2D los conservó en el mismo contexto. Al cambiar a `Test`, no aparecieron resultados solares; se volvió al proyecto QA, que quedó con 0 elementos guardados. Se retiraron las superficies sintéticas no guardadas creadas en ambas pestañas. |
| Servicios | Solo se reconstruyó/recreó backend GIS y se recreó el frontend GIS por el flujo de desarrollo. Backend `/health`, `/health/database` y OpenAPI verificados. PostGIS y QGIS Server permanecieron activos; no hubo descarga ni escritura raster. |

El análisis topográfico real no se disparó en el backend habitual porque una ejecución puede generar rásteres de elevación/derivados y manifiestos persistentes en el volumen GIS, incompatible con la restricción de no tocar los datos/volúmenes habituales. Las pruebas de regresión topográfica sí aprobaron. Para cerrar la comprobación visual end-to-end del terreno se necesita almacenamiento desechable explícito. La ventana conectada no permitió fijar un viewport estrecho; el panel se inspeccionó a su ancho habitual.

No se implementó persistencia solar, migración, criterio DSS, rendimiento fotovoltaico ni cambio de Decision Plugin. No iniciar 04C.4 hasta la revisión externa de este hito.

## 04C.4A — Persistencia backend de análisis solares

GIS implementó `gis.geometry_solar_analyses` en Alembic `0006_geometry_solar_analyses` (`0005_shared_dss_auth` → `0006_geometry_solar_analyses`). La tabla independiente conserva snapshots JSONB completos por geometría/revisión/producto y su procedencia PVGIS, sin reutilizar la tabla de análisis topográficos. El borrado sigue la geometría; las publicaciones objetivas históricas mantienen su almacenamiento independiente.

La API de guardado recalcula del lado servidor desde la geometría PostGIS, revisa acceso y revisión antes de insertar, y usa fingerprints de ejecución/contenido más unicidad PostgreSQL para validar correspondencia e idempotencia. La cabecera `X-Solar-Execution-Fingerprint` del análisis temporal permite a la futura interfaz comparar el recálculo; no constituye prueba de autenticidad del cliente. El historial y detalle devuelven snapshots completos aun si el raster deja de estar instalado, e informan la disponibilidad actual aparte.

Validación ejecutada en PostGIS efímero: upgrade/downgrade/re-upgrade, permisos mínimos, HTTP real con productos PVGIS en solo lectura, `available`/`partial_data`/`no_data`, dos productos, revisión histórica, intersección GEO, concurrencia/idempotencia y lectura idéntica tras recrear el backend sin el raster. Las regresiones topográficas de unidad y persistencia aprobaron; no se ejecutó un job topográfico real porque el almacenamiento raster temporal estaba vacío.

Estado al aprobar 04C.4A: DSS, Decision Plugins, criterios solares y publicaciones solares permanecían sin cambios; la migración local y el frontend todavía estaban pendientes. La sección 04C.4B siguiente registra el trabajo local posterior y no inicia criterios DSS.


## 04C.4B — Persistencia frontend, recuperación e historial solares

GIS completó el ciclo de persistencia desde el panel solar: cálculo explícito, guardado explícito con solo revisión/producto/fingerprint, hidratación perezosa por producto, historial paginado y detalle histórico independiente. Para geometrías persistidas y elegibles se usa la GeoJSON canónica de PostGIS; geometrías temporales o modificadas permanecen no guardables hasta analizar explícitamente la revisión persistida. Se mantienen los contratos 200/201, los mensajes de conflicto/resultado incierto y la protección frente a respuestas tardías.

Se aplicó localmente y de forma controlada únicamente la migración `0006_geometry_solar_analyses`. El PostGIS habitual y su volumen no se recrearon; se reconstruyó/reinició solo backend y frontend GIS. La verificación conservó las tablas ajenas y los snapshots solares se guardaron en una tabla separada de análisis topográficos. En la sesión GIS real se guardaron SARAH3 y ERA5 para la revisión 1 y SARAH3 para la revisión 2 de una geometría sintética; tras recargar, los dos productos de revisión 1 se recuperaron sin recalcular y se consultaron como históricos tras editar. El historial volvió a la revisión vigente explícitamente.

Las pruebas frontend de persistencia, fingerprints, solar, historial, sesión y geometría, `typecheck` y `build` pasaron. Sobre el backend final, `test_solar_*.py` pasó 75 de 81 pruebas; se omitieron 6 al repetir dentro del contenedor sin `API_TEST_BASE_URL` ni el fixture de reinicio, y la suite nueva de carreras pasó 5/5. La ejecución HTTP/PostGIS desechable configurada ejecutó 6 casos de persistencia: 4 aprobados y 2 omitidos por el fixture de reinicio independiente. Esa integración comprobó `available`, `partial_data`, `no_data`, concurrencia e intersección GEO; una integración topográfica real más solar comprobó coexistencia en la misma geometría sintética con raster de solo lectura y manifiestos efímeros. No se completó el descubrimiento backend completo; el intento visual parcial desde navegador devolvió error genérico de procesamiento. No se declara validada la comparación objetiva real.

No se implementaron criterios solares, rendimiento fotovoltaico, Decision Plugin ni publicación solar en DSS. 04C.5 queda pendiente de revisión externa de 04C.4B; no iniciar integración DSS antes de esa aprobación.


## 04C.4B.1 — Estabilización de persistencia solar antes de DSS

Este seguimiento no incorpora código de producto DSS, criterios, rendimiento fotovoltaico, Decision Plugins ni publicaciones. La comparación objetiva topográfica existente pasó 2/2 pruebas HTTP/PostGIS en un stack desechable y sigue sin recibir indicadores solares. También pasó la coexistencia de instantáneas solares con un resultado topográfico para una geometría sintética.

El caso parcial reproducido en navegador usó SARAH3 horizontal sintético. El motor GIS devolvía 500 porque la suma de seis intersecciones celulares difería del polígono recortado en `7.99 × 10⁻⁶ m²`; el límite de área era `1 × 10⁻⁶ m²`. La corrección traduce temporalmente la geometría y celdas CEA a un origen local, conserva tolerancias y cobertura parcial, y versiona el algoritmo como `1.0.2`. El POST zonal en navegador ahora devuelve 200, el snapshot parcial se guarda con 201 y vuelve a recuperarse tras recargar. Los snapshots previos `1.0.1` continúan consultables como históricos. Una geometría sin cobertura SARAH3 mostró `no_data`; ERA5 solo se usó después de una selección explícita.

### Criterio propuesto para 04C.5A (sin implementación)

- Identidad del criterio basada en ID estable de producto PVGIS + plano, nunca solo en su nombre de UI.
- Unidad de comparación `kWh/m²/year`; objetivo de maximización.
- Producto y plano constantes entre alternativas. Una mezcla SARAH3/ERA5 o plano horizontal/óptimo no es comparable dentro del mismo criterio.
- Política de cobertura y umbral aprobados antes de habilitar elegibilidad. Guardar por separado cobertura, NoData, área fuera de extensión y representatividad; `single_cell` debe advertirse y su elegibilidad dependerá de la política acordada.
- Consumir solo el snapshot más reciente de la revisión actual y producto seleccionado. Los históricos pueden consultarse, pero no alimentar un valor DSS vigente.
- Tratar `no_data`, snapshots ausentes o incompatibles como “no comparable”, sin imputar, promediar productos ni hacer fallback automático.
- Conservar proveedor, edición y periodo, producto, plano, unidad, revisión geométrica, estado/cobertura, identidad SHA-256 del raster y manifiesto, método y versiones de esquema/algoritmo. La publicación DSS debe congelar el snapshot e identidad usados para que futuras recalculaciones no alteren resultados ya publicados.

La geometría, los umbrales de cobertura y la política para una sola celda requieren revisión externa antes de convertir la propuesta en contrato DSS. Mantener el hito en pausa tras 04C.4B.1; no iniciar 04C.5 hasta recibir aprobación.

## 04C.5A — Contrato de criterios solares (preparación GIS; DSS sin cambios de producto)

04C.4B y 04C.4B.1 quedan cerrados. GIS prepara cuatro definiciones internas versionadas para `result.statistics.weighted_mean`: ERA5/SARAH3 × plano horizontal/inclinación óptima. Sus IDs incluyen producto y periodo, están dentro de 57 caracteres y se vinculan a los IDs oficiales del catálogo PVGIS 6. Unidad `kWh/m²/year`, periodo `2014-2024`, categoría `solar` (`Energía solar`) y recomendación de maximizar. La inclinación óptima es la del producto raster, no una optimización de instalación. El módulo interno no registra esos criterios en el catálogo HTTP existente.

La política `solar-objective-eligibility-1.0` exige un snapshot persistido más reciente de la revisión actual y el producto exacto, validación de identidad y procedencia, contrato/esquema/algoritmo/método soportados, cobertura completa con los límites numéricos aprobados, una celda válida como mínimo y una media finita no negativa. Cero es un dato válido; ausencia, NaN, Infinity y `no_data` no se convierten en cero. `partial_data` puede conservar una media solo como referencia informativa y nunca como valor automático. Una celda única se conserva con advertencia sobre variabilidad intrapíxel. No hay umbral de cobertura inventado, imputación ni fallback de producto.

La consulta GIS selecciona por geometría, producto y revisión con orden `calculated_at DESC, saved_at DESC, id DESC`, valida las dos identidades geométricas por separado (EWKB/PostGIS y GeoJSON/binario solar), y comprueba ejecución y contenido sin reabrir el raster. La disponibilidad actual de la fuente queda independiente del snapshot histórico. Una firma global de compatibilidad cubre definición/política, producto/proveedor/edición, fuente, plano, unidad/periodo, identidad de raster/manifiesto, CRS/resolución/píxel, contrato y algoritmo/método. No mezcla `1.0.1` con `1.0.2`. La compatibilidad se evalúa sobre todo el conjunto de alternativas aunque pertenezcan a distintos proyectos; solo se puede acceder a proyectos autorizados del mismo actor.

### Puntos de integración para 04C.5B y 04C.5C

- `Backend/modules/gisIntegration/resolveGisIssueSources.js` compara ahora unidad, `definition_version` y `method` entre publicaciones; conserva principalmente procedencia topográfica y no exige una identidad solar de compatibilidad global. 04C.5C deberá verificar además la firma solar y congelar los snapshots incluidos.
- `Backend/modules/gisIntegration/gisPublicationClient.js` normaliza definiciones y celdas, pero hoy no aplica una política de cobertura ni conserva un contrato de snapshot solar.
- `Backend/modules/issueDrafts/generate.js` comprueba que las definiciones entre proyectos coincidan por unidad/versión/método/categoría; 04C.5B deberá usar la compatibilidad completa del resolvedor sobre todas las alternativas.
- 04C.5B ya integra selección y preview solo en GIS, con disponibilidad, cobertura y representatividad por alternativa. No modifica código DSS ni permite publicar o finalizar criterios solares.
- 04C.5C ampliará publicación y resolución para conservar identidad, valor autorizado y procedencia aunque cambie la geometría de trabajo. Se mantendrán alternativas manuales y resultados ya publicados.

En 04C.5A no se modificó código de producto DSS, modelos, Decision Plugins, finalización ni publicaciones. La ejecución y publicación del resolvedor quedan registradas en este hito GIS; la siguiente integración visual y funcional espera revisión externa.

La implementación GIS de 04C.5A quedó validada en un PostGIS desechable: 207 pruebas unitarias/regresiones focalizadas, 2 pruebas PostgreSQL del resolvedor, 3 pruebas HTTP de persistencia solar y 1 regresión HTTP de comparación existente. Se verificaron medias completas sin redondeo, una cobertura parcial que queda solo como referencia, `no_data` sin imputación, advertencia `single_cell`, autorización por propietario y compatibilidad entre proyectos. Los detalles de ejemplos, entorno y omisiones están en `CreteValleyGIS/docs/manual-desarrollo.md`.

## 04C.5B — Preview GIS de criterios solares (DSS sin cambios de producto)

GIS expone `GET /api/issue-preparation/catalog`, un catálogo acotado que combina criterios existentes con las cuatro definiciones aprobadas generadas desde `solar_products.PRODUCTS`. El catálogo objetivo general permanece sin cambios. Las definiciones solares declaran `preview_available: true` y `publication_available: false`.

`POST /api/issue-preparation/preview` conserva el mecanismo actual de selección multiproyecto y acepta criterios tradicionales y solares en la misma matriz. Dentro de una transacción `REPEATABLE READ READ ONLY`, GIS valida versiones y permisos, resuelve los criterios tradicionales y llama una vez al resolvedor solar con todas las alternativas. El valor de referencia, elegibilidad individual, compatibilidad global, valor evaluable, cobertura, recuentos, representatividad y procedencia se transmiten por separado. Los valores parciales continúan informativos y `null` no se convierte en cero.

La selección solar del asistente permanece en memoria GIS y no se escribe en el draft DSS. La interfaz bloquea la generación mientras quede un criterio solar seleccionado y permite retirarlo para continuar por el flujo tradicional. La ruta de publicación GIS conserva su modelo estricto tradicional: una llamada HTTP autenticada directamente como servicio DSS con un ID solar se rechaza con 422 antes de escribir. No hay un interruptor de activación. DSS no incorpora matrices, fuentes ni Decision Plugins solares en 04C.5B.

La validación PostGIS/API de QA pasó **2/2** con productos PVGIS instalados y volumen raster montado en solo lectura. Incluyó dos proyectos, cuatro criterios solares y uno tradicional, además de cobertura parcial, ausencia de datos, snapshot ausente, advertencia `single_cell`, conflicto de geometría 412 y rechazo de publicación solar 422. Los recuentos de snapshots y publicaciones se mantuvieron iguales antes y después. El preview pequeño de dos alternativas y cinco criterios tardó **95,4 ms** en esa instancia QA. Después, una inspección visual autenticada sobre el borrador sintético existente mostró los cuatro productos, la matriz con snapshots ausentes y el bloqueo de generación. Al recargar y recuperar el borrador, el criterio solar no apareció en la selección persistida; no se generó ni publicó ningún Issue. El catálogo de preparación normaliza `dependencies` solares ausentes a `[]` y cada celda conserva el `product_id` canónico aun sin snapshot. Las pruebas unitarias del preview GIS pasaron **10/10** tras estos ajustes, el resolvedor **19/19**, el frontend **4/4**; la suite backend completa quedó en 326 aprobadas y 42 omitidas por requerir servicios externos. Los límites, resultados y estado visual quedan en `CreteValleyGIS/docs/manual-desarrollo.md`.

### Siguiente revisión: 04C.5C

Antes de habilitar una publicación DSS se deberá congelar el snapshot solar y su fingerprint en la publicación GIS; validar compatibilidad global y elegibilidad en el cliente y resolvedor DSS; conservar procedencia discriminada y valores históricos si cambia la geometría de trabajo; y probar edición, eliminación, selección manual y regeneración del draft. Esta etapa queda detenida hasta la revisión externa de 04C.5B.

## 04C.5C.1 — Contrato de publicación GIS listo para integración (DSS sin cambios de producto)

Este hito añade en GIS un preview exacto versionado y prepara `objective-comparison-publication-1.2` para criterios solares. Los criterios tradicionales siguen en 1.1. El fingerprint `issue-preparation-sha256-v1` identifica actor, alternativas/proyectos ordenados, versiones/revisiones y hashes geométricos con formatos separados, criterios/definiciones, política, firmas globales y snapshot/ejecución/contenido/valor evaluable por celda. La publicación 1.2 incluye `preparation_identity`, `solar_compatibility` y resultados completos bajo `solar_analyses`; el valor de celda es exactamente `evaluation_value` y `result.statistics.weighted_mean`. No hay cambios en este repositorio ni se genera un Issue con estos documentos en 04C.5C.1.

### Contratos DSS actuales que condicionan 04C.5C.2

- `Backend/modules/gisIntegration/gisPublicationClient.js` envía actualmente `draftId`, `draftVersion`, alternativas y criterios; no retiene fingerprint de revisión ni envía `preparationFingerprint`. La respuesta se limita a tamaño de 6 MiB y comprobaciones básicas de ID, criterios y alternativas. Hay que validar el formato 1.2 antes de cualquier merge.
- `Backend/modules/gisIntegration/resolveGisIssueSources.js` busca celdas por ID de criterio, unidad y snapshot geométrico. Hoy considera `status === "available"` y un `value` finito; guarda procedencia principalmente topográfica. También conserva una celda fallback y puede continuar buscando una publicación disponible. Para solar debe prohibir esa selección alternativa, comprobar `evaluation_eligible`, firma global y correspondencia con el snapshot archivado, y consumir solo `evaluation_value`.
- `Backend/modules/issueDrafts/generate.js` valida definición básica igual entre publicaciones por unidad/versión/método/categoría y mezcla referencias GIS con valores previos. En append/replace la comprobación nueva debe abarcar las publicaciones retenidas y añadidas en el conjunto final. La compatibilidad interna de la publicación GIS nueva no garantiza que sea compatible con las fuentes ya importadas al draft.
- Las alternativas manuales se mantienen. No se asignarán valores solares GIS a una alternativa manual ni se completarán celdas pendientes. Si el modelo no acepta criterios objetivos continuos, se conserva su modo manual existente; no se modifica Decision Plugins ni TOPSIS.
- La lectura «Ver en GIS» usa la geometría publicada y `analyses` topográficos. Para datos solares históricos debe leer `solar_analyses.result` del mismo documento inmutable. La cartografía actual deberá distinguirse del análisis solar congelado.

### Secuencia propuesta para 04C.5C.2

1. Añadir a la revisión final de preparación del draft una consulta exacta de preview con alternativas y criterios finales. Guardar fingerprint y formato junto a `IssueDraft.version`; cualquier edición del draft, alternativas u orden/criterios invalida esa revisión y obliga a actualizarla explícitamente.
2. `gisPublicationClient.js` envía ese fingerprint con el ID/versión del draft. Un 409 se muestra como preparación desactualizada: recuperar valores y volver a revisar antes de publicar. Un reintento de red solo repite el mismo cuerpo y la misma versión para conservar la idempotencia GIS.
3. Antes de mezclar datos, validar versión 1.2, estructura y tamaños, identidad de preparación común entre publicaciones, criterios, UUIDs, productos, formatos/hash, algoritmo, geometría congelada, resolución y coincidencia binaria entre la celda y el resultado archivado. Recalcular compatibilidad por criterio sobre todas las publicaciones del conjunto GIS final.
4. En append/replace comprobar compatibilidad incluyendo las publicaciones ya retenidas por las alternativas/criterios del draft. Si firmas difieren, pedir reemplazo o retirada explícitos. No buscar versiones históricas “available” para rellenar una celda ausente ni resolver silenciosamente con otro producto.
5. Propagar a las fuentes DSS el snapshot, unidad, producto, cobertura, calidad, advertencias, firma, revisión, dos identidades geométricas y fingerprints de ejecución/contenido. Solo `evaluation_value` con `evaluation_eligible: true` alimenta la evaluación; `reference_value` permanece informativo. Mantener valores y estados manuales/pending sin inventarlos.
6. Extender «Ver en GIS» para mostrar la geometría y los resultados solares archivados desde el JSON de publicación, sin consultar catálogo/raster actual. Mantener la lectura de publicaciones 1.1 y los Issues históricos.

La implementación GIS no activa el catálogo para publicación normal: `publication_available` sigue en `false`, el asistente GIS no persiste criterios solares en el draft DSS y «Generar» permanece bloqueado. La validación 04C.5C.1 aprobó en GIS 74/74 pruebas unitarias focalizadas y 3/3 pruebas HTTP/PostGIS desechables, incluida una publicación mixta multiproyecto con cuatro productos PVGIS, su reintento, conflicto por snapshot nuevo, lectura tras editar/eliminar geometrías y una regresión de publicación tradicional 1.1 con la identidad UUIDv5 anterior. El preview de dos alternativas y cinco criterios tardó 46,5–110,3 ms en dos ejecuciones locales de QA; los documentos multiproyecto ocuparon 78.325 y 80.854 bytes canónicos. Los detalles y el ejemplo capturado están en `CreteValleyGIS/docs/manual-desarrollo.md`.

No se modificó código de producto DSS ni frontend, no se creó ni finalizó ningún Issue y no se aplicaron migraciones o escrituras en las bases habituales. Las suites HTTP tradicionales que lanzan análisis topográficos se omitieron después de detener un runner temporal al encontrar el volumen raster en solo lectura; no se cuentan como aprobadas. Esperar la revisión externa de 04C.5C.1 antes de modificar producto DSS o iniciar 04C.5C.2.

## 04C.5C.2 — Integración definitiva de criterios solares en DSS, evaluación y consulta histórica

### Selección y preparación revisada

`IssueDraft` acepta los cuatro IDs solares autorizados junto con criterios tradicionales, manteniendo los límites, validación de referencias, propietario y control optimista existentes. El draft persiste selección y orden; no almacena matrices ni documentos de publicación completos. Un cambio del wizard invalida la revisión interna. La respuesta pública solo expone `preparationReviewed` cuando coinciden versión, selección y sesión.

`POST /api/auth/gis/drafts/:id/preparation/review` solicita a GIS un preview con los valores exactos de alternativas y criterios del draft. Guarda con CAS el formato `issue-preparation-sha256-v1`, fingerprint, versión, identidad ordenada de selección y contexto de sesión. Registrar la revisión no incrementa la versión, así no invalida el resultado que acaba de aprobarse. La generación vuelve a comprobar pertenencia, versión, selección, sesión, elegibilidad y fingerprint vigente; ocultar el botón en frontend no sustituye este control.

En el paso final, GIS presenta ese preview exacto, permite actualizarlo explícitamente y no considera revisada una respuesta obsoleta. `AbortController` y la identidad de borrador/sesión/selección protegen las consultas concurrentes. El frontend transmite el fingerprint emitido por GIS sin intentar reconstruir su canonicalización. Ante 409/412/422 conserva el draft y solicita revisar los valores actualizados; los reintentos de red reutilizan el mismo cuerpo y versión.

### Validación y merge de publicaciones

`solarPublicationContract.js` valida de forma estricta documentos 1.2 y conserva las versiones tradicionales soportadas, incluida 1.1. Rechaza versiones desconocidas, datos incompletos/duplicados, fuentes solares ambiguas, identidades incoherentes, snapshots o celdas que no correspondan, cobertura/elegibilidad no aceptable y diferencias entre el valor evaluable y el resultado archivado. Recupera los documentos congelados completos mediante el API de GIS después de recibir los resúmenes de publicación. GIS es autoridad del hash canónico; DSS comprueba formatos e igualdad de identidad/correspondencia entre documentos, sin reimplementar en JavaScript el hash Python. La normalización del contrato elimina únicamente la fórmula textual explicativa de tolerancia antes de comparar la identidad que GIS firma con parámetros numéricos.

La referencia de cada celda identifica publicación, proyecto GIS (UUID), alternativa, geometría/revisión, criterio, producto y snapshot exacto. Solo `evaluation_value` con elegibilidad positiva llega a evaluación objetiva. `append` comprueba compatibilidad entre nuevas fuentes y las ya retenidas en el wizard final; `replace` es explícito. No hay fallback a otra publicación solar. Los criterios y alternativas manuales se conservan; una alternativa manual no recibe valor solar y un modelo sin soporte de dominio numérico conserva su flujo de evaluación manual. No se modifican Decision Plugins ni la implementación TOPSIS.

La procedencia tipada se conserva en `Issues` y en sus campos de integración: snapshot, criterio/producto, versión, fuente, periodo/unidad, cobertura, representatividad, avisos, geometría, algoritmo e identidades/fingerprints. El normalizador de Issue reconoce correctamente el ID GIS de proyecto como UUID y no lo confunde con un ObjectId DSS. Las publicaciones 1.1, Issues sin datos solares y flujos tradicionales no requieren el fingerprint solar.

El botón existente «Ver en GIS» sigue siendo único. El detalle de alternativa recupera `solar_analyses.result` congelado desde GIS; no recalcula ni depende de la geometría/raster actual. La lectura no habilita guardar o editar desde el Issue y respeta autorización de owner y expertos.

### Evidencia de pruebas y limitaciones

| Área | Resultado |
| --- | --- |
| DSS backend | Suite completa aprobada: 116 archivos, 1.145 pruebas aprobadas y 1 omitida. |
| Regresiones DSS focalizadas | 9 archivos, 62 pruebas aprobadas para contrato solar, cliente GIS, generación/merge, fuentes y finalización. |
| Integración HTTP real desechable | 1/1 aprobada contra GIS/PostGIS con PVGIS real y DSS/MongoDB replicaset efímero. Publicó y leyó el resultado, generó el wizard, finalizó el Issue sintético idempotentemente, verificó TOPSIS `numericContinuous`, procedencia en MongoDB, alternativa manual sin valor solar, acceso de owner/expert/stranger y lectura idéntica tras eliminar la geometría. Se desactivaron correos; ninguna cuenta o dato habitual participó. |
| HTTP/PostGIS GIS adicional | `test_projects_api_integration.py` 20/20 y `test_objective_comparison_api_integration.py` 2/2 aprobadas en la pila temporal con directorios de resultados topográficos escribibles. |
| Frontend GIS | Cliente de preparación 4/4, typecheck y build aprobados. |
| Inspección visual | Se inspeccionó el panel solar en el navegador autenticado sobre un proyecto QA existente. No se realizó la secuencia visual de preview exacto y publicación porque no había snapshot en esa revisión y la sesión apunta a los almacenes locales habituales. No se modificaron datos para completar esa secuencia. La integración HTTP sintética sí verificó la transferencia funcional de extremo a extremo. |

La integración finaliza el Issue sintético en la base MongoDB efímera y comprueba la matriz objetiva persistida; no ejecuta la evaluación matemática normal. El valor GIS solo aparece en las dos alternativas respaldadas por snapshot, y la alternativa manual mantiene `null`. El correo y las notificaciones externas están desactivados; las notificaciones de prueba quedan confinadas a la base efímera.

Los HEAD iniciales fueron GIS `1d65cfca86f11facb417b7b7cf9ffbeeb8c53ca4` y DSS `e7cd57345481d34d1898e67c934f94282efd152b`, ambos en `feat/gis-dss-integration`. No se modificó TOPSIS, Decision Plugins, secretos, `.env`, migraciones PostgreSQL ni datos existentes; tampoco se generaron Issues o correos habituales.

### Despliegue local coordinado

Se reconstruyeron y recrearon DSS `backend`/`frontend` desde `docker-compose.dev.yml`; luego GIS `backend`/`frontend` desde `compose.yaml`. Se limitaron ambas operaciones a esos servicios con `--no-deps`; DSS se reinició primero y GIS después. Los servicios habituales de MongoDB, PostGIS, QGIS/QWC2 y modelos permanecieron activos. GET de salud posteriores: DSS `/api/health` 200; GIS `/health` y `/health/database` 200; frontends GIS 5177 y DSS 5173 200. No había migraciones requeridas.

La pila HTTP integrada fue temporal y separada: DSS usó MongoDB efímero de test y GIS/PostGIS un proyecto Compose con PostGIS `tmpfs`; los productos PVGIS se montaron solo en lectura. Tras aprobar 1/1, se pararon y retiraron los contenedores temporales GIS/PostGIS. No se eliminó ningún volumen, no se usó `down -v` y no se tocó una base habitual.

Tras revisar los diffs, los commits de implementación y documentación de 04C.5C.2 se publican por push normal en `feat/gis-dss-integration`; el informe de cierre registra los SHA completos.

04C.5C.2 está listo para revisión externa. La validación integral y cierre del bloque quedan reservados para 04C.6, que no se iniciará antes de esa revisión.


## 04C.6 — Estabilización final y contraste TOPSIS real

### Preparación exacta y fuentes archivadas

La generación solar exige el fingerprint exacto de la revisión visible en el navegador. DSS valida su formato, lo compara con `gis.reviewedPreparation`, comprueba draft, versión y sesión, y manda esa misma identidad a GIS. Al confirmar el wizard, el CAS Mongo vuelve a exigir fingerprint, versión y sesión. Una pestaña cuya revisión fue reemplazada por otra recibe 409 `GIS_PREPARATION_CHANGED`; la generación no cambia el wizard y el fingerprint nuevo sigue almacenado. Las respuestas de revisión que llegan tarde no sustituyen una generación autorizada con otra identidad. Los reintentos idempotentes solo recuperan una publicación de la misma selección/preparación. La publicación PostgreSQL ya aceptada se conserva si un CAS posterior entra en conflicto; no se afirma atomicidad distribuida.

La validación de fuentes solares comprueba que proyecto, geometría, revisión y formato/fingerprint EWKB de cada snapshot coinciden con la geometría principal congelada del Issue. Mantiene independiente el fingerprint de geometría solar. La lectura «Ver en GIS» sigue referencias exactas de cada celda hasta sus snapshots publicados; funciona con el análisis solar incorporado mediante `append` aunque la geometría original proceda de una publicación 1.1. La respuesta GIS añade el UUID relacional que PostgreSQL no almacena dentro del JSON publicado. Lecturas históricas continúan después de renombrar, editar o eliminar datos de trabajo; `replace` quita criterios GIS administrados y mantiene las alternativas y criterios manuales.

El contrato solar 1.2 verifica valores, identificadores de proyecto/publicación, fingerprints, cobertura reconciliada y elegibilidad. Los catálogos se leyeron con la sesión sintética autenticada: API de productos 200 y catálogo de preparación 200 con cuatro criterios solares publicables. Se mantienen los cuatro productos PVGIS aprobados; rendimiento fotovoltaico, Global Solar Atlas y nuevas capas no forman parte del contrato.

### Evaluación matemática normal con TOPSIS

La integración creó un Issue solo sintético con cuatro alternativas y cuatro criterios en el stack efímero. Se utilizó el modelo TOPSIS instalado en Decision Models Service y su endpoint real `/topsis`; la integración confirma `modelExecution.kind=decisionModelsService`. El cálculo independiente reprodujo la normalización vectorial euclidiana por columna, la multiplicación por pesos, los ideales según dirección, las distancias euclidianas y el coeficiente `d−/(d+ + d−)`. Cada score del plugin se contrastó con la referencia independiente a 10 decimales; en esta ejecución las representaciones numéricas observadas fueron iguales.

| Alternativa | Criterio manual (beneficio, 0,15) | Superficie ha (beneficio, 0,20) | Elevación media m (coste, 0,15) | PVGIS SARAH3 horizontal 2014–2024 kWh/m²/año (beneficio, 0,50) | Score TOPSIS / independiente | Puesto |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Manual alternative | 6 | 10 | 8 | 1800 | 0,1921190147689951 / 0,1921190147689951 | 4 |
| Parcel West 2 | 7 | 50,63830128985396 | 9 | 1958,4970703125 | 0,8188117570337505 / 0,8188117570337505 | 2 |
| Parcel West | 8 | 50,63830128985396 | 10 | 1957,2708740234375 | 0,8391030797817046 / 0,8391030797817046 | 1 |
| Parcel East | 9 | 50,63830128985396 | 11 | 1957,2708740234375 | 0,8078252847241016 / 0,8078252847241016 | 3 |

Orden final: **Parcel West → Parcel West 2 → Parcel East → Manual alternative**. Las tres alternativas GIS reciben las celdas solares y de superficie archivadas; elevación quedó `pending` en GIS y se evaluó con valores de entrada sintéticos para la prueba. La alternativa manual no tiene fuente ni evaluación solar GIS automática. Su 1800 de la matriz TOPSIS es una entrada explícitamente sintética del experto para completar la evaluación objetiva, no un valor atribuido por GIS. El criterio manual 6–9 también procede de la matriz sintética. Los pesos configurados suman 1 y el test verifica la matriz colectiva persistida que recibió el modelo y su ranking.

### Regresiones, builds, operación y límites

| Comprobación 04C.6 | Resultado |
| --- | --- |
| DSS backend | 66/66 pruebas en generación tradicional/solar, contrato, cliente GIS, fuentes y merge, distribuidas en ocho módulos. |
| Integración HTTP GIS–DSS | 1/1 aprobada; dos proyectos, tres parcelas GIS, tres snapshots SARAH3, preview exacto, publication 1.2, generación/reintento, Issue, evaluación TOPSIS real, historial, owner/expert/stranger/revocación, conflicto de pestañas y flujos `append`/`replace`. Bases MongoDB/PostGIS desechables, salida de correo deshabilitada. |
| GIS Python | 124/124 pruebas `unittest` en ocho módulos focalizados. Se observaron avisos GDAL de área para geometrías de punto en pruebas; la suite finalizó correctamente. |
| DSS frontend | 37/37 pruebas focalizadas en cinco archivos en el corte 04C.6. La suite global completa y la regresión frontend de fingerprint se ejecutan y documentan en 04C.6.1. |
| Modelo real incompatible | En el corte 04C.6 se comprobó el manifiesto y la política manual de ARAS. El Issue ARAS completo pasó después por HTTP real en 04C.6.1; el recorrido visual final se hizo con TOPSIS. |
| Builds | GIS TypeScript + Vite y DSS Vite aprobadas. DSS escribió el resultado en `/tmp/cv-dss-frontend-c6-build`; ambos muestran avisos de chunks mayores de 500 kB. |
| Endpoints habituales | DSS health, GIS health y health de PostGIS, GIS OpenAPI, frontends y QGIS/WMS solar `GetCapabilities`: HTTP 200. Catálogos con sesión: HTTP 200 en la integración autenticada. |

Una ejecución acotada midió: preview exacto **30,3 ms**; publicación/transferencia **53,4 ms**; lectura documental de dos publicaciones **11,0 ms y 68.271 bytes JSON**; finalización del Issue **83,0 ms**; resolución de fuentes congeladas **13,4 ms**; lectura histórica de tres snapshots **22,3 ms**. Son datos de una sola ejecución local, no carga representativa.

La inspección visual inicial usó una cuenta y datos sintéticos en navegador sobre GIS desechable. En ese corte todavía no se había completado el retorno al wizard DSS ni se había medido un viewport estrecho. 04C.6.1 registra el recorrido visual completo con TOPSIS, el Issue ARAS por HTTP y las mediciones móviles; la selección ARAS visual no forma parte del recorrido solicitado.

El PostGIS de QA estaba respaldado por `tmpfs`; los productos PVGIS y el código GIS se montaron solo en lectura. No hubo migraciones sobre la base habitual ni cambios en publicaciones o Issues habituales. Las builds y servicios activos permanecen locales; no se usó `down -v`, no se borró volumen ni se cambió `.env`, secretos o Decision Plugins. `DrawingToolbar.tsx` sigue siendo un cambio ajeno y queda fuera de los commits.

En el corte de 04C.6 estaban pendientes la secuencia visual de retorno a DSS, el Issue ARAS completo, la suite global frontend y los viewports estrechos. 04C.6.1 completa y registra esas comprobaciones.

## 04C.6.1 — Validaciones pendientes y cierre definitivo del bloque solar GIS–DSS

### Issue ARAS real y cálculo de referencia

La integración HTTP autenticada creó dos proyectos y dos parcelas, calculó y publicó snapshots PVGIS 6 SARAH3 horizontal reales desde el catálogo local de solo lectura, obtuvo el preview exacto y generó un draft. El Issue sintético usó ARAS disponible en el manifiesto activo (`apiModelKey=aras`, endpoint POST `/aras`, `alternativeCriteriaMatrix`, estado `ready`) con los dominios admitidos `numericContinuous` y `numericDiscrete`. No se alteró la política de automatización ni el plugin.

Se evaluaron tres alternativas en el orden Manual alternative, ARAS parcel 1 y ARAS parcel 2. Criterios, dirección y peso: Permitting readiness (beneficio, 0,2), irradiación PVGIS SARAH3 horizontal (beneficio, 0,5) y Superficie (coste, 0,3). El experto envió `[[3, 2300, 400], [5, 2500, 300], [7, 2700, 200]]` por el endpoint normal de evaluación. Las referencias solares congeladas de ARAS parcel 1 y 2 fueron 1791,2922382363006 (snapshot `fe8e502a-d54a-4658-bd2b-13c91e7d7f1f`) y 1765,3894118501253 kWh/m²/año (snapshot `e2433351-775b-461d-8ae1-70f78dc6d1bf`). Ambas quedaron con procedencia, `autoEvaluation=false`; la alternativa manual conservó `value=null` y ninguna procedencia solar. La matriz manual no reemplazó esas referencias históricas.

La respuesta real de ARAS fue `[0,6445455572228407; 0,7951175436048856; 1]`, con ranking **ARAS parcel 2 → ARAS parcel 1 → Manual alternative**. Se contrastó con referencia independiente de la variante instalada: los costes positivos se transforman mediante recíproco; se combina el ideal con la suma de valores transformados en cada denominador; se normalizan y ponderan matriz e ideal, y el score es la suma ponderada de la fila dividida por la suma ponderada del ideal. Los tres scores coincidieron exactamente. La lectura histórica GIS antes y después de evaluar preservó valores y snapshots originales.

### Aserciones TOPSIS vinculadas a GIS

La integración real `/topsis` ahora deriva cada celda esperada desde la alternativa y criterio persistidos. Para una celda con `autoEvaluation=true`, exige que tanto la matriz colectiva como la matriz efectiva del modelo contengan el valor de la publicación GIS autorizada, aunque la petición del experto envíe deliberadamente otro valor sintético. Para las celdas manuales exige el valor explícitamente enviado. También conserva las aserciones de matriz colectiva/efectiva, pesos, dirección y referencia independiente de scores. No hubo redondeo ni sustitución del input del plugin por valores de la referencia.

En la integración TOPSIS focalizada anterior, el endpoint real y el cálculo de referencia coincidieron. En la secuencia visual del Issue «QA solar round trip 04C.6.1», la matriz se completó en el flujo normal de experto y produjo los puestos Saved parcel · West (0,9634), Saved parcel · East (0,9479), Manual solar alternative (0,4719) y Small parcel · representativity check (0,0611). La alternativa manual usó una entrada sintética del experto, no una referencia solar GIS.

### Recorrido visual GIS–DSS e historial

En el selector GIS–DSS se revisaron cinco alternativas sintéticas: tres completas, una parcial de borde (49,545 % de área válida, seis celdas) y una sin snapshot. Con 3/5 evaluables, 1 parcial y 1 pendiente, el control de generación permaneció bloqueado. Al retirar las dos no publicables, quedaron 3/3 evaluables; el preview exacto persistió al recargar GIS. «Generar y abrir DSS» regresó al wizard real con criterios y alternativas. Desde DSS se finalizó y evaluó el Issue TOPSIS y se consultaron sus resultados.

El único botón «View in GIS» abrió la página histórica de solo lectura con tres alternativas publicadas. El detalle de Saved parcel · West enseñó snapshot PVGIS 6 SARAH3 horizontal 2014–2024, media ponderada **1791,29 kWh/m²/año**, cobertura 100 %, cuatro celdas, representatividad «Varias celdas» y estado «Completo». El panel indica que es snapshot inmutable, no la capa cartográfica actual.

El preview y el panel histórico se probaron en 768 px y 390 px (histórico a 390 px). No hubo overflow horizontal. Se encontró un solapamiento localizado en la cabecera histórica a 390 px; se compactó solo esa cabecera, dejando el regreso al DSS como botón icon-only accesible y ocultando allí el nombre del workspace y la búsqueda. La medición tras el cambio dejó la marca en 10–131 px y acciones en 158–380 px; el detalle histórico siguió visible.

### Regresión frontend, builds y estado operativo

La regresión GIS `test:issue-draft-generation` comprueba el envío literal del fingerprint revisado, conserva el contrato de generación tradicional, rechaza antes del HTTP fingerprints ausentes o inválidos, mantiene el draft tras un 409 y permite reintentar con fingerprint actualizado. `test:issue-preparation` cubre preview parcial/sin snapshot y descarta respuestas tardías de una selección anterior. Se usa el mecanismo existente de scripts/Node; no se añadió framework de pruebas.

| Comprobación | Resultado final |
| --- | --- |
| DSS backend focalizado | 8 archivos aprobados, 1 omitido; 55 pruebas aprobadas, 2 omitidas. La integración HTTP aislada ejecutó TOPSIS reforzado y ARAS real: 2/2 aprobadas. |
| DSS frontend | Suite global: 151 archivos aprobados y 1064/1064 pruebas. Build aprobada con salida en `/tmp/cvsolarqa61/dss-build` porque el `dist` habitual existente no era escribible por el usuario. |
| GIS frontend | Pruebas de preparación (6/6), fingerprint exacto, persistencia y análisis solar, criterios y comparaciones objetivas; `typecheck` y build aprobados. |
| GIS backend | `test_solar_objective_criteria`: 19/19. |
| Servicios | DSS/GIS/DB health, frontends, OpenAPI, WMS solar, DMS health y manifiesto: HTTP 200. Catálogos autenticados: HTTP 200. |

Las capturas de navegador y artefactos JSON se conservan en `/tmp/cvsolarqa61`, fuera de los repositorios. El QA usó MongoDB efímero aislado, PostGIS `tmpfs`, correo desactivado y PVGIS montado de solo lectura. No se ejecutaron migraciones, no se cambió `.env` ni secretos habituales y no se editaron Issues, publicaciones, rásteres, Decision Plugins o volúmenes habituales. El cambio ajeno de `CreteValleyGIS/Frontend/src/components/DrawingToolbar.tsx` permanece sin tocar y fuera del commit. ARAS se completó mediante HTTP, mientras la secuencia visual completa se probó con TOPSIS.

04C queda **propuesto para revisión externa final** en `feat/gis-dss-integration`. No se inicia 04D ni se amplía la automatización objetiva de ARAS.

### Propuesta de 04D — energía eólica, sin iniciar

04D debe comenzar con una decisión semántica sobre la variable y unidad (por ejemplo, velocidad o densidad de potencia), altura de referencia, periodo, estadística zonal y nivel de inferencia permitido. Después debe elegirse y aprobarse fuente/licencia/resolución, diseñarse catálogo y procedencia, fijarse reglas de cobertura/representatividad y versionarse snapshot y contrato de elegibilidad DSS. Las primeras regresiones deben usar datos sintéticos; no estimar producción de turbina sin modelo y supuestos aprobados. No se descargan datos ni se implementan criterios eólicos en 04C.6.

## DEMO.02.FIX.03 — Corrección de bordes topográficos y validación

### Causa y procesamiento corregido

En el pipeline anterior `prepare-terrain.py` recortaba el DEM a la caja objetivo antes de ejecutar `gdaldem`/Horn con `computeEdges=False`. Eso eliminaba vecinos de elevación que la fuente sí tenía fuera del recorte. Pendiente y orientación quedaban NoData en la primera fila/columna de ese ráster truncado; algunas geometrías incluían esos píxeles y la estadística zonal registraba una pérdida evitable. La selección de teselas también consideraba solamente el bbox objetivo, de modo que no siempre adquiría las teselas adyacentes necesarias para crear ese vecindario.

El pipeline nuevo usa el CRS UTM local elegido para cada bbox, construye una cuadrícula métrica de 30 m alineada hacia fuera y adquiere las teselas que intersectan el dominio ampliado. Aplica la reproyección bilineal al mosaico de teselas en esa cuadrícula; calcula los derivados Horn sobre el DEM extendido y deja que las estadísticas zonales apliquen después la geometría solicitada. El área exterior solo sirve como soporte de cálculo: no se suma a la geometría ni al denominador zonal. El raster de elevación ampliado también conserva su uso de visualización.

El halo nominal es de 60 m por lado: una celda de 30 m para el vecindario de Horn y otra celda para el soporte de muestras de la reproyección bilineal. La cuadrícula se alinea hacia fuera en múltiplos de 30 m, por lo que el soporte efectivo puede ser algo mayor; nunca se reduce el halo nominal. Así, `computeEdges=False` conserva su significado: la frontera exterior real del DEM puede seguir siendo NoData. No se extrapola el terreno. El límite existente de píxeles se aplica a la cuadrícula ampliada, antes de descargar o procesar.

La prueba de plano sintético confirma el gradiente de pendiente y la orientación esperados con tolerancia numérica documentada en el test. La unión de dos teselas proyectadas no produce una franja NoData. Al introducir un hueco real en la tesela, elevación, pendiente y orientación mantienen la máscara NoData correspondiente. El test también confirma que el borde exterior real permanece NoData, mientras que los píxeles interiores con soporte real se calculan. En un DEM llano, pendiente es cero y la orientación analítica sigue NoData; el producto cromático usa su clase de visualización plana aparte, sin convertirla en orientación científica de cero grados.

### Versiones, caché e historial

La preparación se identifica como `copernicus-glo30-horn-buffered-2px-v1` y los derivados como `horn-terrain-derivatives-3-buffered`. La identidad de caché incorpora la versión, las coordenadas proyectadas y las dimensiones exactas de la cuadrícula. Los manifiestos de derivados se validan frente a ambas versiones; una caché creada con el recorte anterior no se acepta para un cálculo nuevo. La identidad del análisis incluye el algoritmo/preparación actual. La adquisición reutiliza las teselas locales: en las recalculaciones documentadas se descargaron **0 bytes**.

Los análisis anteriores no se borraron ni se reescribieron. La API sigue leyéndolos con su procedencia histórica y no los trata como resultados nuevos. La carga de modelo 3D valida estrictamente el estilo de derivados declarado por esa procedencia; acepta la versión nueva únicamente cuando coincide exactamente y sigue admitiendo la versión histórica exacta. La modificación evita que un estilo válido con sufijo `-buffered` sea rechazado por una comprobación numérica demasiado estrecha, sin relajar fingerprints, hashes, CRS, algoritmo ni versión. Los snapshots y publicaciones anteriores siguen siendo inmutables. No se modificó DSS funcionalmente ni se ejecutaron migraciones.

### Comparación de superficies locales

Los porcentajes de cobertura espacial se derivan de la rasterización existente por centro de píxel y son aproximaciones; la fracción de píxeles válidos se informa por separado. Los estados no se fuerzan a «completo» mediante umbrales universales.

| Superficie (proyecto sintético) | Versión / CRS / resolución | Antes | Después | Estado y limitación observada |
| --- | --- | --- | --- | --- |
| Área 5, muestra en EPSG:32620 | Copernicus DEM GLO-30, Horn, 30 m | Elevación 78.012/78.012; pendiente y orientación 76.830/78.012 (98,484848 % de los píxeles; 98,468563 % de superficie válida). Huella 99,887353 %. Los 1.182 píxeles NoData de cada derivado estaban en el perímetro. | Elevación, pendiente y orientación 78.012/78.012. 0 píxeles incluidos NoData; huella 100 %; cobertura de superficie por centro de píxel 99,983464 %. Se recuperan los 1.182 píxeles de borde por variable. | Elevación, pendiente y orientación disponibles. Diferencia residual de 0,016536 puntos porcentuales en la aproximación de superficie; no son píxeles NoData. Cuadrícula preparada 402×202, halo nominal 60 m, 4 teselas, 0 bytes descargados. |
| Jaén, Área 4 de prueba | Copernicus DEM GLO-30, Horn, EPSG:32630, 30 m | 556/556 píxeles válidos en las tres variables; cobertura 100 %, disponible. | 556/556 en elevación, pendiente y orientación; cobertura 100 %, disponible. | Sin advertencias. Preparación 29×29, una tesela, halo nominal 60 m, 0 bytes descargados. |
| Creta, Área 4 de prueba | Copernicus DEM GLO-30, Horn, EPSG:32635, 30 m | 3.610 píxeles incluidos y válidos en las tres variables; cobertura 100 %, disponible. | 3.616 incluidos y válidos en las tres variables; cobertura 100 %, disponible. | Seis píxeles más por la nueva alineación de cuadrícula, sin pérdidas ni advertencias. Preparación 66×66, una tesela, halo nominal 60 m, 0 bytes descargados. |
| Área 6 pequeña, muestra de control | Copernicus DEM GLO-30, Horn, EPSG:32620, 30 m | En la revisión anterior de la misma geometría: 1 píxel incluido y válido por variable; cobertura de superficie 59,081416 %, huella 100 %, estado parcial. | 1/1 por variable; cobertura de superficie 59,081416 %, huella 100 %, estado parcial. | No hay un píxel NoData que el arreglo pudiera recuperar. El único píxel de 900 m² representa una geometría de 1.523,32 m² por el método centro-de-píxel; una sola observación no permite evaluar variabilidad espacial. La cobertura parcial se conserva correctamente. |

En el modelo 3D de Área 5, la cuadrícula de visualización tiene 8.320 muestras de elevación; pendiente y orientación tienen 8.128/8.320 (97,6923 %) porque 192 muestras del rectángulo de la malla caen fuera del polígono. Una comprobación de contención confirmó que no falta ninguna muestra de esos derivados dentro de la geometría. Esta cobertura de la malla rectangular no debe confundirse con la estadística zonal completa de Área 5.

Los cálculos nuevos registrados duraron 8,52 s en Área 5, 4,81 s en Jaén y 2,64 s en Creta; son duraciones de una ejecución local y los registros anteriores reutilizaban productos, por lo que no constituyen una comparación controlada. Para Área 6 no se conservó una medición comparable. El consumo máximo de memoria/CPU por trabajo no se midió; no se atribuye aquí un impacto de recursos no observado. Los tamaños de ráster permanecen limitados por el tope de píxeles aplicado también al buffer.

### Pruebas y estado de la integración

La regresión backend focalizada ejecutó **102/102 pruebas aprobadas en nueve módulos**: procesamiento sintético, versionado, autorización de jobs, estadísticas zonales y validación, persistencia, modelo 3D y análisis solar zonal/API. Dentro de ese total, el módulo de modelo 3D aprobó 27/27; no se suma dos veces. El test sintético cubre plano conocido, llano, mosaico y unión de teselas, NoData real, límite real del ráster y reutilización/invalidez de caché. Los tests zonales existentes mantienen el recorte estadístico sobre la geometría. Frontend: `npm run typecheck` y `npm run test:surface-analysis-coordinator` aprobados; este último verifica que un job con incidencias no se rotule como completado sin incidencias. `git diff --check` y el validador real del WMS PVGIS también aprobaron en esta ejecución.

Se comprobó en la aplicación que Área 5 persistió un análisis nuevo, recargó su resumen y abrió el modelo 3D con pendiente y orientación disponibles. Jaén y Creta también abrieron sus modelos 3D nuevos. No se sustituyeron resultados históricos. No se creó ni modificó ningún Issue DSS. **No se ejecutó en este hito un recorrido HTTP completo de publicación/selección/evaluación GIS–DSS**, ni se volvió a evaluar TOPSIS/ARAS con estas nuevas superficies. Las pruebas GIS focalizadas y el estado de salud de los servicios no sustituyen ese recorrido. Por tanto, no se afirma una validación de elegibilidad o transferencia DSS de estas áreas. Área 6 conserva el estado científico parcial por baja representatividad; el criterio o bloqueo exacto DSS no se inspeccionó y corresponde diagnosticarlo sin cambiar sus reglas en DEMO.02.FIX.04.

La salud HTTP de GIS, PostgreSQL/PostGIS, DSS, Decision Models Service y Model Forge se verificó en los contenedores habituales; el catálogo WMS solar conservó los cuatro productos PVGIS y sus solicitudes de mapa reales en las zonas cubiertas. GIS y DSS quedaron en ejecución. En el inventario general de Docker se observó además un contenedor de otro proyecto, `real-jaen-analytics-postgresql-dev-08c1-sports-data-1`, reiniciándose; no pertenece a estos stacks y no se modificó.

FIX.03 corrige la pérdida evitable de borde y estabiliza la recuperación 3D de la nueva procedencia. No resuelve NoData real de la fuente, ni la baja representatividad de un polígono cubierto por un solo píxel, ni clasificaciones de elegibilidad DSS. No se hizo una evaluación exhaustiva en multipolígonos, geometrías con huecos, cada caso de límite de tesela, varias reproyecciones extremas ni flujo GIS–DSS completo. Esas limitaciones permanecen visibles para la revisión siguiente; FIX.04, FIX.05, DEMO.03 y 04D no se iniciaron.

## UX.01–UX.06 — Cohesión visual GIS–DSS

La revisión GIS avanzó por seis hitos: UX.01 jerarquía, tipografía y controles; UX.02 análisis de superficies; UX.03 ficha y resultados; UX.04 proyectos, geometrías, operaciones y comparaciones; UX.05 cohesión de los tres visores; UX.06 preparación y consulta histórica GIS–DSS. DSS no necesitó cambios funcionales para mantener sus flujos de evaluación, referencias geográficas, alternativas manuales ni la separación entre valores autorizados y aportaciones del experto.

En UX.06, el asistente mantiene los tres pasos y la recuperación del borrador. `append` y `replace` se presentan como operaciones sobre la selección GIS, conservando alternativas y criterios manuales. El resumen de revisión prioriza valores y disponibilidad por alternativa; los datos técnicos secundarios quedan bajo demanda. La matriz distingue falta de análisis, cobertura insuficiente e incompatibilidad e indica que el análisis se completa desde la ficha GIS. Los criterios solares continúan sujetos a revisión exacta, compatibilidad global y elegibilidad individual antes de publicarse; no se relajaron las comprobaciones de identidad, versión, concurrencia, idempotencia ni persistencia inmutable.

En DSS, la consulta publicada sigue siendo de solo lectura: primero muestra el resumen, mantiene las estadísticas zonales en el detalle y separa procedencia e historial. La acción «Ver en GIS» continúa siendo única. Los dos Issues sintéticos consultados en la revisión UX.06 no tenían análisis zonales archivados, por lo que sus estadísticas históricas y modelo 3D no pudieron verificarse visualmente. En una prueba reversible con el borrador sintético, el API no devolvió matriz al seleccionar PVGIS sin snapshots y respondió «Una geometría o publicación GIS ya no está disponible»; la generación quedó deshabilitada y los criterios originales se restauraron sin crear un Issue. Las capas coloreadas de elevación, pendiente y orientación en el globo global siguen pendientes como ampliación independiente. No se inició 04D.

## DEMO.02.FIX.03.1 — Cierre de la validación topográfica y GIS–DSS (parcial)

### Resultado de la comparación de reproyecciones

Se comparó una superficie sintética WGS84 de 1 segundo de arco, continua y no constante, dividida en dos teselas adyacentes, con un warp de referencia de la superficie continua. La cuadrícula destino EPSG:32631 usa 30 m, está desplazada respecto de la cuadrícula fuente e incluye una banda NoData real. Warp de la VRT y warp de la superficie continua produjeron matrices idénticas para elevación, pendiente y orientación, incluidas las máscaras NoData; el camino de preparación ejercitado ahora también coincide exactamente con ese warp VRT. Esto confirma la interpolación a través de la unión en el caso sintético, no solo la continuidad de dos teselas ya proyectadas.

También se usaron las cuatro teselas Copernicus GLO-30 ya presentes localmente alrededor de una unión longitudinal y del ecuador. Son teselas EPSG:4326 de 3600 × 3600 y no declaran NoData. Con una cuadrícula UTM desplazada, warp de la lista de archivos y warp del VRT conservaron la misma máscara, pero no los mismos valores. En la banda estrecha alrededor de las uniones se observaron diferencias máximas de 2,450775 m en elevación (percentil 99: 1,0116 m), 3,55137 puntos porcentuales en pendiente (p99: 1,5372) y 178,04° en orientación circular (p99: 39,954°). En todo el destino, los RMSE fueron 0,06234 m, 0,11176 puntos porcentuales y 3,733° respectivamente. Las comparaciones angulares usan distancia circular, no la resta lineal de 0° y 360°. La máscara coincidió: no se observó pérdida de cobertura NoData en este caso real, aunque sí variación de interpolación junto a la unión.

El procedimiento adoptado crea primero una VRT estricta y usa esa VRT como única entrada de `gdal.Warp()`. En las teselas locales, el resultado del nuevo camino coincide exactamente con un warp independiente de esa VRT; en el fixture, coincide también con el ráster continuo de referencia. Los números de la comparación con la lista de entradas muestran la diferencia que se evita al dar a GDAL una sola fuente mosaico en la reproyección; no prueban una pérdida de cobertura en los datos reales usados. Las fuentes se rechazan antes de crear la VRT si difieren en CRS, banda, tipo, unidades, resolución, alineación o semántica NoData, se solapan o dejan huecos. No se rellena un hueco con cero ni se extrapola el terreno. La VRT intermedia vive en el directorio temporal del trabajo y se elimina al terminar; las teselas fuente no se alteraron.

Se publican nuevas identidades de procesamiento: preparación `copernicus-glo30-horn-buffered-vrt-2px-v2`, derivados `horn-terrain-derivatives-4-buffered-vrt` y esquema zonal `terrain-zonal-1.1-…`. Las solicitudes de caché incorporan la versión de procesamiento. Se añadieron identificadores y compatibilidad explícita para la preparación/derivados v1 anteriores, además de la versión legacy previa. Los manifiestos, huellas y comparación de algoritmo siguen siendo estrictos. No se reescribieron ni eliminaron los resultados o cachés históricos.

### Superficies recalculadas y persistencia

Los cuatro resultados v2 nuevos permanecen como análisis append-only en el proyecto sintético `04C.4B Validación solar 20261205`. La lectura de PostGIS se hizo dentro de una transacción `READ ONLY`.

| Alternativa | EPSG | Elevación / pendiente / orientación | Cobertura y estado observados | Estadísticas destacadas |
| --- | --- | --- | --- | --- |
| Área 5 | 32620 | 78.012/78.012 píxeles válidos por variable | Huella 100 %; cobertura de superficie por centro de píxel 99,983464 %; las tres variables `available` | Elevación media 76,023769 m; pendiente media 3,624048 % |
| Jaén, Área 4 | 32630 | 556/556 por variable | Huella y cobertura 100 %; tres variables `available` | Elevación media 502,900847 m; pendiente media 22,728402 % |
| Creta, Área 4 | 32635 | 3.616/3.616 por variable | Huella y cobertura 100 %; tres variables `available` | Elevación media 429,123557 m; pendiente media 23,569879 % |
| Área 6 pequeña | 32620 | 1/1 por variable | Huella 100 %; inclusión por centro de píxel 59,081416 %; tres variables `partial_data` | Elevación media 73,565285 m; pendiente media 3,153756 %; una muestra no permite estimar variabilidad |

En Área 6, los píxeles incluidos y válidos son ambos 1 por variable: no hay una muestra NoData perdida. El pixel de 30 m representa 900 m² de una geometría de 1.523,32 m²; el 59,081416 % es una aproximación por centro de píxel, no una huella ráster incompleta. `zonal_statistics.py` mantiene separadas `valid_pixel_fraction_of_included_percent`, cobertura superficial y cobertura de huella, y clasifica una única muestra como `partial_data` sin umbral porcentual universal.

En el navegador, el historial de Área 5 muestra el resultado v2 nuevo, el v1 anterior y el resultado legacy anterior. Se recuperó el resumen y se abrió el modelo 3D, que mostró 8.320/8.320 muestras visuales. Se seleccionó una entrada histórica y el modelo cargó; el modal no presenta la versión analítica del ráster de forma visible, así que no se atribuye la carga observada de forma inequívoca a una versión concreta. Las pruebas unitarias de compatibilidad cubren los manifiestos y esquemas exactos legacy, v1 y v2. Jaén y Creta abrieron también sus modelos v2. Los resultados históricos siguen en el historial y no se reutilizaron como el análisis actual.

### Matriz de elegibilidad observada y límites de la prueba

La tabla combina estados leídos del GIS con el comportamiento determinado en las funciones y pruebas existentes. «Publicación / DSS real» identifica las acciones que **no** se ejecutaron por falta de un stack GIS/PostGIS y DSS/Mongo desechable integrado. No se creó ningún Issue.

| Caso y criterio seleccionado | GIS: valor y estado | Contrato GIS y comportamiento DSS observado en código/tests | Alcance real de esta ejecución |
| --- | --- | --- | --- |
| Área 5, Jaén y Creta: elevación, pendiente u orientación | Cada variable tiene análisis y valor finito; las celdas GIS resultarían `available` si el criterio geométrico admite el polígono | `_cell()` usa el estado de la variable elegida; el `partial_data` global por sí solo no degrada una variable `available`. Para varias alternativas, `_mark_cross_alternative_incomparability()` degrada a parcial si cambian resolución, fuente, versión o fecha. No compara CRS. Con la misma fuente Copernicus y 30 m en las tres áreas, los campos observados no muestran una diferencia que active esa regla | Valores y estados por superficie se verificaron en PostGIS; selección, preview, publicación y transferencia HTTP de estos valores a un draft DSS no se ejecutaron |
| Área 6: cada criterio topográfico | Valor numérico conservado; `partial_data`; 1/1 muestra válida, huella 100 %, aviso de una muestra | `_cell()` conserva el valor y publica la calidad con estado parcial. DSS conserva la referencia numérica, pero `resolveGisObjectiveCellCompatibility()` establece `autoEvaluation=false` y razón `partial_data`. No equivale a dato ausente | Estado GIS consultado y regla DSS cubierta por las pruebas focalizadas; no se comprobó una selección/publicación HTTP en un draft |
| Superficie llana: orientación | No se encontró una geometría llana utilizable en el proyecto inspeccionado. El fixture existente mantiene orientación científica indefinida aunque la pendiente sea cero | Un valor de orientación ausente se clasifica como `insufficient_data` en `_cell()`; DSS devuelve `missing_values` y desactiva la evaluación automática. La clasificación de terreno plano para coloreado no crea un azimut científico | Fixture y código; no hubo superficie llana real ni publicación DSS |
| Área 5: PVGIS SARAH3 horizontal y óptimo seleccionados | Snapshots locales `partial_data`, con advertencia de geometría fuera de extensión o NoData; ERA5 horizontal/óptimo está `available` | `preview_issue_preparation()` resuelve los productos solares solo cuando se seleccionan. `_solar_publication_eligibility()` bloquea la publicación si cualquiera de las celdas solares seleccionadas no es evaluable. DSS exige revisión exacta y elegibilidad solar positiva antes de generar | Estados locales consultados; no se pidió preview ni publicación solar real con estas superficies |
| Área 5: esos mismos criterios SARAH3 no seleccionados | Permanecen parciales en el almacén, pero no son parte de la selección | `test_traditional_preview_does_not_call_solar_resolver` comprueba que un preview tradicional no invoca el resolver solar. La puerta solar de `issueDrafts/generate.js` se aplica únicamente si se selecciona un criterio solar | Regresión unitaria; no se ejecutó el flujo HTTP del borrador |
| Producto solar sin datos y topografía completa | No se encontró `no_data` en los productos solares de Área 5 ni en los cuatro productos PVGIS revisados para Jaén, Creta y Área 6 | Sin un ID solar seleccionado, sus estados no se consultan para la elegibilidad solar. Si se seleccionara, un valor no disponible impediría la elegibilidad según el contrato | No existe caso local observado para esa combinación; la rama no se validó en este recorrido |
| Varios criterios o alternativas mixtas | La matriz tradicional se calcula para los IDs de criterio seleccionados; solar se resuelve en una ruta separada | La comparabilidad entre alternativas cambia a parcial si se mezclan escala/resolución/fuente/versión/fecha. DSS retiene referencias parciales pero desactiva automatización por celda. La elegibilidad solar global solo depende de los solares seleccionados. Valores no seleccionados no bloquean el preview | Lectura de código y pruebas unitarias, sin construir ni evaluar una matriz HTTP con estas áreas |

Los puntos exactos de decisión son `Backend/app/objective_comparisons.py::_cell` y `_mark_cross_alternative_incomparability`, `Backend/app/issue_preparation.py::preview_issue_preparation` y `_solar_publication_eligibility`, `Backend/modules/gisIntegration/resolveGisObjectiveCellCompatibility.js`, `Backend/modules/gisIntegration/resolveGisIssueSources.js` y `Backend/modules/issueDrafts/generate.js`. La publicación tradicional conserva valores parciales como referencias; DSS no los activa para evaluación automática. La puerta estricta de generación aplica a criterios solares seleccionados. No se cambiaron umbrales, reglas de elegibilidad, contratos ni plugins.

### Recorrido HTTP GIS–DSS pendiente

No se completó el recorrido de selección, preparación, publicación, transferencia numérica, evaluación TOPSIS/ARAS y apertura geográfica solicitado. El entorno activo no ofrece un destino desechable integrado: el compose e2e disponible de DSS proporciona MongoDB de prueba, DMS, backend y frontend, pero no incluye GIS/PostGIS. El GIS habitual comparte los almacenes locales de trabajo. Crear una publicación o un Issue allí habría escrito datos fuera de un entorno sintético aislado. Por esa razón no se usó el entorno habitual para crear un Issue.

Se verificaron unit tests de contratos, elegibilidad, selección y conservación de referencias parciales; no sustituyen endpoints HTTP. En particular, no se afirma que un 200 de salud demuestre publicación, equivalencia de valores transferidos, ejecución TOPSIS/ARAS, autorización «Ver en GIS» ni identidad de la geometría recibida. No se publicaron snapshots solares hacia DSS. Los flujos de preview/publication, recuperado de snapshot, TOPSIS y ARAS con estas cuatro áreas quedan sin validar.

### Geometrías, pruebas y persistencia histórica

Las pruebas focalizadas de estadística zonal incluyen multipolígono, hueco interior, geometría que cruza el borde del ráster, máscara interna NoData, cobertura total nula y caso de una sola celda. `test_polygon_hole_and_multipolygon_use_center_inclusion` verifica que el hueco excluye su celda central y que el multipolígono conserva dos componentes. El test nuevo de reproyección cubre unión de teselas geográficas, cuadrícula UTM fuera de alineación y NoData real. También se ejecutaron las pruebas existentes de operaciones geométricas. No se trazó una geometría concreta del endpoint de operaciones hasta el análisis zonal, ni se hizo una nueva prueba de terreno para una geometría irregular arbitraria; no se declara esa integración verificada.

La suite GIS focalizada anterior aprobó 201/201 en los módulos de procesamiento/versionado, autorización de jobs, estadísticas zonales/validación, persistencia, modelo 3D, criterios y operaciones. Tras incorporar la defensa de huecos y su regresión, `test_terrain_processing.py` volvió a aprobar 6/6. DSS aprobó 32/32 pruebas focalizadas de compatibilidad de celdas, preparación/generación/merge y cliente GIS. Estas son regresiones unitarias; no son la integración HTTP solicitada. `git diff --check` aprobó. No hubo cambios de frontend y no se repitió typecheck.

La compatibilidad histórica conserva la lectura de resultados con esquema legacy y v1; la nueva identidad v2 invalida la reutilización de caché de versiones anteriores sin borrarlas. Área 5 conserva una entrada legacy, una v1 y la v2 nueva; la recarga de la ficha recuperó el resultado actual sin sustituir las anteriores. No se alteró una publicación GIS ni un snapshot DSS histórico. La asociación exacta de cada ráster de modelo 3D histórico no se ve en la UI; queda cubierta en código/tests, con esa limitación visual explícita.

### Cierre y siguiente comprobación segura

**FIX.03.1 queda parcialmente completado.** El mosaico VRT previo a reproyección está implementado, versionado y cubierto por comparación sintética y teselas Copernicus locales; se conservaron las versiones de análisis histórico. Las nuevas estadísticas de Área 5, Jaén y Creta son completas; Área 6 conserva correctamente su estado parcial por representatividad de una sola muestra. La regresión de multipolígono/hueco de estadística zonal y la lectura del historial están cubiertas, con el límite de no trazar aquí una geometría operada hasta el análisis.

El cierre del recorrido GIS–DSS requiere primero un entorno efímero documentado que levante ambos servicios y sus bases desechables en una red privada, monte las fuentes GIS de solo lectura y reutilice el catálogo/modelos de prueba. En ese entorno debe probarse, con un Issue sintético aislado, selección individual y combinada, el bloqueo de un criterio parcial seleccionado y el no-bloqueo de una advertencia no seleccionada; luego verificar valores y unidades exactos recuperados desde DSS y ejecutar TOPSIS/ARAS mediante sus endpoints normales. Debe incluir un flat fixture, un polígono con hueco, un multipolígono, una geometría de operación y el caso del límite de tesela. Hasta entonces, no se deben modificar las reglas de elegibilidad. FIX.04, FIX.05, DEMO.03 y 04D no se iniciaron.

El cambio de código GIS queda publicado en `feat/gis-dss-integration`, commit `f3363a69575347c47bc08be2bc184690708effce`. Este apunte registra la validación parcial; no implica que el recorrido HTTP GIS–DSS esté completado.

## DEMO.02.FIX.04A — Entorno E2E conjunto y cierre de la validación GIS–DSS

**Estado: completado con las limitaciones visuales y de cobertura descritas abajo.** El flujo conjunto ahora se puede repetir en un Compose desechable y pasó por HTTP real de principio a fin. No se modificaron reglas científicas ni servicios productivos.

### Uso reproducible

Desde `CreteValleyDSS`:

```bash
./scripts/e2e/fix04a.sh start
./scripts/e2e/fix04a.sh verify
./scripts/e2e/fix04a.sh test
./scripts/e2e/fix04a.sh status
./scripts/e2e/fix04a.sh logs gis-backend-e2e
./scripts/e2e/fix04a.sh stop
./scripts/e2e/fix04a.sh clean
```

`start` comprueba la rama, la imagen local y el volumen fuente, aplica únicamente las migraciones GIS al PostGIS efímero y levanta Compose con `--no-build --pull never`. `test` ejecuta los tres casos HTTP de `Backend/tests/dssGisWorkflow.integration.test.js` y cuatro regresiones GIS focalizadas: plano/reutilización de caché, mosaico con hueco/NoData incompatible, muestra solar de una celda y polígono con hueco/multipolígono. Los JSON sintéticos quedan en `/tmp/cretevalley-fix04a/evidence/`.

`clean` está fijado al proyecto Compose `cretevalley-fix04a`: elimina solo sus contenedores, red y volúmenes desechables, borra el archivo temporal de credenciales sintéticas y conserva la carpeta de evidencias. No alcanza los proyectos GIS/DSS habituales ni los de otros repositorios.

URLs durante la ejecución:

| Servicio | URL local |
| --- | --- |
| GIS frontend | `http://localhost:15177` |
| GIS API / OpenAPI | `http://localhost:15172` / `http://localhost:15172/openapi.json` |
| DSS frontend | `http://localhost:15174` |
| DSS API | `http://localhost:15175` |
| QWC2 | `http://localhost:15176` |
| QGIS Server WMS | `http://localhost:15178/ogc/world` |

### Arquitectura, aislamiento y recursos

`docker-compose.fix04a.yml` extiende el Compose E2E existente de DSS. Usa el proyecto `cretevalley-fix04a` y la red bridge `cretevalley-fix04a_default` (subred `10.254.244.0/24`). GIS y DSS tienen sus propios backends y frontends, PostGIS, MongoDB, DMS y Model Forge; QGIS Server y QWC2 también son parte del proyecto. Los puertos se publican solo en loopback.

El backend GIS se conecta explícitamente a `cretevalleygis_e2e` como `cretevalleygis_app`; `verify` observó exactamente esa pareja en SQL. DSS apunta a `cretevalley_e2e` en el Mongo `mongo-e2e`; se verificó `ping`, primaria escribible y las pruebas crearon usuarios, drafts e Issues en esa base. El setup de test rechaza la conexión a Mongo si no coinciden las banderas internas, el nombre del proyecto, URI y base exactos.

El volumen existente `cretevalleygis_qgis_world_data` se monta como solo lectura en `/io/data`; sus fuentes Copernicus y los cuatro rásteres PVGIS ya instalados no se copian. Los scripts QGIS también se montan como solo lectura. `TERRAIN_DISABLE_DOWNLOADS=true` hace fallar pronto si falta una tesela o no pasa su integridad, en lugar de descargarla. Los VRT, derivados, proyectos, manifiestos, análisis y resultados nuevos se escriben solo en `cretevalley-fix04a_fix04a_artifacts`. Los volúmenes `node_modules` habituales de GIS/DSS se usan solo como montajes de solo lectura; Vite tiene cachés separados para E2E.

Al cerrar la validación, los tamaños aproximados fueron: artefactos GIS 4,2 MB, PostGIS 106 MB, MongoDB 309 MB y caché Vite DSS 35 MB (unos 454 MB en total). No se duplicaron los ~1,3 GB de fuentes geográficas y no hubo bytes descargados en las preparaciones verificadas.

Inventario registrado antes de limpiar: contenedores `gis-backend-e2e` `7e4b23de501e`, `gis-postgis-e2e` `74d6b3ff5407`, `gis-frontend-e2e` `837044d198b7`, `gis-qgis-server-e2e` `10a98bb63dc8`, `gis-qwc2-e2e` `6cf742f53d48`, DSS `backend-e2e` `9537323227f4`, `frontend-e2e` `c27ef9eb1253`, `mongo-e2e` `d297780d8e2b`, `decision-models-service-e2e` `cd5835ef5c75` y `model-forge-e2e` `002b1ded11f3`. La red aislada `cretevalley-fix04a_default` tuvo ID `9c9d0da533c69aada1e7ab237ae718e106581c84de83b38cf6839c558115ae7`.

Volúmenes exclusivos desechables: `cretevalley-fix04a_fix04a_postgis_data`, `cretevalley-fix04a_mongo_e2e_data`, `cretevalley-fix04a_fix04a_artifacts`, `cretevalley-fix04a_fix04a_dss_backend_vite_cache`, `cretevalley-fix04a_fix04a_dss_backend_vite_config_cache`, `cretevalley-fix04a_fix04a_dss_vite_cache`, `cretevalley-fix04a_fix04a_dss_vite_config_cache` y `cretevalley-fix04a_fix04a_gis_vite_config_cache`. Los volúmenes externos `cretevalleygis_qgis_world_data`, `cretevalleygis_frontend_node_modules`, `cretevalleydss_frontend_node_modules`, `cretevalleydss_backend_node_modules` se montaron como solo lectura y no se eliminaron.

Servicios comprobados: salud de backends, OpenAPI GIS, conexión GIS–PostGIS, Mongo de pruebas, health y manifiesto de Decision Models Service, health de Model Forge, frontends GIS/DSS, QGIS Server y QWC2. WMS `GetCapabilities` respondió 200. Las pruebas zonales usaron SARAH3 y ERA5 horizontal; la variante SARAH3 óptima sigue disponible en los rásteres montados, pero no se calculó como criterio en este hito. Los stacks habituales de GIS y DSS permanecieron activos; no se tocaron sus bases ni volúmenes.

### Recorrido HTTP y resultados

La prueba principal crea usuarios y dos proyectos sintéticos, guarda geometrías, inicia jobs topográficos, recupera sus resultados, comprueba GeoJSON/fingerprint y persiste y vuelve a leer los snapshots. Cada guardado comprueba `analysis_schema_version` y `analysis_algorithm_version` con `horn-terrain-derivatives-4-buffered-vrt` y `copernicus-glo30-horn-buffered-vrt-2px-v2`.

Una geometría pasa por la operación GIS real de buffer exterior de 100 m, se guarda, se analiza y se transfiere como alternativa. El preview revisado y su fingerprint se publican de forma inmutable; DSS fusiona esas fuentes con una alternativa y un criterio manuales. Se crean y recuperan Issues con el flujo normal, se reintenta la creación idempotentemente, se comprueban referencias publicadas y autorización del experto, y se recupera el modelo 3D vinculado a la publicación: 50 filas × 43 columnas, derivado `horn-terrain-derivatives-4-buffered-vrt`.

La matriz TOPSIS recibida por DSS coincide exactamente con los valores autorizados de las publicaciones. Filas en orden Manual alternative, Parcel West 2, Parcel West, Parcel East; columnas de área (ha), elevación media (m), pendiente media (%), irradiación horizontal SARAH3 2014–2024 (kWh/m²/año), precedidas por el criterio manual sintético:

| Alternativa | Criterio manual | ha | m | % pendiente | kWh/m²/año |
| --- | ---: | ---: | ---: | ---: | ---: |
| Manual alternative | 6 | 10 | 8 | 4 | 1.800 |
| Parcel West 2 | 7 | 144,5707392216921 | 490,873032 | 44,277363 | 1.883,3614602955488 |
| Parcel West | 8 | 101,03462134557161 | 768,297927 | 50,400662 | 1.828,5756048419912 |
| Parcel East | 9 | 101,03462134557161 | 1.043,48813 | 39,879193 | 1.828,5756048419912 |

El criterio manual y su valor son sintéticos y no representan una unidad científica. Los resultados TOPSIS `[0.45023360472996576, 0.7101225197078657, 0.5680222773763588, 0.459375166765327]` coinciden con el cálculo independiente; el orden final es Parcel West 2, Parcel West, Parcel East, Manual alternative. El Issue sintético de esta última ejecución fue `6b1af44e9a4c5505ee1d0647`.

ARAS se ejecutó como segundo Issue independiente por el Decision Models Service. Su matriz real fue `[[3, 2300, 400], [5, 2500, 300], [7, 2700, 200]]`; resultados `[0.6445455572228407, 0.7951175436048856, 1]`, iguales a la comprobación independiente. El orden fue ARAS parcel 2, ARAS parcel 1, Manual alternative; Issue sintético `6b1af45f9a4c5505ee1d078c`. El snapshot conservó dos referencias solares inmutables. Los JSON de evidencia contienen matrices, unidades, valores, fingerprints, versiones, referencias y puntuaciones sin incluir credenciales.

### Matriz de cobertura y elegibilidad observada

Todas las celdas indicadas abajo se obtuvieron por endpoints GIS reales; DSS recibió los mismos contratos en preview y publicación. No se modificó la política de elegibilidad.

| Caso | Hecho comprobado |
| --- | --- |
| Área 5 en el borde occidental PVGIS | DEM Copernicus completo (2.738 píxeles, EPSG:32620; mosaico de teselas W065/W066, 0 bytes descargados). Los 21 criterios geométricos/topográficos del catálogo dieron valor finito `available` individualmente y combinados. |
| SARAH3 parcial no seleccionada | En esa misma superficie, SARAH3 horizontal devolvió 1.785,414001467083 kWh/m²/año con cobertura espacial 50,00000000002091 % y `partial_data`; ERA5 horizontal devolvió 1.724,553099013561 kWh/m²/año, cobertura 100 % y `available`. Omitir SARAH3 mantuvo la elegibilidad; seleccionar solo topografía o topografía + ERA5 permitió continuar. |
| SARAH3 parcial seleccionada | Al incluir SARAH3 junto a las otras 21 celdas, el preview mantuvo el valor de referencia, marcó `evaluation_eligible=false` y bloqueó la generación con `alternative_not_individually_eligible`. Eliminar SARAH3 y conservar ERA5 devolvió `eligible=true`. |
| Jaén y zona UTM distinta | Jaén (EPSG:32630) y Área 5 (EPSG:32620), misma fuente Copernicus, versión y 30 m: elevación y pendiente quedaron `available` en las dos alternativas. El cambio de CRS por sí solo no produjo incompatibilidad. |
| Área 6 sintética de una muestra topográfica | Una muestra válida: elevación 38,637085 m y pendiente 1,553979 %, además de las estadísticas de variabilidad y categorías de orientación existentes. Todas las métricas analíticas quedaron `partial_data` por representatividad de una sola muestra; geometría siguió `available`. No se convirtió esa parcialidad en ausencia ni en elegibilidad automática. |
| Una celda solar nativa | El fixture solar separado tocó una única celda SARAH3 de 0,05°: 1/1 válida, 1.900,2498779296875 kWh/m²/año, `single_cell` y advertencia de representatividad. Es una comprobación solar independiente, no se presenta como superficie con terreno analizado. |
| Superficie llana | La regresión focalizada confirma pendiente cero y orientación científica NoData; solo el ráster de representación recibe la clase cromática plana. No se convierte la orientación indefinida en cero grados. |
| Fallo de análisis no seleccionado | El job de una geometría fuera de las teselas disponibles quedó `failed` con código público `terrain_preparation_failed`; no creó snapshot. Las alternativas válidas continuaron hasta generar y evaluar el Issue. |
| MultiPolygon y hueco | Una geometría MultiPolygon se creó, guardó, analizó y recuperó por HTTP con las dos componentes intactas. La regresión zonal existente de polígono con hueco y multipolígono comprobó inclusión por centro de píxel. |

En la muestra Área 6, los criterios actuales incluyen elevación mínima/máxima/media/desviación/desnivel, pendiente mínima/máxima/media/desviación y distribución por clases, y distribución de orientación norte/este/sur/oeste/sur-cuadrantes/plano. No existe un criterio DSS de azimut medio continuo. La única celda dio desviaciones y desnivel cero, pero mantuvo `partial_data`; el valor no basta para justificar representatividad.

El fixture costero adicional intersectó una zona donde los píxeles Copernicus disponibles valen cero por ser mar. La preparación topográfica devolvió `terrain_preparation_failed`, el listado de análisis persistidos quedó vacío y no se guardó un resultado incorrecto. Su solar SARAH3 fue `partial_data` (1/4 celdas válidas) y ERA5 también `partial_data` (1/2); la publicación solar se bloqueó. La inspección directa del preparador confirmó `no valid pixels found in sampling`. No se usó ese caso para sustituir la superficie terrestre Área 5, que sí cubre el caso SARAH3 parcial con topografía completa.

### Pruebas y revisión visual

| Comprobación | Resultado |
| --- | --- |
| Integración HTTP aislada GIS–DSS | 3/3: publicación/Issue TOPSIS y recuperación; matriz de elegibilidad; Issue ARAS con el servicio de modelos. |
| Procesamiento GIS focalizado | 4/4: plano y orientación indefinida; huecos/NoData incompatibles del mosaico; una muestra zonal; polígono con hueco y multipolígono. |
| `verify`, OpenAPI, PostGIS, Mongo, DMS, Model Forge y WMS | Aprobados con conexiones reales al stack E2E. |
| Shell y diff | `bash -n scripts/e2e/fix04a.sh` y `git diff --check` aprobados. |
| Navegador | Se cargaron los dos frontends y el flujo de retorno GIS mostró el login DSS con `returnTo`; sin errores visibles de consola. La revisión autenticada de selección, creación del Issue y «Ver en GIS» no se hizo de forma visual: las credenciales se generan aleatoriamente por prueba. El recorrido equivalente sí está comprobado por HTTP, incluida recuperación del modelo 3D. |

No se ejecutaron suites generales, builds ni migraciones de las bases habituales. No se modificaron Decision Plugins, snapshots publicados, Issues habituales, datos, `.env`, secretos ni `DrawingToolbar.tsx`.

### Alcance restante y cierre de FIX.03 / FIX.03.1

FIX.03 y FIX.03.1 pueden considerarse **cerrados para las coberturas y contratos comprobados**: la persistencia nueva declara exactamente v2/v4, Área 5 cruza dos teselas con todos los píxeles analíticos válidos, Jaén y Creta completan análisis, Área 6 conserva el estado de una muestra, el modelo 3D recuperado corresponde al derivado v4, y el mosaico sintético rechaza una separación y semánticas NoData incompatibles. Esto no es una certificación mundial del catálogo Copernicus.

No se inyectó por HTTP una fuente Copernicus deliberadamente mal alineada o solapada: los tiles originales son de solo lectura y no se fabricó una tesela dentro del almacén habitual. La prueba unitaria sí ejercita el rechazo de hueco y NoData incompatible; la ejecución real comprobó un empalme válido y el fallo controlado por ausencia de muestras de tierra. La documentación no generaliza ese resultado a todas las diferencias legítimas de cuadrícula.

No se evaluó una mezcla de distinta fuente/versión científica en la misma matriz; la comparación multizona probada conserva Copernicus, v2 y 30 m. Tampoco se validaron aquí snapshots históricos de procedencias anteriores ni el recorrido visual autenticado. La prueba del multipolígono sí es HTTP real, mientras que el hueco se cubre en la regresión zonal aislada.

### DEMO.02.FIX.04B — Disponibilidad, elegibilidad y revisión GIS–DSS

**Estado:** implementación y validación funcional completadas dentro de los casos enumerados; limitaciones visuales y de representatividad se detallan al final. No se inicia FIX.05, DEMO.03 ni 04D.

#### Política por criterio topográfico

Catálogo `objective-criteria-1.1.0`, definición `1.0.0` y política de evaluación `objective-evaluation-policy-1.0.0`. Todos los criterios analíticos exigen cobertura válida efectiva completa. “Muestras” es el recuento de celdas del método estadístico, independiente de la cobertura geométrica.

| Criterio | Uso automático | Condición adicional |
| --- | --- | --- |
| `geometry-area-ha` | Geometría válida | No necesita análisis. |
| `geometry-perimeter-m` | Geometría válida | No necesita análisis. |
| `elevation-minimum-m` | Sí | ≥2 muestras; extrema observada. |
| `elevation-maximum-m` | Sí | ≥2 muestras; extrema observada. |
| `elevation-mean-m` | Sí | ≥1 muestra; estimación a resolución nativa. |
| `elevation-standard-deviation-m` | Sí | ≥2 muestras; requiere variabilidad observable. |
| `elevation-maximum-relief-m` | Sí | ≥2 muestras; rango/desnivel observable. |
| `slope-minimum-percent` | Sí | ≥2 muestras; extrema observada. |
| `slope-maximum-percent` | Sí | ≥2 muestras; extrema observada. |
| `slope-mean-percent` | Sí | ≥1 muestra; estimación a resolución nativa. |
| `slope-standard-deviation-percent` | Sí | ≥2 muestras; requiere variabilidad observable. |
| `slope-up-to-5-percent` | Sí | ≥2 muestras; distribución de categorías válida. |
| `slope-up-to-15-percent` | Sí | ≥2 muestras; distribución de categorías válida. |
| `slope-up-to-30-percent` | Sí | ≥2 muestras; distribución de categorías válida. |
| `slope-over-60-percent` | Sí | ≥2 muestras; distribución de categorías válida. |
| `aspect-north-percent` | Sí | ≥2 muestras, al menos una direccional. |
| `aspect-east-percent` | Sí | ≥2 muestras, al menos una direccional. |
| `aspect-south-percent` | Sí | ≥2 muestras, al menos una direccional. |
| `aspect-west-percent` | Sí | ≥2 muestras, al menos una direccional. |
| `aspect-southern-quadrants-percent` | Sí | ≥2 muestras, al menos una direccional. |
| `aspect-flat-percent` | Sí | ≥2 muestras; los píxeles planos no se confunden con azimut. |

“Sí” queda condicionado por cobertura completa, valor finito, definición/unidad compatible y comparabilidad entre las alternativas seleccionadas. La política no declara un resultado válido cuando falten esos requisitos. Una pendiente de cero sigue siendo válida; orientación indefinida no se convierte en 0° y no bloquea criterios independientes.

#### Cobertura, calidad y solar

La estadística existente sigue calculándose con la selección por centro de píxel. Por separado, `zonal_statistics` calcula la unión de las huellas de celdas válidas que intersectan el polígono en EPSG:6933 (`valid-pixel-footprint-intersection-equal-area-6933-v1`). Así, el porcentaje por centros ya no se interpreta como área de cobertura. Raster extents, máscara NoData, cobertura efectiva, número de muestras y representatividad se exponen como datos diferentes. La cobertura completa requiere residuo dentro de tolerancia numérica del overlay; no usa umbrales de 90/95/99 %. El overlay está limitado a 2.000.000 celdas de ventana; si supera el límite la cobertura queda `unverified` y la política falla de forma segura. No cambia la estadística persistida por interpolación ni rellena huecos.

La cobertura completa con una única muestra permite solo medias de elevación/pendiente interpretadas a resolución nativa. No autoriza extremos, desnivel, dispersión ni distribuciones. Cobertura parcial o no verificada se conserva como calidad/referencia cuando hay valor finito, pero no se autoriza automáticamente.

Los cuatro productos solares existentes se mantienen: ERA5 horizontal, ERA5 inclinación óptima, SARAH3 horizontal y SARAH3 inclinación óptima. El contrato solar conserva su elegibilidad y procedencia independientes: una celda válida con cobertura completa puede expresar el producto a su resolución, marcada `single_cell`; cobertura parcial conserva porcentaje y referencia, pero bloquea evaluación. No hay sustitución automática de producto. Las pruebas ejercitan los cuatro productos, SARAH3 parcial seleccionado y no seleccionado, y SARAH3 óptimo en ARAS.

#### Comparabilidad y contrato GIS–DSS

La comparación transversal diferencia cobertura (`data_status`) de comparabilidad (`comparability.state`). Diferencias de fuente/producto, versiones científicas o de procesamiento, resolución, periodo, fecha científica, unidad o definición pueden impedir comparar celdas; se conserva su disponibilidad/referencia y se indica el motivo. Fecha técnica de cálculo y CRS/zona UTM no son por sí solos causa de incompatibilidad.

GIS emite publicación objetiva `objective-comparison-publication-1.3`, preview `issue-preparation-preview-1.1.0`, fingerprint `issue-preparation-sha256-v2`, catálogo `objective-criteria-1.1.0` y política `objective-evaluation-policy-1.0.0`. Cada celda separa `reference_value` de `evaluation_value`, junto con estado, cobertura, representatividad, comparabilidad, política y motivo. Solo el backend GIS puede autorizar evaluación y publicar la preparación exacta revisada. DSS valida la lista de políticas permitidas, valores, estados, muestras, fingerprint/actor y la consistencia de las celdas antes de usar el valor en la matriz; nunca confía en un booleano aislado del navegador.

DSS admite publicaciones históricas objetivas 1.1/1.2 y solares 1.2 bajo sus contratos anteriores; 1.3 exige identidad y políticas nuevas. Las publicaciones, Issues y snapshots previos no se reescriben ni reinterpretan. Cambiar selección o preparación exige revisión exacta antes de generar.

#### Cambio observado en elegibilidad

| Situación | Antes de FIX.04B | Política FIX.04B |
| --- | --- | --- |
| Área 6, una celda, cobertura válida completa | Todas las métricas analíticas se agrupaban como parciales por muestra única. | Medias de elevación/pendiente utilizables a resolución nativa; extremos, variabilidad, desnivel y distribuciones bloqueados. Geometría siempre independiente. |
| Área con pocos centros dentro, pero huella válida cubre el polígono | El porcentaje por centro podía confundirse con cobertura real. | Cobertura geométrica medida por intersección exacta; elegibilidad por cobertura más regla del criterio. |
| Superficie llana | Riesgo de tratar orientación ausente como azimut cero o invalidar todo. | Pendiente 0 válida; orientación no aplicable/indefinida; criterios independientes continúan. |
| SARAH3 parcial sin seleccionar | Podía distraer o bloquear la selección global. | No bloquea otros criterios. |
| SARAH3 parcial seleccionado | Se conserva el bloqueo científico. | Retiene valor de referencia y porcentaje; celda no elegible, con motivo y posibilidad de retirar el criterio. |
| Fuente/versiones incompatibles entre alternativas | Incompatibilidad podía confundirse con cobertura parcial. | Disponibilidad y comparabilidad separadas; se bloquea solo la matriz afectada. |

El test E2E de Área 6 crea una geometría pequeña y comprueba la autorización de las dos medias, mientras mantiene las métricas que requieren distribución/extremos sin autorización. Área 5 conserva los 21 criterios de geometría/topografía disponibles; SARAH3 parcial no bloquea cuando queda fuera de la selección. Los criterios realmente incompletos, las incompatibilidades y los análisis fallidos siguen bloqueados para los usos que dependen de ellos; una alternativa geométrica no desaparece por una incidencia de análisis independiente.

#### Interfaz y validación

La matriz muestra valor y unidad como contenido principal; elegibilidad y motivo breve quedan junto a la celda, con cobertura, recuento, fuente y procedencia dentro de detalles desplegables. Los mensajes distinguen cobertura incompleta, representatividad limitada, incompatibilidad, no aplicabilidad y ausencia/error. También se corrigieron dos avisos MUI de `Grid` en la vista de Issue.

Pruebas focalizadas registradas: integración HTTP DSS–GIS 3/3 (publicación/TOPSIS, matriz de elegibilidad, ARAS); GIS zonal 9/9, política objetiva 12/12, preparación/publicación 14/14; backend DSS 62 tests en 8 archivos; frontend GIS typecheck; frontend DSS del paso de criterios 3/3; ESLint focalizado para los dos componentes MUI. `git diff --check`, `bash -n` y `node --check` pasaron. No se ejecutaron suites generales ni migraciones.

La revisión visual autenticada utilizó usuario, Issue y proyecto sintéticos en `cretevalley-fix04a`; se revisaron escritorio y viewport de 390×844, selección/retirada de criterio, matriz, creación del Issue, historial «Ver en GIS» y modo 2D/3D. No hubo overflow horizontal. Capturas externas a Git: `/tmp/cretevalley-fix04b/captures/dss-active-issues.png`, `dss-issue-overview.png`, `gis-issue-2d-desktop.png`, `gis-issue-2d-mobile.png` y `gis-issue-3d-desktop.png`.

**Limitaciones observadas, no ocultas:** las dos alternativas del Issue visual de historial no tenían análisis zonal archivado, por lo que su panel muestra que no existe ese snapshot; el modo 3D abre, pero no puede presentar relieve topográfico válido para esa alternativa de fixture. No se atribuye esa limitación a un fallo del visor ni se afirma que el recorrido 3D histórico quedara probado con terreno disponible. Una prueba independiente FIX.04A sí recuperó un modelo de 50×43, pero no es la misma pantalla/alternativa. Las primeras llamadas de autenticación de la sesión Playwright aislada respondieron 401 sin cookies; tras establecer la sesión sintética, `refresh` y `auth/me` respondieron 200. CUA autenticado completó la revisión visual. No se tocaron datos normales de GIS/DSS ni fuentes habituales.

Los servicios habituales permanecieron activos durante la prueba. El entorno y datos sintéticos FIX.04A son desechables y se limpian por separado; las capturas quedan en `/tmp`. No se inició el siguiente hito.

#### Verificación de los servicios habituales tras publicar

Se reconstruyó y recreó únicamente `cretevalleygis-backend-1`, porque su código va empaquetado en la imagen. GIS frontend y ambos servicios DSS usan bind mounts locales y permanecieron ejecutando el código del checkout; no se reconstruyeron sus imágenes. No se ejecutó `qgis-world-data`, ni migraciones, ni se alteraron bases o volúmenes normales.

Tras el cambio respondieron HTTP 200: GIS frontend, `/health`, OpenAPI, QWC2, DSS frontend y `/api/health`, Decision Models Service y Model Forge. PostGIS habitual figuró healthy. Las llamadas de prueba desde el backend GIS a DSS y desde DSS a GIS respondieron 200 por la red compartida.

El catálogo solar del backend GIS habitual confirmó los cuatro productos de irradiación (ERA5/SARAH3, horizontal/óptima) como `installed_verified` y `published`. En el proxy WMS solar del GIS, `GetCapabilities` anunció los cuatro nombres de capa; un `GetMap` de 128×128 para cada uno respondió 200 con PNG. El endpoint WMS mundial respondió también 200. El catálogo mantiene además productos PVGIS de rendimiento fotovoltaico conocidos pero no instalados/no autorizados; no forman parte de los cuatro productos de irradiación validados para este hito.

### DEMO.02.FIX.05 — Estabilización GIS–DSS

**Estado: parcialmente completado.** No apareció un defecto P0/P1 de producto en los recorridos completados. Se corrigieron dos pruebas GIS desactualizadas; no se modificó código funcional. Quedan escenarios de fallo, medición de cobertura efectiva y guardado de capturas pendientes.

#### Recorrido autenticado

El recorrido se realizó exclusivamente en `cretevalley-fix04a`, con el usuario, proyecto, geometrías e Issue sintéticos.

- Se crearon y guardaron dos superficies en Creta. Ambas completaron análisis topográficos y los cuatro productos PVGIS.
- En el asistente se seleccionaron ambas alternativas y tres criterios. La matriz mostró `6/6` celdas evaluables: elevación media, pendiente media e irradiación ERA5 horizontal.
- Se generó `FIX05 Synthetic Terrain Review`, se abrió «Ver en GIS» y se recuperó la vista histórica de solo lectura.
- El Issue recuperó modelos Copernicus GLO-30 archivados: Área 1 cargó `6400/6400` muestras; Área 2, `1482/1482`; ambos con cuadrícula completa a 30 m y referencia EGM2008. Tras recargar, se volvió a abrir el modelo de Área 1.
- Se inspeccionaron temas claro/oscuro y viewport 390×844. GIS y DSS no mostraron overflow horizontal. No hubo errores/avisos en la consola de las pestañas principales revisadas.
- Una caída controlada del backend GIS E2E mostró «No se pudo verificar la sesión» y «Reintentar». Tras reactivar el servicio y reintentar, se recuperaron el Issue y sus alternativas.

No se generaron Issues reales ni se escribieron datos en los servicios habituales. Las capturas se inspeccionaron en navegador, pero no se materializaron en archivos externos a Git; queda pendiente guardarlas en `/tmp`.

#### Regresiones y suites

Dos fallos iniciales eran expectativas de test obsoletas, no fallos de la aplicación:

1. `test-isolated-terrain-layers.mjs` suponía el sentido inverso del orden. `MapView` da mayor `zIndex` a la primera capa y el visor 3D aplica mayor `renderOrder` a esa misma capa. Se corrigieron las aserciones para verificar la convención compartida.
2. `test-issue-preparation-api.mjs` conservaba el fixture anterior a FIX.04B: omitía la política de evaluación, los 21 criterios objetivos y el contrato preview v1.1/v2. Se actualizó el fixture y comprueba que la referencia parcial sigue visible, pero no es elegible para evaluación.

| Suite | Resultado |
| --- | --- |
| GIS backend en FIX04A | 351 aprobadas; 43 omitidas. El primer intento usó el origen GIS E2E 15177 y causó 403 en tests internos; se repitió con el origen 5177 esperado por esos tests. |
| Regresiones frontend GIS (`scripts/test-*.mjs`) | 26 scripts aprobados, incluidos orden de capas, preparación, persistencia, operaciones, topografía, superficies y productos solares. |
| GIS frontend typecheck y build | Aprobados. Vite avisó de chunks >500 kB. |
| DSS backend `bun run test` | 1.154 aprobadas y 3 omitidas, 116 archivos; Mongo efímero en memoria. |
| DSS frontend `npm test -- --reporter=dot` | 1.064 aprobadas, 151 archivos. |
| DSS frontend ESLint | Falló con 6 errores de variables no usadas y 4 avisos React Refresh/hooks en código previo, fuera de estos cambios. |
| DSS frontend build | Aprobado en `/tmp/cretevalley-dss-build`. El build al `dist` habitual no pudo borrar un artefacto con permisos preexistentes (`EACCES`); no se cambió ese directorio. |
| Integración FIX04A | HTTP conjunta 3/3 aprobada (publicación inmutable, TOPSIS, ARAS y revocación de autorización); regresiones GIS de preparación, elegibilidad, zonal y terreno aprobadas. |

El benchmark frontend de curvas de nivel reportó 1.404 ms para 36 teselas y 56 ms para firmas; el caso 256×256 reportó 149,1 ms y 3.364 segmentos. Mide curvas/renderizado, no `_effective_valid_footprint()`. No se midieron análisis pequeños/medianos/grandes, carga inicial, recuperación, publicación o memoria; no se declara una optimización de cobertura efectiva.

#### Incidencias restantes y servicios

- El alta interactiva en el fixture E2E fue rechazada por Brevo HTTP 401 porque la IP del servidor no está reconocida. Se usó `seed:e2e:auth`; no se cambió correo ni configuración.
- No se inyectaron fallos de WMS, DSS, publicación, conflicto de revisión, expiración de sesión, cancelación ni respuesta lenta desde la UI. TOPSIS/ARAS y revocación sí están cubiertos por HTTP, no por una inyección visual.
- No se completó visualmente todo el catálogo de operaciones geométricas ni todos los estados vacío, temporal, conflictivo y de cambio de proyecto. Se probaron regresiones del coordinador, selección, buffer, simplificación y división.
- No se midió el ciclo repetido de apertura/cierre de todos los visores ni posibles fugas de recursos.
- Las comprobaciones de solo lectura de los stacks habituales respondieron 200 para GIS frontend/backend y WMS, DSS frontend/backend, Decision Models Service y Model Forge. PostGIS habitual y Mongo habían respondido sanos en verificaciones previas; no se modificaron sus datos. Los cuatro productos PVGIS habituales constaban instalados/publicados y con WMS válido en la verificación previa; ambos productos E2E se calcularon de nuevo en el recorrido.
- `real-jaen-analytics-postgresql-dev-08c1-sports-data-1` seguía reiniciándose en `docker ps`. No pertenece a Crete Valley y no se tocó.

`DrawingToolbar.tsx` mantuvo su SHA256 previo `07ab76ef6bf04429895a652cefc07a6fecd27f075d6a0bb36422acd8ab930e50`; queda fuera del commit. No se aplicaron migraciones, no se reconstruyeron servicios habituales y no se inició DEMO.03 ni 04D. Al cierre se limpia únicamente el stack efímero FIX04A; los stacks habituales permanecen levantados.

## DEMO.02.FIX.05.1 — Cierre de estabilidad y preparación para la demostración

**Estado: estabilización adicional realizada; cierre completo aún parcial.** Se reutilizó el Compose FIX04A aislado con la rama/checkpoints de FIX.05, sin reconstruir imágenes ni ejecutar una suite general. La integración HTTP conjunta continuó aprobando 3/3; sus pruebas de GIS focalizadas (1+1+9+12) también pasaron. El stack E2E y los stacks GIS/DSS habituales se mantuvieron operativos durante la revisión. Esta subsección separa los checks observados ahora de los escenarios pendientes; los resultados históricos de FIX.05 anteriores permanecen arriba.

### Panel de capas y superficies sintéticas

En el navegador se creó el proyecto sintético `FIX05.1 Visual QA` y se comprobaron dos superficies de prueba. En el panel 2D se añadió Pendientes desde el catálogo, se cambió su opacidad con arrastre continuo de 70 % a 25 %, se ocultó con el interruptor y se verificó que su tarjeta, orden y opacidad permanecían. Tras recargar, la capa seguía retenida y oculta. Después se reactivó, se retiró con la acción de eliminar, se volvió a añadir desde el catálogo y se cambió su orden mediante las flechas; el estado persistido se recuperó.

La comprobación cubre visibilidad independiente de pertenencia a Capas activas para Pendientes y reordenamiento con la lista de prueba. En el asistente GIS–DSS se guardaron dos alternativas y se eligieron Superficie y Pendiente media. La matriz exacta mostró 4/4 celdas evaluables: 101,03 ha y 50,4 % para Beta; 101,03 ha y 39,88 % para Alpha. Se capturaron paso de alternativas, criterios y matriz en `gis-dss-alternatives-selected.png`, `gis-dss-criteria-selected.png` y `gis-dss-criteria-matrix.png`. El botón de transferencia final a DSS no se completó en esta sesión; la publicación HTTP FIX04A anterior sí cubre el contrato y sus fingerprints.

No cubre el catálogo completo, los controles particulares de NASA, curvas y fuentes de imagen, el arrastre del asa sobre todas las tarjetas, preferencias inválidas, preferencias independientes del visor aislado ni la transición de Elevación obligatoria en 3D. No se afirma que esos casos quedaran cerrados por esta revisión.

Se guardaron capturas E2E fuera del repositorio en `/tmp/cretevalley-fix05-closure/captures/`. Archivos verificados: `gis-two-alternatives.png`, `gis-surface-summary.png`, `gis-solar-results.png`, `gis-terrain-results.png`, `gis-terrain-3d.png`, `gis-mobile.png`, `gis-dss-alternatives-selected.png`, `gis-dss-criteria-selected.png`, `gis-dss-criteria-matrix.png`, `gis-layer-active.png`, `gis-layer-slider-drag.png`, `gis-layer-hidden-retained.png`, `gis-layer-after-drag.png`, `gis-layer-order.png`, `dss-issue-review-alternatives.png`, `dss-issue-review-criteria.png` y `dss-synthetic-issue-created.png`, además de los estados vacío y del proyecto. La ficha de Beta muestra el polígono en Creta, el análisis solar ERA5 guardado y el resultado topográfico recuperado. El modelo 3D del análisis persistido abrió y se capturó. A 390×844, esa vista no tuvo overflow horizontal y no se observaron errores de página. No se repitieron aperturas/cierres para medir recursos. El Issue sintético creado visualmente en DSS contiene dos alternativas y dos criterios, pero no está enlazado a las geometrías GIS; las capturas del Issue no representan una consulta histórica GIS completa. FIX04A sí comprobó por HTTP la publicación GIS–DSS, TOPSIS/ARAS y recuperación de un modelo 3D 50×43; no se guardó una captura del Issue histórico con todas sus alternativas ni del modelo 3D abierto directamente desde `Ver en GIS`.

### Persistencia y cobertura efectiva

En las superficies sintéticas Alpha y Beta se completaron dos análisis topográficos persistentes. Se consultó el estado y resultado de cada job y la disponibilidad de su snapshot. Para Beta se calculó además un producto solar ERA5 horizontal y quedó persistido. No se generaron datos en las bases habituales. Una solicitud inicial usó un ID de producto inexistente y devolvió 404; al usar `pvgis6.annual_irradiation.era5.horizontal.2014-2024`, Beta se calculó correctamente. El mismo producto para Alpha produjo un 500 genérico sin snapshot; no se terminó la investigación de la causa y queda como incidencia sintética no resuelta. No se presentaron resultados anteriores incompatibles como actuales.

Se midió `_effective_valid_footprint()` con rásteres en memoria sintéticos EPSG:32620, 30 m, sin descargas. La memoria máxima es RSS de un proceso aislado (incluye la carga base Python/GDAL), y los tiempos son milisegundos locales, no un SLO. “Repetida” es la media de las invocaciones calientes posteriores dentro del mismo escenario.

| Caso | Ventana / celdas | Máscara | Máscara/ventana (ms) | Cobertura primera / repetida (ms) | Total primera (ms) | RSS máx. (MiB) | Estado |
| --- | ---: | --- | ---: | ---: | ---: | ---: | --- |
| Una muestra | 1×1 / 1 | Completa | 22,493 | 2,428 / 2,758 | 24,921 | 77,02 | Completa |
| Mediana | 500×500 / 250.000 | Completa | 24,011 | 19,550 / 18,570 | 43,561 | 77,85 | Completa (~100 %) |
| Grande | 1200×1000 / 1.200.000 | Completa | 24,074 | 88,373 / 53,436 | 112,447 | 80,04 | Completa |
| Próxima al límite | 1999×1000 / 1.999.000 | Completa | 23,912 | 131,654 / 75,845 | 155,565 | 82,65 | Completa |
| Supera el límite | 2001×1000 / 2.001.000 | No procesada | 12,528 | 0,009 / 0,003 | 12,536 | 76,84 | No verificada; límite de recursos |
| MultiPolygon separado | 1000×100 / 100.000 | Dos componentes | 22,366 | 5,283 / 5,065 | 27,649 | 77,54 | Completa |
| Hueco NoData | 256×256 / 65.536 | Hueco interior | 13,987 | 4,286 / 3,606 | 18,273 | 77,51 | Parcial (~75 %) |
| Máscara fragmentada | 64×64 / 4.096 | 25 % NoData alterno | 14,098 | 31,160 / 30,360 | 45,258 | 80,27 | Parcial (~75 %) |
| Borde de ráster | 100×100 / 10.000 | Huella disponible 50 % | 13,065 | 1,838 / 1,294 | 14,902 | 77,02 | Parcial (~50 %) |

La ruta cercana al límite completó el cálculo en unos 156 ms en este entorno; la ventana superior al presupuesto se rechazó como `unverified`/`resource-bound-exceeded` y no se convirtió en cobertura total. No se implementó una optimización: la medición no demuestra que omitir Polygonize sea necesario, y no se hizo una comparación de equivalencia para una ruta alternativa. En la salida del proceso sintético GDAL escribió avisos de destrucción SWIG; no se determinó una fuga en el proceso de aplicación y esos avisos no se interpretan como evidencia de crecimiento de memoria persistente.

### Limpieza técnica DSS

Se corrigieron los errores de lint sin desactivar reglas: se retiraron propiedades no utilizadas, se estabilizó la dependencia del callback de guardado, se hizo interna una función usada solo como helper y se movió el predicado compartido de visualizaciones a un módulo lógico sin componentes React. `npm run lint` terminó con código 0 y sin avisos. Regresiones focalizadas: `useCreateIssue.test.jsx` (19 aprobadas) y `VisualizationsPanel.test.jsx` (40 aprobadas); además, la prueba de visualización analítica focalizada previa pasó 27 casos. No se repitió la suite frontend completa.

`npm run build -- --outDir /tmp/cretevalley-dss-build-fix051` compiló correctamente (14.265 módulos). El build convencional a `Frontend/dist` no pudo sustituir un bundle preexistente por `EACCES`: se observaron 50 artefactos `nobody:nobody` y el directorio `dist/assets` pertenece a ese mismo usuario. `chown` fue rechazado por el entorno; no se cambiaron permisos ni se eliminaron artefactos. El build fuera del repositorio confirma que el código compila, pero el problema de propietario del directorio habitual sigue pendiente de una corrección administrativa segura.

La conexión a MongoDB **habitual** se comprobó aparte del Mongo E2E mediante un ping de solo lectura ejecutado desde el backend DSS habitual; `ping` y `databaseConnected` fueron verdaderos. No se imprimió la URI ni se escribieron documentos.

### Recuperación y tiempos habituales

Playwright completó la recuperación solar demorada con cambio de geometría: retuvo el GET de Alpha, volvió a Áreas, seleccionó una geometría sintética distinta y liberó la respuesta. El panel conservó la selección nueva, no mostró valores cruzados, no dejó carga permanente y no produjo excepciones. No se inyectaron desde navegador desconexión de DSS durante un borrador, timeout ambiguo de publicación, expiración visual, conflicto después de preparación ni WMS no disponible. La integración HTTP FIX04A cubre publicación idempotente, fingerprints/autorización y evaluación; revocación se cubrió por HTTP. No se midieron latencias generales ni apertura/cierre repetido de 3D.

### Resultado de cierre

Los escenarios verificados no evidenciaron un defecto P0/P1 reproducible en la funcionalidad cubierta. El panel conserva visibilidad, opacidad y orden al ocultar y recargar; la elegibilidad/resultado GIS–DSS mantiene las garantías probadas por FIX04A; el guardarraíl de 2.000.000 celdas falla de forma explícita; la ficha persistida y su modelo 3D se comprobaron visualmente; el viewport móvil no desbordó; y el ping habitual a MongoDB fue satisfactorio. Quedan la captura del Issue histórico GIS enlazado, la recuperación UI enumerada arriba, la causa del 500 solar de Alpha y la reparación segura del propietario de `dist`. En consecuencia, FIX.05.1 queda **parcialmente cerrado** y no se recomienda anunciar DEMO.03 como preparado hasta revisar estos puntos. Esta conclusión no bloquea la preparación técnica posterior, pero requiere que el supervisor acepte las limitaciones o autorice su cierre.

Los servicios habituales GIS/DSS permanecen levantados. Los recursos sintéticos FIX04A se limpian con el script oficial después de conservar estas capturas y mediciones. `DrawingToolbar.tsx` permanece intacto y fuera del commit.

## DEMO.02.FIX.05.2 — Contrato de publicación y recuperación

El backend GIS publica snapshots zonales con algoritmo 1.0.3 después de la corrección del borde ERA5. El validador DSS acepta explícitamente 1.0.1, 1.0.2 y 1.0.3; no considera intercambiables sus resultados para una matriz que compare versiones distintas. Antes del cambio, el endpoint GIS ya devolvía 200 y guardaba la publicación, pero DSS rechazaba el snapshot 1.0.3 y la interfaz recibía un 502 genérico. La regresión focalizada solarPublicationContract.test.js aprobó 14/14, incluyendo aceptación de las tres versiones y validación del documento congelado completo.

En FIX04A se creó el Issue sintético FIX05.2 QA — Alpha y Beta solar. Su gisIntegration apunta a una publicación única cf9f0899-a539-5bf7-9f00-a71e4e06590c, a Alpha y Beta y a sus geometrías/revisiones y snapshots zonales exactos. El recorrido visual abrió desde ese Issue “Ver en GIS”, recuperó ambas alternativas, abrió sus dos modelos 3D publicados y conservó la vista histórica después de recargar. Evidencias externas a Git: /tmp/cretevalley-fix052/captures/dss-fix052-linked-issue.png, gis-fix052-linked-alternatives.png, gis-fix052-alpha-3d.png, gis-fix052-beta-3d.png y gis-fix052-linked-after-reload.png. El modelo de decisión fixture solo creó el Issue; no se ejecutó una evaluación.

Se cubrieron tres estados de recuperación con el servicio real E2E: DSS no disponible antes de transferir (la revisión se conservó y se recuperó tras restaurar el backend); respuesta de publicación perdida después de HTTP 200 (se recuperó la misma versión y el recuento PostGIS permaneció estable después del reintento); sesión revocada (logout 200, sesión inválida 401, vuelta al login y recuperación del borrador después de autenticarse). El mensaje de pérdida de respuesta de GIS se localizó en español y el botón se rotuló “Recuperar borrador”, ya que esa acción recupera el estado antes de cualquier nuevo envío.

El propietario de Frontend/dist/assets e index.html es nobody:nobody; los timestamps actuales son del 1 de diciembre. No se pudo atribuir retrospectivamente el proceso creador. El servidor habitual monta el checkout y ejecuta Bun dev; el frontend FIX04A usa usuario 0:0; ninguno estaba compilando dist al inspeccionarlo. No se tocaron permisos. La salida temporal de build permanece como alternativa; si Mario quiere habilitar el build convencional, el comando acotado es sudo chown -R mario:mario /home/mario/Documents/Trabalo/Proyectos/CreteValley/CreteValleyDSS/Frontend/dist, solo sobre Frontend/dist.

**Límites:** la geometría exacta de FIX05.1 no era recuperable y no se midieron latencias generales. La respuesta lenta se comprobó durante recuperación de snapshots, no durante el preview exacto que bloquea la edición; las preferencias aisladas sí se revisaron con un workspace autenticado. TOPSIS y ARAS se ejecutaron en la integración HTTP FIX04A, pero no desde el Issue visual sintético; no se ejecutaron suites generales.

### Cierre final de comprobaciones — 11 de diciembre de 2026

El backend DSS habitual contiene el mismo módulo `solarPublicationContract.js` que este checkout (SHA256 `ee2b4709ab29e6b5af496aab74b73ef5d1b41505ef884620d25ac9153f0d3921`). La regresión focalizada `tests/solarPublicationContract.test.js` pasó 14/14 en el contenedor habitual. El contrato acepta publicaciones 1.0.1, 1.0.2 y 1.0.3, conserva la incompatibilidad entre versiones de procesamiento distintas y valida el documento congelado.

La integración HTTP FIX04A aprobó 3/3, con transferencia GIS–DSS, publicación inmutable, TOPSIS, ARAS, elegibilidad, fingerprints y autorización. La recuperación de Alpha conservó cuatro snapshots actuales 1.0.3 y dos históricos 1.0.2 sin reinterpretar ni eliminar los anteriores. El código de producto DSS no se modificó en este cierre.

Las capturas y payloads sintéticos se preservaron en `/tmp/cretevalley-fix052/`; el inventario previo a limpieza y las coordenadas de Alpha/Beta están en `evidence/fix04a-cleanup-preflight.json` y `evidence/reproduction-fixture.json`. El escaneo final de los nueve JSON preservados no encontró claves de credenciales ni JWT. Se ejecutó exclusivamente `./scripts/e2e/fix04a.sh clean`; desaparecieron los recursos etiquetados `cretevalley-fix04a`, mientras los volúmenes externos de QGIS y dependencias permanecieron. Los servicios habituales GIS/DSS continuaron activos, MongoDB respondió al ping de solo lectura y las comprobaciones de salud internas GIS→DSS y DSS→GIS dieron HTTP 200.

FIX.05.2 queda cerrado para el defecto y las comprobaciones especificadas. No se inició DEMO.03 ni 04D. Puede prepararse DEMO.03 cuando se solicite; el problema de propietario de `Frontend/dist` permanece anotado y no bloquea la demostración.

## RELEASE.DSS.GIS.01 — Cierre funcional y experiencia de integración GIS–DSS

**Estado: apto para una demostración de escritorio de los recorridos comprobados, con límites documentados.** Checkpoints de entrada: GIS `660766a2afbd52eb950a70cdb4e4a2f0c323ca67`; DSS `682539a702b246278e0bede25d34e42e90ac1bef`, ambos en `feat/gis-dss-integration`. GIS no recibió cambios de esta tarea; `CartographicLayerPanel.tsx` y `DrawingToolbar.tsx` conservan sus modificaciones locales sin tocar ni publicar.

Checkpoint final del código y validación: DSS `6dfbf57d88e5c07f6e2ec654c0ff64dfe3031b9f` (remoto verificado).

### Defectos confirmados y correcciones DSS

1. **Contrato GIS tradicional.** El flujo GIS actual emite `objective-comparison-publication-1.1` para publicaciones sin criterios solares. DSS rechazaba cualquier versión distinta de 1.3, aunque 1.1 sí es el contrato actual para ese caso tradicional. El cliente DSS acepta 1.1 únicamente cuando la selección no contiene criterios solares; las publicaciones solares continúan exigiendo 1.3. La regresión de `gisPublicationClient` pasó 8/8, incluidos aceptación del caso tradicional y rechazo de 1.1 si hay solares.
2. **Avisos previos a crear el Issue.** En el paso de dominios se mostraba una alerta repetida por cada criterio diciendo que no había valores GIS, aunque la compatibilidad con el dominio se determina al crear el Issue. Se sustituyeron esas alertas engañosas por una única nota informativa agrupada; las referencias de cobertura parcial y los rangos/incompatibilidades de valores disponibles permanecen visibles. La regresión focalizada de `ExpressionDomainStep` pasó 4/4 y ESLint focalizado terminó sin errores.

No se cambiaron modelos, cálculos, unidades, persistencia, reglas de elegibilidad ni Issue reales.

### Recorridos y resultados

| Área | Estado y evidencia |
| --- | --- |
| Integración HTTP FIX04A | **PASS, 3/3 escenarios.** Transferencia GIS–DSS, publicación/revisión inmutable, selección multialternativa y multiproyecto, geometría derivada, topografía/solar, elegibilidad, TOPSIS, ARAS y permisos/revocación. Las celdas GIS automáticas quedaron protegidas y los valores manuales pudieron evaluarse. |
| GIS focalizado | **PASS:** terreno plano 1/1; hueco de mosaico 1/1; zonal 13/13; criterios objetivos 14/14; preparación de Issue 14/14. |
| DSS focalizado | **PASS:** cliente de publicación 8/8; paso de dominios 4/4. No existe script de typecheck frontend. |
| Navegador — preparación | **PASS:** tres superficies sintéticas persistidas en Creta (incluida una unión derivada), con topografía y PVGIS comparables. La selección de siete criterios (superficie, elevación media, pendiente media y los cuatro criterios solares) produjo 21/21 celdas evaluables; los valores coincidieron con las fichas y no hubo cobertura parcial. |
| Navegador — Issue y TOPSIS | **PASS:** Issue sintético con tres alternativas GIS, siete criterios GIS y un criterio manual, con pesos ilustrativos iguales. Se guardó y envió la evaluación, se ejecutó TOPSIS y se recuperó la vista final. Resultado reproducido mediante cálculo independiente: Unión derivada `0.74542936` (UI `0.7454`), Área 2 `0.40968607` (UI `0.4097`), Área 1 `0.12609610` (UI `0.1261`). |
| Consulta histórica | **PASS, Issue finalizado:** `Ver en GIS` mostró las tres geometrías y el snapshot publicado en modo de solo lectura; la navegación a modelos 3D y el retorno a DSS conservaron la clasificación. Tras cambiar y guardar una revisión de la geometría sintética Área 1 (13,38 a 13,23 km²), el Issue mantuvo el área y la geometría publicadas anteriormente (13,38 km²), sin sustituir el snapshot por el estado actual. |
| Build | **PASS:** Vite compiló 14.265 módulos en `/tmp/cretevalley-dss-gis01-build`. Se mantiene el aviso existente de chunks mayores de 500 kB. No se tocó `Frontend/dist`, cuyo problema previo de permisos sigue documentado. |
| Salud de FIX04A | **PASS:** `status` y `verify` finalizaron con código 0; diez contenedores E2E arriba. Frontend/backend DSS, backend GIS, PostGIS, Mongo, DMS y Model Forge están saludables; GIS frontend, QGIS Server y QWC2 están arriba sin healthcheck configurado. |
| Stacks habituales | **PASS:** inventario Docker con GIS backend/PostGIS saludables y GIS frontend, QGIS Server y QWC2 arriba; DSS frontend/backend, Decision Models Service y Model Forge arriba. Frontends GIS/DSS, GIS OpenAPI, DSS `/api/health`, QWC2, DMS `/health`, Model Forge `/health` y WMS GetCapabilities respondieron HTTP 200. El ping de MongoDB desde el backend DSS dio `ok`; frontend habitual en 5177/5173. |

La evidencia JSON de TOPSIS, ARAS y elegibilidad está preservada fuera del repositorio en `/tmp/cretevalley-fix04a/evidence/`. La revisión visual se realizó en el navegador; no se guardaron capturas PNG de esta sesión. El build se emitió en `/tmp`, no sobre la salida protegida del frontend.

### Alcance pendiente y clasificación

- **NOT TESTED visualmente:** conservar una alternativa manual preexistente a través de DSS→GIS→DSS (sí cubierta por el escenario HTTP); vistas GIS desde Issue activo y evaluación (la vista final se verificó en navegador); modelos distintos de TOPSIS/ARAS; recorrido visual alternativo con SARAH3 limitado, cobertura parcial o sin cobertura; todos los fallos de red/sesión y respuestas lentas desde UI.
- **NOT TESTED:** una publicación nueva exclusivamente tradicional extremo a extremo desde UI contra el stack habitual. Su contrato cliente quedó cubierto por la regresión 8/8 y la suite HTTP FIX04A.
- **Limitación no bloqueante:** no se archivaron capturas visuales; el material persistente disponible son los JSON de evidencia sintética.

**Conclusión:** no se observó un defecto bloqueante en los recorridos principales de transferencia, revisión, publicación, evaluación TOPSIS y consulta histórica. El hito es **APTO para una demostración de escritorio acotada a esos recorridos**. No constituye certificación de producción ni cierre visual de todos los estados secundarios enumerados arriba.

Se dejaron activos los stacks habituales y FIX04A para conservar el escenario sintético; no se ejecutaron `stop` ni `clean`. No se enviaron invitaciones reales, no se modificaron Issues reales, secretos, volúmenes o datos persistidos del GIS habitual, y no se inició DEMO.03 ni 04D.
