// Capítulos 1–5 da Lenda da Muralha (temporada 1): história, enigma, lugar do
// selo, fragmento e respostas aceitas. Só o servidor lê este arquivo (via
// store.ts, que tem "server-only"); aqui não há import de "server-only" para o
// vitest conseguir carregar.
//
// Respostas já normalizadas (maiúsculas, sem acento, espaços simples).
// "[[x]]" na história = trecho dourado.

import type { ChapterContent } from "@/lenda/engine";

export const CHAPTERS: ChapterContent[] = [
  {
    n: 1,
    title: "Cinquenta e Duas Torres",
    image: "/images/lenda/cap-1.svg",
    story: [
      "Muito antes de ser fortaleza, o morro sobre o rio Aude já era habitado. Os romanos ergueram ali as primeiras muralhas, os visigodos vieram depois, e a cidade atravessou mais de dois mil anos de cercos e reconstruções.",
      "Terminou cercada por duas muralhas, uma dentro da outra, que somam cerca de três quilômetros e cinquenta e duas torres. Em 1849, o governo francês chegou a decidir pela demolição. Os moradores protestaram, e a cidade ficou de pé.",
      "A restauração coube ao arquiteto Eugène Viollet-le-Duc. Os telhados em cone que ele pôs nas torres são discutidos até hoje, mas viraram o retrato do lugar. Em 1997, a UNESCO declarou a cidade Patrimônio Mundial.",
      "No século XIII, do outro lado do rio, nasceu uma cidade baixa, de ruas retas. Para não confundir as duas, quem mora ali chama a velha, lá no alto, por um nome curto, de uma palavra só.",
    ],
    riddle:
      "O nome curto da cidade velha está guardado onde o próprio admin pergunta como pode ajudar, junto da boia que flutua sobre a pergunta.",
    spot: "ajuda",
    fragment: "CITÉ",
    answers: ["CITE", "LA CITE", "A CITE"],
  },
  {
    n: 2,
    title: "A Assinatura",
    image: "/images/lenda/cap-2.png",
    // a foto mostra o nome do autor na caixa: só aparece depois de resolvido
    imageWhen: "solved",
    story: [
      "Em 2000, um professor alemão levou a cidade para cima da mesa. A ideia veio numa viagem de férias, e o que saiu dela foi um tabuleiro que só existe depois que a partida começa.",
      "1. O tabuleiro nasce peç[[A]] por peça. São setenta e duas, e nenhuma partida desenha d[[U]]as vezes a mesma paisagem.",
      "2. Em 2001 recebeu o Spiel des Jahres, o p[[R]]êmio alemão de jogo do ano, o mais respeitado no mundo dos jo[[G]]os de tabuleiro.",
      "3. Cada peça traz um pedaço de cidade, estrada, mosteiro ou campo, e a pai[[S]]agem só existe depois de montada.",
      "4. Quem o publicou foi a Hans im Glüc[[K]], editora a[[L]]emã de Munique.",
      "5. Foi numa partida d[[E]]le, ainda em 2000, que os bonequinhos de madeira ganharam um [[N]]ome: meeple, junção de my e people atribuída a uma jogadora americana.",
      "6. [[J]]á o nome da editora vem de um conto dos Br[[Ü]]der Grimm: um rapaz troca um pedaço de ouro por um cavalo, o cavalo por uma vaca, e segue trocando até voltar para casa sem nada, e feliz.",
      "4 – 1 – 3 – espaço – 6 – 2 – 5",
    ],
    riddle:
      "Desta vez nada se esconde pelo admin. As letras douradas, lidas na ordem anotada ao pé das frases, assinam a obra.",
    spot: null,
    fragment: null,
    answers: ["KLAUS JURGEN", "KLAUS-JURGEN", "KLAUS JUERGEN", "KLAUS JURGEN WREDE", "KLAUS-JURGEN WREDE"],
  },
  {
    n: 3,
    title: "O Fosso",
    image: null,
    story: [
      "Toda fortaleza tem um fosso. O deste admin não aparece em menu nenhum, e quem mora nele é uma serpente.",
      "Ela é mais velha que o pub. Em 1976 já corria num fliperama chamado Blockade; em 1997 entrou nos celulares Nokia e passou a morar em milhões de bolsos.",
      "No fosso do admin, cresce a cada mordida e acelera junto. Os melhores ficam no placar, com nome e pontos, e há um modo com obstáculos para quem acha o caminho livre fácil demais.",
    ],
    riddle:
      "Bata cinco vezes, depressa, no brasão do alto do menu, e alimente a serpente do fosso até ela devolver o selo.",
    spot: "fosso",
    fragment: "TREZE",
    answers: ["TREZE", "13"],
  },
  {
    n: 4,
    title: "A Viagem",
    image: null,
    story: [
      "Fábio Almeida e Salimar Morais eram um casal apaixonado por gastronomia e por tudo o que reúne gente em volta de uma mesa.",
      "Numa viagem pela Europa, entraram em pubs que guardavam uma surpresa: livros à disposição dos clientes. Qualquer um podia escolher um, levar para a mesa e ler entre um gole e outro.",
      "A ideia voltou com eles para Brasília. Faltava decidir o que mudar nela.",
    ],
    riddle:
      "A palavra que esta viagem deixou ficou guardada no seu próprio retrato. Clique no seu nome, ao pé do menu, e olhe de perto.",
    spot: "retrato",
    fragment: "ESTANTE",
    answers: ["ESTANTE", "ESTANTES", "A ESTANTE"],
  },
  {
    n: 5,
    title: "A Casa",
    image: "/images/lenda/cap-5.png",
    story: [
      "Em maio de 2013, Fábio e Salimar abriram as portas do Carcassonne Pub, o primeiro do Distrito Federal com essa proposta.",
      "A ideia da viagem estava lá, inteira, com uma troca só: os livros saíram, e no lugar deles entrou outra coisa que também se tira da prateleira, se leva para a mesa e só funciona com gente em volta.",
      "O nome da casa fecha o círculo. Vem das peças de Klaus-Jürgen Wrede, que vieram das muralhas do sul da França.",
      "Desde então, o salão existe para o que acontece quando as pessoas se sentam frente a frente.",
    ],
    riddle: "Leve a palavra que o retrato guardava até o salão do pub: o que ocupa hoje o lugar dos livros?",
    spot: null,
    fragment: null,
    answers: [
      "JOGOS",
      "JOGOS DE TABULEIRO",
      "OS JOGOS",
      "JOGO",
      "JOGO DE TABULEIRO",
      "JOGOS DE MESA",
      "BOARD GAMES",
      "BOARDGAMES",
    ],
  },
];
