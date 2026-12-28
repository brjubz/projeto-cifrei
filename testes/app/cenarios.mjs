// Um domingo simulado: ministra, músicos, voz e sonoplasta usando o app ao mesmo tempo.
// Uso: node testes/app/cenarios.mjs [nome do bloco...]     (fotos em PASTA_TESTE, se definida)
import path from 'node:path';
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';
import { GIST_BANCO } from './servidor.mjs';

const pedidos = process.argv.slice(2);
let feitos = 0, falhas = 0;
const ok = (cond, nome, extra = '') => { feitos++; if (!cond) falhas++; console.log((cond ? '✔ ' : '✖ ') + nome + (cond || !extra ? '' : ' → ' + extra)); };

const ig = await abrirIgreja({ prazo: 540000 });
const { servidor } = ig;
const [PLia, PBento, PCaio, PSam, PDuda, PTeo] = PESSOAS;

const titulos = 'S.songs.map(s => s.title)';
const naLista = async ap => { await ap.js("document.querySelector('#view-reader.active') ? leaveReader() : showView('list')"); await dorme(300); };
const entrar = async (pessoa, opcoes) => {
  const ap = await ig.novoAparelho(pessoa, opcoes);
  await ap.ate("typeof window.iniciar === 'function' && document.getElementById('start-card')", 15000);
  await dorme(800);
  await ap.js("document.getElementById('start-card').click()");
  await ap.ate(`S.songs.length === 6 && getComputedStyle(document.getElementById('splash')).display === 'none' && document.querySelector('#view-list.active .song-body')`, 15000);
  return ap;
};
const bloco = async (nome, f) => {
  if (pedidos.length && !pedidos.some(p => nome.includes(p))) return;
  console.log('\n── ' + nome);
  try { await f(); } catch (e) { falhas++; feitos++; console.log('✖ o bloco parou: ' + e.message); }
};

