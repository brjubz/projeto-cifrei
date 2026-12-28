// Núcleo do importador de cifras: só funções puras, sem tela e sem rede.
// Etapas: validar → ler linha a linha → achar o trecho que é cifra → estruturar.
//
// Dois modos de leitura:
//  - importação (padrão): limpa o que não é cifra, detecta título, tom e seções;
//  - integral: para música que já está no banco. Guarda todas as linhas como estão.
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.CifreiCifra = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ── Acordes ───────────────────────────────────────────────────────────────
  const NOTAS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const BEMOIS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const VALOR = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const SUFIXO = '(?:maj|min|dim|aug|sus|add|M|m|°|º|ø|\\+|-|\\d{1,2}(?:M|\\+|-)?|[#b](?:5|9|11|13)|\\([^()]{1,14}\\)|\\/(?:2|4|5|6|7|9|11|13)(?![0-9]))';
  const RE_ACORDE = new RegExp('^([A-G])([#b])?(' + SUFIXO + '*)(?:\\/([A-G])([#b])?)?$');

  function lerAcorde(texto) {
    const t = String(texto || '').replace(/♯/g, '#').replace(/♭/g, 'b');
    const m = t.match(RE_ACORDE);
    return m ? { raiz: m[1] + (m[2] || ''), sufixo: m[3] || '', baixo: m[4] ? m[4] + (m[5] || '') : '', texto: t } : null;
  }
  const semitom = nota => (VALOR[nota[0]] + (nota[1] === '#' ? 1 : nota[1] === 'b' ? -1 : 0) + 12) % 12;
  const nomeNota = (n, bemol) => (bemol ? BEMOIS : NOTAS)[((n % 12) + 12) % 12];
  // tons que se escrevem com bemol
  const TONS_BEMOL = new Set(['F', 'Bb', 'Eb', 'Ab', 'Db', 'Gb', 'Dm', 'Gm', 'Cm', 'Fm', 'Bbm', 'Ebm']);

  function transporAcorde(acorde, passos, bemol) {
    const a = lerAcorde(acorde);
    if (!a || !(passos % 12)) return acorde;
    const usar = n => nomeNota(semitom(n) + passos, bemol === undefined ? n.endsWith('b') : bemol);
    return usar(a.raiz) + a.sufixo + (a.baixo ? '/' + usar(a.baixo) : '');
  }
  function transporTom(tom, passos) {
    const a = lerAcorde(tom);
    if (!a) return tom;
    const menor = /^m(?!aj)/.test(a.sufixo), n = semitom(a.raiz) + passos;
    const comBemol = nomeNota(n, true) + (menor ? 'm' : '');
    return TONS_BEMOL.has(comBemol) ? comBemol : nomeNota(n, false) + (menor ? 'm' : '');
  }
  // Grafias que o app dos músicos não reconhece como acorde, trocadas por equivalentes
  function paraApp(acorde) {
    return String(acorde).replace(/ø7?/, 'm7(b5)').replace(/[°º]/, 'dim').replace(/\/(\d{1,2}[+\-#b]?)/g, '($1)');
  }

  // ── Linhas ────────────────────────────────────────────────────────────────
  const semAcento = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

  function normalizarTexto(t) {
    return String(t || '').normalize('NFC')
      .replace(/\r\n?/g, '\n').replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
      .replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/♯/g, '#').replace(/♭/g, 'b')
      .split('\n').map(l => {
        // tabulação vira espaços até a próxima parada de 8, para não deslocar os acordes
        let s = '';
        for (const c of l) s += c === '\t' ? ' '.repeat(8 - (s.length % 8)) : c;
        return s.replace(/\s+$/, '');
      }).join('\n');
  }

  const SECOES = [
    ['intro', /^(intro(du[cç][aã]o)?)$/], ['prerefrao', /^(pre[- ]?(refrao|chorus))( \d)?$/],
    ['refrao', /^(refrao( final| \d)?|chorus|coro)$/], ['ponte', /^(ponte|bridge)( \d)?$/],
    ['solo', /^(solo|riff)( \d)?$/], ['interludio', /^(interludio|interlude|instrumental|passagem|vamp)( \d)?$/],
    ['final', /^(final(izacao)?|outro|coda|tag|fim)$/],
    ['verso', /^((primeira|segunda|terceira|quarta) parte|parte( \d)?|verso( \d)?|estrofe( \d)?|[1-4][ªa] parte)$/],
    ['outro', /^(dedilhado|base)( \w+)?$/]
  ];
  const NOME_SECAO = { intro: 'Intro', verso: 'Verso', prerefrao: 'Pré-refrão', refrao: 'Refrão', ponte: 'Ponte',
    solo: 'Solo', interludio: 'Interlúdio', final: 'Final', outro: 'Outro' };
  const INSTRUMENTAL = new Set(['intro', 'solo', 'interludio', 'final']);
  const tipoDeRotulo = r => { const n = semAcento(r).replace(/\s+/g, ' ').trim(); const s = SECOES.find(([, re]) => re.test(n)); return s ? s[0] : null; };

  const RE_VEZES = /[([]?\s*(?:repete\s+)?(\d)\s*[xX]\s*[)\]]?|\(?\bbis\b\)?/i;
  function vezesDe(t) { const m = String(t).match(RE_VEZES); return m ? (m[1] ? Number(m[1]) : 2) : 0; }

  // "[Refrão]", "Refrão:", "[Intro] G D", "Intro: G D"
  function lerRotulo(linha) {
    let m = linha.match(/^\s*\[([^\]]{2,30})\]\s*(.*)$/) || linha.match(/^\s*([^\s:\[\]][^:\[\]]{1,28}?)\s*:\s*(.*)$/);
    if (!m) { m = linha.match(/^\s*([^\[\]()]{3,28}?)\s*(\(?\d\s*[xX]\)?)?\s*$/); if (m) m = [m[0], m[1], m[2] || '']; }
    if (!m) return null;
    let rotulo = m[1].replace(/^tab\s*-\s*/i, '').trim();
    const vezes = vezesDe(m[1] + ' ' + m[2]);
    rotulo = rotulo.replace(RE_VEZES, '').trim();
    const tipo = tipoDeRotulo(rotulo);
    if (!tipo) return null;
    const resto = (m[2] || '').replace(RE_VEZES, '').trim();
    // o que sobra depois do rótulo fica na mesma coluna em que estava
    const restoLinha = resto ? ' '.repeat(Math.max(0, linha.indexOf(resto))) + resto : '';
    return { tipo, rotulo, vezes, resto: restoLinha };
  }

  const MARCA = /^(intro|solo|interl[uú]dio|ponte|final|refr[aã]o|chorus|bis|verso|coro|passagem|vamp|fim|tag|coda|riff|base|repete|[2-9]x|x[2-9]|n\.?c\.?|\||\/|-|–|\.{2,}|%)$/i;
  // tira pontuação das pontas sem estragar "C7/5-" nem "C7(9)"
  const semPontas = w => {
    let t = w.replace(/^[|[\]\-,.:*]+|(?:[|[\],.:*]|(?<![0-9])-)+$/g, '');
    if (t.startsWith('(')) t = t.slice(1);
    if (t.endsWith(')') && !t.includes('(')) t = t.slice(0, -1);
    return t;
  };

  // Anotações como "(volta ao refrão)" não contam para decidir se a linha é de acordes.
  // Numa linha que já é de acordes (comAnotacoes), os acordes de dentro delas também
  // são guardados, porque o app transpõe todos.
  function analisarAcordes(linha, comAnotacoes) {
    const acordes = [], estranhos = [], notas = [];
    String(linha).replace(/\([^)]*[A-Za-zÀ-ÿ]{4,}[^)]*\)/g, (m, p) => { notas.push([p, p + m.length]); return m; });
    String(linha).replace(/\S+/g, (w, pos) => {
      const anotacao = notas.some(([de, ate]) => pos >= de && pos < ate);
      if (anotacao && !comAnotacoes) return w;
      const c = semPontas(w);
      if (!c || MARCA.test(w) || MARCA.test(c)) return w;
      const a = lerAcorde(c);
      if (a) acordes.push({ a: a.texto, pos: pos + Math.max(0, w.indexOf(c)) });
      else if (!anotacao) estranhos.push(w);
      return w;
    });
    return { acordes, estranhos };
  }

  const RE_TAB = /^\s*[A-Ga-g]?[#b]?\s*\|[-0-9hpbsxv/\\~^().| ]{5,}/;
  // rodapé de site (só o que não dá para confundir com letra de música)
  const RE_RODAPE = /(composi[cç][aã]o de |colabora[cç][aã]o e revis[aã]o|enviar corre[cç][aã]o|[0-9.]+ exibi[cç][oõ]es|baixar cifra|videoaula|cifra ?club|letras\.mus\.br)/i;
  // botões de menu: só servem para não virarem título
  const RE_MENU = /(favoritar|aprenda a tocar|coment[aá]rios|imprimir|publicidade|assine|compartilhar|vers[oõ]es? simplificada|ouvir no|mais op[cç][oõ]es|afina[cç][aã]o|^\s*cifra\s*:|principal \(|adicionar (à|a) )/i;

  function lerDados(linha) {
    let m;
    if ((m = linha.match(/^\s*tom\s*:\s*([A-G][#b]?m?)(?![a-z])(.*)$/i))) {
      const forma = m[2].match(/no tom de\s*([A-G][#b]?m?)/i);
      return { tom: m[1], forma: forma ? forma[1] : '' };
    }
    if ((m = linha.match(/^\s*\(?capo(?:traste)?\s*(?::|na|no)?\s*(\d{1,2})/i))) return { capo: Number(m[1]) };
    if ((m = linha.match(/^\s*(?:andamento|bpm)\s*:?\s*(\d{2,3})/i) || linha.match(/^\s*(\d{2,3})\s*bpm\b/i))) return { andamento: Number(m[1]) };
    if ((m = linha.match(/^\s*(?:artista|autor|compositor|cantor)\s*:\s*(.+)$/i))) return { artista: m[1].trim() };
    if ((m = linha.match(/^\s*(?:t[ií]tulo|m[uú]sica)\s*:\s*(.+)$/i))) return { titulo: m[1].trim() };
    return null;
  }

  function classificar(linha) {
    if (!linha.trim()) return { c: 'vazia' };
    const dados = lerDados(linha);
    if (dados) return { c: 'dados', dados };
    if (RE_TAB.test(linha)) return { c: 'tab' };
    const rot = lerRotulo(linha);
    if (rot && !rot.resto) return { c: 'secao', rot };
    if (rot) { const r = analisarAcordes(rot.resto); if (r.acordes.length && !r.estranhos.length) return { c: 'secao', rot }; }
    const { acordes, estranhos } = analisarAcordes(linha);
    if (acordes.length && !estranhos.length) return { c: 'acordes' };
    // quase tudo é acorde: pedir revisão em vez de tratar como letra
    const espacada = /\S {2,}\S/.test(linha);
    if (acordes.length >= 2 && estranhos.every(e => e.length <= 8)
      && ((espacada && estranhos.length <= acordes.length) || acordes.length >= 3 * estranhos.length)) return { c: 'duvida', estranhos };
    return { c: 'letra' };
  }

  // ── Validação ─────────────────────────────────────────────────────────────
  const LIMITE = 200000;
  function validar(texto) {
    const t = String(texto || '');
    if (!t.trim()) return 'Não há conteúdo para importar.';
    if (t.length > LIMITE) return 'Conteúdo grande demais para uma música.';
    if ((t.match(/\ufffd|\u0000/g) || []).length > 20) return 'O arquivo não parece ser de texto.';
    return '';
  }

  // ── Tom ───────────────────────────────────────────────────────────────────
  const CAMPO = { maior: ['0', '2m', '4m', '5', '7', '9m', '11d'], menor: ['0m', '2d', '3', '5m', '7m', '8', '10'] };
  function estimarTom(acordes) {
    const lista = acordes.map(lerAcorde).filter(Boolean)
      .map(a => ({ n: semitom(a.raiz), q: /^(dim|°|º)/.test(a.sufixo) ? 'd' : /^m(?!aj)/.test(a.sufixo) ? 'm' : '' }));
    if (!lista.length) return { tom: '', confianca: 0 };
    const notas = [];
    for (let t = 0; t < 12; t++) for (const modo of ['maior', 'menor']) {
      const campo = new Set(CAMPO[modo].map(g => (t + parseInt(g, 10)) % 12 + g.replace(/\d/g, '')));
      if (modo === 'menor') campo.add((t + 7) % 12 + ''); // o V maior também vale no tom menor
      const q = modo === 'menor' ? 'm' : '';
      const tonica = a => a.n === t && a.q === q;
      let p = lista.filter(a => campo.has(a.n + a.q)).length / lista.length * 10;
      if (tonica(lista[0])) p += 1.5;
      if (tonica(lista[lista.length - 1])) p += 2;
      p += lista.filter(tonica).length / lista.length * 3;
      notas.push({ tom: transporTom('C' + q, t), p });
    }
    notas.sort((a, b) => b.p - a.p);
    const folga = notas[0].p - notas[1].p;
    return { tom: notas[0].tom, confianca: Math.round(Math.min(0.85, 0.5 + folga * 0.15) * 100) / 100 };
  }

  // ── Linha de acordes ──────────────────────────────────────────────────────
  // Sem molde: monta pelas colunas. Com molde (linha original com barras, "2x" etc.):
  // troca só os acordes dentro dela, mantendo as colunas.
  function linhaAcordes(acordes, molde) {
    if (molde !== undefined) {
      const orig = analisarAcordes(molde, true).acordes;
      if (orig.length === acordes.length) {
        let s = molde, desloc = 0;
        orig.forEach((o, i) => {
          const novo = acordes[i].a;
          if (novo === o.a) return;
          const ini = o.pos + desloc;
          let depois = s.slice(ini + o.a.length);
          const dif = novo.length - o.a.length;
          const espacos = depois.match(/^ */)[0].length;
          if (dif > 0) { const comer = Math.min(dif, Math.max(0, espacos - 1)); depois = depois.slice(comer); desloc += dif - comer; }
          else if (espacos) depois = ' '.repeat(-dif) + depois;
          else desloc += dif;
          s = s.slice(0, ini) + novo + depois;
        });
        return s;
      }
    }
    let s = '';
    for (const a of [...acordes].sort((x, y) => x.pos - y.pos)) {
      const pos = s ? Math.max(a.pos, s.length + 1) : Math.max(0, a.pos);
      s += ' '.repeat(pos - s.length) + a.a;
    }
    return s;
  }
  // Texto digitado numa linha de acordes → linha da estrutura, apontando o que não for acorde
  function lerLinhaAcordes(texto) { return analisarAcordes(String(texto || ''), true); }
  function montarLinha(texto, bruto, acordes) {
    const l = { texto, acordes };
    if (bruto && bruto !== linhaAcordes(acordes)) l.molde = bruto;
    return l;
  }

  // ── Parser ────────────────────────────────────────────────────────────────
  function tituloArtista(antes, dados) {
    const uteis = antes.filter(x => x.c === 'letra' && x.t.trim().length <= 70 && !RE_MENU.test(x.t) && !RE_RODAPE.test(x.t)).map(x => x.t.trim());
    let titulo = dados.titulo || '', artista = dados.artista || '', ct = titulo ? 0.97 : 0, ca = artista ? 0.97 : 0;
    const comTraco = antes.map(x => x.t.trim()).map(t => t.match(/^(.{2,60}?)\s+[-–]\s+(.{2,60}?)(?:\s+[-–]\s+cifra ?club)?$/i)).find(Boolean);
    if (!titulo && comTraco) { titulo = comTraco[1]; ct = 0.8; if (!artista) { artista = comTraco[2]; ca = 0.75; } }
    if (!titulo && uteis.length) {
      // página colada inteira: título e artista são as duas linhas logo antes da cifra
      if (uteis.length >= 2) { titulo = uteis[uteis.length - 2]; ct = 0.6; if (!artista) { artista = uteis[uteis.length - 1]; ca = 0.55; } }
      else { titulo = uteis[0]; ct = 0.65; }
    }
    return { titulo, artista, ct, ca };
  }

  function interpretar(texto, opcoes) {
    const integral = !!(opcoes && opcoes.integral);
    const erro = validar(texto);
    if (erro) return { erro };
    const linhas = normalizarTexto(texto).split('\n').map((t, i) => ({ t, n: i + 1, ...classificar(t) }));
    if (!integral) linhas.forEach((x, i) => { x.rodape = x.c === 'letra' && RE_RODAPE.test(x.t) && !(i && linhas[i - 1].c === 'acordes'); });

    let ini = 0, fim = linhas.length - 1;
    if (!integral) {
      // trecho que é cifra: da primeira à última linha com acorde, seção ou tablatura
      const ancora = x => x.c === 'acordes' || x.c === 'secao' || x.c === 'tab' || x.c === 'duvida';
      ini = linhas.findIndex(ancora);
      for (let i = linhas.length - 1; i >= 0; i--) if (ancora(linhas[i])) { fim = i; break; }
      if (ini < 0) ini = linhas.findIndex(x => x.c === 'letra' && !x.rodape);
      else {
        // a letra logo abaixo do último acorde ainda faz parte
        for (let i = fim + 1; i < linhas.length && linhas[i].c === 'letra' && !linhas[i].rodape; i++) fim = i;
      }
      if (ini < 0) return { erro: 'Não encontrei letra nem acordes.' };
    }

    const dados = {};
    if (!integral) linhas.filter(x => x.c === 'dados').forEach(x => Object.entries(x.dados).forEach(([k, v]) => { if (dados[k] === undefined) dados[k] = v; }));
    const { titulo, artista, ct, ca } = integral ? { titulo: '', artista: '', ct: 0, ca: 0 } : tituloArtista(linhas.slice(0, ini), dados);
    const ignorados = integral ? [] : linhas.filter((x, i) => (i < ini || i > fim || x.rodape) && x.c !== 'vazia' && x.c !== 'dados'
      && x.t.trim() !== titulo && x.t.trim() !== artista).map(x => x.t.trim());

    // blocos
    const blocos = [], avisos = [];
    let bloco = null, separou = true;
    const abrir = extra => {
      bloco = { linhas: [], tipo: null, rotulo: '', vezes: 0, cabecalho: '', juntou: false, colado: !separou && blocos.length > 0, ...extra };
      blocos.push(bloco); separou = false;
    };
    for (let i = ini; i <= fim; i++) {
      const x = linhas[i];
      if (x.c === 'vazia') {
        separou = true;
        if (bloco && (bloco.linhas.length || (integral && bloco.cabecalho))) bloco = null;
        continue;
      }
      if (!integral && (x.c === 'dados' || x.rodape)) continue;
      if (x.c === 'secao') {
        const { tipo, rotulo, vezes, resto } = x.rot;
        abrir({ tipo, rotulo, vezes, cabecalho: resto ? '' : x.t, juntou: !!resto });
        if (resto) {
          const { acordes } = analisarAcordes(resto, true);
          if (integral || INSTRUMENTAL.has(tipo)) bloco.linhas.push(montarLinha('', x.t, acordes));
          else {
            const recuo = resto.length - resto.trimStart().length;
            acordes.forEach(a => a.pos -= recuo);
            bloco.juntou = false;
            bloco.linhas.push(montarLinha('', resto.slice(recuo), acordes));
          }
        }
        continue;
      }
      if (!bloco) abrir();
      if (x.c === 'tab') { bloco.linhas.push({ tab: x.t }); continue; }
      if (x.c === 'acordes' || x.c === 'duvida') {
        const { acordes } = analisarAcordes(x.t, true);
        const prox = linhas[i + 1];
        const vezes = vezesDe(x.t);
        if (vezes && !bloco.vezes) bloco.vezes = vezes;
        let letra = '';
        if (prox && i + 1 <= fim && prox.c === 'letra' && !prox.rodape) { letra = prox.t; i++; }
        const linha = montarLinha(letra, x.t, acordes);
        if (x.c === 'duvida') {
          linha.duvida = true; linha.molde = x.t;
          avisos.push({ linha: x.n, texto: x.t.trim(), motivo: 'Não consegui interpretar este trecho: ' + x.estranhos.join(', ') });
        }
        bloco.linhas.push(linha);
        continue;
      }
      // letra sem acorde em cima
      const v = vezesDe(x.t);
      if (!integral && v && x.t.replace(RE_VEZES, '').trim() === '') { bloco.vezes = v; continue; }
      bloco.linhas.push({ texto: x.t, acordes: [] });
    }

    // recuo comum da página colada sai de letra e acordes juntos, sem mudar o alinhamento
    if (!integral) for (const b of blocos) {
      const comTexto = b.linhas.filter(l => l.texto);
      if (!comTexto.length) continue;
      const recuoDe = s => s.match(/^ */)[0].length;
      const rec = Math.min(...comTexto.map(l => Math.min(recuoDe(l.texto), l.molde !== undefined ? recuoDe(l.molde) : Infinity, ...l.acordes.map(a => a.pos))));
      if (rec > 0) comTexto.forEach(l => { l.texto = l.texto.slice(rec); l.acordes.forEach(a => a.pos -= rec); if (l.molde !== undefined) l.molde = l.molde.slice(rec); });
    }

    const comConteudo = blocos.filter(b => b.linhas.length || (integral && b.cabecalho));
    const daLinha = l => l.tab || semAcento(l.texto).replace(/\W+/g, '') + '|' + l.acordes.map(a => a.a).join(' ');
    const assinatura = b => b.linhas.map(daLinha).join('\n');
    // refrão colado numa estrofe e repetido depois sozinho: separa, para contar como repetição
    if (!integral) for (const b of [...comConteudo]) {
      if (b.linhas.filter(l => l.texto).length < 2) continue;
      const alvo = b.linhas.map(daLinha);
      for (let k = 0; k < comConteudo.length; k++) {
        const a = comConteudo[k];
        if (a === b || a.vezes || a.linhas.length <= alvo.length) continue;
        const de = a.linhas.findIndex((_, i) => alvo.every((s, j) => a.linhas[i + j] && daLinha(a.linhas[i + j]) === s));
        if (de < 0) continue;
        const solta = { tipo: null, rotulo: '', cabecalho: '', juntou: false, colado: false };
        const partes = [a.linhas.slice(0, de), a.linhas.slice(de, de + alvo.length), a.linhas.slice(de + alvo.length)]
          .filter(x => x.length).map((linhas, n) => ({ ...a, ...(n ? solta : {}), linhas }));
        comConteudo.splice(k, 1, ...partes);
        k += partes.length - 1;
      }
    }
    const repetidas = new Map();
    comConteudo.forEach(b => repetidas.set(assinatura(b), (repetidas.get(assinatura(b)) || 0) + 1));

    const secoes = [], ordem = [], vistos = new Map();
    comConteudo.forEach((b, i) => {
      const chave = assinatura(b);
      if (!integral && vistos.has(chave)) { ordem.push({ secao: vistos.get(chave), vezes: b.vezes || 1 }); return; }
      let tipo = b.tipo, confianca = 0.97;
      if (!tipo) {
        const soAcordes = b.linhas.every(l => !l.texto);
        if (soAcordes) { tipo = i === 0 ? 'intro' : i === comConteudo.length - 1 ? 'final' : 'interludio'; confianca = 0.7; }
        else if (repetidas.get(chave) > 1) { tipo = 'refrao'; confianca = 0.75; }
        else { tipo = 'verso'; confianca = 0.6; }
      }
      const id = 's' + (secoes.length + 1);
      vistos.set(chave, id);
      const secao = { id, tipo, rotulo: b.rotulo || NOME_SECAO[tipo], confianca, linhas: b.linhas };
      if (b.cabecalho) secao.cabecalho = b.cabecalho;
      if (b.juntou) secao.juntou = true;
      if (b.colado) secao.colado = true;
      secoes.push(secao);
      ordem.push({ secao: id, vezes: b.vezes || 1 });
    });

    const todos = secoes.flatMap(s => s.linhas.flatMap(l => (l.acordes || []).map(a => a.a)));
    // "Tom: A (acordes na forma de G)": o que está escrito na cifra são as formas
    const declarado = dados.forma || dados.tom || '';
    const est = declarado ? { tom: declarado, confianca: 0.99 } : estimarTom(todos);
    const media = secoes.length ? secoes.reduce((s, x) => s + x.confianca, 0) / secoes.length : 0;
    // grafias que serão ajustadas para o app reconhecer
    const ajustes = integral ? [] : [...new Set(todos)].filter(a => paraApp(a) !== a).map(a => `${a} → ${paraApp(a)}`);

    return {
      musica: {
        formato: 'cifrei/1', titulo, artista, tom: est.tom, capo: dados.capo || 0, andamento: dados.andamento || null, observacoes: '',
        integral, secoes, ordem,
        confianca: {
          titulo: ct, artista: ca, tom: est.confianca, secoes: Math.round(media * 100) / 100,
          acordes: todos.length ? Math.round((todos.length / (todos.length + avisos.length * 2)) * 99) / 100 : 0
        }
      },
      avisos, ignorados, ajustes
    };
  }

  // ── Operações sobre a música ──────────────────────────────────────────────
  const copia = o => JSON.parse(JSON.stringify(o));

  function transpor(musica, passos) {
    const m = copia(musica);
    if (!(passos % 12)) return m;
    m.tom = m.tom ? transporTom(m.tom, passos) : '';
    const bemol = m.tom ? TONS_BEMOL.has(m.tom) : undefined;
    m.secoes.forEach(s => s.linhas.forEach(l => (l.acordes || []).forEach(a => a.a = transporAcorde(a.a, passos, bemol))));
    return m;
  }

  // Texto no formato que o app já lê
  function paraTexto(musica) {
    const integral = !!musica.integral;
    const porId = new Map(musica.secoes.map(s => [s.id, s]));
    const feitas = new Set(), letra = [];
    let cifra = '';
    for (const item of musica.ordem) {
      const s = porId.get(item.secao);
      // sem repetir refrão e estrofes iguais (música que já estava no banco fica como está)
      if (!s || (!integral && feitas.has(s.id))) continue;
      feitas.add(s.id);
      const bloco = [], versos = [];
      const soAcordes = s.linhas.every(l => !l.texto);
      if (integral) { if (s.cabecalho) bloco.push(s.cabecalho); }
      else if (!s.juntou && soAcordes && s.linhas.length && INSTRUMENTAL.has(s.tipo)) bloco.push(s.rotulo.replace(/:$/, '') + ':');
      let ultimoAcorde = -1;
      for (const l of s.linhas) {
        if (l.tab !== undefined) { if (integral) bloco.push(l.tab); continue; }
        if ((l.acordes && l.acordes.length) || l.molde !== undefined) {
          const escrever = integral ? l.acordes : l.acordes.map(a => ({ a: paraApp(a.a), pos: a.pos }));
          let molde = l.molde;
          if (!integral && molde !== undefined) molde = linhaAcordes(escrever, molde);
          ultimoAcorde = bloco.push(linhaAcordes(escrever, molde)) - 1;
        }
        if (l.texto) { bloco.push(l.texto); versos.push(l.texto.trim()); }
      }
      if (!integral && item.vezes > 1 && bloco.length && !bloco.some(x => /\d\s*x\b|\bbis\b/i.test(x))) {
        if (ultimoAcorde >= 0) bloco[ultimoAcorde] += `  (${item.vezes}x)`; else bloco.push(`(${item.vezes}x)`);
      }
      if (bloco.some(x => x.trim())) cifra += (cifra ? (integral && s.colado ? '\n' : '\n\n') : '') + bloco.join('\n');
      if (versos.length) letra.push(versos.join('\n'));
    }
    // o app não tem campo de capo: vai escrito no começo da cifra
    if (!integral && musica.capo && cifra) cifra = `Capo na ${musica.capo}ª casa\n\n${cifra}`;
    return { cifra, letra: letra.join('\n\n') };
  }

  // ── JSON ──────────────────────────────────────────────────────────────────
  function deJSON(texto) {
    let j;
    try { j = typeof texto === 'string' ? JSON.parse(texto) : copia(texto); }
    catch (e) { return { erro: 'JSON inválido: ' + e.message }; }
    if (!j || j.formato !== 'cifrei/1' || !Array.isArray(j.secoes)) return { erro: 'O JSON precisa ter "formato": "cifrei/1" e a lista "secoes".' };
    const avisos = [];
    const curto = (v, n) => String(v || '').slice(0, n);
    const secoes = j.secoes.slice(0, 80).map((s, i) => {
      const secao = {
        id: curto(s.id || 's' + (i + 1), 12), tipo: NOME_SECAO[s.tipo] ? s.tipo : 'outro',
        rotulo: curto(s.rotulo || NOME_SECAO[s.tipo] || 'Outro', 40), confianca: 1,
        linhas: (Array.isArray(s.linhas) ? s.linhas : []).slice(0, 300).map(l => {
          if (l.tab !== undefined) return { tab: curto(l.tab, 400) };
          const linha = {
            texto: curto(l.texto, 400),
            acordes: (Array.isArray(l.acordes) ? l.acordes : []).slice(0, 60).filter(a => {
              if (a && lerAcorde(a.a)) return true;
              avisos.push({ linha: 0, texto: String(a && a.a), motivo: 'Acorde não reconhecido: ' + String(a && a.a) }); return false;
            }).map(a => ({ a: String(a.a), pos: Math.max(0, Math.min(400, a.pos | 0)) }))
          };
          if (typeof l.molde === 'string') linha.molde = l.molde.slice(0, 400);
          return linha;
        })
      };
      if (s.cabecalho) secao.cabecalho = curto(s.cabecalho, 80);
      if (s.juntou) secao.juntou = true;
      if (s.colado) secao.colado = true;
      return secao;
    });
    const ids = new Set(secoes.map(s => s.id));
    let ordem = (Array.isArray(j.ordem) ? j.ordem : []).filter(o => ids.has(o.secao)).map(o => ({ secao: o.secao, vezes: Math.max(1, Math.min(9, o.vezes | 0)) }));
    if (!ordem.length) ordem = secoes.map(s => ({ secao: s.id, vezes: 1 }));
    const musica = { formato: 'cifrei/1', titulo: curto(j.titulo, 120), artista: curto(j.artista, 120), tom: lerAcorde(j.tom) ? j.tom : '',
      capo: j.capo | 0, andamento: j.andamento ? j.andamento | 0 : null, observacoes: curto(j.observacoes, 2000), integral: !!j.integral,
      secoes, ordem, confianca: { titulo: 1, artista: 1, tom: 1, secoes: 1, acordes: 1 } };
    if (typeof j.letra === 'string') musica.letra = j.letra.slice(0, 20000);
    return { musica, avisos, ignorados: [], ajustes: [] };
  }

  // ── Duplicidade ───────────────────────────────────────────────────────────
  const chaveTitulo = t => semAcento(String(t || '').replace(/\((verificado|vers[aã]o[^)]*)\)/gi, '')).replace(/[^a-z0-9]+/g, ' ').trim();
  function trechos(texto) {
    const p = semAcento(texto).replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean), s = new Set();
    for (let i = 0; i + 4 <= p.length; i++) s.add(p.slice(i, i + 4).join(' '));
    return s;
  }
  const soLetra = cifra => String(cifra || '').split('\n').filter(l => { const r = analisarAcordes(l); return !r.acordes.length || r.estranhos.length; }).join('\n');
  function parecidas(musica, banco) {
    const chave = chaveTitulo(musica.titulo), art = chaveTitulo(musica.artista);
    const meus = trechos(musica.letra || paraTexto(musica).letra);
    const res = [];
    for (const b of banco || []) {
      const mesmoTitulo = !!chave && chaveTitulo(b.title) === chave;
      let igual = 0;
      if (meus.size >= 4) {
        const dele = trechos(b.letra || soLetra(b.content));
        if (dele.size >= 4) { let n = 0; meus.forEach(t => { if (dele.has(t)) n++; }); igual = n / Math.min(meus.size, dele.size); }
      }
      if (mesmoTitulo || igual >= 0.6) res.push({ musica: b, titulo: b.title, mesmoTitulo, mesmoArtista: !!art && chaveTitulo(b.artist) === art, conteudo: Math.round(igual * 100) });
    }
    return res.sort((a, b) => (b.mesmoTitulo - a.mesmoTitulo) || (b.conteudo - a.conteudo)).slice(0, 5);
  }

  const idDe = titulo => chaveTitulo(titulo).replace(/ /g, '-').slice(0, 80) || 'sem-titulo';

  return { lerAcorde, transporAcorde, transporTom, transpor, paraApp, normalizarTexto, validar, interpretar, estimarTom, paraTexto,
    linhaAcordes, lerLinhaAcordes, montarLinha, deJSON, parecidas, chaveTitulo, idDe, NOME_SECAO };
});
