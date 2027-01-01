// Abre um Edge sem tela com vários "aparelhos" (um contexto separado por pessoa) sobre o banco falso.
// Nada sai para a internet além das bibliotecas públicas que o app carrega; Firestore e GitHub
// de verdade nem resolvem de nome, então teste nenhum consegue gravar em produção.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { criarServidor } from './servidor.mjs';
import { montarDados, SENHA } from './dados.mjs';

const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(p => fs.existsSync(p));
const PUBLICOS = ['cdn.jsdelivr.net', 'cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com', 'raw.githubusercontent.com', 'lh3.googleusercontent.com'];
export const dorme = ms => new Promise(r => setTimeout(r, ms));
const parar = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

export const TELAS = {
  celular: { width: 390, height: 844, scale: 3, mobile: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' },
  android: { width: 360, height: 740, scale: 3, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36' },
  pequeno: { width: 320, height: 568, scale: 2, mobile: true, ua: 'Mozilla/5.0 (Linux; Android 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/100.0 Mobile Safari/537.36' },
  deitado: { width: 844, height: 390, scale: 3, mobile: true },
  tablet: { width: 820, height: 1180, scale: 2, mobile: true },
  computador: { width: 1440, height: 900, scale: 1, mobile: false },
};

export async function abrirIgreja(opcoes = {}) {
  const dados = montarDados(opcoes);
  const servidor = await criarServidor({ documentos: dados.documentos, gists: dados.gists, latencia: opcoes.latencia });
  const perfil = fs.mkdtempSync(path.join(process.env.PASTA_TESTE || os.tmpdir(), 'cifrei-igreja-'));
  const tmp = path.join(perfil, 'tmp'); fs.mkdirSync(tmp);
  // opcoes.audio: um WAV que o microfone falso fica tocando (some junto com o perfil)
  const som = [];
  if (opcoes.audio) { const arquivo = path.join(perfil, 'som.wav'); fs.writeFileSync(arquivo, opcoes.audio); som.push(`--use-file-for-fake-audio-capture=${arquivo}`, '--disable-features=AudioServiceOutOfProcess,AudioServiceSandbox'); }
  const proc = spawn(EDGE, ['--headless=new', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run',
    '--disable-component-update', '--disk-cache-size=1048576', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', ...som,
    `--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, ${PUBLICOS.map(h => 'EXCLUDE ' + h).join(', ')}`, 'about:blank'],
    { stdio: 'ignore', env: { ...process.env, TEMP: tmp, TMP: tmp } });

  let apagado = false;
  const limpar = () => {
    if (apagado) return;
    proc.kill();
    for (let i = 0; i < 40 && fs.existsSync(perfil); i++) {
      spawnSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" | Where-Object { $_.CommandLine -like '*${path.basename(perfil)}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -Confirm:$false -ErrorAction SilentlyContinue }`], { stdio: 'ignore' });
      parar(500);
      try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch {}
    }
    apagado = !fs.existsSync(perfil);
    console.log(apagado ? 'perfil de teste apagado' : 'ATENÇÃO: perfil não foi apagado: ' + perfil);
    if (!apagado) process.exitCode = 1;
  };
  process.on('exit', limpar);
  for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
  const prazo = setTimeout(() => { console.log('prazo do teste esgotado'); process.exit(1); }, opcoes.prazo || 300000);
  prazo.unref();

  let porta;
  for (let i = 0; i < 60 && !porta; i++) { await dorme(250); try { porta = fs.readFileSync(path.join(perfil, 'DevToolsActivePort'), 'utf8').split('\n'); } catch {} }
  const ws = new WebSocket(`ws://127.0.0.1:${porta[0]}${porta[1]}`);
  await new Promise((a, b) => { ws.onopen = a; ws.onerror = b; });
  let id = 0;
  const pend = new Map(), sessoes = new Map();
  const cdp = (method, params = {}, sessionId) => new Promise(a => { pend.set(++id, a); ws.send(JSON.stringify({ id, method, params, sessionId })); });

  const cors = [{ name: 'Access-Control-Allow-Origin', value: '*' }, { name: 'Access-Control-Allow-Headers', value: '*' }, { name: 'Access-Control-Allow-Methods', value: '*' }];
  function atender(ap, { requestId, request }) {
    const u = new URL(request.url);
    const responder = (codigo, corpo, tipo = 'application/json') => cdp('Fetch.fulfillRequest', { requestId, responseCode: codigo, responseHeaders: [...cors, { name: 'Content-Type', value: tipo }], body: Buffer.from(corpo).toString('base64') }, ap.sessao);
    if (u.hostname === '127.0.0.1' || (PUBLICOS.includes(u.hostname) && request.method === 'GET') || u.protocol === 'data:' || u.protocol === 'blob:') return cdp('Fetch.continueRequest', { requestId }, ap.sessao);
    if (u.host === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) return responder(200, ['sdk-falso.js', 'sdk-modular.js'].map(f => fs.readFileSync(new URL(f, import.meta.url), 'utf8')).join('\n'), 'text/javascript');
    ap.foraDoApp.push(request.method + ' ' + u.host + u.pathname);
    if (request.method === 'OPTIONS') return responder(204, '');
    if (u.host === 'firestore.googleapis.com') { const r = servidor.rest(ap.nome, request.method, request.url, request.postData); return responder(r.status, r.corpo); }
    if (u.host === 'gist.githubusercontent.com') return responder(200, servidor.gists[u.pathname.split('/')[2]] || '', 'text/plain; charset=utf-8');
    if (u.host === 'api.github.com' && u.pathname.startsWith('/gists/')) {
      const gid = u.pathname.split('/')[2];
      if (request.method === 'PATCH') { servidor.gists[gid] = Object.values(JSON.parse(request.postData).files)[0].content; ap.gravouGist.push(gid); }
      return responder(200, JSON.stringify({ files: { 'a.txt': { content: servidor.gists[gid] || '', truncated: false } } }));
    }
    return cdp('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }, ap.sessao);
  }

  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id) return pend.get(d.id)?.(d);
    const ap = sessoes.get(d.sessionId);
    if (!ap) return;
    const p = d.params;
    if (d.method === 'Fetch.requestPaused') atender(ap, p);
    if (d.method === 'Runtime.exceptionThrown') ap.erros.push((p.exceptionDetails.exception?.description || p.exceptionDetails.text).split('\n').slice(0, 3).join(' | '));
    if (d.method === 'Runtime.consoleAPICalled' && (p.type === 'error' || p.type === 'warning')) ap.avisos.push(p.type + ': ' + p.args.map(a => a.value ?? a.description ?? '').join(' ').slice(0, 250));
    if (d.method === 'Page.javascriptDialogOpening') { ap.perguntas.push(p.message); cdp('Page.handleJavaScriptDialog', { accept: ap.aceitar, promptText: ap.resposta }, ap.sessao); }
  };

  async function novoAparelho(pessoa, { tela = 'celular', entrar = true, gancho = '', tutorial = false, caminho = '/' } = {}) {
    const t = TELAS[tela];
    const { result: { browserContextId } } = await cdp('Target.createBrowserContext', {});
    const { result: { targetId } } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId });
    const { result: { sessionId } } = await cdp('Target.attachToTarget', { targetId, flatten: true });
    const ap = { nome: pessoa.login, pessoa, sessao: sessionId, erros: [], avisos: [], perguntas: [], foraDoApp: [], gravouGist: [], aceitar: true, resposta: '' };
    sessoes.set(sessionId, ap);
    const s = (metodo, params) => cdp(metodo, params, sessionId);
    await s('Runtime.enable'); await s('Page.enable'); await s('Network.enable');
    await s('Fetch.enable', { patterns: [{ urlPattern: '*' }] });
    await s('Emulation.setDeviceMetricsOverride', { width: t.width, height: t.height, deviceScaleFactor: t.scale, mobile: t.mobile });
    if (t.mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true });
    if (t.ua) await s('Network.setUserAgentOverride', { userAgent: t.ua });
    const sessaoPronta = entrar ? `if (!localStorage.getItem('teste_iniciado')) { localStorage.setItem('teste_iniciado','1'); localStorage.setItem('cifrei_username', ${JSON.stringify(pessoa.nome)}); localStorage.setItem('cifrei_login', ${JSON.stringify(pessoa.login)}); localStorage.setItem('cifrei_codigo_ok','1'); localStorage.setItem('cifrei_instrumento', ${JSON.stringify(pessoa.instrumento)}); localStorage.setItem('cifrei_perms', ${JSON.stringify(JSON.stringify({ cifra: pessoa.perm_cifra, letra: pessoa.perm_letra, setlist: pessoa.perm_setlist }))}); localStorage.setItem('cifrei_last_login', String(Date.now())); localStorage.setItem('cifrei_onboarding_done','1'); ${tutorial ? '' : "localStorage.setItem('cifrei_tour_home','1'); localStorage.setItem('cifrei_tour_lista','1');"} }` : '';
    await s('Page.addScriptToEvaluateOnNewDocument', { source: `window.__aparelho = ${JSON.stringify(pessoa.login)}; if (location.hostname === '127.0.0.1') { ${sessaoPronta} ${gancho} }` });

    ap.js = async expressao => {
      const r = await s('Runtime.evaluate', { expression: expressao, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.result?.exceptionDetails) throw new Error((r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text).slice(0, 400) + ' ← ' + expressao.slice(0, 120));
      return r.result?.result?.value;
    };
    ap.ate = async (expressao, ms = 8000) => {
      const fim = Date.now() + ms;
      while (Date.now() < fim) { try { if (await ap.js(expressao)) return true; } catch {} await dorme(100); }
      return false;
    };
    ap.abrir = async (caminho = '/') => { await s('Page.navigate', { url: servidor.origem + caminho }); await ap.ate("document.readyState === 'complete'", 15000); };
    ap.recarregar = async () => { await s('Page.reload'); await dorme(300); await ap.ate("document.readyState === 'complete'", 15000); };
    ap.rede = async ligada => { await s('Network.emulateNetworkConditions', { offline: !ligada, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }); await ap.js(`window.dispatchEvent(new Event('${ligada ? 'online' : 'offline'}'))`); };
    // toque de verdade no meio do elemento; diz o que está por cima se algo cobrir
    ap.tocar = async (seletor, { texto } = {}) => {
      const alvo = await ap.js(`(()=>{ const t = ${JSON.stringify(texto || null)};
        const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && (!t || e.textContent.includes(t)));
        if (!el) return { erro: 'não está na tela' };
        el.scrollIntoView({ block: 'center', inline: 'center' });
        const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        const topo = document.elementFromPoint(x, y);
        if (!topo || (topo !== el && !el.contains(topo) && !topo.contains(el))) return { erro: 'coberto por ' + (topo ? topo.tagName + '#' + topo.id + '.' + topo.className : 'nada (fora da tela)') };
        return { x, y }; })()`);
      if (alvo.erro) throw new Error(`toque em ${seletor}${texto ? ' "' + texto + '"' : ''}: ${alvo.erro}`);
      await s('Input.dispatchMouseEvent', { type: 'mousePressed', x: alvo.x, y: alvo.y, button: 'left', clickCount: 1 });
      await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: alvo.x, y: alvo.y, button: 'left', clickCount: 1 });
      await dorme(120);
    };
    ap.digitar = async (seletor, texto) => { await ap.js(`(()=>{ const el = document.querySelector(${JSON.stringify(seletor)}); el.focus(); el.value = ${JSON.stringify(texto)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); })()`); };
    ap.foto = async arquivo => { const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(arquivo, Buffer.from(r.result.data, 'base64')); return arquivo; };
    ap.cdp = s;
    await ap.abrir(caminho);
    return ap;
  }

  return {
    servidor, dados, novoAparelho, SENHA,
    async fechar() { clearTimeout(prazo); await Promise.race([cdp('Browser.close'), dorme(2000)]); servidor.fechar(); limpar(); ws.close(); }
  };
}