try {
  const lia = await entrar(PLia), bento = await entrar(PBento), caio = await entrar(PCaio, { tela: 'android' });
  const todos = [lia, bento, caio];
  await dorme(2500);
  const fecharEngrenagem = ap => ap.js('S.fabOpen && toggleFab()');

  await bloco('presença', async () => {
    for (const ap of todos) ok(await ap.ate("document.querySelectorAll('#presence-avatars .presence-avatar').length >= 3", 6000), `${ap.nome} vê os três online`, await ap.js("[...document.querySelectorAll('#presence-avatars .presence-avatar')].map(d=>d.dataset.name).join()"));
  });

  await bloco('lista ao vivo', async () => {
    const nova = ig.dados.titulos[1];
    await lia.js(`adicionarAoSetlist(${JSON.stringify(nova)})`).catch(async () => { await lia.js(`abrirBanco()`); });
    if (!(await lia.ate(`S.songs.some(s => s.title === ${JSON.stringify(nova)})`, 4000))) {
      await lia.js('carregarBanco()'); await lia.js(`adicionarAoSetlist(${JSON.stringify(nova)})`);
    }
    for (const ap of todos) ok(await ap.ate(`S.songs.some(s => s.title === ${JSON.stringify(nova)})`, 8000), `música adicionada aparece para ${ap.nome}`);
    await naLista(lia);
    await lia.js('moveSong(6, -1)');
    for (const ap of todos) ok(await ap.ate(`S.songs[5] && S.songs[5].title === ${JSON.stringify(nova)}`, 8000), `nova ordem chega a ${ap.nome}`, await ap.js(titulos + '.join()'));
    await lia.js(`removeSong(S.songs.findIndex(s => s.title === ${JSON.stringify(nova)}))`);
    for (const ap of todos) ok(await ap.ate('S.songs.length === 6', 8000), `música removida some para ${ap.nome}`, await ap.js(titulos + '.join()'));
    ok(await bento.js("!document.querySelector('#view-list .del-song-btn') && !document.querySelector('#view-list .song-grip')"), 'quem não tem permissão não vê apagar nem arrastar');
  });

  await bloco('duas pessoas na lista ao mesmo tempo', async () => {
    const teo = await entrar(PTeo);
    const [a, b] = [ig.dados.titulos[2], ig.dados.titulos[3]];
    await lia.js('carregarBanco()'); await teo.js('carregarBanco()');
    await Promise.all([lia.js(`adicionarAoSetlist(${JSON.stringify(a)})`), teo.js(`adicionarAoSetlist(${JSON.stringify(b)})`)]);
    for (const ap of [lia, teo, bento]) ok(await ap.ate(`[${JSON.stringify(a)}, ${JSON.stringify(b)}].every(t => S.songs.some(s => s.title === t))`, 10000), `${ap.nome} vê as duas adições`, await ap.js(titulos + '.join()'));
    await Promise.all([lia.js(`removeSong(S.songs.findIndex(s => s.title === ${JSON.stringify(a)}))`), teo.js(`removeSong(S.songs.findIndex(s => s.title === ${JSON.stringify(b)}))`)]);
    for (const ap of [lia, teo, bento]) ok(await ap.ate('S.songs.length === 6', 10000), `${ap.nome} volta às seis músicas`, await ap.js(titulos + '.join()'));
    await teo.js("window.location.href = 'about:blank'");
  });

  await bloco('sala ao vivo com três pessoas', async () => {
    await lia.js('openSong(0)');
    ok(await lia.ate("document.querySelector('#view-reader.active')", 5000), 'a ministra abre a música');
    await dorme(800);
    await lia.js('toggleSalaBloqueio()');
    for (const ap of [bento, caio]) {
      await naLista(ap);
      ok(await ap.ate(`[...document.querySelectorAll('#presence-avatars .presence-avatar.em-sala')].some(d => d.dataset.name === 'Lia Ministra')`, 8000), `${ap.nome} vê a sala aberta da ministra`);
      await ap.tocar('#presence-avatars .presence-avatar[data-name="Lia Ministra"]');
      ok(await ap.ate("document.querySelector('#view-reader.active') && S.idx === 0", 8000), `${ap.nome} entra na sala na música certa`);
      await dorme(800);
    }
    await lia.js('openSong(2)');
    for (const ap of [bento, caio]) ok(await ap.ate('S.idx === 2', 8000), `${ap.nome} segue a troca de música`, 'ficou na ' + await ap.js('S.idx'));
    await lia.js('adjTranspose(2)');
    for (const ap of [bento, caio]) ok(await ap.ate('S.tp === 2', 8000), `${ap.nome} segue a troca de tom`, 'tom ' + await ap.js('S.tp'));
    await caio.js('leaveReader()');
    await dorme(1500);
    await lia.js('openSong(3)');
    ok(await bento.ate('S.idx === 3', 8000), 'depois que um sai, o outro continua seguindo', 'ficou na ' + await bento.js('S.idx'));
    await caio.js("document.getElementById('nav-list-btn')?.click()");
    await naLista(caio);
    await caio.ate(`document.querySelector('#presence-avatars .presence-avatar[data-name="Lia Ministra"].em-sala')`, 8000);
    await caio.tocar('#presence-avatars .presence-avatar[data-name="Lia Ministra"]');
    ok(await caio.ate('S.idx === 3', 8000), 'quem saiu consegue voltar', 'ficou na ' + await caio.js('S.idx'));
    await dorme(600);
    await lia.js('openSong(4)');
    for (const ap of [bento, caio]) ok(await ap.ate('S.idx === 4', 8000), `após a volta, ${ap.nome} segue`, 'ficou na ' + await ap.js('S.idx'));
    ok(await lia.ate("document.querySelectorAll('#presence-avatars-reader .presence-avatar').length === 3", 6000), 'a líder vê quem está na sala', await lia.js("[...document.querySelectorAll('#presence-avatars-reader .presence-avatar')].map(d => d.dataset.name).join()"));
    ok(await bento.ate("document.querySelectorAll('#presence-avatars-reader .presence-avatar').length === 3", 6000), 'o seguidor vê a líder e o colega', await bento.js("[...document.querySelectorAll('#presence-avatars-reader .presence-avatar')].map(d => d.dataset.name).join()"));
    await bento.js('navSong(1)');
    for (const ap of [lia, caio]) ok(await ap.ate('S.idx === 5', 8000), `mudança feita por quem está na sala chega a ${ap.nome}`, 'ficou na ' + await ap.js('S.idx'));
    await dorme(600);
    // a líder volta para a lista e depois abre outra música: quem segue continua junto
    await lia.js('leaveReader()'); await dorme(1200);
    await lia.js('openSong(1)');
    for (const ap of [bento, caio]) ok(await ap.ate('S.idx === 1', 8000), `a líder saiu e voltou: ${ap.nome} continua seguindo`, 'ficou na ' + await ap.js('S.idx'));
    await lia.js('leaveReader()'); await bento.js('leaveReader()'); await caio.js('leaveReader()');
    await dorme(1000);
  });

  await bloco('pedido para entrar em sala fechada', async () => {
    await naLista(lia); await naLista(bento); await naLista(caio); await dorme(600);
    await lia.js('openSong(1)'); await dorme(1200);
    ok(await bento.ate(`document.querySelector('#presence-avatars .presence-avatar[data-name="Lia Ministra"].em-sala-bloqueada')`, 8000), 'sala fechada aparece com cadeado');
    await bento.tocar('#presence-avatars .presence-avatar[data-name="Lia Ministra"]');
    ok(await lia.ate("document.querySelector('#pedido-sala .ps-sim')", 8000), 'a ministra recebe o pedido');
    await lia.tocar('#pedido-sala .ps-sim');
    ok(await bento.ate("document.querySelector('#view-reader.active') && S.idx === 1", 8000), 'aceito: o músico entra na música');
    await dorme(800);
    await lia.js('openSong(5)');
    ok(await bento.ate('S.idx === 5', 8000), 'e passa a seguir a ministra', 'ficou na ' + await bento.js('S.idx'));
    await lia.js('leaveReader()'); await bento.js('leaveReader()'); await dorme(800);
  });

  await bloco('tom salvo para todos', async () => {
    await naLista(lia);
    await lia.js('openSong(0)'); await dorme(600);
    await lia.js('adjTranspose(2); salvarTomAtual()');
    for (const ap of [bento, caio]) ok(await ap.ate('S.songs[0].tp === 2', 10000), `${ap.nome} recebe o tom salvo`, 'tp ' + await ap.js('S.songs[0].tp'));
    await lia.js('adjTranspose(-2); salvarTomAtual()');
    ok(await bento.ate('!S.songs[0].tp', 10000), 'voltar ao tom original também chega');
    await lia.js('leaveReader()');
  });

  await bloco('edição de cifra e letra', async () => {
    const duda = await entrar(PDuda, { tela: 'pequeno' });
    await naLista(bento); await naLista(lia);
    await bento.js('openSong(1)'); await lia.js('openSong(1)'); await duda.js('openSong(1)'); await dorme(1500);
    await bento.js("toggleEditMode(); document.getElementById('edit-area').value += '\\n\\nG        D\\nLinha nova do violonista'; toggleEditMode()");
    ok(await lia.ate("document.getElementById('cifra').textContent.includes('Linha nova do violonista')", 15000), 'quem está com a música aberta vê a cifra editada');
    ok(await lia.ate("S.songs[1].content.includes('Linha nova do violonista')", 5000), 'a lista da semana guarda a cifra editada');
    ok(servidor.gists[GIST_BANCO].includes('Linha nova do violonista') || !servidor.gists[GIST_BANCO].includes('Rio Claro'), 'música do banco é gravada no banco');
    await duda.js("toggleModoVocal(); toggleEditMode(); document.getElementById('edit-area').value = 'Primeira frase da voz\\nSegunda frase da voz'; toggleEditMode()");
    ok(await lia.ate("(S.songs[1].letra || '').includes('Primeira frase da voz')", 15000), 'a letra editada chega aos outros');
    ok((await lia.js('S.songs[1].content')).includes('Linha nova do violonista'), 'editar a letra não desfaz a cifra');
    ok(await lia.ate("S.songs[1].content.includes('Linha nova do violonista')", 2000) && servidor.ler('salas/setlist_musico').setlistContent.includes('Primeira frase da voz'), 'cifra e letra ficam no servidor');

    // ao mesmo tempo, mesma música: um mexe na cifra, outra na letra
    await Promise.all([
      bento.js("toggleEditMode(); document.getElementById('edit-area').value += '\\nC\\nAjuste simultaneo cifra'; toggleEditMode()"),
      duda.js("toggleEditMode(); document.getElementById('edit-area').value = 'Ajuste simultaneo letra'; toggleEditMode()")
    ]);
    await dorme(9000);
    const s = servidor.ler('salas/setlist_musico').setlistContent;
    ok(s.includes('Ajuste simultaneo cifra') && s.includes('Ajuste simultaneo letra'), 'duas edições ao mesmo tempo na mesma música sobrevivem na lista',
      `cifra ${s.includes('Ajuste simultaneo cifra')} letra ${s.includes('Ajuste simultaneo letra')}`);
    await duda.recarregar(); await dorme(2500);
    ok((servidor.ler('salas/setlist_musico').setlistContent).includes('Ajuste simultaneo cifra'), 'recarregar um aparelho não desfaz a edição dos outros');
    for (const ap of [bento, lia]) await ap.js('leaveReader()');
    await duda.js("window.location.href = 'about:blank'");
  });

  await bloco('chamado ao sonoplasta', async () => {
    const sam = await entrar(PSam, { tela: 'tablet' });
    await sam.js('abrirSonoplastia()'); await dorme(2500);
    await naLista(bento);
    await bento.js('abrirPopupChamados()');
    ok(await bento.ate(`document.querySelector('#popup-chamados-lista button[onclick*="pilha"]')`, 5000), 'o músico abre a lista de chamados');
    await bento.tocar('#popup-chamados-lista button[onclick*="pilha"]');
    ok(await sam.ate("document.getElementById('view-sono').textContent.includes('Pilha para microfone')", 8000), 'o sonoplasta vê o chamado na hora');
    await sam.tocar('#view-sono .sono-chamado-ok');
    ok(await sam.ate("!document.querySelector('#view-sono .sono-chamado-ok')", 8000), 'atendido, o chamado sai da fila');
    ok(await bento.ate("document.getElementById('toast').textContent.includes('atendido por Sam')", 8000), 'o músico é avisado de que foi atendido');
    await sam.js("window.location.href = 'about:blank'");
  });

  await bloco('queda de internet', async () => {
    await naLista(bento); await naLista(lia);
    await bento.rede(false); await dorme(600);
    await bento.js('openSong(2); 0'); await dorme(600);
    ok(await bento.js("document.getElementById('cifra').textContent.length > 100"), 'sem internet a cifra da semana abre');
    await bento.js("toggleEditMode(); document.getElementById('edit-area').value += '\\nD\\nEscrito sem internet'; toggleEditMode()");
    await lia.js('carregarBanco()'); await lia.js(`adicionarAoSetlist(${JSON.stringify(ig.dados.titulos[4])})`);
    await dorme(1500);
    await bento.rede(true);
    ok(await bento.ate('S.songs.length === 7', 15000), 'ao voltar, recebe o que mudou na lista', await bento.js(titulos + '.join()'));
    ok(await lia.ate("S.songs[2].content.includes('Escrito sem internet')", 20000), 'e o que escreveu sem internet é enviado');
    await naLista(lia);
    await lia.js(`removeSong(S.songs.findIndex(s => s.title === ${JSON.stringify(ig.dados.titulos[4])}))`);
    await bento.js('leaveReader()'); await dorme(2000);
  });

  await bloco('notas e voto', async () => {
    await naLista(lia); await naLista(bento);
    await lia.js('openSong(0)'); await bento.js('openSong(0)'); await dorme(800);
    await lia.js('abrirPainelNotas()'); await bento.js('abrirPainelNotas()'); await dorme(800);
    await lia.js("document.getElementById('notas-input').value = 'Entrar mais suave'; salvarNota('publica')");
    ok(await bento.ate("document.getElementById('notas-lista').textContent.includes('Entrar mais suave')", 8000), 'nota pública aparece para o outro na hora');
    await lia.js("document.getElementById('notas-input').value = 'Só para mim'; salvarNota('privada')");
    await dorme(800);
    ok(!(await bento.js("document.getElementById('notas-lista').textContent.includes('Só para mim')")), 'nota particular não aparece para os outros');
    await lia.js('fecharPainelNotas(); leaveReader()'); await bento.js('fecharPainelNotas(); leaveReader()');
  });

  await bloco('fim do culto', async () => {
    const antes = servidor.ler('salas/setlist_musico').setlistContent;
    await naLista(lia); await lia.js('openSong(2)'); await dorme(800);
    ok(await lia.ate("document.querySelector('#finalizar-louvor-bar.visible')", 4000), 'na última da manhã aparece "Finalizar Louvor"');
    await fecharEngrenagem(lia); await dorme(400);
    await lia.tocar('#finalizar-louvor-btn');
    ok(await lia.ate("document.querySelector('#resumo-ok-btn')?.getClientRects().length", 6000), 'abre o resumo');
    await lia.tocar('#resumo-ok-btn');
    await dorme(2500);
    ok(servidor.ler('salas/setlist_musico').setlistContent === antes, 'finalizar o louvor não apaga a lista');
    ok([...servidor.db.keys()].some(k => k.startsWith('historico_setlists/')), 'e guarda o histórico');
    await lia.js('leaveReader()').catch(() => {});
  });

  await bloco('erros', async () => {
    for (const ap of todos) ok(!ap.erros.length, `${ap.nome} sem erro de programa`, [...new Set(ap.erros)].slice(0, 4).join(' || '));
  });
  if (process.env.PASTA_TESTE) for (const ap of todos) await ap.foto(path.join(process.env.PASTA_TESTE, 'fim-' + ap.nome + '.png'));
} finally {
  console.log(`\n${feitos - falhas} de ${feitos} ok`);
  if (falhas) process.exitCode = 1;
  await ig.fechar();
}
