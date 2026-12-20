"""Drive actual orders.js touch handlers against isolated Postgres parity, never against a deployed app."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import json,os,subprocess
root=Path(__file__).resolve().parents[2]
pg=subprocess.Popen(['node',str(Path(__file__).with_name('check-parity.mjs')),'--bridge'], stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def ask(action,payload=None,actor='admin'):
 pg.stdin.write(json.dumps({'action':action,'payload':payload,'actor':actor})+'\n');pg.stdin.flush()
 return json.loads(pg.stdout.readline())
started=json.loads(pg.stdout.readline())
host='https://representative-order-fixture.invalid'
writes=[]
js="""
window.AppState={session:{onlineUserId:ADMIN},products:[{id:'p',name:'Aceite de coco 100 ml',status:'active',stock:12,price:60}],purchaseOrders:[]};
window.NATURA_ONLINE_CONFIG={supabaseUrl:location.origin,assistantRepresentativeOrdersEnabled:true};
window.isAdmin=()=>true;window.$=(s,r=document)=>r.querySelector(s);window.$all=(s,r=document)=>Array.from(r.querySelectorAll(s));
window.escapeHtml=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
window.roundBs=n=>Math.round(n*100)/100;window.fmtMoney=n=>'Bs '+Number(n).toFixed(2);window.fmtDateTime=()=>'Hoy';window.representativePrice=p=>p.price;
window.showToast=message=>{document.querySelector('#toast').textContent=message;};window.confirmDialog=window.confirm.bind(window);
window.openSheet=(html,mount)=>{const box=document.createElement('section');box.innerHTML=html;document.body.append(box);mount(box,()=>box.remove());};
const call=async(action,payload)=>{const r=await fetch('/fixture/'+action,{method:'POST',body:JSON.stringify(payload??{})});if(!r.ok)throw Error('Se perdió la respuesta');return r.json();};
window.activeRepresentativesV7=async()=> (await call('list')).data;
window.getSupabaseClient=()=>({rpc:(_name,args)=>call(args?'register':'balance',args)});
window.refreshOrdersV7=async()=>({ok:true});window.DB={getAll:async()=> (await call('orders')).data};
"""
markup='<meta name="viewport" content="width=device-width"><button id="fabAdd">Agregar</button><div id="mainArea"></div><div id="toast"></div><script>const ADMIN='+json.dumps(started['admin'])+';'+js+'</script><script src="/orders.js"></script>'
try:
 with sync_playwright() as pw:
  b=pw.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
  page=b.new_page(viewport={'width':390,'height':800},is_mobile=True,has_touch=True)
  def route(r):
   path=r.request.url.removeprefix(host)
   if path=='/':return r.fulfill(body=markup,content_type='text/html; charset=utf-8')
   if path=='/orders.js':return r.fulfill(path=root/'dist/js/orders.js',content_type='application/javascript')
   if path.startswith('/fixture/'):
    action=path.split('/')[-1];p=r.request.post_data_json
    result=ask(action,p)
    if action=='register':
     writes.append(p)
     if len(writes)==1 and not result['error']:return r.fulfill(status=502,json={'lost':True})
    return r.fulfill(json=result)
   return r.abort()
  page.route('**/*',route)
  page.goto(host+'/')
  draft="openRepresentativeDraftV131('Prepara un pedido para un representante de La Paz con dos frascos de aceite de coco de 100 mililitros')"
  page.evaluate(draft)
  button=page.get_by_role('button',name='Confirmar y registrar pedido')
  button.wait_for()
  assert page.locator('#v7DirectTotal').inner_text()=='Bs 108.00'
  page.once('dialog',lambda d:d.dismiss())
  button.tap()
  assert not writes
  page.once('dialog',lambda d:d.accept())
  button.tap()
  page.get_by_text('No confirmé el registro.',exact=False).wait_for()
  assert ask('snapshot')['data']['n']==1
  page.get_by_role('button',name='Cerrar borrador').tap()
  page.evaluate(draft)
  page.get_by_role('button',name='Reintentar mismo pedido').tap()
  page.get_by_text('Sin cobro registrado',exact=True).wait_for()
  assert writes[0]==writes[1]
  assert page.get_by_text('Creado por vos',exact=False).is_visible()
  assert ask('snapshot')['data']=={'stock':'12','n':1,'paid':0}
  assert len(ask('orders',actor='rep')['data'])==1
  assert ask('orders',actor='other')['data']==[]
  b.close()
 print('Android simulado en Chromium + PostgreSQL de paridad: confirmar, respuesta perdida, reabrir, un pedido visible. Sin pago ni variación de stock.')
finally:
 if pg.stdin:pg.stdin.close()
 pg.wait(timeout=10)
