'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const text=fs.readFileSync(path.join(__dirname,'../js/inbox.js'),'utf8');
let starts=0,events=0;
class Audio {
  constructor(){this.currentTime=10;this.state='suspended';this.destination={};}
  async resume(){this.state='running';}
  async suspend(){this.state='suspended';}
  createOscillator(){return {frequency:{},connect(){},disconnect(){},start(){starts++;},stop(){}};}
  createGain(){return {gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};}
}
const settings=new Map();
const window={localStorage:{getItem:key=>settings.get(key),setItem:(key,val)=>settings.set(key,val)},AudioContext:Audio,dispatchEvent:e=>{assert.equal(e.type,'nv:inbox-new');events++;}};
const session={onlineUserId:'admin',roleName:'Administrador'};
const app=new Function('window','AppState','requireAuth','isAdmin','CustomEvent',text+';return {toggleInboxSoundV131,notifyIncomingInboxV131,setInboxToneV131,previewInboxToneV131,inboxSoundRequestedV131}')(window,{session},()=>true,()=>true,class{constructor(type,opts){this.type=type;this.detail=opts?.detail;}});
const msg=(id,o={})=>({eventType:'INSERT',new:{id,sender_user_id:'seller',recipient_role:'Administrador',status:'unread',...o}});
(async()=>{
  app.notifyIncomingInboxV131(msg('quiet'));
  assert.equal(starts,0,'silent until gesture');assert.equal(events,1);
  assert(await app.toggleInboxSoundV131());assert.equal(starts,2,'test chime');
  assert(app.notifyIncomingInboxV131(msg('direct')));assert.equal(starts,4);
  assert(!app.notifyIncomingInboxV131(msg('direct')),'no duplicate sound');
  assert(!app.notifyIncomingInboxV131(msg('own',{sender_user_id:'admin'})),'no own messages');
  assert(!app.notifyIncomingInboxV131(msg('other',{recipient_user_id:'other'})),'no sound for another user');
  assert(!app.notifyIncomingInboxV131({...msg('edit'),eventType:'UPDATE'}),'no sound for read/update');
  assert(!await app.toggleInboxSoundV131());app.notifyIncomingInboxV131(msg('muted'));assert.equal(starts,4);
  assert(app.setInboxToneV131('strong'));assert.equal(settings.get('nv_inbox_tone:admin'),'strong');
  await app.previewInboxToneV131('strong');assert.equal(starts,7,'tone audibly distinct with three notes');
  assert(!app.inboxSoundRequestedV131(),'preview must stay muted');
  assert.equal(events,3,'visual updates still work when muted');
  console.log('Buzón: avisos nuevos, sonido por gesto, sin duplicados, sin avisar a otra cuenta, silencio reversible.');
})().catch(e=>{console.error(e);process.exitCode=1;});
