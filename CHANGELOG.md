## V13.1.0 — candidata de estabilidad y seguridad
- Propiedad de venta y reintento, separación PWA/tienda, privacidad de caché, validación de cantidades y precios, autorización administrativa y límites HTTP.
- SQL e índices de staging preparados; verificación PostgreSQL real pendiente.
- 41 scripts y recorridos Chromium con datos ficticios aprobados.

## V13.0.0 — candidata
- Equipo inteligente de ocho especialistas deterministas, prioridades compartidas, seguimiento local y acceso a flujos autorizados.
- 40 scripts, auditoría de 98 referencias y recorridos Chromium con datos ficticios. Sin cambios de servidor ni facturación.

## V12.3.0 — candidata
- Bandeja web/WhatsApp, cotización, aceptación, cancelación y checkout con enlace transaccional propuesto. Seguimiento web por referencia y teléfono. Nuevo preflight SQL de staging no aplicado. 38 scripts superados y pruebas Chromium con datos ficticios.

# V12.2.0 — Radar empresarial y operación omnicanal (candidata)

- Radar administrativo, consultas locales, alertas y configuración verificada por servidor.
- Recuperación idempotente de pedidos web; contrato Pepe ampliado sin activación.
- 37 scripts y dos recorridos Chromium aprobados con adaptadores de prueba. Ver informe V12.2.0.

## V12.1.0 — Intelligent Ecosystem, candidata

- Inicio y gestión reorganizados, nuevo centro IA y canales, navegación sin botones flotantes redundantes.
- Inventario, fotos, ventas, formularios y accesibilidad refinados; carga diferida del catálogo corregida.
- Sin activar APIs externas ni modificar producción. Véase docs/INFORME_V12.1.0.md.

# V12.0.1 candidata — comandos locales

- Precio público y stock central con confirmación, permisos, auditoría y reintento por UUID.
- Motor externo en pausa; tienda y canales conservados y desactivados por defecto.
- Pruebas de módulos reales en Chromium con datos ficticios y adaptadores simulados. Sin publicación ni migración aplicada.

# Cambios

## 11.0.4
**Asistente de IA: secretaría, auditoría y consejería (cálculos por código, acciones con tu aprobación)**
- **Secretaría de ventas:** entiende "anula la última venta de María", "edita la venta de Juan", "Pedro pagó solo Bs 20 de la última venta", "muéstrame el recibo de la última venta" y "qué tengo por entregar". Encuentra la venta por cliente (ignora las anuladas) y propone la acción; no cambia nada hasta que apruebas.
- **Auditoría rápida de ventas:** saldos de más de 30 días, ventas bajo costo y pérdida aproximada, pendientes de entrega, deudores sin teléfono, ventas editadas y ventas a "Cliente ocasional".
- **Consejos del día:** hasta 5 prioridades ordenadas por impacto en dinero.
- Los números salen del sistema, no del modelo de lenguaje. Las señales de auditoría también viajan al motor externo (dentro de `metrics`, porque el servidor descarta claves desconocidas).
- Las ventas preparadas por el asistente ya no se recortan al stock (quedan por entregar).
- Prueba funcional nueva: `tests/test_ai_secretaria.js` (ejecuta la lógica real con datos de ejemplo).

## 11.0.3
- **Vender sin stock.** El catálogo y la confirmación ya no se topan con el stock: se sigue vendiendo y aparece en rojo "Stock: N · faltan X". El servidor descuenta lo que haya y guarda lo que falta como **por entregar** (`backorders`). El stock nunca queda negativo.
- **Por entregar:** aviso rojo en Vender con las unidades pendientes; pantalla con lo que falta por producto y cliente, y botón "Entregar ahora" que descuenta el stock disponible cuando produces.
- **Editar la misma venta** (mismo id y mismo número de recibo): cambia productos y cantidades en la confirmación, se devuelve y vuelve a descontar el stock, se recalcula el cobro conservando lo ya cobrado. La venta queda marcada *editada* (en Últimas y en el recibo, con el total anterior).
- El recibo muestra "VENTA EDITADA" y la lista "POR ENTREGAR".
- Base de datos (aplicada): `edit_sale_atomic`, `register_sale_atomic` sin rechazo por stock, `void_sale_atomic` con devolución neta de stock. Autopruebas en `supabase/tests/`.
- Limitación: ventas ligadas a un punto de stock (vendedores vinculados) siguen con las reglas anteriores.

## 11.0.2
- **Vender más simple:** la barra de herramientas pasó de 5 a 3 botones (Últimas, Por cobrar, Catálogo). Clientes y Cotizar siguen en el menú "Más".
- **Últimas ventas** con pestañas Hoy / Últimos 7 días y totales de vendido y por cobrar. Tocar una venta: Ver recibo, Cambiar lo cobrado, Corregir o Anular.
- **Cambiar lo cobrado (dejar saldo después):** función `adjust_sale_payment_atomic` (aplicada y probada). Marca una venta ya hecha como parcial o al fío; aparece en Por cobrar.
- **QR sin bloqueo:** ya no exige imagen de QR si confirmas el ingreso a mano, y hay un botón "Aún no me llega" que deja la venta como saldo por cobrar.
- El asistente de IA responde "últimas ventas".

