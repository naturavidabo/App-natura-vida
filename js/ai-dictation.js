/* Optional browser microphone. No media upload, app-side recording, or automatic submission. */
(function (w) {
  'use strict';
  const mounts=new WeakMap();
  const errors={
    'not-allowed':'No se autorizó el micrófono. Puedes seguir escribiendo.',
    'service-not-allowed':'El navegador no permitió el dictado. Puedes seguir escribiendo.',
    'audio-capture':'No hay un micrófono disponible. Puedes seguir escribiendo.',
    network:'No se pudo conectar al servicio de dictado del navegador. Puedes seguir escribiendo.',
    'no-speech':'No escuché palabras. Intenta de nuevo o escribe.',
    'language-not-supported':'El navegador no admite este español para dictado. Puedes seguir escribiendo.',
    aborted:'Dictado cancelado. Puedes seguir escribiendo.',
  };
  function mount({button,input,status,language='es-BO'}={}) {
    if (!button||!input||!status) return ()=>{};
    mounts.get(button)?.();
    const Recognition=w.SpeechRecognition||w.webkitSpeechRecognition;
    let active=null, destroyed=false, localAvailable=false;
    const say=text=>{status.textContent=text;};
    const buttonState=label=>{
      button.setAttribute('aria-label',label);
      button.setAttribute('title',label);
      button.setAttribute('aria-pressed',String(Boolean(active)));
    };
    button.type='button';
    status.setAttribute('role','status');
    status.setAttribute('aria-live','polite');
    buttonState('Dictar consulta');
    if (typeof Recognition==='function'&&typeof Recognition.available==='function') {
      Promise.resolve().then(()=>Recognition.available({langs:[language],processLocally:true}))
        .then(state=>{localAvailable=state==='available';}).catch(()=>{});
    }
    function finish(s,message,abort=false) {
      if (active!==s) return;
      active=null;
      w.clearTimeout(s.timer);
      for (const e of ['onstart','onend','onerror','onnomatch','onresult']) s.rec[e]=null;
      if (abort) {try{s.rec.abort();}catch{}}
      buttonState('Dictar consulta');
      if (message&&!destroyed) say(message);
    }
    function click() {
      if (destroyed) return;
      if (active) {
        const s=active;
        if (s.stopping) return;
        s.stopping=true;
        say('Terminando el dictado…');
        w.clearTimeout(s.timer);
        s.timer=w.setTimeout(()=>finish(s,'Dictado detenido. Puedes seguir escribiendo.',true),3000);
        try{s.rec.stop();}catch{finish(s,'Dictado detenido. Puedes seguir escribiendo.',true);}
        return;
      }
      if (typeof Recognition!=='function') {
        say('Tu navegador no ofrece dictado aquí. Escribe o usa el micrófono de tu teclado.');
        input.focus();
        return;
      }
      let rec;
      try{rec=new Recognition();}catch{say('No pude abrir el dictado. Puedes seguir escribiendo.');return;}
      let local=false;
      if (localAvailable&&'processLocally' in rec) {
        try{rec.processLocally=true;local=rec.processLocally===true;}catch{}
      }
      if (!local&&!w.confirm('El dictado puede enviar tu voz al servicio del navegador para convertirla en texto. Natura Vida no graba ni sube el audio. Puedes escribir en su lugar. ¿Quieres iniciar el dictado?')) {
        say('Micrófono sin activar. Puedes seguir escribiendo.');
        return;
      }
      rec.lang=language;
      rec.continuous=false;
      rec.interimResults=false;
      rec.maxAlternatives=1;
      const s={rec,finals:new Set(),received:false,stopping:false,timer:null};
      active=s;
      buttonState('Detener dictado');
      say('Abriendo el micrófono…');
      rec.onstart=()=>{if(active===s&&!s.stopping)say('Escuchando… Toca el micrófono para terminar o pulsa Escape para cancelar.');};
      rec.onerror=event=>finish(s,errors[event.error]||'El dictado no pudo continuar. Puedes seguir escribiendo.',true);
      rec.onnomatch=()=>finish(s,errors['no-speech'],true);
      rec.onend=()=>finish(s,s.received?'Dictado listo. Revisa el texto antes de enviarlo.':s.stopping?'Dictado detenido. Puedes seguir escribiendo.':errors['no-speech']);
      rec.onresult=event=>{
        if(active!==s||destroyed||!button.isConnected||!input.isConnected)return;
        const words=[];
        for(let i=event.resultIndex||0;i<event.results.length;i++){
          const r=event.results[i];
          if(!r.isFinal||s.finals.has(i))continue;
          s.finals.add(i);
          const phrase=String(r[0]?.transcript||'').trim();
          if(phrase)words.push(phrase);
        }
        if(!words.length)return;
        const before=input.value||'', gap=before&&!/\s$/.test(before)?' ':'', transcript=words.join(' ');
        const limit=input.maxLength>=0?input.maxLength:Infinity;
        if(before.length+gap.length+transcript.length>limit){
          finish(s,'El dictado no cabe completo. Acorta el mensaje o sigue escribiendo.',true);
          return;
        }
        s.received=true;
        input.value=before+gap+transcript;
        input.dispatchEvent(new w.Event('input',{bubbles:true}));
      };
      s.timer=w.setTimeout(()=>finish(s,'El dictado alcanzó su límite de tiempo. Puedes seguir escribiendo.',true),30000);
      try{rec.start();}catch{finish(s,'No pude iniciar el dictado. Puedes seguir escribiendo.',true);}
    }
    const cancel=()=>{if(active)finish(active,'Dictado cancelado. Puedes seguir escribiendo.',true);};
    const keydown=e=>{if(e.key==='Escape'&&active){e.preventDefault();e.stopPropagation();cancel();}};
    const hidden=()=>{if(w.document.hidden)cancel();};
    button.addEventListener('click',click);
    w.document.addEventListener('keydown',keydown,true);
    w.document.addEventListener('visibilitychange',hidden);
    w.addEventListener('pagehide',cancel);
    const cleanup=()=>{
      if(destroyed)return;
      destroyed=true;
      if(active)finish(active,'',true);
      button.removeEventListener('click',click);
      w.document.removeEventListener('keydown',keydown,true);
      w.document.removeEventListener('visibilitychange',hidden);
      w.removeEventListener('pagehide',cancel);
      mounts.delete(button);
    };
    mounts.set(button,cleanup);
    return cleanup;
  }
  w.NVAIDictation={mount};
})(window);
