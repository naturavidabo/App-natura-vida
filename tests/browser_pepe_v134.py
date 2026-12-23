"""Browser test with fictitious sources, no network or real business records."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    page.set_default_timeout(5000)
    page.route('**/*',lambda r:r.abort())
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.set_content('<meta name="viewport" content="width=device-width, initial-scale=1"><main id="mainArea"></main>')
    page.add_style_tag(content=(root/'css/interface-v133.css').read_text())
    page.evaluate("""()=>{window.AppState={session:{onlineUserId:'admin',statusCanonical:'activo'}};window.requireAuth=()=>true;window.isAdmin=()=>true;window.calls=[];window.navigateTo=tab=>{window.destination=tab};window.nv12AskBusinessV131=async q=>{calls.push(q);const checked_at=new Date().toISOString();return {intent:'business_overview',sections:[{intent:'sales_today',source:'supabase',checked_at,answer:'Ventas hoy ficticias'},{intent:'sales_today',source:'supabase',checked_at,answer:'Ventas mes ficticias'},{intent:'receivables_open',source:'supabase',checked_at,pending_bob:100,answer:'Cuentas ficticias'},{intent:'low_stock',source:'supabase',checked_at,count:2,partial:true,answer:'Stock parcial'},{intent:'delivery_readiness',source:null,answer:'No verificado'}]}};window.nv13ReadWorkspace=async()=>({source:'supabase',checked_at:new Date().toISOString(),counts:{web:2,whatsapp:0,errors:1},configuration:{web:true}});window.NV133Finance={report:()=>({cost:120,margin:30,issues:1})};}""")
    page.add_script_tag(content=(root/'js/pepe-director.js').read_text())
    page.evaluate('NV134Director.open()')
    page.get_by_text('2 de 4 áreas con lectura completa.',exact=True).wait_for()
    assert page.get_by_text('Stock parcial',exact=True).is_visible()
    assert page.get_by_text('Sin verificar',exact=True).is_visible()
    assert page.get_by_text('Revisar integridad financiera',exact=True).is_visible()
    for width in [320,393,768]:
        page.set_viewport_size({'width':width,'height':852})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.get_by_role('button',name='Clientes',exact=True).click()
    assert page.evaluate('window.destination')=='clientes'
    page.evaluate('NV134Director.open()')
    page.get_by_text('2 de 4 áreas con lectura completa.',exact=True).wait_for()
    page.evaluate('AppState.session.onlineUserId="other"')
    page.locator('#nv134Director').wait_for(state='detached')
    assert not errors,errors
    browser.close()
print('Pepe director en Chromium: datos parciales, prioridades, navegación, anchos móviles y aislamiento de sesión.')
