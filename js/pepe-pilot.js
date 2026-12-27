/* Separate read-only screen; visibility is not an authorization decision. */
(()=>{'use strict';
 const session=()=>window.AppState?.session;
 const canShow=()=>window.NATURA_ONLINE_CONFIG?.pepePilotEnabled===true&&window.requireAuth?.()===true&&session()?.commercialRole==='regional_advanced'&&session()?.statusCanonical==='activo'&&!!session()?.onlineUserId&&!session()?.pendingApproval&&!session()?.sessionDegraded;
 const element=(tag,value,cls)=>{const e=document.createElement(tag);if(value!=null)e.textContent=value;if(cls)e.className=cls;return e;};
 let generation=0;
 async function ask(question,owner){
  const cfg=window.NATURA_ONLINE_CONFIG,sb=window.getSupabaseClient?.();
  if(!canShow()||session().onlineUserId!==owner||!navigator.onLine||!sb)throw Error('Consulta no disponible.');
  const auth=await sb.auth.getSession(),token=auth.data?.session?.access_token;
  if(auth.error||auth.data?.session?.user?.id!==owner||!token||!canShow()||session()?.onlineUserId!==owner)throw Error('Sesión no autorizada.');
  const response=await fetch(cfg.supabaseUrl+'/functions/v1/nv-pepe-pilot',{method:'POST',headers:{Authorization:'Bearer '+token,apikey:cfg.supabaseAnonKey,'Content-Type':'application/json'},body:JSON.stringify({question}),signal:AbortSignal.timeout(10000)});
  if(!canShow()||session()?.onlineUserId!==owner)throw Error('Sesión cambiada.');
  const data=await response.json();if(!response.ok)throw Error('No se pudo verificar la consulta o esta cuenta no tiene acceso al piloto.');
  if(data.intent!=='unsupported'&&(data.scope!=='own'||data.source!=='supabase'||!Number.isFinite(Date.parse(data.checked_at))))throw Error('Respuesta sin verificar.');
  return data;
 }
 function render(){
  const host=document.getElementById('mainArea');if(!host)return;
  const g=++generation,owner=session()?.onlineUserId;
  host.replaceChildren();
  if(!canShow()){host.append(element('p','Piloto no disponible para esta sesión.'));return;}
  const head=element('section',null,'v7PageHead');head.append(element('h1','Pepe · Mi actividad'),element('p','Consultas de tu stock propio, ventas de hoy y clientes. Solo lectura.'));
  const panel=element('section',null,'v7Panel'),form=element('form'),input=element('input'),send=element('button','Consultar','btn'),status=element('p'),output=element('div');
  input.placeholder='Escribe tu consulta…';input.maxLength=200;input.required=true;input.setAttribute('aria-label','Consulta para Pepe');
  send.type='submit';status.setAttribute('role','status');form.setAttribute('data-nv-no-dirty','true');input.setAttribute('data-nv-no-dirty','true');
  form.append(input,send);const presets=element('div');
  const valid=()=>g===generation&&host.contains(panel)&&canShow()&&session()?.onlineUserId===owner&&window.AppState?.currentTab==='pepe-piloto';
  let busy=false;
  async function submit(q){
   if(busy||!valid()||!q.trim())return;busy=true;send.disabled=true;output.replaceChildren();status.textContent='Verificando tus datos…';
   try{const r=await ask(q,owner);if(!valid())return;output.append(element('p',r.answer));if(Array.isArray(r.rows)){const list=element('ul');for(const row of r.rows)list.append(element('li',row.name+': '+row.stock+' unidades registradas'));output.append(list);if(r.count>r.rows.length)output.append(element('small','Se muestran las primeras 30 presentaciones.'));}
    status.textContent=r.source==='supabase'?'Consulta verificada en Supabase · '+new Date(r.checked_at).toLocaleString('es-BO'):'Consulta fuera del alcance del piloto.';
   }catch(_){if(valid())status.textContent='No pude verificar la consulta. No se mostraron datos.';
   }finally{busy=false;if(valid())send.disabled=false;}
  }
  form.onsubmit=e=>{e.preventDefault();void submit(input.value);};
  for(const q of ['Mi stock','Cuántos aceites de 500 ml tengo','Mis ventas de hoy','Cuántos clientes tengo']){const b=element('button',q,'btn outline');b.type='button';b.onclick=()=>{input.value=q;void submit(q);};presets.append(b);}
  panel.append(presets,form,status,output);host.append(head,panel);
  const guard=setInterval(()=>{if(!valid()){clearInterval(guard);if(host.contains(panel)){output.replaceChildren();input.value='';panel.replaceChildren(element('p','Sesión finalizada.'));}}},500);
 }
 window.NVPepePilot={canShow,render};
})();
