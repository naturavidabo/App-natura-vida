"""Exercise the actual Pedidos navigation against a deliberately failing auxiliary module."""
import os, pathlib
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
 page=b.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
 page.set_content('<nav id="bottomNav"><button data-tab="pedidos" onclick="navigateTo(\'pedidos\')">Pedidos</button></nav><main id="mainArea"></main><button id="fabAdd"></button>')
 page.evaluate("""()=>{
   window.$=s=>document.querySelector(s);window.$all=s=>Array.from(document.querySelectorAll(s));
   window.AppState={currentTab:'inventario',session:{commercialRole:'central_admin'}};
   window.requireAuth=()=>true;window.isAdmin=()=>true;
   window.integrationStarts=0;window.ensureIntegrationV771ModuleV9=async()=>{integrationStarts++;throw Error('integration down')};
   window.ensureOrdersV7ModuleV9=()=>new Promise((_,reject)=>{window.failOrdersLoad=reject});
 }""")
 page.add_script_tag(content=(root/'js/navigation-shell.js').read_text())
 page.locator('[data-tab=pedidos]').tap()
 assert page.get_by_role('heading',name='Pedidos y cobros').is_visible()
 assert page.get_by_role('status').inner_text()=='Cargando pedidos…'
 page.evaluate("failOrdersLoad(Error('descarga falló'))")
 page.get_by_role('button',name='Reintentar',exact=True).wait_for()
 page.evaluate("""()=>{window.ensureOrdersV7ModuleV9=async()=>{window.renderAdminOrdersInbox=async()=>{document.querySelector('#mainArea').innerHTML='<h1>Pedidos y cobros</h1><button>Clientes mayoristas</button><button>Representantes</button>'}}}""")
 page.get_by_role('button',name='Reintentar',exact=True).tap()
 assert page.get_by_role('button',name='Clientes mayoristas').is_visible()
 assert page.get_by_role('button',name='Representantes').is_visible()
 assert page.evaluate('integrationStarts')==0
 print('Pedidos: abre inmediatamente, muestra fallo de descarga, reintenta y no depende del módulo auxiliar.')
 b.close()
