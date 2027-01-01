// Falta na escala: marca no painel, o app mostra o nome riscado e o ano fica contado.
// Banco falso, nomes inventados. Uso: node testes/app/faltas.mjs [pasta-das-fotos]
import fs from 'node:fs';
import path from 'node:path';
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';

const fotos = process.argv[2] ? path.resolve(process.argv[2]) : '';
if (fotos) fs.mkdirSync(fotos, { recursive: true });
let ok = 0, falhas = 0;
const conferir = (nome, certo, veio = '') => {
  certo ? ok++ : falhas++;
  console.log((certo ? 'ok     ' : 'FALHOU ') + nome + (certo ? '' : '  → ' + veio));
};

// ── a conta do ano ──
const html = fs.readFileSync(new URL('../../Cifrei%20Admin/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const nucleo = html.split('/* PRESENCA-INICIO */')[1].split('/* PRESENCA-FIM */')[0];
const { presencasDoAno, planilhaDoAno } = new Function(nucleo + ';return { presencasDoAno, planilhaDoAno };')();
const p = (nome, funcao = 'Voz', falta) => falta ? { nome, funcao, falta } : { nome, funcao };
const escalas = [
  { data: '2026-12-27', funcoes: [p('Ana')] },
  { data: '2027-01-03', funcoes: [p('Ana', 'Voz', 'avisou'), p('Beto', 'Baixo')], obs: 'CEIA' },
  { data: '2027-01-10', funcoes: [p('ana'), p('Ana', 'Violão'), p('Beto', 'Baixo', 'faltou')] },
  { data: '2027-01-17', funcoes: [p('Ana'), p('=Beto', 'Baixo')] },
];
const ano = presencasDoAno(escalas, '2027', '2027-01-12');
const ana = ano.find(x => /ana/i.test(x.nome)), beto = ano.find(x => x.nome === 'Beto');
conferir('conta só o ano escolhido, uma vez por culto', ana.datas.length === 3 && ana.foi === 1 && ana.avisou === 1 && ana.porVir === 1, JSON.stringify(ana));
conferir('falta sem avisar é contada à parte', beto.foi === 1 && beto.faltou === 1, JSON.stringify(beto));
const csv = planilhaDoAno(escalas, '2027', '2027-01-12');
conferir('planilha: situação de cada um', /"03\/01\/2027";"Voz";"Ana";"Avisou que não iria";"CEIA"/.test(csv) && /"Beto";"Faltou sem avisar"/.test(csv) && /"17\/01\/2027";"Voz";"Ana";"Escalado"/.test(csv) && !csv.includes('2026'), csv);
conferir('planilha não executa fórmula do Excel', csv.includes(`"'=Beto"`));

// ── a conta da tela inicial ──
const app = fs.readFileSync(new URL('../../Cifrei/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const saldoDoAno = new Function(app.split('/* SALDO-INICIO */')[1].split('/* SALDO-FIM */')[0] + ';return saldoDoAno;')();
const velhas = [{ data: '2027-01-03', funcoes: [p('Ana Lívia')] }, { data: '2027-01-10', funcoes: [p('Ana Lívia', 'Voz', 'faltou')] }, { data: '2026-12-27', funcoes: [p('Ana Lívia')] }];
const novas = [{ data: '2027-01-03', funcoes: [p('Ana Lívia', 'Voz', 'avisou')] }, { data: '2027-01-17', funcoes: [p('Ana Lívia', 'Voz', 'avisou')] }, { data: '2027-01-24', funcoes: [p('Ana Lívia')] }];
const s1 = saldoDoAno([velhas, novas], 'ana livia', '2027', '2027-01-12');
conferir('saldo: total, foi, faltou e vai faltar', JSON.stringify(s1) === '{"total":4,"foi":0,"faltou":2,"vaiFaltar":1}', JSON.stringify(s1));
conferir('saldo: quem não está em escala fica zerado', saldoDoAno([velhas], 'Zé', '2027', '2027-01-12').total === 0);

// ── no painel ──
const gancho = `localStorage.setItem('adm_onboarding_done', '1'); sessionStorage.setItem('adm_session', 'ok'); sessionStorage.setItem('adm_usuario', JSON.stringify({ nome: 'Admin Teste', login: 'admin' }));
  window.__baixados = []; HTMLAnchorElement.prototype.click = function () { __baixados.push(this.download || this.href); };`;
const ig = await abrirIgreja();
try {
  const datas = Object.keys(ig.dados.documentos).filter(k => k.startsWith('escalas/')).map(k => k.slice(8)).sort();
  const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const proxima = datas.find(d => d >= hoje), passada = [...datas].reverse().find(d => d < hoje);
  const doc = d => ig.servidor.ler('escalas/' + d);
  const nomes = d => doc(d).funcoes.map(f => f.nome + (f.falta ? ':' + f.falta : '')).join(', ');

  for (const tela of ['computador', 'android', 'pequeno']) {
    const ad = await ig.novoAparelho({ login: 'admin', nome: 'Admin Teste', instrumento: '' }, { tela, entrar: false, gancho, caminho: '/adm/' });
    await ad.ate("document.getElementById('app').classList.contains('show')", 20000); await dorme(2500);
    const abrir = async d => { await ad.js(`goToPage('escalas'); abrirModalEscala('${d}')`); await ad.ate("document.getElementById('modal-escala').style.display === 'flex' && document.querySelector('.escala-membro-row')", 8000); await dorme(300); };
    const salvar = async () => { await ad.tocar('#modal-escala .modal-footer .btn-primary'); await ad.ate("document.getElementById('modal-escala').style.display === 'none'", 8000); await dorme(900); };
    const linha = n => `.escala-membro-row:nth-child(${n})`;

    await abrir(proxima);
    const cortados = await ad.js("[...document.querySelectorAll('.escala-membro-row')].filter(r => { const i = r.querySelector('input'), s = r.querySelector('select'); const c = document.createElement('canvas').getContext('2d'); const larg = e => { c.font = getComputedStyle(e).font; return c.measureText(e.value).width; }; return larg(i) > i.clientWidth + 1 || larg(s) > s.clientWidth - 24; }).map(r => r.querySelector('input').value + ' / ' + r.querySelector('select').value).join(', ')");
    conferir(`${tela}: nome e função aparecem inteiros`, !cortados, cortados);
    await ad.tocar(linha(2) + ' .falta-btn');
    conferir(`${tela}: tocar em Falta marca "avisou"`, await ad.js(`document.querySelector('${linha(2)}').dataset.falta === 'avisou' && !document.querySelector('${linha(2)} .falta-linha').hidden`));
    const vaza = await ad.js("(()=>{ const m = document.querySelector('#modal-escala .modal').getBoundingClientRect(); return [...document.querySelectorAll('#modal-escala-membros *')].some(e => e.getClientRects().length && e.getBoundingClientRect().right > m.right + 1); })()");
    conferir(`${tela}: nada vaza para o lado no editor`, !vaza);
    if (fotos) await ad.foto(path.join(fotos, `faltas-${tela}-editar.png`));
    await salvar();
    conferir(`${tela}: salvou sem tirar o nome`, nomes(proxima) === 'Lia Ministra, Bento Violao:avisou, Caio Batera, Duda Voz', nomes(proxima));

    await abrir(proxima);
    conferir(`${tela}: reabrir mostra a marca`, await ad.js(`document.querySelector('${linha(2)}').dataset.falta === 'avisou'`));
    await salvar();
    conferir(`${tela}: salvar de novo não perde a marca`, /Bento Violao:avisou/.test(nomes(proxima)), nomes(proxima));
    conferir(`${tela}: cartão da escala mostra "Não vai"`, await ad.js("[...document.querySelectorAll('#escalas-lista .falta-fora')].some(e => /Bento/.test(e.textContent) && /Não vai/.test(e.textContent))"));
    if (fotos) { await ad.js("document.querySelector('#escalas-lista .falta-fora').scrollIntoView({block:'center'})"); await dorme(300); await ad.foto(path.join(fotos, `faltas-${tela}-lista.png`)); }

    await ad.tocar('#btn-presencas'); await ad.ate("document.querySelector('.pres-pessoa')", 8000); await ad.js(`_escolherAnoPresencas('${proxima.slice(0, 4)}')`); await dorme(400);
    const bento = await ad.js("[...document.querySelectorAll('.pres-pessoa')].find(e => /Bento/.test(e.textContent)).querySelector('summary').textContent.replace(/\\s+/g, ' ')");
    conferir(`${tela}: presenças mostra a falta`, /1 falta/.test(bento), bento);
    await ad.tocar('.pres-pessoa summary', { texto: 'Bento' });
    if (fotos) await ad.foto(path.join(fotos, `faltas-${tela}-presencas.png`));
    await ad.tocar('#pres-baixar');
    conferir(`${tela}: planilha é baixada`, await ad.js(`__baixados.includes('escalas_${proxima.slice(0, 4)}.csv')`), await ad.js('JSON.stringify(__baixados)'));
    await ad.js('fecharPresencas()');

    // trocar a pessoa da linha tira a falta
    await abrir(proxima);
    await ad.digitar(linha(2) + ' input', 'Outro Musico');
    conferir(`${tela}: trocar o nome apaga a falta`, await ad.js(`!document.querySelector('${linha(2)}').dataset.falta`));
    await ad.js('fecharModalEscala()');
    // desfazer
    await abrir(proxima);
    await ad.tocar(linha(2) + ' .falta-btn'); await salvar();
    conferir(`${tela}: desfazer volta ao normal`, nomes(proxima) === 'Lia Ministra, Bento Violao, Caio Batera, Duda Voz' && !('falta' in doc(proxima).funcoes[1]), nomes(proxima));

    // culto que já passou: excluir avisa que é histórico
    if (passada) {
      await abrir(passada); ad.aceitar = false;
      await ad.js('deletarEscalaAtual()'); await dorme(500);
      conferir(`${tela}: excluir culto passado avisa do histórico`, /histórico/.test(ad.perguntas.at(-1) || '') && !!doc(passada), ad.perguntas.at(-1));
      ad.aceitar = true; await ad.js('fecharModalEscala()');
    }
    conferir(`${tela}: painel sem erros`, !ad.erros.length, ad.erros.slice(0, 3).join(' | '));
    await ad.cdp('Page.close').catch(() => {});
  }

  // ── no app da equipe ──
  ig.servidor.escreverComo('admin', 'escalas/' + proxima, { ...doc(proxima), funcoes: [{ funcao: 'Ministração e Voz', nome: 'Lia Ministra', falta: 'avisou' }, { funcao: 'Violão', nome: 'Bento Violao' }, { funcao: 'Bateria', nome: 'Caio Batera', falta: 'faltou' }, { funcao: 'Voz', nome: 'Duda Voz' }] });
  for (const tela of ['android', 'pequeno']) {
    const ap = await ig.novoAparelho({ ...PESSOAS[0] }, { tela });
    await ap.ate("typeof window.iniciar === 'function' && document.querySelector('[onclick*=abrirEscala]')", 15000); await dorme(2500);
    const saldo = await ap.js("document.getElementById('hw-saldo').hidden ? '' : document.getElementById('hw-saldo').textContent");
    const ano = proxima.slice(0, 4);
    conferir(`${tela}: tela inicial mostra o saldo do ano`, new RegExp(`^Em ${ano}: \\d+ escalas? · foi em \\d+ · vai faltar 1$`).test(saldo), saldo);
    if (fotos) await ap.foto(path.join(fotos, `faltas-${tela}-inicio.png`));
    await ap.js("document.querySelector('[onclick*=abrirEscala]').click()");
    await ap.ate("document.querySelector('.escala-card-inner.proxima .esc-fora')", 12000); await dorme(1500);
    const cartao = await ap.js("[...document.querySelectorAll('.escala-card-inner.proxima .esc-fora')].map(e => e.textContent.replace(/\\s+/g, ' ').trim()).join(' / ')");
    conferir(`${tela}: app mostra os dois riscados, com "Não vai"`, /Lia/.test(cartao) && /Caio/.test(cartao) && (cartao.match(/Não vai/g) || []).length === 2 && !/Faltou/i.test(cartao), cartao);
    conferir(`${tela}: nome riscado de verdade`, await ap.js("getComputedStyle(document.querySelector('.escala-card-inner.proxima .esc-fora .esc-nome')).textDecorationLine === 'line-through'"));
    conferir(`${tela}: quem não vai deixa de ser o ministrante`, await ap.js("!window._d2Dados().ministros.length"), await ap.js("JSON.stringify(window._d2Dados().ministros)"));
    if (fotos) await ap.foto(path.join(fotos, `faltas-${tela}-app.png`));
    conferir(`${tela}: app sem erros`, !ap.erros.length, ap.erros.slice(0, 3).join(' | '));
    await ap.cdp('Page.close').catch(() => {});
  }
} finally { await ig.fechar(); }
console.log(`\n${ok} ok, ${falhas} falha(s)`);
process.exitCode = falhas ? 1 : process.exitCode;
