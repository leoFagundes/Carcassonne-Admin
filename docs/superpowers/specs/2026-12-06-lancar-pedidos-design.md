# Lançar pedidos e tela ao vivo (Pedidos, etapa 2)

Data: 2026-12-06. Projeto Pedidos: trocar o Catedral por pedidos no próprio site.

## Intenção

Os garçons lançam os pedidos no celular, no site, do jeito que já fazem no
Catedral. Cada item sai na impressora do seu setor pela fila de impressão que
já funciona (programa `print-agent/`). No PC do pub, uma tela ao vivo mostra
as comandas abertas.

Antes de segunda (2026-12-07) tudo roda em **modo treino**, para testar sem
risco. Pedido de verdade só faz sentido quando existir **fechar a conta**
(etapa 3). Sem isso, a comanda 1001 nunca fecha e a da noite seguinte
continuaria a mesma.

## Como o pub trabalha hoje (dito pelo dono)

- A comanda é **por pessoa**: um cartão numerado. Quem lança é o garçom.
- No Catedral, o garçom digita o número da comanda e a mesa num campo só:
  `1001,1` ou `1018.42`. Funciona com vírgula ou com ponto.
- No PC aparece o número da comanda e a última mesa ligada a ela.
- Os garçons já têm conta de admin, com o perfil limitado "Atendimento Salão".
  A comanda impressa sai com o nome do garçom que lançou.

## Objetivos

1. Tela de lançar (celular e PC), toda operável pelo teclado.
2. Tela ao vivo no PC, com as comandas abertas e os pedidos de cada uma.
3. Modo treino: os pedidos imprimem marcados e não contam em nada. Dá para
   fechar ou limpar as comandas do treino.

## Fora desta etapa

- Fechar a conta, pagamento, divisão da conta e ligação com o Caixa
  (etapa 3).
- Cancelar ou estornar item de comanda de verdade (entra junto com o fechar
  conta).
- Pedido de verdade: fica desligado até a etapa 3.
- Guia da Ajuda: só quando estiver pronto.

## O que seria um fracasso

- Mudar o cardápio que o cliente vê, ou o editor do Cardápio.
- Uma tela de lançar mais lenta que o Catedral, ou que exija o mouse.
- Uma troca de preço no cardápio alterar o que já foi lançado.
- Precisar de um programa de impressão novo para testar no domingo.

## Regras decididas pelo dono

**Comanda e mesa**
- Comanda nova exige a mesa (`1001,5`).
- Comanda já aberta:
  - sem a mesa (`1001`), usa a última mesa dela;
  - com a mesa, tudo bem: a mesa informada passa a ser a última da comanda.

**Garçom**
- Lança com a própria conta de admin.
- O nome dele sai na comanda impressa.

## Abordagem (decisão minha)

Considerei três caminhos:

1. **Comanda como documento, com cada envio como pedido separado, gravados
   juntos com as impressões numa escrita só (escolhida).**
   - A comanda guarda o resumo: mesa, total e horários.
   - Cada envio vira um documento de pedido, com a cópia dos itens.
   - Os pedidos de impressão por setor são criados na mesma escrita atômica.
   - Se a internet cair no meio, nada fica pela metade.
2. **Só pedidos de impressão, sem comanda.** É mais rápido de fazer, mas não
   dá total, mesa nem tela ao vivo, e teria que ser refeito na etapa 3.
3. **Um servidor (rota da API) gravando tudo.** As contas ficam mais
   protegidas, mas é mais uma peça que pode cair na hora do movimento. Hoje o
   site e o programa falam direto com o Firebase, e as regras do banco já
   seguram esse padrão.

## Desenho

### Permissões (`src/permissions/catalog.ts`)

**Permissões novas**
- `pedidos.lancar`, "Lançar pedidos".
  - Abre a tela de lançar e não depende de `pedidos.ver`.
  - O dono marca essa permissão no perfil "Atendimento Salão".
