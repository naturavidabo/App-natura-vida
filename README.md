# Natura Vida V13.1.0 — candidata de estabilidad

Ver [informe V13.1](docs/INFORME_V13.1.0.md) y [resultados](docs/RESULTADOS_V13.1.0.txt). No desplegar a producción sin validación en staging.

# Candidata V13.0.0 — Intelligent Ecosystem

Consultar [informe V13](docs/INFORME_V13.0.0.md) y [resultados](docs/RESULTADOS_V13.0.0.txt). Equipo inteligente, prioridades y memoria local. No desplegar sin validar transacciones en un entorno aislado.

# Candidata V12.3.0 — gestión comercial omnicanal

Ver [informe y condiciones de publicación](docs/INFORME_V12.3.0.md). No ejecutar preflight en producción.

# Candidata V12.2.0 — Intelligent Ecosystem

Consultar `docs/INFORME_V12.2.0.md` y `docs/RESULTADOS_V12.2.0.txt` antes de desplegar. Sólo entorno aislado; proveedores externos en pausa.

> **V12.1.0 candidata:** consulta [informe de interfaz y pruebas](docs/INFORME_V12.1.0.md). No desplegar sin validar en pruebas.

# Natura Vida

PWA de catálogo de ventas, inventario, cobranza, personal y territorio para redes de venta directa en Bolivia.
Frontend en JavaScript sin compilación, Supabase como base de datos, autenticación y Edge Function de IA.

## Estructura

- `index.html`, `manifest.json`, `service-worker.js`: arranque y modo sin conexión.
- `js/`: módulos de la aplicación (se cargan como scripts globales, en el orden de `index.html`).
- `css/`: estilos.
- `supabase/`: migraciones, auditoría RLS de solo lectura y la Edge Function `nv-ai-assistant`.
- `tests/`: pruebas. `bash tests/run-all.sh` ejecuta todo (JS, Python y revisión de sintaxis).
- `tools/bump-version.mjs`: único punto para cambiar la versión.
- `docs/historico/`: informes y notas de versiones anteriores.

## Subir de versión

```bash
node tools/bump-version.mjs 11.0.1 "Descripción corta"
bash tests/run-all.sh
```

El script actualiza `app-version.json`, `index.html`, `manifest.json`, `service-worker.js` y `js/*.js`, y cambia el nombre de la caché para que los teléfonos descarguen la versión nueva.

## Pendiente conocido

- El esquema base de Supabase (`clients`, `sales`, `products`, `profiles`…) no está en `supabase/migrations`. Exportarlo con `supabase db dump --schema public`.
- Modificar o anular una venta ya guardada requiere una función en la base de datos (devuelve stock y recalcula saldo).
- Las pruebas incluyen controles estáticos, unitarios y un recorrido de interfaz Chromium aislado; no sustituyen una prueba completa con Supabase de pruebas y un teléfono real.

### Candidata 11.1.0

Ver [informe y procedimiento de pruebas](docs/INFORME_V11.1.0.md). No probar operaciones con la configuración de producción incluida. Ejecutar `bash tests/run-all.sh` con Node 22 o posterior.

## V12.0.1 candidata — asistente operativo local
**No conectar a producción.** Configuración de pruebas, activación y limitaciones: [Implementación V12](docs/IMPLEMENTACION_V12.md).

## V12.4.0 candidata
[Supervisor tecnológico y resultados de calidad](docs/INFORME_V12.4.0.md). Ejecutar `bash tests/run-all.sh` y `python tools/technical-audit.py`. Los recorridos de navegador necesitan Playwright 1.57.0 y Chromium; usan exclusivamente datos ficticios. No conectar a producción.
