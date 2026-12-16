# OBJ.03 · Configuración de criterios objetivos y expertos

## Alcance

Create Issue conserva sus seis pasos y los controles MUI existentes. Criteria permite elegir la modalidad de cada hoja GIS y ofrece acciones colectivas para hojas compatibles. Los criterios manuales siguen siendo expertos y los padres carecen de modalidad. Se conservan Benefit/Cost, jerarquía, referencias, ponderación y las estructuras de Decision Plugins.

Expression domains solicita escalas para las hojas expertas. La asignación global y por criterio, la homogeneidad y la gestión de dominios conservan sus controles. Cuando todas las hojas son objetivas, Next y Back omiten únicamente ese paso. Es posible abrirlo directamente desde Summary para consultar las mediciones. Summary conserva las secciones existentes y muestra modalidad, unidad, dirección, ponderación, dominio aplicable y problemas.

## Borradores y revisión local

`draftVersion: 1` identifica el formato del borrador. `inputContractVersion: 2` identifica el contrato de decisión. Las hojas nuevas usan `evaluationMode` y no contienen `gisEvaluationMode`. La ausencia de versión conserva la interpretación histórica.

La revisión está limitada a Vite en desarrollo, a los hosts locales y a la URL [Create Issue](http://localhost:5173/dashboard/create?objectiveReview=1). En Criteria, **Review objective configuration** solicita confirmación explícita. La operación guarda los criterios y los dominios originales para poder restaurarlos. **Restore legacy configuration** recupera esa copia tras confirmar y sustituye los cambios de criterios y dominios hechos durante la revisión. El resto de la configuración se conserva. El autoguardado normal persiste la decisión explícita y su copia de restauración. Los dominios anteriores se conservan por separado durante los cambios de modalidad.

El catálogo habitual consultado en lectura contiene TOPSIS sin la capacidad candidata. No se sincronizó. En ese catálogo el selector objetivo permanece deshabilitado. Para revisar la interfaz con una capacidad declarada se utiliza la prueba de navegador incluida, que intercepta todas las peticiones a la API de DSS y mantiene el catálogo y el borrador sintéticos en memoria. No escribe en MongoDB ni publica datos GIS.

Desde `Frontend`, con DSS disponible en el puerto 5173, se puede ejecutar `E2E_BASE_URL=http://localhost:5173 npx playwright test e2e/obj03-review.spec.js --workers=1 --timeout=150000`. La prueba genera capturas en `docs/OBJ.03-evidence/`. Para una revisión con un servidor real se necesita un catálogo y una cuenta de prueba aislados con la declaración candidata, sin sincronizar el catálogo habitual.

## Verificación y persistencia

La consulta de solo lectura es `GET /api/auth/gis/drafts/:id/objective-values?contractVersion=2`. Se reutiliza el verificador de OBJ.02. La interfaz espera al autoguardado y contrasta versión del borrador, identidad del modelo y modalidades de todas las hojas. Al cambiar criterios, alternativas o modelo, cancela la petición anterior y oculta sus resultados. Los errores y respuestas desactualizadas tienen estados propios y permiten reintentar.

El servidor expone las referencias informativas de hojas expertas y la compatibilidad declarada de las opciones objetivas. Los valores autorizados y la elegibilidad de las hojas objetivas proceden del servidor. Los avisos de unidades, ausencia, procedencia, comparabilidad y calidad conservan sus motivos. Los valores constantes se muestran como información científica. La ejecución deshabilitada se indica por separado.

La preparación de una hoja GIS experta de versión 2 utilizaba la modalidad heredada. Ahora usa explícitamente la modalidad de la hoja nueva, conserva las referencias físicas y deja `autoEvaluation` en falso y `evaluationValue` en null. Los padres conservan sus referencias sin modalidad ni evaluación. La ruta histórica mantiene su adaptador original. Una prueba con MongoDB temporal verifica las referencias y los dominios persistidos.

## Protección y trabajo pendiente

La creación de versión 2 continúa bloqueada en el cliente y en la ruta pública del backend. TOPSIS numérico sigue declarado con `executionEnabled: false`. Ningún modelo se habilita por su nombre. No se modificaron GIS, DMS, Model Forge, algoritmos, matrices, migraciones ni CI/CD.

OBJ.04 deberá validar el adaptador de ejecución, la evaluación y consulta de resultados, las columnas constantes y los empates, la agregación de expertos y la conservación de pesos. Los Issues exclusivamente objetivos mantienen la selección de expertos del contrato actual hasta revisar ese consumidor. La sincronización del catálogo habitual requiere un procedimiento separado.

## Evidencias y validación

Las capturas de [Criteria](OBJ.03-evidence/), Expression domains y Summary proceden de Chromium con datos sintéticos. Se cubren 1920 × 1080, 1366 × 768 y 390 × 844, con alternativas completas y una alternativa manual sin medición. La prueba también comprueba recuperación, navegación y bloqueo de Create.

Las regresiones de interfaz se ejecutan desde `Frontend` con la configuración de pruebas `vitest.obj03.config.js`. Esta carga los mismos componentes de iconos MUI individualmente para evitar evaluar el catálogo completo durante cada suite. No cambia la configuración habitual de la aplicación.

```sh
npx vitest run --config vitest.obj03.config.js tests/features/createIssue tests/features/decisionPlugins tests/features/expressionDomains tests/utils/domainAssignments.utils.test.js --maxWorkers=2
npm run lint
npm run build -- --outDir "$(mktemp -d /tmp/cretevalley-obj03-build-XXXXXX)"
E2E_BASE_URL=http://localhost:5173 npx playwright test e2e/obj03-review.spec.js --workers=1 --timeout=150000 --trace=off
```

Las pruebas de backend usan MongoDB temporal mediante `mongodb-memory-server`. Se ejecutaron con un binario local y sin variables de conexión del entorno habitual. Cubren el contrato, la creación protegida, los borradores, GIS, la ponderación y los dominios. `git diff --check` verifica el formato de los cambios.

La ejecución final completó 476 pruebas de interfaz en 61 archivos y 270 pruebas de backend en 24 archivos. Las siete comprobaciones de Chromium terminaron correctamente. El lint y la compilación de interfaz terminaron sin errores. Vite avisó del tamaño de algunos fragmentos. La compilación se realizó en un directorio temporal para conservar `dist`. Las ejecuciones interrumpidas o fallidas anteriores no se incluyen en estos resultados.
