import assert from 'node:assert/strict';
import {answerBusinessQuery as answer} from '../../supabase/functions/nv-agent/business-query.mjs';
const now=new Date(), checkedAt=now.toISOString();
const snap=rows=>({rows,checkedAt,complete:true});
const fixture={
 deliveryReadiness:async()=>({checkedAt,complete:true,products:{p:{name:'Aceite',available:1}},orders:[{id:'o',name:'Pepe',created_at:checkedAt,lines:[{id:'p',qty:2}]}]}),
 receivables:async()=>({...snap([{id:'s',total:110,paid:80,payment_status:'pending',status:'recorded'}]),payments:[]}),
 wholesaleExposure:async()=>snap([]),
 inventory:async()=>snap([{id:'p',name:'Aceite',stock:1,minStock:5}])
};
const q='¿Qué debo atender primero?';
const result=await answer(q,fixture,{now});
assert.equal(result.intent,'business_priorities');
assert.equal(result.priorities.short,1);
assert.equal(result.priorities.due,30);
assert.equal(result.priorities.low,1);
assert.equal(result.partial,false);
const missing=await answer(q,{...fixture,inventory:async()=>{throw Error('sin stock');}},{now});
assert.equal(missing.priorities.low,null);assert.equal(missing.partial,true);assert.match(missing.answer,/no los tomé como cero/i);
const no=await answer(q,{},{now});assert.equal(no.source,null);
assert.notEqual((await answer('Registra qué debo atender primero',fixture,{now})).intent,'business_priorities');
console.log('Prioridades: cruce de 3 módulos, fallos parciales, sin datos y acción no confundida con consulta.');
