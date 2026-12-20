"""Prueba Chromium del acceso de cabecera y modo local; no contacta productores ni Supabase."""
import os
import pathlib
import re

from playwright.sync_api import sync_playwright

root = pathlib.Path(__file__).resolve().parents[1]
header = re.search(r'<header class="top nv771Top">.*?</header>', (root / "index.html").read_text(), re.S).group(0)
fixture = '<!doctype html><html lang="es"><head><base href="https://fixture.invalid/"><meta name="viewport" content="width=device-width, initial-scale=1"><style>' + (root / 'css/natura.css').read_text() + '</style></head><body class="nv10"><div id="app">' + header + '<main id="mainArea"><p>Inicio de prueba</p></main></div></body></html>'

with sync_playwright() as playwright:
    binary = os.environ.get('NV_CHROMIUM') or ('/usr/bin/chromium' if pathlib.Path('/usr/bin/chromium').exists() else None)
    browser = playwright.chromium.launch(executable_path=binary, args=['--no-sandbox', '--disable-dev-shm-usage'])
    page = browser.new_page(viewport={'width': 393, 'height': 852}, is_mobile=True, has_touch=True)
    page.set_default_timeout(4000)
    requests = []
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.route('https://fixture.invalid/js/ai-assistant.js?*', lambda route: (requests.append(route.request.url), route.fulfill(path=root/'js/ai-assistant.js', content_type='application/javascript')))
    page.set_content(fixture, wait_until='load')
    page.evaluate("""() => {
        const values = {};
        Object.defineProperty(window, 'localStorage', {value:{
            getItem:key=>values[key]??null,
            setItem:(key,value)=>{values[key]=String(value);},
            removeItem:key=>{delete values[key];}
        }});
        window.fetch=async()=>{window.externalCalls=(window.externalCalls||0)+1;throw Error('Sólo transporte local');};
        window.requireAuth=()=>!!window.AppState?.session;
        window.isAdmin=()=>window.AppState.session?.commercialRole==='central_admin';
        window.NATURA_ONLINE_CONFIG={externalAIEnabled:false};
    }""")
    for script in ('state.js','ui-helpers.js'):
        page.add_script_tag(content=(root/'js'/script).read_text())
    page.evaluate("""() => {
        AppState.session={onlineUserId:'qa-admin',commercialRole:'central_admin',statusCanonical:'activo'};
        AppState.currentTab='inicio';
        AppState.products=[{id:'oil',name:'Aceite de 100 ml',stock:2,status:'active',cost:10,publicPrice:25},{id:'removed',name:'Producto archivado',stock:0,status:'archived'},{id:'unknown',name:'Sin datos',stock:null,status:'active'}];
        AppState.purchaseOrders=[{id:'pending',status:'submitted'},{id:'paid',status:'paid'}];
        AppState.sales=[{id:'sold',date:Date.now(),total:75,items:[]},{id:'voided',date:Date.now(),total:99,voided:true,items:[]}];
        window.navigateTo=async tab=>{
            const main=document.getElementById('mainArea');
            if(tab==='asistente-ia'){
                await window.ensureAIAssistantModuleV9();
                AppState.currentTab=tab;
                window.renderAIAssistantV9();
            }else{
                AppState.currentTab=tab;
                main.innerHTML='<h2>Inicio</h2>';
            }
            window.dispatchEvent(new Event('nv:ai-route-changed'));
        };
    }""")
    page.add_script_tag(content=(root/'js/ai-loader.js').read_text())
    button=page.get_by_role('button', name='Abrir asistente Natura (modo local)', exact=True)
    assert button.is_visible() and requests==[], 'El acceso debe verse sin descargar el asistente.'
    assert button.locator('.nvAiCloudEye').count()==2
    assert button.locator('.nvAiCloudEye').first.evaluate('(el)=>getComputedStyle(el).animationName')=='nvAiCloudBlink'
    page.emulate_media(reduced_motion='reduce')
    assert button.locator('.nvAiCloudEye').first.evaluate('(el)=>getComputedStyle(el).animationName')=='none'
    assert button.locator('.nvAiCloudFloat').evaluate('(el)=>getComputedStyle(el).animationName')=='none'
    page.emulate_media(reduced_motion='no-preference')
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        box=button.bounding_box()
        assert box['width']>=44 and box['height']>=44 and box['x']+box['width']<=width
        assert page.locator('#topProfileButtonV771').is_visible()
    page.set_viewport_size({'width':393,'height':852})
    assert button.evaluate("(b)=>getComputedStyle(b).position")=='fixed'
    assert page.locator('#topProfileButtonV771').evaluate("(b)=>!b.parentElement.contains(document.getElementById('nvAiHeaderButton'))")
    page.add_script_tag(content=(root/'js/inbox.js').read_text())
    page.evaluate("""()=>{
      window.inboxFixtureRows=[
        {id:'own',title:'Visto solo desde el buzón',senderUserId:'someone',recipientUserId:'qa-admin',status:'unread'},
        {id:'foreign',title:'No autorizado',senderUserId:'someone',recipientUserId:'someone-else',status:'unread'},
        {id:'sent',title:'Mensaje enviado',senderUserId:'qa-admin',recipientRole:'Administrador',status:'unread'}
      ];
      window.DB={getAll:async()=>inboxFixtureRows};return refreshInboxBadge();
    }""")
    assert page.locator('#nvAiHeaderButton .nvAiCloudUnreadV131').inner_text()=='1'
    assert 'Visto solo' not in page.locator('#nvAiHeaderButton').inner_text()
    page.locator('#nvAiHeaderButton').tap()
    page.get_by_role('heading',name='Asistente Natura',exact=True).wait_for()
    assert page.locator('#nvAiInput').evaluate('(e)=>document.activeElement===e')
    assert page.get_by_role('button',name='1 mensaje sin leer · Abrir buzón').is_visible()
    page.evaluate("window.openInboxPanel=async()=>{window.openedInboxFixture=true;};")
    page.get_by_role('button',name='1 mensaje sin leer · Abrir buzón').tap()
    assert page.evaluate('openedInboxFixture')
    page.evaluate("inboxFixtureRows[0].status='read';refreshInboxBadge();")
    page.locator('#nvAiInboxNoticeV131').wait_for(state='hidden')
    print('Buzón del asistente: avisa solo del destinatario, abre buzón y borra contador al leer.')

    input_box=page.get_by_role('textbox',name='Consulta para el asistente')
    assert page.get_by_role('button',name='Dictar consulta').is_visible()
    assert not button.is_visible()
    assert not page.locator('#nvAiDashboardV824').is_visible()
    assert not page.get_by_role('button',name='Preparar operación').is_visible()
    box=input_box.bounding_box()
    assert box['y']+box['height']<=852
    assert page.locator('#nvAiChatEngineV131').inner_text()=='Modo local · Sin motor externo'
    tools=page.get_by_role('button',name='Herramientas del asistente')
    tools.click()
    assert page.get_by_role('dialog',name='Herramientas del asistente').is_visible()
    assert page.get_by_role('button',name='Preparar operación').is_visible()
    page.get_by_role('button',name='Cerrar herramientas').click()
    assert len(requests)==1 and page.evaluate('window.externalCalls||0')==0
    starter=page.get_by_role('group',name='Consultas rápidas')
    tools.click()
    starter.get_by_role('button',name='Ventas de hoy').click()
    page.locator('#nvAiFeed').get_by_text('Análisis de ventas',exact=True).wait_for()
    feed=page.locator('#nvAiFeed').inner_text()
    assert re.search(r'Bs\s+75\b',feed) and not re.search(r'Bs\s+99\b',feed), feed
    assert 'Faltan costos detallados' in feed and 'Margen estimado' not in feed
    page.wait_for_timeout(330)
    tools.click()
    starter.get_by_role('button',name='Stock crítico').click()
    page.locator('#nvAiFeed').get_by_text('Estado de inventario',exact=True).wait_for()
    assert 'Aceite de 100 ml: 2' in page.locator('#nvAiFeed').inner_text() and 'Producto archivado' not in page.locator('#nvAiFeed').inner_text()
    page.wait_for_timeout(330)
    tools.click()
    page.evaluate("() => {window.nv12AskBusinessV131=async q=>q.includes('mayoristas')?{intent:'wholesale_pending',answer:'2 pedidos mayoristas por entregar.',source:'supabase',checked_at:new Date().toISOString()}:null;}")
    starter.get_by_role('button',name='Pedidos').click()
    page.locator('#nvAiFeed').get_by_text('Pedidos por entregar',exact=True).wait_for()
    assert '2 pedidos mayoristas por entregar.' in page.locator('#nvAiFeed').inner_text()
    assert page.locator('#nvAiFeed').get_by_text('Supabase · verificado',exact=True).is_visible()
    assert not page.locator('#nv12CommandDialog[open]').count()
    page.evaluate("window.nv12AskBusinessV131=undefined")
    assert page.evaluate('window.externalCalls||0')==0
    page.evaluate("""() => {
        window.NATURA_ONLINE_CONFIG={externalAIEnabled:true};
        window.healthStatus='absent';
        window.testEngineCalls=[];
        window.getSupabaseClient=()=>({functions:{invoke:async (_,{body})=>{
            testEngineCalls.push(Object.keys(body));
            if(body.action==='health'){
                if(healthStatus==='unavailable')return {error:{message:'Servicio no disponible'}};
                return {data:{ok:true,configured:healthStatus==='healthy',migrationReady:true}};
            }
            return {data:{ok:true,answer:{title:'Respuesta simulada de prueba'}}};
        }}});
    }""")
    page.evaluate('window.__nvAiV840.checkEngine(true)')
    assert page.locator('#nvAiChatEngineV131').inner_text()=='Modo local · Sin motor externo'
    page.evaluate('window.healthStatus="unavailable";window.__nvAiV840.checkEngine(true)')
    assert page.locator('#nvAiChatEngineV131').inner_text()=='Motor no disponible'
    page.wait_for_timeout(330)
    page.locator('#nvAiInput').fill('¿Cuántas ventas tengo esta semana?')
    page.locator('#nvAiSend').click()
    page.locator('#nvAiFeed').get_by_text('Ventas sin verificar',exact=True).wait_for()
    assert page.locator('#nvAiChatEngineV131').inner_text()=='Motor no disponible'
    page.evaluate('window.healthStatus="healthy";window.__nvAiV840.checkEngine(true)')
    assert page.locator('#nvAiChatEngineV131').inner_text()=='Motor por verificar'
    page.wait_for_timeout(330)
    page.locator('#nvAiInput').fill('¿Cómo mejoro mi negocio este mes?')
    page.locator('#nvAiSend').click()
    page.get_by_text('Respuesta simulada de prueba',exact=True).wait_for()
    assert page.locator('#nvAiChatEngineV131').inner_text()=='Motor conectado'
    assert all(fields==['action'] for fields in page.evaluate('testEngineCalls'))
    page.evaluate('window.NATURA_ONLINE_CONFIG={externalAIEnabled:false}')
    assert button.count()==0
    page.evaluate("window.nv12IsInventoryCommand=q=>q.startsWith('Aumenta');window.nv12OpenCommand=(q,done)=>{window.finishStockFixture=()=>done({request_id:'fixture-stock-1',kind:'stock',product_name:'Aceite de prueba',before:0,after:13,available_before:-4,available_after:9},q);return true;};")
    page.locator('#nvAiInput').fill('Aumenta trece frascos de prueba')
    page.locator('#nvAiSend').tap()
    page.locator('#nvAiFeed').get_by_text('Aumenta trece frascos de prueba',exact=True).wait_for()
    assert not page.locator('#nvAiFeed').get_by_text('Guardado en Supabase',exact=True).count()
    page.evaluate("finishStockFixture();finishStockFixture();")
    assert page.locator('#nvAiFeed').get_by_text('Guardado en Supabase',exact=True).count()==1
    assert '−4 unidades → 9 unidades' in page.locator('#nvAiFeed').inner_text()
    assert page.locator('#nvAiInput').input_value()==''
    page.get_by_role('button',name='Chats',exact=True).tap()
    page.get_by_text('Chat actual',exact=True).wait_for()
    page.get_by_role('button',name='Nueva conversación',exact=True).tap()
    page.get_by_role('button',name='Chats',exact=True).tap()
    page.get_by_role('button',name='Abrir',exact=True).first.tap()
    assert page.locator('#nvAiFeed').get_by_text('Guardado en Supabase',exact=True).count()==1
    page.locator('#nvAiInput').fill('Prepará un envío a un representante de La Paz')
    page.locator('#nvAiSend').tap()
    page.get_by_text('Revisar envío a representante',exact=True).wait_for()
    assert page.get_by_role('button',name='Abrir Pedidos y cobros').is_visible()
    assert 'No moví stock ni envié nada.' in page.locator('#nvAiFeed').inner_text()
    print('La orden de despacho se distingue de una venta y no produce cambios.')
    page.wait_for_timeout(325)
    page.locator('#nvAiInput').fill('Prepara una venta de dos frascos de 200 ml para un representante en La Paz. Nota: Envío lunes')
    page.locator('#nvAiSend').tap()
    page.get_by_text('Revisar pedido a representante',exact=True).wait_for()
    assert page.get_by_role('button',name='Revisar borrador').is_visible()
    assert not page.get_by_text('Forma de pago',exact=True).count()

    page.evaluate("""()=>{
        AppState.clients=[{id:'b',name:'Maria Paz'}];window.openClientForm=id=>{window.testClientEdit=id;};
        window.nv12AskBusinessV131=async()=>({intent:'client_search',answer:'Encontré 2 coincidencias',source:'supabase',checked_at:new Date().toISOString(),client_matches:[{id:'a',name:'María López',description:'La Paz'},{id:'b',name:'Maria Paz',description:'Santa Cruz'}]});
        window.getSupabaseClient=()=>({from:()=>({select:()=>({in:async()=>({data:[{id:'a',customer_type:'wholesale'},{id:'b',customer_type:'unit'}]}),eq:(key,id)=>({maybeSingle:async()=>({data:{id,name:id==='b'?'Maria Paz':'María López',city:'Santa Cruz'}})})})})});
        window.openSheet=(html,bind)=>{const overlay=document.createElement('section');overlay.id='readOnlyClientFixture';overlay.innerHTML=html;document.body.append(overlay);bind(overlay,()=>overlay.remove());};
    }""")
    page.locator('#nvAiInput').fill('Busca clientes con María')
    page.locator('#nvAiSend').tap()
    found=page.get_by_role('group',name='Fichas encontradas')
    found.wait_for()
    assert not page.locator('#readOnlyClientFixture').count()
    assert found.get_by_role('button',name=re.compile('María López')).get_by_role('img',name='Mayorista').is_visible()
    assert found.get_by_role('button',name=re.compile('Maria Paz')).get_by_role('img',name='Mayorista').count()==0
    found.get_by_role('button',name=re.compile('Maria Paz')).tap()
    assert page.locator('#readOnlyClientFixture').get_by_role('heading',name=re.compile('Maria Paz')).is_visible()
    assert 'Todavía no se modificó ningún dato' in page.locator('#readOnlyClientFixture').inner_text()
    assert page.locator('#readOnlyClientFixture').get_by_text('Santa Cruz',exact=True).is_visible()
    assert page.get_by_role('button',name='Ubicar en el mapa').is_visible()
    assert not page.evaluate('window.testClientEdit')
    page.get_by_role('button',name='Editar ficha').tap()
    assert page.evaluate('window.testClientEdit')=='b'
    page.wait_for_timeout(320)
    page.evaluate("() => { window.nv12AskBusinessV131=async()=>{throw Error('sin red')}; }")
    page.locator('#nvAiInput').fill('Buscar Juan')
    page.locator('#nvAiSend').tap()
    page.get_by_text('No pude verificar la búsqueda',exact=True).wait_for()
    assert 'Resultado: 0' not in page.locator('#nvAiFeed').inner_text()

    page.wait_for_timeout(320)
    page.evaluate("""window.nv12AskBusinessV131=async q=>{
        if(q!=='Busca clientes con Juan')return {intent:'unsupported'};
        return {intent:'client_search',answer:'Juan está vinculado a Juan Mamani',source:'supabase',checked_at:new Date().toISOString()};
    };""")
    page.locator('#nvAiInput').fill('Buscar Juan')
    page.locator('#nvAiSend').tap()
    page.get_by_text('Juan está vinculado a Juan Mamani',exact=True).wait_for()

    page.evaluate("window.NATURA_ONLINE_CONFIG.assistantReadOnly=true;window.NATURA_ONLINE_CONFIG.externalAIEnabled=true;window.nv131AskReadAssistant=async()=>({intent:'unsupported',answer:'El asistente solo consulta',source:null});window.nv12OpenCommand=()=>{throw Error('La vista de solo lectura no debe abrir órdenes');};window.renderAIAssistantV9();")
    assert not page.get_by_role('button',name='Herramientas del asistente').is_visible()
    page.locator('#nvAiInput').fill('Aumenta trece unidades de aceite de cien')
    page.locator('#nvAiSend').tap()
    page.locator('#nvAiFeed').get_by_text('El asistente solo consulta',exact=True).wait_for()
    assert page.locator('[data-ai-action]').count()==0
    page.evaluate("window.NATURA_ONLINE_CONFIG.assistantReadOnly=false;window.NATURA_ONLINE_CONFIG.externalAIEnabled=false;")
    print('Solo lectura: bloquea controles operativos incluso si el motor externo está habilitado.')
    print('Chats: orden y comprobante deduplicado, archivo y recuperación visibles.')
    page.get_by_role('button',name='Volver',exact=True).click()
    button.wait_for()
    for restriction in ('pendingApproval=true','sessionDegraded=true','statusCanonical="bloqueado"','commercialRole="field_seller"'):
        page.evaluate(f'AppState.session.{restriction};window.dispatchEvent(new Event("nv:ai-route-changed"))')
        assert button.count()==0
        page.evaluate('AppState.session={onlineUserId:"qa-admin",commercialRole:"central_admin",statusCanonical:"activo"};window.dispatchEvent(new Event("nv:ai-route-changed"))')
        assert button.count()==1
    page.evaluate('AppState.session=null;document.getElementById("mainArea").innerHTML="<section class=loginShell>Entrar</section>"')
    button.wait_for(state='detached')
    assert not errors, errors
    print('Nubecita IA: 320/393/768 px, animación reducida, permisos y carga al tocar; ventas sin anuladas, stock, pedidos locales y cuatro estados del motor con respaldo sin datos externos.')
    browser.close()
