from pathlib import Path
import json
root=Path(__file__).resolve().parents[1]
js=(root/'js/ai-assistant.js').read_text(encoding='utf-8')
html=(root/'index.html').read_text(encoding='utf-8')
bridge=(root/'js/ai-loader.js').read_text(encoding='utf-8')
css=(root/'css/natura.css').read_text(encoding='utf-8')
center=(root/'js/management-center.js').read_text(encoding='utf-8')
shell=(root/'js/navigation-shell.js').read_text(encoding='utf-8')
sw=(root/'service-worker.js').read_text(encoding='utf-8')
version=json.loads((root/'app-version.json').read_text(encoding='utf-8'))
checks={
 'versión 8.2.0': tuple(map(int, version.get('version','0.0.0').split('.'))) >= (10,1,8),
 'script versionado diferido': f'ai-loader.js?v={version["version"]}' in html and 'AI_ASSET_VERSION_V9' in bridge and 'js/ai-assistant.js?v=' in bridge,
 'acceso propio en administración': "id: 'asistente-ia'" in center and "category: 'administracion'" in center,
 'navegación robusta': "case 'asistente-ia'" in shell and 'renderAIAssistantV9' in shell,
 'conversación estructurada': 'readConversation' in js and 'writeConversation' in js and "role:'assistant',response" in js,
 'respuesta no se borra al renderizar': "if(existing && !options.force && existing.dataset.readOnly===String(verifiedReaderOnlyV131()))" in js and 'renderConversation(false)' in js,
 'panel rápido continúa conversación': 'Continuar conversación' in js and 'Abrir asistente completo' in js,
 'bot mejorado': 'nvAiBotSvg' in js and '.nvAiBotSvg' in css,
 'motor supervisado sin ejecución automática': 'Nada se guarda automáticamente' in js and 'Aprobar y continuar' in js and 'Rechazar' in js,
 'asistente incluido en caché': "'./js/ai-assistant.js'" in sw,
 'caché de aplicación': bool(__import__('re').search(r"nv-app-shell-v\d+-", sw)),
 'css balanceado': css.count('{')==css.count('}'),
}
for k,v in checks.items(): print(('OK' if v else 'FAIL'),k)
assert all(checks.values())
