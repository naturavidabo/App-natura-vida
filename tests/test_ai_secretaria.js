/* Prueba funcional (ejecuta de verdad) de la lógica de secretaría/auditoría/consejos del asistente V11.
   Usa las funciones reales del código fuente con datos de ejemplo; no usa ningún dato de clientes reales. */
const fs=require('fs'),path=require('path'),assert=require('assert');
const ai=fs.readFileSync(path.join(__dirname,'..','js/ai-assistant.js'),'utf8');
const sl=fs.readFileSync(path.join(__dirname,'..','js/sales.js'),'utf8');
const cut=(src,from,to)=>{const a=src.indexOf(from),b=src.indexOf(to,a);assert(a>=0&&b>a,`No se encontró ${from}`);return src.slice(a,b);};
const block=cut(ai,'// ===== V11: secretaría','  function directorOperationalResponseV830');
const normalizedNameSrc=ai.match(/function normalizedName[^\n]*\n/)[0];
const moneySrc=cut(ai,'function extractMoneyAmount','function extractFrequency');
const backSrc=cut(sl,'function backordersStatsV11','function backorderChipV11');

const day=86400000,now=Date.now();
const AppState={
  products:[{id:'p1',name:'Crema',stock:0,cost:30},{id:'p2',name:'Jabón',stock:10,cost:5}],
  clients:[{id:'c1',name:'María Ejemplo',phone:''},{id:'c2',name:'Juan Prueba',phone:'70000002'},{id:'c3',name:'Pedro Demo',phone:'70000003'}],
  sales:[
    {id:'s1',clientId:'c1',clientName:'María Ejemplo',total:100,pendingBalance:80,date:now-45*day,items:[{productId:'p2',productName:'Jabón',qty:2,unitPrice:50}]},
    {id:'s2',clientId:'c2',clientName:'Juan Prueba',total:40,pendingBalance:0,date:now-2*day,edited:true,editedAt:now-day,previousTotal:30,items:[{productId:'p2',productName:'Jabón',qty:1,unitPrice:40}]},
    {id:'s3',clientId:'c3',clientName:'Pedro Demo',total:60,pendingBalance:0,date:now-1*day,hasBackorder:true,backorders:{p1:3},items:[{productId:'p1',productName:'Crema',qty:3,unitPrice:20}]},
    {id:'s4',clientId:'',clientName:'Cliente ocasional',total:5,pendingBalance:0,date:now-3*day,voided:true,items:[]}
  ]
};
const stubs=`
  const window={saleBalanceV725:s=>Number(s.pendingBalance||0),backordersStatsV11:true};
  const esc=s=>String(s==null?'':s);
  const money=n=>'Bs '+Number(n||0).toFixed(2);
  const round2=n=>Math.round(Number(n||0)*100)/100;
  const clientDisplayName=c=>c.name;
  const focusedClientRecord=()=>null;
  const resolveClientFromText=q=>{const n=normalizedName(q);return AppState.clients.find(c=>n.includes(normalizedName(c.name).split(' ')[0]))||null;};
  const productCostV827=p=>Number(p.cost||0);
  const stockStats=()=>({critical:[{name:'Crema'}]});
  const saleBalanceV725=s=>Number(s.pendingBalance||0);
`;
const make=new Function('AppState',stubs+normalizedNameSrc+moneySrc+backSrc+block+`
  return {detectSalesOpV11,salesOpsProposalV11,salesOpsResponseV11,auditReportV11,adviceV11,isSalesOpsV11,auditSignalsV11,isAuditOrAdviceV11};`);
const t=make(AppState);

let d=t.detectSalesOpV11('anula la última venta de María');
assert(d&&d.op==='sale_void'&&d.sale.id==='s1','Anular la venta de María debe encontrar su venta');
d=t.detectSalesOpV11('edita la venta de Juan, el cliente quiere menos');
assert(d&&d.op==='sale_edit'&&d.sale.id==='s2','Editar la venta de Juan');
d=t.detectSalesOpV11('Pedro pagó solo Bs 20 de la última venta');
assert(d&&d.op==='sale_adjust_payment'&&d.sale.id==='s3'&&d.amount===20,'Cambiar lo cobrado con monto');
d=t.detectSalesOpV11('muéstrame el recibo de la última venta');
assert(d&&d.op==='open_receipt'&&d.sale.id==='s3','Recibo de la última venta (ignora las anuladas)');
d=t.detectSalesOpV11('¿qué tengo por entregar?');
assert(d&&d.op==='open_backorders','Pendientes de entrega');
assert(t.detectSalesOpV11('prepara una venta para Juan de 3 jabones')===null,'No debe quitarle a las ventas nuevas su flujo normal');
assert(t.detectSalesOpV11('hola cómo estás')===null,'Una charla normal no es una operación');
assert(t.detectSalesOpV11('anula la última venta de Desconocido').sale===null,'Un cliente desconocido no puede seleccionar la última venta global');
assert(t.salesOpsProposalV11('anula la venta de Desconocido')===null,'No crear propuesta para un cliente inexistente');
assert(t.detectSalesOpV11('anula una venta').sale===null,'No asumir cuál venta se anula');
const prop=t.salesOpsProposalV11('anula la venta de María');
assert(prop.type==='sale_void'&&prop.saleId==='s1','La propuesta lleva el id de la venta');
assert(/sin tu confirmación/.test(t.salesOpsResponseV11('anula la venta de María').body),'Debe avisar que no cambia nada sin confirmar');

const audit=t.auditReportV11();
const text=audit.list.join(' | ');
assert(/más de 30 días/.test(text)&&/María Ejemplo/.test(text),'Auditoría: deuda antigua de María');
assert(/por debajo del costo/.test(text),'Auditoría: venta bajo costo (Crema a 20 con costo 30)');
assert(/sin stock/.test(text),'Auditoría: pendiente de entrega');
assert(/sin teléfono/.test(text),'Auditoría: deudor sin teléfono');
assert(/editadas/.test(text),'Auditoría: ventas editadas');
assert(audit.body.includes('3'),'Debe contar solo las 3 ventas vigentes (la anulada no cuenta)');
const advice=t.adviceV11();
assert(/^1\. Cobra primero/.test(advice.list[0]),'El primer consejo es cobrar la deuda antigua');
assert(advice.list.length<=5,'Máximo 5 consejos');
const sig=t.auditSignalsV11();
assert(sig.debtOver30DaysTotal===80&&sig.backorderUnits===3&&sig.editedSales30d===1,'Señales para el motor externo');
assert(t.isAuditOrAdviceV11('hazme una auditoría')==='audit'&&t.isAuditOrAdviceV11('qué me aconsejas hacer hoy')==='advice','Reconoce auditoría y consejos');
console.log('Asistente (secretaría, auditoría, consejos): OK');
