// Ponta a ponta no admin de verdade, com Firebase e GitHub falsos e sem internet.
// Uso: node testes/importador/navegador.mjs      (fotos em PASTA_TESTE, se definida)
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, acordesDoApp } from './app.mjs';

const ADMIN = fileURLToPath(new URL('../../Cifrei Admin/', import.meta.url));
const BASE = process.env.PASTA_TESTE || os.tmpdir();
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const DBG = 9391, BANCO = 'ac2d9ca53f29fa99ac1c5f4be584b2b1';
const dorme = ms => new Promise(r => setTimeout(r, ms));

// ── dados de mentira (letras inventadas) ──
const SOLTA = 'Barco de Papel\n\n[ARTIST:Coral Fictício]\n\nG        D\numa linha antiga guardada';
let gist = `${SOLTA}\n\n--END--\n\nZimbro (verificado)\n\nC\noutra linha que não muda\n\n--END--\n`;
let falharGist = false, gravacoes = 0;
const LISTA = 'Manhã de Teste\n[ARTIST:Grupo Inventado]\n(cifra pendente)\n\n--END--\n';
const PAGINA = ['Favoritar', 'Manhã de Teste', 'Grupo Inventado', 'Tom: A', '', '[Intro] A  E  F#m  D', '',
  '[Primeira Parte]', 'A             E', 'A janela abre devagar', 'F#m            D', 'O quintal acorda em paz', '',
  '[Refrão]', 'D/F#     E7', 'Vem o sol', '', '1.234 exibições'].join('\n');

// ── Firebase falso: guarda no localStorage e recusa o que o Firestore recusaria ──
const FIRESTORE = `
const ler = () => JSON.parse(localStorage.getItem('falso_db') || 'null') || { 'salas/setlist_musico': { setlistContent: ${JSON.stringify(LISTA)}, ts: Date.now(), marcas: {} } };
const gravar = d => localStorage.setItem('falso_db', JSON.stringify(d));
const valida = (v, dentroDeLista) => {
  if (v === undefined) throw new Error('Firestore não aceita undefined');
  if (Array.isArray(v)) { if (dentroDeLista) throw new Error('Firestore não aceita lista dentro de lista'); v.forEach(x => valida(x, true)); }
  else if (v && typeof v === 'object') Object.values(v).forEach(x => valida(x, false));
};
const ref = (_, ...p) => ({ path: p.join('/') });
const foto = (path, d) => ({ id: path.split('/').pop(), exists: () => d !== undefined, data: () => d && JSON.parse(JSON.stringify(d)) });
const lista = c => { const docs = Object.entries(ler()).filter(([k]) => k.startsWith(c.path + '/') && !k.slice(c.path.length + 1).includes('/')).map(([k, d]) => foto(k, d));
  return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f), docChanges: () => [] }; };
export const getFirestore = () => ({}), doc = ref, collection = ref, query = c => c, where = () => ({}), orderBy = () => ({}), limit = () => ({});
export const getDoc = async r => foto(r.path, ler()[r.path]);
export const getDocs = async c => lista(c);
export const setDoc = async (r, v, o) => { valida(v); const d = ler(); d[r.path] = o && o.merge ? { ...d[r.path], ...v } : v; gravar(d); };
export const updateDoc = (r, v) => setDoc(r, v, { merge: true });
export const addDoc = async (c, v) => setDoc({ path: c.path + '/' + Math.random().toString(36).slice(2) }, v);
export const deleteDoc = async r => { const d = ler(); delete d[r.path]; gravar(d); };
export const onSnapshot = (r, ok) => { setTimeout(() => ok(r.path.split('/').length % 2 ? lista(r) : foto(r.path, ler()[r.path])), 30); return () => {}; };
export const runTransaction = async (_, fn) => { const sets = []; const r = await fn({ get: getDoc, set: (ref, v, o) => sets.push([ref, v, o]) }); for (const s of sets) await setDoc(...s); return r; };
export const serverTimestamp = () => Date.now();
`;
const MODULOS = {
  'firebase-app.js': "export const initializeApp = (c, name) => ({ name }), getApps = () => [], getApp = () => ({});",
  'firebase-auth.js': "export const getAuth = () => ({ currentUser: null }), signInAnonymously = async () => ({});",
  'firebase-firestore.js': FIRESTORE
};

