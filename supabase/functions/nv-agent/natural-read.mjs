export function naturalRead(question) {
 const q=String(question??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/^[¿¡]+|[?.!]+$/g,'').replace(/\s+/g,' ');
 if(q.length>300)return null;
 const s=q.replace(/^(?:(?:hola pepe|pepe|a ver|por favor|bueno|che|ya)[,;:]\s*|pepe\s+){1,3}/,'').replace(/^[¿¡]+\s*/,'').replace(/^(?:me puedes decir|me podrias decir|podrias decirme|quisiera saber|quiero saber|necesito saber|dime|decime)\s+/,'').replace(/,\s*(?:por favor|pepe)$/,'').trim();
 const m=s.match(/^(?:cuanto (?:hemos vendido|hemos facturado|facturamos|facture|vendimos|vendi|se vendio)|cuantas ventas (?:hemos hecho|hemos realizado|hicimos|hice|tuvimos|hubo|se hicieron|se registraron))(?: en)? (hoy|ayer|esta semana|este mes)$/);
 if(m)return 'Ventas de '+m[1];
 if(/^(?:cuanto (?:dinero |plata )?(?:me |nos )?(?:falta|queda)(?: por| para)? cobrar|cuanto (?:dinero |plata )?(?:me |nos )?deben|cuanto tenemos por cobrar|cuanto hay pendiente de cobro)$/.test(s))return 'Cuentas por cobrar';
 if(/^(?:diagnostico integral(?: del negocio)?|analiza todo mi negocio|revision integral del negocio|informe ejecutivo del negocio|dame un informe ejecutivo)$/.test(s))return 'Como esta mi negocio';
 if(/^(?:como (?:anda|va|esta|marcha) (?:mi |nuestro |el )?negocio|como estamos (?:en el negocio|con el negocio)|(?:dame |muestrame )?(?:un )?resumen (?:general |actual )?del negocio)$/.test(s))return 'Como esta mi negocio';
 if(/^(?:que (?:productos|mercaderia) (?:necesito|debo|debemos|tengo que) reponer|que productos (?:estan por agotarse|tienen poco stock)|cuales son los productos con stock bajo)$/.test(s))return 'Stock bajo';
 if(/^(?:que (?:debo|tengo que|deberiamos) atender primero(?: hoy)?|que es lo mas urgente(?: hoy)?|en que debo enfocarme(?: hoy)?)$/.test(s))return 'Prioridades del negocio';
 if(/^(?:cuantos pedidos mayoristas (?:tenemos|tengo|hay) pendientes|que pedidos mayoristas (?:siguen|estan|tenemos) pendientes)$/.test(s))return 'Pedidos mayoristas pendientes';
 if(/^(?:cuantos pedidos puedo entregar con el stock actual|que pedidos puedo completar con el stock actual)$/.test(s))return 'Que pedidos puedo entregar hoy';
 return null;
}

export function compatiblePeriod(question,canonical) {
 const q=String(question).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const periods=['hoy','ayer','esta semana','este mes'].filter(x=>new RegExp('\\b'+x+'\\b').test(q));
 if(periods.length>1)return false;
 if(!periods.length)return true;
 return new RegExp('\\b'+periods[0]+'\\b').test(String(canonical).toLowerCase());
}

export async function safeGeminiQuota(getQuota){try{return (await getQuota())===true;}catch{return false;}}
