# Calculadora: pagamentos na mesa, valores fixos e levar para o fechamento

## Por quê
Na mesa acontece de tudo: alguém paga uma parte em dinheiro e o resto no cartão,
"fulano paga R$ 50 e o resto divide", "fulano paga R$ 30 da comanda 1002", alguém vai
embora e o que falta é redividido. A calculadora só dividia e marcava "passou". O dono
pediu (09/12/2026) que cubra essas situações, que não perca nada ao recarregar e que a
divisão e os pagamentos cheguem ao computador de quem fecha.

## O que muda
1. **Pagamentos por parte.** Cada cartão (Pessoa 2, Comanda 1001, Fulano) recebe um ou
   mais pagamentos: tipo (Dinheiro, Crédito, Débito, Pix, Outros), valor (padrão: o que
   falta da parte) e, no dinheiro, quanto recebeu (troco). O cartão mostra pago e falta.
   Substitui o "passou".
2. **Alguém paga um valor.** Quem (texto), quanto e de onde: da conta toda ou da parte de
   alguém (Pessoa n / Comanda n). Da conta toda: no "igual" o resto divide igual; por
   item/comanda as partes diminuem na proporção. Da parte de alguém: só ela diminui.
   O valor fixo vira um cartão próprio.
3. **Redividir o que falta.** O que cada parte já pagou vira valor fixo dela; o que falta
   divide igual entre N pessoas.
4. **Guardar no aparelho.** O estado da calculadora fica no localStorage por 6 h
   (recarregar ou bloquear o celular não perde nada). Recomeçar limpa.
5. **Levar para o fechamento.** Grava `divisoesMesa/{id}` (garçom pode: pedidos.lancar):
   comandas (ids reais + números "só entrada"), modo/pessoas/quem consumiu/exceções,
   valores fixos, pagamentos, total e quem mandou. No fechamento dessas comandas aparece
   "Divisão da mesa (Ana, 21:40)… Usar". Usar preenche a divisão (sem valores fixos) ou,
   com valores fixos, só os pagamentos (divisão "Não"), sempre com os pagamentos. O tipo
   vira a primeira forma ativa daquele tipo no Caixa. Quem fecha confere e fecha; ao
   fechar, a divisão da mesa é apagada.

## Decisões
- Dono: vai a divisão **e** os pagamentos (não só a divisão).
- Claude: garçom não lê as formas do Caixa (cash-config tem taxas e equipe); a calculadora
  usa os tipos e o fechamento converte.
- Claude: "só entrada" na divisão: o fechamento pede para juntar a comanda (fluxo de
  comanda vazia que já existe) antes de usar.
- Claude: guarda 6 h no aparelho. Veio por um link (?c=) com outras comandas: começa do zero.
- Claude: tipo sem forma ativa no Caixa fica de fora no fechamento, com aviso para lançar na mão.
- Claude: o pagamento de uma parte não passa do que ela deve (para pagar mais, valor fixo).
- Claude: no fechamento, comanda da divisão que falta na conta tem botão "Juntar"; o X do aviso
  só esconde; a divisão é apagada ao fechar. Pagamentos já lançados: "Usar" pede confirmação.
- Claude: parte da divisão com o mesmo nome de um valor fixo ganha outro número, e as partes
  ficam em ordem (Pessoa 2, Pessoa 3).
- Claude: `adminPresence` e `divisoesMesa` entram na lista de bloqueio da regra geral do
  firestore.rules (adminPresence tinha ficado com leitura pública).

## Fora do escopo
A calculadora continua sem fechar conta nem mexer na conta montada no computador.
