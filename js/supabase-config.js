/* supabase-config.js — NATURA VIDA V7
   Configuración oficial única. No se reemplaza con valores guardados en el celular.
   Esta es una Publishable key pública; nunca colocar service_role ni sb_secret_. */

window.NATURA_ONLINE_CONFIG = Object.freeze({
  enabled: true,
  supabaseUrl: 'https://ptdvawqjvlsqqynqdxdy.supabase.co',
  supabaseAnonKey: 'sb_publishable_J5qL2qkklu1tFHJyljrSbQ_VllDwxKT',
  readAssistantEnabled: location.origin === 'https://naturavidabo.github.io' && new URLSearchParams(location.search).get('consultas') === '1',
  productImagesBucket: 'product-images',
  mode: 'supabase-only-realtime',
  version: '8.4.0'
});
