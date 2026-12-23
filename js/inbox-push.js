/* Web Push is optional. Subscription and delivery are separate from inbox sounds. */
(() => {
  const who=()=>String(AppState.session?.onlineUserId||'');
  const support=()=>window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const scope=new URL('./push/',location.href);
  const ownerKey='nvpush_device_owner:'+scope.pathname;
  let registration=null;
  const storedOwner=()=>{try{return localStorage.getItem(ownerKey)||'';}catch(_){return '';}};
  function saveOwner(value){try{if(value)localStorage.setItem(ownerKey,value);else localStorage.removeItem(ownerKey);}catch(_){}}
  const readyWorker=async()=>{
    if(!support())throw Error('Abre Natura Vida directamente en un navegador compatible, como Chrome en Android.');
    if(!registration)registration=await navigator.serviceWorker.register(new URL('sw.js',scope),{scope:scope.pathname,updateViaCache:'none'});
    for(let i=0;!registration.active&&i<30;i++)await new Promise(resolve=>setTimeout(resolve,100));
    if(!registration.active)throw Error('No se pudo preparar la notificación en este navegador.');
    return registration;
  };
  async function api(action,args={},timeout=8000,expectedUser=who()){
    const cfg=effectiveOnlineConfig();
    const client=window.getSupabaseClient?.();
    const session=(await client?.auth.getSession())?.data?.session;
    if(!expectedUser||who()!==expectedUser||session?.user?.id!==expectedUser||!session?.access_token||!cfg?.supabaseUrl)throw Error('Vuelve a ingresar para activar o desactivar los avisos.');
    const base=new URL(cfg.supabaseUrl);
    if(base.protocol!=='https:')throw Error('La conexión de avisos no es segura.');
    const res=await fetch(new URL('/functions/v1/nv-push',base),{
      method:'POST',headers:{Authorization:'Bearer '+session.access_token,apikey:cfg.supabaseAnonKey,'Content-Type':'application/json'},
      body:JSON.stringify({action,...args}),cache:'no-store',signal:AbortSignal.timeout(timeout)
    });
    const data=await res.json().catch(()=>({}));
    if(who()!==expectedUser)throw Error('La sesión cambió. Vuelve a abrir los avisos.');
    if(!res.ok)throw Error(data.error==='test_wait_or_enable'?'Espera un minuto antes de volver a probar o activa los avisos.':data.error==='account_not_active'?'Tu cuenta todavía no está habilitada para estos avisos.':'No pudimos conectar los avisos con el servidor. Intenta de nuevo.');
    return data;
  }
  function fromB64(value){
    const base=value.replace(/-/g,'+').replace(/_/g,'/');
    return Uint8Array.from(atob(base.padEnd(Math.ceil(base.length/4)*4,'=')),c=>c.charCodeAt(0));
  }
  async function currentSubscription(){
    if(!support())return null;
    const reg=registration||await navigator.serviceWorker.getRegistration(scope.href);
    return reg?.scope===scope.href?reg.pushManager.getSubscription():null;
  }
  async function enable(){
    if(!support())throw Error('Abre Natura Vida directamente en Chrome de Android para activar estos avisos.');
    const user=who();if(!user)throw Error('Vuelve a ingresar primero.');
    if(Notification.permission==='denied')throw Error('Chrome bloqueó los avisos. En los permisos del sitio, permite Notificaciones y vuelve a intentar.');
    if(Notification.permission!=='granted'&&await Notification.requestPermission()!=='granted')throw Error('No se activaron los avisos. Puedes intentarlo de nuevo cuando quieras.');
    const reg=await readyWorker();if(user!==who())throw Error('Cambió la sesión.');
    const {publicKey}=await api('key',{},8000,user);
    if(typeof publicKey!=='string')throw Error('El servidor de notificaciones aún no está listo.');
    const key=fromB64(publicKey);
    let sub=await reg.pushManager.getSubscription();
    if(sub?.options?.applicationServerKey){
      const old=new Uint8Array(sub.options.applicationServerKey);
      if(old.length!==key.length||old.some((v,i)=>v!==key[i])){await sub.unsubscribe();sub=null;}
    }
    if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
    if(user!==who())throw Error('Cambió la sesión. Entra de nuevo para activar los avisos.');
    await api('subscribe',{subscription:sub.toJSON()},8000,user);
    if(user!==who())throw Error('Cambió la sesión.');saveOwner(user);
  }
  async function disable({logout=false}={}){
    const user=who();const sub=await currentSubscription();
    if(user!==who())throw Error('Cambió la sesión.');
    if(!sub){saveOwner('');return;}
    if(logout&&storedOwner()!==who())return;
    let error;
    try{await api('unsubscribe',{endpoint:sub.endpoint},logout?2500:8000,user);}catch(e){error=e;}
    if(user!==who())throw Error('Cambió la sesión.');
    try{await sub.unsubscribe();}catch(e){if(error)throw error;throw e;}
    if(error&&!logout&&(await currentSubscription()))throw error;
    saveOwner('');
  }
  function mount(root) {
    const button=root.querySelector('#nvInboxPushToggle'),status=root.querySelector('#nvInboxPushStatus'),test=root.querySelector('#nvInboxPushTest');
    if(!button||!status)return;
    if(!support()){
      button.disabled=true;
      status.textContent='Para activar avisos, abre el enlace directamente en un navegador compatible, como Chrome de Android.';
      return;
    }
    const actor=who();let active=false,verified=false,generation=0;
    const current=()=>actor&&who()===actor&&button.isConnected;
    const refresh=async()=>{const g=++generation,sub=await currentSubscription();if(!current()||g!==generation)return false;active=!!sub&&storedOwner()===actor&&Notification.permission==='granted';verified=false;button.textContent=active?'Desactivar avisos del teléfono':'Activar avisos del teléfono';button.setAttribute('aria-pressed',String(active));test?.classList.add('hidden');if(!active){status.textContent=Notification.permission==='denied'?'Avisos bloqueados por el navegador. Permite notificaciones en los ajustes del sitio.':'Avisos no activados en este teléfono.';return false;}status.textContent='Comprobando registro en el servidor…';try{const r=await api('status',{endpoint:sub.endpoint});if(!current()||g!==generation)return false;verified=r.ready===true&&r.registered===true;status.textContent=verified?'Registro confirmado. Realiza una prueba en tu teléfono.':'Suscripción local; registro incompleto. Desactiva y vuelve a activar.';}catch(_){if(current()&&g===generation)status.textContent='Suscripción local; servidor todavía no verificado.';}if(current()&&g===generation)test?.classList.toggle('hidden',!verified);return verified;};
    button.disabled=true;button.onclick=async()=>{if(!current())return;button.disabled=true;try{if(active)await disable();else await enable();if(current())await refresh();}catch(e){if(current())status.textContent=e?.message||'No se pudieron configurar los avisos.';}finally{if(current())button.disabled=false;}};
    if(test)test.onclick=async()=>{if(!current()||!verified)return;test.disabled=true;try{const sub=await currentSubscription();if(!sub||!active||!current())throw Error('Primero activa los avisos.');await api('test',{endpoint:sub.endpoint});if(current())status.textContent='Prueba solicitada (entrega no confirmada). Bloquea el teléfono y verifica si llega.';}catch(e){if(current())status.textContent=e?.message||'No se pudo solicitar la prueba.';}finally{if(current())test.disabled=false;}};
    refresh().catch(()=>{if(current())status.textContent='No se pudo comprobar el estado de los avisos.';}).finally(()=>{if(current())button.disabled=false;});
    readyWorker().catch(()=>{});
  }

  let pending=new URL(location.href).searchParams.get('nv-open')==='inbox';
  function openIfReady() {
    if(!pending||!window.requireAuth?.()||AppState.session?.pendingApproval||!window.openInboxPanel)return;
    pending=false;
    const url=new URL(location.href);
    if(url.searchParams.has('nv-open')){
      url.searchParams.delete('nv-open');history.replaceState(history.state,'',url);
    }
    void window.openInboxPanel();
  }
  navigator.serviceWorker?.addEventListener('message',event=>{
    if(event.data?.type==='nv:open-inbox'){pending=true;openIfReady();}
  });
  window.NVInboxPush={mount,openIfReady,disableForLogout:()=>disable({logout:true})};
})();
