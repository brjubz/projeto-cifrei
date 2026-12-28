// As telas principais em seis tamanhos: foto de cada uma e aviso do que vaza para o lado
// ou de botão pequeno demais para o dedo. Uso: node testes/app/telas.mjs pasta-das-fotos
import fs from 'node:fs';
import path from 'node:path';
import { abrirIgreja, dorme, TELAS } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';

const saida = path.resolve(process.argv[2] || 'fotos-telas');
fs.mkdirSync(saida, { recursive: true });
const lista = "document.getElementById('start-card').click()";
const CENAS = {
  inicial: [],
  lista: [lista],
  cifra: [lista, 'openSong(0); 0'],
  menu: [lista, 'openSong(0); 0', 'toggleFab()'],
  banco: [lista, "document.getElementById('nav-banco-btn').click()"],
  pad: [lista, "document.getElementById('nav-pad-btn').click()"],
  afinador: [lista, "document.getElementById('nav-afinador-btn').click()"],
  escala: ["document.querySelector('[onclick*=abrirEscala]').click()"],
  som: ["document.querySelector('[onclick*=abrirSonoplastia]').click()"],
};
const medir = largura => `(()=>{
  const larg = ${largura}, vaza = [], pequenos = []; // no celular a janela cresce junto com o conteúdo: vale a largura do aparelho
  const visivel = e => { if (!e.getClientRects().length) return false; for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.visibility === 'hidden' || +s.opacity < .05) return false; } return true; };
  const cortado = e => { for (let n = e.parentElement; n && n !== document.body; n = n.parentElement) { if (/hidden|auto|scroll|clip/.test(getComputedStyle(n).overflowX)) return true; } return false; };
  for (const e of document.querySelectorAll('body *')) {
    const r = e.getBoundingClientRect();
    if (r.width && r.height && (r.right > larg + 2 || r.left < -2) && r.right > 0 && r.left < larg && visivel(e) && !cortado(e)) vaza.push(e.tagName + '#' + e.id + '.' + String(e.className).slice(0, 24) + ' ' + Math.round(r.left) + '→' + Math.round(r.right));
  }
  for (const e of document.querySelectorAll('button, [onclick], a[href], select')) {
    const r = e.getBoundingClientRect();
    if (visivel(e) && r.width > 0 && (r.width < 28 || r.height < 28) && !e.closest('.splash-footer') && getComputedStyle(e).pointerEvents !== 'none') pequenos.push((e.getAttribute('aria-label') || e.title || e.textContent || e.id || e.className).toString().replace(/\\s+/g, ' ').trim().slice(0, 22) + ' ' + Math.round(r.width) + '×' + Math.round(r.height));
  }
  return { rola: Math.max(document.documentElement.scrollWidth, innerWidth) - larg, vaza: [...new Set(vaza)].slice(0, 6), pequenos: [...new Set(pequenos)].slice(0, 8) };
})()`;

const ig = await abrirIgreja({ prazo: 500000 });
try {
  for (const tela of Object.keys(TELAS)) {
    const ap = await ig.novoAparelho({ ...PESSOAS[0], login: 'lia', nome: PESSOAS[0].nome }, { tela });
    for (const [cena, passos] of Object.entries(CENAS)) {
      await ap.recarregar();
      await ap.ate("typeof window.iniciar === 'function' && document.getElementById('start-card')", 15000);
      await dorme(500);
      for (const p of passos) { await ap.js(p); await ap.ate("getComputedStyle(document.getElementById('splash')).display === 'none' || !document.querySelector('#view-list.active')", 8000); await dorme(800); }
      await dorme(cena === 'inicial' ? 2000 : 900);
      await ap.foto(path.join(saida, `${tela}-${cena}.png`));
      const m = await ap.js(medir(TELAS[tela].width));
      if (m.rola > 1 || m.vaza.length || m.pequenos.length) console.log(`${tela.padEnd(10)} ${cena.padEnd(9)}${m.rola > 1 ? ' ROLA PARA O LADO ' + m.rola + 'px' : ''}${m.vaza.length ? ' | vaza: ' + m.vaza.join('; ') : ''}${m.pequenos.length ? ' | pequenos: ' + m.pequenos.join('; ') : ''}`);
    }
    if (ap.erros.length) console.log(tela, 'ERROS', ap.erros.slice(0, 3));
    await ap.cdp('Page.close').catch(() => {});
  }
  console.log('fotos em ' + saida);
} finally { await ig.fechar(); }
