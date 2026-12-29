// Textos do ícone "i" do Caixa: o que cada número é, em uma ou duas frases.
// A Ajuda (src/help/guides/caixa.ts) explica os mesmos números com mais calma.

export const CASH_TIPS = {
  total: "Tudo o que entrou, somando todas as formas de pagamento. Já inclui o repique.",
  arrecadacao: "Tudo o que entrou no mês, somando todas as formas de pagamento. Já inclui o repique.",
  taxas: "O que as maquininhas descontam, pela taxa de cada forma de pagamento (Configurações). Forma sem taxa não desconta nada.",
  liquido: "O que sobra depois das taxas das maquininhas: Total − Taxas.",
  venda: "O que foi vendido de fato: Total − Repique. É a base da meta e das porcentagens.",
  repique:
    "A taxa de serviço paga junto com a conta. Já está dentro dos valores das formas de pagamento e é dividida entre a equipe que trabalhou no dia.",
  repiqueMes: "Soma do repique dos dias. Quanto cada pessoa recebe está na aba Repique.",
  clientes:
    "Quantas pessoas vieram no dia, com e sem reserva. Começa com as pessoas das reservas confirmadas; no fim do dia, ajuste para o número real. Entra no ticket e no gráfico de clientes das Estatísticas.",
  clientesMes:
    "Soma dos clientes dos dias fechados. \"Por dia\" divide só pelos dias que têm o número de clientes preenchido.",
  equipe:
    "Quem divide o repique deste dia. Já vem marcada pela escala (Configurações); desmarque quem faltou e marque quem cobriu. Freelancers não entram: são pagos à parte.",
  ticket: "Quanto cada cliente pagou, em média, contando o repique: Total ÷ Clientes. Ex.: R$ 1.000 com 10 clientes = R$ 100.",
  ticketReal:
    "Quanto cada cliente consumiu, em média, sem o repique: Venda ÷ Clientes. Ex.: R$ 1.000 com R$ 100 de repique e 10 clientes = R$ 90. Mostra o consumo de verdade, porque o repique fica com a equipe.",
  ticketMes: "Total ÷ Clientes, contando o repique. Dias sem o número de clientes preenchido ficam fora da conta.",
  ticketRealMes:
    "Venda (sem repique) ÷ Clientes: quanto cada cliente consumiu, em média. Dias sem o número de clientes preenchido ficam fora da conta.",
  meta: "Venda do mês (sem repique) comparada com a meta. Cada mês tem a sua meta. Mês ainda sem meta mostra a do mês anterior até ser confirmada. \"Por dia\" divide o que falta pelos dias em que o pub abre até o fim do mês (horário em Configurações → Geral).",
  bonusGerente:
    "Porcentagem de um número do mês (arrecadação, líquido ou venda), dividida entre os gerentes. Pode valer sempre ou só se o mês bater a meta. \"Editar regra\" muda a regra geral, que vale para todos os meses, menos os travados: cada mês travado guarda a regra de quando foi travado.",
  participacao: "Porcentagem da venda do mês (sem repique), cadastrada em Configurações → Meta e porcentagens.",
  repiqueDivisao:
    "O repique de cada dia é dividido entre quem trabalhou naquele dia. No mês, soma-se o que cada pessoa recebeu em cada dia. Quem trabalha menos dias recebe menos.",
} as const;
