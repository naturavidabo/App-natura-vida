# Natura Vida 13.1 · candidata de verificación

Esta rama no es una publicación comercial. La copia privada utiliza un proyecto Supabase separado y no se habilitan servicios externos, cobros reales ni seguimiento del equipo.

## Pruebas
- Ejecutar `bash tests/run-all.sh`, la prueba del navegador con `tests/browser_local_fixture.py`, y la tienda simulada con `tests/browser_store_fixture.py`.
- Probar pedido mayorista: guardar y compartir sin descontar, volver a abrir con la misma ficha de cliente, editar cantidades, y confirmar entrega y pago completo. Verificar faltantes, números con +591, permisos y reintentos.
- En el pedido cerrado, abrir y compartir el PDF sin modificar el recibo. Una unidad adicional se registra como nueva venta. Las devoluciones no están habilitadas en este flujo: no anular ni editar a escondidas.
- Abrir la copia privada en Android: probar permiso de GPS, mapa, guardar una referencia y seleccionar una app para compartir un PDF. No usar datos de clientes reales.

## Puerta para producción
1. Preparar migraciones con identificadores únicos sobre una copia equivalente de la base viva. No ejecutar todo el historial por lote ni los scripts de pruebas. La base de pruebas usa los preflight de agente, comercio, estabilidad, mayorista y cliente vinculado; el orden mayorista es `nvwh_wholesale.sql` antes de `nvwh_linked_client.sql`.
2. Configurar explícitamente los valores reales de la app y tienda, sin claves privadas en el frontend. Conservar el asistente y su configuración actuales. No promover placeholders ni cambiar los servicios de WhatsApp, tienda o pagos sin validación independiente.
3. Verificar actualización limpia y desde una PWA instalada. Las URLs versionadas de los scripts deben usar exactamente el número aceptado por el service worker.
4. Tener respaldo y reversión verificados, antes de promover la app. Revertir la interfaz sin borrar pedidos, datos ni documentos. Conservar numeración y perfil existentes en producción. La candidata se mantiene en rama independiente hasta cerrar estas comprobaciones.
