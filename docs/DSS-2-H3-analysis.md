# DSS-2 H3 · Análisis y sensibilidad

> Registro histórico del hito. Para la interfaz vigente y las convenciones reutilizables, consulta [Decision Plugins and Finished Issue Analysis](decision-plugins-analysis.md).

## Alcance

Visualizations e Interpretation mantienen General, Criteria weighting y Alternative evaluation en ese orden. Las guías explican cómo leer cada representación. La interpretación procede de los análisis deterministas almacenados y conserva sus límites y empates.

La proyección histórica expresa los puntos de expertos respecto al colectivo. La vista reconstruye sus coordenadas y ofrece distancias y coincidencias consultables con teclado. Las distancias se refieren a la proyección mostrada. Cuando faltan datos comparables se indica su ausencia.

TOPSIS numérico incorpora barras de C en la escala de 0 a 1 y conserva el perfil colectivo, D+/D− y las contribuciones a las distancias cuadráticas. Cada columna del perfil se normaliza por separado según su dirección. Los valores originales y los detalles siguen disponibles.

La sensibilidad se abre desde la gráfica de C o, para análisis anteriores, desde la de distancias. Requiere la capacidad declarada y evidencia numérica de la ejecución base final. H2 valida la base y calcula los resultados exactos. El control solo redistribuye pesos para mostrar el vector. Las muestras disponibles se presentan como puntos y no determinan cruces exactos. Con Lab desactivado se solicita un cálculo únicamente al cambiar el peso. No se crean escenarios ni se modifica la base.

## Verificación

- Pruebas dirigidas de interfaz y selección, 8 archivos y 98 pruebas correctas. Incluyen representaciones existentes, orden, guías, interpretación, capacidad, estados pendientes y respuestas fuera de orden.
- Comprobación adicional de proyecciones y sensibilidad, 2 archivos y 8 pruebas correctas.
- Análisis TOPSIS, 8 pruebas correctas en la primera ejecución. Se ajustó una expectativa del nuevo gráfico y la prueba correspondiente pasó. La prueba matemática H3 con la matriz de H1 y la prueba de márgenes pequeños también pasaron.
- Análisis estático de los archivos de interfaz modificados sin errores.
- Comprobación local de navegador a 390 y 1440 píxeles con datos sintéticos y respuestas H2 simuladas, 14 comprobaciones de interacción, foco y desbordamiento de página. Se inspeccionaron las capturas del entorno de prueba.

No se ejecutó el flujo completo contra Mongo ni servicios de producción. Las comprobaciones de navegador cubren las vistas aisladas, no certifican todos los modelos ni todas las combinaciones de temas y dispositivos. No se creó una demo ni una ejecución formal.
