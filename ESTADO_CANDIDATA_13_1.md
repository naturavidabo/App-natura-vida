# Natura Vida 13.1.0 — candidata de revisión

Esta rama es de revisión; no sustituye la versión en uso. La configuración conserva marcadores de entorno de pruebas y los conectores externos siguen deshabilitados. No usar credenciales ni datos reales para probar esta rama.

Verificado al preparar la rama: 41 scripts de regresión, 98 referencias estáticas y prueba PostgreSQL local aislada de venta, cobro parcial y reintento. La base de prueba no replica el esquema real completo. Las autopruebas SQL requieren una base descartable con nombre `nv12_fixture_*`.

Antes de promover: configurar un Supabase aislado con esquema compatible; verificar migraciones, permisos y venta/stock/cobro de extremo a extremo; probar PWA en Android y revisión por separado de la tienda. No desplegar servicios ni activar facturación desde esta rama.
