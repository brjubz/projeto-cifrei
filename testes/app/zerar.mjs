// Robô que zera a lista da semana, com um banco de mentira. Uso: node testes/app/zerar.mjs
import { createRequire } from 'node:module';
const { executar } = createRequire(import.meta.url)('../../cloudflare/zerar-setlist.js');

let ok = 0, falhas = 0;
const conferir = (nome, passou, extra = '') => { passou ? ok++ : falhas++; console.log(`${passou ? 'ok  ' : 'FALHOU'} ${nome}${passou || !extra ? '' : ' → ' + extra}`); };

const hora = t => Date.parse(t + '-03:00');
const valor = v => typeof v === 'string' ? { stringValue: v } : typeof v === 'number' ? { integerValue: String(v) }
  : { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, valor(x)])) } };
const resposta = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo });

// músicas: [título, quando entrou (ou null, como nos apps antigos)]
async function rodar({ escala, ultimoCorte, agora, musicas, mexida }) {
  const conteudo = musicas.map(([t]) => `${t}\nG D\nletra inventada\n\n--END--`).join('\n');
  const marcas = Object.fromEntries(musicas.filter(m => m[1]).map(([t, q]) => [t.toLowerCase(), hora(q)]));
  const docs = {
    'salas/setlist_musico': { fields: { setlistContent: valor(conteudo), marcas: valor(marcas) }, updateTime: new Date(hora(mexida)).toISOString() },
    'salas/reset_setlist': { fields: { ultimoCorte: valor(hora(ultimoCorte)) }, updateTime: new Date(hora(ultimoCorte)).toISOString() },
  };
  let gravado = [];
  const fetchFn = async (url, opts = {}) => {
    if (url.endsWith(':runQuery')) return resposta(200, [{ document: { fields: { data: valor(escala), obs: valor('') } } }]);
    if (url.endsWith(':commit')) { gravado = JSON.parse(opts.body).writes; return resposta(200, {}); }
    const doc = docs[url.split('/documents/')[1]];
    return doc ? resposta(200, doc) : resposta(404, {});
  };
  const r = await executar({ fetchFn, agora: hora(agora) });
  const lista = gravado.find(w => w.update.name.endsWith('salas/setlist_musico'));
  const ficaram = lista ? lista.update.fields.setlistContent.stringValue.split('--END--').map(b => b.trim().split('\n')[0]).filter(t => t && !t.startsWith('___')) : musicas.map(m => m[0]);
  return { ...r, ficaram };
}

const virada = { escala: '2026-12-31', ultimoCorte: '2026-12-27T23:59:00', agora: '2027-01-01T08:00:00' };
let r = await rodar({ ...virada, mexida: '2027-01-01T07:34:00', musicas: [['Da Virada', '2026-12-31T19:00:00'], ['Do Domingo', '2027-01-01T07:33:00']] });
conferir('virada: sai a do culto, fica a que entrou de manhã para o domingo', r.ficaram.join() === 'Do Domingo', r.ficaram.join());
r = await rodar({ ...virada, mexida: '2027-01-01T07:34:00', musicas: [['Do Domingo A', '2027-01-01T07:33:00'], ['Do Domingo B', '2027-01-01T07:34:00']] });
conferir('virada: lista só com músicas novas não é zerada', r.ficaram.length === 2 && r.zeradas === 0, JSON.stringify(r));
r = await rodar({ ...virada, mexida: '2026-12-31T20:00:00', musicas: [['Antiga', null], ['Outra', '2026-12-31T20:00:00']] });
conferir('virada: lista parada desde o culto é zerada inteira', r.ficaram.length === 0 && r.zeradas === 2, JSON.stringify(r));

const domingo = { escala: '2027-01-03', ultimoCorte: '2027-01-01T08:00:00', agora: '2027-01-04T00:00:00' };
r = await rodar({ ...domingo, mexida: '2027-01-03T23:59:30', musicas: [['Tocada', '2027-01-03T23:58:00'], ['Da Próxima', '2027-01-03T23:59:30']] });
conferir('domingo: igual a antes (corte às 23h59)', r.ficaram.join() === 'Da Próxima', r.ficaram.join());

console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exitCode = falhas ? 1 : 0;
