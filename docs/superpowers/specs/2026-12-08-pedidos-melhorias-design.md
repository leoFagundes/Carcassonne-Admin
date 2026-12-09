# Pedidos: rodada de melhorias (teclado, impressora, dias, acompanhamentos, avulsos, garçom)

Data: 2026-12-08. Pedido do dono, "formulado rápido de cabeça" e aberto a
melhorias profissionais. Decisões marcadas **(minha)** são para ele corrigir.

Ordem de execução (o que pode dar errado no movimento primeiro):
1. Comandas de dias anteriores (D)
2. Programa de impressão v0.4.0 + status ao vivo no site (C, B)
3. Acompanhamentos (E)
4. Itens fora do cardápio (F)
5. Atalhos de teclado (A)
6. Ajustes na tela do garçom (G)

---

## A. Atalhos de teclado (Pedidos e Lançar)

- **Sempre ouvindo:** um gerenciador único de atalhos em `/pedidos` e
  `/lancar`, preso à janela.
  - Atalho com Alt/Ctrl funciona até com o cursor num campo.
  - Tecla solta ("/", "?") só funciona fora de campos de texto.
  - Gaveta ou tela aberta por cima (fechar conta, consulta) tem prioridade
    com os atalhos dela.
- **Botão "Atalhos"** (ícone de teclado) no topo das duas páginas; a tecla
  **?** também abre. O painel lista tudo, agrupado (Geral, Ao vivo, Fechar
  conta, Lançar).
