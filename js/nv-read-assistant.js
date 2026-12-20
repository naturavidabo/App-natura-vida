/* Opt-in query panel. The existing assistant and sales flows are unchanged. */
(() => {
 'use strict';
 const cfg=()=>window.NATURA_ONLINE_CONFIG;
 const actor=()=>window.AppState?.session?.onlineUserId;
 const allowed=()=>cfg()?.readAssistantEnabled===true&&window.isAdmin?.()&&actor()&&!window.AppState?.session?.sessionDegraded;
 let dialog,controller;
 function node(tag,text){const el=document.createElement(tag);if(text)el.textContent=text;return el;}
 function refresh(){
  const current=document.getElementById('nvReadAssistantFab');
  if(!allowed()||document.querySelector('.loginShell')){current?.remove();if(dialog?.open)dialog.close();return;}
  if(current)return;
  const b=node('button','Consultas');b.id='nvReadAssistantFab';b.type='button';b.className='nvAiFab';
  b.style.cssText='inset:auto auto 86px 12px;width:auto;height:auto;padding:9px 12px;font:600 14px system-ui;z-index:100';
  b.onclick=open;document.body.append(b);
 }
 function open(){
  if(!allowed())return;
  const owner=actor();
  if(!dialog){
   dialog=node('dialog');dialog.setAttribute('aria-label','Consultas de Natura');dialog.style.cssText='width:min(430px,calc(100% - 24px));max-height:85vh;border:1px solid #c1d5c6;border-radius:12px;padding:16px';
   dialog.addEventListener('close',()=>{controller?.abort();dialog.replaceChildren();});
   document.body.append(dialog);
  }
  const d=dialog;
  if(d.open)return;
  const title=node('h2','Consultas de Natura');
  const help=node('p','Solo lectura. No registra ventas, no cobra ni mueve stock. El saldo de esta vista no incluye pedidos por entregar.');
  const form=node('form'),label=node('label','Pregunta'),input=node('input'),submit=node('button','Consultar'),close=node('button','Cerrar'),answer=node('p');
  answer.setAttribute('role','status');answer.setAttribute('aria-live','polite');
  label.htmlFor='nvReadQuestion';input.id=label.htmlFor;input.maxLength=300;input.required=true;
  submit.type='submit';close.type='button';close.onclick=()=>d.close();
  const examples=node('div');
  for(const q of ['¿Cuánto vendimos esta semana?','¿Cuánto falta cobrar?','Busca cliente María']){
   const b=node('button',q);b.type='button';b.onclick=()=>{input.value=q;form.requestSubmit();};examples.append(b);
  }
  form.append(label,input,submit,examples,answer,close);
  d.replaceChildren(title,help,form);d.showModal();input.focus();
  form.onsubmit=async event=>{
   event.preventDefault();const question=input.value.trim();if(question.length<2||!allowed()||actor()!==owner)return;
   controller?.abort();const request=new AbortController();controller=request;
   answer.textContent='Consultando…';submit.disabled=true;
   try{
    if(navigator.onLine===false)throw Error('offline');
    const sb=window.getSupabaseClient?.();if(!sb)throw Error('session');
    const {data,error}=await sb.auth.getSession();const session=data?.session;
    if(error||session?.user?.id!==owner||!allowed()||actor()!==owner||!d.open||request.signal.aborted)throw Error('session');
    const base=new URL(cfg().supabaseUrl);
    if(base.protocol!=='https:')throw Error('config');
    const res=await fetch(new URL('/functions/v1/nv-read-assistant',base),{method:'POST',cache:'no-store',headers:{'Authorization':'Bearer '+session.access_token,apikey:cfg().supabaseAnonKey,'Content-Type':'application/json'},body:JSON.stringify({question}),signal:AbortSignal.any([request.signal,AbortSignal.timeout(6500)])});
    if(!res.ok)throw Error('unavailable');
    const payload=await res.json();
    if(typeof payload.answer!=='string'||payload.answer.length>6000)throw Error('invalid');
    if(d.open&&allowed()&&owner===actor()&&controller===request)answer.textContent=payload.answer;
   }catch{
    if(d.open&&allowed()&&owner===actor()&&controller===request)answer.textContent='No pude verificar la consulta. No se guardó ningún cambio.';
   }finally{if(controller===request)submit.disabled=false;}
  };
 }
 window.addEventListener('nv:ai-route-changed',refresh);
 const observe=()=>{refresh();new MutationObserver(refresh).observe(document.body,{childList:true,subtree:true});};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',observe,{once:true});else observe();
})();
