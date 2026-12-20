import assert from 'node:assert/strict';
import {answerBusinessQuery as ask,boliviaDayBounds,boliviaSalesBounds,parseBusinessQuery} from '../supabase/functions/nv-agent/business-query.mjs';
const now=new Date('2026-12-19T03:30:00Z');
const checkedAt='2026-12-19T03:29:57Z';
const complete=rows=>({rows,complete:true,checkedAt});
const inventory=[
  {id:'a',name:'Aceite de coco de 100 ml',sku:'COCO100',stock:0,minStock:2},
  {id:'b',name:'Aceite de coco de 1000 ml',sku:'COCO1000',stock:9,minStock:2},
  {id:'c',name:'Crema',sku:'CREMA',stock:null,minStock:2},
];
const calls=[];
const adapter={
  async inventory(){calls.push('inventory');return complete(inventory);},
  async salesToday(bounds){calls.push(bounds);return complete([{id:'s1',total:'43.05',status:'recorded'},{id:'s2',total:100,status:'voided'},{id:'s3',total:3.90,status:'recorded'}]);},
  async wholesalePending(){calls.push('wholesale');return complete([{id:'w1',status:'pending'},{id:'w2',status:'cancelled'},{id:'w3',status:'delivered'}]);},
};
const q=(query,a=adapter)=>ask(query,a,{now});
assert.equal(parseBusinessQuery('aumentar treinta frascos de 100 ml'),null);
assert.equal((await q('aumentar treinta frascos de 100 ml')).source,null);
assert.equal(calls.length,0);
assert.equal((await q('¿Stock de COCO100?')).stock,0);
assert.equal((await q('Stock de Crema')).stock,null);
const exact=await q('Stock de aceite 100 ml');assert.equal(exact.stock,0);assert.match(exact.answer,/Aceite de coco de 100 ml/);
assert.equal((await q('Stock de 100 ml')).intent,'clarify');
assert.equal((await q('Stock bajo')).count,1);
assert.equal((await q('Stock bajo')).unverified_count,1);
const sales=await q('Cuánto vendimos hoy');
assert.equal(sales.total_bob,46.95);
assert.equal(sales.checked_at,'2026-12-19T03:29:57.000Z');
assert.equal(sales.source,'supabase');
assert.deepEqual(calls.at(-1),{from:'2026-12-18T04:00:00.000Z',to:'2026-12-19T04:00:00.000Z'});
assert.equal(boliviaDayBounds(new Date('2026-12-19T04:00:00Z')).from,'2026-12-19T04:00:00.000Z');
assert.equal((await q('Pedidos mayoristas por entregar')).count,1);
assert.equal((await q('Pedidos pendientes',{wholesalePending:async()=>complete([])})).count,0);
assert.equal((await q('Pedidos pendientes',{wholesalePending:async()=>({rows:[],checkedAt,complete:false})})).source,null);
assert.equal((await q('Ventas de hoy',{salesToday:async()=>{throw new Error('credential');}})).source,null);
assert.equal((await q('Ventas de hoy',{salesToday:async()=>complete([{id:'bad',total:null,status:'recorded'}])})).source,null);
const multi=await q('Ventas de hoy y stock bajo');assert.equal(multi.intent,'multi_read');assert.equal(multi.sections.length,2);assert.equal(multi.sections[0].total_bob,46.95);assert.equal(multi.sections[1].count,1);
console.log('Business query: exact/ambiguous product, zero/unknown, Bolivia midnight, totals, orders, degradation and operation separation OK.');

const ledger = (payments)=>({complete:true,checkedAt:now.toISOString(),rows:[
 {id:'s1',reference:'NV-001',status:'recorded',payment_status:'partial',total:100,paid:20},
 {id:'s2',reference:'NV-002',status:'recorded',payment_status:'paid',total:90},
 {id:'void',status:'voided',total:900,paid:0}
],payments});
const payments=[
 {id:'p1',payload:{status:'paid',allocations:[{operationId:'s1',amount:15},{operationId:'historical',amount:20}]}},
 {id:'p2',payload:{saleId:'s1',amount:10}},
 {id:'p3',payload:{saleId:'s1',amount:5,status:'voided'}}
];
const receivable=await ask('¿Cuánto falta cobrar?',{receivables:async()=>ledger(payments)},{now});
assert.equal(receivable.pending_bob,55);assert.equal(receivable.collected_bob,45);assert.equal(receivable.sold_bob,100);
assert.match(receivable.answer,/NV-001: Bs 55\.00/);assert.match(receivable.answer,/No incluye cuentas históricas/);
const duplicate=await ask('Cobranzas',{receivables:async()=>ledger([...payments,payments[0]])},{now});
assert.equal(duplicate.source,null);
assert.equal(parseBusinessQuery('Registra un cobro'),null);
console.log('Cobranzas: venta, abonos asignados, anulación, alcance histórico y rechazo de duplicación.');