- **Personalizar:** cada linha tem "Trocar".
  - Ao apertar a nova combinação, o painel avisa se já é usada ("Alt+S já é
    Serviço") e se o navegador reserva aquela tecla (Ctrl+W, Ctrl+T, Alt+D…).
  - Há "Voltar ao padrão".
  - Fica salvo **neste computador** (cada caixa e celular tem o seu)
    **(minha)**.
- **Padrão:**

  | Onde | Tecla | Ação |
  |---|---|---|
  | Geral | ? | Atalhos |
  | Geral | Alt+1…6 | Abas: Ao vivo, Contas, Vendas, Regras, Setores, Impressão |
  | Geral | Alt+I | Status das impressoras |
  | Ao vivo | / | Buscar comanda |
  | Ao vivo | Enter | Abrir a comanda (resultado único) |
  | Ao vivo | Alt+F | Fechar a conta da comanda aberta |
  | Ao vivo | Alt+E | Painel "Em falta" (acompanhamentos) |
  | Fechar conta | Esc, Alt+J/S/C/O/V/P, Ctrl+Enter | Como hoje |
  | Lançar | Shift+Enter | Consultar comanda |
  | Lançar | Ctrl+Enter | Enviar |
  | Lançar | Alt+A | Item avulso |
  | Lançar | Alt+B | Observação para a cozinha/bar |
  | Lançar | Esc | Trocar comanda |

## B. Status da impressora sempre à vista (Pedidos e Lançar)

- Um selo no topo das duas páginas:
  - verde: "Impressão ok";
  - laranja: "Cozinha sem impressora" (um setor sem impressora ligada);
  - vermelho: "Programa de impressão desligado" (nenhum computador
    respondendo).
  - Tocar no selo (ou Alt+I) abre o detalhe: cada computador, cada
    impressora, os setores e o último sinal.
- Atualiza ao vivo, alimentado pelo programa (C).
- Ao enviar um pedido para um setor sem impressora, o garçom vê: "A Cozinha
  está sem impressora agora: o pedido fica na fila e sai quando ela voltar."
- Regras do banco: `printAgents` passa a ser lido também por quem lança,
  acompanha ou fecha (`pedidos.lancar`, `pedidos.aovivo`, `pedidos.fechar`).

## C. Programa de impressão v0.4.0

Pedido:
- **Encerrar o programa**: no menu da bandeja e na janela, com confirmação
  ("Enquanto estiver fechado, nada é impresso"). Hoje fechar a janela só
  esconde.
- **Status ao vivo de cada impressora**:
  - Windows (USB ou instalada): o estado do spooler é conferido a cada 5 s
    (desligada/desconectada, offline, com erro).
  - Rede: teste de conexão a cada 10 s.
  - Quando muda: atualiza a janela, o ícone e a dica da bandeja, e o site na
    hora (grava só quando muda, além do sinal de vida de 1 min).

Extras (o dono escolheu 1 a 4 em 2026-12-08):
1. **Aviso quando a impressora cai com pedido na fila**: notificação do
   Windows e som no computador do pub.
2. **Aviso de versão nova**: o site diz qual é a versão atual e o programa
   mostra "Versão nova disponível" com o link.
3. **Reimprimir pelo programa**: as últimas 20 impressões, para quando o papel
   rasga, sem precisar abrir o site.
4. **Registro em arquivo** (log) dos últimos dias, para investigar um "não
   saiu".
5. **Papel acabando / tampa aberta**: só dá para ler em impressora de rede
   (ESC/POS de status); pela USB do Windows não chega. Fica para quando a
   impressora do pub for conhecida.

## D. Comanda de um dia fechada no outro

Risco: o gerente só fecha no dia seguinte, e na noite seguinte o mesmo cartão
1001 volta a ser usado. Sem cuidado, o pedido novo cairia na comanda de
ontem.

- **Cada comanda pertence ao dia de trabalho em que abriu** (vira às 6h).
- **Garçom (decisão do dono: bloquear):** se a 1001 aberta é de um dia
  anterior, não dá para lançar nela até o caixa fechar: "A 1001 de sábado
  (06/12) ainda está aberta. Peça ao caixa para fechar antes de lançar." A
  consulta mostra o mesmo aviso.
- **Ao vivo:** as comandas de dias anteriores ficam numa seção própria,
  laranja, com aviso no topo: "3 comandas de sábado (06/12) ainda abertas".
  Fecham normalmente.
- **Fechar conta:**
  - A conta registra o **dia de trabalho da comanda**, não o dia em que foi
    fechada. Hoje grava o dia do fechamento, o que erraria o Caixa depois.
  - Não junta comandas de dias diferentes (avisa) **(minha)**.
  - Preço da entrada e regra de consumo já seguem o dia em que a comanda
    abriu.
- **Contas:** "Hoje" vira um seletor de dia.
- **Por dentro:**
  - A trava fica na tela e também na gravação (a transação de lançar confere
    o dia da comanda aberta). Regras do banco: nada muda.

## E. Acompanhamentos (ex.: molhos do Abalone)

- **Cadastro central** no Cardápio (Admin → Cardápio, seção
  "Acompanhamentos"):
  - Cada acompanhamento tem nome, disponibilidade ("Disponível" / "Em
    falta") e ordem.
  - Dá para criar, renomear, excluir e mudar a disponibilidade.
  - Renomear ou excluir atualiza todos os itens que usam o acompanhamento,
    com confirmação dizendo quantos itens serão mudados.
- **No item:** o campo de acompanhamentos escolhe do cadastro (com busca e
  "criar novo" ali mesmo). Nada de texto solto duplicado ("Barbecue" e
  "barbecue").
- **O que já existe:** os nomes que os itens já têm aparecem como
  "Encontrados nos itens, sem cadastro", com um botão "Cadastrar todos".
  Nada se perde e nada precisa ser migrado à mão.
- **Em falta:**
  - Ao lançar: o acompanhamento aparece meio transparente, desabilitado e
    escrito "em falta".
  - Se todos os acompanhamentos do item estão em falta, o item inteiro fica
    em falta.
  - Cardápio do cliente (site): o acompanhamento em falta some da lista.
  - PDF do cardápio: continua mostrando todos (é o cardápio impresso)
    **(minha)**.
- **Mudar a disponibilidade no meio do movimento:** além do Cardápio, um
  painel rápido **"Em falta"** em Pedidos → Ao vivo (Alt+E), com uma chave por
  acompanhamento.
  - Quem muda: quem edita o cardápio ou o cardápio de vendas.
  - Renomear e excluir: só quem edita o cardápio **(minha)**.
- **Por dentro:**
  - Coleção nova `sideDishes/{id}` = { name, available, order }.
  - Os itens continuam guardando os nomes em `sideDish` (o cardápio do
    cliente e o PDF seguem funcionando sem mudança).
  - Regras do banco: leitura pública; escrita por `cardapio.editar` ou
    `pedidos.cardapio`; renomear e excluir só por `cardapio.editar`.

## F. Itens fora do cardápio

1. **Itens internos** (cadastrados, não aparecem para o cliente):
   - Ficam em Pedidos → Cardápio de vendas, seção "Itens internos".
   - Cada um tem nome, código, preço, impressora (ou "Não imprimir") e
     ativo/inativo. Ex.: Embalagem, Dose extra de vodka, Taxa de rolha.
   - Lançam como qualquer item (código, busca, categoria "Extras").
   - Guardados em `pedidosConfig/extras`; as regras já deixam `pedidos.cardapio`
     editar `pedidosConfig`, só soma o nome do documento.
2. **Item avulso na hora** (Alt+A ou botão "+ Avulso" no lançamento):
   - O garçom preenche nome, preço (pode ser 0), quantidade e impressora (ou
     "Não imprimir").
   - Aparece marcado "avulso" na comanda, na Ao vivo e na conta.
   - Decisão do dono: **todo garçom** pode lançar; fica marcado "avulso" para
     conferência.
3. **Observação como item** (Alt+B ou botão "+ Observação"):
   - Texto livre para um setor (ex.: "Mesa 5: trazer tudo junto").
   - Sai no papel daquele setor como "OBS:".
   - Valor zero; não aparece na conta do cliente.
   - Qualquer garçom pode lançar.

## G. Tela do garçom: menos toques

1. **Quantidade na busca:** "3*101" (ou "3x101") + Enter lança 3 do código
   101.
2. **"Mais pedidos"**: faixa no topo com os 8 itens mais lançados neste
   aparelho nos últimos 7 dias, a um toque (sem leitura extra do banco).
3. **Acompanhamento num toque:** item cujo único detalhe é o acompanhamento
   abre a escolha em botões grandes; tocar no molho já põe na comanda (hoje é
   escolher e confirmar).
4. **"Pedir de novo"** em cada envio da consulta da comanda (outra rodada de
   chopp em 2 toques).
5. **Selo da impressora** (B) e aviso de setor sem impressora ao enviar.
6. Itens avulsos, observação e "em falta" (E, F) integrados à busca e às
   categorias.

## Fora desta rodada
- Papel acabando / tampa aberta (C5): depende da impressora do pub.
- Atalhos salvos na conta da pessoa (em vez de por computador).

## Andamento (2026-12-08)

Feito e testado (suíte 999/999, tsc e lint limpos):

- **D. Comanda de outro dia**: bloqueio no lançamento (transação), aviso na tela
  do garçom e na consulta, seções laranja por dia na Ao vivo, conta só junta
  comandas do mesmo dia de trabalho, aba Contas com seletor de dia (← →,
  calendário, "Voltar para hoje"; consulta `workday ==`, sem índice novo).
- **C. Programa 0.4.0** (`print-agent/release/Carcassonne-Impressao-0.4.0.exe`):
  "Fechar o programa" no topo da janela (além da bandeja), com confirmação;
  status ao vivo (Windows a cada 5 s por um PowerShell que fica aberto e se
  fecha junto com o programa; rede a cada 10 s, cai na 2ª falha); ícone da
  bandeja com bolinha vermelha; aviso + 3 bipes quando cai com pedido
  esperando (repete a cada 3 min); aviso de versão nova; últimas 20
  impressões (também fora das 6 h, guardadas no computador); registro diário
  (14 dias) com botão "Abrir os registros".
- **B. Selo "Impressão"** no topo de Pedidos e Lançar, com detalhe (Alt+I) e
  aviso ao garçom no envio quando o setor do pedido está sem imprimir.

Decisões tomadas na execução:
- Impressora fora (pelo status ao vivo): o programa **segura** os pedidos dela
  em vez de mandar para o Windows. Motivo: a fila do Windows aceita o papel
  com a impressora desligada e o pedido era dado como "impresso" sem sair.
  Se a leitura errar, "Imprimir agora" na janela continua imprimindo à mão.
- Também conta como fora: papel parado na fila do Windows há mais de 30 s
  ("Travada: N impressões paradas na fila do Windows").
- Versão nova: o programa lê a versão do .exe já publicado pela aba Impressão
  (metadado do arquivo no Storage); nada novo para cadastrar.
- Textos do aviso ao garçom usam "o setor X" (nome de setor livre, sem
  acertar artigo).

Depois, na mesma rodada:

- **E. Acompanhamentos**: cadastro central (`sideDishes`) em Cardápio →
  Organizar → Acompanhamentos (criar, renomear e excluir mexem nos itens que
  usam; ordem; "Encontrados nos itens, sem cadastro" → Cadastrar todos). Em
  falta: item translúcido e desabilitado no garçom e no cliente; acompanhamento
  em falta não dá para escolher; item com todos em falta fica em falta (e o
  combo que dependia só dele). Atalho Alt+E na Ao vivo.
- **F. Fora do cardápio**: itens internos em Cardápio de vendas → "Itens
  internos" (documento `pedidosConfig/extras`; categoria própria no garçom;
  código do cardápio vale mais: o interno com código repetido fica "Parado").
  Item avulso (Alt+A, todo garçom; marcado "avulso" na comanda e na conta).
  Observação como item (Alt+B): sai no papel como "OBS: …" no começo do setor
  escolhido (ou em todos os setores do envio), sem quantidade, fora da conta e
  da contagem de itens.
- **A. Atalhos**: um registro só (`src/pedidos/shortcuts.ts`), escuta a janela
  inteira; "?" ou o botão Atalhos mostra e deixa trocar (guardado no
  navegador do computador; avisa atalho do navegador, de copiar/colar, letra
  sem Alt/Ctrl e repetido na mesma tela; voltar ao padrão por atalho ou todos).
  Os textos dos botões mostram o atalho atual. Atalhos novos no garçom: "/"
  busca, Alt+C trocar comanda, Alt+K consultar.
- **G. Garçom mais rápido**: "3*101" ou "3x chopp" lança 3; aba "Mais
  pedidos" (o que mais sai neste computador, primeira aba); item que só pede
  acompanhamento: um toque (ou o número no teclado) escolhe e fecha; "Pedir de
  novo" em cada envio da consulta (preço e extras de agora; o que saiu ou está
  em falta fica de fora, com aviso).

