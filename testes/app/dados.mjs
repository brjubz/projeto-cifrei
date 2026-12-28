// Igreja de mentira: pessoas, músicas, lista, escalas. Nomes e letras inventados.
import { GIST_BANCO, GIST_LISTA } from './servidor.mjs';

export const SENHA = 'teste123';
export const PESSOAS = [
  { login: 'lia', nome: 'Lia Ministra', instrumento: 'Vocal', perm_setlist: true, perm_cifra: true, perm_letra: true },
  { login: 'bento', nome: 'Bento Violao', instrumento: 'Violão', perm_setlist: false, perm_cifra: true, perm_letra: true },
  { login: 'caio', nome: 'Caio Batera', instrumento: 'Bateria', perm_setlist: false, perm_cifra: false, perm_letra: false },
  { login: 'sam', nome: 'Sam Som', instrumento: 'Sonoplasta', perm_setlist: false, perm_cifra: false, perm_letra: false },
  { login: 'duda', nome: 'Duda Voz', instrumento: 'Vocal', perm_setlist: false, perm_cifra: false, perm_letra: true },
  { login: 'teo', nome: 'Teo Teclado', instrumento: 'Teclado', perm_setlist: true, perm_cifra: true, perm_letra: true },
];

const PALAVRAS = 'rio pedra manhã vento luz caminho ponte jardim folha chuva serra canto porto farol trigo nuvem lago trilha barco monte'.split(' ');
const ACORDES = ['G', 'D/F#', 'Em7', 'C9', 'Am7', 'D4', 'D', 'Bm7', 'F', 'C/E', 'A7', 'F#m'];
let semente = 7;
const sorteio = n => (semente = (semente * 1103515245 + 12345) % 2147483648) % n;
const frase = () => Array.from({ length: 4 + sorteio(4) }, () => PALAVRAS[sorteio(PALAVRAS.length)]).join(' ').replace(/^./, c => c.toUpperCase());
const linhaCifra = () => { let l = ''; for (let i = 0; i < 4; i++) l += ACORDES[sorteio(ACORDES.length)].padEnd(8 + sorteio(4)); return l.trimEnd(); };
const estrofe = () => Array.from({ length: 4 }, () => `${linhaCifra()}\n${frase()}`).join('\n');
export const cifra = () => `[Intro] G  D/F#  Em7  C9\n\n${estrofe()}\n\n${estrofe()}\n\n${estrofe()}`;
const bloco = (titulo, extra = '', corpo = cifra()) => `${titulo}\n[ARTIST:Grupo Inventado]\n${extra}${corpo}`;

export function montarDados({ musicas = 540 } = {}) {
  semente = 7;
  const agora = Date.now();
  const titulos = Array.from({ length: musicas }, (_, i) => `${frase()} ${i + 1}`);
  const banco = titulos.map((t, i) => bloco(i % 3 ? t : `${t} (verificado)`)).join('\n\n--END--\n\n') + '\n\n--END--\n';
  const daSemana = ['Manhã de Teste', 'Rio Claro', 'Ponte Antiga', 'Farol Aceso', 'Trigo Novo', 'Serra Alta'];
  const lista = daSemana.map((t, i) => bloco(t, '[LINK_YT:https://www.youtube.com/watch?v=aaaaaaaaaaa]\n', cifra() + `\n[LETRA]\n${frase()}\n${frase()}\n${frase()}\n[/LETRA]`) + '\n\n--END--').join('\n');
  const marcas = Object.fromEntries(daSemana.map(t => [t.toLowerCase(), agora]));

  const documentos = {
    'salas/setlist_musico': { setlistContent: lista, autor: 'admin', ts: agora, marcas },
    'salas/setlist_sync': { setlistContent: lista, autor: 'admin', ts: agora },
    'salas/config_turno': { limiteManha: 3, ts: 1 },
    'salas/home_aviso': { mensagem: 'Ensaio sábado às 16h (aviso de teste)', link: 'https://example.com/', linkTexto: 'Abrir', ate: '2099-12-31' },
    'pads_config/urls': Object.fromEntries(['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'].map(n => [n, '/pads/' + encodeURIComponent(n) + '.mp3'])),
    'salas/playlist_links': { yt: '', sp: '', mo: '' },
  };
  for (const p of PESSOAS) documentos['avatars_musicos/' + p.login] = { ...p, senha: SENHA };
  // 40 escalas, como o banco de verdade
  const inicio = new Date('2026-05-03T12:00:00');
  for (let i = 0; i < 40; i++) {
    const d = new Date(inicio.getTime() + i * 7 * 86400000).toISOString().slice(0, 10);
    documentos['escalas/' + d] = { data: d, obs: '', updatedAt: i + 1, funcoes: [{ funcao: 'Ministração e Voz', nome: 'Lia Ministra' }, { funcao: 'Violão', nome: 'Bento Violao' }, { funcao: 'Bateria', nome: 'Caio Batera' }, { funcao: 'Voz', nome: 'Duda Voz' }] };
  }
  // presença antiga acumulada (41 documentos, como hoje) e chamados antigos
  for (let i = 0; i < 35; i++) documentos['artifacts/cifrei-app/public/data/presence/antigo_' + i] = { name: 'Antigo ' + i, lastActive: agora - 86400000 * (i + 1), uid: 'u' + i };
  for (let i = 0; i < 149; i++) documentos['chamados_ativos/velho_' + i] = { texto: 'antigo', de: 'x', ts: agora - 86400000 * (2 + i % 30), status: 'ok' };
  for (let i = 0; i < 130; i++) documentos['salas/velha_' + i] = { nome: 'x', ativo: false, ts: agora - 86400000 * (2 + i % 40) };
  return { documentos, gists: { [GIST_BANCO]: banco, [GIST_LISTA]: lista }, titulos, daSemana };
}