- `pedidos.aovivo`, "Ver comandas ao vivo".
  - Dá acesso à aba Ao vivo e a fechar ou limpar o treino.
  - Depende de `pedidos.ver`.

**Rotas**
- Rota nova `/lancar`, liberada para quem tem `pedidos.lancar`.

### Dados (Firestore)

**`comandas/{auto}`**
- Identificação: `number` (1 a 99999), `key`, `treino` (sempre true nesta
  etapa) e `status` ("aberta" ou "fechada").
- Mesas: `table` (a última mesa) e `firstTable`.
- Abertura e fechamento: `openedAt`, `openedBy`, `openedByName`, `closedAt`,
  `closedByName`.
- Resumo: `lastOrderAt`, `lastWaiterName`, `totalCents`, `itemCount`,
  `orderCount`.

**`comandasAbertas/{key}`**
- Aponta qual comanda está aberta com aquele número: `{ comandaId }`.
- A chave é `"1001"` para comanda de verdade e `"T1001"` para treino.
  Assim o treino nunca esbarra numa comanda real.
- Criar o ponteiro falha se ele já existir. Isso impede que dois garçons
  abram a mesma comanda ao mesmo tempo.

**`comandaPedidos/{auto}`** (um documento por envio)
- Ligação com a comanda: `comandaId`, `number`, `table`, `treino`.
- Quem e quando: `createdAt`, `createdBy`, `waiterName`.
- Valores: `totalCents` e `printJobIds`.
- Cada item de `items` guarda:
  - o que foi vendido: `kind` (item ou combo), `refId`, `optionId`, `code`;
  - o texto: `name`, `label`;
  - quantidade e preço: `qty`, `unitCents`;
  - os extras: `addons` (cada um com `label` e `priceCents`);
  - para combo: `parts` (as escolhas de cada parte, com o setor de cada uma);
  - `notes` e `sector`.
- Tudo é cópia do momento do lançamento.

**`printJobs`** (a fila que já existe)
- Ganha o campo opcional `orderId`.
- O pedido de treino é gravado com `kind: "teste"`. O programa v0.2.0 já
  imprime "*** TESTE ***" no topo, então não precisa de exe novo.

**Nome do garçom: `admins/{uid}.name`** (já feito)
- É o nome de Usuários. A própria pessoa troca no menu lateral; um master troca o de qualquer um.
- Sem nome, a tela de lançar pede para definir antes do primeiro envio (grava o mesmo campo).

### Lançar um pedido (uma transação)

1. Ler `comandasAbertas/{key}`.
   - Se não existir: a mesa é obrigatória. Criar a comanda e o ponteiro.
   - Se existir: ler a comanda.
2. Criar o `comandaPedidos`, com os itens e o total.
3. Criar um `printJobs` por setor, com os itens daquele setor.
   - O combo sai repartido: cada parte vai para o setor do item escolhido.
   - Se a parte não tiver item, ela só aparece na conta.
4. Atualizar a comanda: mesa (se foi informada), total, contadores,
   `lastOrderAt` e `lastWaiterName`.

### Regras do banco

**`comandas` e `comandasAbertas`**
- Leitura: `pedidos.lancar` ou `pedidos.aovivo`.
- Criar e atualizar: `pedidos.lancar`, com estas travas:
  - só os campos do resumo podem mudar;
  - o total e os contadores nunca diminuem;
  - nesta etapa, `treino == true`.
- Fechar (status "fechada" e apagar o ponteiro): `pedidos.aovivo`, só no
  treino.

**`comandaPedidos`**
- Leitura: as mesmas permissões da comanda.
- Criar: `pedidos.lancar`, com `createdBy == uid`,
  `createdAt == request.time` e até 60 itens.
- Não pode ser alterado nem apagado nesta etapa.

**`printJobs`**
- Caminho novo de criação: `pedidos.lancar`, com um `orderId` que existe ao
  fim da escrita (`existsAfter`).
