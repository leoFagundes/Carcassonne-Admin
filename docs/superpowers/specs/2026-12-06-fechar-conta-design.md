# Pedidos, etapa 3: fechar a conta

Data: 2026-12-06. Continua [lançar pedidos](2026-12-06-lancar-pedidos-design.md).
O dono aprovou o jeito "1" (tudo no navegador) e pediu: "tome as decisões que
façam mais sentido e pode começar a implementar. Qualquer coisa mudamos no
futuro". As decisões marcadas **(minha)** são minhas, para o dono corrigir.

## Por quê

Substituir o Catedral também no fechamento, com toda a liberdade do pub:
entrada que muda conforme o dia, combo que se monta sozinho (CarcaPromo),
desconto na entrada por consumo, aniversariante, juntar comandas, dividir a
conta e imprimir a conta para o cliente.

## O que o dono pediu (palavras dele resumidas)

- **CarcaPromo**: chopp específico / refri / suco + pizza broto + Passaporte
  (a entrada) = R$ 72. Junta sozinho; dá para ver o que a pessoa tinha pedido.
- **Entrada em toda comanda**, preço muda conforme o dia (hoje: quarta R$ 20,
  outros dias R$ 25).
- **A cada X reais de consumo, uma entrada tem desconto.**
- **Pizza meio a meio**: lança duas metades (iguais se for um sabor só).
- **Juntar comandas** no fechamento; o desconto vale para o total junto.
- **Aniversariante**: o gerente faz na mão → desconto em qualquer item
  (inclusive a entrada) e opção de cortesia.
- **Taxa de serviço** nas regras, padrão 10%.
- **Forma de pagamento** registrada no fechamento; pagar com várias formas.
- **Dividir**: igual (ex.: por 4) e complexo (1, 2 e 3 dividem a pizza, 4 não).
- **Imprimir a conta** para entregar ao cliente.
- **Caixa (A)**: o dia do Caixa vem preenchido pelas contas fechadas, mas só
  quando os pedidos deixarem de ser treino.

## Jeitos considerados

1. **Tudo no navegador (escolhido)**: um cálculo único e testado
   (`src/pedidos/bill.ts`), usado na tela; ao fechar, uma transação grava a
   conta com o cálculo congelado e fecha as comandas. As regras do banco
   conferem quem fecha e quem dá desconto, mas não refazem a conta.
2. Fechamento pelo servidor do site: refaz a conta no servidor. Mais seguro
   contra mexida interna, mais uma peça que pode falhar no movimento. O cálculo
   foi escrito sem depender de nada do navegador para poder ir para lá depois.

## Regras de fechamento (Pedidos → Regras; documento `pedidosConfig/fechamento`)

Quem edita: `pedidos.cardapio` (já cuida de preços). **(minha)**

- **Entrada**: liga/desliga, nome ("Entrada"), preço por dia da semana
  (padrão: quarta R$ 20, os outros R$ 25). O dia é o **dia de trabalho** em que
  a comanda abriu (antes das 6h conta como o dia anterior, igual ao Caixa).
  Uma entrada por comanda.
- **Taxa de serviço**: porcentagem (padrão 10%) e se incide na entrada (padrão:
  não) **(minha)**. No fechamento dá para tirar (cliente pode recusar).
- **Desconto por consumo**: liga/desliga, "a cada R$ X de consumo, uma entrada
  ganha R$ Y (ou Y%) de desconto". Consumo = itens pelo preço do cardápio,
  sem entradas; cancelados e cortesias não contam **(minha)**. Vale para o
  total da conta (comandas juntas somam).
  - Padrão: a mesma regra todo dia. Opção "uma regra para cada dia da semana":
    cada dia liga/desliga e tem seus valores (ao escolher, todos os dias começam
    com a regra geral). Na conta, vale o dia de trabalho em que a primeira
    comanda abriu **(minha)**.
