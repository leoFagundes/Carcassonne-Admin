# Pedidos: itens que não imprimem e consulta rápida de comanda

Data: 2026-12-07. Continua [fechar a conta](2026-12-06-fechar-conta-design.md).
Decisões marcadas **(minha)** são minhas, para o dono corrigir.

## 1. Item que não sai na impressora

### Por quê
Quem lança é o garçom, e ele mesmo pega alguns itens (ex.: uma Coca na
geladeira). Esses itens não precisam de papel no Bar ou na Cozinha, mas
continuam na comanda e **saem na conta final**.

### Como fica
- **"Não imprimir"** vira uma escolha:
  - na aba **Setores**, para a categoria;
  - no **cardápio de vendas** (passo 2, "Sai em qual impressora?"), para o
    item.
- **O que vale:** o item manda, como já é hoje com os setores.
  1. Impressora (ou "Não imprimir") escolhida no próprio item.
  2. Senão, a da categoria (que também pode ser "Não imprimir").
  3. Senão, o item não fica pronto ("Falta escolher a impressora").
  - Ex.: Bebidas = "Não imprimir", mas o Chopp = Bar → o Chopp sai no Bar e o
    resto das bebidas não sai.
  - Ex.: Drinks = Bar, mas a Água = "Não imprimir" → só a Água não sai.
- **Ao lançar:** o item entra normalmente no pedido, na comanda, no total, na
  aba Ao vivo e na conta final; só não entra no papel de produção.
  - Combo: cada parte segue o seu item; a parte "Não imprimir" fica fora do
    papel e as outras saem.
  - Pedido só com itens "Não imprimir" não cria nenhuma impressão.
- **Avisos na tela:**
  - Depois de enviar: "Enviado · nada para imprimir (o garçom pega)", ou a
    lista das impressoras normalmente.
  - Ao vivo, no envio sem papel: "sem impressão".
  - No cardápio de vendas, o item mostra "não imprime" no lugar da impressora.
- A aba Setores ganha uma frase explicando a ordem ("a escolha do item vale
  mais que a da categoria").

### Separar por setor (pedido do dono; já funciona)
- Cada envio do garçom é **repartido por setor**: um papel por impressora, cada
  um só com os itens daquele setor.
  - Ex.: Chopp + Batata → o Chopp sai no Bar e a Batata na Cozinha.
  - Combo: cada parte vai para o setor do seu item ("Combo Happy" escrito embaixo
    de cada parte).
- Isso já existe (`splitBySector`, com testes) desde a etapa 2. Com o "Não
  imprimir", passam a ser três destinos: Bar, Cozinha e nenhum papel.
- Teste novo para fixar o caso misto: um envio com item do Bar, item da Cozinha
  e item "Não imprimir" gera exatamente 2 papéis, cada um com os seus itens.
- Depois de enviar, a tela do garçom e a aba Ao vivo mostram a situação de
  cada papel separadamente (ex.: "Bar: impresso · Cozinha: aguardando"), como
  já é hoje.

### Por dentro
- Valor especial `NO_PRINT = "-"` no setor do item (`sale.sector`) e no da
  categoria (`categorySectors`). Nenhum setor pode se chamar "-" (a limpeza da
  lista já tira). **(minha)**
- `itemSector()` devolve o setor, `NO_PRINT` ou null; "Não imprimir" conta
  como escolhido (o item fica pronto).
- `buildLaunchIndex` guarda `NO_PRINT` como setor da linha / da parte do combo.
- `splitBySector` pula `NO_PRINT`. A linha gravada em `comandaPedidos` guarda o
  "-", para ficar no histórico por que não imprimiu.
- A conta (`computeBill`) lê os pedidos e não a impressão: nada muda lá.
- Regras do banco: **nada muda** (não conferem setor nem quantidade de
  impressões). Programa de impressão: nada muda.

## 2. Consulta rápida de comanda (tela Lançar pedidos)

### Por quê
O garçom precisa olhar uma comanda pelo número (mesa, o que já foi lançado,
quanto está dando) sem começar um lançamento.

### Como fica
- No campo "Comanda,mesa", ao lado do OK, um botão **Consultar** (lupa).
  - Teclado: digitar o número e **Shift+Enter** **(minha)**; Enter continua
    lançando.
  - Abre a gaveta da comanda **só para leitura**.
- Na tela de lançamento, o botão "Lançado" vira **"Ver comanda"** e abre a
  mesma gaveta. Assim só há um jeito de olhar a comanda. **(minha)**
- **Gaveta "Comanda 1001"** (aberta):

  ```
  Comanda 1001 · mesa 5                      aberta há 1 h 20
  Abriu: Ana, 21:10 · último pedido: Leo, há 5 min
  ──────────────────────────────────────────────
  2x Chopp Lager                               36,00
  1x Pizza broto Calabresa                     45,00
  1x CarcaPromo (Refri + Pizza + Entrada)      72,00
  1x Entrada (quarta)                          20,00
  ──────────────────────────────────────────────
  Consumo  173,00 · Serviço 10%  15,30
  Prévia da conta                       R$ 188,30
  O valor final sai no fechamento (descontos do gerente).
  [ Lançar nesta comanda ]                [ Fechar ]
  ```

  - As linhas e a prévia usam o mesmo cálculo do fechamento (`computeBill`),
    com entrada do dia, combos automáticos, desconto por consumo e serviço.
    A prévia bate com o que o caixa vai ver.
  - Embaixo, os envios um a um (quem lançou, que horas), recolhidos: é a lista
    "Lançado" de hoje.
- **Comanda que não está aberta:**
  - Fechada hoje: "Comanda 1001 fechada hoje às 01:10 por Leo".
  - Nunca usada: "Comanda 1001 não está aberta", com o botão "Lançar nesta
    comanda" (pede a mesa).
- Tudo por teclado: Esc fecha a gaveta e Enter = "Lançar nesta comanda".

### Por dentro
- Componente novo `lancar/comandaLookup.tsx`. Usa:
  - `subscribeOpenComanda` (já existe);
  - `subscribeComandaOrders` (já existe);
  - `subscribeClosingRules` (já existe; o garçom já pode ler).
- "Fechada hoje": busca as comandas que fecharam desde as 6h de hoje (`closedAt >=`,
  um campo só, sem índice composto) e separa o número na tela. Por `key ==`
  não dava: o mesmo número fecha toda noite e a lista cresceria sem fim. **(minha)**
- Regras do banco: **nada muda**. O garçom (`pedidos.lancar`) já lê
  `comandas`, `comandaPedidos` e `pedidosConfig`.
- Testes: a prévia usa funções já testadas; um teste novo para "qual comanda
  fechada mostrar".

## Fora desta etapa
- Lista de todas as comandas abertas na tela do garçom (com mesa), para tocar
  em vez de digitar: fácil de somar depois.
- Garçom imprimir a prévia da conta para o cliente (hoje só quem tem "Fechar
  contas").
