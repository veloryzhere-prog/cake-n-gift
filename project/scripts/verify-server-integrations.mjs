import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const root = new URL('../', import.meta.url);
const read = async (path) => readFile(new URL(path, root), 'utf8');
const client = await read('src/lib/whatsapp.ts');
const edge = await read('supabase/functions/send-whatsapp/index.ts');
const config = await read('supabase/config.toml');
const envExample = await read('.env.example');

assert.match(client, /functions\.invoke\('send-whatsapp'/i);
assert.doesNotMatch(client, /VITE_WHATSAPP_TOKEN|VITE_WHATSAPP_PROVIDER_URL/i);
assert.match(edge, /WHATSAPP_PROVIDER_TOKEN/i);
assert.match(edge, /WHATSAPP_PROVIDER_URL/i);
assert.match(edge, /auth\.getUser\(accessToken\)/i);
assert.match(edge, /hasPermission\(authClient, \"notifications\.send\"\)/i);
assert.match(edge, /getUser\(accessToken\)/i);
assert.match(edge, /from\("feature_flags"\)/i);
assert.match(edge, /parsedProviderUrl\.protocol !== "https:"/i);
assert.match(edge, /recipient_suffix/i);
assert.match(edge, /APP_ORIGINS/i);
assert.doesNotMatch(edge, /console\.(log|error)\([^\n]*(providerToken|message|recipient)[^\n]*\)/i);
assert.match(config, /\[functions\.send-whatsapp\]\s*verify_jwt = true/i);
assert.match(envExample, /VITE_SUPABASE_URL/);
assert.match(envExample, /VITE_SUPABASE_ANON_KEY/);
assert.doesNotMatch(envExample, /^VITE_WHATSAPP_(TOKEN|PROVIDER_URL)=/m);
assert.match(envExample, /WHATSAPP_PROVIDER_TOKEN/);

console.log('Server integration static checks passed: 15/15');
console.log('LIMITATION: these checks do not invoke the provider, deploy the Edge Function, or verify live staff RLS/provider credentials.');
