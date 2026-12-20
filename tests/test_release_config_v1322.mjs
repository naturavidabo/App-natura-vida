import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nv1322-config-')),src=path.join(dir,'source.js'),out=path.join(dir,'out.js');
try{
 const run=()=>spawnSync(process.execPath,['tools/prepare-release-config.mjs',src,out],{encoding:'utf8'});
 const mock=role=>'x.'+Buffer.from(JSON.stringify({ref:'ptdvawqjvlsqqynqdxdy',role})).toString('base64url')+'.x';
 const write=(url,key)=>fs.writeFileSync(src,`window.NATURA_ONLINE_CONFIG={supabaseUrl:'${url}',supabaseAnonKey:'${key}'}`);
 write('https://another-project.supabase.co',mock('anon'));assert.notEqual(run().status,0);assert(!fs.existsSync(out));
 write('https://ptdvawqjvlsqqynqdxdy.supabase.co',mock('service_role'));assert.notEqual(run().status,0);assert(!fs.existsSync(out));
 write('https://ptdvawqjvlsqqynqdxdy.supabase.co',mock('anon'));assert.equal(run().status,0);const cfg=fs.readFileSync(out,'utf8');assert.match(cfg,/"agentGeminiIntentEnabled": false/);assert.match(cfg,/"enabled": true/);assert.notEqual(run().status,0);
 console.log('Release config: official project, public key only, Gemini paused, no overwrite/deploy.');
}finally{fs.rmSync(dir,{recursive:true,force:true});}
