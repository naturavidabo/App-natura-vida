"""Stable candidate UI contract; isolated Chromium with synthetic session and responses."""
from pathlib import Path
from playwright.sync_api import sync_playwright
p=Path(__file__).resolve().parents[1]
query_script=(p/'js/nv-read-assistant.js').read_text()
with sync_playwright() as w:
 b=w.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
 pg=b.new_page(viewport={'width':390,'height':800},is_mobile=True,has_touch=True,service_workers='block')
 calls=[]
 def route(r):
  if r.request.url.endswith('/panel'): return r.fulfill(content_type='text/html',body='<body><button id="existing">Ventas originales</button></body>')
  if r.request.url.endswith('/functions/v1/nv-read-assistant'):
   calls.append(r.request.post_data_json)
   assert r.request.method=='POST' and list(calls[-1])==['question']
   return r.fulfill(status=200 if len(calls)==1 else 503,json={'answer':'Tres ventas por Bs 1.370. No equivale a lo cobrado.'})
  return r.abort()
 pg.route('**/*',route)
 pg.goto('https://pilot.invalid/panel')
 pg.evaluate("""()=>{window.AppState={session:{onlineUserId:'fixture'}};window.isAdmin=()=>true;
 window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{user:{id:'fixture'},access_token:'fixture'}}})}});
 window.NATURA_ONLINE_CONFIG={readAssistantEnabled:false,supabaseUrl:location.origin,supabaseAnonKey:'fixture'};}""")
 pg.add_script_tag(content=query_script)
 assert pg.get_by_role('button',name='Consultas',exact=True).count()==0
 pg.evaluate("NATURA_ONLINE_CONFIG.readAssistantEnabled=true;dispatchEvent(new Event('nv:ai-route-changed'))")
 pg.get_by_role('button',name='Consultas',exact=True).tap()
 pg.get_by_role('button',name='¿Cuánto vendimos esta semana?').tap()
 pg.get_by_role('status').get_by_text('Tres ventas',exact=False).wait_for()
 pg.get_by_role('button',name='¿Cuánto falta cobrar?').tap()
 pg.get_by_text('No pude verificar la consulta.',exact=False).wait_for()
 assert len(calls)==2
 pg.evaluate("AppState.session.onlineUserId=null;dispatchEvent(new Event('nv:ai-route-changed'))")
 assert pg.get_by_role('dialog').count()==0
 assert pg.get_by_role('button',name='Ventas originales').is_visible()
 assert not pg.get_by_role('button',name='Consultas',exact=True).is_visible()
 print('PASS: apagado, consulta, respuesta fallida sin cero inventado, cierre al perder sesión y ruta anterior intacta.')