let proc, perfil, fechar, falhas = 0, feitos = 0;
function limpar() {
  if (!perfil) return;
  proc?.kill();
  // o Windows demora a soltar os arquivos do Edge: insistir até a pasta sumir
  for (let i = 0; i < 20 && fs.existsSync(perfil); i++) {
    spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(perfil)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -Confirm:$false -ErrorAction SilentlyContinue }`], { stdio: 'ignore' });
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
    try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch {}
  }
  if (fs.existsSync(perfil)) { console.log('ATENÇÃO: perfil não foi apagado: ' + perfil); process.exitCode = 1; }
  else console.log('perfil de teste apagado');
  perfil = null;
}
process.on('exit', limpar);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
setTimeout(() => { console.log('prazo do teste esgotado'); process.exit(1); }, 120000).unref();

const ok = (cond, nome, extra = '') => { feitos++; if (!cond) falhas++; console.log((cond ? '✔ ' : '✖ ') + nome + (cond || !extra ? '' : ' → ' + extra)); };

try {
  perfil = fs.mkdtempSync(path.join(BASE, 'cifrei-imp-'));
  proc = spawn(EDGE, ['--headless=new', '--disable-gpu', `--remote-debugging-port=${DBG}`, `--user-data-dir=${perfil}`, '--no-first-run',
    '--disable-component-update', '--disk-cache-size=1048576', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', 'about:blank'], { stdio: 'ignore' });
  let alvo;
  for (let i = 0; i < 40 && !alvo; i++) { await dorme(250); alvo = await fetch(`http://127.0.0.1:${DBG}/json/new?about:blank`, { method: 'PUT' }).then(r => r.json()).catch(() => null); }
  const ws = new WebSocket(alvo.webSocketDebuggerUrl); await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
  let id = 0; const pend = new Map(), erros = [], perguntas = [];
  const cdp = (method, params = {}) => new Promise(a => { pend.set(++id, a); ws.send(JSON.stringify({ id, method, params })); });
  fechar = () => Promise.race([cdp('Browser.close'), dorme(2000)]); // fechar direito solta os arquivos do perfil

  const cors = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }];
  const responder = (requestId, codigo, corpo, tipo = 'application/json') => cdp('Fetch.fulfillRequest',
    { requestId, responseCode: codigo, responseHeaders: [...cors, { name: 'Content-Type', value: tipo }], body: Buffer.from(corpo).toString('base64') });
  function atender({ requestId, request }) {
    const u = new URL(request.url);
    if (u.host === 'admin.test') {
      const f = path.join(ADMIN, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
      if (!f.startsWith(path.resolve(ADMIN)) || !fs.existsSync(f)) return responder(requestId, 404, '');
      return responder(requestId, 200, fs.readFileSync(f), f.endsWith('.html') ? 'text/html; charset=utf-8' : f.endsWith('.js') ? 'text/javascript; charset=utf-8' : f.endsWith('.png') ? 'image/png' : 'application/json');
    }
    const modulo = u.host === 'www.gstatic.com' && MODULOS[u.pathname.split('/').pop()];
    if (modulo) return responder(requestId, 200, modulo, 'text/javascript; charset=utf-8');
    if (u.host === 'api.github.com' && u.pathname.startsWith('/gists/')) {
      if (request.method === 'OPTIONS') return responder(requestId, 204, '');
      const ehBanco = u.pathname.endsWith(BANCO);
      if (request.method === 'PATCH') {
        if (falharGist) return responder(requestId, 500, '{}');
        if (ehBanco) { gist = Object.values(JSON.parse(request.postData).files)[0].content; gravacoes++; }
        return responder(requestId, 200, '{}');
      }
      return responder(requestId, 200, JSON.stringify({ files: { 'a.txt': { content: ehBanco ? gist : LISTA, truncated: false } } }));
    }
    return cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
  }
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) return pend.get(d.id)?.(d);
    if (d.method === 'Fetch.requestPaused') atender(d.params);
    if (d.method === 'Runtime.exceptionThrown') erros.push((d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text).slice(0, 200));
    if (d.method === 'Page.javascriptDialogOpening') { perguntas.push(d.params.message); cdp('Page.handleJavaScriptDialog', { accept: true }); }
  };
  await cdp('Runtime.enable'); await cdp('Page.enable'); await cdp('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
  await cdp('Page.addScriptToEvaluateOnNewDocument', { source: `if (location.host === 'admin.test') { sessionStorage.setItem('adm_session','ok'); sessionStorage.setItem('adm_usuario', JSON.stringify({ nome: 'Teste', login: 't' })); localStorage.setItem('adm_token','falso'); localStorage.setItem('adm_onboarding_done','1'); }` });

  const js = async e => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description?.slice(0, 300) + ' em ' + e.slice(0, 80)); return r.result?.result?.value; };
  const esperar = async (e, ms = 8000) => { for (let t = 0; t < ms; t += 150) { if (await js(e).catch(() => false)) return true; await dorme(150); } return false; };
  const abrirPainel = async () => { await cdp('Page.navigate', { url: 'http://admin.test/' }); await esperar(`typeof ADM !== 'undefined' && ADM.bancoCarregado && !!window._fbTransacao`); await js(`goToPage('importar')`); };
  const foto = async nome => { if (!process.env.PASTA_TESTE) return; const r = await cdp('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(BASE, nome + '.png'), Buffer.from(r.result.data, 'base64')); };
  const tela = () => js(`document.getElementById('importador').innerText`);
  const clicar = acao => js(`document.querySelector('#importador [data-acao="${acao}"]').click()`);
  const digitar = (seletor, valor) => js(`(() => { const e = document.querySelector('#importador ' + ${JSON.stringify(seletor)}); e.focus(); e.value = ${JSON.stringify(valor)}; e.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const valor = seletor => js(`document.querySelector('#importador ' + ${JSON.stringify(seletor)}).value`);
  const colar = async texto => { await digitar('#imp-texto', texto); await js(`document.getElementById('imp-ir').click()`); };
  const listaAtual = () => js(`JSON.parse(localStorage.getItem('falso_db'))['salas/setlist_musico'].setlistContent`);
  const salvar = async () => { await clicar('salvar'); return esperar(`/Salva:/.test(document.getElementById('importador').innerText) || !!document.querySelector('#imp-duplicada .imp-caixa')`); };

  await cdp('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await abrirPainel();
  ok(await js(`!!document.getElementById('imp-texto')`), 'tela de importação aparece no painel');

  // 1-9: fornecer, importar, identificar, revisar
  await colar(PAGINA);
  ok(await valor('#imp-titulo') === 'Manhã de Teste' && await valor('#imp-artista') === 'Grupo Inventado', 'identifica título e artista');
  ok(await valor('#imp-tom') === 'A', 'identifica o tom');
  ok(await js(`[...document.querySelectorAll('#importador [data-tipo]')].map(e => e.value).join()`) === 'intro,verso,refrao', 'identifica as seções');
  ok(/revisão necessária/i.test(await tela()), 'pede revisão onde a confiança é baixa');
  ok(/deixada\(s\) de fora/.test(await tela()), 'mostra o que ficou de fora');
  await foto('importar-revisao');
  await digitar('.imp-secao[data-i="1"] .imp-linha[data-l="0"] [data-campo="texto"]', 'A janela abre bem devagar');
  await digitar('.imp-secao[data-i="2"] .imp-linha[data-l="0"] [data-campo="acordes"]', 'D/F#     Hx');
  ok(await js(`document.querySelector('#importador .imp-secao[data-i="2"] .imp-linha').classList.contains('duvida')`), 'marca acorde que não entende');
  await digitar('.imp-secao[data-i="2"] .imp-linha[data-l="0"] [data-campo="acordes"]', 'D/F#     E7');
  // mover acorde com o botão
  await js(`(() => { const e = document.querySelector('#importador .imp-secao[data-i="2"] [data-campo="acordes"]'); e.focus(); e.setSelectionRange(10, 10); e.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); document.querySelector('#importador .imp-secao[data-i="2"] [data-acao="dir"]').click(); })()`);
  ok(await valor('.imp-secao[data-i="2"] [data-campo="acordes"]') === 'D/F#      E7', 'move o acorde uma coluna');
  // duplicar, reordenar e excluir seção
  await js(`document.querySelector('#importador .imp-secao[data-i="2"] [data-acao="duplica"]').click()`);
  await js(`document.querySelector('#importador .imp-secao[data-i="3"] [data-acao="sobe"]').click()`);
  ok(await js(`document.querySelectorAll('#importador .imp-secao').length`) === 4, 'duplica e reordena seção');
  await js(`document.querySelector('#importador .imp-secao[data-i="2"] [data-acao="apaga"]').click()`);
  ok(await js(`document.querySelectorAll('#importador .imp-secao').length`) === 3, 'exclui seção');

  // 10: salvar (a música está pendente na lista da semana)
  const antes = gist;
  ok(await salvar(), 'salva');
  ok(gist.includes('Manhã de Teste') && gist.includes('A janela abre bem devagar') && gist.includes('D/F#      E7'), 'grava no banco com as correções', gist.slice(0, 200));
  ok(antes.split('--END--').slice(0, -1).every(b => gist.includes(b.trim())), 'não mexe nas outras músicas do banco');
  const doc = await js(`JSON.parse(localStorage.getItem('falso_db'))['salas/cifra_manha-de-teste']`);
  ok(doc?.versaoAtual === 1 && doc.versoes[0].musica.secoes.length === 3, 'grava a estrutura em versões');
  ok((await listaAtual()).includes('A janela abre bem devagar') && !(await listaAtual()).includes('cifra pendente'), 'preenche a música pendente na lista da semana');
  ok(/preenchi lá também/.test(await tela()), 'avisa que preencheu a lista');

  // 11-13: abrir de novo (depois de recarregar), transpor, salvar
  await abrirPainel();
  await js(`(() => { const e = document.getElementById('imp-banco'); e.value = 'Manhã de Teste'; e.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  ok(await esperar(`!!document.querySelector('#importador [data-tipo]')`), 'abre de novo depois de recarregar');
  ok(await js(`[...document.querySelectorAll('#importador [data-tipo]')].map(e => e.value).join()`) === 'intro,verso,refrao', 'seções voltam como foram salvas');
  const A = app();
  const bloco = () => gist.split('--END--').find(b => b.trim().startsWith('Manhã de Teste')).replace(/\[LETRA\][\s\S]*\[\/LETRA\]/, '');
  const original = bloco();
  await clicar('tp-mais'); await clicar('tp-mais');
  ok(await valor('#imp-tom') === 'B', 'o tom muda para B');
  ok(await salvar(), 'salva transposta');
  ok(acordesDoApp(A, bloco()).join() === acordesDoApp(A, original, 2).join() && acordesDoApp(A, bloco()).length >= 8, 'todos os acordes transpostos, igual ao app');
  ok((await listaAtual()).includes('B             F#'), 'a lista da semana recebe o tom novo');

  // só metadados: a cifra não muda
  await js(`window.CifreiImportador.abrir('Barco de Papel')`);
  await esperar(`!!document.querySelector('#importador #imp-linkYT')`);
  await digitar('#imp-linkYT', 'https://youtu.be/exemplo');
  await salvar();
  ok(gist.includes('[LINK_YT:https://youtu.be/exemplo]') && gist.includes('G        D\numa linha antiga guardada') && !/antiga guardada\n\n\[LETRA\]/.test(gist), 'mudar só o link não mexe na cifra nem inventa letra', gist);

  // duplicidade
  await clicar('outra'); await colar(PAGINA); await salvar();
  ok(/já está cadastrada/.test(await tela()), 'avisa música repetida');
  await foto('importar-repetida');
  await clicar('nova-versao');
  ok(await esperar(`/Salva: Manhã de Teste \\(versão 2\\)/.test(document.getElementById('importador').innerText)`), 'cria nova versão');

  // falha do GitHub: nada se perde
  await clicar('outra'); await colar('Outra Prova\n\nC   G\nlinha de prova da falha');
  falharGist = true; const antesDaFalha = gist;
  await clicar('salvar'); await dorme(1500);
  ok(gist === antesDaFalha && await valor('#imp-titulo') === 'Outra Prova' && !(await js(`ADM.banco.some(s => s.title === 'Outra Prova')`)), 'falha ao salvar não perde o trabalho nem suja o banco');
  falharGist = false;
  await clicar('salvar-lista'); await dorme(2500);
  ok(await js(`ADM.setlist.some(s => s.title === 'Outra Prova')`) && await js(`document.getElementById('page-setlist').classList.contains('active')`), 'leva para a lista da semana para conferir');

  // texto malicioso não vira HTML
  await js(`goToPage('importar')`); await js(`window.CifreiImportador.importarTexto('<img src=x onerror=window.__xss=1>\\nArtista\\n\\nC  G\\n<b onmouseover=1>linha</b>')`);
  await dorme(500);
  ok(!(await js(`!!window.__xss`)) && !(await js(`!!document.querySelector('#importador img, #importador b')`)), 'conteúdo colado nunca vira código na página');

  // celular
  await cdp('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await js(`window.CifreiImportador.importarTexto(${JSON.stringify(PAGINA)})`); await dorme(800);
  ok(await js(`document.documentElement.scrollWidth <= 391`), 'no celular não rola para o lado', String(await js(`document.documentElement.scrollWidth`)));
  await js(`document.querySelector('#importador .imp-secao').scrollIntoView()`); await dorme(400);
  await esperar(`!document.querySelector('.toast')`);
  ok(await js(`(() => { const b = document.querySelector('#importador [data-acao="salvar"]'), r = b.getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b; })()`), 'no celular o botão Salvar fica livre, sem nada por cima');
  await foto('importar-celular');

  ok(!erros.length, 'sem erro de script', erros.join(' | '));
} catch (e) { falhas++; console.log('ERRO NO TESTE: ' + e.message); }
if (fechar) { await fechar().catch(() => {}); await dorme(1000); }
console.log(`${feitos - falhas} de ${feitos} ok` + (falhas ? ` — ${falhas} FALHA(S)` : ''));
process.exit(falhas ? 1 : 0);
