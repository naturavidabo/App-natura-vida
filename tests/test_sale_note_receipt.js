'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const captures=[];
const noop=()=>{};
const gradients={addColorStop:noop};
const dom={createElement:tag=>{
  assert.equal(tag,'canvas');
  const drawn=[];
  const ctx=new Proxy({fillText:text=>drawn.push(text),createLinearGradient:()=>gradients,measureText:text=>({width:text.length*7})},{get:(target,key)=>target[key]||noop});
  const canvas={drawn,getContext:()=>ctx,toDataURL:()=>JSON.stringify(drawn)};
  captures.push(canvas);return canvas;
}};
class Image { set src(value){this.onload?.();} }
const buttons=new Map(),downloads=[],sheets=[],shares=[];
const env={document:dom,Image,window:{jspdf:{jsPDF:class{
  addImage(rendered){this.rendered=JSON.parse(rendered);}
  save(file){downloads.push({file,drawn:this.rendered});}
  output(type){assert.equal(type,'blob');return new Blob([this.rendered.join(' ')],{type:'application/pdf'});}
}}},File:class{constructor(parts,name,opts){this.parts=parts;this.name=name;this.type=opts.type;}},navigator:{canShare:()=>true,share:async data=>shares.push(data)},AppState:{settings:{logo:'data:image/jpeg,test'},session:{}},fmtMoney:value=>'Bs '+value,showToast:noop,$:selector=>{if(!buttons.has(selector)) buttons.set(selector,{addEventListener:(type,fn)=>buttons.get(selector)[type]=fn});return buttons.get(selector);},openSheet:(html,ready)=>{sheets.push(html);ready({},noop);}};
vm.runInNewContext(fs.readFileSync(require.resolve('../js/documents.js'),'utf8'),env);
const sale={receiptNumber:'NV-VTA-99',total:510,items:[{productId:'a',productName:'Aceite 100 ml',qty:6,subtotal:210},{productId:'b',productName:'Aceite 200 ml',qty:5,subtotal:300}],backorders:{a:2,b:4}};
(async()=>{
 const receipt=await env.window.buildV7ReceiptCanvas(sale);
 const unit=await env.window.buildV7ReceiptCanvas({...sale,type:'unit'});
 const mayorista=await env.window.buildV7ReceiptCanvas({...sale,type:'market'});
 assert.ok(unit.drawn.includes('Venta unitaria'));
 assert.ok(!mayorista.drawn.includes('Venta unitaria'));
 const note=await env.window.buildV7ReceiptCanvas(sale,'sale-note');
 assert.ok(!receipt.drawn.some(x=>/por entregar|2 ×|4 ×/i.test(x)));
 assert.ok(note.drawn.includes('Nota de venta · No es recibo'));
 assert.ok(note.drawn.includes('2 × Aceite 100 ml'));assert.ok(note.drawn.includes('4 × Aceite 200 ml'));
 assert.ok(note.drawn.includes('TOTAL VENTA'));assert.ok(!note.drawn.includes('TOTAL PAGADO'));
 await env.window.openV7ReceiptPreview(sale);
 assert.ok(sheets.at(-1).includes('Ver nota de venta'));
 buttons.get('#v7DownloadReceipt').click();
 assert.equal(downloads.at(-1).file,'NV-VTA-99.pdf');
 assert.ok(!downloads.at(-1).drawn.some(x=>/por entregar/i.test(x)));
 await env.window.openV7ReceiptPreview(sale,'sale-note');
 buttons.get('#v7DownloadReceipt').click();
 assert.equal(downloads.at(-1).file,'Nota-de-venta-NV-VTA-99.pdf');
 assert.ok(downloads.at(-1).drawn.includes('4 × Aceite 200 ml'));
 await env.window.openV7ReceiptPreview(sale);
 await buttons.get('#v7ShareReceipt').click();
 assert.equal(shares.at(-1).files[0].type,'application/pdf');
 assert.equal(shares.at(-1).files[0].name,'NV-VTA-99.pdf');
  console.log('Recibo y nota se separan en la vista y en el PDF.');
})().catch(e=>{console.error(e);process.exitCode=1;});
