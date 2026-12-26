/* Optional browser dictation. Audio may be processed by the browser's service.
   Natura Vida does not record/upload audio; the user explicitly starts each session. */
(function (w) {
  'use strict';
  const mounts=new WeakMap();
  const hint='Dictado del navegador: puede procesar tu voz fuera de Natura Vida.';
  const errors={
    'not-allowed':'No se autorizó el micrófono. Puedes seguir escribiendo.',
    'service-not-allowed':'El navegador no permitió el dictado. Puedes seguir escribiendo.',
    'audio-capture':'No hay micrófono disponible.',
    network:'No se pudo conectar al dictado del navegador.',
    'no-speech':'No escuché palabras. Intenta de nuevo o escribe.',
    'language-not-supported':'El navegador no admite este idioma.',
    aborted:'Dictado cancelado.',
  };
  function mount({button,input,status,send,language='es-BO'}={}) {
    if(!button||!input||!status)return ()=>{};
    mounts.get(button)?.();
    const Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
    let active=null,destroyed=false,localAvailable=false;
    const say=text=>{status.textContent=text;};
    const state=(name,label,text)=>{
      button.setAttribute('aria-label',label);
      button.setAttribute('title',label);
      button.setAttribute('aria-pressed',String(Boolean(active)));
      button.setAttribute('data-nv-voice',name);
      status.setAttribute('data-nv-voice',name);
      if(text!==undefined)say(text);
    };
    button.type='button';
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    state('idle','Dictar consulta',hint);
    if(typeof Recognition==='function'&&typeof Recognition.available==='function'){
      Promise.resolve().then(()=>Recognition.available({langs:[language],processLocally:true})).then(v=>{localAvailable=v==='available';}).catch(()=>{});
    }
    const textFor=(s,parts)=>s.before+(parts.filter(Boolean).length&&s.before&&!/\s$/.test(s.before)?' ':'')+parts.filter(Boolean).join(' ');
    const committed=s=>textFor(s,[...s.final.values()].filter(Boolean));
    const notifyInput=()=>input.dispatchEvent(new w.Event('input',{bubbles:true}));
    function finish(s,message,abort=false,discard=false){
      if(active!==s)return;
      active=null;w.clearTimeout(s.timer);w.clearTimeout(s.silence);
      for(const e of ['onstart','onend','onerror','onnomatch','onresult','onspeechend','onspeechstart'])s.rec[e]=null;
      if(abort){try{s.rec.abort();}catch{}}
      input.value=discard?s.before:committed(s);
      input.readOnly=s.oldReadOnly;
      if(send)send.disabled=s.oldSendDisabled||Boolean(input.disabled);
      if(input.isConnected)notifyInput();
      state('idle','Dictar consulta',message||hint);
    }
    function stop(s){
      if(active!==s||s.stopping)return;
      s.stopping=true;w.clearTimeout(s.timer);w.clearTimeout(s.silence);
      state('processing','Detener dictado','Terminando el dictado…');
      s.timer=w.setTimeout(()=>finish(s,s.final.size?'Dictado listo. Revisa el texto antes de enviarlo.':errors['no-speech'],true),3000);
      try{s.rec.stop();}catch{finish(s,s.final.size?'Dictado listo. Revisa el texto antes de enviarlo.':errors['no-speech'],true);}
    }
    function click(){
      if(destroyed||input.disabled)return;
      if(active){stop(active);return;}
      if(typeof Recognition!=='function'){say('Usa el micrófono de tu teclado o escribe.');input.focus();return;}
      let rec;try{rec=new Recognition();}catch{say('No pude abrir el dictado.');return;}
      if(localAvailable&&'processLocally' in rec){try{rec.processLocally=true;}catch{}}
      rec.lang=language;rec.continuous=false;rec.interimResults=true;rec.maxAlternatives=1;
      const s={rec,before:input.value||'',final:new Map(),stopping:false,timer:null,silence:null,oldReadOnly:Boolean(input.readOnly),oldSendDisabled:Boolean(send?.disabled)};
      active=s;input.readOnly=true;if(send)send.disabled=true;
      state('opening','Detener dictado','Abriendo micrófono…');
      rec.onstart=()=>{if(active===s&&!s.stopping)state('listening','Detener dictado','● Escuchando…');};
      rec.onspeechstart=()=>{if(active===s&&!s.stopping){w.clearTimeout(s.silence);state('listening','Detener dictado','● Escuchando…');}};
      rec.onspeechend=()=>{if(active===s&&!s.stopping){w.clearTimeout(s.silence);s.silence=w.setTimeout(()=>stop(s),1000);}};
      rec.onerror=e=>finish(s,errors[e.error]||'No se pudo continuar el dictado.',true);
      rec.onnomatch=()=>finish(s,errors['no-speech'],true);
      rec.onend=()=>finish(s,s.final.size?'Dictado listo. Revisa el texto antes de enviarlo.':errors['no-speech']);
      rec.onresult=e=>{
        if(active!==s||destroyed||!button.isConnected||!input.isConnected)return;
        const partial=[];
        for(let i=0;i<e.results.length;i++){
          const r=e.results[i],phrase=String(r[0]?.transcript||'').trim();
          if(r.isFinal){if(phrase)s.final.set(i,phrase);}else if(phrase)partial.push(phrase);
        }
        const next=textFor(s,[...s.final.values(),...partial]);
        const limit=input.maxLength>=0?input.maxLength:Infinity;
        if(next.length>limit){for(const [id] of [...s.final.entries()].reverse()){if(committed(s).length<=limit)break;s.final.delete(id);}finish(s,'El dictado no cabe completo. Revisa el texto.',true);return;}
        input.value=next;
        notifyInput();
        if(!s.stopping)state('writing','Detener dictado','● Escuchando y escribiendo…');
      };
      s.timer=w.setTimeout(()=>stop(s),30000);
      try{rec.start();}catch{finish(s,'No pude iniciar el dictado.',true);}
    }
    const cancel=()=>{if(active)finish(active,'Dictado cancelado.',true,true);};
    const keydown=e=>{if(e.key==='Escape'&&active){e.preventDefault();e.stopPropagation();cancel();}};
    const hidden=()=>{if(w.document.hidden)cancel();};
    button.addEventListener('click',click);
    w.document.addEventListener('keydown',keydown,true);
    w.document.addEventListener('visibilitychange',hidden);
    w.addEventListener('pagehide',cancel);
    const cleanup=()=>{if(destroyed)return;destroyed=true;if(active)finish(active,'',true,true);button.removeEventListener('click',click);w.document.removeEventListener('keydown',keydown,true);w.document.removeEventListener('visibilitychange',hidden);w.removeEventListener('pagehide',cancel);mounts.delete(button);};
    mounts.set(button,cleanup);return cleanup;
  }
  w.NVAIDictation={mount};
})(window);
