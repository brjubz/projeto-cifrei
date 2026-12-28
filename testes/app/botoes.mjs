// Toca em todos os botões de cada tela, um por vez, e aponta os que dão erro, ficam cobertos
// ou não fazem nada que se veja. Uso: node testes/app/botoes.mjs [telas...]
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';

const lista = "document.getElementById('start-card').click()";
const cifra = [lista, 'openSong(0); 0'];
const TELAS_APP = {
  inicial: [],
  lista: [lista],
  cifra,
  menu: [...cifra, 'toggleFab()'],
  notas: [...cifra, 'abrirPainelNotas()'],
  chamados: [...cifra, 'abrirPopupChamados()'],
  banco: [lista, "document.getElementById('nav-banco-btn').click()"],
  previa: [lista, "document.getElementById('nav-banco-btn').click()", "document.querySelector('#banco-list .banco-item').click()"],
  pad: [lista, "document.getElementById('nav-pad-btn').click()"],
  afinador: [lista, "document.getElementById('nav-afinador-btn').click()"],
  escala: ["document.querySelector('[onclick*=abrirEscala]').click()"],
  som: ["document.querySelector('[onclick*=abrirSonoplastia]').click()"],
};
const pedidas = process.argv.slice(2);

const gancho = `window.__abertos = []; window.open = u => { __abertos.push(String(u)); return { closed: false, focus() {}, close() {}, location: {} }; };
  navigator.share = () => { __abertos.push('compartilhar'); return Promise.resolve(); };
  try { navigator.clipboard.writeText = () => { __abertos.push('copiar'); return Promise.resolve(); }; } catch (e) {}
  HTMLAnchorElement.prototype.click = function () { __abertos.push(this.href || this.download || 'link'); };`;

const ALVOS = `[...document.querySelectorAll('button, [onclick], a[href], input[type=range], input[type=checkbox], input[type=file], select, summary')].filter(e => {
  if (!e.getClientRects().length || e.disabled) return false;
  for (let n = e; n && n.nodeType === 1; n = n.parentElement) { const s = getComputedStyle(n); if (s.visibility === 'hidden' || +s.opacity < .05 || s.pointerEvents === 'none') return false; }
  const r = e.getBoundingClientRect(); return r.width > 4 && r.height > 4 && r.right > 0 && r.left < innerWidth && (getComputedStyle(e).position !== 'fixed' || (r.bottom > 0 && r.top < innerHeight));
})`;
const ROTULO = `e => ((e.id ? '#' + e.id : '') + ' ' + (e.getAttribute('onclick') || '').slice(0, 46) + ' “' + (e.getAttribute('aria-label') || e.title || e.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 30) + '”').trim()`;
const MARCA = `JSON.stringify([document.body.innerText.replace(/\\d/g, ''), [...document.querySelectorAll('[class],[style]')].filter(e => !e.closest('svg,#splash .hw-ceu')).map(e => (e.getAttribute('class') || '') + (e.getAttribute('style') || '').replace(/[\\d.]+/g, '')).join(), Math.round(scrollY / 20), Object.keys(localStorage).sort().map(k => k + localStorage[k].length).join(), __abertos.length, !!document.fullscreenElement, [...document.querySelectorAll('input,select')].map(e => e.value + e.checked).join(), [...document.querySelectorAll('audio')].map(a => a.paused).join()])`;

const ig = await abrirIgreja({ prazo: 1500000 });
const problemas = [];
try {
  for (const [nome, passos] of Object.entries(TELAS_APP)) {
    if (pedidas.length && !pedidas.includes(nome)) continue;
    const ap = await ig.novoAparelho({ ...PESSOAS[0] }, { tela: 'celular', gancho });
    ap.aceitar = false; // perguntas "tem certeza?" são respondidas com não
    const ir = async () => {
      await ap.recarregar();
      await ap.ate("typeof window.iniciar === 'function' && document.getElementById('start-card')", 15000);
      await dorme(300);
      for (const p of passos) {
        await ap.js(p);
        await ap.ate("getComputedStyle(document.getElementById('splash')).display === 'none' || !document.querySelector('#view-list.active')", 8000);
        await dorme(700);
      }
      await dorme(500);
      if (quantos) await ap.ate(`${ALVOS}.length >= ${quantos}`, 6000); // as entradas animadas terminam
    };
    let quantos = 0;
    await ir(); await dorme(1500);
    const nomes = await ap.js(`${ALVOS}.map(${ROTULO})`);
    quantos = nomes.length;
    let sujo = false, semEfeito = 0, ok = 0;
    for (let i = 0; i < nomes.length; i++) {
      // o mesmo botão repetido em cada linha só precisa de duas provas
      const forma = n => n.replace(/\d+|'[^']*'|“.*”/g, '');
      if (nomes.slice(0, i).filter(n => forma(n) === forma(nomes[i]) && forma(n).length > 3).length >= 2) continue;
      if (sujo) await ir();
      sujo = false;
      const alvo = await ap.js(`(()=>{ const el = ${ALVOS}[${i}]; if (!el) return null; el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; const t = document.elementFromPoint(x, y); return { x, y, rotulo: (${ROTULO})(el), coberto: t && (t === el || el.contains(t) || t.contains(el)) ? '' : (t ? t.tagName + '#' + t.id + '.' + String(t.className).slice(0, 30) : 'fora da tela'), tipo: el.type, tam: Math.round(r.width) + 'x' + Math.round(r.height) }; })()`);
      if (!alvo) { problemas.push([nome, nomes[i], 'sumiu da tela antes do toque']); continue; }
      if (alvo.coberto) { problemas.push([nome, alvo.rotulo, 'coberto por ' + alvo.coberto]); continue; }
      if (alvo.tipo === 'file') continue;
      await dorme(200);
      const antes = await ap.js(MARCA), erros = ap.erros.length, avisos = ap.avisos.length, perguntas = ap.perguntas.length, gravado = JSON.stringify(ig.servidor.uso.get(ap.nome) || {}).length + ':' + (ig.servidor.uso.get(ap.nome)?.gravacoes || 0);
      await ap.cdp('Input.dispatchMouseEvent', { type: 'mousePressed', x: alvo.x, y: alvo.y, button: 'left', clickCount: 1 });
      await ap.cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', x: alvo.x, y: alvo.y, button: 'left', clickCount: 1 });
      await dorme(900);
      let depois; try { depois = await ap.js(MARCA); } catch { depois = 'saiu'; }
      const mudou = depois !== antes || ap.perguntas.length > perguntas || gravado !== JSON.stringify(ig.servidor.uso.get(ap.nome) || {}).length + ':' + (ig.servidor.uso.get(ap.nome)?.gravacoes || 0);
      if (ap.erros.length > erros) problemas.push([nome, alvo.rotulo, 'ERRO ' + ap.erros.at(-1)]);
      else if (ap.avisos.slice(avisos).some(a => a.startsWith('error'))) problemas.push([nome, alvo.rotulo, ap.avisos.at(-1)]);
      else if (!mudou) { semEfeito++; problemas.push([nome, alvo.rotulo, 'sem efeito visível']); }
      else ok++;
      sujo = mudou;
    }
    console.log(`${nome.padEnd(10)} ${nomes.length} botões, ${ok} responderam, ${semEfeito} sem efeito`);
    await ap.cdp('Page.close').catch(() => {});
  }
  console.log('\n' + (problemas.length ? problemas.map(p => p.join('  |  ')).join('\n') : 'nenhum problema'));
} finally { await ig.fechar(); }
