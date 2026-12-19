'use strict';
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const handlers={}, shown=[], opened=[], messages=[];
let focus=0, closed=0, existing=[];
const scope='https://example.natura.test/app/push/';
const self={addEventListener(name,fn){handlers[name]=fn;},registration:{scope,showNotification(title,opts){shown.push([title,opts]);return Promise.resolve();}},clients:{matchAll:async()=>existing,openWindow:async url=>opened.push(url)},skipWaiting:async()=>{}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../push/sw.js'),'utf8'),{self,URL});
async function trigger(type,e){const async=[];handlers[type]({...e,waitUntil(p){async.push(p);}});await Promise.all(async);}
(async()=>{
 assert(!handlers.fetch,'worker must not override the production app cache');
 await trigger('push',{data:{json:()=>({kind:'inbox',tag:'nv-8',text:'private message',sender:'private sender'})}});
 assert.equal(shown.length,1);assert.equal(shown[0][0],'Natura Vida');assert(!JSON.stringify(shown).includes('private'));
 assert.equal(shown[0][1].tag,'nv-8');
 assert.equal(shown[0][1].icon,'https://example.natura.test/app/icons/icon-192.png');
 await trigger('push',{data:{json:()=>({kind:'unknown'})}});assert.equal(shown.length,1);
 await trigger('notificationclick',{notification:{close:()=>closed++}});
 assert(opened[0].endsWith('/app/?nv-open=inbox'));
 existing=[{url:'https://example.natura.test/app/',focus:async()=>focus++,postMessage:m=>messages.push(m)}];
 await trigger('notificationclick',{notification:{close:()=>closed++}});
 assert.equal(focus,1);assert.equal(messages[0].type,'nv:open-inbox');assert.equal(closed,2);
 console.log('Push: aviso genérico, abre el buzón en ruta existente o nueva; no controla la caché.');
})().catch(error=>{console.error(error);process.exitCode=1;});
