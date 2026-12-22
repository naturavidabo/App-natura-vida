import { createClient } from "npm:@supabase/supabase-js@2.111.0";
import webpush from "npm:web-push@3.6.7";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth:{persistSession:false,autoRefreshToken:false} });
const allowedPushHosts = new Set(["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"]);
function safeEndpoint(value:unknown) {
  if(typeof value!=="string"||value.length>2048)return false;
  try{const u=new URL(value);return u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&!u.hash&&allowedPushHosts.has(u.hostname)&&u.pathname.length>8;}
  catch{return false;}
}
const authKey=(v:unknown,len:number)=>typeof v==="string"&&v.length===len&&/^[A-Za-z0-9_-]+$/.test(v);
function json(status:number,body:object, origin?:string){
  return new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",...(origin?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info"}:{})}});
}
async function config(init=false) {
  let cfg=await sb.rpc("nvpush_config");
  if(!cfg.error&&init&&!cfg.data?.publicKey){
    const fresh=webpush.generateVAPIDKeys();
    cfg=await sb.rpc("nvpush_config",{p_public:fresh.publicKey,p_private:fresh.privateKey});
  }
  return cfg.error?null:cfg.data;
}

Deno.serve(async req=>{
  let respOrigin: string | undefined;
  try{
    const origin=req.headers.get("origin")||"";
    if(req.method==="OPTIONS"){
      const cfg=await config();
      return cfg?.origin===origin&&origin?json(200,{},origin):json(403,{error:"origin_not_allowed"});
    }
    if(req.method!=="POST")return json(405,{error:"method_not_allowed"});
    if(Number(req.headers.get("content-length")||0)>8192)return json(413,{error:"too_large"});
    const raw=await req.text();if(raw.length>8192)return json(413,{error:"too_large"});
    let body;try{body=JSON.parse(raw);}catch{return json(400,{error:"bad_json"});}
    if(!body||typeof body!=="object")return json(400,{error:"bad_request"});
    if(body.action==="dispatch"){
      const secret=req.headers.get("x-nv-dispatch")||"";
      if(secret.length<50||secret.length>128)return json(401,{error:"not_authorized"});
      const ok=await sb.rpc("nvpush_check_dispatch",{p_secret:secret});
      if(ok.error||ok.data!==true)return json(401,{error:"not_authorized"});
      const cfg=await config();
      if(!cfg?.publicKey||!cfg?.privateKey)return json(503,{error:"not_ready"});
      const key={subject:cfg.origin,publicKey:cfg.publicKey,privateKey:cfg.privateKey};
      const messageId=body.messageId==null?null:String(body.messageId);
      if(messageId&&messageId.length>150)return json(400,{error:"bad_message_id"});
      const claimed=await sb.rpc("nvpush_claim",{p_message:messageId});
      if(claimed.error)return json(503,{error:"queue_unavailable"});
      await Promise.allSettled((claimed.data||[]).map(async(row:{id:number;endpoint:string;subscription:any;attempts:number})=>{
        if(!safeEndpoint(row.endpoint)||row.subscription?.endpoint!==row.endpoint){
          await sb.from("nvpush_outbox").update({sent_at:new Date().toISOString()}).eq("id",row.id);return;
        }
        try{
          await webpush.sendNotification(row.subscription, JSON.stringify({kind:"inbox",tag:"nv-"+row.id}),{vapidDetails:key,TTL:43200,urgency:"high",timeout:7500});
          await sb.from("nvpush_outbox").update({sent_at:new Date().toISOString()}).eq("id",row.id);
        }catch(e:any){
          if([404,410].includes(Number(e?.statusCode)))await sb.from("nvpush_devices").delete().eq("endpoint",row.endpoint);
          else await sb.from("nvpush_outbox").update({retry_at:new Date(Date.now()+Math.min(900000,row.attempts*90000)).toISOString()}).eq("id",row.id);
        }
      }));
      return json(200,{ok:true,processed:(claimed.data||[]).length});
    }
    const base=await config();
    if(!base?.origin||(origin&&origin!==base.origin))return json(403,{error:"origin_not_allowed"});
    respOrigin=origin||undefined;
    const token=req.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if(!token)return json(401,{error:"not_authenticated"},respOrigin);
    const {data,error}=await sb.auth.getUser(token);
    if(error||!data?.user)return json(401,{error:"not_authenticated"},respOrigin);
    const userId=data.user.id;
    if(body.action==="unsubscribe"){
      if(!safeEndpoint(body.endpoint))return json(400,{error:"bad_endpoint"},respOrigin);
      const result=await sb.from("nvpush_devices").delete().eq("endpoint",body.endpoint).eq("user_id",userId);
      return result.error?json(503,{error:"could_not_disable"},respOrigin):json(200,{ok:true},respOrigin);
    }
    const active=await sb.rpc("nvpush_active_user",{p_user:userId});
    if(active.error||active.data!==true)return json(403,{error:"account_not_active"},respOrigin);
    if(body.action==="status"){
      const ready=!!(base.publicKey&&base.privateKey);
      if(!body.endpoint)return json(200,{ready,registered:false},respOrigin);
      if(!safeEndpoint(body.endpoint))return json(400,{error:"bad_endpoint"},respOrigin);
      const result=await sb.from("nvpush_devices").select("endpoint").eq("endpoint",body.endpoint).eq("user_id",userId).maybeSingle();
      if(result.error)return json(503,{error:"temporarily_unavailable"},respOrigin);
      return json(200,{ready,registered:!!result.data},respOrigin);
    }
    if(body.action==="key"){
      const cfg=base?.publicKey?base:await config(true);
      return cfg?.publicKey?json(200,{publicKey:cfg.publicKey},respOrigin):json(503,{error:"not_ready"},respOrigin);
    }
    if(body.action==="test"){
      if(!safeEndpoint(body.endpoint))return json(400,{error:"bad_endpoint"},respOrigin);
      const runtime=(globalThis as any).EdgeRuntime;
      if(typeof runtime?.waitUntil!=="function"||!base.publicKey||!base.privateKey)return json(503,{error:"not_ready"},respOrigin);
      const reserve=await sb.rpc("nvpush_reserve_test",{p_user:userId,p_endpoint:body.endpoint});
      if(reserve.error)return json(503,{error:"temporarily_unavailable"},respOrigin);
      if(reserve.data!==true)return json(429,{error:"test_wait_or_enable"},respOrigin);
      const endpoint=body.endpoint;
      runtime.waitUntil((async()=>{
        await new Promise(resolve=>setTimeout(resolve,10000));
        const {data:device}=await sb.from("nvpush_devices").select("subscription").eq("endpoint",endpoint).eq("user_id",userId).maybeSingle();
        const stillActive=await sb.rpc("nvpush_active_user",{p_user:userId});
        if(!device||stillActive.data!==true||device.subscription?.endpoint!==endpoint)return;
        try{
          await webpush.sendNotification(device.subscription,JSON.stringify({kind:"inbox_test",tag:"nv-0"}),{
            vapidDetails:{subject:base.origin,publicKey:base.publicKey,privateKey:base.privateKey},TTL:90,urgency:"high",timeout:7500
          });
        }catch(e:any){
          if([404,410].includes(Number(e?.statusCode)))await sb.from("nvpush_devices").delete().eq("endpoint",endpoint).eq("user_id",userId);
        }
      })());
      return json(202,{ok:true,seconds:10},respOrigin);
    }
    if(body.action==="subscribe"){
      const s=body.subscription;
      if(!safeEndpoint(s?.endpoint)||!authKey(s?.keys?.p256dh,87)||!authKey(s?.keys?.auth,22))return json(400,{error:"unsupported_subscription"},respOrigin);
      const result=await sb.from("nvpush_devices").upsert({endpoint:s.endpoint,user_id:userId,subscription:{endpoint:s.endpoint,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}},updated_at:new Date().toISOString()},{onConflict:"endpoint"});
      return result.error?json(503,{error:"could_not_subscribe"},respOrigin):json(200,{ok:true},respOrigin);
    }
    return json(400,{error:"bad_action"},respOrigin);
  }catch{return json(503,{error:"temporarily_unavailable"},respOrigin);}
});
