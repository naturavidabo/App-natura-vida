// Determine full-order fulfillment in FIFO order without holding or moving stock.
const clean=v=>typeof v==='string'?v.trim().slice(0,120):'';
const qty=v=>typeof v==='number'&&Number.isSafeInteger(v)?v:typeof v==='string'&&/^-?\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;
export function summarizeDeliveryReadiness(snapshot,now=new Date()){
  const checked=Date.parse(snapshot?.checkedAt),orders=snapshot?.orders,products=snapshot?.products;
  if(!snapshot?.complete||!Array.isArray(orders)||orders.length>300||!products||typeof products!=='object'||Array.isArray(products)||!Number.isFinite(checked)||Math.abs(checked-Number(now))>120000)return null;
  const seen=new Set();
  for(const row of orders){
    if(!clean(row?.id)||seen.has(row.id)||!Number.isFinite(Date.parse(row.created_at)))return null;
    seen.add(row.id);
  }
  const available=new Map(Object.entries(products).map(([id,row])=>[id,qty(row?.available)]));
  const lines=[];
  const sorted=[...orders].sort((a,b)=>Date.parse(a.created_at)-Date.parse(b.created_at)||a.id.localeCompare(b.id));
  for(const row of sorted){
    const need=new Map();
    let invalid=!Array.isArray(row.lines)||!row.lines.length||row.lines.length>100;
    if(!invalid)for(const line of row.lines){
      const id=typeof line?.id==='string'?line.id:'',n=qty(line?.qty),total=(need.get(id)||0)+(n||0);
      if(!id||n===null||n<1||!Number.isSafeInteger(total)){invalid=true;break;}
      need.set(id,total);
    }
    const unknown=[],shortages=[];
    if(!invalid)for(const [id,wanted] of need){
      const balance=available.get(id),name=Object.hasOwn(products,id)?clean(products[id]?.name):'';
      if(balance==null||!name){unknown.push(name||'Producto sin comprobar');continue;}
      if(wanted>Math.max(0,balance))shortages.push({name,units:wanted-Math.max(0,balance)});
    }
    const state=invalid||unknown.length?'unverified':shortages.length?'short':'ready';
    if(state==='ready')for(const [id,wanted] of need)available.set(id,available.get(id)-wanted);
    lines.push({name:clean(row.name)||'Pedido sin nombre',state,
      shortages:shortages.slice(0,6),unknown:[...new Set(unknown)].slice(0,6),truncated:shortages.length>6||unknown.length>6});
  }
  const out={ready:0,short:0,unverified:0};
  for(const row of lines)out[row.state]++;
  const labels={ready:'Completo',short:'Con faltantes',unverified:'Sin verificar'};
  return {checked_at:new Date(checked).toISOString(),counts:out,total:lines.length,
    orders:lines.slice(0,20).map(({name,state,shortages,unknown,truncated})=>({name,state,status:labels[state],shortages,unknown,truncated})),
    omitted:Math.max(0,lines.length-20)};
}
