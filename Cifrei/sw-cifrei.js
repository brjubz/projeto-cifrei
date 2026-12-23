// Service Worker do Cifrei — abre sem internet + notificações
const VERSION = 'v6';
const CACHE = 'cifrei-' + VERSION;
const PADS = 'cifrei-pads'; // áudios salvos: não apagar nas atualizações
// Arquivos do próprio app guardados para abrir sem internet
const BASE = ['/', '/manifest.json', '/icon-app.png', '/icon-192.png',
  '/sdk/firebase-app.js', '/sdk/firebase-auth.js', '/sdk/firebase-firestore.js'];
// Diagramas de acorde (vêm de fora): guardados para funcionar sem internet
const ACORDES = [
  'https://cdn.jsdelivr.net/npm/svguitar@2.5.1/dist/svguitar.umd.js',
  'https://raw.githubusercontent.com/tombatossals/chords-db/master/lib/guitar.json',
];
// Internet lenta ou "wi-fi sem internet": depois deste prazo usa a cópia guardada
const PRAZO_MS = 6000;

self.addEventListener('install', e => e.waitUntil(
  caches.open(CACHE)
    .then(c => Promise.allSettled([
      ...BASE.map(u => c.add(new Request(u, { cache: 'reload' }))),
      ...ACORDES.map(u => c.add(new Request(u, { mode: 'cors' }))),
    ]))
    .then(() => self.skipWaiting())
));

self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== PADS).map(k => caches.delete(k))))
    .then(() => self.clients.claim())
));

// Sempre tenta a internet primeiro; a cópia só entra se ela falhar
self.addEventListener('fetch', e => {
  const req = e.request;
  const url = new URL(req.url);

  if (req.method === 'GET' && ACORDES.includes(req.url)) { e.respondWith(servirAcordes(req.url)); return; }

  // Não intercepta cross-origin — evita quebrar imports do Firebase SDK e fetches de API
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;

  if (url.pathname.startsWith('/pad-salvo/')) { e.respondWith(servirPad(req, url.pathname)); return; }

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

// Arquivos dos diagramas: não mudam, então a cópia guardada vem primeiro
async function servirAcordes(url) {
  const guardado = await caches.match(url);
  if (guardado) return guardado;
  const res = await fetch(url, { mode: 'cors' });
  if (res.ok) { try { await (await caches.open(CACHE)).put(url, res.clone()); } catch (_) {} }
  return res;
}

// Pad salvo no aparelho: entrega por pedaços (Range), como um servidor de áudio
async function servirPad(req, caminho) {
  const salvo = await (await caches.open(PADS)).match(caminho);
  if (!salvo) return new Response('', { status: 404 });
  const blob = await salvo.blob();
  const cab = { 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes' };
  const m = /^bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (!m || (!m[1] && !m[2])) return new Response(blob, { headers: { ...cab, 'Content-Length': String(blob.size) } });
  const ini = m[1] ? Number(m[1]) : Math.max(0, blob.size - Number(m[2]));
  const fim = m[1] && m[2] ? Math.min(Number(m[2]), blob.size - 1) : blob.size - 1;
  if (ini > fim) return new Response('', { status: 416, headers: { 'Content-Range': 'bytes */' + blob.size } });
  return new Response(blob.slice(ini, fim + 1), {
    status: 206,
    headers: { ...cab, 'Content-Length': String(fim - ini + 1), 'Content-Range': `bytes ${ini}-${fim}/${blob.size}` },
  });
}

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
