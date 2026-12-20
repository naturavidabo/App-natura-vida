"""Normalize a separate Natura PWA build; never change the served private preview here."""
from pathlib import Path
import json,re,shutil,sys
source,worker,target=map(Path,sys.argv[1:4])
version=sys.argv[4]
if not re.fullmatch(r'13\.1\.\d+',version):raise ValueError('Use a numeric 13.1 release')
shutil.copytree(source,target)
v=version.replace('.','-')
p=target/'index.html'; s=p.read_text()
s=re.sub(r'<script>\s*if \(\'serviceWorker\' in navigator\) \{\s*navigator\.serviceWorker\.getRegistrations\(\).*?item\.unregister\(\).*?\}\s*</script>', '', s, count=1, flags=re.S)
assert 'item.unregister()' not in s, 'Preview worker-unregister block still present'

# The private web preview deliberately loads no update manager. Restore it only in this isolated candidate.
if 'js/app-update.js?' not in s:
    s, replacements = re.subn(r'(<script src="js/app\.js\?v=[^"]+"></script>)',r'<script src="js/app-update.js?v=13.1.0"></script>\n\1',s,count=1)
    assert replacements == 1, 'App entry point not found'

s=re.sub(r'((?:src|href)=["\'](?:\./)?(?:js|css)/[^"\'?]+\?v=)[^"\'&]+',lambda m:m[1]+version,s)
s=re.sub(r'((?:src|href)=["\'](?:\./)?(?:vendor|geodata)/[^"\'?]+\?v=)[^"\'&]+',lambda m:m[1]+version,s)
p.write_text(s)
p=target/'js/app-update.js';s=p.read_text()
s=re.sub(r"const CURRENT_VERSION = '[^']+';",f"const CURRENT_VERSION = '{version}';",s,count=1)
old="          if (!controllerReloaded) safeReload('activation-timeout-reload');"
assert s.count(old)==1
s=s.replace(old,"""          if (controllerReloaded) return;
          updateBusy = false; updateRequested = false; updateAvailable = !!registration?.waiting;
          recordUpdate({lastStatus:'activation-not-confirmed'});
          window.showToast?.('La instalación sigue pendiente. Guarda lo que estés haciendo, cierra todas las pestañas de Natura Vida y vuelve a abrir la app.', 'error');""")
p.write_text(s)

p=target/'app-version.json';d=json.loads(p.read_text());d.update(version=version,build='candidate-v'+v,channel='candidate');p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
p=target/'manifest.json';d=json.loads(p.read_text());d.update(name='Natura Vida V'+version,start_url='./index.html?v='+version);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
raw=worker.read_text().replace('13-1-0',v).replace('13.1.0',version)
raw=raw.replace("if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();","if (event.data && event.data.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());",1)
a="'./js/ai-dictation.js','./js/ai-loader.js'"
assert raw.count(a)==1
raw=raw.replace("knownAppAsset(url) && ['script','style','font','manifest'].includes(event.request.destination)","knownAppAsset(url) && (url.searchParams.has('v') || ['script','style','font','manifest'].includes(event.request.destination))",1)
raw=raw.replace(a,a+",'./js/pin-reference-v131.js','./vendor/leaflet/leaflet.js','./vendor/leaflet/leaflet.css'")
skip=[x for x in re.findall(r"'(\./[^']+)'",raw.split("const MAP_HOSTS",1)[0]) if not (target/x).is_file()]
assert not skip, skip
(target/'service-worker.js').write_text(raw)
