// Destaque do refrão: roda a função do próprio app sobre letras inventadas.
// Uso: node testes/app/refrao.mjs
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../../Cifrei/index.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const trecho = (ini, fim) => {
  const i = html.indexOf(ini);
  const j = html.indexOf(fim, i + ini.length);
  if (i < 0 || j < 0) throw new Error('trecho não encontrado: ' + ini);
  return html.slice(i, j);
};
const { acharRefrao, isChord } = new Function([
  trecho('const CH_P = ', 'const COLORS'),
  trecho('function chordTok(', '\nfunction isChord'),
  trecho('function isChord(', '\nfunction firstChord'),
  trecho('// ── REFRÃO ──', '\nfunction renderCifra'),
  'return { acharRefrao, isChord };',
].join('\n'))();

let ok = 0, falhas = 0;
const confere = (nome, veio, esperado) => {
  const certo = JSON.stringify(veio) === JSON.stringify(esperado);
  certo ? ok++ : falhas++;
  console.log((certo ? '✔ ' : '✖ ') + nome + (certo ? '' : '\n    esperado ' + JSON.stringify(esperado) + '\n    veio     ' + JSON.stringify(veio)));
};
// devolve só as frases pintadas
const pintadas = (cifra, letra) => {
  const linhas = cifra.split('\n');
  const { refrao } = acharRefrao(linhas, letra, isChord);
  return linhas.filter((l, i) => refrao.has(i) && !isChord(l) && l.trim());
};
const comAcordes = estrofes => estrofes.map(e => e.map(l => 'G        C        D\n' + l).join('\n')).join('\n\n');
const emLetra = estrofes => estrofes.map(e => e.join('\n')).join('\n\n');

const FIM = 'Teu nome é bom, Senhor';
const v1 = ['Cedo levanto e olho o céu da cidade', 'A rua acorda devagar ao redor', 'Lembro da graça que me trouxe aqui', FIM];
const v2 = ['Quando a noite pesa sobre o peito', 'E o caminho parece longo demais', 'Volto à palavra que sustenta o passo', FIM];
const coro = ['Grande é a tua fidelidade sobre mim', 'Nova a cada novo amanhecer', 'Firme como a rocha junto ao mar', FIM];
const preparo = ['Abro as janelas do meu coração', 'Para que a luz venha me alcançar'];
const ponte = ['Tudo passa, a tua aliança fica', 'Tudo muda, o teu amor não muda'];

confere('a última frase da estrofe não é pintada, mesmo igual à última do refrão',
  pintadas(comAcordes([v1, coro, v2]), emLetra([v1, coro, v2, coro, coro])), coro);

confere('refrão escrito um pouco diferente na cifra é pintado inteiro',
  pintadas(comAcordes([v1, [coro[0], 'Nova em cada novo amanhecer', coro[2], coro[3]]]), emLetra([v1, coro, v2, coro])),
  [coro[0], 'Nova em cada novo amanhecer', coro[2], coro[3]]);

confere('a preparação antes do refrão fica sem destaque',
  pintadas(comAcordes([v1, preparo, coro]), emLetra([v1, preparo, coro, v2, preparo, coro])), coro);

confere('a ponte que volta menos vezes não é pintada',
  pintadas(comAcordes([v1, coro, ponte]), emLetra([v1, coro, v2, coro, ponte, coro, ponte, coro])), coro);

confere('frase em eco no fim do refrão continua pintada',
  pintadas(comAcordes([v1, [...coro, FIM]]), emLetra([v1, coro, v2, coro])), [...coro, FIM]);

confere('refrão que é só o fim de cada estrofe',
  pintadas(comAcordes([[v1[0], v1[1], ...preparo], [v2[0], v2[1], ...preparo]]),
    emLetra([[v1[0], v1[1], ...preparo], [v2[0], v2[1], ...preparo], [v1[2], v2[2], ...preparo]])),
  [...preparo, ...preparo]);

confere('sem nada que volte, nada é pintado',
  pintadas(comAcordes([v1, v2.slice(0, 3), coro.slice(0, 3)]), emLetra([v1, v2.slice(0, 3), coro.slice(0, 3)])), []);

confere('letra corrida (hino) ainda pinta o que se repete',
  pintadas(comAcordes([[...v1.slice(0, 3), coro[0], coro[1], ...v2.slice(0, 3), coro[0], coro[1]]]), ''),
  [coro[0], coro[1], coro[0], coro[1]]);

const marcada = [...v1, '', '[Refrão]', ...coro, '', ...v2].join('\n');
confere('a marca [Refrão] continua mandando', pintadas(marcada, ''), coro);

console.log(`\n${ok} de ${ok + falhas} ok`);
process.exit(falhas ? 1 : 0);
