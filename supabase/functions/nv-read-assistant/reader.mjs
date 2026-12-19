// Only scoped SELECTs on existing production tables.
async function allBusinessRows(readPage){
 const rows=[];let expected=null;
 for(let from=0;from<5000;from+=200){
  const {data,error,count}=await readPage(from,from+199);
  if(error||!Array.isArray(data)||!Number.isSafeInteger(count)||count<0)throw Error('INCOMPLETE_READER');
  if(expected!==null&&count!==expected)throw Error('UNSTABLE_READER');
  expected=count;rows.push(...data);
  if(rows.length>expected)throw Error('UNSTABLE_READER');
  if(rows.length===expected)return rows;
  if(data.length!==200)throw Error('INCOMPLETE_READER');
 }
 throw Error('BUSINESS_READ_LIMIT');
}
export function readAssistantAdapter(reader){
 const snapshot=rows=>({rows,complete:true,checkedAt:new Date().toISOString()});
 return {
  async clients({field}={}){
   const [rows,sales]=await Promise.all([
    allBusinessRows((a,b)=>reader.from('clients').select('id,name,business:payload->>businessName,city:payload->>city,zone:payload->>zone,region:payload->>regionName,deleted:payload->deletedAt,status:payload->>status',{count:'exact'}).order('id').range(a,b)),
    field==='city'?Promise.resolve([]):allBusinessRows((a,b)=>reader.from('sales').select('id,name:client_name,client_id:payload->>clientId,legacy_client_id:payload->>client_id,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus',{count:'exact'}).order('id').range(a,b))
   ]);
   return {...snapshot(rows.filter(r=>!r.deleted&&!['archived','deleted'].includes(r.status))),saleNames:sales.filter(s=>!s.deleted&&s.voided!==true&&s.voided!=='true'&&s.payment_status!=='voided').map(s=>({name:s.name,clientId:s.client_id||s.legacy_client_id||null}))};
  },
  async receivables(){
   const [sales,payments]=await Promise.all([
    allBusinessRows((a,b)=>reader.from('sales').select('id,total,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus,paid:payload->amountPaid,legacy_paid:payload->paidAmount,legacy_total_paid:payload->totalPaid,number:payload->>documentNumber,receipt:payload->>receiptNumber',{count:'exact'}).order('id').range(a,b)),
    allBusinessRows((a,b)=>reader.from('app_records').select('id:record_id,payload',{count:'exact'}).eq('store_name','receivablePayments').order('record_id').range(a,b))
   ]);
   return {...snapshot(sales.map(s=>({id:s.id,total:s.total,paid:s.paid??s.legacy_paid??s.legacy_total_paid,payment_status:s.payment_status,reference:s.number||s.receipt,status:s.deleted||s.voided===true||s.voided==='true'||s.payment_status==='voided'?'voided':'recorded'}))),payments};
  },
  async salesToday({from,to}){
   const rows=await allBusinessRows((a,b)=>reader.from('sales')
     .select('id,total,voided:payload->voided,deleted:payload->deletedAt,payment_status:payload->>paymentStatus',{count:'exact'})
     .gte('created_at',from).lt('created_at',to).order('id').range(a,b));
   return snapshot(rows.map(p=>({id:p.id,total:p.total,status:(p.deleted!=null&&p.deleted!==false&&p.deleted!==0&&p.deleted!=='0'&&p.deleted!=='')||p.voided===true||p.voided==='true'||p.payment_status==='voided'?'voided':'recorded'})));
  },
 };
}