## 11.0.1
- **Anular y corregir ventas.** En Vender → "Últimas": tocar una venta ofrece Ver recibo, Corregir (anula y recarga los productos en la confirmación para cambiar cantidades y volver a cobrar) y Anular. Función `void_sale_atomic` (aplicada): devuelve exactamente el stock descontado, exige motivo, bloquea si hay pagos de cobranza, deja auditoría y no borra la venta. Las ventas anuladas no cuentan en totales.
- Autoprueba en la base: `supabase/tests/autoprueba_ventas.sql` (se deshace sola).
- **Saneamiento de datos:** eliminada la importación de un cliente real (archivo, consultas, documentos, textos de ejemplo) y sus registros en la base.

## 11.0.0
**Venta en mercado**
- La confirmación de venta permite subir, bajar o quitar productos sin volver al catálogo.
- Cobro con atajos "Todo / Mitad / Nada · al fío" y aviso de cuánto queda debiendo.
- El nombre del cliente es opcional si paga todo (se registra como "Cliente ocasional") y obligatorio si queda saldo.
- Botón "Últimas" en Vender: últimas 25 ventas con acceso directo al recibo.

**Limpieza**
- Versión única: `tools/bump-version.mjs`. Se unificó la versión de la configuración de Supabase.
- Eliminadas definiciones duplicadas en `clients.js` (`renderClients`, `openClientForm`, `findOrCreateClientQuick`).
- Documentos antiguos movidos a `docs/historico/`.
- Pruebas: una sola orden (`tests/run-all.sh`), se retiraron las atadas a versiones 8.x y la que auditaba un workflow inexistente.
- CI en cada push y pull request ejecutando todas las pruebas.

**Base de datos (APLICADA el 2026-12-12)**
- `supabase/migrations/20261212_v1100_ventas_pago_parcial_credito_qr.sql`: la función `register_sale_atomic` de producción rechaza todo lo que no sea contado y pagado; esta versión acepta pago parcial, crédito y QR, con el saldo calculado en el servidor. Reversión en `supabase/rollback/`.

**Errores corregidos tras comparar el código con la base real**
- El ajuste de inventario y precios del representante llamaba a una función que no existe (`update_representative_inventory`). Ahora usa `adjust_representative_stock` + `representative_product_preferences`.
- Eliminado `updateCloudPurchaseOrderStatus` (llamaba a `admin_set_order_status`, inexistente, y nadie la usaba).
- Mensajes claros cuando la base rechaza un cobro parcial o encuentra la función de stock duplicada.
- Migración `20261212_v1100_quitar_funcion_stock_duplicada.sql` (aplicada): hay dos versiones de `adjust_representative_stock`; la antigua es ambigua y no revisa rol ni estado de cuenta.

**Seguridad**
- Contraseña mínima de 8 caracteres (antes 6).

## 11.1.0 — candidata (18/12/2026)

Consolidación de archivos activos, actualización PWA aislada por versión, corrección de selección de ventas en IA, contrato validado y proveedor configurable con conteos de servidor. Ver `docs/INFORME_V11.1.0.md` antes de publicar.

## 12.0.0 — candidata Intelligent Agent
- API central, solicitudes web, buzón WhatsApp, propuesta y cambio de precio autorizado, diagnóstico inicial. Ver docs/IMPLEMENTACION_V12.md.

## 12.4.0 — Candidata
- Supervisor tecnológico local, registro acotado de errores y navegación, recomendaciones y exportación.
- Auditoría estática de recursos y flujo de CI ampliado con Chromium aislado.
- Conservación de V12.3 comercial y de todos los conectores, sin activar servicios ni producción.

## 13.2.1 — Candidata consolidada
- Recuperación de configuración, contratos y automatizaciones.
- Regresión actualizada, conflicto de stock concurrente tratado por servidor.
- Verificación de infraestructura en lectura. Publicación bloqueada hasta validar SQL, respaldo y Android.

## 13.2.2 — Intelligent Agent Optimization (candidata)
- Motor propio ampliado: más frases de voz/texto, precio por producto, panorama y consultas combinadas verificables.
- Borradores de precio/stock firmados en el servidor, vinculados al actor y valores exactos; revisión de stock físico, comprometido y disponible.
- Gemini opcional como clasificador de consultas de lectura sin datos de clientes, con límite diario probado en PostgreSQL y fallback local. Sin activación ni facturación.
- Pruebas específicas de navegador móvil y preparación de configuración de publicación. Push conservado en pausa. Sin publicación ni despliegue Edge.
