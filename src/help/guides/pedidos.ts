import type { Guide } from "../types";

const LANCAR = { href: "/lancar", label: "Abrir o Lançar pedidos" };
const AOVIVO = { href: "/pedidos?aba=aovivo", label: "Abrir Pedidos → Ao vivo" };
const CONTAS = { href: "/pedidos?aba=contas", label: "Abrir Pedidos → Contas" };
const VENDAS = { href: "/pedidos?aba=vendas", label: "Abrir o Cardápio de vendas" };
const REGRAS = { href: "/pedidos?aba=regras", label: "Abrir as Regras" };
const IMPRESSAO = { href: "/pedidos?aba=impressao", label: "Abrir a Impressão" };

export const pedidosGuides: Guide[] = [
  // ── Lançar (garçons) ──
  {
    id: "lancar-pedido",
    area: "pedidos",
    section: "Lançar (garçons)",
    title: "Lançar um pedido",
    summary: "Comanda e mesa, os itens e Enviar: cada setor recebe a sua parte na impressora.",
    steps: [
      "Em **Lançar pedidos**, digite a comanda e a mesa no mesmo campo: **1001,5** (vírgula ou ponto). Comanda já aberta aceita só o número: **1001** usa a última mesa dela.",
      "Enter abre a comanda. Comanda nova sem mesa mostra um aviso.",
      "Escolha os itens pelas **categorias** ou pela busca (nome sem acento ou código). Código + Enter lança direto; repetir o código soma na quantidade.",
      "Item com acompanhamento ou extras abre os **Detalhes** na hora. Os outros entram direto, com **Desfazer** e **Detalhes** logo abaixo.",
      "Toque num item da comanda para mudar a quantidade, a observação ou tirar.",
      "**Enviar** (ou Ctrl+Enter). A tela mostra a situação de cada setor (esperando, saiu ou erro) e fica pronta para a próxima comanda.",
    ],
    points: [
      "O nome de quem lançou sai na comanda impressa.",
      "Item **Em falta** aparece apagado e não entra. Linha sem acompanhamento escolhido impede o envio.",
      "**Item avulso** (Alt+A) é algo fora do cardápio: nome, preço e impressora digitados na hora. **Observação na comanda** (Alt+B) sai no papel.",
    ],
    tips: ["? mostra todos os atalhos.", "/ vai para a busca de itens; Esc limpa a busca e, vazia, volta para o campo da comanda."],
    keywords: ["lançar", "garçom", "pedido", "comanda", "mesa", "enviar", "código", "catedral", "anotar pedido"],
    link: LANCAR,
    related: ["consultar-comanda", "atalhos-pedidos", "impressao-pedidos"],
  },
  {
    id: "consultar-comanda",
    area: "pedidos",
    section: "Lançar (garçons)",
    title: "Ver o que já foi lançado numa comanda",
    summary: "Consulta a comanda sem lançar nada: itens, prévia da conta e quem lançou cada envio.",
    steps: [
      "No campo da comanda, digite o número e use **Shift+Enter** (só consulta), ou **Alt+K** em qualquer ponto da tela.",
      "A consulta mostra os itens e a **Prévia da conta**. Toque em **envios (quem lançou e quando)** para ver cada envio.",
    ],
    points: ["**Pedir de novo**, num envio, copia os itens para a comanda que está sendo lançada (sem os cancelados)."],
    keywords: ["consultar", "conferir comanda", "o que foi pedido", "já lançado", "repetir pedido"],
    link: LANCAR,
    related: ["lancar-pedido"],
  },

  // ── Ao vivo ──
  {
    id: "aovivo-comandas",
    area: "pedidos",
    section: "Ao vivo",
    title: "Acompanhar as comandas abertas",
    summary: "Comandas abertas em tempo real, com os envios, a impressão e o alerta de comanda esquecida.",
    points: [
      "**Lista** mostra cada comanda (número, mesa, total, tempo aberta, último pedido e garçom). **Mesas** agrupa as comandas abertas por mesa. A escolha fica guardada neste aparelho.",
      "A busca (/) acha pelo número da comanda ou da mesa; Enter abre a comanda.",
      "Na comanda: os envios em ordem, com hora, garçom, mesa e itens, e a situação de cada impressão (Reenviar e Cancelar).",
      "**Alerta de comanda esquecida** (Regras → Ao vivo, desligado por padrão): marca a comanda sem pedido há mais minutos que o escolhido, e um filtro mostra só essas.",
      "**Em falta** (Alt+E) marca acompanhamentos que acabaram: o garçom vê apagado e não consegue lançar.",
    ],
    keywords: ["ao vivo", "comandas abertas", "comanda esquecida", "mesas", "acompanhar", "sem pedido", "parada"],
    link: AOVIVO,
    related: ["fechar-conta-pedidos", "cancelar-transferir-item", "regras-pedidos"],
  },
  {
    id: "cancelar-transferir-item",
    area: "pedidos",
    section: "Ao vivo",
    title: "Cancelar ou transferir um item da comanda",
    summary: "Tira unidades de um item já lançado (com motivo) ou passa para outra comanda aberta.",
    steps: [
      "Em **Ao vivo**, abra a comanda e toque no item.",
      "**Cancelar item**: escolha quantas unidades e o motivo (Saiu errado, Cliente desistiu, Demorou demais ou outro). Exige a permissão **Dar desconto e cortesia**.",
      "**Transferir**: escolha quantas unidades e o número da outra comanda, que precisa estar aberta. Exige a permissão **Fechar contas**.",
    ],
    points: [
      "O envio original não muda: a comanda mostra o que saiu, quem fez e quando. Na outra comanda, o item aparece com \"veio da\" e o número de origem.",
      "Com o **Aviso de item cancelado** ligado (Regras → Ao vivo, desligado por padrão), o setor recebe um papel avisando o cancelamento.",
      "Item transferido não imprime de novo.",
    ],
    keywords: ["cancelar item", "estornar", "tirar item", "transferir", "mudar de comanda", "passar para outra comanda", "saiu errado"],
    link: AOVIVO,
    related: ["aovivo-comandas", "cancelar-comanda"],
  },
  {
    id: "cancelar-comanda",
    area: "pedidos",
    section: "Ao vivo",
    title: "Cancelar uma comanda inteira",
    summary: "Fecha a comanda sem cobrança, com o motivo. Fica registrada em Contas.",
    steps: [
      "Em **Ao vivo**, abra a comanda e use **Cancelar comanda**.",
      "Escreva o motivo e confirme.",
    ],
    points: [
      "Exige a permissão **Dar desconto e cortesia**.",
      "A comanda cancelada não entra no faturamento; aparece nos cancelamentos do **Resumo do dia** e das Estatísticas.",
    ],
    keywords: ["cancelar comanda", "anular", "desistiu", "comanda errada", "zerar comanda"],
    link: AOVIVO,
    related: ["cancelar-transferir-item", "contas-do-dia"],
  },

  // ── Conta ──
  {
    id: "fechar-conta-pedidos",
    area: "pedidos",
    section: "Conta",
    title: "Fechar a conta de uma comanda",
    summary: "Junta comandas, aplica as regras, divide, registra os pagamentos e imprime a conta.",
    steps: [
      "Em **Ao vivo**, abra a comanda e use **Fechar conta**, ou aperte **F9** e digite o número (aceita **1001,1002** juntas e **m42** para a mesa 42 inteira).",
      "Para juntar outra comanda na mesma conta, digite o número no campo **Juntar comanda** (Alt+J).",
      "Confira as linhas. Entrada, combos automáticos, desconto por consumo e serviço entram sozinhos, pelas Regras; cada um pode ser desligado só nesta conta.",
      "Se preciso: **Pôr na conta** (Alt+A), **Montar combo** (Alt+M) ou **Desconto na conta toda** (Alt+O, com motivo). Desconto, cortesia ou cancelamento de uma linha: toque na linha.",
      "Para imprimir a conta antes de receber: **Imprimir conta** (Alt+P).",
      "Registre os pagamentos (forma e valor; em dinheiro, o recebido calcula o troco). Para dividir, escolha **Como dividir**.",
      "**Fechar conta** (Ctrl+Enter).",
    ],
    points: [
      "As formas de pagamento são as mesmas do Caixa.",
      "Exige a permissão **Fechar contas**; desconto, cortesia e cancelar item exigem **Dar desconto e cortesia**.",
    ],
    keywords: ["fechar conta", "conta", "pagamento", "dividir conta", "juntar comandas", "serviço", "desconto", "cortesia", "troco", "imprimir conta"],
    link: AOVIVO,
    related: ["contas-do-dia", "regras-pedidos", "aovivo-comandas"],
  },
  {
    id: "contas-do-dia",
    area: "pedidos",
    section: "Conta",
    title: "Ver as contas do dia e reabrir uma conta",
    summary: "Contas fechadas por dia de trabalho, com o resumo do dia, e o jeito de desfazer um fechamento.",
    steps: [
      "Em **Pedidos → Contas**, escolha o dia (← → trocam o dia). O dia de trabalho vira às 6h.",
      "O **Resumo do dia** mostra o total, as formas de pagamento, os itens mais pedidos, descontos e cortesias (com motivo e quem deu) e os cancelamentos.",
      "Para achar uma conta, use a busca (/): comanda, mesa ou quem fechou.",
      "Para desfazer um fechamento, abra a conta e use **Reabrir**: as comandas voltam para Ao vivo.",
    ],
    warning: "Cada conta só pode ser reaberta uma vez, e só no mesmo dia de trabalho do fechamento.",
    keywords: ["contas", "contas do dia", "reabrir", "desfazer fechamento", "resumo do dia", "fechamento"],
    link: CONTAS,
    related: ["fechar-conta-pedidos", "estatisticas-pedidos"],
  },

  // ── Configuração ──
  {
    id: "cardapio-de-vendas",
    area: "pedidos",
    section: "Configuração",
    title: "Preparar o cardápio de vendas (códigos e preços)",
    summary: "O que o garçom lança: código, preço de venda, setor de impressão e combos. Não muda o cardápio que o cliente vê.",
    steps: [
      "Em **Pedidos → Cardápio de vendas**, use **Pôr nos pedidos** para trazer os itens do Cardápio.",
      "Confira o código, o preço e o setor de cada item. Enter salva o item; Esc desfaz.",
      "Nos combos, marque **Juntar sozinho no fechamento** para o combo se formar sozinho na conta quando os itens aparecem juntos.",
      "Use **Salvar tudo** (Ctrl+S) no fim.",
    ],
    points: ["Item sem código, ou com algum problema, não aparece para lançar.", "Exige a permissão **Editar o cardápio de vendas**."],
    keywords: ["cardápio de vendas", "código", "preço", "combo", "setor", "impressora", "pôr nos pedidos"],
    link: VENDAS,
    related: ["regras-pedidos", "impressao-pedidos"],
  },
  {
    id: "regras-pedidos",
    area: "pedidos",
    section: "Configuração",
    title: "Ajustar as regras do fechamento e do Ao vivo",
    summary: "Entrada, serviço, desconto por consumo, modelos de desconto, alertas e impressão da conta.",
    points: [
      "Fica em **Pedidos → Regras** e também em **Configurações → Pedidos**: é a mesma configuração.",
      "**Entrada** e **Desconto por consumo (na entrada)**: cobrar entrada em toda comanda e descontar quando o consumo passa do valor de cada dia.",
      "**Taxa de serviço** e **Combos automáticos**: valem para toda conta, e podem ser desligados numa conta só.",
      "**Modelos de desconto**: descontos prontos (com motivo e itens), escolhidos numa lista com busca e filtro de categoria.",
      "**Ao vivo**: **Aviso de item cancelado** e **Alerta de comanda esquecida** (com os minutos), os dois desligados por padrão.",
      "Com Pedidos em manutenção, a aba em Configurações pede a mesma senha.",
      "Exige a permissão **Editar o cardápio de vendas**.",
    ],
    keywords: ["regras", "entrada", "serviço", "10%", "consumo", "modelo de desconto", "alerta", "comanda esquecida", "aviso de cancelamento"],
    link: REGRAS,
    related: ["fechar-conta-pedidos", "aovivo-comandas"],
  },
  {
    id: "impressao-pedidos",
    area: "pedidos",
    section: "Configuração",
    title: "Impressão das comandas (programa e fila)",
    summary: "O programa no computador do pub imprime cada envio no setor certo; a fila mostra o que saiu.",
    points: [
      "Em **Pedidos → Impressão**, **Baixar o programa** traz o programa de impressão para o computador do pub. Ele entra com a conta que tem a permissão **Imprimir as comandas**.",
      "Em **Setores**, cada setor (cozinha, bar…) aponta para uma impressora.",
      "A fila mostra cada impressão: esperando, saiu ou erro. **Reenviar** cria uma cópia marcada como REENVIO.",
      "A situação da impressão aparece no topo de Pedidos (Alt+I).",
    ],
    keywords: ["impressão", "impressora", "programa", "fila", "reenviar", "setor", "não imprimiu"],
    link: IMPRESSAO,
    related: ["lancar-pedido", "cardapio-de-vendas"],
  },
  {
    id: "atalhos-pedidos",
    area: "pedidos",
    section: "Configuração",
    title: "Usar e trocar os atalhos de teclado",
    summary: "Tudo em Pedidos e no Lançar funciona pelo teclado; os atalhos podem ser trocados.",
    points: [
      "**?** mostra os atalhos da tela aberta.",
      "Na mesma janela, cada atalho pode ser trocado; a troca fica guardada neste aparelho e pode voltar ao padrão.",
      "Principais: Ctrl+Enter envia o pedido ou fecha a conta; F9 fecha a conta de uma comanda pelo número; / vai para a busca.",
    ],
    keywords: ["atalhos", "teclado", "tecla", "shortcut", "f9"],
    link: AOVIVO,
    related: ["lancar-pedido", "fechar-conta-pedidos"],
  },
];
