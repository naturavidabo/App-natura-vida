import { createClient } from 'npm:@supabase/supabase-js@2.111.0';
import { createReadAssistantHandler } from './handler.mjs';
import { makeReleaseEnv } from './release-env.mjs';
Deno.serve(createReadAssistantHandler({env:makeReleaseEnv(key=>Deno.env.get(key)),createClient}));
