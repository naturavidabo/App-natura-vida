const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const code=fs.readFileSync('dist/js/agent-center.js','utf8');
const askText='¿Cuánto vendimos esta semana y cuánto falta por cobrar?';
async function run({failed,active=true,question=askText}={}){
 const calls=[], userId='test-admin', checked_at=new Date().toISOString();
 const window={addEventListener(){},AppState:{session:{onlineUserId:userId}},NATURA_ONLINE_CONFIG:{supabaseUrl:'https://example.invalid',supabaseAnonKey:'fixture'},getSupabaseClient:()=>({auth:{getSession:async()=>({data:{session:{user:{id:userId},access_token:'fixture'}}})}})};
 vm.runInNewContext(code,{window,isAdmin:()=>active,document:{addEventListener(){}},navigator:{onLine:true},AbortSignal,setInterval(){},fetch:async(_url,req)=>{
  const request=JSON.parse(req.body); calls.push(request);
  assert.equal(request.action,'business_query');
  const sales=request.question.startsWith('¿Cuánto vendimos');
  if(failed===(sales?'sales':'receivables'))throw Error('Read failed');
  return {ok:true,json:async()=>({source:'supabase',checked_at,intent:sales?'sales_today':'receivables_open',answer:sales?'Ventas: 3 por Bs 1370.':'Saldo de ventas: Bs 0. Pedidos: Bs 310.'})};
 }});
 return {calls,result:await window.nv12AskBusinessV131(question)};
}
(async()=>{
 const ok=await run();assert.equal(ok.result.source,'supabase');assert.match(ok.result.answer,/1370.*310/);assert.equal(ok.calls.length,2);
 const partial=await run({failed:'sales'});assert.equal(partial.result.source,null);assert.equal(partial.result.verifiedParts,1);assert.match(partial.result.answer,/No pude verificar las ventas.*310/);
 const reverse=await run({failed:'receivables'});assert.match(reverse.result.answer,/1370.*No pude verificar/);
 const nope=await run({active:false});assert.equal(nope.calls.length,0);assert.equal(nope.result,null);
 const standalone=await run({question:'¿Cuánto vendimos esta semana?'});assert.equal(standalone.calls.length,1);
 const dictated=await run({question:'Cuánto vendimos esta semana, y ¿cuánto queda por cobrar?'});assert.equal(dictated.calls.length,2);
 console.log('6 casos: combinación, ambas fallas parciales, autorización, consulta simple y dictado.');
})().catch(e=>{console.error(e);process.exitCode=1;});
