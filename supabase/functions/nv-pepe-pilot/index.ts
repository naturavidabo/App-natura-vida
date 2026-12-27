import { createClient } from 'npm:@supabase/supabase-js@2.111.0';
import { createPepePilotHandler } from './handler.mjs';
Deno.serve(createPepePilotHandler({env:key=>Deno.env.get(key)||'',createClient}));
