const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8');
function installFixture(href='https://fixture.invalid/app/'){
 const nodes=Object.fromEntries(['nvInstallBanner','nvInstallAction','nvInstallHelp','nvInstallDesc','nvInstallClose','nvInstallShare','nvInstallShareStatus'].map(id=>[id,{hidden:true,addEventListener(name,cb){this[name]=cb;},scrollIntoView(){}}]));
 const events={},storage=new Map();let mode=false,chat=false,prompts=0;
 const doc={readyState:'complete',getElementById:id=>nodes[id],querySelector:s=>s==='.nvAiChatFirstV131'&&chat?{}:null,addEventListener(){}};
 const win={matchMedia:()=>({get matches(){return mode;},addEventListener(){}}),addEventListener:(n,cb)=>events[n]=cb};
 const ctx={window:win,document:doc,navigator:{userAgent:'Android',platform:'Linux',maxTouchPoints:2},location:{href},localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},URL,Date,requestAnimationFrame:fn=>fn()};
 vm.runInNewContext(read('js/install-assistant.js'),ctx);
 return {nodes,events,win,storage,setChat:x=>chat=x,showPrompt(){events.beforeinstallprompt({preventDefault(){},prompt:async()=>{prompts++;},userChoice:Promise.resolve({outcome:'accepted'})});},prompts:()=>prompts};
}
(async()=>{
 const x=installFixture();assert.equal(x.nodes.nvInstallBanner.hidden,false);x.showPrompt();assert.equal(x.nodes.nvInstallAction.textContent,'Instalar ahora');await x.nodes.nvInstallAction.click();assert.equal(x.prompts(),1);assert.equal(x.nodes.nvInstallBanner.hidden,true);
 const y=installFixture();y.nodes.nvInstallClose.click();assert.equal(y.nodes.nvInstallBanner.hidden,true);y.win.NVInstall.show();assert.equal(y.nodes.nvInstallBanner.hidden,false);y.setChat(true);y.events['nv:ai-route-changed']();assert.equal(y.nodes.nvInstallBanner.hidden,true);
 const recovery=installFixture('https://fixture.invalid/app/?code=fixture');recovery.win.NVInstall.show();assert.equal(recovery.nodes.nvInstallBanner.hidden,true);
 const source=read('js/inbox-push.js');assert(source.includes("session?.user?.id!==expectedUser"));assert(source.includes("who()!==expectedUser"));assert(source.includes("api('subscribe',{subscription:sub.toJSON()},8000,user)"));
 console.log('Instalación: consentimiento, aplazamiento, chat y recuperación; guardas de identidad push.');
})().catch(e=>{console.error(e);process.exitCode=1});
