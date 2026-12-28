// Tira o texto de um arquivo (TXT, JSON, DOCX, PDF). Nada sai do computador.
(function (raiz, fabrica) {
  const api = fabrica();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else raiz.CifreiArquivos = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LIMITE = 8 * 1024 * 1024;
  const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';

  function deTexto(bytes) {
    const t = new TextDecoder('utf-8').decode(bytes);
    // arquivo antigo do Windows: os acentos viriam quebrados em UTF-8
    return t.includes('\ufffd') ? new TextDecoder('windows-1252').decode(bytes) : t;
  }

  // DOCX é um zip; o texto está em word/document.xml
  async function abrirZip(bytes, nome) {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let fim = -1;
    for (let i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) if (v.getUint32(i, true) === 0x06054b50) { fim = i; break; }
    if (fim < 0) throw new Error('Arquivo DOCX inválido.');
    let p = v.getUint32(fim + 16, true);
    for (let n = 0; n < v.getUint16(fim + 10, true); n++) {
      const metodo = v.getUint16(p + 10, true), tam = v.getUint32(p + 20, true);
      const ln = v.getUint16(p + 28, true), extra = v.getUint16(p + 30, true), com = v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
      if (new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + ln)) === nome) {
        const ini = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
        const dados = bytes.subarray(ini, ini + tam);
        if (metodo === 0) return dados;
        const fluxo = new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        const saida = new Uint8Array(await new Response(fluxo).arrayBuffer());
        if (saida.length > LIMITE) throw new Error('Documento grande demais.');
        return saida;
      }
      p += 46 + ln + extra + com;
    }
    throw new Error('Arquivo DOCX sem texto.');
  }
  const ENTIDADES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  async function deDocx(bytes) {
    const xml = new TextDecoder().decode(await abrirZip(bytes, 'word/document.xml'));
    return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>|<w:p\/>/g) || []).map(p =>
      (p.match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>|<w:tab\/>|<w:br\/>/g) || []).map(x => x === '<w:tab/>' ? '\t' : x === '<w:br/>' ? '\n'
        : x.replace(/^<[^>]+>|<\/w:t>$/g, '')).join('')
        .replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(parseInt(e.slice(e[1] === 'x' ? 2 : 1), e[1] === 'x' ? 16 : 10)) : ENTIDADES[e] || m)
    ).join('\n');
  }

  let pdfjs = null;
  function carregarPdfjs() {
    return pdfjs || (pdfjs = new Promise((ok, erro) => {
      const s = document.createElement('script');
      s.src = PDFJS + 'pdf.min.js';
      s.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(window.pdfjsLib); };
      s.onerror = () => { pdfjs = null; erro(new Error('Não consegui carregar o leitor de PDF. Confira a internet.')); };
      document.head.appendChild(s);
    }));
  }
  // Monta as linhas pela posição de cada pedaço na página, para os acordes ficarem na coluna certa
  function linhasDaPagina(itens) {
    const uteis = itens.filter(i => i.str && i.str.trim());
    if (!uteis.length) return '';
    const larguras = uteis.filter(i => i.width > 0 && i.str.length > 2).map(i => i.width / i.str.length).sort((a, b) => a - b);
    const car = larguras[Math.floor(larguras.length / 2)] || 5;
    const esquerda = Math.min(...uteis.map(i => i.transform[4]));
    const linhas = [];
    for (const i of [...uteis].sort((a, b) => b.transform[5] - a.transform[5] || a.transform[4] - b.transform[4])) {
      const y = i.transform[5], l = linhas.find(x => Math.abs(x.y - y) < 3);
      if (l) l.itens.push(i); else linhas.push({ y, itens: [i] });
    }
    const passos = linhas.slice(1).map((l, i) => linhas[i].y - l.y).sort((a, b) => a - b);
    const passo = passos[Math.floor((passos.length - 1) / 2)] || 12; // distância normal entre linhas
    return linhas.map((l, n) => {
      let s = '';
      for (const i of l.itens.sort((a, b) => a.transform[4] - b.transform[4])) {
        const col = Math.round((i.transform[4] - esquerda) / car);
        s += ' '.repeat(Math.max(s && !s.endsWith(' ') ? 1 : 0, col - s.length)) + i.str;
      }
      return (n && linhas[n - 1].y - l.y > passo * 1.7 ? '\n' : '') + s;
    }).join('\n');
  }
  async function dePdf(bytes) {
    const lib = await carregarPdfjs();
    const doc = await lib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
    const paginas = [];
    for (let n = 1; n <= Math.min(doc.numPages, 10); n++) paginas.push(linhasDaPagina((await (await doc.getPage(n)).getTextContent()).items));
    const t = paginas.join('\n\n');
    if (!t.trim()) throw new Error('Este PDF é uma imagem, sem texto para ler.');
    return t;
  }

  async function ler(arquivo) {
    if (arquivo.size > LIMITE) throw new Error('Arquivo grande demais (máximo 8 MB).');
    const bytes = new Uint8Array(await arquivo.arrayBuffer()), nome = String(arquivo.name || '').toLowerCase();
    if (nome.endsWith('.docx')) return { texto: await deDocx(bytes), tipo: 'docx' };
    if (nome.endsWith('.pdf')) return { texto: await dePdf(bytes), tipo: 'pdf' };
    if (nome.endsWith('.doc')) throw new Error('Formato .doc antigo: salve como .docx ou .txt.');
    return { texto: deTexto(bytes), tipo: nome.endsWith('.json') ? 'json' : 'txt' };
  }

  return { ler, deTexto, deDocx, linhasDaPagina };
});
