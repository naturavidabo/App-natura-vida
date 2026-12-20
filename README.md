# Natura Vida 13.2.1 · Candidata consolidada
Código completo de la línea 13.1 de Natura Vida con las mejoras ensayadas en la copia privada. No es un respaldo de Supabase ni una versión instalada en producción.
- Interfaz: asistente, consultas por nombre, cobranzas y pedidos separados, gestión y canales, clientes, mapa e inventario.
- Cambios recientes: preguntas compuestas con fallo parcial, resumen copiable, prioridades, preparación de pedidos, validación de inventario y protecciones de reservas y recepciones.
- Los SQL de transición están en `supabase/preflight/release-131/migrations/`, con la secuencia y condiciones en el README contiguo. Los desarrollos experimentales de recepción y devolución están separados y no se deben aplicar a la app real por arrastre.
- El archivo `js/supabase-config.js` se entrega sin URL ni claves. Para probar con datos, configurar únicamente una URL y una clave **publicable** del proyecto de prueba autorizado. No alojar el archivo comprimido dentro de un sitio público de manera accidental. No colocar claves privadas en archivos del navegador.
- Gemini, WhatsApp Business, registro de representantes desde IA, API bancaria y reembolsos no están activados por defecto. Mostrar una pantalla o botón no confirma que la integración esté conectada.
- Para iniciar una prueba local, servir esta carpeta por HTTP en localhost. Leer primero `VERIFICACION_13_2.md`. Las pruebas incluidas usan datos ficticios salvo preconsultas claramente identificadas.
- No ejecutar `db push` con el historial completo: hay migraciones antiguas con prefijos repetidos. Preservar la base real y comprobar una restauración apartada antes de publicar.

**Bloqueo de publicación:** ver `docs/PREFLIGHT_V13.2.1.md`. No desplegar el directorio de migraciones completo.
