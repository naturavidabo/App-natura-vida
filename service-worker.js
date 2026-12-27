// NATURA VIDA V13.5.0 — Director Administrativo Inteligente y sesión persistente.
const VERSION = 'natura-vida-v13-5-0';
const APP_CACHE = 'nv-app-shell-v13-5-0';
const IMAGE_CACHE = 'nv-images-public-v13-2-0';
const RUNTIME_CACHE = 'nv-runtime-v13-5-0';
const IMAGE_CACHE_LIMIT = 160;
const RUNTIME_CACHE_LIMIT = 40;
const RELEASE = '13.5.0';
const APP_SHELL = [
  './app-version.json','./css/natura.css',
  './icons/icon-144.png','./icons/icon-180.png','./icons/icon-192.png','./icons/icon-48.png','./icons/icon-512.png','./icons/icon-72.png','./icons/icon-96.png',
  './index.html','./js/install-assistant.js','./js/pepe-context.js','./js/pepe-director.js','./css/install-assistant.css','./js/finance-dashboard-core.js','./js/finance-dashboard.js','./css/interface-v133.css','./js/app-update.js','./js/lazy-assets.js','./js/app.js','./js/auth.js','./js/clients.js','./js/db.js','./js/inbox.js','./js/inbox-push.js',
  './js/pricegroups.js','./js/products.js','./js/sales.js','./js/settings.js','./js/state.js','./js/financial-core.js','./js/commercial-rules-core.js',
  './js/supabase-config.js','./js/supabase-sync.js','./js/ui-helpers.js','./js/commercial-cloud.js','./js/commercial-core.js','./js/stability.js',
  './js/offline-continuity.js','./js/navigation-shell.js','./js/pepe-inventory-read.js','./js/ai-dictation.js','./js/pepe-pilot.js','./js/ai-loader.js','./js/pin-reference-v131.js','./vendor/leaflet/leaflet.js','./vendor/leaflet/leaflet.css','./js/tech-supervisor.js','./js/agent-center.js','./js/agent-orchestrator.js','./js/intelligent-workspace.js','./manifest.json',
];

const OPTIONAL_APP_ASSETS = [
  './js/catalog-pdf.js','./js/quotes.js',
  './js/commercial-center.js','./js/distribution.js','./js/documents.js','./js/finance.js','./js/profile-delivery-integration.js',
  './js/inventory-sales.js','./js/management-center.js','./js/orders.js','./js/production.js','./js/profile-users.js',
  './js/regional.js','./js/stats.js','./js/workforce.js','./js/ai-assistant.js','./js/commercial-rules.js',
  './js/financial-accounts.js','./js/governance.js','./js/linked-stock.js','./js/quality-assurance.js','./js/roles.js',
  './js/seller-settlement.js','./js/territory.js',
];

const MAP_HOSTS = new Set(['tile.openstreetmap.org','a.basemaps.cartocdn.com','b.basemaps.cartocdn.com','c.basemaps.cartocdn.com','d.basemaps.cartocdn.com','nominatim.openstreetmap.org']);

async function precacheRequiredAssets() {
  const cache = await caches.open(APP_CACHE);
  // El núcleo debe instalarse completo: si falta uno de estos archivos no se
  // activa una versión parcialmente funcional.
  const versioned = asset => /\.(js|css|json)$/.test(asset) && !asset.endsWith('app-version.json') ? `${asset}?v=${RELEASE}` : asset;
  const requestFor = asset => new Request(new URL(versioned(asset), self.location.href), {cache:'reload'});
  await cache.addAll([...APP_SHELL, ...OPTIONAL_APP_ASSETS].map(requestFor));

}

self.addEventListener('install', event => {
  // La nueva versión espera aprobación del usuario o cierre de las pestañas.
  event.waitUntil(precacheRequiredAssets());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') event.waitUntil(self.skipWaiting());
  if (event.data && event.data.type === 'GET_VERSION' && event.ports && event.ports[0]) event.ports[0].postMessage({ version: VERSION, appCache: APP_CACHE });
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => /^(nv-|natura-vida)/i.test(key) && ![APP_CACHE, IMAGE_CACHE, RUNTIME_CACHE].includes(key)).map(key => caches.delete(key))))
      .then(async () => {
        // Depurar de las cachés cualquier exportación de datos comerciales publicada por error.
        const keys = await caches.keys();
        await Promise.all(keys.filter(key => /^(nv-|natura-vida)/i.test(key)).map(async key => {
          const cache = await caches.open(key);
          const requests = await cache.keys();
          await Promise.all(requests.filter(r => new URL(r.url).pathname.includes('/data/imports/')).map(r => cache.delete(r)));
        }));
        return self.clients.claim();
      })
  );
});

async function trimImageCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= IMAGE_CACHE_LIMIT) return;
  await Promise.all(keys.slice(0, keys.length - IMAGE_CACHE_LIMIT).map(key => cache.delete(key)));
}

