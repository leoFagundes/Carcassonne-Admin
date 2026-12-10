# A Lenda da Muralha — design

Substitui 100% o enigma atual da tela de login do admin (`src/components/puzzle.tsx`,
`src/components/puzzleTooltip.tsx` e a "visão resolvida" em `src/app/page.tsx`).

## Por quê

O enigma é uma brincadeira para quem trabalha no site e uma homenagem (à cidade,
ao criador do jogo e aos fundadores do pub). O atual se joga uma vez, ninguém
fica sabendo quem resolveu, a resposta está no código da página e o prêmio
(dois cartões de texto) nem aparece no celular. O dono quer algo inovador,
bonito, com boa UX, que deixe marca e deixe os outros curiosos.

## Objetivos

- Uma caça ao tesouro em capítulos, usando o próprio admin como tabuleiro.
- Cada capítulo conta um pedaço da história (a homenagem), em ordem.
- No fim, a pessoa grava um nome na **Muralha** (fundo do login) e ganha uma
  **conquista** visível no card dela em Usuários (e em Minha conta).
- Ninguém acha respostas, pistas futuras ou textos dos capítulos lendo o
  código do navegador: tudo isso vem do servidor, conforme o progresso.
- Lindo no computador e no celular.

## Fora do escopo

- Temporadas novas / editor de enigmas (o modelo de dados já guarda `season: 1`).
- Ranking por tempo.
- Pistas no site do cliente (fora do admin).

## O que faria isto dar errado mesmo funcionando

- Pista escondida numa página que parte da equipe não abre (permissões).
- Pista tão escondida que ninguém termina, ou tão óbvia que vira formulário.
- Spoiler no código do navegador ou na Ajuda.
- Selos aparecendo para quem não começou (estraga a surpresa) ou quebrando o
  layout das páginas onde ficam.
- Nome ofensivo na Muralha sem jeito de tirar.

## Abordagens consideradas

- **A. Caça ao tesouro pelo admin, com a Muralha de nomes** — escolhida pelo dono.
- B. Quebra-cabeça de peças no login — bonito, mas se resolve numa sentada.
- C. Pergaminho cifrado — bom desafio, mas pouca exploração e a homenagem só no fim.

## Como funciona (experiência)

### Começo: a pedra solta (login, sem estar logado)

O login ganha, na base da tela, uma **muralha** desenhada (pedras em CSS/SVG,
tom escuro com rejunte dourado bem sutil). Nas pedras gravadas aparecem os
nomes de quem já desvendou (fonte Cinzel, dourado baixo, com a data ao passar o
mouse). Pedras ainda vazias completam a fileira.

Uma das pedras está **levemente torta**. Clicar nela (ou Enter, é um botão)
desliza a pedra e abre o **Prólogo** num pergaminho: a lenda da Dama Carcas e o
porco atirado das muralhas. O pergaminho termina com: *"A porta está atrás do
seu nome. Entre, e procure o selo."* e guarda no aparelho que a lenda começou.

### O selo na barra lateral

Depois de entrar, quem começou a lenda (no aparelho ou com progresso salvo no
servidor) vê um **selo de cera** pequeno ao lado do próprio perfil na barra
lateral. Ele abre `/lenda`: a página do pergaminho. Quem não começou não vê nada.
`/lenda` fica fora do menu; sem progresso, mostra só uma muralha e "Ainda não
é hora. Tudo começa onde se entra.".

### A página /lenda

- Topo: **cinco torres** (uma por capítulo); a torre do capítulo resolvido
  acende (chama dourada). Nomes dos capítulos aparecem só depois de resolvidos.
- Centro: o **pergaminho** do capítulo atual — ilustração/foto quando houver,
  o texto da história e o **enigma** (em itálico, separado por um ornamento).
- Embaixo: o **cadeado** — campo da resposta com botão "Selar". Erro: o campo
  treme e aparece uma frase do tema ("A pedra não se move."). Acerto: o selo de
  cera "carimba" o pergaminho, a torre acende e o próximo capítulo desenrola.
