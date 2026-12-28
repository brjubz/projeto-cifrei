// Tira do app e do admin as funções reais de leitura e transposição, para os testes
// conferirem o importador contra o que os músicos vão ver.
import { readFileSync } from 'node:fs';

const raiz = new URL('../../', import.meta.url);
const linhasDe = arquivo => readFileSync(new URL(arquivo, raiz), 'utf8').replace(/\r/g, '').split('\n');

function trecho(linhas, inicio) {
  const i = linhas.findIndex(l => inicio.test(l));
  if (i < 0) throw new Error('Não achei no HTML: ' + inicio);
  if (!/^(async )?function/.test(linhas[i]) || /\}\s*$/.test(linhas[i])) return linhas[i];
  let j = i + 1;
  while (linhas[j] !== '}') j++;
  return linhas.slice(i, j + 1).join('\n');
}

function montar(arquivo, inicios, nomes) {
  const linhas = linhasDe(arquivo);
  return new Function(inicios.map(r => trecho(linhas, r)).join('\n') + `\nreturn { ${nomes} };`)();
}

export const app = () => montar('Cifrei/index.html', [/^const SCALE=/, /^const F2S=/, /^const CH_P =/, /^const CRE =/,
  /^function chordTok\(/, /^function isChord\(/, /^const S2F=/, /^function transpNote\(/, /^function transpChord\(/, /^function transpLinha\(/],
'isChord, transpLinha, chordTok, CRE');

export const admin = () => montar('Cifrei Admin/index.html', [/^function slAparar\(/, /^const CH_P =/, /^const CRE =/,
  /^function isChordLine\(/, /^function firstChord\(/, /^function parseSongs\(/, /^function songsToRaw\(/],
'parseSongs, songsToRaw');

// acordes de um texto, como o app os enxerga, em número da nota (C# e Db são a mesma)
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
export function acordesDoApp(funcoes, cifra, passos = 0) {
  // mesma limpeza que o app faz antes de desenhar a cifra
  const limpa = cifra.replace(/[\u200b-\u200d\u2060\ufeff]/g, '').replace(/♯/g, '#').replace(/♭/g, 'b');
  return limpa.split('\n').filter(l => funcoes.isChord(l)).flatMap(l => {
    const linha = passos ? funcoes.transpLinha(l, passos) : l;
    return linha.trim().split(/\s+/).map(w => funcoes.chordTok(w)).filter(c => c && funcoes.CRE.test(c))
      .map(c => c.replace(/[A-G][b#]?/g, n => '<' + (PC[n] ?? n) + '>'));
  });
}
