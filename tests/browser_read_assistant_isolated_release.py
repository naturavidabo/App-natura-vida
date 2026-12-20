"""Use the actual HTML, with failed optional module and an unchanged active worker."""
import json
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from pathlib import Path
from playwright.sync_api import sync_playwright
candidate=Path(__file__).resolve().parents[1]
stable=candidate.parent/'production'
for path in ['service-worker.js','js/app-update.js','manifest.json','app-version.json','js/sales.js','js/lazy-assets.js','js/v9-ai-bridge.js']:
    assert (candidate/path).read_bytes()==(stable/path).read_bytes(),path
class H(SimpleHTTPRequestHandler):
    def __init__(self,*a,**kw):super().__init__(*a,directory=str(candidate),**kw)
    def log_message(self,*_):pass
    def do_GET(self):
        if self.path.startswith('/js/nv-read-assistant.js'):
            self.send_error(503);return
        super().do_GET()
srv=ThreadingHTTPServer(('127.0.0.1',0),H)
Thread(target=srv.serve_forever,daemon=True).start()
url=f'http://127.0.0.1:{srv.server_port}/'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/tmp/chromium',args=['--no-sandbox'])
    c=b.new_context(viewport={'width':390,'height':800},is_mobile=True)
    c.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    pg=c.new_page()
    with pg.expect_response(lambda r:'nv-read-assistant.js?' in r.url and r.status==503,timeout=10000):pg.goto(url,wait_until='domcontentloaded')
    pg.wait_for_function("navigator.serviceWorker.controller?.scriptURL.includes('10.1.10')",timeout=12000)
    assert pg.evaluate("typeof window.AppState==='object' && typeof window.refreshAIFabBridgeV9==='function'")
    assert pg.get_by_role('button',name='Consultas',exact=True).count()==0
    assert not pg.get_by_text('No se pudo abrir la copia instalada.',exact=False).is_visible()
print('PASS: worker y ventas intactos; módulo opcional 503 no impide cargar la interfaz anterior.')
