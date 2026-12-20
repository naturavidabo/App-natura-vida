'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../js/ai-dictation.js'),'utf8');
function fixture({support=true,local=false,accept=true}={}){
 let confirmed=0,instances=[];
 class Mic{constructor(){instances.push(this);this.processLocally=false;}start(){this.started=true;this.onstart();}stop(){this.stopped=true;}abort(){this.aborted=true;}}
 if(local)Mic.available=async()=> 'available';
 class Element extends EventTarget{constructor(){super();this.attrs={};this.value='';this.maxLength=-1;this.isConnected=true;}setAttribute(k,v){this.attrs[k]=v;}focus(){this.focused=true;}}
 const win=new Element(),button=new Element(),input=new Element(),status=new Element();
 Object.assign(win,{document:new Element(),Event,setTimeout,clearTimeout,confirm(msg){assert.match(msg,/enviar tu voz/);confirmed++;return accept;}});
 if(support)win.webkitSpeechRecognition=Mic;
 vm.runInNewContext(src,{window:win,Promise});
 const cleanup=win.NVAIDictation.mount({button,input,status});
 const click=()=>button.dispatchEvent(new Event('click'));
 return {button,input,status,win,click,cleanup,instances,get confirmed(){return confirmed;}};
}
const words=(text,final)=>Object.assign([{transcript:text}],{isFinal:final});
(async()=>{
 const a=fixture();let edits=0;a.input.addEventListener('input',()=>edits++);
 a.input.value='Pepe';a.click();
 const mic=a.instances[0];
 assert.equal(a.confirmed,1);assert.equal(mic.lang,'es-BO');assert.equal(a.button.attrs['aria-pressed'],'true');
 mic.onresult({results:[words('no insertar',false)],resultIndex:0});assert.equal(edits,0);
 mic.onresult({results:[words('stock del aceite',true)],resultIndex:0});
 mic.onresult({results:[words('stock del aceite',true)],resultIndex:0});
 assert.equal(a.input.value,'Pepe stock del aceite');assert.equal(edits,1);
 a.click();assert.equal(mic.stopped,true);mic.onend();assert.match(a.status.textContent,/Revisa el texto/);
 a.click();const second=a.instances[1], late=second.onresult;
 a.cleanup();late({results:[words('tardío',true)],resultIndex:0});
 assert.equal(second.aborted,true);assert.equal(edits,1);
 const b=fixture({accept:false});b.click();assert.equal(b.instances[0].started,undefined);assert.match(b.status.textContent,/sin activar/);b.cleanup();
 const c=fixture({support:false});c.click();assert.equal(c.input.focused,true);assert.match(c.status.textContent,/teclado/);c.cleanup();
 const d=fixture({local:true});await new Promise(resolve=>setImmediate(resolve));d.click();
 assert.equal(d.confirmed,0);assert.equal(d.instances[0].processLocally,true);
 d.instances[0].onerror({error:'not-allowed'});assert.match(d.status.textContent,/No se autorizó/);d.cleanup();
 const e=fixture();e.input.value='1234';e.input.maxLength=5;e.click();e.instances[0].onresult({results:[words('larga',true)],resultIndex:0});
 assert.equal(e.input.value,'1234');assert.equal(e.instances[0].aborted,true);e.cleanup();
 const f=fixture();f.click();f.win.document.hidden=true;f.win.document.dispatchEvent(new Event('visibilitychange'));
 assert.equal(f.instances[0].aborted,true);assert.match(f.status.textContent,/cancelado/);f.cleanup();
 console.log('Dictado: consentimiento, local, editable, no interim/duplicados, errores, limpieza y teclado verificados con API simulada.');
})().catch(e=>{console.error(e);process.exitCode=1;});