Mais decisões:
- Observação "para todos" vai para os setores que recebem item no mesmo envio;
  envio só com observação vai para todos os setores.
- Os atalhos das abas do Pedidos (que ficam montadas) só valem na aba aberta.
- "Pedir de novo" com itens de outra comanda no carrinho: recusa e avisa
  (não mistura comandas).
- Programa 0.4.0 refeito com a observação no papel (programa antigo imprime
  "1x OBS: …", sem quebrar).

Para publicar: site → `firestore.rules` (printAgents lido por lançar, ao vivo
e fechar; `sideDishes`; `pedidosConfig/extras`) → enviar o .exe 0.4.0 pela
aba Impressão.

## Terceira rodada (2026-12-08): observações do dono

Antes, no fechamento: detalhe livre quando há extra marcado no garçom
("+ Bacon (bem passado)"); combos e desconto por consumo à vista e mudáveis por
quem fecha (desfazer um combo, tirar o consumo desta conta); "Montar combo"
(Alt+M) com itens lançados separados.

Lista do dono, organizada e feita:

1. **Imprimir a conta**: "Imprimir conta" (Alt+P) antes de fechar, para o
   cliente conferir; regra "Imprimir a conta de novo ao fechar" (desligada por
   padrão) marca a caixa no fechamento.
2. **Status da impressora**: o programa avisa o site ao sair (fica vermelho na
   hora); sem aviso (queda, travou), fica vermelho em 95 s. Programa 0.4.1.
3. **Contas**: procurar por comanda, "mesa N" ou quem fechou; Enter (ou o
   botão) procura a comanda em todos os dias.
4. **Item invisível** no cardápio aparece ao garçom desabilitado,
   "Indisponível".
5. **Numerar códigos** por categoria (Cardápio de vendas): a partir de um
   número, pulando códigos usados; pergunta se renumera os que já têm código.
6. **Itens internos**: tela que cabe no celular e opções para escolher
   (Refrigerante lata: Coca, Guaraná…), obrigatórias ao lançar e no papel.
7. **Teclado por camadas**: o atalho vale na janela de cima, esteja o foco
   onde estiver; Esc fecha a de cima; Tab fica dentro dela. F9 (de qualquer
   aba de Pedidos): digita a comanda e vai direto para o fechamento.
8. **Acompanhamento do item** (formulário do cardápio): só escolhe do
   cadastro (setas e Enter), com link "Gerenciar acompanhamentos".
9. **Extras no formulário do item** (gravam só `sale.addons`); "Trazer N
   observações com preço" passa a observação para extra. O cardápio do cliente
   mostra os extras com preço. Itens com observação de preço em 2026-12-08:
   Heineken, shakes Gilmore/Goonies/Mcfly/Moana/Rizzo, Abalone, Pac man (todos
   já com os extras iguais; falta só tirar a observação repetida).
10. **Pôr na conta** (Alt+A no fechamento): item do cardápio por código/nome ou
    avulso; só na conta (não vira pedido nem imprime); entra em combos,
    ajustes e serviço como qualquer item; dá para tirar.
