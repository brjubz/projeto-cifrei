// Cifrei na Cloudflare (plano grátis): site + atalhos + aviso no Telegram + reset automático da lista.
// Os arquivos do app são servidos direto (grátis e sem limite); este código só roda para o que não é arquivo.
import robo from './zerar-setlist.js';
import aviso from '../netlify/functions/notify-login.js';

const SDK = {
  '/sdk/firebase-app.js': 'firebase-app-compat.js',
  '/sdk/firebase-auth.js': 'firebase-auth-compat.js',
  '/sdk/firebase-firestore.js': 'firebase-firestore-compat.js',
};
const FIRESTORE_SETLIST = 'https://firestore.googleapis.com/v1/projects/cifrei-e37f6/databases/(default)/documents/salas/setlist_musico';

// Busca no endereço de origem e devolve como se fosse do próprio site
async function atalho(destino, cache) {
  const r = await fetch(destino);
  const cabecalhos = new Headers({
    'Content-Type': r.headers.get('Content-Type') || 'text/plain; charset=utf-8',
    'Cache-Control': r.ok ? cache : 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  return new Response(r.body, { status: r.status, headers: cabecalhos });
}

// Áudio dos pads: repassa o pedido (inclusive por pedaços) e devolve como MP3
async function pad(arquivo, request) {
  const range = request.headers.get('Range');
  const r = await fetch('https://raw.githubusercontent.com/brjubz/cifrei-pads/main/pads/' + arquivo,
    { headers: range ? { Range: range } : {} });
  const cabecalhos = new Headers({
    'Content-Type': r.ok ? 'audio/mpeg' : 'text/plain',
    'Cache-Control': r.ok ? 'public, max-age=3600' : 'no-store',
    'Accept-Ranges': 'bytes',
  });
  for (const nome of ['Content-Length', 'Content-Range', 'ETag']) if (r.headers.has(nome)) cabecalhos.set(nome, r.headers.get(nome));
  return new Response(r.body, { status: r.status, headers: cabecalhos });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;

    if (p === '/.netlify/functions/notify-login') { // mesmo endereço de antes: o app não muda
      Object.assign(process.env, {
        TELEGRAM_BOT_TOKEN: env.TELEGRAM_BOT_TOKEN || '',
        TELEGRAM_CHAT_ID: env.TELEGRAM_CHAT_ID || '',
      });
      try {
        const r = await aviso.handler({ httpMethod: request.method, body: await request.text() });
        return new Response(r.statusCode === 200 ? 'ok' : 'sem aviso', { status: r.statusCode });
      } catch (e) {
        console.error('[notify-login]', e.message);
        return new Response('sem aviso', { status: 500 });
      }
    }

    if (request.method === 'GET') {
      if (Object.hasOwn(SDK, p)) return atalho('https://www.gstatic.com/firebasejs/9.23.0/' + SDK[p], 'public, max-age=86400');
      const gist = p.match(/^\/proxy\/gist\/([0-9a-f]+)\/raw$/i);
      if (gist) return atalho(`https://gist.githubusercontent.com/brjubz/${gist[1]}/raw${url.search}`, 'no-store');
      const audio = p.match(/^\/pads\/(pad_[A-G](?:sharp)?\.mp3)$/);
      if (audio) return pad(audio[1], request);
      if (p === '/proxy/firestore/setlist') return atalho(FIRESTORE_SETLIST + url.search, 'no-store');
    }

    return env.ASSETS.fetch(request);
  },

  // A cada 10 minutos: zera a lista depois do dia de cada escala
  async scheduled() {
    const r = await robo.executar({ fetchFn: (u, o) => fetch(u, o) });
    console.log('[zerar-setlist]', JSON.stringify(r));
  },
};