- **Combos automáticos**: nome, preço e partes; cada parte aceita uma lista de
  códigos do cardápio de vendas ou "a entrada". Ex.: CarcaPromo = [chopp lager,
  refri, suco] + [pizza broto…] + [entrada] = R$ 72.
  - Só monta quando sai mais barato para o cliente **(minha)**.
  - Se dá para montar de mais de um jeito, escolhe o de maior desconto e, no
    empate, com itens da mesma comanda **(minha)**.
  - Item com ajuste do gerente (desconto, cortesia, cancelado) não entra em
    combo automático **(minha)**: o gerente decidiu o preço dele.
  - O gerente pode desligar os combos automáticos naquela conta.
- **Setor da conta**: qual impressora imprime a conta (padrão: o primeiro setor).

## Ordem do cálculo

1. Itens lançados (cada unidade).
2. Ajustes do gerente: cancelar item, cortesia, desconto em R$ ou %, em itens,
   na entrada ou na conta toda. Motivo obrigatório.
3. Entradas (uma por comanda, pelo dia).
4. Combos automáticos (com o que sobrou sem ajuste).
5. Desconto por consumo nas entradas que sobraram.
6. Desconto na conta toda (R$ ou %).
7. Taxa de serviço sobre o resultado (sem a entrada, salvo se a regra disser).

Centavos sempre inteiros. Divisões por "maior resto" (`splitByShares` do Caixa):
a soma das partes dá exatamente o total.

## Fechar (aba Ao vivo)

- Botão **Fechar conta** na comanda aberta (permissão nova `pedidos.fechar`,
  exige `pedidos.aovivo`). Abre a tela de fechamento por cima da página.
- **Juntar**: digitar o número de outra comanda aberta. Até **10 comandas** por
  conta (limite de leituras das regras do banco numa transação) **(minha)**.
- **Ajustes** (permissão nova `pedidos.desconto`, exige `pedidos.fechar`):
  tocar numa linha → cancelar, cortesia, desconto R$/%; quantas unidades;
  motivo obrigatório (atalhos: Aniversariante, Erro de lançamento, Demorou,
  Cortesia da casa). Cancelar no fechamento não avisa a cozinha **(minha)**: a
  impressão pendente se cancela na própria aba Ao vivo, como já existe.
- **Dividir**: igual (N pessoas), por comanda, por item (cada linha marca quem
  divide; sem marcação = todos) e livre. Serviço e desconto da conta são
  repartidos na proporção de cada um.
- **Pagamentos**: formas do Caixa (mesma lista, mesmos ids), várias por conta;
  dinheiro com "recebido" e troco. Fecha quando o que falta é zero.
- **Imprimir conta** a qualquer momento (prévia para o cliente conferir) e,
  opcionalmente, ao fechar.
- Teclado: Esc sai, Alt+J juntar, Alt+S serviço, Alt+C combos, Alt+O desconto na conta, Alt+V valor, Alt+P imprimir, Ctrl+Enter
  fechar; linhas e botões na ordem do Tab.

## Banco

- `contas/{id}`: comandas (ids, números, mesas), regras usadas, ajustes,
  linhas calculadas, totais, divisão, pagamentos, quem fechou e quando, dia de
  trabalho, `treino`. Não muda depois (estornar fica para depois) **(minha)**.
- Fechar = uma transação: cria a conta e fecha as comandas (`contaId`). As
  regras de cada comanda leem a conta (uma leitura) em vez de checar a
  permissão de novo. Os ponteiros `comandasAbertas` saem depois, numa escrita
  separada (ponteiro para comanda fechada já é ignorado).
- Impressão da conta: `printJobs` com `bill` (linhas prontas). Programa de
  impressão **v0.3.0** desenha a conta; a v0.2.0 imprime uma versão simples
  pelos `items`.

## Fora desta etapa (anotado)

- Estornar/reabrir conta fechada.
- Caixa preenchido pelas contas (só depois do treino).
- Pizza meio a meio: por enquanto é cadastro — variação "Meia" (metade do
  preço) em cada sabor; o garçom lança duas metades **(minha)**.
- Estatísticas.