- Capítulos anteriores ficam relidos num "livro" (lista recolhida) abaixo.
- Animações respeitam `prefers-reduced-motion` (vira troca simples).

### Os selos escondidos (as pistas)

Cada enigma aponta para um lugar do admin **que todo admin abre** (sem regra em
`ROUTE_ACCESS`: login, barra lateral, Ajuda, Minha conta, Snake). Lá aparece um
**selo** pequeno (8–12 px, discreto, um brilho a cada poucos segundos) **só para
quem está naquele capítulo**. Clicar no selo pede ao servidor o **fragmento**
(uma palavra ou número), mostrado num mini-pergaminho flutuante e guardado no
"livro" de /lenda. O fragmento é a resposta do capítulo (ou parte dela).

### Capítulos (minha proposta de conteúdo)

| # | Nome | Homenagem | Onde está o selo | Resposta |
|---|------|-----------|------------------|----------|
| 0 | Prólogo | A Dama Carcas e o porco (lenda do nome) | Pedra torta no login | — (só abre) |
| 1 | A Cidade | Carcassonne real: 2.000 anos, 3 km de muralhas, 52 torres, Viollet-le-Duc | Ajuda: no ornamento do título "Como podemos ajudar?" (enigma: "Onde se pede ajuda, uma torre guarda o nome da cidade velha") | fragmento **CITÉ** → digitar **CITÉ** |
| 2 | O Criador | Klaus-Jürgen Wrede, 2000, Spiel des Jahres 2001 | O próprio pergaminho: seis frases com letras douradas e a ordem 4-1-3 · 6-2-5 (a homenagem ao enigma antigo) | **KLAUS JÜRGEN** |
| 3 | O Fosso | A serpente do fosso (o jogo escondido do admin) | Snake (abre clicando 5x no logo): ao comer **13** vezes, o selo aparece no tabuleiro | **TREZE** (fragmento) |
| 4 | A Viagem | A viagem à Europa e os pubs com estantes de livros | Minha conta: no card Perfil, junto à foto, sem atrapalhar a troca de foto (enigma: "O próprio retrato guarda a palavra") | **ESTANTE** |
| 5 | A Casa | Fábio Almeida e Salimar Morais, maio de 2013, livros viram jogos | Sem selo: a resposta sai da história e do fragmento anterior (enigma: "Na estante, o que tomou o lugar dos livros?") | **JOGOS** (vale também "JOGOS DE TABULEIRO") |

Respostas: sem diferença de maiúsculas, acentos e espaços extras (`KLAUS JURGEN`
vale); cada capítulo pode aceitar mais de uma forma. A história de cada capítulo
nunca traz a resposta de graça (ex.: o capítulo 1 fala das torres, mas a palavra
só aparece no selo). Os textos finais dos capítulos são escritos no plano (tom neutro, sem
"você"/"vocês"... exceto o enigma, que fala com quem joga, como numa lenda).

### Final: a cerimônia

Ao selar o capítulo 5, a página escurece, a muralha sobe e uma pedra em branco
aparece no centro: **"Quem desvendou a Lenda da Muralha?"**

- **Admins**: lista com foto e nome de todos os admins (marcar um ou mais; quem
  está jogando já vem marcado).
- **Ou um nome**: campo livre (até 30 letras), para quem não está na lista.
- Pré-visualização da pedra com o nome gravado.
- "Gravar na muralha" → animação de cinzel gravando o nome; a pedra encaixa na
  muralha; mensagem final dos fundadores (foto de Fábio e Salimar).

Depois disso /lenda mostra a muralha completa e o livro com os cinco capítulos
(dá para reler sempre). A mesma conta pode jogar de novo? Não: uma gravação por
conta.

### A conquista

- Quem ganha: cada admin marcado na cerimônia. Se ninguém foi marcado (só nome
  livre), ganha quem jogou.
