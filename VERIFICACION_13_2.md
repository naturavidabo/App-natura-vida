# Verificación de la candidata 13.2.0
- Manifiesto, página inicial y 67 recursos del service worker verificados para la misma versión. Sin el bloque que desinstalaba el actualizador de la copia privada.
- Prueba de «Actualizar ahora» desde 13.1.0 a este paquete: Chromium en tamaño móvil, cambio de controlador y una recarga segura, con almacenamiento sintético conservado. No es una validación en un Android físico ni con una cuenta real.
- Pruebas de consultas de solo lectura, límites, acceso por rol y fallos parciales. Prueba del resumen de prioridades al cruzar tres áreas. No se consultaron datos reales en estas pruebas.
- El ensayo SQL anterior de esta línea verificó que las cinco funciones de ventas vigentes permanezcan intactas; usó una copia de las definiciones y datos ficticios. No se aplicó al Supabase de producción.
- Falta comprobar un respaldo recuperable, las migraciones en un entorno equivalente alojado, la actualización con una sesión real en Android, y el estado de las integraciones antes de activarlas.
