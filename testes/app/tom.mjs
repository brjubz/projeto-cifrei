// "Descobrir o tom": primeiro as contas, com músicas sintetizadas; depois a tela, num navegador
// ouvindo de verdade pelo microfone falso. Uso: node testes/app/tom.mjs [pasta-das-fotos]
import fs from 'node:fs';
import path from 'node:path';
import { musica, espectro, wav, TAXA, TAMANHO } from './tom-som.mjs';
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';

const fotos = process.argv[2];
let ok = 0, falhas = 0;
const conferir = (nome, certo, detalhe = '') => { if (certo) ok++; else falhas++; console.log((certo ? 'ok    ' : 'FALHOU ') + nome + (detalhe ? '  ' + detalhe : '')); };

const html = fs.readFileSync(new URL('../../Cifrei/index.html', import.meta.url), 'utf8');
const C = new Function(html.split('/* DT-NUCLEO-INICIO')[1].split('/* DT-NUCLEO-FIM */')[0].replace(/^[^\n]*\n/, '') + ';return _dtContas;')();

// ── contas ──
const ouvir = som => {
  const croma = new Array(12).fill(0), baixo = new Array(12).fill(0);
  let gx = 0, gy = 0, gw = 0;
  for (let i = 0; i + TAMANHO <= som.length; i += Math.round(TAXA * 0.3)) {
    const ps = C.picos(espectro(som, i), TAXA, TAMANHO);
    if (!ps.length) continue;
    const q = C.quadro(ps, gw && Math.hypot(gx, gy) / gw > 0.3 ? Math.atan2(gy, gx) / (2 * Math.PI) : 0);
    const total = q.croma.reduce((a, b) => a + b, 0);
    if (!total) continue;
    for (let k = 0; k < 12; k++) croma[k] += q.croma[k] / total;
    if (q.baixo >= 0) baixo[q.baixo] += 1;
    gx += q.gx / q.gw; gy += q.gy / q.gw; gw += 1;
  }
  return C.classificar(croma, baixo)[0];
};
const SEQUENCIAS = [
  { menor: false, graus: [0,4,5,3] }, { menor: false, graus: [5,3,0,4] }, { menor: false, graus: [3,0,4,5] },
  { menor: true, graus: [0,3,4,0] }, { menor: true, graus: [0,6,5,6] },
];
let casos = 0, notas = 0, exatos = 0;
const erradas = [];
for (let t = 0; t < 12; t++) for (const [n, s] of SEQUENCIAS.entries()) {
  const r = ouvir(musica({ tonica: t, menor: s.menor, graus: s.graus, voltas: 1, desafina: (t % 5 - 2) * 0.12, semente: t * 11 + n + 1 }));
  casos++;
  if (C.familia(r) === C.familia({ t, menor: s.menor })) notas++; else erradas.push(`${C.nomeTom({ t, menor: s.menor })} ouviu ${C.nomeTom(r)}`);
  if (r.t === t && r.menor === s.menor) exatos++;
}
conferir('24 tons: notas do tom certas', notas / casos >= 0.95, `${notas}/${casos} ${erradas.join(', ')}`);
conferir('24 tons: tônica exata', exatos / casos >= 0.7, `${exatos}/${casos}`);

const G = { t: 7, menor: false }, F = { t: 5, menor: false }, Em = { t: 4, menor: true }, Csm = { t: 1, menor: true };
const acordes = k => C.campo(k).join(' ');
conferir('campo harmônico de G', acordes(G) === 'G Am Bm C D Em F#°', acordes(G));
conferir('campo harmônico de F usa bemol', acordes(F) === 'F Gm Am Bb C Dm E°', acordes(F));
conferir('campo harmônico de Em', acordes(Em) === 'Em F#° G Am Bm C D', acordes(Em));
conferir('campo harmônico de C#m', acordes(Csm) === 'C#m D#° E F#m G#m A B', acordes(Csm));
const pent = k => C.penta(k).notas.map(n => n.nome).join(' ');
conferir('pentatônica de G', pent(G) === 'G A B D E', pent(G));
conferir('pentatônica de Em', pent(Em) === 'E G A B D', pent(Em));
conferir('casa do desenho 1 (G e C)', C.penta(G).casa === 12 && C.penta({ t: 0, menor: false }).casa === 5);

