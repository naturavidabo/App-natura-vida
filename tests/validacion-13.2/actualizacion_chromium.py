from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import threading, os, sys
from playwright.sync_api import sync_playwright, Error
ROOT=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/nv-pwa-roll');current=['a']
class Server(SimpleHTTPRequestHandler):
 def __init__(self,*a,**kw):super().__init__(*a,directory=str(ROOT/current[0]),**kw)
 def end_headers(self):self.send_header('Cache-Control','no-store');super().end_headers()
 def log_message(self,*a):pass
srv=ThreadingHTTPServer(('127.0.0.1',0),Server)
threading.Thread(target=srv.serve_forever,daemon=True).start()
origin='http://127.0.0.1:'+str(srv.server_port)
fast="""async()=> {const w=navigator.serviceWorker.controller;return new Promise((ok,no)=>{const c=new MessageChannel();c.port1.onmessage=e=>ok(e.data.version);w.postMessage({type:'GET_VERSION'},[c.port2]);setTimeout(()=>no(Error('no message')),2000);});}"""
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM','/tmp/chromium'),args=['--no-sandbox'])
 ctx=b.new_context(viewport={'width':390,'height':810},is_mobile=True,has_touch=True)
 ctx.route(lambda url:not url.startswith(origin+'/'),lambda r:r.abort())
 page=ctx.new_page();page.goto(origin+'/',wait_until='domcontentloaded')
 page.wait_for_function("typeof window.installAppUpdateManager==='function'")
 page.evaluate('window.installAppUpdateManager()')
 page.wait_for_function("!!navigator.serviceWorker.controller")
 assert page.evaluate(fast)=='natura-vida-v13-1-0'
 page.evaluate("localStorage.setItem('nv-local-test','preserved')")
 current[0]='b'
 page.evaluate("async()=>{const r=await navigator.serviceWorker.getRegistration();await r.update();}")
 page.wait_for_function("async()=>!!(await navigator.serviceWorker.getRegistration()).waiting",timeout=15000)
 page.evaluate("window.openUpdateCenter()")
 page.get_by_role('button',name='Actualizar ahora').tap(timeout=8000)
 v=''
 for _ in range(50):
  page.wait_for_timeout(250)
  try:
   v=page.evaluate(fast)
   if v=='natura-vida-v13-2-0' and page.evaluate("window.NATURA_APP_VERSION==='13.2.0'"):break
  except Error as e:
   if 'Execution context was destroyed' not in str(e):raise
 assert v=='natura-vida-v13-2-0'
 assert page.evaluate("window.NATURA_APP_VERSION==='13.2.0'")
 assert 'nv-safe-reload' in page.url
 diag=page.evaluate("()=>window.getAppUpdateDiagnosticsV833?.()?.last?.lastStatus")
 assert page.evaluate("localStorage.getItem('nv-local-test')")=='preserved'
 print('Botón Actualizar ahora: controlador',v,'recarga segura única; almacenamiento sintético conservado. Estado:',diag,flush=True)
 b.close()
