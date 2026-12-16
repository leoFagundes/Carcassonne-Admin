# Contas separadas dentro do Fechar conta — desenho

Data: 2026-12-15. Continua `2026-12-15-mesas-juntas-contas-da-mesa-design.md`.

## Por quê

Hoje, no Fechar conta com várias comandas, **Separar em contas** abre a janela
"Contas da mesa" e, depois de separar, cada conta é aberta sozinha. Quem fecha (ou só
imprime) quer ver e mexer em **todas as contas da mesa na mesma tela**: itens de cada
conta agrupados, cada uma com seus descontos e combos, e imprimir uma ou todas sem
sair dali. Exemplo: mesa 5 com 1001, 1002, 1003 → Conta 1 = 1001 + 1002, Conta 2 = 1003.

Acima de tudo: fácil de entender o que está acontecendo.

## Objetivos

- **Separar em contas** continua abrindo a janela de hoje (1 · 2 · +) para escolher quem
  fica com quem. Ao confirmar, volta para o **mesmo** Fechar conta, agora com as contas
  agrupadas na tela.
- Na lista, um bloco por conta, um embaixo do outro: título (Conta 1 · 1001 + 1002),
  itens, ajustes, subtotal, serviço e total daquela conta.
- Cada conta tem seus próprios descontos, combos (automáticos e montados), itens postos,
  serviço, divisão e pagamentos. Combo e desconto de consumo só entre as comandas dela.
- No topo, os chips das comandas mostram a qual conta cada uma pertence.
- Juntar comanda nova numa conta.
- **Cada conta paga e fecha sozinha** (decisão do dono): o painel de pagamento à direita
  é o da conta escolhida; no Caixa e na aba Contas ficam contas separadas.
- Imprimir uma conta ou todas.
- Sair e voltar (de qualquer comanda da mesa separada) traz tudo como estava.

## Fora do escopo

- Mudar o cálculo da conta, o papel impresso, o Caixa ou a Calculadora.
- Um pagamento único para a mesa inteira (descartado pelo dono).

## Anti-objetivos

- Não deixar claro qual conta está sendo paga/editada.
- Perder ajuste ou pagamento ao separar, sem aviso.

## Abordagens

- **A. Um bloco por conta, cada bloco com o estado de uma conta (escolhida).** O que hoje
  é o Fechar conta de uma conta (ajustes, combos, divisão, pagamentos, gravação sozinha)
  vira o "bloco de conta"; a tela monta um bloco por conta e mostra o pagamento só do
  bloco escolhido. Reaproveita o que já funciona.
- B. Reescrever o fechamento para guardar várias contas num estado só. Mais trabalho e
  risco no dinheiro, sem ganho para quem usa.
- C. Abas por conta. Descartada: o dono quer ver os grupos na mesma lista.

## Como fica a tela

```
Fechar conta  [1001 ①][1002 ①][1003 ②] [+ Juntar comanda → Conta 1] [Separar em contas]  Sair

┃ Conta 1 · 1001 + 1002   em montagem          R$ 214,30 ┃ PAGAMENTO · Conta 1
┃ 1x Pizza de Antepasto (Broto)  1002            49,00   ┃ Total 214,30  Pago 0  Falta 214,30
┃ ...                                                    ┃ Dividir a conta? ...
┃ 1x Entrada (1001)  Desconto por consumo        10,00   ┃ [Dinheiro][Crédito][Débito][Pix]
┃ + Pôr na conta   Montar combo   Desconto na conta      ┃
┃ Subtotal · Serviço 10% · Total                214,30   ┃ Conta 2 · 1003 — falta 129,90
┃ Taxa de serviço · Combos automáticos · Consumo         ┃   (toque para pagar esta)
  Conta 2 · 1003                                R$ 129,90
  1x Agrícola  1003                               40,00
  ...
  Subtotal · Serviço 10% · Total                129,90

Mesa R$ 344,20 · Conta 1 falta R$ 214,30   [Imprimir as 2 contas] [Imprimir conta 1] [Fechar conta 1]
```

- **Uma conta só** (o caso comum): a tela é a de hoje, sem títulos de conta.
- **Conta escolhida**: tocar no título ou em qualquer linha de uma conta escolhe ela;
  **Alt+1 … Alt+9** também. A escolhida tem barra lateral dourada e o título
  "PAGAMENTO · Conta 1" no painel. Os atalhos de hoje (Alt+A pôr na conta, Alt+M montar
  combo, Alt+O desconto, Alt+S serviço, Alt+P imprimir, Ctrl+Enter fechar…) valem para a
  conta escolhida.
- **Chips do topo**: número da conta em cada comanda (①, ②). O X do chip continua
  tirando a comanda do fechamento.
- **Juntar comanda** entra na conta escolhida (o campo diz "→ Conta 1").
- **Separar em contas** (2+ comandas na tela, nenhuma conta com pagamento travando):
  abre a janela de hoje com todas as comandas da tela. Os botões dela, vindo do
  fechamento: **Separar** (grava e volta) e **Separar e imprimir**. Vindo do Ao vivo,
  continua como hoje; **Abrir** passa a abrir este Fechar conta com todas as contas da
  mesa, já com a conta tocada escolhida.
- **Imprimir as N contas**: imprime cada conta nova ou que mudou; a já impressa e igual
  não sai de novo. **Imprimir conta** (Alt+P) só a escolhida.
- **Fechar conta** (Ctrl+Enter) fecha a escolhida. O bloco dela vira uma linha
  "Conta 1 · 1001 + 1002 · fechada ✓ R$ 214,30" e a próxima aberta fica escolhida.
  Fechou a última: sai da tela.
- Rodapé: total da mesa e quanto falta na conta escolhida.

## Regras ao separar de novo

- Separar de novo pela janela recalcula as contas. Ajustes de linha e de entrada vão
  com a comanda; desconto da conta toda, combos montados com item que mudou de conta
  (desfeitos, com o aviso de hoje) e itens postos no fechamento ficam na conta de origem
  se ela continuar existindo.
- Comanda de conta com pagamento lançado não muda de conta (cadeado, como já é na
  janela).
- Conta impressa que ganha ou perde comanda passa a *impressa · muda*.
- Limites: 9 contas, 10 comandas por conta.

## Como guarda

- Cada conta continua sendo um documento em `contasPendentes`, como hoje.
- Campo novo **`grupo`** (texto curto) nas contas de uma mesa separada. Abrir o
  fechamento de qualquer comanda cuja conta tem `grupo` traz todas as contas abertas do
  mesmo grupo, como blocos.
- Conta de uma comanda só **dentro de um grupo** fica gravada (em montagem), para a
  separação não se perder. Fora de grupo, continua como hoje (some).
- Regras do Firestore: `contasPendentes` não limita campos; nada a publicar por isso.

## O que fica com quem constrói

- Um componente por conta guardando o estado dela (hooks não podem rodar em laço);
  o painel de pagamento e os botões do rodapé da conta escolhida vão para o lugar certo
  (portal ou estado elevado).
- Gravação: cada bloco grava o próprio documento, como hoje.
- Ao vivo: comanda de mesa separada pode mostrar "conta 2 de 3"; detalhe visual livre.
- Textos exatos dos avisos, seguindo as regras de texto do projeto (neutro, sem "você").
- Ajuda: `fechar-conta-pedidos` e `contas-da-mesa` atualizadas.
