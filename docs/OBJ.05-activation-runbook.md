# OBJ.05 · Procedimiento de activación y reversión

## Estado y autorización

Este procedimiento es para una ventana futura aprobada. Durante OBJ.05 no se ejecutaron la sincronización habitual, la activación ni la creación de Issues habituales. Obtener autorización explícita para las escrituras y definir responsable, ventana, alcance de usuarios y criterios de parada antes de comenzar.

El contrato 2 solo está validado para TOPSIS numérico. Los escenarios de ese contrato permanecen bloqueados. Los Issues históricos conservan su versión y sus resultados.

## 1. Confirmar versiones y servicios

En cada repositorio, comprobar la rama, el commit y el árbol de trabajo. Registrar también las versiones efectivamente ejecutadas y las imágenes de GIS. Detenerse ante divergencias sin revisar.

```bash
git -C CreteValleyDSS branch --show-current
git -C CreteValleyDSS rev-parse HEAD
git -C CreteValleyDSS status --short
git -C CreteValleyGIS branch --show-current
git -C CreteValleyGIS rev-parse HEAD
git -C CreteValleyGIS status --short
docker ps --format 'table {{.Names}}\\t{{.Status}}'
docker network inspect cretevalleygis-dss-integration --format '{{range .Containers}}{{.Name}} {{end}}'
curl -fsS http://localhost:5000/api/health
curl -fsS http://localhost:7200/health
curl -fsS http://localhost:7000/health
curl -fsS http://localhost:7100/health
curl -fsS -o /dev/null http://localhost:5173
curl -fsS -o /dev/null http://localhost:5177
```

Comprobar sesión compartida, lectura autorizada de una publicación y rechazo sin credenciales. Verificar que ambas banderas siguen deshabilitadas. Revisar la compatibilidad de las imágenes con el código aprobado. El backend GIS usa una imagen y puede requerir reconstrucción mediante el procedimiento local autorizado antes de activar. No ejecutar perfiles de migración ni cambiar volúmenes como parte de esta operación.

## 2. Respaldar y verificar

Coordinar una ventana consistente para MongoDB y PostGIS. Usar las credenciales de respaldo existentes mediante su configuración segura. Las variables siguientes identifican destinos y configuraciones preparados por el operador. Guardar los respaldos fuera del repositorio con acceso restringido.

```bash
umask 077
mkdir -p "$BACKUP_DIR"
mongodump --config "$MONGODUMP_CONFIG" --db "$MONGODB_DB_NAME" --archive="$BACKUP_DIR/dss.archive.gz" --gzip
pg_dump --dbname="service=$GIS_BACKUP_SERVICE" --format=custom --file="$BACKUP_DIR/gis.dump"
pg_restore --list "$BACKUP_DIR/gis.dump" > "$BACKUP_DIR/gis.contents"
sha256sum "$BACKUP_DIR/dss.archive.gz" "$BACKUP_DIR/gis.dump" > "$BACKUP_DIR/SHA256SUMS"
sha256sum --check "$BACKUP_DIR/SHA256SUMS"
```

Registrar recuentos, identificadores y huellas del catálogo, Issues, borradores, usuarios y publicaciones. Verificar la restauración de ambos respaldos en bases nuevas y aisladas y contrastar esos datos. Conservar el catálogo exportado y el manifiesto DMS junto con las huellas. No restaurar sobre las bases habituales ni usar opciones de borrado. Si la verificación falla, detener la activación.

## 3. Simular y revisar el catálogo

Usar una sesión administrativa autorizada. `DSS_CURL_CONFIG` representa un archivo protegido para la autenticación del cliente y no debe incorporarse al repositorio ni al registro de la operación.

```bash
curl -fsS --config "$DSS_CURL_CONFIG" http://localhost:5000/api/admin/models/manifest/dry-run > "$BACKUP_DIR/catalog-dry-run.json"
```

