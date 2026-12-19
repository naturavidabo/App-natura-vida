const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/clients.js'),'utf8');
let request,writes=[],sheet,notify=[];
const win={};
const env={window:win,navigator:{geolocation:{getCurrentPosition:(ok,bad)=>{request={ok,bad};}}},showToast:x=>notify.push(x),escapeHtml:x=>x,
openSheet:(html,mount)=>{const ui={};const root={isConnected:true,addEventListener:()=>{},querySelector:key=>ui[key]??={value:'',textContent:'',disabled:false}};sheet={html,ui,root};mount(root,()=>{root.isConnected=false});},
buildClientRecordV723:(old,patch)=>({...old,...patch}),saveClientV723:async row=>{writes.push(row);return row;}};
vm.createContext(env);
vm.runInContext(source.slice(source.indexOf('function clientPinPointV131'),source.indexOf('async function saveClientV723')),env);
(async()=>{
 assert.equal(env.clientPinPointV131('', '') ,null);
 assert.equal(env.clientPinPointV131(100,-63),null);
 assert.equal(env.clientPinPointV131(0,0).latitude,0);
 win.openCustomerPinV131({name:'Juan Mamani'});assert.equal(writes.length,0);assert.equal(request,undefined);
 assert.ok(sheet.ui['#nvPinSave'].disabled);
 sheet.ui['#nvPinGps'].onclick();request.bad({code:1});assert.match(sheet.ui['#nvPinStatus'].textContent,/No se concedió/);assert.equal(writes.length,0);
 sheet.ui['#nvPinGps'].onclick();request.ok({coords:{latitude:-17.78,longitude:-63.18,accuracy:10}});assert.equal(writes.length,0);
 sheet.ui['#nvPinLabel'].value='Mercado';await sheet.ui['#nvPinSave'].onclick();
 assert.equal(writes[0].name,'Juan Mamani');assert.equal(writes[0].latitude,-17.78);assert.equal(writes[0].locationLabel,'Mercado');
 win.openCustomerPinV131({client:{id:'x',name:'Ana',phone:'555',longitude:0,latitude:0}});
 assert.ok(!sheet.ui['#nvPinSave'].disabled);await sheet.ui['#nvPinSave'].onclick();assert.equal(writes[1].id,'x');assert.equal(writes[1].phone,'555');
 console.log('Pin voluntario: permiso, coordenadas válidas y guardado solo al confirmar.');
})().catch(e=>{console.error(e);process.exitCode=1;});
