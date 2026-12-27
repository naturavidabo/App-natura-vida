# Pepe Core · V13.5.0 (candidato, no desplegado)

## Decisión de arquitectura
El motor administrativo existente conserva sus operaciones y sus controles. El piloto regional es una superficie separada, de solo lectura, con una lista cerrada de capacidades; no usa el endpoint administrativo, el saldo central, credenciales de servicio, Gemini, escrituras, ni historial persistente. La interfaz no es una barrera de seguridad: cada petición verifica JWT, perfil actual, rol y lista privada de usuarios; todas las consultas usan el JWT del usuario y un filtro explícito de propiedad además de RLS. No se delegan privilegios de equipo aunque el rol regional tenga otros permisos en la app.

| Capacidad inicial | Fuente | Alcance |
| --- | --- | --- |
| own_stock | representative_stock + catálogo de IDs propios | Unidades registradas en stock propio, productos activos; no equivale al saldo central ni certifica compromisos |
| own_sales_today | sales | Ventas propias por vendedor, día de Bolivia; omite anuladas/eliminadas; no equivale a cobros |
| own_client_count | clients | Conteo de fichas activas propias; sin nombres ni teléfonos |

Toda lectura falla cerrada si falta una página, hay una fila ajena, una cantidad inválida, un producto sin catálogo verificable o se revoca el perfil. El piloto rechaza instrucciones de escritura y parámetros extra; los resultados no se guardan localmente. Las funciones centrales de Gemini requieren un UUID de propietario explícito en el servidor, además del perfil central vigente y controles preexistentes; el motor externo antiguo sigue en pausa. No se agrega una política RLS ni se amplía ningún permiso de base de datos.

## Configuración de salida (no aplicar hasta aprobar el piloto)
- Config de cliente: pepePilotEnabled=false. La bandera no permite el acceso por sí sola.
- Servidor: NV_PEPE_PILOT_ENABLED=false o ausente; NV_PEPE_PILOT_USER_IDS (UUIDs confirmados de representantes regionales avanzados), NV_PEPE_PILOT_ALLOWED_ORIGINS (origen de prueba explícito).
- NV_PEPE_GEMINI_OWNER_ID: UUID autenticado y verificado de la cuenta del propietario. Nunca inferirlo ni publicar su valor. Si falta, Gemini queda en pausa aunque los demás flags estén activos.
- Desplegar y verificar primero en un proyecto de prueba aislado, con dos cuentas distintas, una autorizada y otra denegada. Probar también otra cuenta central y una bloqueada.
- Antes de promover: acreditar RLS real, comprobar roles, filtro por propietario y revocación, pruebas de Android y POS, privacidad, latencia y ausencia de escrituras. Probar que Gemini no llama al proveedor para ninguna cuenta salvo la autorizada. Los tests de esta rama son simulados; no acreditan RLS real.
- No activar ninguna cuenta mediante el cliente; habilitación final mediante lista privada del servidor y autorización del propietario. Reversión: apagar el flag de servidor y cliente.

## Plan de ampliación
Cada área tiene registro de capacidades, fuentes, permisos, argumentos, resultado, riesgo, confirmación, pruebas y manejo de errores. No implementar funciones críticas como SQL libre ni inferir permisos. Inventario 13.6: catálogo, variantes, stock físico y comprometido, movimientos, transferencias, ajustes, costos, precios, rentabilidad, reposición, custodia e historial. Ventas 13.7; clientes/cotizaciones 13.8; pedidos 13.9; finanzas 14.0; producción 14.1; gestión regional 14.2; distribución 14.3; territorio 14.4; personal 14.5; estadísticas 14.6; administración/documentos/auditoría 14.7; canales 14.8; coordinación integral 15.0. La autorización de cada acción se deriva del perfil y los permisos vigentes del servidor.

Pruebas: node tests/test_pepe_pilot_v135.mjs y node tests/test_verified_business_edge.mjs; ejecutar CI completa antes de fusionar. Ninguna migración, secreto, dato real o despliegue de producción forma parte de esta rama.