const people={clients:async()=>complete([{id:'a',name:'María López',city:'La Paz'},{id:'b',name:'Maria Paz',city:'Santa Cruz'},{id:'c',name:'Juan',city:'La Paz'}])};
const marias=await ask('Muéstrame las clientas con María',people,{now});
assert.equal(marias.count,2);assert.equal(new Set(marias.client_matches.map(x=>x.id)).size,2);
assert.equal((await ask('Clientes en Santa Cruz',people,{now})).client_matches[0].id,'b');
assert.equal(parseBusinessQuery('Clientes de Ana').intent,'clarify');
console.log('Clientes: María sin depender de tildes, localidad, fichas separadas y sin adivinar relaciones.');

const juanes={clients:async()=>({...complete([{id:'record-jm',name:'Juan Mamani',city:'La Paz'}]),saleNames:[
 {name:'Juan Mamani',clientId:'record-jm'},
 {name:'Juan',clientId:'record-jm'},
 {name:'Juan Carlos',clientId:null},
 {name:'Juan Anónimo',clientId:'no-visible'}
]})};
const juan=await ask('Busca clientes Juan',juanes,{now});
assert.equal(juan.client_matches.length,1);
assert.match(juan.answer,/«Juan» figura en Ventas y está vinculado a la ficha de Juan Mamani/);
assert.match(juan.answer,/«Juan Carlos» figura en Ventas sin ficha vinculada/);
assert.doesNotMatch(juan.answer,/Anónimo/);
console.log('Clientes y ventas: alias vinculado, venta sin ficha y ámbito de permisos.');

for(const phrase of ['buscar Juan','Buscá Juan','Busca cliente Juan','Buscar el cliente Juan','Quiero buscar a Juan']){
 const hit=await ask(phrase,juanes,{now});
 assert.equal(hit.client_matches.length,1);
 assert.match(hit.client_matches[0].description,/En ventas también figura como Juan/);
}
assert.notEqual(parseBusinessQuery('buscar productos')?.intent,'client_search');
console.log('Búsqueda breve: cinco variantes abren la misma ficha con el alias visible.');
const monday=new Date('2027-02-01T04:00:00Z');
assert.deepEqual(boliviaSalesBounds(monday,'yesterday'),{from:'2027-01-31T04:00:00.000Z',to:'2027-02-01T04:00:00.000Z'});
assert.equal(boliviaSalesBounds(new Date('2027-02-01T03:59:00Z'),'month').from,'2027-01-01T04:00:00.000Z');
assert.equal(boliviaSalesBounds(monday,'week').from,'2027-02-01T04:00:00.000Z');
assert.equal(boliviaSalesBounds(new Date('2027-02-07T22:00:00Z'),'week').from,'2027-02-01T04:00:00.000Z');
const expectedPeriods=[['¿Cuánto vendí ayer?','yesterday'],['Ventas de esta semana','week'],['¿Cuánto vendimos este mes?','month']];
for(const [phrase,period] of expectedPeriods){
 const out=await ask(phrase,{salesToday:async b=>{assert.deepEqual(b,boliviaSalesBounds(now,period));return complete([{id:'kept',total:'150.00',status:'recorded'},{id:'discard',total:'60.00',status:'voided'}]);}},{now});
 assert.equal(out.period,period);assert.equal(out.total_bob,150);assert.equal(out.count,1);assert.match(out.answer,/No equivale a lo cobrado/);
}
assert.equal(parseBusinessQuery('Ventas de hoy y ayer').intent,'clarify');
assert.equal(parseBusinessQuery('Ventas de Juan ayer').intent,'clarify');
assert.notEqual(parseBusinessQuery('Cuánto cobré ayer')?.intent,'sales_today');
console.log('Periodos: ayer, semana y mes, límites de Bolivia, mezcla y ventas anuladas.');
