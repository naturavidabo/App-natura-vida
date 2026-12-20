# Natura Vida V13.0.0 — Intelligent Ecosystem, candidata

## Alcance y uso
Base exclusiva: Natura Vida V12.4.0 candidata. En una sesión administrativa activa: Gestión → Natura Inteligente → Abrir equipo inteligente. El director presenta prioridades detectadas y cada especialista opera sobre una instantánea común. Actualizar información consulta el endpoint administrativo existente `nv-agent/admin`, acción `workspace`, sin nuevos endpoints, funciones SQL ni cambios de permisos. Las acciones operativas abren los flujos autorizados ya existentes; las confirmaciones, RPC, cobros y comprobantes no se sustituyen.

- Director: prioriza valores inválidos, revisión de cobros, reposición, solicitudes web, conversaciones, eventos y conectores. No oculta alertas activas por marcas de revisión.
- Inventario: conteos del catálogo consultado, valores inválidos y stock bajo; abre radar o asistente de precio/stock.
- Auditor financiero: cuenta importes anómalos y ausencia de importe cobrado explícito sobre la copia local de ventas, tras consulta de servidor. No calcula deuda ni concilia registros; no infiere cobros. Abre historial o cuentas por cobrar.
- Analista comercial: conteos de solicitudes y operaciones de asistente, no ventas ni ingresos. Abre análisis y estadísticas existentes.
- Asistente comercial: pendientes web/WhatsApp y acceso a cotizaciones y venta autorizada.
- Supervisor: resumen de eventos del servidor y sesión local; pueden solaparse. Abre diagnóstico existente.
- Seguridad: banderas de configuración del servidor, no auditoría RLS ni certificación de conectividad.
- Secretario: marcas de revisión por categoría y fecha, guardadas en localStorage, con claves separadas por proyecto y usuario. No contiene textos libres, clientes, montos o credenciales. No es una memoria sincronizada; una persona con acceso a las herramientas de desarrollador del navegador podría inspeccionar las marcas. No concede permisos y no reemplaza la auditoría de Supabase. Se pueden quitar marcas o limpiar esa memoria. No acredita resolución de incidencias.

El panel deja de mostrar los datos cuando cambia el usuario/rol o la sesión deja de ser activa; invalida respuestas asíncronas al cerrar. Si no hay información válida del servidor, muestra valores no disponibles en vez de asumir cero. El servidor existente vuelve a comprobar autorización administrativa. El panel no envía información comercial a proveedores de modelos. Los conectores y motores externos permanecen en pausa, no eliminados. No se añadieron costos ni dependencias de ejecución.

## Verificación
40 scripts de prueba (incluida la nueva prueba del coordinador) y revisión de sintaxis JS: exit 0. Auditoría estática: 98 referencias, sin incidencias. Chromium con datos ficticios: recorrido de los ocho especialistas, memoria al reabrir, rechazo por rol, navegación a asistente de stock/precio y revisión de anchos 320/393/768; se reejecutaron también los recorridos anteriores de inventario, ventas, cobros, recibos, radar, tienda y supervisor. Ver RESULTADOS_V13.0.0.txt y captura ficticia en vistas-v13. No se ejecutó CI remotamente.

## Límites y publicación
Especialistas deterministas, no ocho modelos generativos ni agentes de ejecución autónoma permanente. No se conectaron Pepe, Meta, OpenAI, Gemini ni Claude. No se hicieron escrituras en GitHub ni Supabase ni se publicaron las candidatas. Configuración de servidor de pruebas sigue pendiente. Antes de publicación: validar migraciones y atomicidad de las operaciones en PostgreSQL/Supabase aislado, permisos reales, tienda desplegada, Android físico, conectores reales y pruebas de regresión de extremo a extremo; ninguna prueba ficticia certifica estos aspectos. No acumular cambios funcionales sin una etapa de estabilización.
