-- NATURA VIDA V11.0.0 — Quitar la versión antigua de adjust_representative_stock.
-- ESTADO: APLICADA en producción el 2026-12-12 con autorización del dueño. Verificada por consulta (ver CHANGELOG).
--
-- Problema verificado en la base real: existen DOS funciones con el mismo nombre y parámetros:
--   adjust_representative_stock(uuid, text, integer)  -- antigua: solo exige sesión, no revisa rol ni estado de la cuenta
--   adjust_representative_stock(uuid, text, numeric)  -- vigente: exige cuenta activa y rol representante/administrador
-- Con dos candidatas, la llamada desde la app queda ambigua ("Could not choose the best candidate function")
-- y la versión antigua permite ajustar stock a cuentas pendientes o bloqueadas.
-- Esta migración elimina solo la antigua. La vigente (numeric) no se toca.
-- Reversión: no es necesaria; la app usa la versión numeric.

drop function if exists public.adjust_representative_stock(uuid, text, integer);
