# Natura Vida 12.4.0 — candidata, supervisor tecnológico

Base exclusiva: ZIP V12.3.0. No se ejecutaron migraciones ni se cambiaron repositorios, secretos, proveedores o producción. El servidor y la tienda se conservan. No se contrató facturación.

## Uso
En una sesión administrativa activa, entrar a Gestión → Natura Inteligente → Supervisor tecnológico → Abrir diagnóstico. Registra errores JS, promesas rechazadas, recursos que no cargan y resultados del flujo de navegación (éxito al volver el render, error, cancelación, acceso denegado y carga superior a 1,5 s). Actualizar muestra eventos recientes. Exportar crea un JSON local sin textos de error, URLs completas, datos comerciales, identidad o credenciales. No usar estos datos como certificación de éxito de una operación. Limpiar registro elimina solo la memoria local. Se agrupan eventos iguales por ventana de inactividad de 60 s y se retienen hasta 100 grupos. El registro se limpia al cambiar de usuario, perder acceso o cerrar/recargar la página. No es un monitor central persistente ni detecta errores anteriores a su arranque. La telemetría limitada que existía en agent-center.js se conserva por separado.

El supervisor propone acciones de revisión deterministas por categoría. No genera parches automáticamente, no invoca modelos ni hace escrituras comerciales. No hace clic automáticamente en botones sensibles. Un acceso denegado o una cancelación no cuentan como fallos. El tiempo mide el flujo síncrono de navegación y sus cargadores esperados, no todas las peticiones posteriores. La detección no es exhaustiva.

## Verificación
- `bash tests/run-all.sh`: 39 scripts de regresión y revisión de sintaxis JS aprobados localmente.
- `python tools/technical-audit.py`: 96 referencias locales y coherencia de versiones, sin hallazgos.
- `python tests/browser_local_fixture.py`: recorridos de inventario, venta, cobro, recibo, órdenes IA, radar, bandeja comercial y nuevo supervisor con transporte ficticio. Verifica errores simulados, filtrado, cambio de sesión, permisos y tres tamaños de pantalla.
- `python tests/browser_store_fixture.py`: recorrido aislado de tienda y reintento.
- GitHub Actions: ampliada la definición de calidad para ejecutar las pruebas de navegador, auditoría estática y conservar evidencias. No se ejecutó remotamente; el navegador y las dependencias de CI deben instalarse cuando se publique la rama de prueba.

## Pendientes antes de publicar
Validación transaccional real de SQL de versiones anteriores en una base aislada, Android físico, comprobación de permisos y prueba integral web/Meta/Pepe. No se dispone de credenciales ni servidor aislado real en esta ejecución. Revisar y aprobar cualquier propuesta técnica antes de publicar. El informe del navegador contiene únicamente datos ficticios. La captura incluye errores intencionalmente simulados y recursos bloqueados por el entorno de prueba.
