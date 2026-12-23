// Service Worker do Cifrei — abre sem internet + notificações
const VERSION = 'v5';
const CACHE = 'cifrei-' + VERSION;
// Arquivos do próprio app guardados para abrir sem internet
const BASE = ['/', '/manifest.json', '/icon-app.png', '/icon-192.png',
  '/sdk/firebase-app.js', '/sdk/firebase-auth.js', '/sdk/firebase-firestore.js'];
// Internet lenta ou "wi-fi sem internet": depois deste prazo usa a cópia guardada
const PRAZO_MS = 6000;

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE)
    .then(c => Promise.allSettled(BASE.map(u => c.add(new Request(u, { cache: 'reload' })))))
    .then(() => self.skipWaiting())
));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

// Sempre tenta a internet primeiro; a cópia só entra se ela falhar
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  // Não intercepta cross-origin — evita quebrar imports do Firebase SDK e fetches de API
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  const pagina = url.pathname === '/' || url.pathname === '/index.html';
  const caminho = pagina ? '/' : url.pathname;
  // Dados (proxy, funções) nunca ficam guardados aqui
  if (!BASE.includes(caminho)) return;

  const rede = fetch(req, pagina ? { cache: 'no-store' } : undefined).then(async res => {
    if (res.ok) {
      const copia = res.clone();
      try { await (await caches.open(CACHE)).put(caminho, copia); } catch (_) {}
    }
    return res;
  });
  e.waitUntil(rede.catch(() => {}));

  e.respondWith((async () => {
    const guardado = await caches.match(caminho);
    if (!guardado) return rede;
    return Promise.race([
      rede.then(res => res.ok ? res : guardado),
      new Promise(ok => setTimeout(() => ok(guardado), PRAZO_MS)),
    ]).catch(() => guardado);
  })());
});

// Recebe push e exibe notificação
self.addEventListener('push', e => {
  let data = {};
  try { data = e.data ? e.data.json() : {}; } catch(_) { data = { title: 'Cifrei', body: e.data?.text() || '' }; }
  const title = data.title || 'Cifrei';
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    data: { url: data.url || '/' },
    vibrate: [200, 100, 200],
    tag: data.tag || 'cifrei-push',
    renotify: true,
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

// Clique na notificação
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
      for (const c of clients) {
        if (c.url.includes(self.location.origin) && 'focus' in c) { c.focus(); return; }
      }
      return self.clients.openWindow(url);
    })
  );
});
