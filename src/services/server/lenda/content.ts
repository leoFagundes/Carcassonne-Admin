// Capítulos 1–5 da Lenda da Muralha (temporada 2): história, enigma, dicas,
// lugar do selo, o que ele entrega e respostas aceitas. Só o servidor lê este
// arquivo (via store.ts, que tem "server-only"); aqui não há import de
// "server-only" para o vitest conseguir carregar.
//
// Respostas já normalizadas (maiúsculas, sem acento, espaços simples). Só a
// forma que o enigma dá: o capítulo 5 usa as quatro primeiras como estão.
// "[[x]]" na história = trecho dourado.
// As imagens saem de scripts/lenda/*.cjs, que também conferem as contas.

import type { ChapterContent } from "@/lenda/engine";

export const CHAPTERS: ChapterContent[] = [
  {
    n: 1,
    title: "Cinquenta e Duas Torres",
    image: "/images/lenda/cap-1.svg",
    // a mesma gravura com as letras miúdas: só vai depois do selo
    imageWithTool: "/images/lenda/cap-1-818bd58b64.svg",
    tool: { kind: "lente" },
    story: [
      "Muito antes de ser fortaleza, o morro sobre o rio Aude já era habitado. Os romanos ergueram ali as primeiras muralhas, os visigodos vieram depois, e a cidade atravessou mais de dois mil anos de cercos e reconstruções.",
      "Quem a vê do vale reconhece quatro coisas. Primeiro, as [[duas muralhas]], estranhamente um pouco mais afastadas do resto do castelo, com cerca de três quilômetros e cinquenta e duas torres. Depois, perto da [[porta principal]], espremida entre duas torres tortas. Acima dos telhados, a [[basílica]], com a rosácea de vitrais na fachada. E lá embaixo, a [[ponte velha]], que cruza o Aude sobre arcos de pedra desde o século XIV.",
      "Em 1849, o governo francês chegou a decidir pela demolição. Os moradores protestaram, e a restauração coube ao arquiteto Eugène Viollet-le-Duc. Em 1997, a UNESCO declarou a cidade Patrimônio Mundial.",
      "Um gravador do século XIX copiou a paisagem para um livro de viagens. Trabalhou de memória, à luz de vela, e a cópia saiu com defeitos.",
    ],
    riddle:
      "A lente que revela seus detalhes ficou no lugar em que as dúvidas de quem chega perdido são respondidas.",
    hints: [], // sem dicas: o jogo não libera nenhuma
    spot: "ajuda",
    fragment: "Uma lente de gravador. Passe-a sobre a gravura.",
    answers: ["CITE", "LA CITE", "A CITE"],
  },
  {
    n: 2,
    title: "O Fim da Partida",
    image: "/images/lenda/cap-2-tabuleiro.svg",
    // a foto da caixa entrega o nome: só depois de resolvido
    imageAfter: "/images/lenda/cap-2.png",
    story: [
      "Em 2000, um professor alemão levou a cidade para cima da mesa. A ideia veio numa viagem de férias ao sul da França, e o que saiu dela foi um tabuleiro que só existe depois que a partida começa: cada peça traz um pedaço de cidade, estrada, mosteiro ou campo.",
      "Acima, uma partida de cinco que terminou na última peça e ficou assim, intocada. Jogavam nesta ordem: vermelho, azul, amarelo, verde e preto.",
      "Quem anotava os pontos era um velho copista que desprezava os algarismos; para ele, o número um sempre começava na letra A.",
    ],
    riddle: "A partida acabou, mas o pergaminho ainda espera o veredito final.",
    hints: [], // sem dicas: o jogo não libera nenhuma
    spot: null,
    fragment: null,
    answers: ["KLAUS"],
  },
  {
    n: 3,
    title: "O Fosso",
    image: null,
    story: [
      "Entre as duas muralhas da cidade velha corre um corredor de terra batida, largo o bastante para cavalos. Na Idade Média, era ali que os cavaleiros treinavam e disputavam torneios, protegidos pela muralha de fora e vigiados pela de dentro.",
      "Contudo, a defesa da cidadela não termina nas torres; abaixo delas estende-se um fosso, covil de uma velha serpente — parente distante daquela que devorava pontos nos fliperamas.",
      "Ao contrário dos monges do castelo, a fera não entende palavras ou pergaminhos. O único idioma que guia seu rastejar é a rosa dos ventos e quantos passos dar.",
    ],
    riddle:
      "Toque o emblema que coroa o alto do reino em uma cadência firme, seguindo a conta exata de uma única mão. Saciada a fera até o número temido pelos supersticiosos - o número do azar. Trace o percurso sobre uma malha de quadrados, lembrando de recolher a pena a cada novo salto.",
    hints: [], // sem dicas: o jogo não libera nenhuma
    spot: "fosso",
    fragment:
      "S4 L3 | S4 | O3 S4 L1 S1 L1 N1 L1 | N4 L3 S4 N2 O3 | O3 S2 L3 S2 O3",
    answers: ["LICAS", "AS LICAS"],
  },
  {
    n: 4,
    title: "A Viagem",
    image: null,
    grid: [
      "GNSDAZLLA",
      "NSPCRRVCI",
      "EHLAECHSM",
      "ICHNGTOOI",
      "ISAAUDQDG",
      "CEBTDANZR",
      "ENVETRAED",
      "PTAPNEAVS",
    ],
    tool: {
      kind: "marcador",
      holes: [
        [0, 1],
        [0, 4],
        [1, 2],
        [2, 0],
        [3, 3],
        [4, 1],
        [4, 4],
      ],
    },
    story: [
      "Fábio Almeida e Salimar Morais eram um casal apaixonado por gastronomia e por tudo o que reúne gente em volta de uma mesa.",
      "Numa viagem pela Europa, entraram em pubs que guardavam uma surpresa: livros à disposição dos clientes. Qualquer um podia escolher um, levar para a mesa e ler entre um gole e outro.",
      "Do caderno da viagem sobrou a página abaixo: oito dias em oito linhas, uma parada por coluna, tudo em letras miúdas. Na margem, a lápis: “foi no terceiro dia, a partir da quarta parada, que tudo começou”.",
      "A ideia voltou com eles para Brasília — mas, em vez de histórias em papel, o que precisava de abrigo ali eram caixas e tabuleiros.",
    ],
    riddle:
      "Letras soltas não dizem nada. Falta o que se põe entre as páginas para não perder o lugar. Este se perdeu de vez e foi parar na página que não existe.",
    hints: [], // sem dicas: o jogo não libera nenhuma
    spot: "perdida",
    fragment: "Um marcador de páginas, furado.",
    answers: ["ESTANTE", "A ESTANTE"],
  },
  {
    n: 5,
    title: "A Casa",
    image: "/images/lenda/cap-5-salao.svg",
    // a foto dos fundadores fecha o livro: só depois de resolvido
    imageAfter: "/images/lenda/cap-5.png",
    story: [
      "Em maio de 2013, Fábio e Salimar abriram as portas do Carcassonne Pub, um dos primeiros do Distrito Federal com essa proposta.",
      "A ideia da viagem estava lá, inteira, com uma troca só: a estante ficou, mas os livros saíram, e no lugar deles entrou outra coisa que também se tira da prateleira, se leva para a mesa e só funciona com gente em volta.",
      "O nome da casa fecha o círculo: vem das peças de um professor alemão, que vieram das muralhas do sul da França. E o chão do salão, lajota por lajota, guarda tudo o que foi dito até aqui.",
    ],
    riddle:
      "Cada resposta já encontrada traça uma estrada de lajotas unidas apenas pelas bordas, jamais pelas quinas. O nome que o lugar ganhou não está nesses quatro caminhos, mas sim nas pedras que eles deixaram para trás, lidas como as linhas de um livro.",
    hints: [], // sem dicas: o jogo não libera nenhuma
    spot: null,
    fragment: null,
    answers: ["LUDERIA", "A LUDERIA", "UMA LUDERIA"],
  },
];
