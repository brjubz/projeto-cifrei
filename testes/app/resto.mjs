// Funções que o domingo não cobre: entrar com senha, tutorial, banco, leitor, pad, afinador,
// diagnóstico, perfil, avisos e abrir o app sem internet.
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS, SENHA } from './dados.mjs';

const ig = await abrirIgreja({ prazo: 500000 });
let total = 0, certos = 0;
const ok = (cond, nome, extra = '') => { total++; if (cond) certos++; console.log((cond ? '✔ ' : '✖ ') + nome + (cond ? '' : extra !== '' ? ' → ' + extra : '')); };
const bloco = async (nome, f) => { console.log('\n── ' + nome); try { await f(); } catch (e) { ok(false, 'o bloco parou', e.message.slice(0, 300)); } };
const [lia, bento] = PESSOAS;
const gancho = `window.__abertos = []; window.__sons = []; const _play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () { if (!__sons.includes(this)) __sons.push(this); return _play.call(this); };
  HTMLAnchorElement.prototype.click = function () { __abertos.push(this.download || this.href || 'link'); };`;
const entrar = async ap => { await ap.ate("typeof window.iniciar === 'function' && document.getElementById('start-card')", 15000); await dorme(500); await ap.js("document.getElementById('start-card').click()"); await ap.ate(`S.songs.length >= 6 && getComputedStyle(document.getElementById('splash')).display === 'none'`, 15000); await dorme(500); };
const visivel = sel => `(e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden' && +getComputedStyle(e).opacity > .05)(document.querySelector('${sel}'))`;

