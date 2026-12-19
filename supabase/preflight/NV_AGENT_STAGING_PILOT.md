# Piloto aislado de órdenes de inventario

La copia de pruebas requiere autorizar su origen HTTPS exacto en nv-agent. El despliegue del piloto solo permite incrementar stock de sus dos SKU de prueba, exige sesión administrativa activa, lectura del valor vigente y confirmación explícita. No replica este permiso en producción, no habilita precios ni canales por defecto. En producción se conservan los ajustes y las barreras de despliegue vigentes.
