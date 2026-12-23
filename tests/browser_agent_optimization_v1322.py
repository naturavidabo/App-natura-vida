"""Real browser, mocked authenticated Edge API. No external requests or production data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
import os
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM') or ('/usr/bin/chromium' if Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    page.set_default_timeout(3000)
    page.route('**/*',lambda r:r.abort())
    page.set_content('<main id="mainArea"></main>')
    page.evaluate('''()=>{window.calls=[];window.AppState={session:{onlineUserId:'admin',commercialRole:'central_admin'}};window.isAdmin=()=>AppState.session.commercialRole==='central_admin';window.NATURA_ONLINE_CONFIG={supabaseUrl:'https://fixture.invalid',supabaseAnonKey:'fixture',agentGeminiIntentEnabled:true};window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{user:{id:AppState.session.onlineUserId},access_token:'fixture'}}})}});Object.defineProperty(navigator,'onLine',{value:true});window.fetch=async(url,o)=>{const b=JSON.parse(o.body);calls.push(b);let data={};if(b.action==='propose_command')data={draft:{kind:'stock',product_id:'oil',product_name:'Aceite de coco de 100 ml',sku:'COCO100',before:10,after:30,delta:20,committed:3,available_before:7,available_after:27,request_id:'12345678-1234-4123-8123-123456789abc',approval_token:'a'.repeat(64),approval_expires:Date.now()+60000},can_apply:true};else if(b.action==='apply_command')data={result:{...b,movement_id:'fixture-move'}};else if(b.action==='business_query')data={intent:'business_overview',answer:'Resumen ficticio',source:'supabase',checked_at:new Date().toISOString()};return new Response(JSON.stringify(data),{status:200});};}''')
    # Use a real origin so localStorage is available, but keep all network intercepted.
    # On about:blank localStorage can be unavailable. Supply a storage mock explicitly.
    page.evaluate('''()=>{const m=new Map();Object.defineProperty(window,'localStorage',{value:{getItem:k=>m.get(k)||null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}});}''')
    page.add_style_tag(content=(root/'css/natura.css').read_text())
    page.add_script_tag(content=(root/'js/agent-center.js').read_text())
    assert page.evaluate('nv12IsInventoryCommand("Necesito que ingreses veinte frascos de aceite de coco de 100 ml")')
    page.evaluate('nv12OpenCommand("Ingresa 20 aceites de coco de 100 ml")')
    page.locator('#nv12Confirm').wait_for()
    assert page.locator('#nv12Draft dl dd').all_text_contents()==['10 unidades','3 unidades','7 unidades','+20 unidades','30 unidades','27 unidades']
    assert page.evaluate('calls.filter(x=>x.action==="apply_command").length')==0
    for width in [320,393,768]:
        page.set_viewport_size({'width':width,'height':852})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    page.set_viewport_size({'width':393,'height':852})
    page.locator('#nv12Cancel').click()
    assert page.evaluate('calls.filter(x=>x.action==="apply_command").length')==0
    page.locator('#nv12Prepare').click();page.locator('#nv12Confirm').wait_for();page.locator('#nv12Confirm').click()
    page.wait_for_function('document.querySelector("#nv12CommandStatus").textContent.includes("Guardado en Supabase")')
    assert page.evaluate('calls.filter(x=>x.action==="apply_command").length')==1
    assert page.evaluate('calls.find(x=>x.action==="apply_command").approval_token.length')==64
    assert page.evaluate('calls.find(x=>x.action==="apply_command").confirmed')
    page.evaluate('document.querySelector("#nv12CommandDialog").close()')
    assert page.evaluate('nv12AskBusinessV131("Cómo marcha mi negocio").then(x=>x.intent)')=='business_overview'
    assert page.evaluate('calls.at(-1).allow_gemini')
    page.evaluate('AppState.session.commercialRole="field_seller";nv12OpenCommand("Ingresa 20 aceites de coco de 100 ml")')
    assert not page.locator('#nv12CommandDialog').is_visible()
    browser.close()
print('Chromium móvil: lenguaje natural, 6 saldos, rechazo sin escritura, firma enviada al confirmar, consulta híbrida, permisos y anchos 320/393/768.')
