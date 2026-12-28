// Banco falso compartilhado + servidor do app, só em 127.0.0.1.
// Conta leituras, gravações e exclusões como o Firestore cobra, por aparelho.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const APP = fileURLToPath(new URL('../../Cifrei/', import.meta.url));
const SDK = fileURLToPath(new URL('./sdk-falso.js', import.meta.url));
export const GIST_LISTA = '4ddc9a95ef4e523dcafff049a31caeb2';
export const GIST_BANCO = 'ac2d9ca53f29fa99ac1c5f4be584b2b1';

const pai = p => p.split('/').slice(0, -1).join('/');
const nomeDoc = p => p.split('/').pop();
const mesclar = (a, b) => {
  if (!a || typeof a !== 'object') return b;
  const r = { ...a };
  for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === 'object' && !Array.isArray(v) ? mesclar(a[k], v) : v;
  return r;
};

// ── formato REST do Firestore ──
export const paraRest = v =>
  v === null ? { nullValue: null }
  : Array.isArray(v) ? { arrayValue: v.length ? { values: v.map(paraRest) } : {} }
  : typeof v === 'object' ? { mapValue: { fields: campos(v) } }
  : typeof v === 'boolean' ? { booleanValue: v }
  : Number.isInteger(v) ? { integerValue: String(v) }
  : typeof v === 'number' ? { doubleValue: v }
  : { stringValue: String(v) };
const campos = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, paraRest(v)]));
const deRest = v =>
  'stringValue' in v ? v.stringValue : 'integerValue' in v ? Number(v.integerValue) : 'booleanValue' in v ? v.booleanValue
  : 'doubleValue' in v ? v.doubleValue : 'arrayValue' in v ? (v.arrayValue.values || []).map(deRest)
  : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, deRest(x)])) : null;

