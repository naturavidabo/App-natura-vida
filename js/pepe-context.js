/* Contexto de lectura acotado a conversación, actor y proyecto. */
(function(){const api=(function contextModule(){
 const periods=Object.freeze({today:'hoy',yesterday:'ayer',week:'esta semana',month:'este mes'});
 const norm=x=>String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/^[¿¡]+|[?.!]+$/g,'').trim();
 function followup(question,entries,scope,now=Date.now()){
  const match=norm(question).match(/^(?:y (?:en )?|tambien (?:en )?)(hoy|ayer|esta semana|este mes)$/);if(!match)return null;
  const last=Array.isArray(entries)?entries.at(-1):null,c=last?.response?.nv134ReadContext;
  if(!scope||last?.role!=='assistant'||last.response?.engine!=='supabase'||c?.scope!==scope||c?.intent!=='sales_today'||!Object.hasOwn(periods,c.period)||!Number.isFinite(last.at)||now-last.at<0||now-last.at>600000)return {clarify:true};
  return {question:'Ventas de '+match[1]};
 }
 function context(result,scope){return scope&&result?.intent==='sales_today'&&result.source==='supabase'&&!result.partial&&Number.isFinite(Date.parse(result.checked_at))&&Object.hasOwn(periods,result.period||'today')?{intent:'sales_today',period:result.period||'today',scope}:null;}
 return {followup,context};
})();if(typeof module==='object'&&module.exports)module.exports=api;else window.NV134Context=api;})();