11. **Modelos de desconto** (Regras): nome, %, categorias e/ou códigos (sem
    nenhum = conta toda). No fechamento, quem pode dar desconto aplica/tira com
    um toque; só as unidades soltas (item dentro de combo continua no combo);
    item que já tem ajuste fica como está.
12. **Reabrir conta** (aba Contas, quem pode dar desconto, mesmo dia de
    trabalho do fechamento, uma vez): a conta fica "reaberta" (sai do total do
    dia) e as comandas voltam para Ao vivo com os pedidos; fechar de novo cria
    outra conta. Recusa se o número já abriu de novo com pedidos.

Decisões minhas:
- F9 serve a comanda aberta de treino com o número digitado (a de dia
  anterior também, para o gerente fechar).
- Item posto na conta guarda quem pôs (`byName`); o código 0 marca avulso.
- Reabrir: no banco, até 24 h depois de fechar (a tela limita ao mesmo dia de
  trabalho); a comanda volta com `closedAt` vazio e sem `contaId`.

Para publicar: site → `firestore.rules` (reabrir: `contas` update,
`comandas` update de fechada para aberta, `comandasAbertas` também por
`pedidos.desconto`) → enviar o .exe 0.4.1 pela aba Impressão.

Depois (pedido do dono): a tela do garçom só abre o cardápio depois de
conferir a comanda. Comanda nova sem mesa fica no campo ("1002," com o aviso
para digitar a mesa); comanda de dia anterior também fica, com o aviso de
fechar antes. Antes, o erro só aparecia no Enviar e a tela voltava ao começo,
parecendo que o pedido tinha sido lançado.

Depois (pedido do dono: "dividir e pagamentos está confuso"): um quadro só,
"Pagamento" (`fechar/paymentArea.tsx`, no lugar de `splitPanel` e
`paymentsPanel`). Em cima, Total / Pago / Falta. "Dividir a conta?" com
Não / Igual / Por comanda / Por item. Dividida, cada parte é um cartão
(pago, falta X, paga agora); o pagamento sai no nome da parte escolhida, com
o valor dela, e ao registrar passa para a próxima que deve
(`partStatus`/`nextOpenPart` em `contas.ts`). Formas de pagamento viram
botões (setas trocam); "De quem" só quando não divide. Dados gravados na
conta não mudaram.

Seta "Voltar ao topo" em todo o admin (`(admin)/adminScroll.tsx`): a
rolagem é do div do layout, não da janela; aparece depois de 400px e sobe
quando há barra presa embaixo (Salvar, totais), para não cobrir.

## Quarta rodada (2026-12-08): conta impressa aguardando pagamento

Pedido do dono (fluxo real do pub): o garçom traz as comandas ao computador;
quem está no computador junta comandas, monta combos e dá descontos e imprime
a conta; o garçom leva a conta à mesa, a mesa paga (maquininha ou dinheiro,
às vezes dividido) e o garçom volta com as vias; só então quem está no
computador lança como foi pago e fecha. Também: a calculadora de divisão
precisa estar no fechamento e na tela do garçom (Lançar).

Aprovado pelo dono: "conta impressa" salva no banco; a comanda continua
aberta (pedir mais depois de imprimir é raro, mas acontece).

Abordagens consideradas:
- Conta impressa salva no banco, comandas abertas, aviso de "mudou desde a
  impressão" (escolhida).
- Travar a comanda depois de imprimir: evita cobrar errado, mas atrapalha o
  pedido de última hora; descartada.
- Só lembrar na tela (sem banco): perde tudo ao sair da tela ou trocar de
  computador, e o garçom não vê; descartada.

Desenho:
- Coleção `contasPendentes` (um documento por conta impressa): comandas
  (ids, números, mesas), opções da conta (serviço, combos, consumo, combos
  montados, itens postos no fechamento), ajustes, divisão (modo, pessoas,
  quem consumiu o quê), pagamentos já lançados, e a foto da impressão (quando,
  por quem, total, linhas para dividir por item, nº de pedidos de cada
  comanda na hora da impressão).
- Imprimir a conta (Alt+P) cria/atualiza a conta impressa. Daí em diante,
  mexer na conta (pagamentos, divisão, ajustes) grava sozinho.
- Abrir o fechamento de uma comanda que está numa conta impressa retoma tudo
  como estava (comandas juntas, descontos, divisão, pagamentos).
- Pedido novo depois da impressão: aviso "mudou desde a impressão" (no Ao
  vivo e no fechamento), com reimprimir. Fechar continua conferindo pedidos
  novos como hoje.
- Fechar apaga a conta impressa na mesma gravação. "Desfazer conta
  impressa" apaga sem fechar.
- Ao vivo: selo "Conta impressa" (e "mudou") no cartão da comanda.
- Calculadora de divisão (Igual / Por item) num componente só: no
  fechamento (com os pagamentos) e no Lançar (só calcula). No Lançar, usa a
  conta impressa se houver (com descontos); senão, os pedidos da comanda com
  as regras (serviço etc.), avisando que é sem descontos.
- Regras: ler quem lança/fecha/vê ao vivo; gravar quem fecha; ajustes
  (descontos) só mudam com a permissão de desconto; treino como as contas.

Feito (quarta rodada):
- `src/pedidos/pendingConta.ts` (+ testes) e funções em `ContaRepository`
  (`subscribePendingContas`, `subscribePendingForComanda`, `savePrintedConta`,
  `updatePendingConta`, `deletePendingConta`; `closeConta` apaga a conta
  impressa na mesma transação).
- Fechamento retoma a conta impressa, grava sozinho (600 ms) e na saída;
  avisa "mudou desde a impressão"; "Desfazer conta impressa".
- Ao vivo: selo "Conta impressa" e "pedido novo depois".
- Lançar → Consultar comanda (Alt+K): "Dividir a conta" (Igual / Por item).
  Peças comuns em `fechar/splitParts.tsx`; calculadora em `fechar/splitCalculator.tsx`.
