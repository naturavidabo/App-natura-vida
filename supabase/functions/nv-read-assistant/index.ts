import { createClient } from 'npm:@supabase/supabase-js@2.111.0';
import { createReadAssistantHandler } from './handler.mjs';
Deno.serve(createReadAssistantHandler({env:key=>Deno.env.get(key)||'',createClient}));
