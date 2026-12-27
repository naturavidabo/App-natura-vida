#!/usr/bin/env node
// Generate a release config in a separate path, using the currently official public key.
// Does not send requests, activate services, change the source config or deploy.
import fs from 'node:fs';
import path from 'node:path';
const [source,out,...flags]=process.argv.slice(2);
if(!source||!out||path.resolve(source)===path.resolve(out)||fs.existsSync(out)||flags.some(f=>f!=='--gemini-approved'))throw Error('Usage: node tools/prepare-release-config.mjs <official-config.js> <new-output.js> [--gemini-approved]');
const text=fs.readFileSync(source,'utf8');
const field=k=>text.match(new RegExp('\\b'+k+'\\s*:\\s*([\'\"])([^\'\"\\r\\n]+)\\1'))?.[2];
const url=field('supabaseUrl'), key=field('supabaseAnonKey');
if(url!=='https://ptdvawqjvlsqqynqdxdy.supabase.co'||!key)throw Error('Incorrect official project or missing public key');
let publicKey=/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key);
if(!publicKey){try{const jwt=JSON.parse(Buffer.from(key.split('.')[1],'base64url').toString());publicKey=jwt.role==='anon'&&jwt.ref==='ptdvawqjvlsqqynqdxdy';}catch{}}
if(!publicKey)throw Error('Only a public publishable/anon key from Natura Vida is allowed');
const cfg={enabled:true,supabaseUrl:url,supabaseAnonKey:key,productImagesBucket:'product-images',mode:'supabase-only-realtime',version:'13.6.0',externalAIEnabled:false,agentGeminiIntentEnabled:flags.includes('--gemini-approved'),assistantReadOnly:false,pepePilotEnabled:false,assistantRepresentativeOrdersEnabled:false,bankVerificationEnabled:false,bankRefundsEnabled:false};
fs.writeFileSync(out,'/* Generated official candidate configuration. No server secrets. */\nwindow.NATURA_ONLINE_CONFIG=Object.freeze('+JSON.stringify(cfg,null,2)+');\n',{flag:'wx'});
console.log('Config prepared separately; no deployment performed. Gemini intent '+(cfg.agentGeminiIntentEnabled?'opt-in':'paused'));
