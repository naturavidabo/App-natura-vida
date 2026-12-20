# Recepción de stock para representantes: candidata técnica, no autorizada para producción

No es una migración automática. El entorno web privado actual no tiene el esquema completo de pedidos de representantes. Ejecutar solo en una copia aislada equivalente a producción y con actores de prueba; nunca en el proyecto real desde esta carpeta.

- `schema.sql`: registro protegido de recepción para pedidos nuevos, despacho por administrador, recepción solo del destinatario activo, diferencias de conteo con aprobación y validación de que el stock no cambió. Inhabilita la escritura directa antigua.
- `payment.sql`: reemplazo candidato de la confirmación vigente. El pago sigue reservando stock central y emite recibo de pago, sin acreditarlo al destinatario. Los pagos anteriores permanecen intactos y no se importan como recepciones nuevas.
- `smoke.mjs`: fixture PostgreSQL aislado con PGlite. Ejecutar con `node supabase/preflight/representative-receipt/smoke.mjs` si la dependencia está disponible, o definir `NV_PGLITE_MODULE` con su módulo local. No usa datos operativos.

Falta integrar pantallas de despacho, recepción y aprobación, y sustituir el editor antiguo de stock (los precios propios son un permiso separado). Probar con dos representantes de prueba, ambas fuentes de pedido, cancelación y reversión, diferencias de entrega y pedidos antiguos usando un clon completo del esquema. Necesita conciliación / política de cancelación para la reserva central, respaldo y rollback que no vuelva a acreditar pedidos protegidos. No habilitar hasta comprobar ambas interfaces y el aislamiento por propietario.
