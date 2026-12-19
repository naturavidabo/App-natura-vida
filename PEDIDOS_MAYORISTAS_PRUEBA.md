# Pedido mayorista — validación en pruebas

Flujo disponible para el administrador central en la candidata: crear y guardar sin afectar stock, reabrir y corregir cantidades, cancelar, o confirmar entrega y pago completo. La venta unitaria conserva su recorrido. El faltante «Stock −N» se muestra solo en el flujo interno. Un pedido confirmado vuelve a descontar stock únicamente si hay unidades suficientes y genera su recibo en el flujo de venta existente.

La base de prueba necesita también `next_document_number_v7`, ya existente en la versión de producción. Este cambio no se aplica automáticamente en producción. Probar la revisión del esquema y los recorridos antes de promover.
