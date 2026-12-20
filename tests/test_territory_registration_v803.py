#!/usr/bin/env python3
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
territory=(ROOT/'js/territory.js').read_text(encoding='utf-8')
css=(ROOT/'css/natura.css').read_text(encoding='utf-8')
checks={
 'botón Cerrar, sin aplicar cambios': 'id="closeLayersV804" aria-label="Cerrar capas"' in territory and 'Vista del mapa aplicada' not in territory,
 'interruptores en tiempo real': "data-map-layer" in territory and "territory.mapLayers[input.dataset.mapLayer]=input.checked;updateTerritoryMarkersV801()" in territory,
 'cierre de capas antes del formulario': 'prepareTerritorySheetV804();' in territory,
 'autocompletado dentro del formulario': 'tpClientSuggestionsV804' in territory and 'onSelect:fillFromClient' in territory,
 'llenado de WhatsApp': "$('#tpPhone',overlay).value=client.phone||''" in territory,
 'llenado de ciudad y dirección': "$('#tpCity',overlay).value=client.city||''" in territory and "addressField.value=knownAddress(client)" in territory,
 'llenado de coordenadas': "$('#tpLat',overlay).value=lat" in territory and "$('#tpLng',overlay).value=lng" in territory,
 'actualización sin prospecto duplicado': 'await saveClientV723(updated)' in territory,
 'formulario por encima del mapa': '.overlay{z-index:7000!important}' in css,
 'resultado del mapa prellena una dirección verificable': 'mapAddress:address' in territory and 'prefill.mapAddress' in territory and 'result?.display_name' in territory,
 'coordenadas vacías rechazadas': "rawLat===null" in territory and "rawLng===''" in territory,
}
failed=[name for name,ok in checks.items() if not ok]
if failed:
 print(f'Regresión territorial V8.0.7: {len(checks)-len(failed)}/{len(checks)} controles OK')
 for name in failed: print('ERROR:',name)
 sys.exit(1)
print(f'Regresión territorial V8.0.7: {len(checks)}/{len(checks)} controles OK')
