// node --test testes/importador/   (letras inventadas para o teste)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { deflateRawSync } from 'node:zlib';
import { app, admin, acordesDoApp } from './app.mjs';

const req = createRequire(import.meta.url);
const N = req('../../Cifrei Admin/importador/nucleo.js');
const F = req('../../Cifrei Admin/importador/arquivos.js');

const SIMPLES = [
  '[Intro]', 'G  D  Em  C', '',
  'G', 'O vento leva a folha azul', 'D', 'Por sobre o telhado antigo', '',
  '[Refrão]', 'C                  G', 'Canta o rio na pedra clara', 'Em             D', 'E a manhã responde'
].join('\n');

const PAGINA = [
  'Entrar', 'Favoritar', 'Manhã de Teste', 'Grupo Inventado', 'Cifra: Principal (violão e guitarra)', 'Tom: A', 'Capo na 2ª casa', '',
  '[Intro] A  E  F#m  D', '',
  '[Primeira Parte]', '    A             E', '    A janela abre devagar', '    F#m            D', '    O quintal acorda em paz', '',
  '[Refrão]', 'D        E', 'Vem o sol', '',
  '[Primeira Parte]', '    A             E', '    A janela abre devagar', '    F#m            D', '    O quintal acorda em paz', '',
  '[Refrão]', 'D        E', 'Vem o sol', '',
  'Composição de Alguém. Colaboração e revisão:', '1.234 exibições'
].join('\n');

const musica = t => { const r = N.interpretar(t); assert.ok(!r.erro, r.erro); return r; };
const linhas = m => m.secoes.flatMap(s => s.linhas);

test('reconhece os acordes pedidos e recusa palavras', () => {
  for (const a of 'C Cm C7 Cmaj7 Cadd9 C9 C4 Csus4 C/E G/B F#m7 Bb Eb A/C# B° Bø C+ C7/9 C7(9) Am7(b5) G7+ D4/F# F7M(9) C7/5-'.split(' ')) assert.ok(N.lerAcorde(a), a);
  for (const p of ['Casa', 'Deus', 'Ela', 'e', 'H', 'Gol']) assert.equal(N.lerAcorde(p), null, p);
});

test('preserva a posição do acorde sobre a letra', () => {
  const l = linhas(musica('C          G\nTu és fiel Senhor').musica)[0];
  assert.deepEqual(l.acordes, [{ a: 'C', pos: 0 }, { a: 'G', pos: 11 }]);
  assert.equal(l.texto, 'Tu és fiel Senhor');
  assert.equal(N.paraTexto(musica('C          G\nTu és fiel Senhor').musica).cifra, 'C          G\nTu és fiel Senhor');
});

