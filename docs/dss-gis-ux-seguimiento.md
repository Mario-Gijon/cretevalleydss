# Seguimiento DSS–GIS UX.2 a UX.12

Referencia de requisitos: especificación UX del 1 de diciembre de 2026, 14 páginas. Ejecutar en orden, validar y publicar cada hito en `feat/gis-dss-integration` antes de seguir.

| Hito | Estado | Entrega |
| --- | --- | --- |
| UX.2 | Publicado, acceso autenticado verificado visualmente | Login, identidad compartida, renovación, retorno y borrador por cuenta |
| UX.3 | Publicado | Propiedad y proyecto obligatorio |
| UX.4 | Publicado, validación integral pendiente | Borrador privado, compartido y versionado |
| UX.5 | Publicado | Selector multiproyecto |
| UX.6 | Publicado, validación visual pendiente | Compatibilidad y cobertura |
| UX.7 | Publicado, validación integral pendiente | Transferencia bidireccional |
| UX.8 | Publicado | Espacio GIS del Issue |
| UX.9 | Publicado | Autorización de creador y expertos |
| UX.10 | Publicado | Gestor de proyectos e Issues |
| UX.11 | Publicado | Herramientas y navegación por contexto |
| UX.12 | En curso | Validación integral |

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
