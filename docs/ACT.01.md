# ACT.01 · Activación local controlada del contrato objetivo GIS–DSS

## Resultado

**Apto con restricciones documentadas.** El entorno habitual local está operativo en [DSS](http://localhost:5173) y [GIS](http://localhost:5177). La creación con contrato 2 está habilitada exclusivamente para TOPSIS numérico. No se habilitaron escenarios del contrato 2 ni se desplegó en remoto.

## Estado inicial y alcance

Ambos repositorios estaban en `feat/gis-dss-integration`, sin cambios locales y con los mismos commits que sus ramas remotas.

| Repositorio | Commit inicial | Estado final |
| --- | --- | --- |
| DSS | `beba28c6b58be51e4d439138cf00d43af40c8721` | Corrección puntual de sincronización y documentación ACT.01 en esta rama |
| GIS | `0bc3d3804c608963ad975ac6402a06055d093fb8` | Sin cambios de código ni de rama |

Se revisaron las configuraciones efectivas, las imágenes, las redes privadas y los montajes persistentes. MongoDB y PostGIS respondían correctamente. La autenticación compartida estaba operativa. Se mantuvieron las bases, credenciales, redes y volúmenes existentes.

## Servicios e imágenes

Los identificadores son prefijos SHA-256 de las imágenes de los contenedores. El código de desarrollo montado se verifica también contra el checkout, por lo que el identificador de imagen por sí solo no identifica ese código.

| Servicio | Inicial | Final | Comprobación |
| --- | --- | --- | --- |
| DSS backend | `bdc5ab117ea2` | `265e37038a3c` | Salud HTTP 200 y bandera efectiva |
| DSS frontend | `ff72d0cc989f` | `6e93df312b6a` | HTTP 200 y variable Vite efectiva |
| Decision Models Service | `092e68d95c3e` | igual | Salud HTTP 200 y código montado verificado |
| Model Forge | `2c031dc44aec` | igual | Salud HTTP 200 |
| GIS backend | `1584854fe3cb` | `b6d27acea217` | Salud HTTP 200 y nueva imagen local |
| GIS frontend | `bb69d3c3bfa1` | igual | HTTP 200 |
| PostGIS | `b657d1bae01b` | igual | Base disponible y huellas idénticas |
| QGIS Server | `67ecbe09d66d` | igual | WMS GetCapabilities HTTP 200 |
| QWC2 | `23fdc62a091b` | igual | HTTP 200 |

MongoDB se verificó mediante conexión y lectura de la base habitual configurada. La red privada de integración conservó sus miembros y el acceso autenticado entre backends funcionó. La petición GIS sin autenticación devolvió 401.

Se reconstruyó únicamente el backend GIS para incorporar la revisión aprobada, con lectura del contrato 1.3, identidad de preparación y resultados v2, incluidos empates y ausencia de discriminación. La etiqueta local anterior no identificaba la imagen que estaba ejecutándose. Se verificó una imagen local equivalente por huellas del código y paquetes y se conservó etiquetada para diagnóstico. Se recrearon únicamente el backend GIS y, al activar las banderas, el backend y frontend DSS. Los montajes y redes se conservaron.

## Respaldos y restauración

Se guardaron fuera de los repositorios respaldos restringidos de MongoDB y PostGIS, exportación del catálogo, configuración efectiva e información de los contenedores. El directorio privado local tiene permisos restrictivos y sus archivos se verificaron con SHA-256. No se incluyen respaldos, secretos ni configuraciones efectivas en Git.

Los archivos se restauraron en bases nuevas del entorno aislado. Se compararon recuentos, identificadores y huellas de documentos de las 20 colecciones de MongoDB, así como las huellas de tablas de PostGIS. Las restauraciones coincidieron con el origen y las lecturas repetidas confirmaron que el origen permanecía estable. No se restauró ninguna base habitual ni se eliminaron volúmenes.

La comparación final del entorno habitual encontró cambios únicamente en el catálogo autorizado y las sesiones normales de autenticación. Usuarios, borradores, Issues, evaluaciones y demás colecciones conservaron sus huellas. PostGIS mantuvo sus huellas, incluidas las publicaciones.

## Catálogo

La simulación inicial coincidió con OBJ.05. Había 18 modelos almacenados, 16 entradas sincronizables y 16 coincidencias. No había altas inesperadas ni candidatos a eliminación efectiva. Se conservaron protegidos `topsis_sort_2016` y `ahp_sort_i`, con sus identificadores y referencias históricas.

| Modelo | Diferencia técnica inicial |
| --- | --- |
| `ahp_criteria_weights` | request |
| `borda` | request |
| `herrera_viedma_crp` | response |
| `manual_criteria_weights` | request |
| `preference_order_criteria_weights` | request |
| `topsis` | objectiveValueCapabilities |
| `topsis_2tuple` | response |
| `two_tuple` | parameters, request, response |

La primera sincronización administrativa actualizó los ocho registros y no creó ni eliminó modelos. La siguiente simulación reveló que siete diferencias de objetos vacíos reaparecían por la minimización de Mongoose. También se renovaba innecesariamente la marca temporal de modelos históricos ya protegidos.

Se corrigió la conservación de objetos vacíos en el esquema y se evitó reescribir los modelos históricos ya protegidos. Una prueba de regresión reprodujo el defecto antes de la corrección. La sincronización del manifiesto completo se comprobó dos veces en una base aislada. Tras la segunda sincronización habitual, la simulación final mostró cero diferencias técnicas, cero altas y cero eliminaciones. Los 18 identificadores se conservaron y los dos modelos históricos permanecen ocultos para nuevas creaciones. Únicamente TOPSIS tiene capacidad objetiva de ejecución efectiva.

## Banderas efectivas

Se añadieron únicamente las claves necesarias a los archivos locales existentes, sin reemplazar credenciales ni el resto de la configuración.

| Variable | Valor efectivo |
| --- | --- |
| `OBJECTIVE_DECISION_V2_ENABLED` | `true` en el backend DSS |
| `VITE_OBJECTIVE_DECISION_V2_ENABLED` | `true` en el frontend DSS y en el módulo servido por Vite |

Se comprobó la salud de los servicios después de recrear los dos servicios DSS afectados. Las banderas no alteran las publicaciones históricas ni habilitan otros modelos.

## Comprobaciones y límites

### Entorno habitual

Se verificaron los dos frontends, la autenticación compartida, el acceso a un proyecto GIS existente, la lectura autenticada de una publicación existente, los listados de Issues activos y terminados, la vista de análisis de un resultado histórico y la recuperación del borrador existente. El catálogo y la ficha de TOPSIS estaban disponibles. En el borrador recuperado, TOPSIS ya figuraba seleccionado.

Se inspeccionaron los pasos de criterios y dominios sin modificar el borrador. El borrador existente usa la configuración anterior y ofrece una revisión para adoptar el contrato 2. No se confirmó esa revisión. Los controles de modalidades visibles en su paso de dominios corresponden al flujo anterior. También se observaron avisos de mediciones incompletas. La navegación a Summary quedó bloqueada por la configuración incompleta del borrador.

Queda para la comprobación manual con un borrador adecuado la selección de modalidades del contrato 2 y su configuración colectiva en Criteria, la validación visual de dominios solo para criterios expertos, la omisión de Expression domains cuando todos son objetivos y la presentación final de Summary. Tampoco se ejercitó una selección incompatible en el borrador habitual. No se crearon Issues definitivos ni publicaciones GIS habituales durante estas comprobaciones.

### Pruebas aisladas

La comprobación de continuidad creó datos sintéticos únicamente en el entorno aislado. Con la creación v2 deshabilitada se verificaron el rechazo de nuevas creaciones y la continuidad de ponderación, evaluación, resolución y lectura de resultados en DSS y GIS. Los datos habituales permanecieron intactos. Se aprobaron 101 pruebas focalizadas de catálogo, fuentes GIS y contrato objetivo del backend en siete archivos, con MongoDB temporal aislado. Otras 27 pruebas de interfaz en cinco archivos cubrieron el contrato, la compatibilidad, Criteria, los dominios y Summary.

### Evidencias visuales habituales

Las capturas proceden de las aplicaciones habituales. Los recortes de GIS omiten los nombres y coordenadas del proyecto. Las modalidades mostradas pertenecen al borrador anterior.

- [Asistente recuperado](ACT.01-evidence/asistente.jpg) y [TOPSIS seleccionado](ACT.01-evidence/topsis-seleccionado.jpg)
- [Catálogo sincronizado](ACT.01-evidence/catalogo.jpg) y [ficha de TOPSIS](ACT.01-evidence/topsis-ficha.jpg)
- [Modalidad experta](ACT.01-evidence/modalidades.jpg) y [modalidad objetiva](ACT.01-evidence/modalidad-objetiva.jpg)
- [GIS](ACT.01-evidence/gis.jpg) y [herramientas del mapa](ACT.01-evidence/gis-mapa.jpg)
- [Consulta histórica](ACT.01-evidence/historico.jpg) y [análisis histórico](ACT.01-evidence/analisis-historico.jpg)

## Reversión local

1. Conservar las evidencias y los respaldos privados. Registrar la incidencia antes de intervenir.
2. Cambiar únicamente `OBJECTIVE_DECISION_V2_ENABLED` a `false` en `Backend/.env` y `VITE_OBJECTIVE_DECISION_V2_ENABLED` a `false` en `Frontend/.env.development`. Mantener las demás variables y credenciales.
3. Desde `CreteValleyDSS`, ejecutar el siguiente comando para recrear solo los servicios afectados.

```bash
docker compose -f docker-compose.dev.yml up -d --no-deps --no-build backend frontend
```

4. Comprobar salud, autenticación e integración. Conservar lectores y ejecutores compatibles con v2 para poder consultar y resolver los Issues ya existentes.
5. Si se requiere recuperar datos, detener la intervención y solicitar autorización antes de cualquier restauración habitual. El procedimiento de OBJ.05 exige verificar primero el respaldo en bases aisladas. No eliminar volúmenes ni restaurar automáticamente.

La etiqueta local `cretevalleygis-backend:act01-rollback-89e6010e16a7995c76f8342f4a7a020f6339ef405ed0ef765e760a70caa096b2` conserva una imagen equivalente a la anterior por huellas de código y paquetes. Cualquier uso requiere comprobar previamente su compatibilidad con los lectores v2. Desactivar la creación no requiere retroceder GIS ni los ejecutores.
