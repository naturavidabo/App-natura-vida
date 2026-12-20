from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import threading,re,os,sys
from playwright.sync_api import sync_playwright
ROOT=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/nv-pwa-roll'); current=['a']; seed='nv-pwa-test-not-app-data'
class Server(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT/current[0]),**kw)
 def end_headers(self):
  self.send_header('Cache-Control','no-store')
  super().end_headers()
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Server)
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(srv.server_port)
get_version="""() => new Promise((ok,fail)=>{const worker=navigator.serviceWorker.controller;if(!worker)return fail('No controller');const ch=new MessageChannel();ch.port1.onmessage=e=>ok(e.data.version);worker.postMessage({type:'GET_VERSION'},[ch.port2]);setTimeout(()=>fail('No worker reply'),2000);})"""
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
 ctx=browser.new_context(viewport={'width':390,'height':810},is_mobile=True,has_touch=True)
 page=ctx.new_page()
 ctx.route(lambda url:not url.startswith(origin+'/'),lambda r:r.abort())
 page.goto(origin+'/',wait_until='domcontentloaded')
 page.evaluate("navigator.serviceWorker.register('./service-worker.js',{updateViaCache:'none'})")
 page.wait_for_function("!!navigator.serviceWorker.controller",timeout=20000)
 page.evaluate("(s)=>localStorage.setItem('nv-test-control',s)",seed)
 for iteration,key,version in [(0,'a','13.1.0'),(1,'b','13.1.1'),(2,'c','13.1.2')]:
  if iteration:
   prior=page.evaluate(get_version)
   current[0]=key
   page.evaluate("""async () => {
     const r=await navigator.serviceWorker.getRegistration('./'), old=navigator.serviceWorker.controller;
     await r.update();
     const until=Date.now()+12000;
     while(!r.waiting&&Date.now()<until)await new Promise(ok=>setTimeout(ok,40));
     const w=r.waiting;
     if(!w||navigator.serviceWorker.controller!==old)throw Error('No explicit waiting worker: '+[r.installing?.state,r.active?.state,navigator.serviceWorker.controller?.state]);
     const version=new Promise((ok,fail)=>{const ch=new MessageChannel();ch.port1.onmessage=e=>ok(e.data.version);w.postMessage({type:'GET_VERSION'},[ch.port2]);setTimeout(()=>fail(Error('Waiting worker did not answer')),3000);}); 
     return await version;
   }""")
   page.close()
   page=ctx.new_page()
   page.goto(origin+'/',wait_until='domcontentloaded')
   page.wait_for_function("!!navigator.serviceWorker.controller",timeout=20000)
   for _ in range(40):
    if page.evaluate(get_version)=='natura-vida-v'+version.replace('.','-'):break
    page.wait_for_timeout(250)
   print('state',version,page.evaluate("async()=>{const r=await navigator.serviceWorker.getRegistration();return {installed:r?.installing?.state,waiting:r?.waiting?.state,active:r?.active?.state,keys:await caches.keys()}}"), page.evaluate(get_version), flush=True)
  assert page.evaluate(get_version)=='natura-vida-v'+version.replace('.','-'),version
  sw=(ROOT/key/'service-worker.js').read_text()
  paths=re.findall(r"'(\./[^']+)'",sw.split('const MAP_HOSTS',1)[0])
  js_css=[p for p in paths if p.endswith(('.js','.css'))]
  ctx.set_offline(True)
  assert page.reload(wait_until='domcontentloaded',timeout=15000).status==200
  cached=page.evaluate('async ([paths,v]) => await Promise.all(paths.map(async path => (await fetch(path+"?v="+v)).status))',[js_css,version])
  assert all(s==200 for s in cached),(version,cached)
  wrong=page.evaluate("async()=> (await fetch('./js/app.js?v=9.0.0')).status")
  assert wrong==409,wrong
  assert page.evaluate("localStorage.getItem('nv-test-control')")==seed
  ctx.set_offline(False)
  print(f'{version}: controlador activo, {len(js_css)} JS/CSS sin conexión, versión extraña rechazada, almacenamiento conservado.',flush=True)
 browser.close()
print('Chromium: instalación, mantener versión anterior mientras hay una pestaña abierta, actualizar al cerrarla y usar paquete anterior con un número de caché nuevo.')
