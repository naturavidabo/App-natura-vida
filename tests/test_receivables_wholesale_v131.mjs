import assert from 'node:assert/strict';
import {answerBusinessQuery as ask,parseBusinessQuery} from '../supabase/functions/nv-agent/business-query.mjs';
const now=new Date('2026-12-19T20:32:00Z');
const snapshot=rows=>({complete:true,checkedAt:now.toISOString(),rows});
const orders=[
 {id:'m',name:'María',status:'pending',sale_id:null,lines:[{qty:1,price:35},{qty:1,price:60}]},
 {id:'p',name:'Pepe',status:'pending',sale_id:null,lines:[{qty:'1',price:'35.00'}]},
 {id:'d',name:'No incluir entrega',status:'delivered',sale_id:'sold',lines:[{qty:1,price:500}]},
 {id:'c',name:'No incluir cancelado',status:'cancelled',sale_id:null,lines:[{qty:2,price:200}]},
 {id:'l',name:'No incluir enlazado',status:'pending',sale_id:'sold',lines:[{qty:1,price:500}]}
];
const adapter={
 salesToday:async ({from,to})=>{assert.ok(from.endsWith('04:00:00.000Z'));assert.ok(new Date(to)>now);return snapshot([{id:'sold',status:'recorded',total:1275}])},
 receivables:async()=>({...snapshot([{id:'sold',status:'recorded',total:100,paid:100,payment_status:'paid'}]),payments:[]}),
 wholesaleExposure:async()=>snapshot(orders)
};
const p=await ask('¿Cuánto falta por cobrar?',adapter,{now});
assert.equal(p.pending_bob,0);assert.equal(p.pending_orders_bob,130);assert.equal(p.pending_orders_count,2);
assert.match(p.answer,/María: Bs 95\.00; Pepe: Bs 35\.00/);assert.doesNotMatch(p.answer,/enlazado|cancelado|entrega: Bs/);
const c=await ask('¿Cuánto vendimos esta semana y cuánto falta por cobrar?',adapter,{now});
assert.equal(c.intent,'sales_and_receivables');assert.equal(c.sales.total_bob,1275);assert.equal(c.receivables.pending_orders_bob,130);
assert.equal(parseBusinessQuery('¿Cuánto vendimos esta semana y cuánto queda por cobrar?').intent,'sales_and_receivables');
const partial=await ask('Saldo por cobrar',{...adapter,wholesaleExposure:async()=>{throw Error('denied')}},{now});
assert.equal(partial.pending_bob,0);assert.equal(partial.pending_orders_bob,null);assert.match(partial.answer,/No pude verificar el importe de los pedidos/);
const malformed=await ask('Cobranzas',{...adapter,wholesaleExposure:async()=>snapshot([{...orders[0],lines:[{qty:1,price:'error'}]}])},{now});
assert.equal(malformed.pending_orders_bob,null);
const repeat=await ask('Cobranzas',{...adapter,wholesaleExposure:async()=>snapshot([orders[0],orders[0]])},{now});
assert.equal(repeat.pending_orders_bob,null);
console.log('María 95 + Pepe 35 = 130; no duplica ligados, entregados o cancelados; respuesta doble, errores sin convertirlos en cero.');
