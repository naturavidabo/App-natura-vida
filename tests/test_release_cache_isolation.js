const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');const path=require('node:path');
const root=path.resolve(__dirname,'..');const base='https://example.test/App-natura-vida/service-worker.js';
const assets=new Map();let fetched=0;
const key=x=>new URL(typeof x==='string'?x:x.url,base).href;
const cache={addAll:async rs=>{for(const r of rs){const u=new URL(r.url);assert(fs.existsSync(path.join(root,u.pathname.split('/App-natura-vida/')[1])));assets.set(key(r),new Response(u.pathname));}},match:async r=>assets.get(key(r))?.clone()};
const ctx=vm.createContext({URL,Request,Response,caches:{open:async()=>cache},self:{location:new URL(base),addEventListener(){}},fetch:async()=>{fetched++;return new Response('network');}});
vm.runInContext(fs.readFileSync(path.join(root,'service-worker.js'),'utf8'),ctx);
(async()=>{await vm.runInContext('precacheRequiredAssets()',ctx);const ver=JSON.parse(fs.readFileSync(path.join(root,'app-version.json'))).version;
const call=(url,mode='cors')=>{ctx.req={url:new URL(url,base).href,mode};return vm.runInContext('appShellResponse(req)',ctx);};
assert.equal((await call('./js/ai-assistant.js?v='+ver)).status,200);
assert.equal((await call('./js/ai-assistant.js?v=11.0.4')).status,409);
assert.equal((await call('./js/not-present.js?v='+ver)).status,503);
assert.equal((await call('./','navigate')).status,200);assert.equal(fetched,0);console.log('Aislamiento de release y módulos opcionales OK');})().catch(e=>{console.error(e);process.exitCode=1});

// La URL de los scripts de la portada debe pasar el control de versión del SW.
const htmlRelease=require('node:fs').readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
const metaRelease=JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname,'..','app-version.json'),'utf8'));
for (const path of htmlRelease.matchAll(/src="js\/[^"?]+\.js\?v=([^"]+)"/g)){
  require('node:assert/strict').equal(path[1],metaRelease.version);
}
