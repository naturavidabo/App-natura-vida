/* Dedicated scope: no fetch handler, does not replace the installed app worker. */
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
  let payload={};try{payload=event.data?.json()||{};}catch(_){}
  if(!['inbox','inbox_test'].includes(payload.kind))return;
  const tag=/^nv-\d+$/.test(payload.tag||'')?payload.tag:'nv-inbox';
  event.waitUntil(self.registration.showNotification('Natura Vida',{
    body:payload.kind==='inbox_test'?'Este es tu aviso de prueba.':'Tienes un aviso nuevo. Abre el buzón para verlo.',
    icon:new URL('../icons/icon-192.png',self.registration.scope).href,
    badge:new URL('../icons/icon-192.png',self.registration.scope).href,
    tag,data:{screen:'inbox'}
  }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL('../',self.registration.scope);
  url.searchParams.set('nv-open','inbox');
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const app=windows.find(client=>{const at=new URL(client.url);return at.origin===url.origin&&(at.pathname===url.pathname||at.pathname===url.pathname+'index.html');});
    if(app){
      await app.focus();
      app.postMessage({type:'nv:open-inbox'});
      return;
    }
    await self.clients.openWindow(url.href);
  })());
});
