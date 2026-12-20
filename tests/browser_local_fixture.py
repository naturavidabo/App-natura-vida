"""Chromium: módulos reales con catálogo y backend ficticios; no usa Supabase real.
Ejecutar: python tests/browser_local_fixture.py (playwright + chromium instalado).
"""
import json, pathlib, uuid, os
from playwright.sync_api import sync_playwright
root=pathlib.Path(__file__).resolve().parents[1]
fixture='''<!doctype html><html lang="es"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/natura.css"></head><body class="nv10"><div id="app"><main id="mainArea"></main><button id="fabAdd"></button><nav class="bottom" id="bottomNav"></nav></div><script src="/js/db.js"></script><script src="/js/ui-helpers.js"></script><script src="/js/state.js"></script><script src="/js/products.js"></script><script src="/js/clients.js"></script><script src="/js/sales.js"></script><script src="/js/documents.js"></script><script>window.isAdmin=()=>AppState.session.commercialRole==='central_admin';window.isReseller=()=>false;window.requireAuth=()=>true;window.canOperate=()=>true;window.NATURA_ONLINE_CONFIG={supabaseUrl:location.origin,supabaseAnonKey:'fixture',externalAIEnabled:false};AppState.session={onlineUserId:'admin',commercialRole:'central_admin',statusCanonical:'activo'};AppState.products=[{id:'oil',name:'Aceite de 100 ml',category:'Aceites',sku:'NV-100',cost:25,publicPrice:60,marketPrice:50,resellerPrice:40,stock:10,status:'active'}];AppState.sales=[{id:'sale-fixture',documentNumber:'REC-PRUEBA',receiptNumber:'REC-PRUEBA',clientName:'Cliente ficticio',total:60,amountPaid:20,pendingBalance:40,date:Date.now(),paymentMethod:'cash',items:[{productId:'oil',productName:'Aceite de 100 ml',qty:1,unitPrice:60,subtotal:60}]}];window.getSupabaseClient=()=>({auth:{getSession:async()=>({data:{session:{user:{id:AppState.session.onlineUserId},access_token:AppState.session.onlineUserId}}})}});window.syncCloudProductByIdV9=async()=>true;window.adjustSalePaymentRemote=async(id,paid,note)=>{window.paymentCalls=(window.paymentCalls||[]).concat([{id,paid,note}]);return {ok:true}};window.navigateTo=tab=>window.lastNav=tab;renderInventario();</script><script src="/js/intelligent-workspace.js"></script><script src="/js/tech-supervisor.js"></script><script src="/js/agent-center.js"></script><script src="/js/agent-orchestrator.js"></script></body></html>'''
# El navegador aislado de esta sesión bloquea navegación HTTP/file. Cargar archivos
# locales como contenido y sustituir únicamente transporte, identidad y almacenamiento.
import re,base64
fixture=re.sub(r'<script src="/([^"]+)"></script>',lambda m:'<script>'+ (root/m.group(1)).read_text().replace('</script','<\\/script')+'</script>',fixture)
fixture=fixture.replace('<link rel="stylesheet" href="/css/natura.css">','<style>'+(root/'css/natura.css').read_text()+'</style>')
logo='data:image/jpeg;base64,'+base64.b64encode((root/'img/brand/natura-vida-logo.jpeg').read_bytes()).decode()
fixture=fixture.replace('renderInventario();</script>',f'AppState.settings.logo={json.dumps(logo)};renderInventario();</script>')
fixture=fixture.replace('supabaseUrl:location.origin','supabaseUrl:"https://fixture.invalid"')
state={'stock':10,'price':60,'writes':0,'movements':0,'cut':False,'requests':{},'ids':[]}
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('NV_CHROMIUM') or ('/usr/bin/chromium' if pathlib.Path('/usr/bin/chromium').exists() else None),args=['--no-sandbox','--disable-dev-shm-usage'])
    page=browser.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True,device_scale_factor=2,user_agent='Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/136.0.0.0 Mobile Safari/537.36')
    page.set_default_timeout(4000)
    errors=[];page.on('pageerror',lambda e:errors.append(str(e)));page.on('dialog',lambda d:d.dismiss())
    def backend(body,token):
        action=body.get('action'); answer={}
        if token!='Bearer admin':return {'status':403,'data':{'error':'Administrador central requerido'}}
        if action=='workspace':answer={'source':'supabase','checked_at':'2026-12-18T22:00:00Z','products':[{'id':'oil','name':'Aceite de 100 ml','sku':'NV-100','public_price':state['price'],'stock':3},{'id':'other','name':'Aceite de 100 ml','sku':'NV-B','public_price':80,'stock':9}],'counts':{'web':2,'whatsapp':3,'errors':1,'operations':2},'configuration':{'writes':True,'web':True,'web_chat':True,'whatsapp':False,'meta_credentials_present':False}}
        elif action=='commercial_list':
            answer={'sources':[{'id':'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee','channel':'web','kind':'order','created_at':'2026-12-18T22:00:00Z','data':{'name':'Cliente ficticio','phone':'70000000','items':[{'id':'oil','name':'Aceite de 100 ml','quantity':2,'unit_price':60}],'total':120}}], 'orders':[], 'products':[], 'page':0}
        elif action=='overview':answer={'products':[],'inbox':[],'diagnostics':[],'audit':[]}
        elif action=='propose_command':
            q=body['question']; stock=q.startswith(('Agrega','Aumenta'));delta=15 if q.startswith('Aumenta') else 5;amb='ambiguo' in q
            if 'comprometido' in q:answer={'draft':{'kind':'stock','product_id':'oil','product_name':'Aceite de 200 ml','sku':'NV-200','before':0,'after':13,'delta':13,'committed':4,'available_before':-4,'available_after':9,'request_id':str(uuid.uuid4())}}
            elif amb and not body.get('selected_id'):answer={'question':'Confirma cuál producto exacto deseas modificar.','choices':[{'id':'oil','name':'Aceite de 100 ml','sku':'NV-100'},{'id':'other','name':'Aceite de 100 ml','sku':'NV-B'}]}
            else:answer={'draft':{'kind':'stock' if stock else 'price','product_id':'oil','product_name':'Aceite de 100 ml','sku':'NV-100','before':state['stock'] if stock else state['price'],'after':state['stock']+delta if stock else 75.5,'delta':delta if stock else None,'request_id':str(uuid.uuid4())}}
        elif action=='apply_command':
            assert body['confirmed'] is True;rid=body['request_id'];state['ids'].append(rid)
            if rid not in state['requests']:
                k=body['kind'];state[k]=body['after'];state['writes']+=1;state['movements']+=k=='stock';state['requests'][rid]={**body,'movement_id':rid if k=='stock' else None}
            answer={'result':state['requests'][rid]}
            if state['cut']:state['cut']=False;return {'cut':True}
        elif action=='command_status':answer={'result':state['requests'].get(body['request_id'])}
        else:answer={'ok':True}
        return {'status':200,'data':answer}
    page.expose_function('fixtureBackend',backend)
    page.route('**/*',lambda r:r.abort())
    # Mantener almacenamiento simulado entre aperturas; sin origen HTTP real.
    page.evaluate("() => {const store={};Object.defineProperty(window,'localStorage',{value:{getItem:k=>store[k]??null,setItem:(k,v)=>{store[k]=String(v)},removeItem:k=>{delete store[k]}}});window.fetch=async(url,opts)=>{if(String(url).startsWith('data:'))return new Response(await (await (new XMLHttpRequest())).response);if(!String(url).includes('/functions/v1/nv-agent/'))throw Error('red bloqueada en fixture');const x=await fixtureBackend(JSON.parse(opts.body),opts.headers.Authorization);if(x.cut)throw Error('Conexión interrumpida');return {ok:x.status<400,status:x.status,json:async()=>x.data};};if(!crypto.randomUUID)crypto.randomUUID=()=>{const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;const h=Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');return h.slice(0,8)+'-'+h.slice(8,12)+'-'+h.slice(12,16)+'-'+h.slice(16,20)+'-'+h.slice(20)};}")
    page.set_content(fixture,wait_until='load');page.locator('.invCard').wait_for();page.locator('.editBtn').click();page.locator('#f_stock').wait_for();assert page.locator('#f_stock').input_value()=='10';page.locator('#cancelForm').click();assert page.locator('.overlay').count()==0
    print('Inventario: botón Editar abre formulario con stock correcto; Cancelar cierra sin guardar.')
    page.evaluate('''()=>{window.stockFixtureSb=window.getSupabaseClient;AppState.products.push({id:'stock-negative',stock:0,name:'Aceite comprometido',category:'Aceites',status:'active'});window.getSupabaseClient=()=>({rpc:async name=>({data:name==='nv131_inventory_balance'?{oil:13,'stock-negative':-4}:null})});renderInventario()}''')
    page.locator('[data-id="stock-negative"] .stockPill').get_by_text('Stock · −4',exact=True).wait_for()
    assert page.locator('[data-id="oil"] .stockPill').inner_text()=='Stock · 13'
    assert page.locator('[data-nv-stock-low]').inner_text()=='1'
    page.evaluate("AppState.products.pop();window.getSupabaseClient=stockFixtureSb;renderInventario()")
    print('Inventario y stock bajo: saldo verificado de −4 y 13, una alerta, sin cambiar stock físico.')

    page.evaluate("AppState.sales.push({id:'old-delivery',documentNumber:'002',clientName:'Cliente anterior de prueba',hasBackorder:true,backorders:{oil:6},date:Date.now(),items:[]});renderVender()")
    assert page.locator('#nv11BackorderChip').count()==0
    page.locator('#salesRecentV11').click()
    page.get_by_role('button',name='Entregas de ventas anteriores · 6 unidades').click()
    assert page.get_by_role('heading',name='Por entregar').is_visible()
    assert page.get_by_role('button',name='Entregar ahora: Cliente anterior de prueba · 002').is_visible()
    page.locator('.overlay #closeSheet').click()
    page.evaluate("AppState.sales.pop();renderVender()")
    print('Ventas: el contador anterior no aparece en venta nueva y sigue disponible en Historial.')
    page.add_script_tag(content=(root/'js/inbox.js').read_text())
    page.evaluate('''() => {
      window.inboxOldDbGetAll=DB.getAll;
      window.isOnlineConfigured=()=>false;
      DB.getAll=async()=>[{id:'read-msg',title:'Aviso leído',status:'read',recipientRole:'Administrador'}, {id:'unread-msg',title:'Aviso pendiente',status:'unread',recipientRole:'Administrador'}];
    }''')
    page.evaluate('void openInboxPanel()')
    page.get_by_role('button',name='No leídos',exact=True).click()
    assert page.get_by_text('Aviso pendiente',exact=True).is_visible()
    assert not page.get_by_text('Aviso leído',exact=True).is_visible()
    page.locator('#nv131InboxToneSelect').select_option('clear')
    page.get_by_role('button',name='Probar',exact=True).click()
    assert page.get_by_text('Tono de prueba.',exact=True).is_visible()
    page.get_by_role('button',name='Activar sonido',exact=True).click()
    page.get_by_role('button',name='Silenciar',exact=True).wait_for(timeout=3000)
    page.evaluate("notifyIncomingInboxV131({eventType:'INSERT',new:{id:'new-test',title:'Aviso entrante',sender_user_id:'seller',recipient_role:'Administrador'}})")
    assert page.get_by_text('Aviso entrante',exact=True).is_visible()
    page.get_by_role('button',name='Silenciar',exact=True).click()
    page.get_by_role('button',name='Activar sonido',exact=True).wait_for()
    page.locator('.overlay #closeSheet').click()
    page.evaluate("DB.getAll=inboxOldDbGetAll")
    print('Buzón móvil: filtros, aviso nuevo sin recargar y control Activar/Silenciar.')
    assert page.locator('.salesCleanHeader .nv131WholesalePriceBadge').count()==0
    page.locator('button[data-type=market]').click()
    assert page.locator('.salesCleanHeader .nv131WholesalePriceBadge').inner_text()=='Precio mayorista'
    assert page.locator('.salesCleanHeader').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(237, 247, 239)'
    page.locator('.qtyPlus').click()
    assert page.locator('#cartBar.nv131WholesaleTone .nv131WholesalePriceBadge').is_visible()
    page.locator('#goToCheckout').click()
    assert page.locator('.nv131CheckoutTone').is_visible()
    page.locator('#ck_clientname').fill('María de prueba')
    page.locator('#ck_clientphone').fill('+591 71234567')
    assert page.locator('#ckClientWaV723 svg').is_visible()
    page.locator('#ckClientWaV723').click()
    chooser=page.get_by_role('dialog',name='Abrir conversación')
    assert chooser.is_visible()
    assert ';package=com.whatsapp;' in chooser.get_by_role('link',name='WhatsApp',exact=True).get_attribute('href')
    business=chooser.get_by_role('link',name='WhatsApp Business',exact=True).get_attribute('href')
    assert ';package=com.whatsapp.w4b;' in business and 'phone=59171234567' in business
    assert 'Mar%C3%ADa' in business and 'play.google.com' in business
    chooser.get_by_role('button',name='Cerrar').click()
    assert not chooser.is_visible() and page.locator('#ck_clientname').input_value()=='María de prueba'
    print('WhatsApp: logo y dos apps al elegir; cierre conserva el pedido y no abre enlaces por sí solo.')
    page.locator('#closeSheet').click()
    page.locator('.qtyMinus').click()
    page.locator('button[data-type=unit]').click()
    assert page.locator('.salesCleanHeader .nv131WholesalePriceBadge').count()==0
    assert page.locator('.salesCleanHeader .nv131UnitPriceBadge').inner_text()=='Precio unitario'
    assert page.locator('.salesCleanHeader').evaluate('e=>getComputedStyle(e).backgroundColor')=='rgb(246, 247, 235)'
    page.locator('.qtyPlus').first.click()
    assert page.locator('#cartBar.nv131UnitTone .nv131UnitPriceBadge').is_visible()
    page.locator('#goToCheckout').click()
    assert page.locator('.nv131CheckoutTone.nv131UnitTone').get_by_text('Precio unitario').is_visible()
    page.locator('#closeSheet').click()
    page.locator('.qtyMinus').first.click()
    pixels=page.evaluate("""async ()=>{
        const palette=async(type,kind='sale')=>{
          const canvas=await window.buildV7ReceiptCanvas({...AppState.sales[0],type},kind);
          return [...canvas.getContext('2d').getImageData(5,5,1,1).data];
        };
        return [await palette('unit'),await palette('market'),await palette('unit','sale-note')];
    }""")
    assert pixels==[[241,244,231,255],[247,251,248,255],[247,251,248,255]], pixels
    print('Modo de venta: tonos distintos en cabecera, carrito, confirmación y recibo; nota de venta intacta.')
    page.add_script_tag(content=(root/'js/orders.js').read_text())
    page.evaluate('''() => {
        window.savedDraftSb=getSupabaseClient;
        window.activeRepresentativesV7=async()=>[{id:'r1',full_name:'Ana Prueba',city:'La Paz',commercial_role:'commercial_representative'},{id:'admin2',full_name:'No elegible',city:'La Paz',commercial_role:'support'}];
        window.getSupabaseClient=()=>({rpc:async(name)=>({data:name==='nv131_inventory_balance'?{oil:7}:null})});
        window.adminCreateDirectOrderV7=()=>{throw Error('El borrador no debe registrar ventas');};
    }''')
    page.evaluate("void openRepresentativeDraftV131('Prepara un pedido para representante de La Paz con dos frascos de aceite de 100 ml')")
    page.get_by_role('heading',name='Borrador para representante').wait_for()
    assert page.locator('#v7DirectRep').input_value()=='r1'
    assert page.locator('[data-direct=oil]').input_value()=='2'
    assert '7 disponibles' in page.locator('[data-direct-price=oil]').inner_text()
    assert not page.locator('#v7CreateDirectSale').count()
    page.get_by_role('button',name='Cerrar borrador').click()
    page.evaluate("void openRepresentativeDraftV131('Prepara una venta de dos frascos de aceite de 100 ml para un representante en La Paz. Nota: Envío lunes')")
    page.get_by_role('heading',name='Borrador para representante').wait_for()
    assert page.locator('#v7DirectRep').input_value()=='r1'
    assert page.locator('[data-direct=oil]').input_value()=='2'
    assert page.locator('#v7DirectNote').input_value()=='Envío lunes'
    assert not page.locator('#v7CreateDirectSale').count()

    page.get_by_role('button',name='Cerrar borrador').click()
    page.evaluate("window.getSupabaseClient=savedDraftSb")
    print('Borrador de representante: destinatario, cantidad y stock; no registra nada.')

    page.evaluate('''() => {
      window.originalGetSbForOrders=getSupabaseClient;
      window.originalDbGetAllForOrders=DB.getAll;
      window.refreshOrdersV7=async()=>{};
      window.getSupabaseClient=()=>({from: name=>({select:()=>({order:()=>({limit:async()=>({data: name==='nvwh_orders'? [{id:'order-demo',name:'Cliente mayorista de prueba',status:'pending',lines:[{id:'oil',qty:2,price:50}]}]:[]})})})})});
      DB.getAll=async name=>name==='purchaseOrders'?[{id:'rep-fixture',status:'submitted',createdAt:Date.now(),representativeName:'Representante de prueba',total:80}]:[];
    }''')
    page.evaluate('void renderAdminOrdersInbox()')
    page.get_by_role('heading',name='Pedidos y cobros').wait_for()
    assert page.get_by_text('Cliente mayorista de prueba').is_visible()
    assert page.get_by_role('button',name='Compartir pedido').is_visible()
    page.get_by_role('button',name='Representantes',exact=True).click()
    page.get_by_text('Representante de prueba',exact=True).wait_for()
    assert page.get_by_role('button',name='Aprobar').is_visible()
    assert page.get_by_text('Cliente mayorista de prueba').count()==0
    page.get_by_role('button',name='Clientes mayoristas',exact=True).click()
    page.get_by_text('Cliente mayorista de prueba',exact=True).wait_for()
    page.evaluate('''() => {
      window.originalNavForOrders=window.navigateTo;
      window.navigateTo=async tab=>{AppState.currentTab=tab;renderVender();};
      AppState.products.push({id:'oil2',name:'Aceite de 200 ml',category:'Aceites',sku:'NV-200',cost:40,publicPrice:90,marketPrice:70,stock:1,status:'active'});
    }''')
    page.get_by_role('button',name='Abrir',exact=True).click()
    page.get_by_text('Agregar producto',exact=False).click()
    page.locator('#nvWhProductV131').select_option('oil2')
    page.locator('#nvWhNewQtyV131').fill('2')
    page.locator('#nvWhApplyProductV131').click()
    page.locator('.overlay .pname').get_by_text('Aceite de 200 ml',exact=False).wait_for()
    assert page.locator('#ck_clientname').input_value()=='Cliente mayorista de prueba'
    assert '240' in page.locator('.overlay .totalbox').inner_text()
    page.get_by_role('button',name='Confirmar entrega y pago').click()
    assert 'Faltan 1 unidades' in page.locator('#ckSaleErrorV829').inner_text()
    page.locator('button[data-ck-act=dec][data-ck-pid=oil2]').click()
    page.get_by_role('button',name='Confirmar entrega y pago').click()
    assert page.get_by_role('heading',name='Pagar',exact=True).is_visible()
    assert not page.locator('#nvPayShowPartial').is_visible()
    assert page.locator('#nv826ApplyPayment').is_visible()
    page.locator('#nv826CancelPayment').click()
    page.locator('.overlay #closeSheet').click()
    page.evaluate("Object.keys(_cart).forEach(k=>delete _cart[k]); _nvWhOpen=null; _saleType='unit'; AppState.products.pop(); window.navigateTo=originalNavForOrders")
    print('Pedido reabierto: agregar un segundo producto conserva cliente y total; alerta de stock visible; cobro abre sin escritura previa.')
    page.evaluate('window.getSupabaseClient=originalGetSbForOrders;DB.getAll=originalDbGetAllForOrders')
    print('Pedidos y cobros reúne Mayoristas y Representantes sin mezclar sus operaciones.')
    page.evaluate('renderVender()');page.locator('#salesCollectV770').click();assert page.evaluate('window.lastNav')=='por-cobrar';page.locator('.qtyPlus').click();assert page.locator('.qtyVal').inner_text()=='1';page.locator('.qtyPlus').click();assert page.locator('.qtyVal').inner_text()=='2';page.locator('.qtyMinus').click();assert page.locator('.qtyVal').inner_text()=='1';page.locator('#goToCheckout').click();page.locator('#confirmSale').wait_for();assert '60' in page.locator('.totalbox').inner_text();page.locator('#closeSheet').click();print('Ventas: Por cobrar navega al destino; +/−, total y Continuar abren confirmación; cierre sin registrar venta.')
    page.evaluate('void (window.payChoice=null,openPaymentMethodSelectorV826({total:60,clientName:"Cliente ficticio"}).then(x=>window.payChoice=x))');page.locator('#nvPayShowPartial').click();page.locator('#nv826CashAmount').fill('30');page.locator('#nv826ApplyPayment').click();page.wait_for_function('window.payChoice!==null');assert page.evaluate('window.payChoice.amountPaid')==30;print('Cobro: selector de efectivo, parcial Bs 30, resultado de selección.')
    page.locator('#salesRecentV11').click();page.locator('[data-sale="sale-fixture"]').click();page.locator('#saleActPayV11').click();page.locator('[data-q="half"]').click();page.locator('#adjConfirmV11').click();page.wait_for_function('window.paymentCalls?.length===1');assert page.evaluate('window.paymentCalls[0].paid')==30;print('Cobro existente: Últimas → Cambiar lo cobrado → Mitad → Guardar llama adaptador ficticio con Bs 30.')
    page.locator('#salesRecentV11').click();page.locator('[data-sale="sale-fixture"]').click();page.locator('#saleActReceiptV11').click();page.locator('#v7ReceiptImage').wait_for();assert page.locator('#v7ReceiptImage').get_attribute('src').startswith('data:image/jpeg');assert 'Recibo virtual' in page.locator('.sheet h2').inner_text();page.locator('#closeSheet').click();print('Recibo: botón Ver recibo abre vista real y genera imagen; no factura fiscal.')
    page.evaluate('nv12OpenCommand()');page.locator('#nv12Instruction').fill('Aumenta a inventario, quince unidades de aceite de cien mililitros');page.locator('#nv12Prepare').tap();page.locator('#nv12Confirm').wait_for();assert page.locator('#nv12Draft dl dd').all_text_contents()==['10 unidades','No verificado','10 unidades','+15 unidades','25 unidades','25 unidades'];page.locator('#nv12Cancel').tap();assert state['writes']==0
    page.locator('#nv12Instruction').fill('Agrega 13 unidades al aceite comprometido');page.locator('#nv12Prepare').tap();page.locator('#nv12Confirm').wait_for();assert page.locator('#nv12Draft dl dt').all_text_contents()==['Stock físico actual','Comprometido','Disponible actual','Ingreso','Stock físico final','Disponible final'];assert page.locator('#nv12Draft dl dd').all_text_contents()==['0 unidades','4 unidades','-4 unidades','+13 unidades','13 unidades','9 unidades'];page.locator('#nv12Cancel').tap();assert state['writes']==0
    print('Saldo: -4 +13 = 9, tres valores, cancela sin guardar.')
    print('Orden de stock: frase exacta con a inventario, toque móvil, propuesta de 15 y ninguna escritura.')
    page.evaluate('nv12OpenCommand("Cambia el precio público del NV-100 a Bs 75,50")');page.locator('#nv12Confirm').wait_for();assert '60.00' in page.locator('#nv12Draft').inner_text();page.locator('#nv12Cancel').click();assert state['writes']==0;print('Orden: cancelar antes de guardar sin escritura.')
    page.locator('#nv12Instruction').fill('Cambia el precio público del NV-100 a Bs 75,50');page.locator('#nv12Prepare').click();page.locator('#nv12Confirm').click();page.wait_for_function('document.querySelector("#nv12CommandStatus").textContent.includes("Guardado")');assert state['price']==75.5;assert page.locator('#nv12Instruction').input_value()==''
    page.locator('#nv12Instruction').fill('Agrega 5 unidades al stock del ambiguo');page.locator('#nv12Prepare').click();page.get_by_role('button',name='Aceite de 100 ml · SKU NV-100').click();page.locator('#nv12Confirm').wait_for();assert page.locator('#nv12Draft dl dd').all_text_contents()==['10 unidades','No verificado','10 unidades','+5 unidades','15 unidades','15 unidades'];state['cut']=True;page.locator('#nv12Confirm').click();page.get_by_role('button',name='Reintentar misma solicitud').wait_for();assert 'Agrega 5' in page.locator('#nv12Instruction').input_value();assert state['stock']==15 and state['movements']==1
    # Reapertura del diálogo: recuperación del UUID de almacenamiento simulado.
    page.evaluate('document.querySelector("#nv12CommandDialog").close();nv12OpenCommand()');page.get_by_role('button',name='Reintentar misma solicitud').click();page.wait_for_function('document.querySelector("#nv12CommandStatus").textContent.includes("Guardado")');assert state['stock']==15 and state['movements']==1 and state['ids'][-1]==state['ids'][-2];print('Orden de stock: ambigüedad, elección explícita, corte tras guardar, reapertura y reintento con mismo UUID (backend ficticio).')
    page.evaluate('document.querySelector("#nv12CommandDialog").close(); AppState.session.commercialRole="field_seller";AppState.session.onlineUserId="seller";nv12OpenCommand("Agrega 5 unidades al stock del NV-100")');assert not page.locator('#nv12CommandDialog').is_visible();print('Usuario sin permisos: interfaz no abre el comando (validación servidor probada aparte).')
    page.evaluate('AppState.session.commercialRole="central_admin";AppState.session.onlineUserId="admin";AppState.session.fullName="Usuario de prueba";AppState.purchaseOrders=[];window.messageVisibleForCurrentUser=()=>true;window.hasPermission=()=>true;window.logoutSession=()=>{};window.CloudConnection={state:"offline"};AppState.currentTab="inicio";')
    header=re.search(r'<header class="top nv771Top">.*?</header>',(root/'index.html').read_text(),re.S).group(0)
    page.evaluate('(html)=>document.querySelector("#app").insertAdjacentHTML("afterbegin",html)',header)
    page.add_script_tag(content=(root/'js/navigation-shell.js').read_text())
    page.add_script_tag(content=(root/'js/management-center.js').read_text())
    page.add_script_tag(content=(root/'js/ai-loader.js').read_text())
    page.evaluate('renderTopHeader();renderBottomNav();document.querySelectorAll(".toast").forEach(x=>x.remove());navigateTo("inicio")')
    assert page.locator('#bottomNav button[aria-current="page"]').count()==1
    assert page.locator('#cartBar').is_hidden()
    assert page.locator('#bottomNav').is_visible()
    assert page.evaluate('document.querySelector("#bottomNav").getBoundingClientRect().bottom<=innerHeight')
    assert page.get_by_text('Datos disponibles',exact=True).is_visible()
    assert page.locator('#nvAiFab,#nv12AgentCenter').count()==0
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'Desbordamiento Inicio {width}'
    page.set_viewport_size({'width':393,'height':852})
    preview=os.environ.get('NV_UI_PREVIEW_DIR');
    if preview:
        pathlib.Path(preview).mkdir(parents=True,exist_ok=True);page.screenshot(path=str(pathlib.Path(preview)/'inicio.png'),full_page=False)
    page.locator('[data-nv121-tab="centro-inteligente"]').click();page.locator('#nv121OpenCommand').wait_for()
    assert page.locator('#bottomNav button[data-tab="mas"]').get_attribute('aria-current')=='page'
    assert page.get_by_text('Motor local · Sin API externa',exact=True).is_visible()
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852})
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'Desbordamiento IA {width}'
    page.set_viewport_size({'width':393,'height':852})
    if preview:page.screenshot(path=str(pathlib.Path(preview)/'centro-inteligente.png'),full_page=False)
    page.evaluate("window.nv124RecordNavigation('navigation_error','inventario',120);window.dispatchEvent(new ErrorEvent('error',{message:'DATO PRIVADO PRUEBA',filename:'https://fixture.invalid/private.js?token=secret'}));")
    page.locator('#nv124OpenSupervisor').click();panel=page.locator('#nv124Supervisor');panel.wait_for();assert 'Fallo de navegación' in panel.inner_text();assert 'DATO PRIVADO' not in panel.inner_text();assert 'secret' not in panel.inner_text();assert 'Pantalla abierta' in panel.inner_text();
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852});assert page.evaluate('document.querySelector("#nv124Supervisor").scrollWidth<=document.querySelector("#nv124Supervisor").clientWidth+1'),f'Desbordamiento supervisor {width}'
    page.set_viewport_size({'width':393,'height':852})
    if preview:page.screenshot(path=str(pathlib.Path(preview)/'supervisor.png'),full_page=False)
    panel.get_by_role('button',name='Cerrar',exact=True).click();page.evaluate('AppState.session.onlineUserId="seller";AppState.session.commercialRole="field_seller";nv124OpenSupervisor()');assert not panel.is_visible();page.evaluate('AppState.session.onlineUserId="admin";AppState.session.commercialRole="central_admin";nv124OpenSupervisor()');assert 'Fallo de navegación' not in panel.inner_text();panel.get_by_role('button',name='Cerrar',exact=True).click();print('Supervisor: navegación registrada, error simulado, privacidad, aislamiento por sesión, denegación por rol y tres tamaños de pantalla.')
    page.locator('#nv13OpenAgents').click();team=page.locator('#nv13Agents');team.get_by_text('Servidor consultado:',exact=False).wait_for();assert team.get_by_text('Revisar reposición de productos',exact=False).is_visible()
    task=team.locator('article').filter(has_text='Revisar reposición de productos');task.get_by_role('button',name='Marcar revisado').click();assert task.get_by_text('No significa resuelto',exact=False).is_visible()
    team.get_by_role('button',name='Secretario ejecutivo',exact=True).click();assert team.get_by_text('Marcas guardadas',exact=True).is_visible();assert team.get_by_text('No significa resuelto',exact=False).is_visible()
    for name in ('Inventario','Auditor financiero','Analista comercial','Asistente comercial','Supervisor tecnológico','Auditor de seguridad'):
        team.get_by_role('button',name=name,exact=True).click();assert team.get_by_role('heading',name=name,exact=True).is_visible()
    team.get_by_role('button',name='Director inteligente',exact=True).click()
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852});assert page.evaluate('document.querySelector("#nv13Agents").scrollWidth<=document.querySelector("#nv13Agents").clientWidth+1'),f'Desbordamiento equipo {width}'
    page.set_viewport_size({'width':393,'height':852})
    if preview:page.screenshot(path=str(pathlib.Path(preview)/'equipo-inteligente.png'),full_page=False)
    team.get_by_role('button',name='Cerrar',exact=True).click();team.wait_for(state='detached');page.locator('#nv13OpenAgents').click();team.get_by_text('Servidor consultado:',exact=False).wait_for();assert team.get_by_text('No significa resuelto',exact=False).is_visible()
    page.evaluate('AppState.session.onlineUserId="seller";AppState.session.commercialRole="field_seller"');team.wait_for(state='detached');page.evaluate('nv13OpenAgents()');assert team.count()==0
    page.evaluate('AppState.session.onlineUserId="admin";AppState.session.commercialRole="central_admin"');page.locator('#nv13OpenAgents').click();team.get_by_text('Servidor consultado:',exact=False).wait_for();team.get_by_role('button',name='Inventario',exact=True).click();team.get_by_role('button',name='Preparar cambio de precio o stock').click();page.locator('#nv12CommandDialog').wait_for();page.locator('#nv12CommandDialog').get_by_role('button',name='Cerrar',exact=True).click();print('Equipo V13: ocho módulos, marcas de revisión persistentes, permisos, navegación al flujo autorizado y tres anchos de pantalla.')
    page.locator('#nv122OpenRadar').click();page.locator('#nv122Query').wait_for();assert 'Pedidos web pendientes' in page.locator('#nv122Workspace').inner_text();assert 'Aceite de 100 ml · NV-100 · 3 unidades' in page.locator('#nv122Workspace').inner_text();page.locator('#nv122Query').fill('Stock del aceite de 100 ml');page.locator('#nv122Query').press('Enter');page.get_by_role('button',name='Aceite de 100 ml · NV-100',exact=True).click();assert '3 unidades' in page.locator('#nv122Answer').inner_text();page.locator('#nv122Query').fill('Precio público de NV-B');page.locator('#nv122Query').press('Enter');assert '80.00' in page.locator('#nv122Answer').inner_text();
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),f'Desbordamiento radar {width}'
    page.set_viewport_size({'width':393,'height':852})
    if preview:page.screenshot(path=str(pathlib.Path(preview)/'radar.png'),full_page=False)
    page.locator('#nv122Workspace').get_by_role('button',name='Cerrar',exact=True).click();print('Radar: conteos, alerta, ambigüedad, selección y precio SKU; backend ficticio y tres tamaños de pantalla.')
    page.locator('#nv121OpenCommand').click();page.locator('#nv12CommandDialog summary').click();page.get_by_role('button',name='Agregar stock',exact=True).click();assert 'Agrega 10 unidades' in page.locator('#nv12Instruction').input_value();page.get_by_role('button',name='Cerrar',exact=True).click()
    page.locator('#nv121OpenInbox').click();page.get_by_role('heading',name='Bandeja y auditoría').wait_for();page.get_by_role('heading',name='Pedidos y conversaciones').wait_for();page.get_by_role('button',name='Cerrar',exact=True).click()
    page.locator('#nv123OpenCommercial').click();page.get_by_role('heading',name='Tienda web · Recibido').wait_for();assert 'Bs 120.00' in page.locator('#nv123Commercial').inner_text();page.locator('#nv123Commercial').get_by_role('button',name='WhatsApp',exact=True).click();page.get_by_text('No hay solicitudes de este canal en la página.').wait_for();page.locator('#nv123Commercial').get_by_role('button',name='Todos',exact=True).click();page.get_by_role('heading',name='Tienda web · Recibido').wait_for();
    for width in (320,393,768):
        page.set_viewport_size({'width':width,'height':852});assert page.evaluate('document.querySelector("#nv123Commercial").scrollWidth<=document.querySelector("#nv123Commercial").clientWidth+1'),f'Desbordamiento comercial {width}'
    page.set_viewport_size({'width':393,'height':852});page.locator('#nv123Commercial').get_by_role('button',name='Cerrar',exact=True).click();print('Bandeja omnicanal: carga web, filtro WhatsApp, retorno y diseño móvil (backend ficticio).')
    page.evaluate('renderManagementCenterV770()');page.locator('#managementSearchV770').fill('IA y canales');page.locator('[data-open-action="asistente-ia"]').click();page.locator('#nv121OpenCommand').wait_for()
    page.evaluate('AppState.session.commercialRole="field_seller";AppState.session.onlineUserId="seller";AppState.currentTab="inicio";renderBottomNav();renderInicio()');assert page.locator('[data-nv121-tab="centro-inteligente"]').count()==0;assert not page.evaluate('canAccessTab("centro-inteligente")')
    print('Inicio y gestión: acceso a IA y canales, órdenes, bandeja, búsqueda de herramientas, permiso por rol; sin desbordamiento horizontal a 320/393/768 px en Inicio e IA.')
    page.evaluate('AppState.session.commercialRole="central_admin";AppState.session.onlineUserId="admin";renderInventario()');assert page.locator('#fabAdd').is_hidden();assert page.locator('#quickAddProduct').is_visible();assert not page.locator('.delBtn').is_visible();page.locator('.nv121ProductMore summary').click();assert page.locator('.delBtn').is_visible();print('Inventario: un solo botón de alta; eliminación accesible bajo Más.')
    page.evaluate('window.ensureCatalogPdfModuleV9=async()=>{window.openCatalogPdfOptions=()=>{window.fixtureCatalogOpened=true}};renderVender()');page.locator('#salesCatalogV770').click();page.wait_for_function('window.fixtureCatalogOpened===true');print('Catálogo: botón carga el módulo antes de abrirlo (cargador ficticio).')
    assert not errors,errors
    browser.close()

