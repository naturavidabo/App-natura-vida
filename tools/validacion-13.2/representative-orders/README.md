# Pruebas aisladas de pedidos de representantes
fixture-schema.sql recompone las columnas, restricciones, disparadores, políticas y otorgamientos de lectura del esquema oficial de profiles, products y purchase_orders obtenidos en modo solo lectura. Incluye funciones oficiales de precio, descuento, ámbito y numeración, y saldo del candidato privado. Las identidades de autenticación, ventas y tablas auxiliares se simulan localmente: no se exportaron cuentas ni registros reales.
- check-parity.mjs: datos sintéticos contra Postgres aislado. Valida precio con descuento, stock comprometido, traspaso de contexto, comprobante ausente, permisos de la bandeja y registro único.
- check_touch.py: Chromium móvil simulado ejecuta el orders.js de la app; la primera respuesta se pierde después de guardar en Postgres, se cierra el borrador y se reabre. Usa la misma solicitud, muestra un solo pedido como Creado por vos, no suma stock ni registra pago.
- Configurar NV_PGLITE_MODULE y NV_CHROMIUM con dependencias de pruebas. El flujo requiere mantener deshabilitada la bandera en la copia compartida hasta una prueba con login real de roles de prueba. No autoriza pago, despacho, devolución ni publicación automática.

- preflight-readonly.sql: comprueba presencia del esquema, políticas y permisos de la función antes de una prueba por rol. Debe dar ready_for_role_smoke_test=true antes de intentar cualquier orden. No basta para activar la bandera sin comprobar las sesiones aisladas.

Los archivos SQL de esta carpeta se trasladaron a `supabase/tests/validacion-13.2/representative-orders/`; no son migraciones autorizadas.
