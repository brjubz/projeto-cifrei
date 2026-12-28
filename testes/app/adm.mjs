// Painel do admin no banco falso: abre cada página em computador e celular, conta leituras,
// aponta erro, vazamento lateral e botão que dá erro. Uso: node testes/app/adm.mjs pasta-das-fotos
import fs from 'node:fs';
import path from 'node:path';
import { abrirIgreja, dorme, TELAS } from './igreja.mjs';

const saida = path.resolve(process.argv[2] || 'fotos-adm');
fs.mkdirSync(saida, { recursive: true });
const PAGINAS = ['dashboard', 'setlist', 'banco', 'avisos', 'usuarios', 'pads', 'importar', 'chamados', 'config', 'notificacoes', 'escalas', 'backup', 'ia'];
const gancho = `localStorage.setItem('adm_onboarding_done', '1'); sessionStorage.setItem('adm_session', 'ok'); sessionStorage.setItem('adm_usuario', JSON.stringify({ nome: 'Admin Teste', login: 'admin' }));
  window.__abertos = []; window.open = u => { __abertos.push(String(u)); return { closed: false, focus() {}, close() {}, document: { write() {}, close() {} } }; };
  HTMLAnchorElement.prototype.click = function () { __abertos.push(this.download || this.href || 'link'); };`;
const pessoa = { login: 'admin', nome: 'Admin Teste', instrumento: '' };

const ig = await abrirIgreja({ prazo: 2400000 });
const lidas = () => ig.servidor.uso.get('admin')?.leituras || 0;
try {
  for (const tela of process.argv[3] === 'botoes' ? [] : ['computador', 'celular']) {
    const ap = await ig.novoAparelho(pessoa, { tela, entrar: false, gancho, caminho: '/adm/' });
    ap.aceitar = false;
    let antes = 0;
    await ap.ate("document.getElementById('app').classList.contains('show')", 20000);
    await dorme(4000);
    if (tela === 'computador') console.log('abrir o painel: ' + (lidas() - antes) + ' leituras');
    for (const p of PAGINAS) {
      antes = lidas();
      const erros = ap.erros.length, avisos = ap.avisos.length;
      await ap.js(`goToPage('${p}')`); await dorme(1800);
      await ap.foto(path.join(saida, `${tela}-${p}.png`));
      const rola = await ap.js(`Math.max(document.documentElement.scrollWidth, innerWidth) - ${TELAS[tela].width}`);
      const novos = [...ap.erros.slice(erros), ...ap.avisos.slice(avisos).filter(a => a.startsWith('error'))];
      console.log(`${tela.padEnd(10)} ${p.padEnd(13)} leituras ${String(lidas() - antes).padStart(4)}${rola > 1 ? '  ROLA PARA O LADO ' + rola + 'px' : ''}${novos.length ? '  ' + novos.slice(0, 3).join(' // ').slice(0, 300) : ''}`);
    }
    await ap.cdp('Page.close').catch(() => {});
  }
  if (process.argv[3] !== 'paginas') {
  // todos os botões, uma vez cada
  const ap = await ig.novoAparelho(pessoa, { tela: 'computador', entrar: false, gancho, caminho: '/adm/' });
  ap.aceitar = false;
  const ALVOS = `[...document.querySelectorAll('.page.active button, .page.active [onclick], .page.active select, .page.active input[type=checkbox]')].filter(e => e.getClientRects().length && !e.disabled && getComputedStyle(e).visibility !== 'hidden')`;
  const ROTULO = `e => ((e.id ? '#' + e.id : '') + ' ' + (e.getAttribute('onclick') || '').slice(0, 40) + ' “' + (e.title || e.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 26) + '”').trim()`;
  const MARCA = `JSON.stringify([document.body.innerText.replace(/\\d/g, ''), [...document.querySelectorAll('[class],[style]')].map(e => (e.getAttribute('class') || '') + (e.getAttribute('style') || '').replace(/[\\d.]+/g, '')).join(), Object.keys(localStorage).map(k => k + localStorage[k].length).sort().join(), __abertos.length, [...document.querySelectorAll('input,select,textarea')].map(e => e.value + e.checked).join()])`;
  const ir = async p => { await ap.recarregar(); await ap.ate("document.getElementById('app')?.classList.contains('show')", 20000); await dorme(1200); await ap.js(`goToPage('${p}')`); await dorme(1200); };
  const problemas = [];
  for (const p of PAGINAS) {
    await ir(p);
    const nomes = await ap.js(`${ALVOS}.map(${ROTULO})`);
    const forma = n => n.replace(/\d+|'[^']*'|“.*”/g, '');
    let sujo = false, tocados = 0, semEfeito = 0;
    for (let i = 0; i < nomes.length; i++) {
      if (nomes.slice(0, i).filter(n => forma(n) === forma(nomes[i]) && forma(n).length > 3).length >= 1) continue;
      if (sujo) await ir(p);
      const erros = ap.erros.length, avisos = ap.avisos.length, perguntas = ap.perguntas.length, gravadas = ig.servidor.uso.get('admin')?.gravacoes || 0, gists = ap.gravouGist.length;
      const antes = await ap.js(MARCA);
      const achou = await ap.js(`(()=>{ const el = ${ALVOS}[${i}]; if (!el) return false; el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`).catch(e => e.message);
      if (achou !== true) { sujo = true; continue; }
      await dorme(700); tocados++;
      const mudou = (await ap.js(MARCA).catch(() => '')) !== antes || ap.perguntas.length > perguntas || (ig.servidor.uso.get('admin')?.gravacoes || 0) > gravadas || ap.gravouGist.length > gists;
      const novos = [...ap.erros.slice(erros), ...ap.avisos.slice(avisos).filter(a => a.startsWith('error'))];
      if (novos.length) problemas.push(`${p} | ${nomes[i]} | ${novos[0].slice(0, 220)}`);
      else if (!mudou) { semEfeito++; problemas.push(`${p} | ${nomes[i]} | sem efeito visível`); }
      sujo = mudou;
    }
    console.log(`${p.padEnd(13)} ${nomes.length} botões, ${tocados} tocados, ${semEfeito} sem efeito`);
  }
  console.log('\n' + (problemas.join('\n') || 'nenhum problema'));
  }
} finally { await ig.fechar(); }
