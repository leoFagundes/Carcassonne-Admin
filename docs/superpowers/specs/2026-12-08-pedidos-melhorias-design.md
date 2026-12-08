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
