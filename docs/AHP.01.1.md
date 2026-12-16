# AHP.01.1 — Ciclo original de ponderación creator-side

## Comparación y causa

Se comparó `00ed9a04` con `9e353765`. Antes de AHP.01, la selección del modelo cargaba la vista del Decision Plugin y conservaba su payload. La preparación del Issue validaba las preferencias sin llamar a DMS. Durante la persistencia se remapeaban los identificadores y el ejecutor registrado calculaba los pesos.

AHP.01 añadió una solicitud de previsualización independiente desde el asistente. Esa solicitud no recibía el cliente HTTP ni la URL de DMS proporcionados por el flujo de creación, lo que provocaba `decisionModelsServiceBaseUrl is required for creator API model mode`. El estado aplicado en el navegador tampoco debía ser una fuente de pesos.

## Cambios

Se retiraron el componente y los botones de previsualización, la ruta y el controlador, el cliente y la firma de previsualización, así como la capacidad opcional `CreatorResultDetails` que solo consumía ese componente. El asistente vuelve a renderizar la estructura seleccionada y a conservar su payload. La etiqueta de las tarjetas indica que se configuran preferencias.

El asistente valida la integridad de las preferencias mediante una capacidad opcional del complemento. AHP, BWM y Preference Order reutilizan sus operaciones de validación. La validación del backend sigue siendo definitiva. Los borradores antiguos conservan las preferencias y descartan `creatorWeightingApplication` al restaurarse o guardarse. La solicitud de creación ya utiliza una lista explícita de campos.

## Ejecución y compatibilidad

La preparación valida el payload. La persistencia remapea los IDs y usa `executeTrackedDecisionModelRequest` con la URL y el cliente de `prepareIssueCreation`. El backend verifica los IDs y los valores numéricos de los pesos, rechaza valores negativos o una suma inválida y normaliza el resultado. La transacción evita dejar un Issue incompleto ante un error. La respuesta del modelo, incluidos sus diagnósticos, queda en la evidencia de ejecución existente.

Se conservan `criteriaPairwise`, `criteriaPairwiseAHP`, la escala Saaty, el remapeo, el cálculo y los diagnósticos de AHP en DMS, la ponderación por expertos y MCC. Los diagnósticos de expertos siguen formando parte del resultado del modelo. No se modificaron los algoritmos matemáticos ni GIS. La selección de ponderación de padres se limita al modo experto, como exige el backend.

## Evidencias y resultados

- `Backend/tests/issues/creation/ahpCriteriaWeighting.integration.test.js` comprueba que la preparación no llama a DMS, que la persistencia lo llama una vez con IDs remapeados y que los pesos llegan a la resolución posterior. Incluye BWM, Preference Order, criterios GIS simulados y errores con reversión.
- `Frontend/e2e/ahp01.spec.js` cubre AHP en tres tamaños, recuperación del borrador, dos expertos con MCC y los recorridos de BWM y Preference Order. Comprueba que no se solicita una previsualización durante la navegación.
- Backend, DMS, Model Forge e interfaz se verificaron con datos sintéticos aislados. Las escrituras del navegador usaron una base MongoDB temporal y se eliminaron al finalizar.
- Backend, 18 archivos y 210 pruebas correctas. DMS, 123 pruebas correctas. Model Forge, 52 pruebas correctas.
- Interfaz, 9 archivos y 62 pruebas correctas. Se incluyeron el registro de complementos, la validación de preferencias, los borradores y la ponderación manual.
- Navegador, 6 recorridos correctos en una sola ejecución. Se utilizó el DMS habitual para los cálculos sobre los datos sintéticos.
- Lint y compilación de la interfaz correctos. Vite avisó del tamaño de algunos fragmentos. `git diff --check` sin errores.
- La prueba de creación con criterio GIS simuló la respuesta de una publicación para evitar escrituras en GIS. Una consulta real de solo lectura desde DSS a una publicación inexistente devolvió 404 tras autenticar una cuenta activa. El token inválido devolvió 401.
