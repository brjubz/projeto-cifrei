// Painel: o login fica no aparelho até tocar em Sair, e o painel pode ser instalado.
// Banco falso, usuário inventado. Uso: node testes/app/adm-login.mjs
import { abrirIgreja, dorme } from './igreja.mjs';

let ok = 0, falhas = 0;
const conferir = (nome, passou, extra = '') => { passou ? ok++ : falhas++; console.log(`${passou ? 'ok  ' : 'FALHOU'} ${nome}${passou || !extra ? '' : ' → ' + extra}`); };

const ig = await abrirIgreja();
try {
  const usuario = { login: 'teste', pass: 'senha-de-teste', nome: 'Pessoa Teste', role: 'admin' };
  const gravar = dados => ig.servidor.escreverComo('admin', 'usuarios/teste', dados);
  gravar(usuario);
  const ap = await ig.novoAparelho({ login: 'teste', nome: usuario.nome, instrumento: '' }, { tela: 'android', entrar: false, gancho: "localStorage.setItem('adm_onboarding_done', '1');", caminho: '/adm/' });

  const noPainel = () => ap.js("document.getElementById('app').classList.contains('show')");
  // fechar e abrir de novo: a sessão da aba some, o que está no aparelho fica
  const reabrir = async () => { await ap.js('sessionStorage.clear()'); await ap.recarregar(); await ap.ate("document.getElementById('app').classList.contains('show')", 7000); await dorme(500); return noPainel(); };
  const entrar = async () => {
    await ap.ate("typeof fazerLogin === 'function'", 15000);
    await ap.digitar('#login-user', usuario.login); await ap.digitar('#login-pass', usuario.pass);
    await ap.js('fazerLogin()');
    return ap.ate("document.getElementById('app').classList.contains('show')", 15000);
  };

  conferir('entra com usuário e senha', await entrar());
  conferir('a senha não fica guardada no aparelho', !await ap.js(`JSON.stringify({ ...localStorage }).includes('${usuario.pass}')`));
  conferir('fechou e abriu: continua logado', await reabrir());
  conferir('Configurações não abre em branco', await ap.js("!!document.getElementById('cfg-gist-banco').value && !!document.getElementById('cfg-gist-setlist').value"));

  gravar({ ...usuario, pass: 'outra-senha' });
  conferir('senha trocada: pede login', !await reabrir());
  gravar(usuario); await entrar();
  gravar({ ...usuario, login: 'apagado' });
  conferir('usuário apagado: pede login', !await reabrir());
  gravar(usuario); await entrar();
  await ap.js('logout()');
  conferir('depois de Sair: pede login', !await reabrir());

  const manifesto = (await ap.cdp('Page.getAppManifest')).result;
  conferir('arquivo de instalação sem erro', manifesto.url.endsWith('manifest-adm.json') && !manifesto.errors.length, JSON.stringify(manifesto.errors));
  // o navegador de teste abre em janela anônima, que nunca instala: esse aviso não conta
  const impede = (await ap.cdp('Page.getInstallabilityErrors')).result.installabilityErrors.map(e => e.errorId).filter(e => e !== 'in-incognito');
  conferir('o celular aceita instalar', !impede.length, impede.join(', '));
  const icones = await ap.js(`(async () => {
    const url = document.querySelector('link[rel=manifest]').href;
    const m = await (await fetch(url)).json();
    const todos = [...m.icons.map(i => [new URL(i.src, url).href, i.sizes]), [document.querySelector('link[rel=apple-touch-icon]').href, '180x180']];
    return Promise.all(todos.map(async ([src, esperado]) => { const b = await createImageBitmap(await (await fetch(src)).blob()); return b.width + 'x' + b.height === esperado; }));
  })()`);
  conferir('ícones existem no tamanho certo', icones.length === 3 && icones.every(Boolean), JSON.stringify(icones));
  conferir('painel sem erros', !ap.erros.length, ap.erros.slice(0, 3).join(' | '));
  await ap.cdp('Page.close').catch(() => {});
} finally { await ig.fechar(); }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exitCode = falhas ? 1 : process.exitCode;
