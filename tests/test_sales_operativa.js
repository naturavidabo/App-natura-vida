/* Controles estáticos del flujo de venta en mercado (V11). Son guardas de regresión,
   no sustituyen la prueba manual en el teléfono. */
const fs=require('fs'),assert=require('assert'),path=require('path');
const sales=fs.readFileSync(path.join(__dirname,'..','js/sales.js'),'utf8');
for (const token of ['data-ck-act="dec"','data-ck-act="inc"','data-ck-act="del"','_ckCarryV11',
  'nv11QuickAmt','nv11PendingCash','Cliente ocasional','openRecentSalesSheetV11','salesRecentV11'])
  assert(sales.includes(token), `Falta en ventas: ${token}`);
assert(/saldo pendiente necesito el nombre/i.test(sales), 'Con saldo pendiente el nombre del cliente debe ser obligatorio');
assert(!/Stock disponible: \$\{product\.stock\}/.test(sales) && !/Stock referencial/.test(sales), 'Subir cantidad NO debe toparse con el stock (se vende y queda por entregar)');
const clients=fs.readFileSync(path.join(__dirname,'..','js/clients.js'),'utf8');
for (const fn of ['renderClients','openClientForm','findOrCreateClientQuick'])
  assert.equal((clients.match(new RegExp(`^(async )?function ${fn}\\b`,'gm'))||[]).length,1,`${fn} no debe estar duplicada`);
console.log('Ventas operativas: OK');
const mig=fs.readFileSync(path.join(__dirname,'..','supabase/migrations/20261212_v1100_ventas_pago_parcial_credito_qr.sql'),'utf8');
for (const t of ["'partial'","'credit'","amountPaid","Cliente ocasional".toLowerCase(),"no puede superar el total"])
  assert(mig.includes(t), `La migración de pago parcial debe contener ${t}`);
assert(fs.existsSync(path.join(__dirname,'..','supabase/rollback/register_sale_atomic_v7.sql')),'Falta el archivo de reversión');
console.log('Migración de pago parcial: OK (preparada, no aplicada)');
const sync=fs.readFileSync(path.join(__dirname,'..','js/supabase-sync.js'),'utf8');
assert(!/rpc\('update_representative_inventory'/.test(sync),'No debe llamarse a una función inexistente en la base (update_representative_inventory)');
assert(!/rpc\('admin_set_order_status'/.test(sync),'No debe llamarse a una función inexistente en la base (admin_set_order_status)');
assert(/representative_product_preferences'\)\.upsert/.test(sync),'Los precios del representante se guardan con upsert');
assert(/solo admite ventas pagadas al contado/.test(sync),'Debe explicar el rechazo de la base a cobros parciales');
assert(fs.existsSync(path.join(__dirname,'..','supabase/migrations/20261212_v1100_quitar_funcion_stock_duplicada.sql')),'Falta la migración de la función duplicada');
console.log('Funciones de base de datos coherentes con el código: OK');
for (const t of ['openSaleActionsSheetV11','openVoidSaleSheetV11','loadSaleIntoCartV11','voidSaleRemote','Anular y corregir'])
  assert(sales.includes(t) || sync.includes(t), `Falta anular/corregir: ${t}`);
assert(/rpc\('void_sale_atomic'/.test(sync),'La anulación debe usar la función atómica de la base');
assert(/filter\(sale => !sale\.voided\)/.test(sync),'Las ventas anuladas no deben contar en totales (carga completa)');
assert(/if\(mapped\.voided\)/.test(sync),'Las ventas anuladas no deben contar en totales (carga por id)');
assert(/!\(sale && sale\.voided\)/.test(fs.readFileSync(path.join(__dirname,'..','js/state.js'),'utf8')),'Las anuladas no deben cargarse desde el almacenamiento local');
for (const f of ['supabase/migrations/20261212_v1101_anular_venta.sql','supabase/tests/autoprueba_ventas.sql'])
  assert(fs.existsSync(path.join(__dirname,'..',f)),`Falta ${f}`);
console.log('Anular y corregir ventas: OK');
for (const t of ['openAdjustPaymentSheetV11','nvPayShowPartial','nvPayShowQr','nvPayRecordQr','nv11Tabs','nv11Summary','Cambiar lo cobrado'])
  assert(sales.includes(t), `Falta en la interfaz de venta: ${t}`);
assert(!/salesClientsV770|salesQuoteV770/.test(sales),'Los botones Clientes y Cotizar de Vender se retiraron (siguen en el menú Más)');
assert(sales.includes("method:'qr',amountPaid:total,paymentStatus:'paid',verificationStatus:'not_required'"),'El QR se registra manualmente sin afirmar verificación bancaria');
assert(sales.includes('if (partial || !qrVisible) return;'),'Mostrar QR no registra un pago por sí solo');
assert(/rpc\('adjust_sale_payment_atomic'/.test(sync),'Cambiar lo cobrado debe usar la función atómica de la base');
assert(/últim\[ao\]s\?/.test(fs.readFileSync(path.join(__dirname,'..','js/ai-assistant.js'),'utf8')),'El asistente debe responder por las últimas ventas');
assert(fs.existsSync(path.join(__dirname,'..','supabase/migrations/20261215_v1102_ajustar_cobro_venta.sql')),'Falta la migración de cambio de cobro');
console.log('Interfaz de venta V11.0.2: OK');
const docs=fs.readFileSync(path.join(__dirname,'..','js/documents.js'),'utf8');
for (const t of ['shortNoteV11','shortageSummaryV11','backorderChipV11','openBackordersSheetV11','latestSaleV11','nv11EditBanner','Guardar cambios','sale:edit'])
  assert(sales.includes(t)||fs.readFileSync(path.join(__dirname,'..','css/natura.css'),'utf8').includes(t), `Falta vender sin stock / editar: ${t}`);
assert(!/Stock insuficiente para \$\{item\.product\.name\}/.test(sales),'La confirmación no debe rechazar por falta de stock');
assert(/rpc\('edit_sale_atomic'/.test(sync),'Editar venta debe usar la función atómica de la base');
assert(/VENTA EDITADA/.test(docs) && /isSaleNote \? saleNoteShortagesV131/.test(docs),'Los faltantes se muestran solo en la nota de venta');
assert(fs.existsSync(path.join(__dirname,'..','supabase/migrations/20261215_v1103_vender_sin_stock_y_editar_venta.sql')),'Falta la migración de vender sin stock y editar');
console.log('Vender sin stock y editar la misma venta: OK');

const aiSrc=fs.readFileSync(path.join(__dirname,'..','js/ai-assistant.js'),'utf8');
assert(/metrics:\{\n\s+auditSignals:/.test(aiSrc),'Las señales de auditoría deben ir dentro de metrics (el servidor descarta claves desconocidas)');
assert(!/Math\.min\(Number\(product\.stock \|\| 0\), Math\.floor/.test(sales),'Las ventas preparadas por el asistente no se recortan por stock');
console.log('Asistente integrado con ventas: OK');