try {
  await bloco('entrar com login e senha num aparelho novo', async () => {
    const ap = await ig.novoAparelho(bento, { entrar: false });
    ok(await ap.ate(visivel('#bv-nome'), 15000), 'a tela de entrada aparece');
    await ap.digitar('#bv-nome', bento.login); await ap.digitar('#bv-codigo', 'senha-errada');
    await ap.tocar('#bv-btn');
    ok(await ap.ate(visivel('#bv-erro'), 10000), 'senha errada é recusada com mensagem', await ap.js("document.getElementById('bv-erro-txt')?.textContent"));
    await ap.digitar('#bv-codigo', SENHA);
    await ap.tocar('#bv-btn');
    ok(await ap.ate("localStorage.getItem('cifrei_username') === " + JSON.stringify(bento.nome) + " && !" + visivel('#bv-nome'), 12000), 'senha certa entra', await ap.js("localStorage.getItem('cifrei_username') + ' | ' + document.getElementById('bv-erro-txt')?.textContent"));
    ok(await ap.ate("/violão/i.test(localStorage.getItem('cifrei_instrumento') || '') && (localStorage.getItem('cifrei_perms') || '').includes('letra')", 4000), 'traz o instrumento e as permissões', await ap.js("localStorage.getItem('cifrei_instrumento') + ' ' + localStorage.getItem('cifrei_perms')"));
  });

  await bloco('tutorial da primeira vez', async () => {
    const ap = await ig.novoAparelho({ ...bento, login: 'novato', nome: 'Novato Teste' }, { tutorial: true });
    await dorme(2500);
    const passar = `(()=>{ const b = [...document.querySelectorAll('button')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && /^\\s*(próximo|avançar|entendi|começar|concluir|vamos|ok)/i.test(e.textContent)); if (!b.length) return false; b.at(-1).click(); return b.at(-1).textContent.trim(); })()`;
    await ap.ate(`[...document.querySelectorAll('button')].some(e => e.getClientRects().length && /^\\s*próximo/i.test(e.textContent))`, 12000);
    let passos = [], t;
    for (let i = 0; i < 15 && (t = await ap.js(passar)); i++) { passos.push(t); await dorme(700); }
    ok(passos.length > 0, 'o tutorial aparece e avança', passos.join(', '));
    ok(await ap.ate("localStorage.getItem('cifrei_tour_home') === '1'", 4000), 'termina e não volta a aparecer', passos.join(', '));
  });

  const a = await ig.novoAparelho(lia, { gancho });
  const b = await ig.novoAparelho({ ...PESSOAS[5] }, { gancho });
  await dorme(500);
  await bloco('aviso na tela inicial', async () => {
    ok(await a.ate("document.getElementById('home-aviso-texto')?.textContent.includes('aviso de teste') && " + visivel('#home-aviso-wrap'), 12000), 'o aviso do admin aparece');
    ok(await a.js("document.getElementById('home-aviso-link').href.startsWith('https://example.com')"), 'com o link');
  });
  await entrar(a); await entrar(b);

  await bloco('banco de músicas', async () => {
    await a.tocar('#nav-banco-btn');
    ok(await a.ate("document.querySelectorAll('#banco-list .banco-item').length >= 8", 10000), 'o banco abre');
    const primeira = await a.js("document.querySelector('#banco-list .banco-title').textContent.trim()");
    await a.tocar('#banco-paginacao button', { texto: '›' }); await dorme(900);
    ok(await a.js("document.querySelector('#banco-list .banco-title').textContent.trim()") !== primeira, 'próxima página mostra outras músicas');
    const alvo = await a.js("S.banco.find(s => !S.songs.some(x => x.title === s.title) && s.category !== 'Hinario').title");
    await a.digitar('#search-input', alvo.toLowerCase()); await dorme(400);
    ok(await a.js(`[...document.querySelectorAll('#banco-list .banco-title')].some(e => e.textContent.includes(${JSON.stringify(alvo)}))`), 'a busca acha pelo nome');
    await a.digitar('#search-input', 'zzzzqqq'); await dorme(300);
    ok(await a.js("document.getElementById('banco-list').textContent.includes('Nenhuma música')"), 'busca sem resultado avisa');
    await a.digitar('#search-input', alvo); await dorme(400);
    await a.tocar('#banco-list .banco-item .banco-title', { texto: alvo });
    ok(await a.ate("S.preview && document.querySelector('#view-reader.active #cifra').textContent.length > 50", 8000), 'tocar na música abre a prévia');
    await a.tocar('#preview-add-fab');
    ok(await b.ate(`S.songs.some(s => s.title === ${JSON.stringify(alvo)})`, 9000), 'adicionar pela prévia chega ao outro aparelho');
    await a.js(`removeSong(S.songs.findIndex(s => s.title === ${JSON.stringify(alvo)}))`); await dorme(500);
    await a.js(`(()=>{ const s = [...document.querySelectorAll('button')].find(e => e.getClientRects().length && /remover|apagar|sim/i.test(e.textContent) && e.closest('[id*=confirm],[class*=confirm],[class*=modal],[id*=modal]')); s?.click(); })()`);
    ok(await b.ate(`!S.songs.some(s => s.title === ${JSON.stringify(alvo)})`, 9000), 'e remover também chega');
    await a.js("leaveReader(); showView('banco')"); await dorme(600);
    await a.digitar('#search-input', ''); await dorme(300);
    const votada = await a.js("document.querySelector('#banco-list .banco-item .banco-title').textContent.trim()");
    const chaveVoto = 'votos_musicas/' + await a.js(`encodeURIComponent(S.bancoFiltrado.find(s => ${JSON.stringify(votada)}.startsWith(s.title)).title)`);
    await a.tocar('#banco-list .vote-btn'); await dorme(1500);
    ok(await a.js("document.querySelector('#banco-list .vote-btn').classList.contains('voted')"), 'o coração marca');
    ok(ig.servidor.ler(chaveVoto)?.total === 1, 'o voto chega ao banco', JSON.stringify(ig.servidor.ler(chaveVoto) || null));
    await a.tocar('.banco-tab-btn[data-cat="Hinario"]'); await dorme(600);
    ok(await a.js("S.bancoFiltrado.every(s => s.category === 'Hinario')"), 'aba Hinário mostra só hinos', await a.js("S.bancoFiltrado.length + ' itens'"));
    await a.tocar('.banco-tab-btn[data-cat="all"]');
    await a.js("showView('list')");
  });

  await bloco('leitor da cifra', async () => {
    await a.js('openSong(0); 0'); await dorme(1200);
    const fonte = () => a.js("parseFloat(getComputedStyle(document.querySelector('#cifra .cg, #cifra > *')).fontSize)");
    await a.js('toggleFab()'); await dorme(500);
    const antes = await fonte();
    await a.tocar('[onclick^="adjFont(.1)"]'); await a.tocar('[onclick^="adjFont(.1)"]'); await dorme(500);
    const maior = await fonte();
    ok(maior > antes, 'aumentar letra', antes + ' → ' + maior);
    await a.tocar('[onclick^="adjFont(-"]'); await dorme(400);
    ok(await fonte() < maior, 'diminuir letra');
    const altura = () => a.js("document.getElementById('cifra').scrollHeight");
    const h0 = await altura();
    await a.tocar('[onclick^="adjSpacing(.1)"]'); await a.tocar('[onclick^="adjSpacing(.1)"]'); await dorme(500);
    const h1 = await altura();
    ok(h1 > h0, 'aumentar o espaço entre as linhas', h0 + ' → ' + h1);
    await a.tocar('[onclick="adjTranspose(1)"]'); await dorme(400);
    ok(await a.js('S.tp === 1'), 'subir o tom');
    await a.tocar('[onclick="adjTranspose(-1)"]'); await dorme(400);
    ok(await a.js('S.tp === 0'), 'descer o tom');
    await a.js('S.fabOpen && toggleFab()'); await dorme(500);
    const acorde = '#cifra [data-chord]';
    ok(await a.js(`!!document.querySelector('${acorde}')`), 'acordes podem ser tocados');
    await a.tocar(acorde);
    ok(await a.ate("document.querySelector('#chord-popup .cp-svg svg') && " + visivel('#chord-popup'), 9000), 'tocar no acorde mostra o desenho no braço', await a.js("document.querySelector('#chord-popup .cp-svg')?.textContent"));
    await a.js("document.querySelector('#cifra').click()"); await a.js("document.body.click()"); await dorme(500);
    ok(!(await a.js(visivel('#chord-popup'))), 'tocar fora fecha o desenho');
    const cifraTxt = await a.js("document.getElementById('cifra').innerText");
    await a.js('toggleModoVocal()'); await dorme(900);
    const letraTxt = await a.js("document.getElementById('cifra').innerText");
    ok(letraTxt !== cifraTxt && letraTxt.length > 20, 'modo vocal mostra a letra');
    await a.js('toggleModoVocal()'); await dorme(900);
    ok(await a.js("document.getElementById('cifra').innerText") === cifraTxt, 'voltar ao modo cifra');
    await a.js('leaveReader()'); await dorme(600);
  });

  await bloco('baixar cifras e atualizar', async () => {
    await a.js('baixarCifrasSetlist()');
    ok(await a.ate('__abertos.length >= 1', 25000), 'baixar cifras como imagens gera o arquivo', await a.js("__abertos.join() + ' ' + document.getElementById('toast').textContent"));
    ok(await a.ate(visivel('#download-modal-close'), 40000), 'o download termina e oferece fechar', await a.js("document.getElementById('download-modal-desc').textContent"));
    await a.tocar('#download-modal-close'); await dorme(600);
    await a.tocar('#nav-refresh-btn');
    ok(await a.ate("/atualiz/i.test(document.getElementById('toast').textContent)", 10000), 'o botão atualizar responde', await a.js("document.getElementById('toast').textContent"));
  });

  await bloco('pad', async () => {
    await a.tocar('#nav-pad-btn'); await dorme(1500);
    const tocando = () => a.js("__sons.filter(s => !s.paused && s.volume > 0).map(s => decodeURIComponent(s.src.split('/').pop())).join()");
    ok(await a.ate("document.querySelectorAll('#pad-notas-grid button, #pad-notas-grid > *').length >= 12", 8000), 'as 12 notas aparecem');
    await a.tocar('#pad-notas-grid > *', { texto: 'C' }); await dorme(2500);
    ok((await tocando()).includes('C.mp3'), 'tocar uma nota toca o áudio dela', await tocando());
    await a.tocar('#pad-notas-grid > *', { texto: 'G' }); await dorme(6000);
    ok(await tocando() === 'G.mp3', 'trocar de nota passa só para a nova', await tocando());
    await a.digitar('#pad-volume', '20'); await dorme(600);
    ok(await a.js("__sons.filter(s => !s.paused).every(s => s.volume <= .25)"), 'o volume abaixa', await a.js("__sons.filter(s => !s.paused).map(s => s.volume).join()"));
    await a.js('pararPad && 0').catch(() => {});
    await a.tocar('#btn-pad-parar'); await dorme(5500);
    ok(await tocando() === '', 'parar silencia', await tocando());
    await a.js("fecharPad()").catch(() => {}); await dorme(500);
  });

  await bloco('afinador', async () => {
    await a.tocar('#nav-afinador-btn'); await dorme(900);
    ok(await a.js(visivel('#modal-afinador')), 'o afinador abre');
    const antes = await a.js("document.getElementById('modal-afinador').innerText");
    await a.tocar('#btn-afinador-toggle'); await dorme(2500);
    ok(await a.js("document.getElementById('modal-afinador').innerText") !== antes, 'liga o microfone', await a.js("document.getElementById('btn-afinador-toggle').textContent.trim()"));
    await a.tocar('#btn-afinador-toggle'); await dorme(600);
    await a.js('fecharAfinador()'); await dorme(500);
    ok(!(await a.js(visivel('#modal-afinador'))), 'e fecha');
  });

  await bloco('diagnóstico e perfil', async () => {
    await a.js('abrirDiagnostico()');
    ok(await a.ate("/Banco de músicas/.test(document.getElementById('diag-modal').innerText) && /músicas disponíveis/.test(document.getElementById('diag-modal').innerText)", 20000), 'o diagnóstico roda', (await a.js("document.getElementById('diag-modal').innerText")).slice(0, 300));
    console.log('   ' + (await a.js("document.getElementById('diag-modal').innerText")).replace(/\n+/g, ' · ').slice(0, 500));
    await a.js("document.getElementById('diag-modal').style.display = 'none'");
    await a.js('abrirModalPerfil()'); await dorme(600);
    ok(await a.js(visivel('#modal-perfil') + " && document.getElementById('perfil-nome-atual').textContent.includes('Lia')"), 'o perfil abre com o nome certo');
    await a.js("document.getElementById('modal-perfil').style.display = 'none'");
  });

  await bloco('abrir o app sem internet nenhuma', async () => {
    await a.ate("navigator.serviceWorker.controller !== null", 8000);
    await a.recarregar(); await dorme(3000); await entrar(a); await a.js('openSong(0); 0'); await dorme(1500);
    ig.servidor.fechar(); // cai tudo: site e banco
    await a.cdp('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await a.recarregar(); await dorme(1500);
    ok(await a.ate("typeof window.iniciar === 'function' && !!document.getElementById('start-card')", 20000), 'o app abre');
    await a.js("document.getElementById('start-card').click()");
    ok(await a.ate("document.querySelectorAll('#view-list .song-body').length >= 6", 20000), 'a lista da semana aparece', await a.js("document.querySelectorAll('#view-list .song-body').length"));
    await a.js('openSong(2); 0');
    ok(await a.ate("document.querySelector('#view-reader.active #cifra').textContent.length > 100", 15000), 'a cifra abre');
  });

  await bloco('erros', async () => {
    for (const ap of [a, b]) ok(ap.erros.length === 0, `${ap.nome} sem erro de programa`, ap.erros.slice(0, 3).join(' // '));
  });
  console.log(`\n${certos} de ${total} ok`);
} finally { await ig.fechar(); }