test('identifica seções, tom e separa letra de acordes', () => {
  const { musica: m } = musica(SIMPLES);
  assert.deepEqual(m.secoes.map(s => s.tipo), ['intro', 'verso', 'refrao']);
  assert.equal(m.tom, 'G');
  const t = N.paraTexto(m);
  assert.match(t.cifra, /^Intro:\nG  D  Em  C\n\nG\nO vento/);
  assert.ok(!/\[Refrão\]|Verso/.test(t.cifra), 'sem rótulos de refrão e verso');
  assert.ok(!/^\s*[A-G][#b]?m?\s*$/m.test(t.letra), 'letra sem acordes');
});

test('página colada inteira: acha título, artista, tom, capo, repetição e tira o que não é música', () => {
  const r = musica(PAGINA), m = r.musica;
  assert.equal(m.titulo, 'Manhã de Teste');
  assert.equal(m.artista, 'Grupo Inventado');
  assert.equal(m.tom, 'A');
  assert.equal(m.capo, 2);
  assert.deepEqual(m.secoes.map(s => s.tipo), ['intro', 'verso', 'refrao']);
  assert.deepEqual(m.ordem.map(o => o.secao), ['s1', 's2', 's3', 's2', 's3']);
  assert.ok(m.confianca.titulo < 0.7, 'título por posição pede revisão');
  const t = N.paraTexto(m);
  assert.equal(t.cifra.match(/A janela abre/g).length, 1, 'não repete estrofe igual');
  assert.match(t.cifra, /^Capo na 2ª casa\n\n/);
  assert.match(t.cifra, /\nA             E\nA janela abre devagar/, 'recuo da página sai sem desalinhar');
  assert.ok(!/exibições|Composição/.test(t.cifra));
  assert.ok(r.ignorados.some(x => /exibições/.test(x)), 'o que saiu fica à vista');
});

test('refrão colado na estrofe e repetido depois aparece uma vez só', () => {
  const coro = 'C        G\nRio de pedra clara\nD\nManhã que responde';
  const m = musica(`G\nFolha azul no vento\nEm\nSobre o telhado\n${coro}\n\nG\nBarco que passa\nEm\nPela janela\n\n${coro}`).musica;
  assert.equal(m.ordem.length, 4);
  assert.equal(m.ordem[1].secao, m.ordem[3].secao);
  assert.equal(N.paraTexto(m).cifra.match(/Rio de pedra clara/g).length, 1);
  assert.equal(linhas(m).length, 6);
});

test('letra com palavra de menu não é apagada', () => {
  const m = musica('G\nVamos compartilhar o pão\nD\nComentários do coração').musica;
  assert.equal(linhas(m).length, 2);
});

test('linha com acorde estranho é marcada e o resto segue', () => {
  const r = musica('C   G   Am  F\nprimeira linha\nC   G   Hx\nsegunda linha\nF\nterceira linha');
  assert.equal(r.avisos.length, 1);
  assert.match(r.avisos[0].motivo, /^Não consegui interpretar este trecho: Hx/);
  assert.equal(linhas(r.musica).length, 3);
  assert.match(N.paraTexto(r.musica).cifra, /C   G   Hx\nsegunda linha/);
});

test('transpõe sustenidos, bemóis, baixo e acordes compostos, e volta ao original', () => {
  assert.equal(N.transporAcorde('C', 2), 'D');
  assert.equal(N.transporAcorde('Am', 2), 'Bm');
  assert.equal(N.transporAcorde('Bb', 2), 'C');
  assert.equal(N.transporAcorde('A/C#', 1), 'A#/D');
  assert.equal(N.transporAcorde('Ebm7(b5)', 2), 'Fm7(b5)');
  assert.equal(N.transporTom('C', 5), 'F');
  assert.equal(N.transporTom('Am', 1), 'Bbm');
  const base = musica('D/F#        G7(9)     Bb°\numa linha qualquer de teste').musica;
  const ida = N.transpor(base, 3);
  assert.deepEqual(linhas(ida)[0].acordes.map(a => a.a), [3, 3, 3].map((p, i) => N.transporAcorde(['D/F#', 'G7(9)', 'Bb°'][i], p, linhas(ida)[0].acordes[i].a.includes('b'))));
  assert.deepEqual(linhas(ida)[0].acordes.map(a => a.pos), linhas(base)[0].acordes.map(a => a.pos));
  assert.deepEqual(N.transpor(base, 0).secoes, base.secoes);
});

test('transposição acerta todos os acordes nos 12 tons, conferida pelas funções do app', () => {
  const A = app(), m = musica(PAGINA.replace('D        E\nVem o sol', 'D/F#     E7(4)    | F#m7 |  (2x)\nVem o sol')).musica;
  const original = acordesDoApp(A, N.paraTexto(m).cifra);
  assert.ok(original.length >= 10);
  for (let p = 1; p < 12; p++) {
    const daqui = acordesDoApp(A, N.paraTexto(N.transpor(m, p)).cifra);
    assert.deepEqual(daqui, acordesDoApp(A, N.paraTexto(m).cifra, p), 'passos ' + p);
  }
});

test('o texto gravado é lido pelo banco e reconhecido pelo app', () => {
  const A = app(), D = admin();
  const { musica: m, ajustes } = musica('C7/9       B°       Bø   F7M\numa frase de teste aqui');
  assert.equal(ajustes.length, 3);
  const t = N.paraTexto(m);
  assert.ok(A.isChord(t.cifra.split('\n')[0]), t.cifra);
  const [s] = D.parseSongs(D.songsToRaw([{ title: 'Prova', artist: 'X', content: t.cifra, letra: t.letra }]));
  assert.equal(s.content, t.cifra);
  assert.equal(s.letra, t.letra);
  assert.equal(s.artist, 'X');
});

test('música já no banco fica idêntica ao abrir e transpor mexe só nos acordes', () => {
  const texto = 'Intro: G  D  (2x)\n\nRefrão:\n| G  |  D/F# |\nlinha um do teste\n(volta D Em)\n\n\nG\nlinha um do teste\nFinal:\nC9  (Solo) G';
  const m = N.interpretar(texto, { integral: true }).musica;
  assert.equal(N.paraTexto(m).cifra, texto.replace('\n\n\n', '\n\n'));
  assert.match(N.paraTexto(N.transpor(m, 2)).cifra, /^Intro: A  E  \(2x\)\n\nRefrão:\n\| A  \|  E\/G# \|\nlinha um do teste\n\(volta D Em\)/, 'anotação fica como o app trata');
});

test('estrutura em JSON vai e volta', () => {
  const { musica: m } = musica(PAGINA);
  const r = N.deJSON(JSON.stringify(m));
  assert.ok(!r.erro);
  assert.equal(N.paraTexto(r.musica).cifra, N.paraTexto(m).cifra);
  assert.ok(N.deJSON('{"x":1}').erro);
  assert.ok(N.deJSON('não é json').erro);
});

test('avisa música repetida por título, artista ou letra', () => {
  const { musica: m } = musica(PAGINA);
  const banco = [{ title: 'manha de teste (verificado)', artist: 'Grupo Inventado', content: '' },
    { title: 'Outro Nome', artist: '', content: '', letra: N.paraTexto(m).letra }, { title: 'Nada a ver', content: 'G\noutra coisa', letra: 'outra coisa bem diferente daqui' }];
  const r = N.parecidas(m, banco);
  assert.deepEqual(r.map(x => x.titulo), ['manha de teste (verificado)', 'Outro Nome']);
  assert.ok(r[0].mesmoTitulo && r[0].mesmoArtista);
  assert.ok(r[1].conteudo >= 60);
});

test('entrada vazia, enorme ou sem música é recusada', () => {
  for (const t of ['', '   \n ', 'a'.repeat(200001)]) assert.ok(N.interpretar(t).erro);
});

// zip mínimo com um só arquivo comprimido, como um DOCX
function docx(xml) {
  const nome = Buffer.from('word/document.xml'), cru = Buffer.from(xml), dados = deflateRawSync(cru);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(8, 8); local.writeUInt32LE(dados.length, 18); local.writeUInt16LE(nome.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(8, 10); central.writeUInt32LE(dados.length, 20); central.writeUInt16LE(nome.length, 28);
  const fim = Buffer.alloc(22); fim.writeUInt32LE(0x06054b50, 0); fim.writeUInt16LE(1, 10); fim.writeUInt32LE(30 + nome.length + dados.length, 16);
  return Buffer.concat([local, nome, dados, central, nome, fim]);
}

test('lê DOCX e TXT antigo do Windows', async () => {
  const p = t => `<w:p><w:r><w:t xml:space="preserve">${t}</w:t></w:r></w:p>`;
  const xml = `<w:document><w:body>${p('C          G')}${p('Tu és fiel &amp; bom')}<w:p/></w:body></w:document>`;
  const arq = (nome, bytes) => ({ name: nome, size: bytes.length, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length) });
  assert.equal((await F.ler(arq('m.docx', docx(xml)))).texto, 'C          G\nTu és fiel & bom\n');
  assert.equal((await F.ler(arq('m.txt', Buffer.from('Não', 'latin1')))).texto, 'Não');
  await assert.rejects(F.ler(arq('velho.doc', Buffer.from('x'))), /\.docx/);
});

test('PDF: monta as linhas mantendo a coluna dos acordes', () => {
  const item = (str, x, y) => ({ str, width: str.length * 6, transform: [1, 0, 0, 1, x, y] });
  const t = F.linhasDaPagina([item('C', 50, 700), item('G', 50 + 11 * 6, 700), item('Tu és fiel Senhor', 50, 688), item('fim', 50, 640)]);
  assert.equal(t, 'C          G\nTu és fiel Senhor\n\nfim');
});
