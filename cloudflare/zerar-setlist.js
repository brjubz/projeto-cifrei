// Zera a setlist no dia de cada escala, sozinho, na nuvem (Cloudflare, a cada 10 min: ver wrangler.jsonc).
// Dia de escala (e todo domingo): 23h59 de Brasília. Culto da virada: 08h do dia seguinte.
// O que sai vai para historico_setlists/<data>. Música colocada depois do horário NÃO é zerada.
const PROJETO = 'cifrei-e37f6';
const API_KEY = 'AIzaSyAXNuRqQ_YPJYY3kFOHV9GWVi8V6jtdh1k'; // chave pública, a mesma que vai no app
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/(default)/documents`;
const nomeDoc = c => `projects/${PROJETO}/databases/(default)/documents/${c}`;
const DIA = 86400000;

// ═══ SETLIST-SEGURA:INICIO ═══ (bloco IGUAL no app, no admin e no robô de zerar)
// A lista da semana é compartilhada. Cada aparelho grava só o que ELE mudou, por cima
// da versão mais nova do servidor. Música só sai se alguém mandar tirar.
const SL_VAZIO = '___SETLIST_VAZIO___';
const SL_CAMPOS = ['titulo', 'verified', 'artist', 'linkYT', 'linkSP', 'category', 'addedBy', 'tp', 'content', 'letra'];
const SL_TAGS = { ARTIST: 'artist', LINK_YT: 'linkYT', LINK_SP: 'linkSP', CATEGORY: 'category', addedBy: 'addedBy', tp: 'tp' };

// Apara só linhas vazias e o final: o recuo da 1ª linha é a posição dos acordes
function slAparar(t) { return String(t || '').replace(/^(?:[ \t]*\r?\n)+/, '').replace(/\s+$/, ''); }
function slNormalizar(t) { return String(t || '').replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/\r\n?/g, '\n').replace(/♯/g, '#').replace(/♭/g, 'b'); }
function slId(titulo) { return slNormalizar(titulo).replace(/\s*\(verificado\)/i, '').trim().toLowerCase(); }
function slSemCifra(v) { const t = String(v || '').trim(); return !t || t === '(cifra pendente)' || t === 'undefined'; }
function slVazio(campo, v) { return campo === 'content' ? slSemCifra(v) : (v === '' || v === undefined || v === null); }

function slLer(raw) {
  raw = slNormalizar(raw).replace(/\[PLAYLIST_(?:YT|SP|MO):[^\]]*\]\n?/g, '');
  if (!raw.trim() || raw.trim() === SL_VAZIO) return [];
  const vistos = {}, res = [];
  for (const bloco of raw.split('--END--')) {
    const linhas = bloco.split('\n');
    while (linhas.length && !linhas[0].trim()) linhas.shift();
    if (!linhas.length) continue;
    const cabeca = linhas.shift().trim();
    if (cabeca === SL_VAZIO) continue;
    const m = { titulo: cabeca.replace(/\s*\(verificado\)/i, '').trim(), verified: /\(verificado\)/i.test(cabeca),
      artist: '', linkYT: '', linkSP: '', category: '', addedBy: '', tp: 0, content: '', letra: '', bruto: bloco.trim() };
    let corpo = linhas.join('\n');
    const l = corpo.match(/\[LETRA\]([\s\S]*?)\[\/LETRA\]/);
    if (l) { m.letra = slAparar(l[1]); corpo = corpo.replace(l[0], () => ''); }
    corpo = corpo.replace(/^\[(ARTIST|LINK_YT|LINK_SP|CATEGORY|addedBy|tp):(.*)\][ \t]*(?:\n|$)/gm, (_, tag, val) => {
      const c = SL_TAGS[tag];
      if (c === 'tp') m.tp = parseInt(val, 10) || 0; else m[c] = val.trim();
      return '';
    });
    m.content = slAparar(corpo);
    const id = slId(m.titulo);
    vistos[id] = (vistos[id] || 0) + 1;
    m.id = vistos[id] > 1 ? id + '#' + vistos[id] : id;
    res.push(m);
  }
  return res;
}

function slBloco(m) {
  let s = (m.verified ? `${m.titulo} (verificado)` : m.titulo) + '\n';
  if (m.artist) s += `[ARTIST:${m.artist}]\n`;
  if (m.linkYT) s += `[LINK_YT:${m.linkYT}]\n`;
  if (m.linkSP) s += `[LINK_SP:${m.linkSP}]\n`;
  if (m.tp) s += `[tp:${m.tp}]\n`;
  if (m.addedBy) s += `[addedBy:${m.addedBy}]\n`;
  if (m.category) s += `[CATEGORY:${m.category}]\n`;
  s += m.content || '(cifra pendente)';
  if (m.letra) s += `\n[LETRA]\n${m.letra}\n[/LETRA]`;
  return s;
}
function slEscrever(blocos) { return blocos.length ? blocos.map(b => b + '\n\n--END--').join('\n') : SL_VAZIO; }

// base: o que este aparelho tinha · local: como está nele agora · remoto: o que está no servidor
function slMesclar({ base, local, remoto, removidas }) {
  const listaB = slLer(base), listaL = slLer(local), listaR = slLer(remoto);
  const B = new Map(listaB.map(m => [m.id, m])), L = new Map(listaL.map(m => [m.id, m])), R = new Map(listaR.map(m => [m.id, m]));
  const fora = new Set((removidas || []).filter(id => !L.has(id)));
  let ids = listaR.map(m => m.id).filter(id => !fora.has(id));
  listaL.forEach(m => { if (!B.has(m.id) && !R.has(m.id)) ids.push(m.id); }); // adicionadas neste aparelho

  // Ordem: só muda se este aparelho reordenou
  const ordem = lista => lista.map(m => m.id).filter(id => B.has(id) && L.has(id)).join('\n');
  if (ordem(listaL) !== ordem(listaB)) {
    const seq = listaL.map(m => m.id).filter(id => ids.includes(id));
    ids.forEach((id, i) => {
      if (seq.includes(id)) return;
      let j = i - 1;
      while (j >= 0 && !seq.includes(ids[j])) j--;
      seq.splice(j < 0 ? 0 : seq.indexOf(ids[j]) + 1, 0, id);
    });
    ids = seq;
  }

  return slEscrever(ids.map(id => {
    const r = R.get(id), l = L.get(id), b = B.get(id);
    if (!r) return slBloco(l);
    if (!l) return r.bruto;
    const m = { ...r };
    let mudou = false;
    for (const c of SL_CAMPOS) {
      if (l[c] === r[c]) continue;
      // "mexi" = mudei de propósito. Só completar um campo vazio não conta.
      const mexi = b && l[c] !== b[c] && !(slVazio(c, b[c]) && !slVazio(c, r[c]));
      let v = mexi ? l[c] : r[c];
      if (slVazio(c, v)) v = slVazio(c, r[c]) ? l[c] : r[c]; // nunca troca algo preenchido por vazio
      if (v !== r[c]) { m[c] = v; mudou = true; }
    }
    return mudou ? slBloco(m) : r.bruto;
  }));
}

// Quando cada música entrou na lista: o robô usa para não zerar o que é da próxima escala
function slMarcar(marcas, raw, agora) {
  const res = {};
  slLer(raw).forEach(m => { res[m.id] = (marcas && marcas[m.id]) || agora; });
  return res;
}

// Grava em transação: lê o servidor, aplica só as mudanças deste aparelho e escreve.
// Se outro aparelho gravar no meio, o Firebase refaz a conta sozinho.
async function slGravar(fb, pend, autor) {
  const ref = window._fbDoc(fb, 'salas', 'setlist_musico'), sync = window._fbDoc(fb, 'salas', 'setlist_sync');
  return window._fbTransacao(async tx => {
    const snap = await tx.get(ref);
    const existe = typeof snap.exists === 'function' ? snap.exists() : snap.exists;
    const d = existe ? snap.data() : {};
    // documento sumiu (não deveria): parte do que o aparelho já tinha, para não perder nada
    const remoto = typeof d.setlistContent === 'string' ? d.setlistContent : pend.base;
    const final = slMesclar({ base: pend.base, local: pend.local, remoto, removidas: pend.removidas });
    if (final === d.setlistContent) return final;
    const ts = Date.now();
    tx.set(ref, { setlistContent: final, autor: autor || '', ts, marcas: slMarcar(d.marcas, final, ts) });
    tx.set(sync, { setlistContent: final, autor: autor || '', ts });
    return final;
  });
}

// Horário (ms) em que a lista de um dia de escala zera: 23h59 de Brasília.
// Culto da virada (31/12): 08h da manhã do dia seguinte.
function slCorte(data, obs) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) return 0;
  if (data.endsWith('-12-31') || /virada/i.test(obs || '')) return Date.parse(data + 'T08:00:00-03:00') + 86400000;
  return Date.parse(data + 'T23:59:00-03:00');
}
// Cortes dos dias de escala + todo domingo, dentro do intervalo (de, ate]
function slCortes(escalas, de, ate) {
  const porData = new Map();
  for (let t = de - 3 * 86400000; t <= ate + 86400000; t += 86400000) {
    const d = new Date(t - 3 * 3600000);
    if (d.getUTCDay() === 0) { const data = d.toISOString().slice(0, 10); porData.set(data, slCorte(data)); }
  }
  (escalas || []).forEach(e => { const c = slCorte(e.data, e.obs); if (c) porData.set(e.data, c); });
  return [...porData].map(([data, corte]) => ({ data, corte })).filter(c => c.corte > de && c.corte <= ate).sort((a, b) => a.corte - b.corte);
}
// ═══ SETLIST-SEGURA:FIM ═══

// ── Firestore pela internet (sem bibliotecas) ────────────────────────────────
function codificar(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(codificar) } };
  return { mapValue: { fields: campos(v) } };
}
function campos(o) { return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, codificar(v)])); }
function decodificar(v) {
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodificar);
  if ('mapValue' in v) return objeto(v.mapValue.fields);
  if ('timestampValue' in v) return v.timestampValue;
  return null;
}
function objeto(f) { return Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, decodificar(v)])); }

function criarBanco(fetchFn) {
  let token = null, entrando = null;
  const entrar = () => fetchFn(`https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${API_KEY}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) }).then(a => a.json()).then(j => j.idToken);
  async function pedir(url, opts = {}) {
    const enviar = () => fetchFn(url, { ...opts, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } });
    let r = await enviar();
    if (r.status === 401 || r.status === 403) { // regras pedindo login: entra como anônimo, igual ao app
      token = await (entrando ||= entrar());
      r = await enviar();
    }
    return r;
  }
  return {
    async ler(caminho) {
      const r = await pedir(`${DOCS}/${caminho}`);
      if (r.status === 404) return { existe: false, dados: {} };
      if (!r.ok) throw new Error(`ler ${caminho}: HTTP ${r.status}`);
      const j = await r.json();
      return { existe: true, dados: objeto(j.fields), updateTime: j.updateTime };
    },
    async escalasEntre(de, ate) {
      const filtro = (op, valor) => ({ fieldFilter: { field: { fieldPath: 'data' }, op, value: { stringValue: valor } } });
      const r = await pedir(`${DOCS}:runQuery`, { method: 'POST', body: JSON.stringify({ structuredQuery: {
        from: [{ collectionId: 'escalas' }],
        where: { compositeFilter: { op: 'AND', filters: [filtro('GREATER_THAN_OR_EQUAL', de), filtro('LESS_THAN_OR_EQUAL', ate)] } } } }) });
      if (!r.ok) throw new Error(`escalas: HTTP ${r.status}`);
      return (await r.json()).filter(x => x.document).map(x => objeto(x.document.fields));
    },
    // tudo ou nada; false = alguém gravou no meio (ler de novo)
    async gravar(writes) {
      const r = await pedir(`${DOCS}:commit`, { method: 'POST', body: JSON.stringify({ writes }) });
      if (r.ok) return true;
      if ([400, 409, 412].includes(r.status)) return false;
      throw new Error(`gravar: HTTP ${r.status}`);
    }
  };
}
const escrever = (caminho, dados, condicao) => ({ update: { name: nomeDoc(caminho), fields: campos(dados) }, ...(condicao ? { currentDocument: condicao } : {}) });
const condicaoDe = doc => doc.existe ? { updateTime: doc.updateTime } : { exists: false };

