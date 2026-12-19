#!/usr/bin/env python3
"""Comprobación estática offline, no prueba de comportamiento ni de Supabase."""
import json,re,pathlib,sys
root=pathlib.Path(__file__).resolve().parents[1]
version=json.loads((root/'app-version.json').read_text())['version']
issues=[];checks=0
for name in ('index.html','service-worker.js','manifest.json'):
    text=(root/name).read_text()
    if name=='index.html': refs=re.findall(r'(?:src|href)="((?:\./)?(?:js|css|icons|img)/[^"?]+)(?:\?v=([^\"]+))?"',text)
    elif name=='service-worker.js': refs=[(x,'') for x in re.findall(r"'((?:\./)(?:js|css|icons|img)/[^']+)'",text) if not x.endswith('/')]
    else: refs=[(x['src'],'') for x in json.loads(text).get('icons',[])]
    for path,v in refs:
        checks+=1
        if not (root/path).is_file():issues.append({'file':name,'resource':path,'problem':'missing_asset'})
        if v and v!=version:issues.append({'file':name,'resource':path,'problem':'version_mismatch'})
report={'version':version,'scope':'static-local-only','checks':checks,'issues':issues,'limitations':['No verifica servicios externos, base de datos ni comportamiento de botones.','Las pruebas de navegador usan datos ficticios.']}
print(json.dumps(report,ensure_ascii=False,indent=2));sys.exit(bool(issues))
