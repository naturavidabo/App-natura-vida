# Natura Vida V12.1.0 — Intelligent Ecosystem (candidata)

Base exclusiva: Natura-Vida-v12.0.1-Intelligent-Agent-candidata.zip. Sin mezclar otras ramas ni ZIP. Esta entrega se centra en UX móvil y accesibilidad; no es un despliegue.

## Cambios implementados
- Inicio: diseño más sobrio, indicadores más legibles, cuatro acciones frecuentes (venta, cobranza, inventario, IA y canales). El indicador de actividad no afirma conexión en tiempo real si no está confirmada. Navegación inferior con contraste y estado activo.
- Gestión: búsqueda con etiqueta accesible; categorías compactas; acceso al Centro inteligente desde Administración e Inicio. Se conservan favoritos, roles y todas las rutas anteriores.
- Centro inteligente: una entrada para órdenes, análisis, bandeja omnicanal, auditoría y estado de integraciones. Se retiran los dos botones flotantes de IA por defecto; el módulo de análisis sigue disponible. En lugar de conmutadores ficticios, se indican las integraciones pendientes. No se activa Gemini/OpenAI/Claude ni Pepe ni Meta.
- Inventario: un solo botón de alta, edición prominente, eliminación en el menú Más de cada ficha (con la confirmación original). Fotografías reales existentes visibles completas, no recortadas; no se sustituyen imágenes de producto. Se conserva la actualización incremental de tarjetas.
- Ventas: Historial, Por cobrar y Catálogo con etiquetas más claras. Catálogo carga su módulo bajo demanda antes de invocar el visor. Los botones de cantidad tienen área táctil mayor.
- Formularios y órdenes: etiquetas de búsqueda, zoom del navegador permitido, foco visible, controles principales de al menos 44 px, confirmaciones con jerarquía visual, ejemplos de instrucciones y diálogo con cierre explícito. Se mantienen UUID, validaciones y seguridad de operaciones anteriores.

## Verificación
- 36 scripts del conjunto original superados y sintaxis JS validada; auditoría estática incluida.
- Chromium con módulos reales y adaptadores ficticios: inventario/edición/cancelación; venta, cantidades y total; selección de cobro parcial, modificación de cobro y vista de recibo; órdenes locales, confirmación/cancelación, ambigüedad, reintento y permisos; navegación real del nuevo centro, bandeja y búsqueda, menú de eliminación y carga del catálogo con adaptador ficticio. Inicio y centro inteligente sin desbordamiento horizontal a 320, 393 y 768 px. Barra inferior visible. Capturas en `docs/vistas-v12.1/` (datos ficticios).
- No se comprobó un arranque completo con sesión real, persistencia transaccional contra Supabase de pruebas, envío/recepción Meta real, despliegue de tienda, PDF de catálogo final ni Android físico. Tampoco se auditó visualmente cada módulo secundario (producción, territorio, etc.). Las pruebas con adaptadores no certifican el servidor remoto.

## Conservación y activación
Se mantienen sin cambios las funciones Edge, migraciones SQL, módulos web y contratos de Pepe de la candidata anterior. La configuración Supabase sigue usando marcadores de pruebas. Para publicar, configurar y verificar primero un entorno aislado, revisar las migraciones y pruebas de roles y transacciones, y hacer un recorrido Android real. No usar la candidata como producción sin ello. No hay cambios en GitHub, Supabase ni nuevas contrataciones. Los proveedores de IA externos permanecen en pausa.
