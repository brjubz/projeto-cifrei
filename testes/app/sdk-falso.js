// Imitação do SDK "compat" do Firebase (o que o app usa em produção), ligada ao banco falso
// de testes/app/servidor.mjs. Reproduz o que importa para sincronização: eco local imediato,
// avisos em tempo real, transação com conflito, recusa de undefined e o comportamento sem rede.
(() => {
  if (window.firebase) return;
  const CLIENTE = Math.random().toString(36).slice(2, 10);
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const quem = () => window.__aparelho || 'anonimo';

  function validar(v, emLista, caminho) {
    if (v === undefined) throw new Error(`Function DocumentReference.set() called with invalid data. Unsupported field value: undefined (${caminho})`);
    if (typeof v === 'function') throw new Error(`Unsupported field value: a function (${caminho})`);
    if (Array.isArray(v)) {
      if (emLista) throw new Error(`Nested arrays are not supported (${caminho})`);
      v.forEach((x, i) => validar(x, true, `${caminho}[${i}]`));
    } else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => validar(x, false, `${caminho}.${k}`));
  }

  async function chamar(rota, corpo) {
    const r = await fetch('/_db/' + rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ c: CLIENTE, u: quem(), ...corpo }) });
    if (!r.ok) throw new Error('banco falso: ' + r.status);
    return r.json();
  }
  const semRede = () => !navigator.onLine;
  const esperarRede = () => semRede() ? new Promise(ok => window.addEventListener('online', ok, { once: true })) : Promise.resolve();

  const cache = new Map();           // caminho do documento → dados
  const ouvintes = new Map();        // id → { ref, ok, erro, ultimo, docs }
  let proximo = 0, canal = null;

  const fotoDoc = (caminho, dados, meta = {}) => ({
    id: caminho.split('/').pop(), ref: new DocRef(caminho),
    exists: dados !== undefined && dados !== null,
    data: () => dados === null ? undefined : clone(dados),
    metadata: { fromCache: false, hasPendingWrites: false, ...meta }
  });
  class FotoLista {
    constructor(docs, mudancas, meta = {}) { this._docs = docs; this._mud = mudancas; this.metadata = { fromCache: false, hasPendingWrites: false, ...meta }; }
    get docs() { return this._docs.map(d => fotoDoc(d.path, d.data, this.metadata)); }
    get size() { return this._docs.length; }
    get empty() { return !this._docs.length; }
    forEach(f) { this.docs.forEach(f); }
    docChanges() { return this._mud.map(m => ({ type: m.type, doc: fotoDoc(m.path, m.data) })); }
  }

  function entregar(o, carga, meta) {
    const texto = JSON.stringify(carga.docs !== undefined ? carga.docs : carga.doc);
    if (texto === o.ultimo) return;           // o mesmo dado não é avisado duas vezes
    o.ultimo = texto;
    try {
      if (o.ref.tipo === 'doc') o.ok(fotoDoc(o.ref.caminho, carga.doc, meta));
      else {
        const antes = new Map((o.docs || []).map(d => [d.path, JSON.stringify(d.data)]));
        const mud = carga.docs.filter(d => antes.get(d.path) !== JSON.stringify(d.data)).map(d => ({ type: antes.has(d.path) ? 'modified' : 'added', path: d.path, data: d.data }));
        antes.forEach((_, p) => { if (!carga.docs.some(d => d.path === p)) mud.push({ type: 'removed', path: p, data: null }); });
        o.docs = carga.docs;
        o.ok(new FotoLista(carga.docs, mud, meta));
      }
    } catch (e) { console.error('erro dentro do onSnapshot de ' + o.ref.caminho, e); window.__errosDeOuvinte = (window.__errosDeOuvinte || []).concat(o.ref.caminho + ': ' + e.message); }
  }

  function abrirCanal() {
    if (canal || semRede()) return;
    canal = new EventSource('/_db/eventos?c=' + CLIENTE);
    canal.onmessage = m => {
      const d = JSON.parse(m.data);
      const o = ouvintes.get(d.id);
      if (!o) return;
      if (d.doc !== undefined) cache.set(o.ref.caminho, d.doc);
      if (d.docs) d.docs.forEach(x => cache.set(x.path, x.data));
      entregar(o, d);
    };
    canal.onopen = () => ouvintes.forEach((o, id) => chamar('escutar', { id, ref: o.ref.descricao() }).catch(() => {}));
  }
  window.addEventListener('offline', () => { canal?.close(); canal = null; });
  window.addEventListener('online', abrirCanal);
  window.addEventListener('pagehide', () => canal?.close());

  // eco local de uma gravação minha, como o SDK de verdade faz antes de o servidor confirmar
  function eco(caminho, dados) {
    if (dados === null) cache.delete(caminho); else cache.set(caminho, dados);
    const colecao = caminho.split('/').slice(0, -1).join('/');
    ouvintes.forEach(o => {
      const meta = { hasPendingWrites: true };
      if (o.ref.tipo === 'doc' && o.ref.caminho === caminho) entregar(o, { doc: dados }, meta);
      if (o.ref.tipo === 'col' && o.ref.caminho === colecao && o.docs) {
        const outros = o.docs.filter(d => d.path !== caminho);
        const passa = dados !== null && o.ref.filtros.every(([c, op, v]) => op === '>' ? dados[c] > v : op === '==' ? dados[c] === v : true);
        entregar(o, { docs: passa ? [...outros, { path: caminho, data: dados }].sort((a, b) => a.path.localeCompare(b.path)) : outros }, meta);
      }
    });
  }
  const mesclar = (a, b) => {
    if (!a || typeof a !== 'object' || Array.isArray(b) || !b || typeof b !== 'object') return b;
    const r = { ...a };
    for (const [k, v] of Object.entries(b)) r[k] = v && typeof v === 'object' && !Array.isArray(v) ? mesclar(a[k], v) : v;
    return r;
  };

  class Consulta {
    constructor(caminho, filtros = []) { this.tipo = 'col'; this.caminho = caminho; this.filtros = filtros; }
    descricao() { return { tipo: this.tipo, caminho: this.caminho, filtros: this.filtros }; }
    where(c, op, v) { return new Consulta(this.caminho, [...this.filtros, [c, op, v]]); }
    orderBy() { return this; }
    limit() { return this; }
    async get() {
      if (semRede()) throw new Error('Failed to get documents because the client is offline.');
      const r = await chamar('ler', { ref: this.descricao() });
      r.docs.forEach(d => cache.set(d.path, d.data));
      return new FotoLista(r.docs, []);
    }
    onSnapshot(ok, erro) { return ouvir(this, ok, erro); }
  }
  class ColRef extends Consulta {
    get id() { return this.caminho.split('/').pop(); }
    doc(id) { return new DocRef(this.caminho + '/' + (id || Math.random().toString(36).slice(2, 12))); }
    async add(d) { const r = this.doc(); await r.set(d); return r; }
  }
  class DocRef {
    constructor(caminho) { this.tipo = 'doc'; this.caminho = caminho; this.filtros = []; }
    get id() { return this.caminho.split('/').pop(); }
    get path() { return this.caminho; }
    descricao() { return { tipo: 'doc', caminho: this.caminho, filtros: [] }; }
    collection(n) { return new ColRef(this.caminho + '/' + n); }
    async get() {
      if (semRede()) {
        if (cache.has(this.caminho)) return fotoDoc(this.caminho, cache.get(this.caminho), { fromCache: true });
        throw new Error('Failed to get document because the client is offline.');
      }
      const r = await chamar('ler', { ref: this.descricao() });
      if (r.doc !== null) cache.set(this.caminho, r.doc);
      return fotoDoc(this.caminho, r.doc);
    }
    async set(dados, opcoes) {
      validar(dados, false, this.caminho);
      const d = clone(dados), merge = !!(opcoes && opcoes.merge);
      eco(this.caminho, merge && cache.has(this.caminho) ? mesclar(cache.get(this.caminho), d) : d);
      await esperarRede();
      await chamar('gravar', { caminho: this.caminho, dados: d, merge });
    }
    async update(d) { return this.set(d, { merge: true }); }
    async delete() {
      eco(this.caminho, null);
      await esperarRede();
      await chamar('apagar', { caminho: this.caminho });
    }
    onSnapshot(ok, erro) { return ouvir(this, ok, erro); }
  }

  function ouvir(ref, ok, erro) {
    const id = CLIENTE + ':' + (++proximo);
    ouvintes.set(id, { ref, ok, erro });
    abrirCanal();
    if (canal && canal.readyState === 1) chamar('escutar', { id, ref: ref.descricao() }).catch(e => erro && erro(e));
    return () => { ouvintes.delete(id); chamar('parar', { id }).catch(() => {}); };
  }

  const banco = {
    collection: n => new ColRef(n),
    doc: p => new DocRef(p),
    async runTransaction(fn) {
      for (let i = 0; i < 5; i++) {
        if (semRede()) throw new Error('Failed to get document because the client is offline.');
        const lidos = [], gravar = [];
        const tx = {
          get: async ref => { const r = await chamar('ler', { ref: ref.descricao() }); lidos.push({ caminho: ref.caminho, versao: r.versao }); return fotoDoc(ref.caminho, r.doc); },
          set: (ref, d, o) => { validar(d, false, ref.caminho); gravar.push({ caminho: ref.caminho, dados: clone(d), merge: !!(o && o.merge) }); return tx; },
          update: (ref, d) => tx.set(ref, d, { merge: true }),
          delete: ref => { gravar.push({ caminho: ref.caminho, apagar: true }); return tx; }
        };
        const saida = await fn(tx);
        const r = await chamar('transacao', { lidos, gravar });
        if (r.ok) return saida;
      }
      throw new Error('Transaction failed: too much contention');
    }
  };

  const usuario = { uid: 'uid_' + (window.__aparelho || CLIENTE) };
  const auth = { currentUser: null, signInAnonymously: async () => { auth.currentUser = usuario; return { user: usuario }; }, onAuthStateChanged: f => { setTimeout(() => f(auth.currentUser), 0); return () => {}; } };
  const apps = [];
  window.firebase = {
    apps,
    initializeApp: c => { const a = { options: c }; apps.push(a); return a; },
    auth: () => auth,
    firestore: () => banco
  };
})();
