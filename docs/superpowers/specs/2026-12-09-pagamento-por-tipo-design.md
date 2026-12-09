# Pagamento por tipo no fechamento (regra de Pedidos)

## Por quê
Quem fecha a conta escolhe entre todas as formas do Caixa (cada maquininha, cada
bandeira). No movimento isso atrapalha. O dono (09/12/2026) quer uma regra em Pedidos →
Regras: ligada, o fechamento mostra só os tipos (Dinheiro, Crédito, Débito, Pix) e o
administrador separa, no fechamento do dia, quanto de cada tipo foi para cada forma.

## Abordagens
1. **Separar no Caixa → Fechar dia (escolhida pelo dono).** "Levar para o Caixa" chega com
   o total de cada tipo; o administrador digita nas formas daquele tipo e a tela mostra
   quanto falta separar. Usa os campos e as taxas que o Caixa já tem.
2. Separar no Fechamento da noite (Pedidos), antes de levar ao Caixa. Mais tela nova e a
   separação longe das taxas.

## Como fica
- Regra `payByKind` (padrão desligada) em Regras, card "Pagamento".
- Ligada, o fechamento lista um item por tipo que tenha forma ativa no Caixa (Outros só
  se existir forma "outro"). O pagamento grava `methodId: "tipo:<tipo>"` e o nome do tipo.
  A divisão da mesa (Calculadora) entra do mesmo jeito.
- Levar para o Caixa: tipo com uma só forma ativa vai direto para ela; com mais de uma, vai
  para "Separar por forma" (total do tipo, quanto já foi separado, quanto falta). Sem forma
  ativa: fica em "formas que o Caixa não tem", como hoje.
- Não trava o Salvar: o Caixa pode ter vendas fora de Pedidos; a tela só mostra a diferença.
- Contas, Resumo do dia e planilha mostram o nome do tipo (é o que foi gravado).

## Decisões do Claude
- Tipo sem nenhuma forma ativa não aparece no fechamento.
- Contas já fechadas com forma específica continuam como estão; dá para misturar.
