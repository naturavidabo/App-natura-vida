'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(__dirname,'..','js/clients.js'),'utf8');
const a=src.indexOf('function checkoutClientMatchesV131('),b=src.indexOf('window.bindClientAutocompleteV802',a);
const qa=src.indexOf('async function findOrCreateClientQuick('),qb=src.indexOf('function openClientSelectorSheet',qa);
assert(a>=0 && b>a && qa>=0 && qb>qa);
const data=[{id:'exact',name:'Juan',phone:'71111111'},{id:'first',name:'Juan Pérez',phone:'72222222'},{id:'second',name:'Juan Carlos',phone:'73333333'},{id:'no',name:'María Mamani'}];
const normalize=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const app={clients:data};const w={};const writes=[];
function element(){const classes=new Set();return {value:'',children:[],listeners:{},attributes:{},textContent:'',classList:{toggle(k,v){if(v)classes.add(k);else classes.delete(k);},add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)},addEventListener(k,f){this.listeners[k]=f;},setAttribute(k,v){this.attributes[k]=v;},replaceChildren(){this.children=[];},append(...items){this.children.push(...items);},focus(){},click(){this.listeners.click?.({target:this});}};}
const fn=new Function('window','document','AppState','normalizeClientMatchV802','normalizeSearch','normalizePhoneV723','buildClientRecordV723','saveClientV723',src.slice(a,b)+src.slice(qa,qb)+';return {checkoutClientMatchesV131,findOrCreateClientQuick};');
const {checkoutClientMatchesV131,findOrCreateClientQuick}=fn(w,{createElement:element},app,normalize,normalize,x=>String(x).replace(/\D/g,''),(old,fields)=>({...old,...fields,id:old.id||'new'}),async row=>writes.push(row));
(async()=>{
 const input=element(),button=element(),list=element(),selected=[];
 w.bindCheckoutClientIndicatorV131({input,button,list,onSelect:c=>selected.push(c)});
 input.value='Juan';input.listeners.input();
 assert.equal(button.textContent,'3'); assert.equal(list.children.length,0);assert.equal(selected.length,0); assert.equal(input.value,'Juan');
 button.click();assert.equal(list.children.length,3);assert.equal(selected.length,0);
 list.children[1].click();assert.equal(selected.length,1);
 input.value='Perez';input.listeners.input();assert.equal(list.children.length,0);
 assert.equal(checkoutClientMatchesV131('Pérez',data)[0].id,'first');
 const formInput=element(),formButton=element(),formList=element();
 w.bindCheckoutClientIndicatorV131({input:formInput,button:formButton,list:formList,excludeId:'no'});
 formInput.value='Mamani';formInput.listeners.input();assert.ok(formButton.classList.contains('hidden'));
 formInput.value='Juan Carlos';formInput.listeners.input();assert.equal(formButton.textContent,'1');assert.equal(formList.children.length,0);
 formButton.click();assert.equal(formList.children.length,1);
 formInput.value='Juan Mamani';formInput.listeners.input();assert.equal(formList.children.length,0);assert.equal(formInput.value,'Juan Mamani');
 for (const file of ['inventory-sales.js','sales.js']) {
   const code=fs.readFileSync(path.join(__dirname,'..','js',file),'utf8');
   assert.ok(code.includes('bindCheckoutClientIndicatorV131'));
   assert.ok(!code.includes('Encontramos un cliente similar'));
 }
 const clientForm=src.slice(src.indexOf('function openClientForm('),qa);
 assert.ok(clientForm.includes('bindCheckoutClientIndicatorV131'));
 assert.ok(!clientForm.includes('window.confirm'));
 const fresh=await findOrCreateClientQuick('Juan','71111111','unclassified',{}, {matchExisting:false});
 assert.equal(fresh.id,'new');assert.equal(writes.length,1);assert.equal(data[0].id,'exact');
 console.log('Coincidencias bajo demanda, selección explícita y cliente nuevo sin fusión.');
})().catch(e=>{console.error(e);process.exitCode=1;});

const salesSrc=fs.readFileSync(path.join(__dirname,'..','js','sales.js'),'utf8');
assert.ok(salesSrc.includes('client: carryV11 ? (carryV11.client || null) : preClientV827'));
assert.ok(salesSrc.includes('operation.client = carryV11.client || null;'));
assert.ok(salesSrc.includes('Ficha vinculada: ')&&salesSrc.includes('Sin ficha vinculada.'));
const cs=src.slice(src.indexOf('function clientSalesV723('),src.indexOf('function commercialStatusV723('));
const roster=[{id:'a',name:'Juan',phone:'71111111'},{id:'b',name:'Juan Mamani',phone:'71111111'}];
const history=[{id:'x',clientId:'a',clientName:'Juan',clientPhone:'71111111'},{id:'y',clientId:'b',clientName:'Juan',clientPhone:'71111111'},{id:'orphan',clientId:'missing',clientName:'Juan',clientPhone:'71111111'},{id:'legacy',clientName:'Juan',clientPhone:'71111111'}];
const getSales=new Function('AppState','normalizeSearch','normalizePhoneV723',cs+';return clientSalesV723;')({clients:roster,sales:history},normalize,x=>String(x||'').replace(/[^0-9]/g,''));
assert.deepEqual(getSales('a').map(s=>s.id),['x','legacy']);
assert.deepEqual(getSales('b').map(s=>s.id),['y']);
roster.push({id:'c',name:'Juan',phone:'71111111'});
assert.deepEqual(getSales('a').map(s=>s.id),['x']);assert.deepEqual(getSales('c'),[]);
console.log('Selección vacía no se reemplaza; un ID explícito nunca se expande por teléfono.');
