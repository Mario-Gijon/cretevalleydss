# DSS-4 · PROMETHEE VI numérico

## Fuente y alcance

Brans y Mareschal, [PROMETHEE Methods, §6](https://www.cin.ufpe.br/~if703/aulas/promethee.pdf#page=19) y [artículo de 1995](https://doi.org/10.1080/12460125.1995.10511652). La fuente estudia la región de pesos admisibles proyectada en GAIA. No prescribe la distribución ni el promedio de flujos de este ranking DSS. La variante `dss-diagonal-midpoint-net-flow-v1` conserva la idea del resultado favorable del proveedor y ofrece una referencia determinista sobre una diagonal. No representa el módulo GAIA VI ni una probabilidad.

Se conserva la matriz numérica sin tipos de criterio configurables. Una diferencia positiva favorece la fila en todas las columnas. La matriz colectiva es la media de expertos. No se modifican históricos ni guardas v2. Los escenarios v1 compatibles usan el mismo ejecutor.

## Cálculo y evidencia

Para cada criterio se calcula la preferencia dirigida P(a,b) y el flujo neto medio sobre las demás alternativas. El flujo agregado suma esos flujos por los pesos normalizados. Se promedian los flujos de los puntos medios `t=(i+0.5)/N` de `w(t)=L+(U-L)t`. Con cotas iguales se usa exactamente el peso fijo. Se eliminan el incremento `+1` y la aleatoriedad del proveedor.

La combinación normalizada se calcula como mezcla de L/sum(L) y (U−L)/sum(U−L). Para N grande se evalúa la misma suma con una diferencia estable de digammas. Para N superior a 10¹² y r=sum(U−L)/sum(L)≤1, el límite log(1+r)/r tiene error de punto medio acotado por r²/(12N²). La masa nula en el extremo inferior queda sin definir. Se rechaza una caja de masa máxima nula.

T1–T7 son preferencias unilaterales. T3 con P=0, T4/T5 con P=Q y T7 con S=0 conservan el salto del proveedor para diferencias positivas. T6 requiere S>0 y T4/T5 requieren P≥Q. T7 es la raíz cuadrada del cociente hasta S, una extensión del proveedor. Una diferencia no positiva siempre produce cero.

`prometheeViRanking` v1 registra IDs, matriz, parámetros, pesos de referencia, puntuaciones y rangos. Los empates numéricos usan tolerancia absoluta 10⁻¹² y rangos de competición. `prometheeViFlows` v1 conserva flujos por criterio y 21 posiciones de la diagonal. Las matrices por criterio se omiten cuando superan 100 000 celdas y las preferencias agregadas cuando superan 10 000. Se conserva el cálculo de flujos. Los alias `minus_ranking` y `plus_ranking` indican los perfiles de ambos extremos, que pueden ser indefinidos. `favorable_ranking` indica la referencia. Los extremos no acotan las puntuaciones sobre toda la caja.

La sensibilidad muestra posiciones calculadas de la diagonal. Con pesos fijos se informa de la ausencia de rango. No se certifica robustez en toda la caja. La interpretación y tres hallazgos se generan sobre evidencia verificada. Los históricos sin versión conservan su resultado. La proyección MDS se conserva cuando es segura. No se ofrece Lab ni se añaden endpoints de sensibilidad.

Los seis mapas de parámetros por criterio se enlazan con los IDs persistidos durante la creación. La asociación usa el mapa de IDs de borrador y rechaza referencias incompletas.

## Comprobaciones

- Fixture de cuatro alternativas y tres criterios, 100 puntos medios. Flujos −0,2452355999, 0,2397394959, 0,0015465582 y 0,0039495458. Se comprueban 144 permutaciones de filas y columnas.
- Con `[[1,0],[0,1]]` y pesos fijos [2,1], el flujo de A es 1/3. El proveedor con el incremento llega a 1/5 cuando t=1. Para L=[1,1], U=[4,5], los extremos dan 0 y −1/9. Las combinaciones [4,1] y [1,5] dan 0,6 y −2/3.
- Pruebas independientes de preferencias, masa cero, empates, dominio y suma decimal de puntos medios con N=10000 y 10001. Se verifica la respuesta HTTP y el análisis.
- La tanda amplia de ejemplos incluyó un fallo de Borda ajeno al cambio, por discrepancia entre la puntuación del ejemplo y la calculada.