// Cache only public, uncredentialed product photos or bundled artwork.
function publicImage(request) {
  const url = new URL(request.url), scope = new URL('./', self.location.href);
  if (url.search || url.username || url.password || request.headers?.has('authorization')) return false;
  if (url.origin === scope.origin) return url.pathname.startsWith(scope.pathname+'img/') || url.pathname.startsWith(scope.pathname+'icons/');
  return url.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/.test(url.hostname) && url.pathname.startsWith('/storage/v1/object/public/product-images/');
}
function adminNavigation(url) {
  const scope = new URL('./', self.location.href);
  return url.origin === scope.origin && (url.pathname === scope.pathname || url.pathname === scope.pathname+'index.html');
}
function knownAppAsset(url) {
  const scope = new URL('./', self.location.href);
  return url.origin === scope.origin && [...APP_SHELL,...OPTIONAL_APP_ASSETS].some(asset=>new URL(asset,scope).pathname===url.pathname);
}
async function imageResponse(request) {
  const cache = await caches.open(IMAGE_CACHE);
  const cached = await cache.match(request);
  const network = fetch(request).then(async response => {
    if (response && response.ok && !response.redirected && !/private|no-store/i.test(response.headers.get('cache-control')||'')) {
      await cache.put(request, response.clone());
      trimImageCache(cache).catch(() => {});
    }
    return response;
  });
  if (cached) { network.catch(() => {}); return cached; }
  return network;
}

async function appShellResponse(request) {
  const cache = await caches.open(APP_CACHE);
  const url = new URL(request.url);
  if (request.mode === 'navigate') {
    return (await cache.match('./index.html')) || offlinePage();
  }
  const requestedVersion = url.searchParams.get('v');
  if (requestedVersion && requestedVersion !== RELEASE) {
    return new Response('Actualiza Natura Vida para continuar.', {status:409});
  }
  const cached = await cache.match(request);
  if (cached) return cached;
  // Do not fetch a missing versioned script from a mutable deployment.
  if (requestedVersion) return new Response('Recurso no instalado. Actualiza Natura Vida.', {status:503});
  return fetch(request, {cache:'no-store'});
}

async function trimRuntimeCache(cache) {
  const keys = await cache.keys();
  if (keys.length <= RUNTIME_CACHE_LIMIT) return;
  await Promise.all(keys.slice(0, keys.length - RUNTIME_CACHE_LIMIT).map(key => cache.delete(key)));
}

async function runtimeResponse(request) {
  const cache = await caches.open(RUNTIME_CACHE);
  const cached = await cache.match(request);
  try {
    const response = await fetch(request, { cache: 'no-store' });
    if (response && response.ok && !response.redirected && !/private|no-store/i.test(response.headers.get('cache-control')||'')) {
      await cache.put(request, response.clone());
      trimRuntimeCache(cache).catch(() => {});
    }
    return response;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

function offlinePage() {
  return new Response(`<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Natura Vida sin conexión</title><body style="margin:0;background:#f4fbf7;font-family:system-ui;color:#143326;display:grid;place-items:center;min-height:100vh;padding:24px"><main style="max-width:420px;background:white;border-radius:24px;padding:28px;text-align:center;box-shadow:0 16px 40px rgba(6,75,46,.12)"><div style="width:70px;height:70px;margin:auto;border-radius:22px;display:grid;place-items:center;background:linear-gradient(135deg,#064b2e,#10a963,#a3d63c);color:white;font-weight:900">NV</div><h1>Natura Vida V13.5.0</h1><p>No se pudo abrir la copia instalada. Conéctate una vez para completar la instalación. La aplicación no enviará operaciones offline.</p><button onclick="location.reload()" style="padding:14px 22px;border:0;border-radius:14px;background:#087044;color:white;font-weight:800">Reintentar</button></main></body></html>`, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);

  if (url.origin === self.location.origin && (url.pathname.endsWith('/app-version.json') || url.pathname.endsWith('/service-worker.js'))) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(async () => {
      const cache=await caches.open(APP_CACHE);return (await cache.match(event.request,{ignoreSearch:true}))||new Response('',{status:503});
    }));
    return;
  }

  if (MAP_HOSTS.has(url.hostname) || url.hostname.endsWith('.basemaps.cartocdn.com')) {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(() => new Response('', { status: 503, headers: { 'Cache-Control': 'no-store' } })));
    return;
  }

  if (event.request.destination === 'image') {
    event.respondWith((publicImage(event.request) ? imageResponse(event.request) : fetch(event.request,{cache:'no-store'})).catch(() => new Response('', { status: 503 })));
    return;
  }

  const sameOrigin = url.origin === self.location.origin;
  if (sameOrigin && ((event.request.mode === 'navigate' && adminNavigation(url)) || (event.request.mode !== 'navigate' && knownAppAsset(url) && (url.searchParams.has('v') || ['script','style','font','manifest'].includes(event.request.destination))))) {
    event.respondWith(appShellResponse(event.request).catch(async () => {
      if (event.request.mode === 'navigate') {
        const cache = await caches.open(APP_CACHE);
        return (await cache.match('./index.html', { ignoreSearch: true })) || offlinePage();
      }
      return new Response('Sin conexión a internet', { status: 503 });
    }));
    return;
  }

  // Librerías externas esenciales pueden reutilizarse si ya cargaron una vez.
  if (!sameOrigin && ['script','style','font'].includes(event.request.destination) && ['cdn.jsdelivr.net','fonts.googleapis.com','fonts.gstatic.com','unpkg.com'].includes(url.hostname) && !event.request.headers.has('authorization')) {
    event.respondWith(runtimeResponse(event.request).catch(() => new Response('', { status: 503 })));
    return;
  }

  event.respondWith(fetch(event.request, { cache: 'no-store' }).catch(() => new Response('Sin conexión a internet', { status: 503, headers: { 'Cache-Control': 'no-store' } })));
});