- Fica em `admins/{uid}.achievements` (só o servidor grava).
- **Usuários**: no card, ao lado do nome, um **selo de cera** dourado-bordô com
  brilho leve. Passar o mouse/tocar: "Guardião da Muralha · desvendou a lenda
  em dez/2026". Para quem não tem: o mesmo balão termina com *"Tudo começa onde
  se entra."* — a isca para os curiosos.
- **Minha conta**: um card "Conquistas" com o selo grande e a data; quem não tem
  vê o selo apagado e a mesma frase.

### Moderação

Master vê, em /lenda, um botão discreto para **tirar uma pedra** da muralha
(nome inadequado). A conquista continua com quem ganhou.

## Dados e segurança

- `lendaProgress/{uid}` — `{ season, chapter, seals: string[], startedAt,
  lastTryAt, finishedAt? }`. `chapter` = capítulo em aberto (1–5); 6 = os cinco
  resolvidos, falta gravar; `finishedAt` = gravou na muralha. Lê: o próprio.
  Grava: só o servidor.
- Começar: a pedra solta guarda `lenda_started` no aparelho. Com essa marca ou
  com progresso salvo, o selo da barra lateral aparece; abrir /lenda sem
  progresso chama `POST start`.
- Selo escondido: aparece enquanto o capítulo dele estiver em aberto (clicar de
  novo mostra o mesmo fragmento).
- `lendaMuralha/{id}` — `{ season, name, adminIds: string[], solvedBy, solvedAt }`.
  `name` = o nome livre, se houver; senão os nomes dos admins marcados, unidos
  por " & ". Precisa de pelo menos um admin ou um nome. Lê: todos (o login
  mostra). Grava: só o servidor.
- Muralha com muitos nomes: as pedras mais novas primeiro; no login cabe uma
  faixa (o resto aparece em /lenda, com a muralha inteira).
- `admins/{uid}.achievements` — `[{ id: "muralha", at }]`. Só o servidor grava
  (as regras de update do próprio admin já não incluem esse campo).
- Rotas (`withApi` + `requireUser` + checa `/admins`), em `/api/lenda/`:
  - `GET state` — progresso + conteúdo **só dos capítulos liberados**.
  - `POST start` — cria o progresso (capítulo 1).
  - `POST seal` — `{ spot }`: devolve o fragmento se o capítulo atual tem selo ali.
  - `POST answer` — `{ answer }`: confere; avança; 1 tentativa a cada 2 s.
  - `POST engrave` — `{ adminIds, name }`: só com capítulo 5 resolvido e sem
    gravação; grava a pedra e as conquistas (lote).
  - `DELETE wall/{id}` — só master.
- Conteúdo, respostas e fragmentos ficam em `src/services/server/lenda/`
  (`server-only`): nunca vão para o navegador.
- Regras novas no `firestore.rules`: as duas coleções nas listas de exclusão da
  regra geral; `lendaProgress` lido pelo dono; `lendaMuralha` leitura pública;
  escrita `false`.

## Peças de código (resumo)

- `src/lenda/` — tipos, normalização de resposta (testável), ids dos lugares.
- `src/services/server/lenda/` — conteúdo dos capítulos, conferência, rotas.
- `src/components/lenda/` — `Wall` (muralha do login e de /lenda), `Scroll`
  (pergaminho), `Towers`, `Seal` (selo escondido, usa o progresso do contexto),
  `Ceremony`, `AchievementSeal`.
- `LendaProvider` no layout do admin: lê `lendaProgress/{uid}` ao vivo e diz a
  cada `Seal` se ele deve aparecer.
- Login: tira `Puzzle`, a visão resolvida e as importações de imagens dela; põe a
  `Wall` com a pedra solta.
- Ajuda: um guia sem spoiler ("Existe uma lenda escondida no admin. Ela começa
  na tela de entrada.") e a menção à conquista.

## O que fica para quem constrói

- Desenho exato das pedras, do pergaminho e do selo (seguindo o tema dourado
  escuro do admin; fonte Cinzel já usada no login).
- Textos finais dos capítulos (fatos já listados acima).
- Tempo e curvas das animações.
