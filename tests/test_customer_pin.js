const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../js/clients.js'),'utf8');
let request,writes=[],sheet,notify=[];
const win={};
const env={window:win,navigator:{geolocation:{getCurrentPosition:(ok,bad)=>{request={ok,bad};}}},showToast:x=>notify.push(x),escapeHtml:x=>x,
openSheet:(html,mount)=>{const ui={};const root={isConnected:true,addEventListener:()=>{},querySelector:key=>ui[key]??={value:'',textContent:'',disabled:false,addEventListener:()=>{},classList:{toggle(){},add(){},remove(){}}}};sheet={html,ui,root};mount(root,()=>{root.isConnected=false});},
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
 assert.equal(writes[0].name,'Juan Mamani');assert.equal(writes[0].latitude,-17.78);assert.equal(writes[0].locationLabel,'Mercado');assert.equal(writes[0].address,'Mercado');
 win.openCustomerPinV131({client:{id:'x',name:'Ana',phone:'555',longitude:0,latitude:0}});
 assert.ok(!sheet.ui['#nvPinSave'].disabled);await sheet.ui['#nvPinSave'].onclick();assert.equal(writes[1].id,'x');assert.equal(writes[1].phone,'555');
 assert.equal(writes[1].address,'');
 assert.equal(env.clientKnownAddressV131({latitude:-17.78,longitude:-63.18,locationLabel:'GPS capturado: -17.780000, -63.180000'}),'');
 assert.equal(env.clientKnownAddressV131({locationLabel:'-17.78, -63.18'}),'');
 assert.equal(env.clientKnownAddressV131({address:'',locationLabel:'Mercado Florida, zona norte'}),'Mercado Florida, zona norte');
 assert.equal(env.clientKnownAddressV131({address:'Calle Real',locationLabel:'Mercado Florida'}),'Calle Real');
 win.openCustomerPinV131({client:{id:'pepe',name:'Pepe',locationLabel:'Zona Sur',latitude:-17.78,longitude:-63.18}});
 assert.match(sheet.html,/value="Zona Sur"/);
 assert.match(sheet.html,/El GPS guarda el punto/);
 assert.equal(writes.length,2);
 sheet.ui['#nvPinLabel'].value='Zona Sur, frente al colegio';await sheet.ui['#nvPinSave'].onclick();
 assert.equal(writes[2].id,'pepe');assert.equal(writes[2].address,'Zona Sur, frente al colegio');assert.equal(writes[2].locationLabel,writes[2].address);
 const territory=fs.readFileSync(require.resolve('../js/territory.js'),'utf8');
 env.pointValid=c=>typeof c?.latitude==='number'&&typeof c?.longitude==='number';
 vm.runInContext(territory.slice(territory.indexOf('function territoryAddressV131'),territory.indexOf('function clientPointV801')),env);
 const old={id:'pepe',kind:'client',latitude:-17.78,longitude:-63.18,locationLabel:'GPS capturado: -17.78, -63.18',city:'Santa Cruz'};
 assert.equal(env.territoryAddressV131(old),'Santa Cruz · GPS registrado · sin dirección confirmada');
 const updated={...old,address:'Zona Sur, frente al colegio'};
 assert.equal(env.territoryAddressV131(updated),updated.address);
 assert.notEqual(env.territoryMarkerIdentityV131(old),env.territoryMarkerIdentityV131(updated));
 assert.match(territory, /points\.map\(territoryMarkerIdentityV131\)/);
 env.pointValid=c=>c?.latitude!=null&&c?.longitude!=null&&Number.isFinite(Number(c.latitude))&&Number.isFinite(Number(c.longitude));
 vm.runInContext(territory.slice(territory.indexOf('function territoryNamedPointV131'),territory.indexOf('function showTemporaryPointV801')),env);
 assert.equal(env.territoryNamedPointV131({lat:'-17.78',lon:'-63.18',display_name:'Mercado Florida, Santa Cruz'}).address,'Mercado Florida, Santa Cruz');
 assert.equal(env.territoryNamedPointV131({lat:'-17.78',lon:'-63.18'}).address,'');
 assert.equal(env.territoryNamedPointV131({lat:'x',lon:'-63.18',display_name:'Mercado'}),null);
 assert.match(territory,/address='';label='Punto seleccionado'/);
 
 assert.doesNotMatch(source.slice(source.indexOf('function clientPinPointV131'),source.indexOf('async function saveClientV723')),/\bfetch\s*\(/);
 
 console.log('Pin voluntario: permiso, coordenadas válidas y guardado solo al confirmar.');
})().catch(e=>{console.error(e);process.exitCode=1;});
