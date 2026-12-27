# Pepe V13.6.1 · Consolidación de inventario (candidata)
Sobre V13.6.0, sin publicar, sin migraciones ni cambio de flags. No avanzar a V13.7 hasta verificar permisos, operaciones e integración.

## Capacidades adicionales
- Stock comprometido: la función oficial service-only nv131_stock_balance devuelve físico, comprometido y validez en una lectura por producto. Se llama exclusivamente desde la ruta admin ya autenticada, limitada a 20 IDs, validación de respuesta, revalidación del perfil y control de cuota existente. El total de un grupo no es una transacción simultánea: cada fila tiene su propia lectura. No se cambia EXECUTE ni RLS.
- Salidas, ajuste absoluto y traslado central a un punto: interpretación determinista, vista previa para una sola presentación, validación de comprometido, cantidad y destino activo exacto. **No se escriben**: nv12_apply_command exige incremento positivo, su bitácora lo registra como ingreso, y no debe reutilizarse para salidas o transferencias. Se mantienen los cambios de precio y aumentos ya autorizados de versiones anteriores. Para automatizar estas tres operaciones falta RPC específica transaccional, idempotencia, auditoría de motivo y prueba de concurrencia en entorno de ensayo. No inferir transferencias a representantes como ventas.
- Lotes: últimos 20 registros de producción de presentaciones activas; cantidad producida, no saldo de lote. Puntos: saldos registrados por punto visible, sin sumar a otras fuentes. Materias primas: unidades nativas, aviso de mínimo por insumo sin sumar kg y litros. Historial: bitácora v7 y central app_records separadas, sin doble suma.
- Reposición orientativa: últimas 30 jornadas móviles de registros de ventas comerciales identificables por productId/qty, excluye transferencias y anuladas; compara demanda general de negocio con saldo central. No atribuye ventas históricas sin titular al almacén central ni estima producción planificada. No es una orden.
- Contexto de lectura: última respuesta de inventario verificada en la misma identidad, proyecto e hilo, máximo 5 minutos; vuelve a consultar, no reutiliza cifras ni ejecuta instrucciones. Si no hay contexto, pregunta qué producto.
- Dictado: normaliza medidas habladas como quinientos mililitros; piloto reutiliza el controlador de voz actual con indicador visible, cancelación al navegar y sin diálogos propios. El navegador conserva su permiso nativo obligatorio.
- Verificación de solo lectura de producción: la función existente de balance devolvió estructura válida para las 5 presentaciones activas al momento de la revisión. No se ejecutó ningún cambio comercial. Esto no acredita el nuevo endpoint bajo JWT real.

## Criterios pendientes antes de cerrar el área
1. Pruebas integrales con dos cuentas piloto distintas y propietario verificado; proyecto de prueba está inactivo a la fecha de revisión. No activar sin autorización; no probar escrituras sobre producción.
2. Implementar escritor transaccional específico para salidas/ajustes/traslado y validar reversión, concurrencia, motivo, bitácora y permisos de cada origen/destino. No ampliar permisos existentes como atajo.
3. Validar casos de stock comprometido, retornos, puntos, lotes e insumos con fixtures de prueba; en producción no se encontraron registros de puntos o lotes en la metadata de estados/unidades.
4. Verificar micrófono en el Redmi/Android y SUNMI real, incluyendo permiso del navegador, silencio, cancelación y transcripción. No afirmar prueba de hardware a partir de Chromium.
5. Solo tras aprobación: promoción de V13.5 y V13.6 en orden, Edge Functions, comprobación de rol y activación individual del piloto. Gemini exclusivo de propietario según configuración del servidor.

Pruebas: tests/test_pepe_inventory_v1361.mjs, test_pepe_inventory_v136.js, test_pepe_inventory_read_v1342.js y test_pepe_pilot_v135.mjs. CI general y validación de interfaz aislada.