// ── som baixo (celular longe da caixa) e só ruído ──
const aoLonge = (som, ganho, extra) => {
  let r = 9;
  const chiado = () => { r ^= r << 13; r >>>= 0; r ^= r >> 17; r ^= r << 5; r >>>= 0; return r / 4294967296 - 0.5; };
  const s = som.map((x, i) => x * ganho + chiado() * 0.0003 + (extra ? extra(i) : 0));
  const croma = new Array(12).fill(0), baixo = new Array(12).fill(0);
  let tempo = 0;
  for (let i = 0; i + TAMANHO <= s.length; i += 5292) {
    const trecho = s.subarray(i, i + TAMANHO);
    if (Math.sqrt(trecho.reduce((a, x) => a + x * x, 0) / TAMANHO) < C.CORTE) continue;
    const ps = C.picos(espectro(s, i), TAXA, TAMANHO);
    if (!ps.length) continue;
    const q = C.quadro(ps, 0), total = q.croma.reduce((a, b) => a + b, 0);
    if (!total) continue;
    for (let k = 0; k < 12; k++) croma[k] += q.croma[k] / total;
    if (q.baixo >= 0) baixo[q.baixo] += 1;
    tempo += 0.12;
  }
  return tempo >= 6 && C.variado(croma) ? C.nomeTom(C.classificar(croma, baixo)[0]) : 'nenhum';
};
const cancao = musica({ tonica: 7, graus: [0,4,5,3], voltas: 2, semente: 3 });
for (const ganho of [0.03, 0.01, 0.003]) { const r = aoLonge(cancao, ganho); conferir(`música ${Math.round(1 / ganho)} vezes mais baixa ainda é ouvida`, r === 'G', r); }
const mudo = new Float32Array(cancao.length);
conferir('só chiado não inventa tom', aoLonge(mudo, 0) === 'nenhum');
const zumbido = aoLonge(mudo, 0, i => 0.01 * Math.sin(2 * Math.PI * 120 * i / TAXA) + 0.004 * Math.sin(2 * Math.PI * 180 * i / TAXA));
conferir('zumbido de tomada não inventa tom', zumbido === 'nenhum', zumbido);