- `firestore.rules`: `contasPendentes` (+ nas listas de bloqueio do fim).

Numeração (mesma rodada): faixa reservada por categoria
(`pedidosConfig/geral.codeRanges`). "Numerar" reserva do X ao Y: os itens da
categoria ficam com os primeiros códigos; o que for de outra categoria ou
combo dentro da faixa fica sem código e indisponível (lista antes de
confirmar). Item novo na categoria pega o próximo livre: ao configurar no
cardápio de vendas e ao criar (ou mudar de categoria) no Cardápio.
Setores: a aba Setores mostrava tudo "sem setor" porque montava antes de a
configuração chegar e nunca atualizava (corrigido; o banco estava certo).
Salvar setores agora grava só os campos dos setores (não apaga as faixas).

Quinta rodada (2026-12-08): combos no fechamento e ação em massa.
- Por que o "Montar combo" sumiu: a numeração em sequência desativou quase
  todos os itens (a faixa de uma categoria tirava dos pedidos os itens de outra,
  e a seguinte dava código de volta sem reativar). O fechamento só listava
  combo com itens "prontos". Correções:
  - faixa marca quem ela tirou (`offByRange`, item e combo) e devolve aos
    pedidos quando o item ganha código de novo; tirar/pôr à mão apaga a marca;
  - `closingCombos` lê o cadastro direto: item fora dos pedidos, sem código ou
    sem setor continua valendo no combo (já foi servido); combo tirado à mão
    não entra, tirado pela faixa entra;
  - cada parte do combo leva a referência dos itens (`refs`, "itemId:optionId")
    e cada linha da conta leva a do item lançado (`BillLine.ref`): o combo
    acha o item mesmo com o cardápio renumerado depois do lançamento. Conta
    antiga, sem referência, continua pelo código (`slotFits`).
- Combos unificados: "Combos automáticos" de Regras viraram a marca "Juntar
  sozinho no fechamento" (`ComboSale.auto`) no combo do cadastro. O cálculo
  (fechamento e prévia do garçom) usa os combos do cadastro marcados; os
  antigos de Regras seguem valendo (só editar/remover; não dá mais para criar).
- Vendas: "Pôr nos pedidos (N da lista)" e "Tirar dos pedidos (N da lista)"
  agem em tudo o que a lista mostra (filtro, busca, categoria), viram mudança
  a salvar; tirar pede confirmação (segundo clique).

Sexta rodada (2026-12-08): pedidos do dono e o que decidiu.
- Busca do Ao vivo (`src/pedidos/liveSearch.ts`): Enter abre a comanda
  digitada (número exato primeiro); Ctrl+Enter abre direto o fechamento;
  "1001,1002" (vírgula, espaço ou +) já junta; "m42" junta a mesa toda. F9
  aceita o mesmo (e o F9 voltou a funcionar: a validação recusava tudo).
  Tudo na ajuda "?" (teclas fixas do Ao vivo).
- Conta junta: decisão do dono, aparece "assim que juntar". Juntar 2+ comandas
  no fechamento grava a conta "em montagem" (`contasPendentes` com
  `printedAt: null`, foto da prévia atualizada a cada mudança); imprimir vira
  conta impressa; voltar a uma comanda só apaga a em montagem. Ao vivo:
  contorno pontilhado com "Conta junta · 1001 + 1002", situação, e
  "Fechar conta compartilhada" (`groupByConta`). Em montagem não acusa
  "pedido novo depois".
- Lançar → Consultar comanda: conta junta mostra um card com as comandas
  (a consultada destacada), as linhas como saíram no papel e o total da conta
  toda; a prévia só da comanda fica recolhida; a divisão usa a conta junta.
- Cancelar comanda (decisão do dono: a comanda inteira, com registro): na
  comanda do Ao vivo, quem pode dar desconto. Motivo (3 prontos ou outro) e
  confirmação digitando o número. Vira conta de R$ 0 com cada item e a entrada
  "cancelar" e `canceled.reason` (`src/pedidos/cancelComanda.ts`); Contas
  mostra "cancelada" e o motivo; Reabrir desfaz. Conta junta com outra
  comanda impede (separar antes). Sem regra nova no banco.
- Permissão "Começar no Lançar pedidos" (`pedidos.salao`, depende de lançar):
  logo depois de entrar vai para o Lançar, que fica em primeiro no menu.
  Decisão do dono: é preferência, não acesso: master e acesso total NÃO têm
  (`optIn`; o "Marcar tudo" do perfil também deixa de fora).
- Respondido: o computador não precisa ficar em Pedidos; quem recebe e
  imprime é o programa de impressão (bandeja, abre com o Windows).

## Fim do treino (pronto para produção)

Pedido do dono: "pode tirar o modo treino e excluir todos os registros de
treino... Vamos commitar e deixar pronto para produção". Integração com o
Caixa fica para depois ("por enquanto deixa à mão, até testarmos de verdade").

- `TREINO = false`: comanda com chave sem "T" ("1001"), impressão de pedido e
  de conta com `kind: "comanda"` (sem "*** TESTE ***"). O campo `treino`
  continua gravado (false) e as regras exigem false.
- Regras: `treino == false` em comandas, contas, contasPendentes e
  comandaPedidos; chave `string(number)`; impressões do garçom e da conta
  com `kind == 'comanda'`; saiu a regra "fechar comanda do treino".
- Saíram da tela: "Limpar treino", "Fechar sem conta (treino)", selos
  "treino", o aviso "Em construção" de Pedidos e o aviso azul do Lançar.
  A comanda de teste da fila de impressão continua (sai como TESTE).
- Registros do treino apagados do banco (autorizado): 4 comandas, 5 envios,
  1 conta, 1 conta pendente, o ponteiro T1001 e 18 impressões de teste.
- Ordem de publicar: site → firestore.rules (juntos: site velho grava
  treino == true e a regra nova recusa) → programa 0.4.1.

## Sétima rodada (depois do treino)