// Tom que a equipe tocou (1º acorde da cifra + transposição), para o histórico
function tomDaMusica(m) {
  const notas = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], bemol = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  const acorde = /^[A-G][#b]?(m|maj|min|dim|aug|sus|add|M|\d|\(|\)|\+|-|#|b|°|º)*(\/[A-G][#b]?)?$/;
  for (const linha of String(m.content || '').split('\n')) {
    const p = linha.trim().split(/\s+/).filter(Boolean);
    if (!p.length || !p.every(x => acorde.test(x))) continue;
    const [, raiz, sufixo] = p[0].split('/')[0].match(/^([A-G][#b]?)(.*)$/);
    const i = notas.indexOf(bemol[raiz] || raiz);
    return i < 0 ? p[0] : notas[((i + (m.tp || 0)) % 12 + 12) % 12] + sufixo;
  }
  return '-';
}
const diaBrasil = ms => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);

async function executar({ fetchFn = fetch, agora = Date.now() } = {}) {
  const banco = criarBanco(fetchFn);
  for (let tentativa = 0; tentativa < 4; tentativa++) {
    const [lista, estado] = await Promise.all([banco.ler('salas/setlist_musico'), banco.ler('salas/reset_setlist')]);
    if (!estado.existe) { // primeira vez: só começa a contar, não zera nada
      if (await banco.gravar([escrever('salas/reset_setlist', { ultimoCorte: agora, instaladoEm: agora }, { exists: false })])) return { acao: 'instalado' };
      continue;
    }
    const conteudo = lista.dados.setlistContent || '';
    const musicas = slLer(conteudo);
    const marcas = lista.dados.marcas || {};
    const desde = Math.max(estado.dados.ultimoCorte || agora, agora - 3 * DIA);
    const vencidos = slCortes(await banco.escalasEntre(diaBrasil(desde - 2 * DIA), diaBrasil(agora)), desde, agora);

    if (!vencidos.length) {
      // anota quando cada música entrou (versões antigas do app não anotam)
      const novas = slMarcar(marcas, conteudo, agora);
      if (!lista.existe || Object.keys(novas).sort().join('\n') === Object.keys(marcas).sort().join('\n')) return { acao: 'nada' };
      const w = escrever('salas/setlist_musico', { marcas: novas }, { updateTime: lista.updateTime });
      w.updateMask = { fieldPaths: ['marcas'] };
      if (await banco.gravar([w])) return { acao: 'anotou' };
      continue;
    }

    const alvo = vencidos[vencidos.length - 1];
    // Na virada o corte é de manhã: o que entrou já no dia seguinte é do próximo culto e fica
    const limite = Math.min(alvo.corte, Date.parse(alvo.data + 'T23:59:00-03:00'));
    // Lista mexida depois do horário: só sai o que comprovadamente já estava nela
    const mexidaDepois = Date.parse(lista.updateTime || 0) > limite;
    const saem = musicas.filter(m => !mexidaDepois || (marcas[m.id] && marcas[m.id] <= limite));
    const ficam = musicas.filter(m => !saem.includes(m));
    const writes = [];
    if (saem.length) {
      const hist = await banco.ler(`historico_setlists/${alvo.data}`);
      const tocadas = hist.dados.musicas || [];
      saem.forEach(m => {
        if (!tocadas.some(x => slId(x.title || x.titulo) === slId(m.titulo))) tocadas.push({ title: m.titulo, artist: m.artist, key: tomDaMusica(m), verified: m.verified });
      });
      writes.push(escrever(`historico_setlists/${alvo.data}`, {
        data: alvo.data,
        dataFormatada: new Date(alvo.data + 'T12:00:00Z').toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }),
        musicas: tocadas, total: tocadas.length, timestamp: agora
      }, condicaoDe(hist)));
      const final = slEscrever(ficam.map(m => m.bruto));
      const novasMarcas = Object.fromEntries(ficam.filter(m => marcas[m.id]).map(m => [m.id, marcas[m.id]]));
      writes.push(escrever('salas/setlist_musico', { setlistContent: final, autor: 'reset-automatico', ts: agora, marcas: novasMarcas }, condicaoDe(lista)));
      writes.push(escrever('salas/setlist_sync', { setlistContent: final, autor: 'reset-automatico', ts: agora }));
      writes.push(escrever('salas/adm_update', { tipo: 'setlist', setlistContent: final, updatedAt: agora, ts: agora, savedBy: 'auto' }));
    }
    writes.push(escrever('salas/reset_setlist', { ultimoCorte: alvo.corte, ultimaData: alvo.data, zeradas: saem.length, mantidas: ficam.length, rodouEm: agora }, condicaoDe(estado)));
    if (await banco.gravar(writes)) return { acao: 'zerou', data: alvo.data, zeradas: saem.length, mantidas: ficam.length };
  }
  throw new Error('não consegui gravar depois de 4 tentativas');
}

exports.executar = executar;
