# Importador de cifras — análise e projeto

## 1. Arquitetura atual

- **App** (`Cifrei/index.html`) e **admin** (`Cifrei Admin/index.html`): HTML e JavaScript em arquivo único, sem framework e sem build.
- **Servidor:** só um Worker da Cloudflare (atalhos, aviso no Telegram, reset da lista).
- **Dados:** Firestore (lista da semana, escalas, usuários) e um Gist do GitHub com o banco de músicas em um único texto.
- **Login:** conferido no próprio navegador.
- **Música:** bloco de texto `título / [ARTIST] / [LINK_YT] / [LINK_SP] / cifra / [LETRA]…[/LETRA] / --END--`.
- **Já existe:** importação em massa de texto, edição no banco, transposição no app, destaque automático do refrão.

## 2. Problemas encontrados

- A posição dos acordes existe só como espaços no texto. Não há seções, capo, andamento nem confiança.
- Uma página colada inteira leva menus e propaganda para dentro da música.
- Duplicidade é checada só pelo título exato.
- Não há importação de arquivo nem histórico de versões.
- O admin tem um "Importar do CifraClub" que lê o site por intermediários. Isso contraria a regra de só usar fontes permitidas. O novo importador não usa essa função. Recomendação: removê-la.
- Anteriores a este trabalho: chaves no código do admin e regras abertas no banco. Precisam de um trabalho próprio de segurança.

## 3. Arquitetura

```
ENTRADA (colar | arquivo | JSON | música do banco)
  → EXTRATOR (txt, docx, pdf)
  → VALIDADOR
  → PARSER (classifica linha por linha, separa o que não é cifra)
  → NORMALIZADOR (acordes, espaços, símbolos)
  → ESTRUTURADOR (seções, ordem, repetições, tom, confiança)
  → EDITOR (revisão)
  → GRAVAÇÃO (estrutura no Firestore + texto no formato atual)
```

Tudo roda no navegador, sem IA e sem custo. O formato de texto continua sendo o que o app lê, gerado a partir da estrutura.

O parser tem dois modos. Na **importação** ele limpa o que não é cifra e detecta título, tom e seções. Ao abrir uma **música que já está no banco** (modo integral) ele não descarta nada: o texto volta igual.

## 4. Arquivos

| Arquivo | Conteúdo |
|---|---|
| `Cifrei Admin/importador/nucleo.js` | parser, acordes, transposição, JSON, duplicidade (funções puras) |
| `Cifrei Admin/importador/arquivos.js` | leitura de TXT, DOCX e PDF |
| `Cifrei Admin/importador/tela.js` | tela de importação, editor e gravação |
| `Cifrei Admin/index.html` | só o lugar da tela e os três scripts |
| `testes/importador/` | testes automáticos |

O app dos músicos não muda.

## 5. Fluxo de dados

Conteúdo fornecido → rascunho estruturado → revisão → ao salvar: (a) nova versão em `salas/cifra_{título}`; (b) texto gerado no banco atual, pela gravação que já existe (mescla com o servidor); (c) opcionalmente, na lista da semana.

## 6. Banco de dados

```
salas/cifra_{id}   tipo, titulo, artista, tom, capo, andamento, versaoAtual, atualizadoEm,
                   versoes: [ { v, titulo, tom, criadoEm, criadoPor, musica (JSON abaixo) } ]   (10 últimas)
```

`{id}` é o título normalizado, e "Título (versão 2)" fica no mesmo documento. Cada abertura no editor custa 1 leitura.

As regras do banco recusam coleção nova (erro 403). Por isso a estrutura fica em `salas`, que já é permitida e não é listada por ninguém, sem mexer em regra de segurança. O texto do banco continua sendo a referência: se a música for mudada por outro caminho, o editor lê o texto. Repertórios, favoritos e tom da equipe podem depois apontar para `{id}` e `v`.

## 7. JSON da música

```json
{
  "formato": "cifrei/1",
  "titulo": "", "artista": "", "tom": "G", "capo": 0, "andamento": null, "observacoes": "",
  "secoes": [
    { "id": "s1", "tipo": "verso", "rotulo": "Primeira parte",
      "linhas": [ { "texto": "Tu és fiel Senhor", "acordes": [ { "a": "C", "pos": 0 }, { "a": "G", "pos": 11 } ] } ] }
  ],
  "ordem": [ { "secao": "s1", "vezes": 1 } ],
  "confianca": { "titulo": 0.9, "artista": 0.9, "tom": 0.99, "secoes": 0.95, "acordes": 0.99 }
}
```

`pos` é a coluna do acorde sobre a letra. Linha só de acordes tem `texto` vazio. Tablatura fica em `{ "tab": "…" }`. Linha com barras, "2x" ou anotação guarda o original em `molde`, e a transposição troca só os acordes dentro dele. Nesta versão o nome do artista é o único dado de autoria, e instrumento por versão ainda não tem campo.

## 8. Estratégia do parser

1. Normaliza quebras de linha, tabulações e símbolos, sem mexer nos recuos.
2. Classifica cada linha: acordes, seção, tablatura, dados (tom, capo, andamento, artista), letra ou vazia.
3. Acha o trecho que é cifra. O resto vai para "trechos deixados de fora", visíveis na revisão.
4. Junta cada linha de acordes com a linha de letra de baixo, guardando as colunas.
5. Seção com rótulo usa o rótulo. Sem rótulo, infere e marca confiança menor. Blocos iguais viram repetição.
6. Tom vem do texto; sem ele, é estimado pelos acordes.
7. Linha que parece de acordes mas tem pedaço desconhecido é destacada: "Não consegui interpretar este trecho."
8. Acordes que o app não reconhece são gravados na grafia equivalente (`B°` → `Bdim`, `C7/9` → `C7(9)`), com aviso na revisão.

## 9. Testes

```powershell
node --test testes/importador/nucleo.test.mjs
node testes/importador/navegador.mjs
```

- Unidade (Node, 15 casos): acordes, posições, seções, repetições, tom, capo, limpeza de página, transposição nos 12 tons, DOCX, PDF, duplicidade.
- Compatibilidade: o texto gerado é reconhecido e transposto pelas funções do próprio app.
- Ponta a ponta no navegador (31 verificações), com banco e GitHub simulados e sem internet: importar, revisar, salvar, reabrir, transpor, repetida, falha ao salvar, celular.
- Conferência em 28/12/2026 com as 542 músicas do banco, só leitura: 542 abriram e saíram idênticas, e a transposição bateu com a do app nas 542. 22 têm algum trecho marcado para revisão (anotações como "2a vez" e "4/4").

Os testes usam letras inventadas.