Aprovadas pelo dono ("0" é dele; as outras, sugestões minhas aceitas):

- 0 — Modelo de desconto: os itens se escolhem numa lista com busca (nome ou
  código) e filtro de categoria, marcando vários (↑↓, Enter, Esc). O mesmo
  seletor vale para os combos antigos de Regras.
- 1 — Transferir item (quem fecha conta) para outra comanda **aberta**: o
  envio de origem ganha `moved`, nasce um envio no destino com `transfer`
  (sem impressão) e os totais das duas mudam na mesma transação.
- 2 — Cancelar item (gerente) com motivo: `canceled` no envio; conta, Ao
  vivo e garçom contam só o que sobrou. Regra "Aviso de item cancelado"
  (desligada por padrão) imprime "*** CANCELAR ***" no setor; usa só campos
  que o programa já imprime (funciona com o exe atual).
- 3 — Resumo do dia em Contas: total, comandas, ticket médio, serviço; formas
  de pagamento; mais pedidos; descontos e cortesias por motivo e por quem
  deu; cancelamentos. Minha: item cancelado no Ao vivo antes de fechar não
  aparece no resumo (some da conta); comanda e item cancelados na conta, sim.
- 4 — Regra "Alerta de comanda esquecida" (desligada; 120 min, de 15 a 720):
  selo "sem pedido há 2h10" e botão que mostra só as paradas.
- 5 — Ao vivo em Lista ou Mesas (lembrado no computador): cada mesa com as
  comandas, total e "Fechar a mesa".
- Regras novas no firestore.rules (publicar junto com o site).

## Oitava rodada (pedido do dono, 2026-12-08)

- Regras de Pedidos também em **Configurações → Pedidos** (mesmo painel, aviso
  "Também disponível em" nos dois sentidos). Minha: o espelho de manutenção
  vale para as três abas que repetem uma página (Reservas, Aluguel, Pedidos):
  com a página em manutenção, a aba pede a mesma senha e a mesma chave da
  sessão libera as duas.
- Planilhas do Caixa formatadas (modelo e exportação): título, cabeçalho
  fixo, moeda, fins de semana destacados, "Total do dia" e linha "Total" por
  fórmula, aba Sobre organizada e resumos com moeda. A importação ignora o
  que é só apresentação; continua lendo as planilhas antigas.
- Estatísticas: abas **Caixa** (3/6/12 meses; precisa de `caixa.ver`) e
  **Pedidos** (7/30/90 dias; precisa de `pedidos.fechar`, que lê contas e
  envios). Leitura única por período, um campo só por consulta (sem índice
  composto); acima de 5000 contas ou 8000 envios mostra aviso de incompleto.
- Ajuda: área **Pedidos e Lançar** (lançar, consultar, Ao vivo, cancelar e
  transferir item, cancelar comanda, fechar conta, contas do dia, cardápio
  de vendas, regras, impressão, atalhos) e guias das estatísticas.
- Barra lateral em **categorias** (Configurações → Geral → Menu do admin):
  nome, ordem, "Pode fechar" e "Começa aberta"; páginas movem entre elas.
  Padrão (sem nada salvo): Dia a dia, Site, Administração, na ordem antiga.
  Minhas: categoria sem página liberada some; sobrando uma só, sem
  cabeçalho; quem começa no Lançar tem ele no topo, fora das categorias;
  aberta/fechada guardado no aparelho; entrar numa página de categoria
  fechada abre a categoria; ponto laranja na categoria fechada com aviso;
  até 12 categorias.
- Pendentes com o dono: ferramenta de limpeza de comandas de teste (proposta
  feita, sem aprovação) e a regra de preço da pizza meio a meio.

## Nona rodada: pizza meio a meio (2026-12-08)

**Por quê:** a pizza grande pode ser metade de um sabor e metade de outro; hoje só dá para escrever na observação, e as estatísticas contam a pizza inteira para um sabor só.

**Decidido com o dono:**
- No Cardápio de vendas, item com "pizza" no nome mostra a escolha **"Meio a meio"** por opção (Broto, Grande…). Desligada por padrão.
- Uma opção marcada divide com qualquer outra opção marcada **visível e não em falta** — chamada aqui de "par". Todas as pizzas têm o mesmo preço.
- No Lançar: no editor do item, seção "Meio a meio" (outra metade por código ou nome, Enter escolhe); na busca, `43/47` lança direto.

**Chamadas minhas (corrigíveis):**
- Par = mesma opção pelo nome (Grande com Grande, Broto com Broto; sem diferenciar maiúsculas/acentos/espaços). Evita meia broto + meia grande.
- Preço = o maior dos dois sabores (hoje dá o mesmo; não deixa furo se um dia mudar).
- Nome da linha: `Pizza ½ Cinco Queijos + ½ Calabresa (Grande)` — sai assim na comanda, no papel e na conta.
- Linha guarda a outra metade (`half`: item, opção, código e os dois nomes inteiros). Outra metade que saiu do cardápio ou entrou em falta trava o envio ("escolha outra"), como o acompanhamento.
- Combo automático/montado: a pizza meio a meio cabe na parte do combo só se os dois sabores cabem.
- Estatísticas (mais pedidos): cada sabor conta meia pizza e metade do valor.
- "Pedir de novo" repete a meio a meio se a outra metade ainda vale; senão fica de fora com o motivo.
- Não abre o editor sozinho ao lançar pizza (a maioria é inteira).
- No papel (cozinha e conta) o "½" sai como "1/2": o programa de impressão instalado só manda ASCII, então a troca é feita no site ao montar o papel (e também no programa, para as próximas versões).
- Lista da outra metade em ordem de sabor ("Calabresa", "Margherita"…), não do nome inteiro.

## Décima rodada: ajustes da impressora e conta mais clara (2026-12-09)

**Por quê:** cada impressora pede um papel diferente (cozinha lê de longe, bar quer papel curto) e hoje nada disso se ajusta; na conta, o serviço de 10% parece errado quando a entrada não paga serviço, e as partes do combo saem emendadas numa linha só.

