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
      "Quem a vê do vale reconhece quatro coisas. Primeiro, as [[duas muralhas]], uma dentro da outra, com cerca de três quilômetros e cinquenta e duas torres. Depois, a [[porta principal]], espremida entre duas torres gêmeas. Acima dos telhados, a [[basílica]], com a rosácea de vitrais na fachada. E lá embaixo, a [[ponte velha]], que cruza o Aude sobre arcos de pedra desde o século XIV.",
      "Em 1849, o governo francês chegou a decidir pela demolição. Os moradores protestaram, e a restauração coube ao arquiteto Eugène Viollet-le-Duc. Em 1997, a UNESCO declarou a cidade Patrimônio Mundial.",
      "Um gravador do século XIX copiou a paisagem para um livro de viagens. Trabalhou de memória, à luz de vela, e a cópia saiu com defeitos.",
    ],
    riddle:
      "Quatro vezes o gravador desobedeceu à paisagem, e em cada desobediência escondeu uma letra pequena demais para os olhos. A lente que as revela ficou com quem responde às perguntas de quem chega perdido.",
    hints: [
      "O segundo parágrafo é o original; a gravura, a cópia. Onde as duas discordam, há algo a ver de perto.",
      "A lente não está no livro. Está guardada na página de quem tira dúvidas no admin, junto do que flutua sobre a pergunta.",
      "Uma letra na muralha, uma na porta, uma na basílica e uma na ponte, nesta ordem.",
    ],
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
      "Quem marcava os pontos era um velho copista, que nunca confiou em algarismos: para ele, um era A.",
    ],
    riddle:
      "A contagem final ainda não foi feita. Quando for, o que o copista vai escrever na folha, um jogador depois do outro?",
    hints: [
      "É a contagem do fim do jogo, obra por obra, com o que cada boneco ainda tem embaixo de si.",
      "Com boneco em cima, há três cidades, cinco estradas e dois mosteiros. Atenção às obras divididas e às que ficaram incompletas.",
      "Os cinco totais ficam entre 1 e 21, e a folha do copista não tem um número sequer.",
    ],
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
      "Toda fortaleza tem também um fosso. O deste admin não aparece em menu nenhum, e quem mora nele é uma serpente velha, que já corria num fliperama de 1976 e passou os anos noventa morando em milhões de celulares.",
      "A serpente não conhece letras. Conhece só os quatro ventos, norte, sul, leste e oeste, e quantos passos dar em cada um.",
    ],
    riddle:
      "Bata no brasão do alto do menu tantas vezes quantos são os dedos de uma mão, sem pausa. Alimente a serpente até o número do azar, e ela ditará o caminho. Siga-o num papel quadriculado, erguendo a pena a cada barra.",
    hints: [
      "O brasão fica no topo do menu lateral. Os toques precisam ser rápidos, um atrás do outro.",
      "O número do azar é o da sexta-feira temida. Quando o placar chega nele, aparece no fosso algo que não é comida comum.",
      "N sobe, S desce, L vai para a direita, O para a esquerda. Cada trecho entre barras é uma letra; o número é quantos quadradinhos andar.",
    ],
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
      "A ideia voltou com eles para Brasília. Faltava decidir o que mudar nela.",
    ],
    riddle:
      "Letras soltas não dizem nada. Falta o que se põe entre as páginas para não perder o lugar. Este se perdeu de vez e foi parar na página que não existe.",
    hints: [
      "Quem perde o lugar no livro acaba numa página que não está em índice nenhum, nem no menu.",
      "Um endereço inventado, digitado na barra do navegador, leva até lá. Com o marcador em mãos, ele se arrasta por cima da página de letras.",
      "O canto de cima, à esquerda, do marcador vai no terceiro dia, na quarta parada. Os furos se leem como um livro: linha a linha, da esquerda para a direita.",
    ],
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
      "Em maio de 2013, Fábio e Salimar abriram as portas do Carcassonne Pub, o primeiro do Distrito Federal com essa proposta.",
      "A ideia da viagem estava lá, inteira, com uma troca só: a estante ficou, mas os livros saíram, e no lugar deles entrou outra coisa que também se tira da prateleira, se leva para a mesa e só funciona com gente em volta.",
      "O nome da casa fecha o círculo: vem das peças de um professor alemão, que vieram das muralhas do sul da França. E o chão do salão, lajota por lajota, guarda tudo o que foi dito até aqui.",
    ],
    riddle:
      "Cada resposta anterior é uma estrada de lajotas vizinhas, de lado, nunca na diagonal. Tire as quatro estradas do chão. As lajotas que sobram, lidas como se lê um livro, dão o nome que a estante ganhou.",
    hints: [
      "As quatro estradas são as respostas dos capítulos 1 a 4, escritas com acento e cedilha.",
      "Comece pela mais longa: ela tem menos caminhos possíveis, e o resto se encaixa.",
      "Sobram oito lajotas. Assim como a biblioteca guarda livros, a resposta guarda outra coisa.",
    ],
    spot: null,
    fragment: null,
    answers: ["LUDOTECA", "A LUDOTECA", "UMA LUDOTECA"],
  },
];