- Nesta etapa, `kind == "teste"`.

**Coleções novas**
- Entram na lista de bloqueio da regra genérica no fim do arquivo.

### Tela de lançar (`/lancar`)

> **Atualizado (pedido do dono, 2026-12-06):** igual ao Catedral, o garçom navega por **categorias → itens** e toca para pôr na comanda. Item com acompanhamento (escolha de um, vindo de `sideDish` com 2+ opções) ou extras abre na hora a gaveta de detalhes (acompanhamento, quantidade, extras, observação com atalhos); os outros entram direto com "Desfazer"/"Detalhes". A comanda fica numa gaveta no celular (barra fixa no pé com total e Enviar) e ao lado no computador; tocar num item da comanda muda ou tira. A busca acha por nome (sem acento) ou código; código + Enter continua lançando direto. Linha sem acompanhamento escolhido bloqueia o envio.

Foi pensada para o celular primeiro, mas também funciona no PC.

```
┌ TREINO ─────────────────────────────┐
│ Comanda,mesa  [1001,5          ]    │
│ Comanda 1001 · Mesa 5 · R$ 61,00    │
│ ─ já lançado (2 pedidos) ▸          │
│ 2x Chopp Pilsen 500ml    R$ 32,00   │
│ 1x Batata frita          R$ 29,00   │
│    > sem bacon                      │
│ Código [101_]                       │
│ [ Enviar · R$ 61,00 ]  Ctrl+Enter   │
└─────────────────────────────────────┘
```

**Comanda e mesa**
- O campo aceita `1001`, `1001,5` e `1001.5`, no teclado numérico do
  celular.
- Enter carrega a comanda. Uma mensagem clara aparece se for comanda nova
  sem mesa.

**Itens**
- O garçom digita o código e dá Enter. O item entra com quantidade 1,
  mostrando nome e preço, e o cursor volta para o código.
- Repetir o mesmo código soma na quantidade.
- Cada linha tem − e +, observação e extras.
- Código que não existe ou item fora dos pedidos mostra um aviso, sem apagar
  o que já foi digitado.

**Combos**
- Se o combo tiver partes com escolha, abre uma escolha por parte, com
  números 1 a 9 no teclado.

**Enviar**
- Pelo botão ou com Ctrl+Enter.
- Depois de enviar, mostra a situação de cada setor ao vivo (esperando,
  saiu ou erro) e limpa a tela para a próxima comanda.

**Cardápio**
- Usa o cardápio de vendas carregado ao abrir a tela.
- Recarrega quando a tela volta a ficar visível.
- Item sem código, ou com algum problema, não aparece para lançar.

### Tela ao vivo (Admin → Pedidos → aba "Ao vivo")

**Lista**
- Mostra as comandas abertas: número, última mesa, total, há quanto tempo
  está aberta, último pedido e último garçom.
- Ordem: o pedido mais recente primeiro.
- Tem busca por número e um filtro Treino.

**Detalhe da comanda**
- Os envios em ordem, com hora, garçom, mesa e itens.
- A situação de cada impressão, tirada de `printJobs` pelo `orderId`, com
  Reenviar e Cancelar, que já existem na fila.

**Treino**
- "Fechar comanda" encerra uma comanda de treino.
- "Limpar treino" fecha todas as abertas do treino, com confirmação em duas
  etapas.

## Escolhas minhas, para o dono conferir

- O treino é o único modo nesta etapa. Pedido de verdade vem com o fechar
  conta.
- A impressão do treino diz "TESTE", e não "TREINO", para funcionar com o
  programa atual.
- Antes de mudar a quantidade não há pergunta: o código entra como 1x e
  − e + ajustam.
- O nome do garçom vem de Usuários (`admins.name`); sem nome, a tela de lançar pede antes do primeiro envio.

## Fica para quem constrói

- O visual, seguindo o padrão das telas de Pedidos.
- Os nomes de arquivos e componentes.
- Os atalhos extras.