// ── tela ──
const ig = await abrirIgreja({ audio: wav(musica({ tonica: 7, graus: [0,4,5,3], voltas: 3, semente: 3 })) });
try {
  const gancho = `window.__fluxos = []; const m = navigator.mediaDevices, pedir = m.getUserMedia.bind(m); m.getUserMedia = async c => { const s = await pedir(c); __fluxos.push(s); return s; };`;
  const vivos = "__fluxos.flatMap(s => s.getTracks()).filter(t => t.readyState === 'live').length";
  for (const tela of ['celular', 'android', 'pequeno', 'deitado', 'computador']) {
    const ap = await ig.novoAparelho({ ...PESSOAS[0] }, { tela, gancho });
    const texto = id => ap.js(`document.getElementById('${id}').textContent`);
    const foto = async nome => { if (fotos) await ap.foto(path.join(fotos, `tom-${tela}-${nome}.png`)); };
    await ap.ate("document.getElementById('start-card')", 15000);
    await dorme(500);
    await ap.tocar('#start-card');
    await ap.ate("document.getElementById('nav-afinador-btn')?.getClientRects().length", 10000);
    await dorme(1200);
    await ap.tocar('#nav-afinador-btn');
    await dorme(600);
    await foto('afinador');
    await ap.tocar('#btn-descobrir-tom');
    await dorme(600);
    conferir(`${tela}: abre a tela e fecha o afinador`, await ap.js("document.getElementById('modal-descobrir').style.display === 'flex' && document.getElementById('modal-afinador').style.display === 'none'"));
    await foto('parado');
    await ap.tocar('#dt-ligar');
    const achou = await ap.ate("/^(G|Em)/.test(document.getElementById('dt-tom').textContent)", 20000);
    conferir(`${tela}: descobre o tom pelo microfone`, achou, `${await texto('dt-tom')} · ${await ap.js('_DT.tempo.toFixed(1)')} s de som ouvido · ${await texto('dt-certeza')}`);
    await dorme(9000);
    const tom = await texto('dt-tom');
    conferir(`${tela}: continua no tom depois de 9 s`, /^(G|Em)/.test(tom), `${tom} / ${await texto('dt-certeza')}`);
    const campo = await texto('dt-campo');
    conferir(`${tela}: campo harmônico, pentatônica menor e escala maior`, campo === 'GAmBmCDEmF#°' && await texto('dt-penta') === 'Em' && await texto('dt-maior') === 'G' && await texto('dt-maior-notas') === 'G A B C D E F#', `${campo} / ${await texto('dt-penta')} / ${await texto('dt-maior')}`);
    conferir(`${tela}: mostra a nota atual`, await ap.ate("document.getElementById('dt-nota').textContent !== '—'", 4000), await texto('dt-nota'));
    const rola = () => ap.js("(() => { const p = document.querySelector('.dt-painel'); return `${p.scrollHeight - p.clientHeight}/${p.scrollWidth - p.clientWidth}`; })()");
    conferir(`${tela}: tudo na mesma tela, sem rolar`, await rola() === '0/0', await rola());
    const quadroDe = id => ap.js(`document.getElementById('${id}').toDataURL()`);
    for (const id of ['dt-roda', 'dt-espectro']) { const antes = await quadroDe(id); await dorme(350); conferir(`${tela}: ${id === 'dt-roda' ? 'a roda das notas' : 'o gráfico de frequências'} se mexe`, antes.length > 2000 && antes !== await quadroDe(id)); }
    conferir(`${tela}: mostra a frequência em Hz`, await ap.ate("/\\d,\\d Hz/.test(document.getElementById('dt-hz').textContent)", 4000), await texto('dt-hz'));
    conferir(`${tela}: desenho começa escondido`, await ap.js("document.getElementById('dt-desenho').hidden"));
    await foto('ouvindo');
    await ap.tocar('#dt-ver'); await dorme(400);
    conferir(`${tela}: "Ver desenho" mostra o braço`, await ap.js("!document.getElementById('dt-desenho').hidden && document.querySelectorAll('#dt-braco circle').length === 12"));
    conferir(`${tela}: com o desenho também não rola`, await rola() === '0/0', await rola());
    await foto('desenho');
    await ap.tocar('#dt-ver');
    await ap.js("(() => { const s = document.getElementById('dt-manual'); s.value = '5:0'; s.dispatchEvent(new Event('change')); })()");
    conferir(`${tela}: trocar o tom à mão`, (await texto('dt-campo')).includes('Bb') && await texto('dt-penta') === 'Dm' && (await texto('dt-certeza')).includes('Escolhido'), await texto('dt-tom'));
    await ap.js("(() => { const s = document.getElementById('dt-manual'); s.value = '4:1'; s.dispatchEvent(new Event('change')); })()");
    conferir(`${tela}: tom menor usa a própria pentatônica e a maior parente`, await texto('dt-penta') === 'Em' && await texto('dt-maior') === 'G');
    await ap.js("(() => { const s = document.getElementById('dt-manual'); s.value = ''; s.dispatchEvent(new Event('change')); })()");
    conferir(`${tela}: volta ao automático`, /^(G|Em)/.test(await texto('dt-tom')));
    await ap.tocar('#dt-zerar');
    conferir(`${tela}: "Outra música" limpa`, (await texto('dt-tom')) === '—');
    await ap.tocar('#dt-ligar');
    await dorme(300);
    conferir(`${tela}: "Parar" solta o microfone`, await ap.js(vivos) === 0);
    await ap.tocar('#dt-ligar'); await dorme(800);
    await ap.tocar('[onclick="fecharDescobrirTom()"]'); await dorme(300);
    conferir(`${tela}: fechar solta o microfone`, await ap.js(vivos) === 0);
    await ap.js("abrirDescobrirTom(); alternarDescobrirTom(); fecharDescobrirTom()"); await dorme(1200);
    conferir(`${tela}: fechar antes do microfone abrir não deixa ele ligado`, await ap.js(vivos) === 0);
    await ap.js("abrirDescobrirTom(); alternarDescobrirTom()"); await dorme(900);
    await ap.js("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))"); await dorme(300);
    conferir(`${tela}: tecla Esc fecha e solta o microfone`, await ap.js(vivos + " === 0 && document.getElementById('modal-descobrir').style.display === 'none'"));
    await ap.js("abrirDescobrirTom()"); await dorme(600);   // espera a animação de abrir
    await ap.tocar('[onclick="voltarAoAfinador()"]'); await dorme(600);
    await ap.tocar('#btn-afinador-toggle');
    conferir(`${tela}: o afinador continua funcionando`, await ap.ate("document.getElementById('afinador-nota').textContent.trim() !== '—'", 6000), await texto('afinador-nota'));
    await ap.tocar('#btn-afinador-toggle'); await dorme(300);
    conferir(`${tela}: sem erros no app`, !ap.erros.length, ap.erros.join(' | '));
    await ap.cdp('Page.close').catch(() => {});
  }
} finally { await ig.fechar(); }
// o mesmo pelo microfone do navegador, com a música bem baixa
const baixinho = await abrirIgreja({ audio: wav(musica({ tonica: 7, graus: [0,4,5,3], voltas: 3, semente: 3 }).map(x => x * 0.012)) });
try {
  const ap = await baixinho.novoAparelho({ ...PESSOAS[0] }, { tela: 'android' });
  await ap.ate("document.getElementById('start-card')", 15000); await dorme(500);
  await ap.tocar('#start-card');
  await ap.ate("document.getElementById('nav-afinador-btn')?.getClientRects().length", 10000); await dorme(1200);
  await ap.tocar('#nav-afinador-btn'); await dorme(600);
  await ap.tocar('#btn-descobrir-tom'); await dorme(600);
  await ap.tocar('#dt-ligar');
  const achou = await ap.ate("/^(G|Em)/.test(document.getElementById('dt-tom').textContent)", 30000);
  conferir('som baixo: descobre o tom pelo microfone', achou, `${await ap.js("document.getElementById('dt-tom').textContent")} · volume ${await ap.js('_DT.nivel.toFixed(4)')}`);
  if (fotos) await ap.foto(path.join(fotos, 'tom-baixo.png'));
  conferir('som baixo: sem erros no app', !ap.erros.length, ap.erros.join(' | '));
} finally { await baixinho.fechar(); }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
if (falhas) process.exitCode = 1;
