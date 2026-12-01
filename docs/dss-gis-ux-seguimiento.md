# Seguimiento DSS–GIS UX.2 a UX.12

Referencia de requisitos: especificación UX del 1 de diciembre de 2026, 14 páginas. Ejecutar en orden, validar y publicar cada hito en `feat/gis-dss-integration` antes de seguir.

| Hito | Estado | Entrega |
| --- | --- | --- |
| UX.2 | Completo con limitación visual documentada | Login, identidad compartida, renovación, retorno y borrador por cuenta |
| UX.3 | En curso | Propiedad y proyecto obligatorio |
| UX.4 | Pendiente de UX.2 | Borrador privado, compartido y versionado |
| UX.5 | Pendiente de UX.2 | Selector multiproyecto |
| UX.6 | Pendiente de UX.2 | Compatibilidad y cobertura |
| UX.7 | Pendiente de UX.2 | Transferencia bidireccional |
| UX.8 | Pendiente de UX.2 | Espacio GIS del Issue |
| UX.9 | Pendiente de UX.2 | Autorización de creador y expertos |
| UX.10 | Pendiente de UX.2 | Gestor de proyectos e Issues |
| UX.11 | Pendiente de UX.2 | Herramientas y navegación por contexto |
| UX.12 | Pendiente de UX.2 | Validación integral |

Punto de partida remoto y local confirmado: DSS `5209d6d9ce09a52ecc1f204bc1007bc95b5fdb39`, GIS `d659fec7fe8ff4d33726b44df24392d1233de4f4`. La modificación ajena de DrawingToolbar.tsx se preserva fuera de los commits. Usar ambos checkouts originales. Mantener servicios, datos y correo según el entorno existente. No fusionar a main ni iniciar 04C.

## UX.2

El GIS descartaba el destino al pedir login y trataba fallos de red como credenciales inválidas. El DSS solo aceptaba el GIS general como retorno. Mantener la cookie compartida, el estado opaco ligado a usuario y el backend DSS como fuente de identidad. En UX.2 se verifica el contexto de traspaso existente; el borrador persistente del servidor corresponde a UX.4.

### Punto de recuperación

- Checkpoint local GIS: `cdfd25e6b134bc177e958e68dc697ce091c2db31`. El checkpoint DSS es el commit que incorpora este documento. UX.2 se publicó después de pruebas automatizadas. La política guardada del navegador bloquea la observación de localhost:5177 y no permite obtener evidencia visual.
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
| Navegador | La política guardada del navegador deniega observar localhost:5177 antes de recibir contenido. localhost:5173 y localhost:5177 sirven HTTP 200. No es un error de aplicación. Login, registro, retorno, expiración y logout quedan sin evidencia visual |

### Reanudación

1. Comparar ambos checkouts y remotos contra los checkpoints indicados. Mantener el cambio ajeno de DrawingToolbar.tsx fuera del índice.
2. El navegador informa que una política guardada deniega el origen y prohíbe reintentos por superficies alternativas. La verificación visual queda documentada.
3. UX.2 se publica con la cobertura automatizada disponible. Continuar con UX.3 y registrar pruebas visuales omitidas por herramienta; no marcar UX.12 completo hasta que las comprobaciones esenciales tengan evidencia suficiente.
