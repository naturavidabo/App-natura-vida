"""Browser controls → real local PostgreSQL functions, synthetic actors and data."""
import atexit, json, os, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
bridge=subprocess.Popen(["node",str(root/"supabase/preflight/representative-receipt/smoke.mjs"),"--bridge"],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
def stop():
    if bridge.poll() is None:
        bridge.stdin.close()
        bridge.wait(timeout=5)
atexit.register(stop)
assert json.loads(bridge.stdout.readline())["ready"]
def database(request):
    if os.getenv("NV_TRACE"): print("DB",request["kind"],request.get("name"),flush=True)
    bridge.stdin.write(json.dumps(request)+"\n")
    bridge.stdin.flush()
    return json.loads(bridge.stdout.readline())
def stock(central,own,receipts,adjustments):
    assert database({"kind":"snapshot","user":"admin"})["data"]==dict(central=central,own=own,receipts=receipts,adjustments=adjustments)
stock("10","2",0,0)

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('NV_CHROMIUM'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    page.route("https://receipt.test/",lambda route:route.fulfill(content_type="text/html",body='<main id="results"><div data-nv-receipt-slot="new"></div><section data-nv-stock-reports></section></main>'))
    page.goto("https://receipt.test/")
    if os.getenv("NV_TRACE"): print("navegador abierto",flush=True)
    page.expose_function("dbFixture",database)
    page.evaluate("""()=>{
      window.NATURA_ONLINE_CONFIG={representativeReceiptsEnabled:true};
      window.AppState={session:{onlineUserId:'admin',commercialRole:'central_admin'},products:[{id:'p',name:'Aceite de coco'}]};
      window.isAdmin=()=>AppState.session.commercialRole==='central_admin';
      window.escapeHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
      window.openSheet=(html,bind)=>{const sheet=document.createElement('section');sheet.id='fixture-modal';sheet.innerHTML=html;document.body.append(sheet);bind(sheet,()=>sheet.remove());};
      window.order={id:'new',orderNumber:'NV-PED-001',representativeName:'Representante prueba',items:[{productId:'p',productName:'Aceite de coco'}]};
      window.calls=[];
      const selectDb=(name,args)=>window.dbFixture({kind:'select',user:AppState.session.onlineUserId,name,args});
      window.getSupabaseClient=()=>({
        from:name=>({select:()=>name==='nv_rep_receipts'?{in:(_key,ids)=>selectDb(name,{ids})}:{eq:()=>({order:()=>({limit:()=>selectDb(name,{})})})}}),
        rpc:async (name,args)=>{calls.push({name,args,role:AppState.session.commercialRole});
          return window.dbFixture({kind:'rpc',user:AppState.session.onlineUserId,name,args});}
      });
      window.showToast=()=>{};
      window.remount=mode=>{
        document.getElementById('results').innerHTML='<div data-nv-receipt-slot="new"></div><section data-nv-stock-reports></section>';
        return window.nvRepReceiptCandidateV131.mount(document.getElementById('results'),[order],mode,()=>window.remount(mode));
      };
    }""")
    page.add_script_tag(path=str(root/'js/representative-receipt.js'))
    payment=page.evaluate("dbFixture({kind:'rpc',user:'admin',name:'admin_confirm_order_payment_v7',args:{p_order_id:'new'}})")
    assert payment["data"]["payment_status"]=="paid"
    stock("6","2",0,0)
    cancelled=database({"kind":"rpc","user":"admin","name":"cancel_purchase_order_v7","args":{"p_order_id":"new"}})
    assert "proceso de ajuste" in cancelled["error"]["message"]
    stock("6","2",0,0)
    page.evaluate("remount('admin')")
    page.get_by_role('button',name='Marcar despacho').click()
    assert page.evaluate('calls.length')==0
    page.get_by_role('button',name='Marcar enviado').click()
    page.get_by_text('Enviado',exact=True).wait_for()
    assert page.evaluate('calls[0].name')=='nv_rep_dispatch'
    stock("6","2",0,0)
    page.evaluate("AppState.session={onlineUserId:'other',commercialRole:'commercial_representative'};remount('rep')")
    assert not page.get_by_role('button',name='Confirmar recepción').count()
    page.evaluate("AppState.session={onlineUserId:'rep',commercialRole:'commercial_representative'};remount('rep')")
    page.get_by_role('button',name='Confirmar recepción').click()
    page.get_by_role('spinbutton',name='Aceite de coco · enviados 4').fill('3')
    page.get_by_role('button',name='Confirmar lo recibido').click()
    page.get_by_text('Explicá la diferencia antes de confirmar.').wait_for()
    assert page.evaluate('calls.length')==1
    page.get_by_label('Motivo si faltan unidades').fill('Llegó un frasco roto')
    page.get_by_role('button',name='Confirmar lo recibido').click()
    page.get_by_text('Recibido con diferencia · Llegó un frasco roto',exact=True).wait_for()
    assert page.evaluate('calls[1].args.p_received.p')==3
    stock("6","5",1,0)
    retry=database({"kind":"rpc","user":"rep","name":"nv_rep_receive","args":{"p_order_id":"new","p_received":{"p":3},"p_note":"Llegó un frasco roto"}})
    assert retry["data"]=="difference"
    stock("6","5",1,0)
    page.evaluate("nvRepReceiptCandidateV131.reportStock(AppState.products[0])")
    page.get_by_label('Unidades que contaste').fill('2')
    page.get_by_label('Motivo',exact=True).fill('Conteo de cierre')
    page.get_by_role('button',name='Enviar a revisión').click()
    page.locator('#fixture-modal').wait_for(state='detached')
    assert page.evaluate('calls[2].name')=='nv_rep_report_stock'
    stock("6","5",1,0)
    page.evaluate("AppState.session={onlineUserId:'admin',commercialRole:'central_admin'};remount('admin')")
    page.get_by_role('button',name='Revisar diferencia').click()
    assert page.evaluate('calls.length')==3
    page.get_by_role('button',name='Aprobar ajuste').click()
    page.locator('#fixture-modal').wait_for(state='detached')
    assert page.evaluate('calls[3].args.p_approve') is True
    stock("6","2",1,1)
    page.evaluate("NATURA_ONLINE_CONFIG.representativeReceiptsEnabled=false;remount('admin')")
    assert not page.get_by_role('button',name='Revisar diferencia').count()
    assert page.evaluate('calls.length')==4
    print('Navegador → PostgreSQL: saldo 2 tras pagar/despachar, 5 tras recibir 3 una vez, 5 tras reportar, 2 al aprobar. Cancelación posterior al pago bloqueada; reserva central permanece en 6.')
    b.close()