**Decidido com o dono:**
- Programa 0.5.0, na edição de cada impressora: letra dos itens (normal/grande), espaço entre itens (nenhum, 1 ou 2 linhas), linhas em branco antes do corte (0 a 6), liga/desliga de setor em letra grande, mesa, garçom, horário e código "#"; prévia ao vivo do papel.
- Observações de item (acompanhamento, extras, combo, observação) cada uma numa linha própria começando com ">".
- Na conta, cada parte do combo numa linha com ">"; "economia de" continua sem ">".
- "Carcassonne Pub" embaixo de "CONTA".
- "Imprimir teste" (lista de impressoras) imprime uma curiosidade aleatória sobre a cidade ou o jogo Carcassonne; o teste dentro da edição imprime uma comanda de exemplo com os ajustes da tela, para avaliar o papel.
- Conta: quando a entrada não paga serviço, mostra quanto foi o consumo (o que paga serviço) separado da entrada.
- Fora: QR Code de Pix, logo, rodapé, vias, bipe e aviso de versão nova.

**Chamadas minhas (corrigíveis):**
- Totais da conta com entrada sem serviço: `Consumo`, `Entrada`, `Subtotal`, descontos, `Serviço 10% (sem entrada)`, `TOTAL` — consumo + entrada = subtotal, e o serviço lê como "10% do consumo". Cabe em 58 mm (32 letras). Sem entrada fora do serviço, fica como hoje. Contas gravadas antes não têm o valor da entrada separado e saem como antes.
- As observações já chegam ao programa juntas por " · "; o programa novo separa em linhas. O programa antigo continua imprimindo numa linha só.
- Letra grande vale para os itens e as observações "OBS:"; as observações de item ficam na letra normal (cabem mais letras).
- A conta usa das configurações só as linhas antes do corte e o código "#"; letra e espaço entre itens são só da comanda.
- Sem o código "#", a "(tentativa N)" continua saindo (avisa que pode ter saído duas vezes).
- Teste enviado pelo site (Pedidos → Enviar comanda de teste) também sai como curiosidade no programa novo, com o setor em cima e quem enviou.
- Teste dentro da edição imprime mesmo sem salvar (usa a impressora da tela) e sai marcado "*** TESTE ***" para a cozinha não preparar.

## Rodada 11: busca nas últimas impressões e comandas de teste (2026-12-09)

- Programa 0.5.1: busca pelo código da comanda (o "#" do papel) em Últimas impressões, o código aparece em cada cartão, e a lista (até 20) rola dentro de uma caixa de altura fixa.
- Fechar a conta: marcação discreta **Teste** (só gerente, permissão Dar desconto e cortesia). Conta de teste fica fora do total do dia, do resumo e das estatísticas (inclusive os pedidos das comandas dela).
- Contas: etiqueta "teste", **Marcar como teste / Não é teste** no detalhe e **Comandas de teste** no fim da lista, com **Apagar todas**.

**Chamadas minhas (corrigíveis):**
- Marcar e apagar exigem Dar desconto e cortesia (o mesmo nível de reabrir conta).
- Apagar remove, por conta: os pedidos de cada comanda, a comanda e a conta, nessa ordem; se parar no meio, rodar de novo continua. Conta reaberta: só a conta sai (as comandas já são de outra conta). As impressões não são apagadas.
- As regras do banco só deixam apagar comanda e pedidos de comanda fechada numa conta marcada como teste.

## Rodada 12: divisão por comanda com exceções e comanda só com a entrada (2026-12-09)

**Por quê:** numa mesa com várias comandas, às vezes alguém paga parte de um item de outra comanda (meia pizza da 12 fica com a 34); e às vezes a pessoa não pediu nada, mas paga a entrada, e o fechamento não aceitava comanda que não foi aberta. O dono pediu investimento alto na tela, para ficar fácil de entender e de fazer.

- **Por comanda** (conta junta) agora começa com cada comanda pagando o que é dela, agrupado por comanda, com o quanto cada uma paga. Um toque no item abre "quem paga": **Dividir o valor** (botões das comandas, partes iguais) ou **Passar unidades** (cada unidade escolhe a comanda; até 10 unidades). A comanda que recebe mostra o item "vindo da 12". Serviço e desconto na conta acompanham o que cada uma passou a pagar; a soma dá o total.
- **Comanda só com a entrada:** número sem comanda aberta no F9/Ctrl+Enter ou no Juntar comanda oferece **Abrir só com a entrada**; a comanda abre vazia (sem pedido, total zero) e a conta cobra a entrada.

**Chamadas minhas (corrigíveis):**
- Fluxo escolhido: as comandas fecham juntas (conta junta). "Passar parte de um item" entre comandas que fecham em horas diferentes não entrou (mexe nas comandas abertas); dá para fazer depois.
- Exceções guardadas como peso por comanda na linha (`comandaSplit.ts`), salvas na conta impressa (`split.moves`). Na conta fechada fica o valor de cada comanda, como antes.
- Combo com partes de comandas diferentes segue as partes (aparece na primeira comanda e dá para mudar).
- Abrir comanda vazia exige **Fechar contas**; no F9 pede a mesa (vem das outras comandas digitadas juntas, se houver); no Juntar comanda usa a mesa da conta. Regras do banco: comanda nova com zero pedidos só para quem fecha conta.
- Fica no Ao vivo até fechar, como qualquer comanda aberta.

## Rodada 13: Calculadora do garçom (2026-12-09)

**Por quê:** o garçom vai à mesa com a maquininha e precisa saber quanto cada um paga, inclusive com a divisão por comanda (meia pizza) e sem os 10% quando o cliente recusa. O dividir da consulta do Lançar era pequeno (Igual/Por item, uma comanda). O dono pediu uma página própria, que só calcula, com UI muito fácil de entender.

