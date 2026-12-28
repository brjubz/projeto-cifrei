// Tela "Importar música": entrada → revisão/editor → gravação.
// Usa as funções que o painel já tem (banco, lista da semana, avisos).
(function () {
  'use strict';
  const N = window.CifreiCifra, F = window.CifreiArquivos;
  const raiz = document.getElementById('importador');
  if (!raiz || !N) return;

  const LIMITE_REVISAR = 0.7;
  const copia = o => JSON.parse(JSON.stringify(o));
  const h = s => esc(s ?? '');
  const aviso = (msg, tipo, ms) => showToast(h(msg), tipo, ms);
  const igualTitulo = (a, b) => String(a).toLowerCase().trim() === String(b).toLowerCase().trim();
  const achar = titulo => titulo ? ADM.banco.find(s => igualTitulo(s.title, titulo)) : null;
  const umaLinha = s => String(s || '').replace(/[\r\n]+/g, ' ').replace(/--END--|\[\/?LETRA\]/g, '').trim();
  const soLink = s => { const l = String(s || '').trim(); return /^https?:\/\/[^\s\]\[]+$/i.test(l) ? l : ''; };

  let T = null;       // música aberta no editor
  let foco = null;    // última linha tocada: { sec, linha, campo }
  let ocupado = false;

  const css = document.createElement('style');
  css.textContent = `
  #importador .imp-grade{display:grid;gap:10px;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))}
  #importador .imp-barra{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
  #importador textarea.imp-entrada{width:100%;min-height:150px;box-sizing:border-box}
  #importador .imp-solta{outline:2px dashed var(--green);outline-offset:4px}
  #importador .imp-revisar{border-color:var(--yellow)!important}
  #importador .imp-nota{font-size:11.5px;color:var(--muted);margin:4px 0 0}
  #importador .imp-atencao{color:var(--yellow);font-weight:700}
  #importador .imp-caixa{border:1px solid var(--border);border-radius:12px;padding:10px 12px;margin:12px 0;font-size:12.5px}
  #importador .imp-caixa.alerta{border-color:var(--yellow);background:var(--ydim)}
  #importador .imp-caixa button.imp-ir{background:none;border:0;padding:2px 0;color:inherit;text-align:left;text-decoration:underline;cursor:pointer;font:inherit}
  #importador .imp-secao{border:1px solid var(--border);border-radius:12px;background:var(--bg2);padding:10px;margin-bottom:10px}
  #importador .imp-secao select,#importador .imp-secao input.imp-rotulo{max-width:150px}
  #importador .imp-ico{min-width:34px;height:34px;border:1px solid var(--border);border-radius:9px;background:var(--bg3);color:var(--text);cursor:pointer;font-size:14px}
  #importador .imp-ico:hover{border-color:var(--green)}
  #importador .imp-linhas{overflow-x:auto;margin-top:8px;padding-bottom:2px}
  #importador .imp-linha{display:flex;flex-direction:column;margin-bottom:6px;width:max-content;min-width:100%}
  #importador .imp-mono{font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:14px;line-height:1.3;letter-spacing:0;white-space:pre;
    border:1px solid transparent;border-radius:6px;background:transparent;color:var(--text);padding:3px 8px;box-sizing:content-box;width:var(--col);min-width:calc(100% - 18px)}
  #importador .imp-mono:focus{border-color:var(--green);outline:none;background:var(--bg3)}
  #importador .imp-ac{color:var(--green);font-weight:700}
  #importador .imp-linha.duvida .imp-ac{border-color:var(--yellow);color:var(--yellow)}
  #importador pre.imp-ver{font-family:var(--font-mono,ui-monospace,Consolas,monospace);font-size:12.5px;white-space:pre;overflow:auto;max-height:320px;margin:8px 0 0}
  #importador details{margin:10px 0}#importador summary{cursor:pointer;font-weight:700;font-size:13px}
  #importador .imp-fim{position:sticky;bottom:0;background:var(--bg);padding:10px 0;border-top:1px solid var(--border);margin-top:12px;z-index:5}
  @media (max-width:768px){#importador .imp-fim{bottom:calc(78px + env(safe-area-inset-bottom,0px))}}
  `;
  document.head.appendChild(css);

  // ── Entrada ───────────────────────────────────────────────────────────────
  function telaEntrada() {
    T = null; foco = null;
    raiz.innerHTML = `
    <div class="card" style="margin-bottom:16px;" id="imp-area">
      <div class="card-title">Importar música</div>
      <div class="card-sub" style="margin-bottom:10px;">Cole a música que você tem autorização para usar, ou solte um arquivo (TXT, DOCX, PDF, JSON). Título, tom, seções e acordes são separados sozinhos.</div>
      <textarea class="textarea imp-entrada" id="imp-texto" aria-label="Conteúdo da música" placeholder="Cole aqui: título, artista e cifra"></textarea>
      <div class="imp-barra" style="margin-top:10px;">
        <button class="btn btn-primary btn-sm" id="imp-ir">Importar</button>
        <button class="btn btn-secondary btn-sm" id="imp-escolher">Escolher arquivo</button>
        <input type="file" id="imp-arquivo" accept=".txt,.docx,.pdf,.json,text/plain" hidden>
        <input class="form-input" id="imp-banco" list="imp-lista" placeholder="Abrir música do banco…" aria-label="Abrir música do banco" style="flex:1;min-width:180px;">
        <datalist id="imp-lista"></datalist>
      </div>
      <p class="imp-nota" id="imp-estado" role="status"></p>
    </div>`;
    const texto = document.getElementById('imp-texto'), area = document.getElementById('imp-area');
    document.getElementById('imp-ir').onclick = () => importarTexto(texto.value);
    texto.addEventListener('paste', () => { const vazia = !texto.value.trim(); setTimeout(() => { if (vazia && texto.value.trim().split('\n').length > 2) importarTexto(texto.value); }, 0); });
    const arq = document.getElementById('imp-arquivo');
    document.getElementById('imp-escolher').onclick = () => arq.click();
    arq.onchange = () => arq.files[0] && importarArquivo(arq.files[0]);
    area.addEventListener('dragover', e => { e.preventDefault(); area.classList.add('imp-solta'); });
    area.addEventListener('dragleave', () => area.classList.remove('imp-solta'));
    area.addEventListener('drop', e => {
      e.preventDefault(); area.classList.remove('imp-solta');
      if (e.dataTransfer.files[0]) importarArquivo(e.dataTransfer.files[0]);
      else if (e.dataTransfer.getData('text')) importarTexto(e.dataTransfer.getData('text'));
    });
    const banco = document.getElementById('imp-banco');
    banco.addEventListener('focus', async () => {
      if (!ADM.bancoCarregado) await carregarBanco();
      document.getElementById('imp-lista').innerHTML = ADM.banco.map(s => `<option value="${h(s.title)}">`).join('');
    });
    banco.addEventListener('change', () => { if (achar(banco.value)) abrir(banco.value); });
  }
  const estado = msg => { const e = document.getElementById('imp-estado'); if (e) e.textContent = msg; };

  async function importarArquivo(arquivo) {
    estado('Processando…');
    try {
      const { texto, tipo } = await F.ler(arquivo);
      if (tipo === 'json') importarJSON(texto); else importarTexto(texto);
    } catch (e) { estado(e.message); aviso(e.message, 'error', 6000); }
  }
  function importarJSON(texto) {
    const r = N.deJSON(texto);
    if (r.erro) { estado(r.erro); return aviso(r.erro, 'error', 6000); }
    abrirEditor(r, {});
  }
  function importarTexto(texto) {
    if (/^\s*\{[\s\S]*"formato"\s*:\s*"cifrei\//.test(texto)) return importarJSON(texto);
    estado('Processando…');
    const r = N.interpretar(texto);
    if (r.erro) { estado(r.erro); return aviso(r.erro, 'error', 6000); }
    abrirEditor(r, {});
  }

  function abrirEditor(r, extra) {
    T = { musica: r.musica, avisos: r.avisos || [], ignorados: r.ignorados || [], ajustes: r.ajustes || [],
      alvo: null, textoOriginal: null, mexeuCifra: false, passos: 0, antes: null, linkYT: '', linkSP: '', ...extra };
    foco = null;
    telaEditor();
  }

  // ── Abrir o que já está salvo ─────────────────────────────────────────────
  const idDoc = titulo => 'cifra_' + N.idDe(titulo);
  async function abrir(titulo) {
    if (!ADM.bancoCarregado) await carregarBanco();
    const s = achar(titulo);
    if (!s) return aviso('Música não encontrada no banco', 'error');
    estado('Abrindo…');
    const conteudo = s.content === '(cifra pendente)' ? '' : (s.content || '');
    let r = null;
    try {
      const snap = await window._fbGetDoc(window._fbDoc(fbDb, 'salas', idDoc(s.title)));
      const v = snap.exists() ? [...(snap.data().versoes || [])].reverse().find(x => igualTitulo(x.titulo, s.title)) : null;
      const j = v ? N.deJSON(v.musica) : null;
      // só vale a estrutura salva se o banco não foi mudado em outro lugar depois
      if (j && !j.erro && N.paraTexto(j.musica).cifra.trim() === conteudo.trim()) r = j;
    } catch (e) { /* sem a cópia estruturada, lê o texto do banco */ }
    if (!r) {
      r = conteudo ? N.interpretar(conteudo, { integral: true }) : null;
      if (!r || r.erro) r = { musica: musicaVazia(), avisos: [] };
    }
    const m = r.musica;
    m.titulo = s.title; m.artista = s.artist || '';
    m.confianca = { ...m.confianca, titulo: 1, artista: 1, secoes: 1 };
    if (s.letra) m.letra = s.letra; else if (conteudo) m.letra = ''; else delete m.letra;
    abrirEditor(r, { alvo: s.title, textoOriginal: conteudo || null, linkYT: s.linkYT || '', linkSP: s.linkSP || '' });
  }
  const musicaVazia = () => ({ formato: 'cifrei/1', titulo: '', artista: '', tom: '', capo: 0, andamento: null, observacoes: '', integral: false,
    secoes: [{ id: 's1', tipo: 'verso', rotulo: 'Verso', confianca: 1, linhas: [{ texto: '', acordes: [] }] }], ordem: [{ secao: 's1', vezes: 1 }],
    confianca: { titulo: 1, artista: 1, tom: 1, secoes: 1, acordes: 1 } });

  // ── Editor ────────────────────────────────────────────────────────────────
  const letraDerivada = () => N.paraTexto(T.musica).letra;
  const letraAtual = () => typeof T.musica.letra === 'string' ? T.musica.letra : letraDerivada();
  const textoDaLinha = l => N.linhaAcordes(l.acordes, l.molde);
  const secaoDe = id => T.musica.secoes.find(s => s.id === id);
  const pendentes = () => T.musica.secoes.reduce((n, s) => n + s.linhas.filter(l => l.duvida).length, 0);

  function campo(rotulo, id, valor, conf, extra) {
    const revisar = conf !== undefined && conf < LIMITE_REVISAR;
    return `<label class="form-label" style="display:block;">${rotulo}
      <input class="form-input${revisar ? ' imp-revisar' : ''}" id="imp-${id}" data-meta="${id}" value="${h(valor)}" ${extra || ''} style="width:100%;margin-top:4px;">
      ${revisar ? `<span class="imp-nota imp-atencao">Revisão necessária (${Math.round(conf * 100)}%)</span>` : ''}</label>`;
  }

  function cartaoSecao(item, i, repetida) {
    const s = secaoDe(item.secao);
    const col = Math.max(24, ...s.linhas.map(l => l.tab !== undefined ? l.tab.length : Math.max(textoDaLinha(l).length, (l.texto || '').length))) + 4;
    const tipos = Object.entries(N.NOME_SECAO).map(([k, v]) => `<option value="${k}"${k === s.tipo ? ' selected' : ''}>${v}</option>`).join('');
    const botoes = `<button class="imp-ico" data-acao="sobe" title="Subir seção" aria-label="Subir seção">↑</button>
      <button class="imp-ico" data-acao="desce" title="Descer seção" aria-label="Descer seção">↓</button>
      <button class="imp-ico" data-acao="duplica" title="Duplicar seção" aria-label="Duplicar seção">⧉</button>
      <button class="imp-ico" data-acao="apaga" title="Excluir seção" aria-label="Excluir seção">🗑</button>`;
    const vezes = `<label class="imp-nota">repete <input class="form-input" type="number" min="1" max="9" value="${item.vezes}" data-vezes style="width:60px;">×</label>`;
    if (repetida) return `<div class="imp-secao" data-i="${i}" data-sec="${s.id}"><div class="imp-barra"><strong>↻ ${h(s.rotulo)}</strong><span class="imp-nota">repetição</span>${vezes}<span style="flex:1"></span>${botoes}</div></div>`;
    const linhas = s.linhas.map((l, n) => l.tab !== undefined
      ? `<div class="imp-linha" data-l="${n}"><input class="imp-mono" data-campo="tab" value="${h(l.tab)}" aria-label="Tablatura" spellcheck="false"></div>`
      : `<div class="imp-linha${l.duvida ? ' duvida' : ''}" data-l="${n}">
          <input class="imp-mono imp-ac" data-campo="acordes" value="${h(textoDaLinha(l))}" aria-label="Acordes da linha ${n + 1}" placeholder="acordes" spellcheck="false" autocomplete="off" autocapitalize="off">
          <input class="imp-mono" data-campo="texto" value="${h(l.texto)}" aria-label="Letra da linha ${n + 1}" placeholder="letra" spellcheck="false">
        </div>`).join('');
    return `<div class="imp-secao" data-i="${i}" data-sec="${s.id}">
      <div class="imp-barra"><select class="form-input" data-tipo aria-label="Tipo da seção">${tipos}</select>
        <input class="form-input imp-rotulo" data-rotulo value="${h(s.rotulo)}" aria-label="Nome da seção">${vezes}<span style="flex:1"></span>${botoes}</div>
      ${s.confianca < LIMITE_REVISAR ? '<p class="imp-nota imp-atencao">Revisão necessária: seção identificada por suposição.</p>' : ''}
      <div class="imp-linhas" style="--col:${col}ch">${linhas}</div>
      <div class="imp-barra" style="margin-top:6px;">
        <button class="imp-ico" data-acao="esq" title="Mover acorde para a esquerda" aria-label="Mover acorde para a esquerda">◀</button>
        <button class="imp-ico" data-acao="dir" title="Mover acorde para a direita" aria-label="Mover acorde para a direita">▶</button>
        <button class="imp-ico" data-acao="nova-linha" title="Nova linha abaixo">+ linha</button>
        <button class="imp-ico" data-acao="tira-linha" title="Apagar a linha">✕ linha</button>
      </div></div>`;
  }

  function telaEditor() {
    const m = T.musica, c = m.confianca, rolagem = window.scrollY;
    const vistas = new Set();
    const secoes = m.ordem.map((item, i) => { const rep = vistas.has(item.secao); vistas.add(item.secao); return cartaoSecao(item, i, rep); }).join('');
    const pct = v => Math.round(v * 100) + '%';
    const abertos = [...raiz.querySelectorAll('details[open]')].map(d => d.dataset.d);
    const det = k => `data-d="${k}"${abertos.includes(k) ? ' open' : ''}`;
    raiz.innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <div class="imp-barra"><div class="card-title" style="margin:0;">${T.alvo ? 'Editando do banco' : 'Música identificada'}</div><span style="flex:1"></span>
        <button class="btn btn-ghost btn-sm" data-acao="fechar">Fechar</button></div>
      <p class="imp-nota">Confiança: tom ${pct(c.tom)} · seções ${pct(c.secoes)} · acordes ${pct(c.acordes)}</p>
      <div class="imp-grade" style="margin:10px 0;">
        ${campo('Título', 'titulo', m.titulo, c.titulo)}
        ${campo('Artista', 'artista', m.artista, c.artista)}
        ${campo('Tom', 'tom', m.tom, m.tom ? c.tom : 0)}
        ${campo('Capo (casa)', 'capo', m.capo || '', undefined, 'type="number" min="0" max="12"')}
        ${campo('Andamento (BPM)', 'andamento', m.andamento || '', undefined, 'type="number" min="30" max="300"')}
      </div>
      <div class="imp-barra">
        <button class="btn btn-secondary btn-sm" data-acao="tp-menos">Transpor −½ tom</button>
        <button class="btn btn-secondary btn-sm" data-acao="tp-mais">Transpor +½ tom</button>
        <span class="imp-nota" id="imp-tp">${T.passos ? `Transposto ${T.passos > 0 ? '+' : ''}${T.passos}` : ''}</span>
      </div>
      <p class="imp-nota">Corrigir o campo Tom não muda os acordes. Para mudar o tom, use Transpor.</p>

      ${T.avisos.length && pendentes() ? `<div class="imp-caixa alerta"><strong>Não consegui interpretar ${pendentes()} trecho(s).</strong> Eles estão em amarelo abaixo.
        ${T.avisos.map(a => `<div><button class="imp-ir" data-acao="ir" data-texto="${h(a.texto)}">${h(a.motivo)}</button></div>`).join('')}</div>` : ''}
      ${T.ajustes.length ? `<div class="imp-caixa">Para o app reconhecer, estes acordes serão gravados assim: ${T.ajustes.map(h).join(', ')}.</div>` : ''}
      ${T.ignorados.length ? `<details class="imp-caixa" ${det('fora')}><summary>${T.ignorados.length} linha(s) deixada(s) de fora</summary>
        ${T.ignorados.map((t, i) => `<div class="imp-barra"><button class="imp-ico" data-acao="recupera" data-n="${i}" title="Colocar de volta" aria-label="Colocar de volta">+</button><span>${h(t)}</span></div>`).join('')}</details>` : ''}

      <div style="margin-top:12px;">${secoes}</div>
      <button class="btn btn-secondary btn-sm" data-acao="nova-secao">+ Nova seção</button>

      <details ${det('links')}><summary>Links e observações</summary>
        <div class="imp-grade" style="margin-top:8px;">
          ${campo('YouTube', 'linkYT', T.linkYT, undefined, 'type="url" placeholder="https://"')}
          ${campo('Spotify', 'linkSP', T.linkSP, undefined, 'type="url" placeholder="https://"')}
          ${campo('Observações da equipe', 'observacoes', m.observacoes)}
        </div></details>
      <details ${det('letra')}><summary>Letra do vocal</summary>
        <p class="imp-nota">${typeof m.letra === 'string' ? 'Texto próprio. Vale o que está aqui.' : 'Preenchida a partir da cifra.'}</p>
        <textarea class="textarea" id="imp-letra" rows="8" style="width:100%;box-sizing:border-box;" aria-label="Letra do vocal">${h(letraAtual())}</textarea>
        <button class="btn btn-ghost btn-sm" data-acao="refaz-letra">Refazer a partir da cifra</button></details>
      <details ${det('ver')}><summary>Como vai aparecer no app</summary><pre class="imp-ver" id="imp-previa">${h(N.paraTexto(m).cifra)}</pre></details>
      <details ${det('json')}><summary>Estrutura (JSON)</summary>
        <button class="btn btn-ghost btn-sm" data-acao="copia-json">Copiar JSON</button>
        <pre class="imp-ver" id="imp-json">${h(JSON.stringify(m, null, 1))}</pre></details>

      <div id="imp-duplicada"></div>
      <div class="imp-barra imp-fim">
        <button class="btn btn-primary btn-sm" data-acao="salvar">Salvar no banco</button>
        <button class="btn btn-secondary btn-sm" data-acao="salvar-lista">Salvar e pôr na lista da semana</button>
        <span class="imp-nota" id="imp-estado" role="status"></span>
      </div>
    </div>`;
    window.scrollTo(0, rolagem);
  }

  // edição de conteúdo encerra a transposição em curso
  function editou(cifra) {
    T.passos = 0; T.antes = null;
    if (cifra) T.mexeuCifra = true;
    const tp = document.getElementById('imp-tp'); if (tp) tp.textContent = '';
    const p = document.getElementById('imp-previa'); if (p) p.textContent = N.paraTexto(T.musica).cifra;
    const l = document.getElementById('imp-letra'); if (l && typeof T.musica.letra !== 'string' && document.activeElement !== l) l.value = letraDerivada();
    const j = document.getElementById('imp-json'); if (j) j.textContent = JSON.stringify(T.musica, null, 1);
  }
  function transpor(d) {
    if (!T.passos) T.antes = copia(T.musica);
    T.passos = (T.passos + d) % 12;
    T.musica = N.transpor(T.antes, T.passos);
    T.mexeuCifra = true;
    telaEditor();
  }

  function mudarLinha(linha, valor) {
    const r = N.lerLinhaAcordes(valor), limpo = valor.replace(/\s+$/, '');
    linha.acordes = r.acordes;
    delete linha.molde; delete linha.duvida;
    if (r.estranhos.length) { linha.duvida = true; linha.molde = limpo; }
    else { const nova = N.montarLinha('', limpo, r.acordes); if (nova.molde !== undefined) linha.molde = nova.molde; }
    return r.estranhos;
  }

  // Move o acorde mais perto do cursor uma coluna
  function moverAcorde(cartao, sentido) {
    if (!foco || foco.sec !== cartao.dataset.sec) return aviso('Toque na linha do acorde primeiro', 'info');
    const linha = secaoDe(foco.sec).linhas[foco.linha];
    const entrada = cartao.querySelector(`.imp-linha[data-l="${foco.linha}"] [data-campo="acordes"]`);
    if (!entrada) return;
    let v = entrada.value;
    const cursor = foco.cursor ?? 0;
    const pedacos = [...v.matchAll(/\S+/g)];
    if (!pedacos.length) return;
    const dist = p => cursor < p.index ? p.index - cursor : Math.max(0, cursor - (p.index + p[0].length));
    const alvo = pedacos.reduce((a, b) => dist(b) < dist(a) ? b : a);
    const ini = alvo.index, fim = ini + alvo[0].length;
    if (sentido < 0) {
      if (ini === 0 || (ini > 1 && v[ini - 2] !== ' ')) return;
      v = v.slice(0, ini - 1) + alvo[0] + ' ' + v.slice(fim);
    } else {
      const depois = v.slice(fim);
      if (depois && depois.startsWith(' ') && depois[1] !== ' ' && depois.trim()) return;
      v = v.slice(0, ini) + ' ' + alvo[0] + depois.slice(1);
    }
    entrada.value = v;
    mudarLinha(linha, v);
    foco.cursor = Math.max(0, cursor + sentido);
    editou(true);
    entrada.focus(); entrada.setSelectionRange(foco.cursor, foco.cursor);
  }

  const novoId = () => { let n = 1; while (secaoDe('s' + n)) n++; return 's' + n; };

  function acao(botao) {
    const nome = botao.dataset.acao, m = T && T.musica;
    const cartao = botao.closest('.imp-secao');
    const i = cartao ? Number(cartao.dataset.i) : -1, sec = cartao ? secaoDe(cartao.dataset.sec) : null;
    if (nome === 'fechar') { if (T.mexeuCifra && !confirm('Fechar sem salvar as mudanças?')) return; return telaEntrada(); }
    if (nome === 'tp-mais') return transpor(1);
    if (nome === 'tp-menos') return transpor(-1);
    if (nome === 'sobe' || nome === 'desce') {
      const j = i + (nome === 'sobe' ? -1 : 1);
      if (j < 0 || j >= m.ordem.length) return;
      [m.ordem[i], m.ordem[j]] = [m.ordem[j], m.ordem[i]];
    } else if (nome === 'duplica') {
      const nova = { ...copia(sec), id: novoId() };
      m.secoes.push(nova); m.ordem.splice(i + 1, 0, { secao: nova.id, vezes: 1 });
    } else if (nome === 'apaga') {
      if (!confirm(`Excluir a seção "${sec.rotulo}"?`)) return;
      m.ordem.splice(i, 1);
      if (!m.ordem.some(o => o.secao === sec.id)) m.secoes = m.secoes.filter(s => s.id !== sec.id);
    } else if (nome === 'nova-secao') {
      const id = novoId();
      m.secoes.push({ id, tipo: 'verso', rotulo: 'Verso', confianca: 1, linhas: [{ texto: '', acordes: [] }] });
      m.ordem.push({ secao: id, vezes: 1 });
    } else if (nome === 'nova-linha') {
      const n = foco && foco.sec === sec.id ? foco.linha + 1 : sec.linhas.length;
      sec.linhas.splice(n, 0, { texto: '', acordes: [] });
      foco = null;
    } else if (nome === 'tira-linha') {
      if (!foco || foco.sec !== sec.id) return aviso('Toque na linha que quer apagar', 'info');
      sec.linhas.splice(foco.linha, 1); foco = null;
    } else if (nome === 'esq' || nome === 'dir') {
      return moverAcorde(cartao, nome === 'esq' ? -1 : 1);
    } else if (nome === 'recupera') {
      const [linha] = T.ignorados.splice(Number(botao.dataset.n), 1);
      if (!m.secoes.length) { m.secoes.push({ id: 's1', tipo: 'verso', rotulo: 'Verso', confianca: 1, linhas: [] }); m.ordem.push({ secao: 's1', vezes: 1 }); }
      secaoDe(m.ordem[m.ordem.length - 1].secao).linhas.push({ texto: linha, acordes: [] });
    } else if (nome === 'refaz-letra') {
      delete m.letra;
    } else if (nome === 'ir') {
      const alvo = [...raiz.querySelectorAll('.imp-linha.duvida [data-campo="acordes"]')].find(e => e.value.trim() === botao.dataset.texto);
      if (alvo) { alvo.scrollIntoView({ block: 'center' }); alvo.focus(); }
      return;
    } else if (nome === 'copia-json') {
      return navigator.clipboard.writeText(JSON.stringify(m, null, 2)).then(() => aviso('JSON copiado'), () => aviso('Selecione o texto e copie', 'info'));
    } else if (nome === 'salvar' || nome === 'salvar-lista') {
      return salvar(nome === 'salvar-lista');
    } else if (nome === 'abrir-existente') {
      if (confirm('Descartar o que foi importado e abrir a música que já existe?')) abrir(botao.dataset.titulo);
      return;
    } else if (nome === 'substituir') {
      T.alvo = botao.dataset.titulo; T.musica.titulo = botao.dataset.titulo; T.textoOriginal = null;
      return salvar(T.querLista, true);
    } else if (nome === 'nova-versao') {
      const base = m.titulo.replace(/\s*\(vers[aã]o \d+\)\s*$/i, '');
      let n = 2; while (achar(`${base} (versão ${n})`)) n++;
      T.alvo = null; m.titulo = `${base} (versão ${n})`; T.textoOriginal = null;
      return salvar(T.querLista, true);
    } else if (nome === 'cancela-duplicada') {
      document.getElementById('imp-duplicada').innerHTML = '';
      return;
    } else if (nome === 'outra') {
      return telaEntrada();
    } else if (nome === 'reabrir') {
      return abrir(botao.dataset.titulo);
    } else if (nome === 'lista') {
      return porNaLista(botao.dataset.titulo).then(msg => aviso(msg, 'success', 6000), e => aviso('Não consegui pôr na lista: ' + e.message, 'error', 6000));
    } else return;
    editou(nome !== 'refaz-letra');
    telaEditor();
  }

  raiz.addEventListener('click', e => { const b = e.target.closest('[data-acao]'); if (b && !ocupado) acao(b); });
  raiz.addEventListener('input', e => {
    if (!T) return;
    const el = e.target, m = T.musica;
    if (el.id === 'imp-letra') { m.letra = el.value; return; }
    if (el.dataset.meta) {
      const k = el.dataset.meta, v = el.value;
      if (k === 'linkYT' || k === 'linkSP') T[k] = v;
      else if (k === 'capo') m.capo = Math.max(0, Math.min(12, parseInt(v, 10) || 0));
      else if (k === 'andamento') m.andamento = parseInt(v, 10) || null;
      else m[k] = v;
      if (m.confianca[k] !== undefined) m.confianca[k] = 1;
      el.classList.remove('imp-revisar');
      const nota = el.parentElement.querySelector('.imp-atencao'); if (nota) nota.remove();
      // título, links e observações não mudam a cifra
      return editou(k === 'capo' || k === 'tom');
    }
    const cartao = el.closest('.imp-secao');
    if (!cartao) return;
    const sec = secaoDe(cartao.dataset.sec);
    if (el.matches('[data-rotulo]')) { sec.rotulo = el.value; if (sec.cabecalho) sec.cabecalho = el.value + ':'; return editou(true); }
    if (el.matches('[data-vezes]')) { m.ordem[Number(cartao.dataset.i)].vezes = Math.max(1, Math.min(9, parseInt(el.value, 10) || 1)); return editou(true); }
    const caixa = el.closest('.imp-linha');
    if (!caixa) return;
    const linha = sec.linhas[Number(caixa.dataset.l)];
    if (el.dataset.campo === 'acordes') {
      const estranhos = mudarLinha(linha, el.value);
      caixa.classList.toggle('duvida', !!estranhos.length);
      el.title = estranhos.length ? 'Não consegui interpretar este trecho: ' + estranhos.join(', ') : '';
    } else if (el.dataset.campo === 'tab') linha.tab = el.value;
    else linha.texto = el.value.replace(/\s+$/, '');
    editou(true);
  });
  raiz.addEventListener('change', e => {
    if (!T || !e.target.matches('[data-tipo]')) return;
    const sec = secaoDe(e.target.closest('.imp-secao').dataset.sec);
    const antigo = N.NOME_SECAO[sec.tipo];
    sec.tipo = e.target.value; sec.confianca = 1;
    if (sec.rotulo === antigo) sec.rotulo = N.NOME_SECAO[sec.tipo];
    editou(true); telaEditor();
  });
  const guardaFoco = e => {
    const caixa = e.target.closest && e.target.closest('.imp-linha');
    if (!caixa || !e.target.dataset.campo) return;
    foco = { sec: caixa.closest('.imp-secao').dataset.sec, linha: Number(caixa.dataset.l), cursor: e.target.selectionStart };
  };
  ['focusin', 'keyup', 'click', 'input'].forEach(t => raiz.addEventListener(t, guardaFoco));

  // ── Gravação ──────────────────────────────────────────────────────────────
  function ocupar(msg) {
    ocupado = !!msg;
    raiz.querySelectorAll('[data-acao^="salvar"]').forEach(b => b.disabled = ocupado);
    estado(msg || '');
  }

  async function salvar(naLista, decidido) {
    if (ocupado) return;
    const m = T.musica;
    const titulo = umaLinha(m.titulo).replace(/\s*\(verificado\)/i, '');
    T.querLista = naLista;
    if (!titulo) { aviso('Falta o título', 'error'); document.getElementById('imp-titulo').focus(); return; }
    if (pendentes() && !confirm(`Há ${pendentes()} trecho(s) que não consegui interpretar. Eles serão gravados como estão. Salvar assim mesmo?`)) return;
    ocupar('Conferindo o banco…');
    try {
      await carregarBanco();
      if (!ADM.bancoCarregado) throw new Error('Não consegui carregar o banco. Nada foi salvo.');
      const alvo = achar(T.alvo);
      const repetidas = N.parecidas(m, ADM.banco).filter(d => d.musica !== alvo);
      const mesmoNome = repetidas.some(d => igualTitulo(d.titulo, titulo));
      if (mesmoNome || (!decidido && !alvo && repetidas.length)) { ocupar(''); return mostrarDuplicada(repetidas); }
      await gravar(alvo, titulo, naLista);
    } catch (e) {
      aviso(e.message, 'error', 8000);
    } finally { ocupar(''); }
  }

  function mostrarDuplicada(lista) {
    document.getElementById('imp-duplicada').innerHTML = `<div class="imp-caixa alerta" role="alert">
      <strong>Esta música já está cadastrada.</strong>
      ${lista.map(d => `<div class="imp-barra" style="margin-top:8px;"><span style="flex:1;min-width:150px;">${h(d.titulo)}${d.musica.artist ? ' · ' + h(d.musica.artist) : ''}${d.conteudo ? ` · letra ${d.conteudo}% igual` : ''}</span>
        <button class="btn btn-secondary btn-sm" data-acao="abrir-existente" data-titulo="${h(d.titulo)}">Abrir existente</button>
        <button class="btn btn-secondary btn-sm" data-acao="substituir" data-titulo="${h(d.titulo)}">Substituir</button></div>`).join('')}
      <div class="imp-barra" style="margin-top:10px;">
        <button class="btn btn-primary btn-sm" data-acao="nova-versao">Criar nova versão</button>
        <button class="btn btn-ghost btn-sm" data-acao="cancela-duplicada">Cancelar</button></div></div>`;
    document.getElementById('imp-duplicada').scrollIntoView({ block: 'nearest' });
  }

  async function gravar(alvo, titulo, naLista) {
    const m = T.musica;
    m.titulo = titulo; m.artista = umaLinha(m.artista).replace(/[\[\]]/g, '');
    const texto = N.paraTexto(m);
    let cifra = texto.cifra;
    // só mudou título, artista ou link: a cifra do banco fica exatamente como estava
    if (alvo && !T.mexeuCifra && T.textoOriginal !== null) cifra = T.textoOriginal;
    const limpa = t => String(t || '').replace(/--END--|\[\/?LETRA\]/g, '').replace(/\s+$/, '');
    cifra = limpa(cifra);
    const letra = limpa(typeof m.letra === 'string' ? m.letra : texto.letra).trim();
    if (!cifra.trim() && !letra) throw new Error('A música está sem cifra e sem letra.');
    const yt = soLink(T.linkYT), sp = soLink(T.linkSP);
    if ((T.linkYT.trim() && !yt) || (T.linkSP.trim() && !sp)) aviso('Link inválido ignorado (precisa começar com https://)', 'info', 6000);
    const dados = { title: titulo, artist: m.artista, linkYT: yt || (T.linkYT.trim() && alvo ? alvo.linkYT : ''), linkSP: sp || (T.linkSP.trim() && alvo ? alvo.linkSP : ''),
      content: cifra || '(cifra pendente)', letra, key: m.tom || '-' };

    ocupar('Salvando…');
    let desfazer;
    if (alvo) { const antes = { ...alvo }; Object.assign(alvo, dados); desfazer = () => Object.assign(alvo, antes); }
    else { const nova = { ...dados, verified: false }; ADM.banco.push(nova); desfazer = () => ADM.banco.splice(ADM.banco.indexOf(nova), 1); }
    ADM.banco.sort((a, b) => a.title.localeCompare(b.title, 'pt'));
    filtrarBancoAdm(); atualizarStats();
    if (!await salvarBanco()) {
      desfazer(); filtrarBancoAdm(); atualizarStats();
      throw new Error('O banco não confirmou. A música continua aqui na tela: tente de novo.');
    }

    const recados = [];
    try { await gravarEstrutura(m); }
    catch (e) { recados.push('A música foi salva, mas a cópia estruturada não (' + e.message + ').'); }
    try {
      if (naLista) recados.push(await porNaLista(titulo));
      else if (await completarPendente(titulo)) recados.push('Ela estava na lista da semana sem cifra: preenchi lá também.');
    } catch (e) { recados.push('A lista da semana não foi atualizada: ' + e.message); }
    addAtividade(`Importador: <strong>${h(titulo)}</strong> salva no banco`, 'green');
    telaSalva(titulo, recados);
  }

  // Cada gravação é uma versão nova; ficam as 10 últimas
  async function gravarEstrutura(m) {
    if (!window._fbTransacao || !fbDb) throw new Error('sem conexão');
    const ref = window._fbDoc(fbDb, 'salas', idDoc(m.titulo));
    const musica = copia(m);
    await window._fbTransacao(async tx => {
      const s = await tx.get(ref);
      const d = s.exists() ? s.data() : {};
      const v = (d.versaoAtual || 0) + 1;
      const versoes = [...(d.versoes || []), { v, titulo: m.titulo, tom: m.tom, criadoEm: Date.now(), criadoPor: ADM.usuarioAtual?.nome || 'admin', musica }].slice(-10);
      tx.set(ref, { tipo: 'cifra', titulo: m.titulo, artista: m.artista, tom: m.tom, capo: m.capo, andamento: m.andamento, versaoAtual: v, atualizadoEm: Date.now(), versoes });
    });
  }

  // Música marcada como "(cifra pendente)" na lista da semana recebe a cifra
  async function naListaHoje(titulo) {
    const snap = await window._fbGetDoc(window._fbDoc(fbDb, 'salas', 'setlist_musico'));
    const lista = snap.exists() ? slLer(snap.data().setlistContent || '') : [];
    return lista.find(x => slId(x.titulo) === slId(titulo)) || null;
  }
  async function preencherNaLista(item, titulo) {
    const s = achar(titulo);
    const campos = { content: s.content };
    for (const k of ['letra', 'artist', 'linkYT', 'linkSP']) if (s[k]) campos[k] = s[k];
    await slLevarEdicao(fbDb, [{ titulo: item.titulo, campos }], 'admin');
    await carregarSetlist();
  }
  async function completarPendente(titulo) {
    const item = await naListaHoje(titulo);
    if (!item || !slSemCifra(item.content)) return false;
    await preencherNaLista(item, titulo);
    return true;
  }
  async function porNaLista(titulo) {
    const item = await naListaHoje(titulo);
    if (item) { await preencherNaLista(item, titulo); return 'Ela já estava na lista da semana: atualizei lá.'; }
    await carregarSetlist();
    adicionarBancoItemAoSetlist(achar(titulo).title);
    goToPage('setlist');
    return 'Entrou na lista. Confira e toque em Salvar para os músicos receberem.';
  }

  function telaSalva(titulo, recados) {
    T = null;
    raiz.innerHTML = `<div class="card" style="margin-bottom:16px;" role="status">
      <div class="card-title">✓ Salva: ${h(titulo)}</div>
      ${recados.map(r => `<p class="card-sub">${h(r)}</p>`).join('')}
      <div class="imp-barra" style="margin-top:10px;">
        <button class="btn btn-primary btn-sm" data-acao="outra">Importar outra</button>
        <button class="btn btn-secondary btn-sm" data-acao="reabrir" data-titulo="${h(titulo)}">Abrir de novo</button>
        <button class="btn btn-secondary btn-sm" data-acao="lista" data-titulo="${h(titulo)}">Pôr na lista da semana</button>
      </div></div>`;
  }

  telaEntrada();
  window.CifreiImportador = { abrir, importarTexto };
})();
