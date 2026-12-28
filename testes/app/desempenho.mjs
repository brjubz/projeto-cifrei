// Tempos num celular fraco (processador 4× mais lento), com o banco do tamanho do de verdade.
// Uso: node testes/app/desempenho.mjs
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';

const ig = await abrirIgreja({ prazo: 300000 });
const mostrar = (nome, valor) => console.log(nome.padEnd(46), valor);
try {
  const gancho = "window.__longas = []; new PerformanceObserver(l => l.getEntries().forEach(e => __longas.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: true });";
  const ap = await ig.novoAparelho(PESSOAS[0], { tela: 'android', gancho });
  await dorme(3000);
  await ap.cdp('Emulation.setCPUThrottlingRate', { rate: 4 });
  const longas = async () => { const l = await ap.js('__longas.splice(0)'); return `travadas: ${l.length}, somando ${l.reduce((a, b) => a + b, 0)} ms (maior ${Math.max(0, ...l)} ms)`; };
  await longas();
  await ap.recarregar();
  await ap.ate("typeof window.iniciar === 'function'", 30000);
  await dorme(3000);
  mostrar('abrir o app: página pronta', await ap.js("Math.round(performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd) + ' ms'"));
  mostrar('abrir o app: primeira imagem na tela', await ap.js("Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime) + ' ms'"));
  mostrar('abrir o app', await longas());

  const cronometrar = async (nome, acao, pronto) => {
    const t = await ap.js(`(async()=>{ const t0 = performance.now(); ${acao}; while (!(${pronto})) await new Promise(r => setTimeout(r, 20)); await new Promise(r => requestAnimationFrame(() => setTimeout(r))); return Math.round(performance.now() - t0); })()`);
    await dorme(1200);
    mostrar(nome, t + ' ms — ' + await longas());
  };
  await cronometrar('tocar em repertório até a lista', "document.getElementById('start-card').click()", "getComputedStyle(document.getElementById('splash')).display === 'none' && document.querySelector('#view-list .song-body')");
  await cronometrar('abrir uma música', 'openSong(0)', "document.querySelector('#view-reader.active #cifra').textContent.length > 100");
  await cronometrar('próxima música', 'navSong(1)', 'S.idx === 1');
  await cronometrar('subir meio tom', 'adjTranspose(1)', 'S.tp === 1');
  await cronometrar('abrir o banco (540 músicas)', "leaveReader(); document.getElementById('nav-banco-btn').click()", "document.querySelectorAll('#view-banco.active .btn-add, #view-banco.active button').length > 10");
  const campo = await ap.js("document.querySelector('#view-banco input[type=search], #view-banco input[type=text], #view-banco input')?.id");
  for (const letra of ['l', 'lu', 'luz p']) await cronometrar(`busca no banco: "${letra}"`, `const e = document.getElementById('${campo}'); e.value = '${letra}'; e.dispatchEvent(new Event('input', { bubbles: true }))`, 'true');

  mostrar('memória usada', Math.round(await ap.js('performance.memory.usedJSHeapSize') / 1048576) + ' MB');
  mostrar('elementos na página', await ap.js("document.querySelectorAll('*').length"));
  mostrar('animações rodando sem parar (tela inicial)', await ap.js("(()=>{ voltarHome(); return new Promise(r => setTimeout(() => r(document.getAnimations().filter(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity).map(a => a.animationName || a.id).join(', ') || 'nenhuma'), 1500)); })()"));
  await ap.js("document.getElementById('start-card').click()"); await dorme(1500);
  await ap.js('openSong(0); 0'); await dorme(2500);
  mostrar('animações sem parar (lendo a cifra)', await ap.js("document.getAnimations().filter(a => a.playState === 'running' && a.effect.getTiming().iterations === Infinity && a.effect.target?.getClientRects().length && getComputedStyle(a.effect.target).visibility !== 'hidden').map(a => (a.animationName || '?') + '@' + (a.effect.target.id || a.effect.target.className)).join(', ') || 'nenhuma'"));
  await longas(); await dorme(6000);
  mostrar('6 s parado na cifra', await longas());
  const m = async () => Object.fromEntries((await ap.cdp('Performance.getMetrics')).result.metrics.map(x => [x.name, x.value]));
  await ap.cdp('Performance.enable'); const a = await m(); await dorme(8000); const b = await m();
  mostrar('processador ocupado parado na cifra', Math.round((b.TaskDuration - a.TaskDuration) / 8 * 100) + ' % (no aparelho lento)');
} finally { await ig.fechar(); }
