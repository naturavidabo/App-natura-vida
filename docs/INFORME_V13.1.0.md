# Natura Vida V13.1.0 — estabilidad, optimización y seguridad (candidata)

Base única: V13.0.0. No se accedió ni escribió en producción, GitHub, Meta ni proveedores de IA. Se conservan los módulos y adaptadores anteriores, con los motores externos en pausa. No se activó facturación. El proyecto sigue apuntando a marcadores de configuración de pruebas.

## Correcciones efectuadas

| Riesgo identificado | Corrección | Verificación |
|---|---|---|
| `register_sale_atomic` devolvía una venta por ID antes de validar su propietario | SQL candidato `supabase/preflight/v131_stability.sql`: comprueba propietario, serializa intentos del mismo ID con bloqueo transaccional, mantiene stock, saldo, recibo e historial existentes. La recuperación JS también verifica dueño, ID y continuidad de sesión. | Pruebas JS con transporte ficticio e inspección del SQL; PostgreSQL pendiente. |
| Un importe cobrado inválido podía interpretarse como cobro total | SQL candidato rechaza `amountPaid` explícito inválido; conserva valor predeterminado sólo si se omite. | Inspección SQL; fixture preparado. |
| PWA interceptaba navegación a tienda y podía mostrar administrador | Alcance de navegación limitado a raíz/index de la app; la tienda y sus archivos tienen flujo separado. | Prueba de handler del service worker en Node; no PWA instalada real. |
| Imágenes privadas o con token podían permanecer en caché compartida | Nueva caché de imágenes públicas; sólo arte local o bucket público de productos sin query ni autorización; evita almacenar respuestas privadas/no-store o redirigidas. Elimina cachés de imágenes antiguas al activar la candidata. | Prueba de clasificación en Node; comprobar instalación/actualización real. |
| Atributos HTML de fotos podían interpolar texto sin escape | Escape de atributos de imágenes en varios módulos (inventario, ventas, clientes, perfil, ajustes, etc., según coincidencias). No constituye auditoría completa de XSS. | Regresión y sintaxis. |
| Control administrativo divergente entre RPC y Edge Function | Exige simultáneamente rol `administrador`, `commercial_role=central_admin` y estado `activo` en router y SQL de comandos; cambios de bandeja y envío WhatsApp respetan flag de escritura. | Handler real con DB ficticia y prueba de rol inconsistente. |
| Cuerpo HTTP sin límite efectivo antes de leerlo | Lectura acotada a 100000 bytes, rechaza 413. | Prueba de tamaño declarado y tamaño real. |
| Cotizaciones con stock nulo/no numérico o precio infinito | Validación numérica del catálogo/orden, redondeo en centavos, límites y teléfono con al menos siete dígitos. | Pruebas Node. |
| Seguimiento mostraba venta registrada incluso después de anularla | Consulta el estado real de venta para pedidos vendidos y devuelve sólo estado, total y fecha; etiqueta web de venta anulada. | Código y regresión de seguimiento; confirmar con datos SQL reales. |
| Consultas de radar y bandeja sin índices específicos de la nueva estructura | Tres índices candidatos sobre canal/estado/fecha, eventos y auditoría. | Inspección; medir EXPLAIN ANALYZE antes/después en staging. No se afirma mejora de latencia medida. |

## Pruebas ejecutadas en esta sesión
`bash tests/run-all.sh`: 41 scripts OK, incluyendo regresión histórica y nueva prueba de estabilidad. El runner comprueba sintaxis de `js/*.js`. `python tools/technical-audit.py`: 98 referencias, cero incidencias. `python tests/browser_local_fixture.py` y `python tests/browser_store_fixture.py`: módulos en Chromium con datos ficticios y adaptadores simulados; no prueba Android físico ni Supabase real. Resultados adjuntos en RESULTADOS_V13.1.0.txt. No se ejecutó CI remota. No se instaló PostgreSQL ni Deno; el handler Edge se ejecuta como JS con DB ficticia, no como función desplegada. El fixture SQL nuevo está preparado, no ejecutado.

## Bloqueos previos a publicación
1. Crear una base de staging aislada que reproduzca el esquema vigente (sin datos de clientes reales). Comparar la definición vigente de `register_sale_atomic` y contratos de RPC, especialmente `nv801_register_linked_sale_atomic`, con la candidata antes de aplicar el SQL. Si difieren, adaptar sin perder cambios vigentes. El SQL V13.1 está en preflight, no en migraciones automáticas. Ejecutar esquema candidato V12, V12.3 y V13.1 sólo en staging, en ese orden y sobre base compatible.
2. Ejecutar en clúster descartable `psql -d nv12_fixture_local -f supabase/tests/v131_fixture_sales.sql` (la base debe ser nueva y el nombre debe comenzar nv12_fixture_). Además probar dos transacciones concurrentes, rollback inducido, permisos reales de todos los roles, venta vinculada, backorders, edición, anulación, cobro parcial, QR manual y recibo. El fixture no reemplaza pruebas de paridad con Supabase real.
3. Ejecutar `supabase/rls_audit_readonly_v102.sql` y asesores en staging. La auditoría previa informó 56 funciones SECURITY DEFINER ejecutables por autenticados, 3 tablas RLS sin políticas y protección de contraseñas filtradas desactivada; son advertencias históricas, no recuento verificado en esta sesión. Revisar cada contrato; no revocar funciones legítimas indiscriminadamente. Verificar autorización de `nv801_register_linked_sale_atomic` y RPC financieras, almacenamiento, sesión, rate limiting y protección de datos.
4. Validar instalación y actualización PWA real en dos dispositivos, incluido Android físico y reinicio tras una interrupción. Verificar que tienda abre separadamente y que no se mezclan versiones. Hacer prueba de carga y latencia; revisar límites y retención de la tabla de cuotas; no se ha realizado benchmark.
5. Validar despliegue de tienda, Meta y Pepe de forma aislada y con autorización explícita. No activar OpenAI/Claude/Gemini ni nuevos gastos. No publicar datos personales, secretos ni respaldos. Usar repositorio y rama de pruebas; no copiar esta candidata a main hasta aprobar todo lo anterior.

Referencias oficiales consultadas: https://supabase.com/docs/guides/database/functions ; https://supabase.com/docs/guides/database/postgres/row-level-security ; https://supabase.com/docs/guides/api/securing-your-api ; https://supabase.com/changelog.md

**Conclusión:** endurecimiento local parcial y regresión aprobada; no certificación integral de seguridad ni autorización de publicación. Las integraciones existentes permanecen en código.
