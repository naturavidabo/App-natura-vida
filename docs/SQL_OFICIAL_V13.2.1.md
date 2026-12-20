# Natura Vida V13.2.1 — informe de ejecución SQL

**Proyecto oficial:** `ptdvawqjvlsqqynqdxdy`. **Fecha local:** 19 de diciembre de 2026 (marcas UTC del catálogo: 20 de diciembre). **Estado:** núcleo SQL instalado y comprobado; publicación de aplicación y servicios externos pendiente.

## Historial canónico de migraciones

Se verificó la tabla de historial de migraciones. Las tres primeras se instalaron en la intervención anterior; las cinco siguientes en esta intervención. Las huellas MD5 son las devueltas por la base para `array_to_string(statements,E'\n')`; identifican el SQL registrado, no los datos de negocio.

| Versión UTC | Nombre | MD5 registrado |
|---|---|---|
| 20261220022001 | nv1321_inventory_balance_readonly | 4fd43abcd8683e0f07c9547956670b42 |
| 20261220022106 | nv1321_agent_foundation_private | 9cdde0b1000b4d946a8d550cf6e9d571 |
| 20261220022206 | nv1321_agent_command_rpcs | 77ce214ef07d871c7031c1ba963a272f |
| 20261220023710 | nv1321_channel_orders | dea4b68a937add9236a86d6093ffbb27 |
| 20261220023737 | nv1321_wholesale_and_delivery | 67aaf45d1e356506c631d6a225157df3 |
| 20261220023826 | nv1321_linked_sale_guards | ec0574f19aa4376b3eafdee271fb05c0 |
| 20261220023947 | nv1321_sale_owner_and_retry_guard | c40bfb6c7c34b34fa308bed945838570 |
| 20261220024139 | nv1321_push_dormant_and_test_reservation | 748596478d54567a1850a07de81c2417 |

No volver a aplicar los SQL históricos/candidatos del ZIP. El registro de Supabase es la fuente canónica de los SQL que realmente se ejecutaron. Para exportarlos sin cambiar la base:

```sql
select version, name,
       array_to_string(statements, E'\n') as sql,
       md5(array_to_string(statements, E'\n')) as md5
from supabase_migrations.schema_migrations
where name like 'nv1321_%'
order by version;
```

Conservar los resultados en el repositorio de forma versionada al preparar la publicación. No ejecutar un `db push` indiscriminado. La aplicación ZIP V13.2.1 no fue modificada en esta intervención; sus archivos de preflight son históricos y no sustituyen al historial anterior.

## Cambios principales de esta intervención

- `nv123_orders` y `nv123_transition`: cotización, revisión, confirmación y cancelación. Se añadieron validaciones de revisión, valores finitos de stock/precio y cantidades.
- `nvwh_orders`, enlace con clientes y funciones de preparación/cancelación: validación por propietario y rol central, control de reintento y de concurrencia al crear. La consulta de entregas filtra por propietario de forma explícita.
- Disparadores de enlace transaccional de ventas de canal y mayoristas: verifican productos, precio, cliente y movimiento real de stock antes de dar por vendido/entregado el pedido. La protección de venta de canal ahora permite ajustar el cobro válido sin alterar los demás campos. La entrega mayorista totalmente pagada conserva el recibo protegido; su reversión requiere un flujo específico.
- `register_sale_atomic` y `nv801_register_linked_sale_atomic`: parche puntual de propiedad del identificador y bloqueo consultivo transaccional compartido por identificador de venta, para evitar recuperar ventas ajenas y duplicar ventas en reintentos. Las definiciones originales y sus huellas se conservaron en `nv1321_private.rollback_sale_functions`, con acceso revocado a roles de aplicación. Esto no es un respaldo completo de la base.
- Notificaciones push: tablas de dispositivos y cola, configuración privada y RPC de reserva de prueba con límite de 60 segundos por usuario. Sin origen configurado, URL de despacho, clave VAPID, disparador de mensajes, extensiones de red/cron ni tarea programada instalados por esta intervención. No se envió ninguna notificación.

## Evidencias de ejecución real

Se usaron productos, ventas, pedidos y dispositivos ficticios en subtransacciones de PostgreSQL, revertidas mediante una excepción controlada. No se hicieron compras ni cobros reales. Resultados del servidor:

1. `PASS: price, stock, replay, conflict, commercial sale, payment, immutable total, wholesale preparation and delivery, cancellation, rollback`.
2. `PASS: ordinary sale, own retry, one stock movement, other profile denied on both sale RPCs, rollback`.
3. `PASS: push dormant, own device, other account denied, cooldown, rollback; no notification sent`.
4. `PASS: authenticated role, own order visible, foreign order hidden, private command denied, delivery snapshot, rollback`.

La consulta posterior confirmó cinco productos activos, cero productos/ventas de prueba, cero filas en las nuevas bandejas, pedidos y colas de prueba; las ocho nuevas tablas públicas tienen RLS. Las 19 funciones nuevas examinadas deniegan ejecución anónima. Las operaciones privilegiadas del asistente son de servidor; los RPC de pedidos mayoristas e inventario/entregas tienen controles de administrador y propietario. La regresión local del ZIP original pasó nuevamente 51/51 scripts.

## Pendientes que impiden certificar publicación completa

- No se ha verificado un respaldo integral recuperable (datos, esquema, Auth y Storage). Hay respaldo de las dos definiciones de funciones modificadas, no de toda la base.
- `nv-agent` y `nv-push` no están desplegados. Las funciones activas observadas son `nv-ai-assistant` y `nv-read-assistant` con JWT habilitado. Hay que desplegar el código exacto y verificar sus dependencias, orígenes y flags de entorno. El conector disponible no ofrece gestión de secretos de Edge Functions. No habilitar proveedores de pago, WhatsApp o tienda pública sin configuración y autorización.
- Activar push solo tras definir origen y URL aprobados y probar el flujo de suscripción en Android; preparar por separado el disparador de mensajes y scheduler, sin correr el SQL antiguo que intenta crear objetos ya instalados.
- El asesor de seguridad muestra 59 advertencias de funciones SECURITY DEFINER ejecutables por authenticated y una de protección frente a contraseñas filtradas; no equivalen por sí solas a vulnerabilidades confirmadas. Diez tablas con RLS sin política, siete de ellas nuevas con acceso directo deliberadamente revocado. No revocar funciones antiguas masivamente sin verificar sus consumidores.
- No se hizo prueba de carreras de múltiples conexiones ni carga sostenida; las pruebas transaccionales fueron secuenciales. No se probó el nuevo frontend contra el servidor real ni Android físico. La configuración del ZIP sigue deshabilitada y no debe sustituir la oficial a ciegas.
- GitHub y la aplicación publicada no fueron modificados. No se creó infraestructura de pago ni se habilitaron servicios externos.
