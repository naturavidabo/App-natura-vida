"""Browser coverage of the product UI using two controlled roles, no remote writes."""
import os
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('NV_CHROMIUM'),args=['--no-sandbox'])
    page=b.new_page(viewport={'width':393,'height':852},is_mobile=True,has_touch=True)
    page.route("https://receipt.test/",lambda route:route.fulfill(content_type="text/html",body='<main id="results"><div data-nv-receipt-slot="o"></div><section data-nv-stock-reports></section></main>'))
    page.goto("https://receipt.test/")
    page.evaluate("""()=>{
      window.NATURA_ONLINE_CONFIG={representativeReceiptsEnabled:true};
      window.AppState={session:{onlineUserId:'admin',commercialRole:'central_admin'},products:[{id:'p',name:'Aceite de coco'}]};
      window.isAdmin=()=>AppState.session.commercialRole==='central_admin';
      window.escapeHtml=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
      window.openSheet=(html,bind)=>{const sheet=document.createElement('section');sheet.id='fixture-modal';sheet.innerHTML=html;document.body.append(sheet);bind(sheet,()=>sheet.remove());};
      window.order={id:'o',orderNumber:'NV-PED-001',representativeName:'Representante prueba',items:[{productId:'p',productName:'Aceite de coco'}]};
      window.calls=[];
      window.phase='reserved';
      window.stateReports=[];
      window.getSupabaseClient=()=>({
        from:table=>({select:()=>table==='nv_rep_receipts'?{in:async()=>({data:[{order_id:'o',state:phase,note:'',expected:{p:{quantity:4,unit_cost:10}}}]})}:{eq:()=>({order:()=>({limit:async()=>({data:stateReports})})})}}),
        rpc:async (name,args)=>{calls.push({name,args,role:AppState.session.commercialRole});
          if(name==='nv_rep_dispatch')phase='dispatched';
          if(name==='nv_rep_receive')phase='difference';
          return {data:phase};
        }
      });
      window.showToast=()=>{};
      window.remount=mode=>{
        document.getElementById('results').innerHTML='<div data-nv-receipt-slot="o"></div><section data-nv-stock-reports></section>';
        return window.nvRepReceiptCandidateV131.mount(document.getElementById('results'),[order],mode,()=>window.remount(mode));
      };
    }""")
    page.add_script_tag(path=str(root/'js/representative-receipt.js'))
    page.evaluate("remount('admin')")
    page.get_by_role('button',name='Marcar despacho').click()
    assert page.evaluate('calls.length')==0
    page.get_by_role('button',name='Marcar enviado').click()
    page.get_by_text('Enviado',exact=True).wait_for()
    assert page.evaluate('calls[0].name')=='nv_rep_dispatch'
    page.evaluate("AppState.session={onlineUserId:'rep',commercialRole:'commercial_representative'};remount('rep')")
    page.get_by_role('button',name='Confirmar recepción').click()
    page.get_by_role('spinbutton',name='Aceite de coco · enviados 4').fill('3')
    page.get_by_role('button',name='Confirmar lo recibido').click()
    page.get_by_text('Explicá la diferencia antes de confirmar.').wait_for()
    assert page.evaluate('calls.length')==1
    page.get_by_label('Motivo si faltan unidades').fill('Llegó un frasco roto')
    page.get_by_role('button',name='Confirmar lo recibido').click()
    page.get_by_text('Recibido con diferencia',exact=True).wait_for()
    assert page.evaluate('calls[1].args.p_received.p')==3
    page.evaluate("nvRepReceiptCandidateV131.reportStock(AppState.products[0])")
    page.get_by_label('Unidades que contaste').fill('2')
    page.get_by_label('Motivo',exact=True).fill('Conteo de cierre')
    page.get_by_role('button',name='Enviar a revisión').click()
    page.locator('#fixture-modal').wait_for(state='detached')
    assert page.evaluate('calls[2].name')=='nv_rep_report_stock'
    page.evaluate("AppState.session={onlineUserId:'admin',commercialRole:'central_admin'};stateReports=[{id:'d',product_id:'p',expected:3,counted:2,note:'Conteo de cierre'}];remount('admin')")
    page.get_by_role('button',name='Revisar diferencia').click()
    assert page.evaluate('calls.length')==3
    page.get_by_role('button',name='Aprobar ajuste').click()
    page.locator('#fixture-modal').wait_for(state='detached')
    assert page.evaluate('calls[3].args.p_approve') is True
    page.evaluate("NATURA_ONLINE_CONFIG.representativeReceiptsEnabled=false;remount('admin')")
    assert not page.get_by_role('button',name='Revisar diferencia').count()
    assert page.evaluate('calls.length')==4
    print('Navegador móvil: despacho explícito, recepción parcial con motivo, reporte de conteo, aprobación y opción apagada por defecto.')
    b.close()
