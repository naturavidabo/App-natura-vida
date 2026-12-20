# Natura Vida 11.1.0 — candidata para pruebas, 18/12/2026

Base: App-natura-vida-v11.0.4.zip. Sin cambios en producción ni publicación en GitHub. Se mantiene el historial SQL: eliminar migraciones existentes no equivale a sanear el esquema y puede romper su trazabilidad.

## Cambios
- CSS unificado en `css/natura.css` en el mismo orden de las capas activas; retiradas hojas anteriores y la hoja V9 no utilizada. Módulos JS renombrados por función, referencias y pruebas actualizadas. Las funciones y claves internas históricas se conservan por compatibilidad; no se declara una reescritura total del código.
- PWA: caché de release exacta, instalación conjunta de módulos principales y diferidos, espera de activación y protección contra mezcla de recursos versionados. No borrar datos de sesión por la actualización.
- Asistente: evita seleccionar una venta ajena si no reconoce el cliente solicitado, exige identificar la venta o solicitar explícitamente la última; modo análisis no propone escrituras; información de sincronización y advertencias sobre datos sin verificar. La lógica local continúa disponible cuando el proveedor externo falla. El usuario conserva aprobación de operaciones.
- Edge Function: exige administrador central activo, valida JSON y contrato de salida, limita tiempos y añade cuatro conteos de lectura sujetos a RLS (productos activos, productos activos con stock <=5, clientes, registros de ventas incluyendo anuladas). No confundir conteos con ingresos. Un error de lectura se representa por null. No hay SQL arbitrario ni escritura autónoma por el modelo.
- Selección de proveedor por variables de servidor: `AI_PROVIDER=gemini` (predeterminado), `openai` o `anthropic`. `AI_MODEL` selecciona el modelo; también se admiten `GEMINI_MODEL`, `OPENAI_MODEL`, `ANTHROPIC_MODEL`. Clave correspondiente `GEMINI_API_KEY`, `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`. Los modelos alternativos deben configurarse explícitamente. No hay cambio de proveedor automático ni claves en el navegador. Los proveedores reciben el resumen, pregunta, historial acotado y conteos; el texto libre puede contener información personal. Evaluar privacidad, costo y disponibilidad antes de activarlos.

## Supabase real — inspección de solo lectura
Proyecto ptdvawqjvlsqqynqdxdy activo y saludable. Cinco perfiles activos. Migraciones v1100 a v1103 observadas en historial remoto. Edge nv-ai-assistant versión 9 activa y verify_jwt=true. La Edge Function de esta candidata aún no se despliega.
- 56 advertencias de SECURITY DEFINER ejecutables por authenticated; no son por sí mismas prueba de vulnerabilidad. Revisar autorización interna, parámetros, roles y search_path antes de cambiar permisos. Se verificó que 7 RPC críticos de ventas/cobranza/IA no son ejecutables por anon.
- 3 tablas con RLS sin políticas: NaturaVida tabla, document_sequences, sync_events. Verificar propósito; no habilitar acceso público indiscriminado.
- Protección contra contraseñas filtradas desactivada. Revisar disponibilidad según plan.
- Issue histórico: https://github.com/naturavidabo/App-natura-vida/issues/16
- Remediación: https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable
- RLS: https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy
- Auth: https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection

## Verificación y límites
34 suites automatizadas pasan, y comprobación de sintaxis de JS. Las nuevas pruebas usan simulación del service worker y del contrato IA/OpenAI/conteos. No se han ejecutado pruebas de navegador Android/PWA real, llamadas reales a proveedores alternativos, pruebas de Deno/Supabase Edge desplegada, pruebas de permisos por cada rol ni pruebas transaccionales con una base aislada. La IA no tiene acceso arbitrario a todas las tablas, no ejecuta escrituras autónomas ni opera 24/7 fuera de la aplicación. Se conserva historial local existente; no se implementa una memoria conversacional remota nueva. Los identificadores internos con versiones y la deuda de lógica superpuesta requieren una etapa posterior de refactor con pruebas de regresión. No se ha corregido el esquema remoto; no aplicar revocaciones masivas.

## Secuencia segura antes de publicar
1. Conservar ZIP original, copia de esquema/datos y registrar versión desplegada. Crear proyecto Supabase de pruebas separado, reproducir esquema y permisos con datos ficticios. La configuración incluida corresponde todavía a producción; **no abrir ni probar operaciones con ella**. Antes de servir la candidata, cambiar URL y clave publishable en js/supabase-config.js para el proyecto de pruebas; nunca utilizar service_role en el navegador.
2. Desplegar únicamente la Edge Function en ese proyecto de pruebas y configurar secretos del proveedor. Probar salud, autorización de administrador activo frente a vendedor/no autenticado, cuota, respuesta válida, errores, caída de proveedor y conteos. Confirmar que no se comparten datos reales con terceros en las pruebas.
3. Probar en Android con actualización desde la versión original, varias pestañas, carrito abierto, red intermitente, instalación offline y regreso en línea; comprobar módulos diferidos y que no se mezclen releases.
4. Pruebas de regresión con ventas sin stock, pagos parciales/QR/crédito, anulación, edición, cobros, inventario y reintentos. Verificar datos con dos usuarios y roles distintos. Revisar RLS/RPC uno a uno en pruebas.
5. Solo tras validar: rama/PR de GitHub, CI, revisión de cambios y respaldo; coordinar publicación del frontend y Edge. No borrar migraciones ni vaciar tablas. Si falla, volver a la versión anterior del frontend y de la Edge Function; no revertir operaciones comerciales válidas.
