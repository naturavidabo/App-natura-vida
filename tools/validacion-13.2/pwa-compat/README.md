# Validación aislada de la instalación
Esta receta no se aplica al sitio privado publicado ni a producción. Usa el worker autoritativo como entrada y deja dist intacto.

1. Elegir un bundle anterior conocido y el candidato actual. Generar tres carpetas nuevas: a (bundle anterior, 13.1.0), b (actual, 13.1.1) y c (bundle anterior con versión nueva de caché 13.1.2) con prepare_candidate.py DIST WORKER DESTINO VERSIÓN.
2. Ejecutar NV_CHROMIUM=/ruta/chromium python check_installed_chromium.py /ruta/con/a-b-c.
3. La prueba comprueba instalación, caché por versión, espera de la actualización, activación al cerrar el cliente anterior, carga de 57 JS/CSS sin conexión, versión incoherente rechazada y persistencia de almacenamiento sintético.
4. Para validar el botón, ejecutar check_update_button_chromium.py con las mismas carpetas. El candidato aislado restaura el gestor de actualizaciones que deliberadamente no carga en la vista web privada. El botón activó el worker nuevo y recargó de forma segura, conservando el dato sintético local. Si el controlador no responde, se avisa en vez de recargar sin confirmación.
5. Faltan el Android físico con la app instalada, una sesión real en la copia y persistencia IndexedDB con un esquema equivalente. No autoriza publicar a producción ni valida operaciones financieras.