export async function criarServidor({ documentos, gists, latencia = [30, 90] }) {
  const db = new Map();               // caminho → { dados, versao }
  let versao = 0;
  for (const [k, v] of Object.entries(documentos)) db.set(k, { dados: v, versao: ++versao });
  const canais = new Map();           // cliente → resposta SSE
  const ouvintes = new Map();         // id → { cliente, aparelho, ref, visto: Map }
  const uso = new Map();              // aparelho → contadores
  const registro = [];                // gravações, para conferir quem escreveu o quê

  const contar = (quem, tipo, n, caminho) => {
    let u = uso.get(quem);
    if (!u) uso.set(quem, u = { leituras: 0, gravacoes: 0, exclusoes: 0, porCaminho: {} });
    u[tipo] += n;
    const chave = tipo[0] + ' ' + caminho.replace(/(acessos_app|presence|avatars_musicos|chamados_\w+|salas_shared|historico_setlists|votos_musicas)\/[^/]+$/, '$1/*');
    u.porCaminho[chave] = (u.porCaminho[chave] || 0) + n;
  };
  const passa = (dados, filtros) => (filtros || []).every(([c, op, v]) => op === '>' ? dados[c] > v : op === '>=' ? dados[c] >= v : op === '==' ? dados[c] === v : true);
  const listar = (colecao, filtros) => [...db.entries()].filter(([k, d]) => pai(k) === colecao && passa(d.dados, filtros))
    .map(([k, d]) => ({ path: k, data: d.dados })).sort((a, b) => a.path.localeCompare(b.path));
  const fila = new Map();             // cliente → hora do último envio (a ordem de chegada é mantida)
  const enviar = (cliente, carga) => {
    const agora = Date.now(), atraso = latencia[0] + Math.random() * (latencia[1] - latencia[0]);
    const quando = Math.max(agora + atraso, (fila.get(cliente) || 0) + 1);
    fila.set(cliente, quando);
    const texto = JSON.stringify(carga);
    setTimeout(() => canais.get(cliente)?.write(`data: ${texto}\n\n`), quando - agora);
  };
  function avisar(o, id, inicial) {
    if (o.ref.tipo === 'doc') {
      const d = db.get(o.ref.caminho);
      contar(o.aparelho, 'leituras', 1, o.ref.caminho);
      return enviar(o.cliente, { id, doc: d ? d.dados : null });
    }
    const docs = listar(o.ref.caminho, o.ref.filtros);
    const agora = new Map(docs.map(d => [d.path, JSON.stringify(d.data)]));
    const mudou = docs.filter(d => o.visto.get(d.path) !== agora.get(d.path)).length;
    const saiu = [...o.visto.keys()].some(p => !agora.has(p));
    o.visto = agora;
    if (!inicial && !mudou && !saiu) return;
    contar(o.aparelho, 'leituras', inicial ? Math.max(1, docs.length) : mudou, o.ref.caminho + '/*');
    enviar(o.cliente, { id, docs });
  }
  const notificar = caminho => ouvintes.forEach((o, id) => {
    if (o.ref.tipo === 'doc' ? o.ref.caminho === caminho : o.ref.caminho === pai(caminho)) avisar(o, id, false);
  });

  function escrever(quem, caminho, dados, merge) {
    const antes = db.get(caminho)?.dados;
    const novo = merge && antes ? mesclar(antes, dados) : dados;
    db.set(caminho, { dados: novo, versao: ++versao });
    contar(quem, 'gravacoes', 1, caminho);
    registro.push({ quando: Date.now(), quem, caminho });
    notificar(caminho);
  }
  function apagar(quem, caminho) {
    db.delete(caminho);
    contar(quem, 'exclusoes', 1, caminho);
    registro.push({ quando: Date.now(), quem, caminho, apagou: true });
    notificar(caminho);
  }

  const rotas = {
    ler({ u, ref }) {
      if (ref.tipo === 'doc') {
        const d = db.get(ref.caminho);
        contar(u, 'leituras', 1, ref.caminho);
        return { doc: d ? d.dados : null, versao: d ? d.versao : 0 };
      }
      const docs = listar(ref.caminho, ref.filtros);
      contar(u, 'leituras', Math.max(1, docs.length), ref.caminho + '/*');
      return { docs };
    },
    gravar({ u, caminho, dados, merge }) { escrever(u, caminho, dados, merge); return {}; },
    apagar({ u, caminho }) { apagar(u, caminho); return {}; },
    transacao({ u, lidos, gravar }) {
      if (lidos.some(l => (db.get(l.caminho)?.versao || 0) !== l.versao)) return { ok: false };
      for (const g of gravar) g.apagar ? apagar(u, g.caminho) : escrever(u, g.caminho, g.dados, g.merge);
      return { ok: true };
    },
    escutar({ c, u, id, ref }) {
      const o = { cliente: c, aparelho: u, ref, visto: new Map() };
      ouvintes.set(id, o);
      avisar(o, id, true);
      return {};
    },
    parar({ id }) { ouvintes.delete(id); return {}; }
  };

  // REST do Firestore (o app usa em alguns pontos, por fora do SDK)
  function rest(quem, metodo, url, corpo) {
    const u = new URL(url);
    const caminho = decodeURIComponent(u.pathname.split('/documents')[1] || '').replace(/^\//, '');
    const doc = k => ({ name: 'projects/cifrei-e37f6/databases/(default)/documents/' + k, fields: campos(db.get(k).dados), updateTime: new Date(db.get(k).versao).toISOString() });
    const json = (status, o) => ({ status, corpo: JSON.stringify(o) });
    if (u.pathname.endsWith(':runQuery')) {
      const q = JSON.parse(corpo || '{}').structuredQuery || {};
      const f = q.where?.fieldFilter;
      const filtros = f ? [[f.field.fieldPath, { EQUAL: '==', GREATER_THAN: '>', GREATER_THAN_OR_EQUAL: '>=' }[f.op] || '?', deRest(f.value)]] : [];
      let docs = listar((caminho.replace(/:runQuery$/, '') ? caminho.replace(/:runQuery$/, '') + '/' : '') + q.from[0].collectionId, filtros);
      if (q.limit) docs = docs.slice(0, q.limit);
      contar(quem, 'leituras', Math.max(1, docs.length), q.from[0].collectionId + '/*');
      return json(200, docs.length ? docs.map(d => ({ document: doc(d.path) })) : [{}]);
    }
    if (metodo === 'GET') {
      if (caminho.split('/').length % 2 === 0) {
        contar(quem, 'leituras', 1, caminho);
        return db.has(caminho) ? json(200, doc(caminho)) : json(404, { error: { code: 404 } });
      }
      const docs = listar(caminho, []);
      contar(quem, 'leituras', Math.max(1, docs.length), caminho + '/*');
      return json(200, { documents: docs.map(d => doc(d.path)) });
    }
    if (metodo === 'PATCH') {
      escrever(quem, caminho, Object.fromEntries(Object.entries(JSON.parse(corpo).fields).map(([k, v]) => [k, deRest(v)])), true);
      return json(200, doc(caminho));
    }
    return json(400, { error: { message: 'não imitado: ' + metodo + ' ' + u.pathname } });
  }

  // um segundo de silêncio em WAV, no lugar dos áudios dos pads
  const silencio = (() => { const n = 8000, b = Buffer.alloc(44 + n * 2); b.write('RIFF'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(n, 24); b.writeUInt32LE(n * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40); return b; })();
  const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.png': 'image/png' };
  const pedidos = [];

  const servidor = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    const responder = (status, corpo, tipo = 'application/json', extra = {}) => { res.writeHead(status, { 'Content-Type': tipo, 'Cache-Control': 'no-store', ...extra }); res.end(corpo); };
    if (u.pathname === '/_db/eventos') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      res.write(': ok\n\n');
      const c = u.searchParams.get('c');
      canais.set(c, res);
      req.on('close', () => { if (canais.get(c) !== res) return; canais.delete(c); ouvintes.forEach((o, id) => { if (o.cliente === c) ouvintes.delete(id); }); });
      return;
    }
    let corpo = '';
    req.on('data', d => corpo += d);
    req.on('end', () => {
      try {
        if (u.pathname.startsWith('/_db/')) return responder(200, JSON.stringify(rotas[u.pathname.slice(5)](JSON.parse(corpo))));
        pedidos.push(u.pathname);
        if (u.pathname === '/sdk/firebase-app.js') return responder(200, fs.readFileSync(SDK), tipos['.js']);
        if (u.pathname.startsWith('/sdk/')) return responder(200, '', tipos['.js']);
        const g = u.pathname.match(/^\/proxy\/gist\/([0-9a-f]+)\/raw$/);
        if (g) return responder(200, gists[g[1]] || '', 'text/plain; charset=utf-8');
        if (u.pathname.startsWith('/pads/')) return responder(200, silencio, 'audio/wav');
        if (u.pathname.startsWith('/.netlify/functions/')) return responder(200, 'ok', 'text/plain');
        // o painel do admin fica em /adm/
        const adm = u.pathname.startsWith('/adm/');
        const raiz = adm ? path.join(APP, '..', 'Cifrei Admin') : APP;
        const pedido = adm ? u.pathname.slice(4) : u.pathname;
        const f = path.join(raiz, pedido === '/' ? 'index.html' : decodeURIComponent(pedido));
        if (!f.startsWith(path.resolve(raiz)) || !fs.existsSync(f)) return responder(404, 'não existe', 'text/plain');
        responder(200, fs.readFileSync(f), tipos[path.extname(f)] || 'application/octet-stream');
      } catch (e) { console.log('erro no servidor falso:', u.pathname, e.message); responder(500, '{}'); }
    });
  });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  return {
    origem: `http://127.0.0.1:${servidor.address().port}`,
    db, gists, uso, registro, pedidos, rest,
    ler: c => db.get(c)?.dados,
    escreverComo: escrever,
    zerarUso: () => uso.clear(),
    fechar: () => { canais.forEach(r => r.end()); servidor.closeAllConnections(); servidor.close(); }
  };
}