Revisar cada campo contra [OBJ.05](OBJ.05.md), especialmente la capacidad explícita de TOPSIS. Confirmar que no hay altas inesperadas, errores, ambigüedades ni candidatos a eliminación. Confirmar que `topsis_sort_2016` y `ahp_sort_i` siguen referenciados y protegidos. La sincronización puede eliminar modelos gestionados ausentes sin referencias. Ante cualquier diferencia no aprobada, detenerse y revisar el procedimiento.

## 4. Sincronizar con aprobación administrativa

Solo después de la aprobación de las diferencias y del respaldo verificado, ejecutar una vez la operación administrativa.

```bash
curl -fsS --config "$DSS_CURL_CONFIG" --request POST http://localhost:5000/api/admin/models/manifest/sync > "$BACKUP_DIR/catalog-sync.json"
curl -fsS --config "$DSS_CURL_CONFIG" http://localhost:5000/api/admin/models/manifest/dry-run > "$BACKUP_DIR/catalog-after.json"
```

Comprobar el resultado, la conservación de identificadores y visibilidad local y la ausencia de cambios técnicos pendientes. Las dos referencias históricas deben continuar presentes. Una segunda simulación debe ser estable. Si aparecen eliminaciones, cambios inesperados o errores, suspender la activación y conservar las evidencias. La sincronización repetida se validó en una base sintética, donde no alteró los documentos.

## 5. Habilitar acceso a nuevas creaciones

Con la aprobación de activación, suministrar `OBJECTIVE_DECISION_V2_ENABLED=true` al entorno del backend y `VITE_OBJECTIVE_DECISION_V2_ENABLED=true` al de Vite. Usar el mecanismo autorizado de configuración existente. No sobrescribir archivos de credenciales. Verificar que Compose transmite las variables desde los archivos de entorno usados por cada servicio.

En desarrollo, recrear solo los servicios necesarios para cargar su configuración, conservando redes y volúmenes. Desde el repositorio DSS, tras revisar la configuración efectiva, se puede usar `docker compose -f docker-compose.dev.yml up -d --no-deps backend frontend`. Si se sirve un frontend compilado, reconstruirlo con la variable aprobada. Comprobar la bandera efectiva y la salud. Las banderas controlan la creación nueva y la interfaz de creación. Los lectores y ejecutores de Issues existentes deben permanecer disponibles.

## 6. Validar y observar

Con autorización para escribir datos de demostración, crear un Issue controlado de TOPSIS con fuentes GIS elegibles. Verificar valores y unidades de solo lectura, pesos, resolución, resultado guardado y consulta desde GIS. Repetir con una hoja experta si el alcance autorizado lo permite. Confirmar el rechazo de una fuente inválida y de un modelo sin capacidad. Registrar identificadores y resultados sin exponer tokens.

Observar errores de API, autenticación, DMS y publicación GIS durante la ventana acordada. Detener nuevas creaciones ante errores de integridad, discrepancias matemáticas o fallos de lectura. Conservar los Issues creados y las publicaciones existentes para su revisión.

## 7. Reversión

Para cerrar nuevas creaciones, deshabilitar primero la bandera del backend y después la del frontend. Recargar los servicios correspondientes con la configuración aprobada. Verificar el rechazo de una creación directa de versión 2 y que la interfaz no la ofrece. Los Issues 2 existentes deben seguir permitiendo evaluación, resolución y consulta. Confirmar también la lectura histórica y la consulta desde GIS.

La reversión del código de ejecución o de los lectores es una operación distinta. No volver a una versión que desconozca los datos 2 mientras existan Issues que la necesiten. Mantener lectores, adaptadores y DMS compatibles hasta aprobar una estrategia probada de continuidad. No convertir, borrar ni recalcular Issues para forzar la reversión. Si hay corrupción demostrada, preservar la evidencia y preparar una recuperación coordinada desde los respaldos verificados con autorización específica.
