import json, math, re, sys
from collections import defaultdict
from pathlib import Path
BASE=(-63.31,-17.93)
EAST,NORTH=-63.05,-17.63
SCALE=100000
WIDTH=500
names=[]; lookup={}; segments=[]; poi=[]; cells=defaultdict(lambda:[[],[]])
def rows(path):
    with open(path,encoding='utf8') as fp:
        for line in fp:
            yield json.loads(line.lstrip('\x1e'))
def name_id(raw):
    name=' '.join((raw or '').split()).strip()
    if len(name)<3 or len(name)>100 or name.casefold() in ('sin nombre','unnamed','s/n','sin dato'):return None
    if name not in lookup:lookup[name]=len(names);names.append(name)
    return lookup[name]
def fit(point):
    x,y=point[:2]
    return [round((x-BASE[0])*SCALE),round((y-BASE[1])*SCALE)]
def cells_for(a,b):
    x0,y0=(min(a[i],b[i])//WIDTH for i in (0,1))
    x1,y1=(max(a[i],b[i])//WIDTH for i in (0,1))
    if (x1-x0+1)*(y1-y0+1)>16:return []
    return [(x,y) for x in range(x0,x1+1) for y in range(y0,y1+1)]
for f in rows('scz-roads.ndjson'):
    g=f['geometry']; name=name_id(f['properties'].get('name'))
    if name is None or g['type']!='LineString':continue
    pts=list(map(fit,g['coordinates']))
    for a,b in zip(pts,pts[1:]):
        bins=cells_for(a,b)
        if not bins or a==b:continue
        idx=len(segments);segments.append([name,*a,*b])
        for x,y in bins:cells[f'{x},{y}'][0].append(idx)
for f in rows('scz-pois.ndjson'):
    g=f['geometry']; p=f['properties']; tags=p.get('other_tags','')
    if not re.search(r'"(?:amenity|building)"=>"(?:school|marketplace|hospital|townhall|public_building)"',tags):continue
    name=name_id(p.get('name'))
    if not g or name is None or g['type']!='Point':continue
    x,y=fit(g['coordinates']); idx=len(poi);poi.append([name,x,y])
    cells[f'{x//WIDTH},{y//WIDTH}'][1].append(idx)
assert len(segments)>10000 and len(poi)>50
out={'version':1,'region':'Santa Cruz de la Sierra','bbox':[BASE[0],BASE[1],EAST,NORTH],'scale':SCALE,'cell':WIDTH,'names':names,'segments':segments,'places':poi,'bins':cells}
Path(sys.argv[1]).write_text(json.dumps(out,ensure_ascii=False,separators=(',',':')),encoding='utf8')
print(f'{len(segments)} tramos, {len(poi)} referencias públicas, {len(cells)} celdas')
