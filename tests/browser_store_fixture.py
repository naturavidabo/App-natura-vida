"""Chromium, tienda real con transporte ficticio. Sin Supabase ni Meta reales."""
import pathlib,re,json
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
html=(root/'tienda/index.html').read_text().replace('<script src="store.js"></script>','')
script=(root/'tienda/store.js').read_text()
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=__import__('os').environ.get('NV_CHROMIUM') or ('/usr/bin/chromium' if pathlib.Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox','--disable-dev-shm-usage'])
 page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
 page.set_default_timeout(4000);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 calls=[];state={'cut':True,'price':60,'available':True}
 def backend(route,body):
  if route=='catalog':return {'status':200,'data':{'products':[{'id':'oil','name':'Aceite de 100 ml','category':'Aceites','price':state['price'],'available':state['available']}]}}
  if route=='order-status':return {'status':200,'data':{'state':'confirmed','total':120}}
  if route=='order':
   calls.append(body)
   if state['cut']:state['cut']=False;state['price']=80;state['available']=False;return {'cut':True}
   return {'status':200,'data':{'received':True,'request_id':body['request_id'],'status':'pending','duplicate':True}}
  return {'status':200,'data':{'answer':'Aceite de 100 ml · Bs 80'}}
 page.expose_function('storeFixture',backend);page.route('**/*',lambda r:r.abort())
 page.evaluate('''()=>{const store={};Object.defineProperty(window,'sessionStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>store[k]=String(v),removeItem:k=>delete store[k]}});Object.defineProperty(window,'crypto',{value:{randomUUID:()=> 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',subtle:{digest:async(_alg,bytes)=>{let n=0;for(const b of bytes)n=(n*31+b)>>>0;const a=new Uint8Array(32);new DataView(a.buffer).setUint32(0,n);return a.buffer;}}}});window.fetch=async(url,opts)=>{const r=await storeFixture(url.split('/').at(-1),opts?.body?JSON.parse(opts.body):null);if(r.cut)throw Error('Corte de conexión');return {ok:r.status===200,status:r.status,json:async()=>r.data};};}''')
 def start():
  page.set_content(html);page.add_script_tag(content=script);page.get_by_role('spinbutton',name='Cantidad de Aceite de 100 ml').wait_for()
 def fill(q):
  page.get_by_role('spinbutton',name='Cantidad de Aceite de 100 ml').fill(str(q));page.locator('input[name=name]').fill('Cliente ficticio');page.locator('#order input[name=phone]').fill('70000000');page.locator('input[type=checkbox]').check()
 def send():page.get_by_role('button',name='Enviar solicitud / reintentar').click()
 start();fill(2);send();page.wait_for_function('document.querySelector("#status").textContent.includes("Corte")');assert len(calls)==1
 page.get_by_role('button',name='Nuevo pedido').click();assert 'sin confirmar' in page.locator('#status').inner_text()
 start();page.wait_for_function('document.querySelector("#status").textContent.includes("sin resultado")');fill(1);send();page.wait_for_function('document.querySelector("#status").textContent.includes("mismos datos")');assert len(calls)==1
 fill(2);send();page.wait_for_function('document.querySelector("#status").textContent.includes("Solicitud recibida")');assert len(calls)==2 and calls[0]['request_id']==calls[1]['request_id'];assert calls[0]['items']==calls[1]['items']
 assert 'No se ha realizado ningún cobro' in page.locator('#status').inner_text();send();page.wait_for_function('document.querySelector("#status").textContent.includes("ya fue recibido")');assert len(calls)==2
 page.get_by_role('button',name='Nuevo pedido').click();assert 'Nuevo pedido' in page.locator('#status').inner_text();assert page.get_by_role('spinbutton').is_disabled()
 page.locator('#tracking input[name=reference]').fill(calls[0]['request_id']);page.locator('#tracking input[name=phone]').fill('70000000');page.get_by_role('button',name='Consultar estado').click();page.wait_for_function('document.querySelector("#tracking-result").textContent.includes("Aceptación registrada")');assert 'No acredita pago' in page.locator('#tracking-result').inner_text()
 assert not errors,errors;print('Tienda: corte, reapertura, rechazo de cambio de intención, mismo UUID, recibo de solicitud sin cobro, nuevo pedido explícito; transporte, storage y crypto simulados.')
 browser.close()
