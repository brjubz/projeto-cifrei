// Quanto um domingo gasta do plano grátis (50 mil leituras, 20 mil gravações por dia).
// Uso: node testes/app/consumo.mjs [pessoas]
import { abrirIgreja, dorme } from './igreja.mjs';
import { PESSOAS } from './dados.mjs';

const N = Number(process.argv[2]) || 10;
const ig = await abrirIgreja({ prazo: 400000 });
const { servidor } = ig;
const soma = () => [...servidor.uso.values()].reduce((t, u) => ({ leituras: t.leituras + u.leituras, gravacoes: t.gravacoes + u.gravacoes }), { leituras: 0, gravacoes: 0 });
const porCaminho = () => { const t = {}; for (const u of servidor.uso.values()) for (const [k, v] of Object.entries(u.porCaminho)) t[k] = (t[k] || 0) + v; return Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 12); };
const medir = async (nome, f) => { const a = soma(); await f(); await dorme(2500); const d = soma(); console.log(nome.padEnd(52), 'leituras', String(d.leituras - a.leituras).padStart(5), ' gravações', String(d.gravacoes - a.gravacoes).padStart(4)); };

try {
  const aps = [];
  await medir(`${N} pessoas abrem o app`, async () => {
    for (let i = 0; i < N; i++) {
      const p = PESSOAS[i % PESSOAS.length];
      const ap = await ig.novoAparelho({ ...p, login: p.login + i, nome: p.nome + ' ' + i }, { tela: i % 2 ? 'android' : 'celular' });
      await ap.ate("typeof window.iniciar === 'function'", 15000); await dorme(500);
      aps.push(ap);
    }
  });
  await medir('cada um entra na lista', async () => { for (const ap of aps) { await ap.js("document.getElementById('start-card').click()"); await ap.ate(`S.songs.length === 6 && getComputedStyle(document.getElementById('splash')).display === 'none'`, 15000); } });
  await medir('cada um abre a 1ª música', async () => { for (const ap of aps) { await ap.js('openSong(0); 0'); await dorme(300); } });
  await medir('cada um passa pelas 6 músicas', async () => { for (let k = 0; k < 5; k++) for (const ap of aps) { await ap.js('navSong(1)'); await dorme(100); } });
  await medir('cada um volta para a lista', async () => { for (const ap of aps) await ap.js('leaveReader()'); });
  await medir('uma pessoa recarrega o app', async () => { await aps[0].recarregar(); await dorme(2500); await aps[0].js("document.getElementById('start-card').click()"); });
  const t = soma();
  console.log(`\ntotal: ${t.leituras} leituras, ${t.gravacoes} gravações (limite diário: 50.000 e 20.000)`);
  // O que não dá para esperar no teste: com a tela acesa, cada aparelho avisa "estou online" a cada 4 min e todos leem.
  const porHora = N * N * 15;
  console.log(`sinal de "online" com os ${N} de tela acesa: cerca de ${porHora} leituras por hora`);
  console.log('quem mais gasta:'); for (const [k, v] of porCaminho()) console.log('  ', String(v).padStart(6), k);
} finally { await ig.fechar(); }
