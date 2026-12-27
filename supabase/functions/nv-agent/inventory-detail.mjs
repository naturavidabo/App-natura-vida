// No write, no provider call, no caller-selected SQL. The caller must have verified central admin.
const integer=v=>typeof v==='number'&&Number.isSafeInteger(v)?v:typeof v==='string'&&/^-?\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;
export function inventoryDetailIds(body){
 if(!body||Object.keys(body).some(k=>!['action','product_ids'].includes(k))||!Array.isArray(body.product_ids)||body.product_ids.length<1||body.product_ids.length>20||new Set(body.product_ids).size!==body.product_ids.length||body.product_ids.some(x=>typeof x!=='string'||!x.trim()||x.length>160||/[\u0000-\u001f]/.test(x)))return null;
 return body.product_ids;
}
export async function getInventoryDetail(ids,readBalance,recheck,now=()=>new Date()){
 const rows=[];
 // Each RPC is a consistent per-product snapshot, not a cross-product transaction.
 for(let i=0;i<ids.length;i+=4){
  const group=await Promise.all(ids.slice(i,i+4).map(async id=>{
   const b=await readBalance(id),physical=integer(b?.physical),committed=integer(b?.committed);
   if(b?.valid!==true||physical===null||committed===null||committed<0||!Number.isSafeInteger(physical-committed))return {id,verified:false};
   return {id,verified:true,physical,committed,available:physical-committed,checked_at:now().toISOString()};
  }));
  rows.push(...group);
 }
 if(!await recheck())throw Error('ACCESS_REVOKED');
 return {source:'supabase',scope:'central',rows,checked_at:now().toISOString(),partial:rows.some(r=>!r.verified),snapshot:'per_product'};
}
