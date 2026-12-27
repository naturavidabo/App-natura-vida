// Policy derived only from the verified Auth user, live profile and server config.
const uuid = id => typeof id==='string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
export const PEPE_PILOT_CAPABILITIES=Object.freeze(['own_stock','own_sales_today','own_client_count']);
export function geminiOwnerAllowed(actor,owner){
 return uuid(actor)&&uuid(owner)&&actor===owner;
}
export function pepeAccess(actor,profile,env){
 const denied={allowed:false,scope:'none',capabilities:[],gemini:false};
 if(!uuid(actor)||!profile||profile.id!==actor||profile.status!=='activo')return denied;
 if(profile.commercial_role==='central_admin'&&profile.role==='administrador'){
  return {allowed:true,scope:'central',capabilities:[],gemini:geminiOwnerAllowed(actor,env('NV_PEPE_GEMINI_OWNER_ID'))};
 }
 if(profile.commercial_role!=='regional_advanced'||profile.role!=='representante'||env('NV_PEPE_PILOT_ENABLED')!=='true')return denied;
 const ids=String(env('NV_PEPE_PILOT_USER_IDS')||'').split(',').map(s=>s.trim()).filter(uuid);
 if(!ids.includes(actor))return denied;
 return {allowed:true,scope:'own',capabilities:[...PEPE_PILOT_CAPABILITIES],gemini:false};
}