- Página **Calculadora** (`/calculadora`), no menu (Dia a dia, depois do Lançar), para quem lança pedidos ou fecha contas. Nasce em manutenção, como as outras do projeto Pedidos: liberar em Configurações → Menu do admin.
- Passos na tela: 1. O que dividir (comandas: 1001 · 1001,1002 · m42; ou Valor digitado) → 2. A conta (itens, descontos, Taxa de serviço liga/desliga, Total) → 3. Como dividir (Igual, Por item, Por comanda com exceções) → 4. Cada um paga (cartões; tocar marca "passou"; barra de baixo com quanto falta e Recomeçar).
- Consulta do Lançar: o "Dividir a conta" saiu; no lugar, **Dividir na calculadora** abre a página já com a comanda (ou a conta junta).

**Chamadas minhas (corrigíveis):**
- A conta é calculada ao vivo com os pedidos; se o computador montou/imprimiu a conta com exatamente essas comandas, usa os ajustes, combos e itens postos dela, e começa com a divisão de lá. Pôr uma comanda de conta junta traz as outras abertas dela.
- "Passou" e tudo mais ficam só na tela (somem ao sair); mudar o valor de uma parte desmarca.
- Valor digitado divide só igual; o valor é o que vai ser cobrado (o garçom decide os 10%).

## Rodada 14: Resumo do dia (para emitir as notas) e CPF na nota (2026-12-09)

**Por quê:** a nota fiscal (NFC-e) continua sendo emitida pelo Catedral por enquanto. O dono quer, no fim, um resumo no site para passar para o Catedral, que só emite a nota. Sem o nome do Catedral na tela: o botão e o modal se chamam **Resumo do dia**. A emissão direta pela API fica para depois (depende do contador: regime, certificado A1, NCM dos produtos).

- Aba Contas: botão **Resumo do dia** abre um modal com o dia escolhido.
  - **Por conta** (padrão): cada conta que vale (sem teste, reaberta ou cancelada), da mais antiga para a mais nova: comandas, mesa, hora, CPF (com copiar), linhas com **código · qtd · item · valor** (o mesmo item de envios diferentes numa linha só; desconto e cortesia escritos na linha), subtotal, descontos, serviço, total e pagamentos. Botão **Marcar como passada** no pé de cada conta (fica neste computador) e contador "N de M passadas". Filtro **Só com CPF**.
  - **Itens somados**: o dia inteiro por código (qtd e valor), entradas somadas, e os totais (descontos, serviço, total, formas de pagamento).
- O painel de estatísticas que já se chamava "Resumo do dia" passa a se chamar **Números do dia** (para não ter dois com o mesmo nome).
- **CPF na nota**: campo opcional no fechamento (valida os dígitos) e dá para pôr ou mudar depois no detalhe da conta (quem fecha contas). Grava só os 11 dígitos na conta.
- A conta passa a guardar o **código** de cada item (e os códigos das partes do combo). Contas fechadas antes não têm: o resumo mostra "—".

**Chamadas minhas (corrigíveis):** a marca "Passada" é só deste computador (o Catedral fica num computador só); conta de valor zero aparece normalmente; pizza meio a meio mostra o código da linha lançada e os dois sabores no nome.

## Rodada 15: Fechamento da noite e planilha das contas pelas Estatísticas (2026-12-09)

**Por quê:** sem o Catedral, nada pode ficar pendurado no fim da noite (comanda aberta, conta impressa sem pagamento, impressão que não saiu, nota não passada). E o contador precisa das contas em planilha; o dono sugeriu gerar pelas Estatísticas, que já juntam os dados.

- **Fechamento da noite** (botão no topo de Pedidos, para quem fecha contas): modal com o dia de trabalho de agora e quatro conferências, cada uma verde (ok) ou laranja (falta), com o atalho para resolver:
  1. **Comandas abertas**: quantas e quais (número, mesa, valor), marcando as com conta impressa esperando pagamento e as de dia anterior → "Ir para Ao vivo".
  2. **Impressões**: aguardando, imprimindo, com erro ou paradas na fila → "Abrir a fila".
  3. **Notas (Resumo do dia)**: quantas contas já foram passadas neste computador e quantas das que faltam têm CPF → "Abrir o Resumo do dia" (abre por cima, e a contagem atualiza ao voltar).
  4. **Para conferir o Caixa** (informação): total do dia, serviço e cada forma de pagamento.
- **Estatísticas → Pedidos**: períodos **Este mês** e **Mês passado** além de 7/30/90 dias; o Excel ganha as abas **Contas** (uma linha por conta: dia, hora, comandas, mesa, CPF, subtotal, desconto na conta, serviço, total, uma coluna por forma de pagamento, quem fechou), **Itens das contas** (uma linha por item de cada conta, com código) e **Itens por código** (o período somado). Contas de teste, reabertas e canceladas ficam de fora.

**Chamadas minhas (corrigíveis):** o Fechamento da noite só confere e leva até o lugar (não fecha nada sozinho); "passadas" é deste computador, como no Resumo do dia.

## Rodada 16: Levar para o Caixa (2026-12-09)

**Por quê:** o dono quis passar os números do Fechamento da noite para o Caixa num botão. Confirmou: clientes = comandas; repique = serviço (10%) das contas.

- Fechamento da noite → "Para conferir o Caixa" → **Levar para o Caixa** (quem tem "Fechar o dia" no Caixa): abre Caixa → Fechar dia do mesmo dia **preenchido e sem salvar** — cada forma pelo id do Caixa (ou pelo nome), repique, clientes. Quem fecha confere e salva.
- Dia já fechado no Caixa: não sobrescreve; mostra Caixa x Pedidos e **Trocar pelos valores de Pedidos** / **Manter o do Caixa** (valores iguais: "batem").
- Forma que o Caixa não tem (ou desativada) aparece à parte, para lançar à mão; comandas ainda abertas viram aviso.
- Os valores passam pelo navegador (sessionStorage), sem mudar as regras do banco.
