'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync(require('node:path').join(__dirname,'../js/ai-dictation.js'),'utf8');
function fixture({support=true,local=false}={}){
 let instances=[];
 class Mic{constructor(){instances.push(this);this.processLocally=false;}start(){this.started=true;this.onstart();}stop(){this.stopped=true;}abort(){this.aborted=true;}}
 if(local)Mic.available=async()=> 'available';
 class Element extends EventTarget{constructor(){super();this.attrs={};this.value='';this.maxLength=-1;this.isConnected=true;}setAttribute(k,v){this.attrs[k]=v;}focus(){this.focused=true;}}
 const win=new Element(),button=new Element(),input=new Element(),status=new Element(),send=new Element();
 Object.assign(win,{document:new Element(),Event,setTimeout,clearTimeout,confirm(){throw Error('No debe abrir diálogos propios');}});
 if(support)win.webkitSpeechRecognition=Mic;
 vm.runInNewContext(src,{window:win,Promise});
 const cleanup=win.NVAIDictation.mount({button,input,status,send});
 return {button,input,status,send,win,click:()=>button.dispatchEvent(new Event('click')),cleanup,instances};
}
const words=(text,final)=>Object.assign([{transcript:text}],{isFinal:final});
(async()=>{
 const a=fixture();assert.match(a.status.textContent,/procesar tu voz/);a.input.value='Pepe';a.click();
 const mic=a.instances[0];assert.equal(mic.lang,'es-BO');assert.equal(mic.interimResults,true);assert.equal(a.button.attrs['data-nv-voice'],'listening');assert.equal(a.send.disabled,true);
 mic.onresult({results:[words('stock del',false)],resultIndex:0});assert.equal(a.input.value,'Pepe stock del');assert.equal(a.button.attrs['data-nv-voice'],'writing');
 mic.onresult({results:[words('stock del aceite',true)],resultIndex:0});mic.onresult({results:[words('stock del aceite',true)],resultIndex:0});
 assert.equal(a.input.value,'Pepe stock del aceite');a.click();assert.equal(mic.stopped,true);mic.onend();assert.match(a.status.textContent,/Revisa el texto/);assert.equal(a.send.disabled,false);assert.equal(a.input.readOnly,false);
 a.click();const second=a.instances[1],late=second.onresult;a.cleanup();late({results:[words('tardío',true)]});assert.equal(second.aborted,true);assert.equal(a.input.value,'Pepe stock del aceite');
 const c=fixture({support:false});c.click();assert.equal(c.input.focused,true);assert.match(c.status.textContent,/teclado/);c.cleanup();
 const d=fixture({local:true});await new Promise(resolve=>setImmediate(resolve));d.click();assert.equal(d.instances[0].processLocally,true);d.instances[0].onerror({error:'not-allowed'});assert.match(d.status.textContent,/No se autorizó/);d.cleanup();
 const e=fixture();e.input.value='1234';e.input.maxLength=5;e.click();e.instances[0].onresult({results:[words('larga',true)]});assert.equal(e.input.value,'1234');assert.equal(e.instances[0].aborted,true);e.cleanup();
 const f=fixture();f.click();f.instances[0].onresult({results:[words('parcial',false)]});f.win.document.hidden=true;f.win.document.dispatchEvent(new Event('visibilitychange'));assert.equal(f.instances[0].aborted,true);assert.equal(f.input.value,'');assert.match(f.status.textContent,/cancelado/);f.cleanup();
 const g=fixture();g.click();g.instances[0].onspeechend();await new Promise(resolve=>setTimeout(resolve,1050));assert.equal(g.instances[0].stopped,true);g.instances[0].onend();g.cleanup();
 console.log('Dictado: sin diálogos propios, estados visibles, texto provisional y final, silencio, errores, cancelación y no envío automático.');
})().catch(e=>{console.error(e);process.exitCode=1;});
