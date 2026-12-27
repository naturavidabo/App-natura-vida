# Pepe V13.6.0 · Inventario (candidato, no desplegado)
Esta fase amplía lecturas deterministas en el chat central, sin llamar a Gemini y sin modificar registros. Conserva la separación de V13.5; el piloto sigue apagado. Los textos originales se conservan y los comandos de cambio existentes mantienen su confirmación y controles de servidor.

## Matriz del área
| Función | Capacidad candidata | Fuente y límites |
|---|---|---|
| Catálogo | Conteo de presentaciones activas, filtro de nombre, categoría, SKU, volumen | products |
| Stock disponible | Suma por producto/grupo; faltantes separados | RPC nv131_inventory_balance, neto de compromisos de ventas reconocido por RPC |
| Stock registrado | Existencia central registrada, no conteo físico | products.stock |
| Alertas | Saldo cero, negativo, bajo; umbral de ajustes o referencia 5 | balance y app_records |
| Precios y costos | Público, mercado, revendedor, costo unitario | columnas de productos; no intercambia niveles |
| Margen | Diferencia precio público/costo y % sobre precio; sin otros gastos | estimación bruta, no utilidad neta |
| Valorización | Stock central registrado al costo, omite negativos/datos desconocidos | products; no incorpora regional |
| Regional | Total de stock registrado de representantes, filtro por presentación | representative_stock, sin ampliar permisos |
| Historial | Últimos 20 movimientos del historial v7 para catálogo activo | stock_movements_v7; no une otras bitácoras |
| Piloto | Stock propio por nombre y volumen | solo filas del usuario ya autorizado; no ve costos, saldo central ni otros usuarios |
| Compromisos exactos | Reconoce la consulta y declara limitación | falta lectura atómica de compromisos y saldo; no resta snapshots |
| Transferencias, ajustes, ingresos/salidas | Mantiene comandos de precio/stock que ya existen; sin nuevos ejecutores | requiere validar bitácoras, permisos, transacciones y confirmación |
| Lotes, puntos de stock, materias primas, reposición por demanda, contexto de inventario | Pendiente de implementar y validar | no mezclar con stock central ni afirmar cobertura completa |
| Dictado | Se conserva implementación de v13.4; permiso nativo del navegador no se puede suprimir | probar Android y POS reales |

Para lecturas nuevas: verificar identidad y perfil activo central antes y después, usar RPC central autorizado con JWT del usuario y RLS, no usar service role, rechazar filtros mezclados con operaciones, completar paginación, no sustituir faltantes por ceros. Las consultas no tienen aislamiento transaccional entre tablas: se presentan como registros actuales, sin inferir compromisos por diferencia. Limitar historial por selección (máximo 150 IDs por consulta). La prueba local no acredita integración contra Supabase vivo.

Ejemplos: “Stock físico de aceite de coco 500 ml”, “Precio público de SKU COCO500”, “Margen bruto de aceite de coco”, “Valor del inventario”, “Stock de representantes de aceite de coco”, “Últimos movimientos de stock de aceite de coco”. Para el representante: “Cuántos aceites de 500 ml tengo”.
