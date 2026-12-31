/**
 * Papéis de teste do programa:
 * - "Imprimir teste" (lista de impressoras) e teste enviado pelo site: uma
 *   curiosidade sobre a cidade ou o jogo Carcassonne, só para ver se a
 *   impressora está funcionando.
 * - Teste dentro da edição da impressora: uma comanda de exemplo com os
 *   ajustes da tela, para avaliar como o papel sai.
 */
import { plainText, ticketLayout, wrap, type PrintJob, type TicketLine } from "../../../src/pedidos/printJobs";
import { areaFor, type PrinterConfig } from "./settings";

export const CURIOSITIES: string[] = [
  // A cidade
  "A Cité de Carcassonne tem cerca de 3 km de muralhas duplas e 52 torres.",
  "Desde 1997 a Cité de Carcassonne é Patrimônio Mundial da UNESCO.",
  "A Cité de Carcassonne é uma das maiores cidades fortificadas medievais que ainda existem na Europa.",
  "A muralha de dentro começou com os romanos; a de fora foi erguida no século XIII, pelos reis da França.",
  "O morro de Carcassonne já era habitado muito antes dos romanos: há sinais de povoado desde o século VI antes de Cristo.",
  "No século V os visigodos tomaram a cidade. Depois vieram os sarracenos e, em 759, os francos.",
  "Diz a lenda que, num cerco de Carlos Magno, Dama Carcas jogou por cima da muralha um porco alimentado com o último trigo da cidade, para fingir que sobrava comida. O inimigo desistiu e os sinos tocaram: \"Carcas sonne\", Carcas toca.",
  "Em 1209, na cruzada contra os cátaros, a cidade se rendeu depois de cerca de duas semanas de cerco: era verão e os poços secaram.",
  "Raimond-Roger Trencavel, visconde de Carcassonne, foi preso quando saiu para negociar a rendição em 1209 e morreu na prisão meses depois.",
  "Depois do cerco de 1209, Carcassonne ficou com Simon de Montfort, o chefe da cruzada contra os cátaros.",
  "Em 1849 o governo francês decidiu demolir as muralhas. Moradores e historiadores protestaram, e a demolição foi cancelada.",
  "A restauração da Cité começou em 1853 com o arquiteto Eugène Viollet-le-Duc e só terminou décadas depois da morte dele.",
  "Os telhados pontudos de ardósia das torres, da restauração do século XIX, são polêmicos: no sul da França os telhados antigos eram de telha e mais baixos.",
  "Dentro da Cité há um castelo com fosso e muralhas próprias: o Château Comtal, construído no século XII.",
  "A Basílica de Saint-Nazaire, dentro das muralhas, mistura os estilos românico e gótico e tem vitrais dos séculos XIII e XIV.",
  "A Cité tem duas portas principais: a Porta Narbonnaise, a leste, e a Porta d'Aude, a oeste.",
  "A cidade baixa de Carcassonne, a Bastide Saint-Louis, foi fundada em 1260, do outro lado do rio Aude.",
  "Com o Tratado dos Pireneus, em 1659, a fronteira com a Espanha ficou longe e Carcassonne perdeu a importância militar.",
  "Todo 14 de julho, dia nacional da França, a Cité de Carcassonne ganha uma das maiores queimas de fogos do país.",
  "Cenas do filme Robin Hood: O Príncipe dos Ladrões, de 1991, foram gravadas na Cité de Carcassonne.",
  "O Canal du Midi, que liga Toulouse ao Mediterrâneo, passa por Carcassonne e também é Patrimônio Mundial da UNESCO.",
  "Carcassonne disputa com Castelnaudary e Toulouse a fama de terra do cassoulet, o cozido de feijão branco com carnes.",
  // O jogo
  "O jogo Carcassonne foi criado pelo alemão Klaus-Jürgen Wrede e lançado em 2000 pela editora Hans im Glück.",
  "Em 2001, Carcassonne ganhou o Spiel des Jahres, o prêmio mais importante de jogos de tabuleiro da Alemanha.",
  "Klaus-Jürgen Wrede teve a ideia do jogo depois de visitar a cidade de Carcassonne, numa viagem pelo sul da França.",
  "A palavra meeple, o bonequinho dos jogos de tabuleiro, surgiu em 2000 numa partida de Carcassonne: junção de \"my\" com \"people\".",
  "O Carcassonne básico tem 72 peças, contando a peça inicial, que tem o verso diferente das outras.",
  "No Carcassonne básico, cada jogador recebe 8 meeples: 7 vão para o tabuleiro e 1 marca os pontos.",
  "No Carcassonne, uma cidade completa vale 2 pontos por peça e mais 2 por escudo; incompleta no fim do jogo, vale só 1 por peça e por escudo.",
  "No Carcassonne, os fazendeiros (meeples deitados no campo) só marcam pontos no fim: 3 para cada cidade completa vizinha do campo.",
  "No Carcassonne, um mosteiro cercado pelas 8 peças em volta vale 9 pontos.",
  "As primeiras expansões do Carcassonne foram Inns & Cathedrals, de 2002, e Traders & Builders, de 2003.",
];

export const pickCuriosity = (random: () => number = Math.random) => CURIOSITIES[Math.min(CURIOSITIES.length - 1, Math.floor(random() * CURIOSITIES.length))];

const timeSP = (value: number) =>
  new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** O papel da curiosidade: título (setor ou impressora), de onde veio, a curiosidade e o fim. */
export function curiosityLayout(o: { title: string; subtitle: string; text: string; cols: number; now: number; feed: number; topFeed?: number }): TicketLine[] {
  const lines: TicketLine[] = o.topFeed ? [{ kind: "feed", lines: o.topFeed }] : [];
  const add = (t: string, opts: { align?: "center"; bold?: boolean; big?: boolean } = {}) => lines.push({ kind: "text", text: plainText(t), ...opts });
  for (const l of wrap(o.title.toUpperCase(), Math.floor(o.cols / 2))) add(l, { align: "center", big: true, bold: true });
  for (const l of wrap(o.subtitle, o.cols)) add(l, { align: "center" });
  lines.push({ kind: "rule" });
  add("VOCE SABIA?", { bold: true });
  for (const l of wrap(plainText(o.text), o.cols)) add(l);
  lines.push({ kind: "rule" });
  for (const l of wrap(`Carcassonne Pub  ${timeSP(o.now)}`, o.cols)) add(l, { align: "center" });
  if (o.feed > 0) lines.push({ kind: "feed", lines: o.feed });
  return lines;
}

/** Mesmo pedido, mesma curiosidade (a prévia na tela bate com o papel). */
export const curiosityFor = (id: string) => CURIOSITIES[[...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % CURIOSITIES.length];

/**
 * O papel de um pedido nesta impressora, com os ajustes dela. Teste enviado
 * pelo site sai como curiosidade (só confere se a impressora funciona).
 */
export function jobLines(job: PrintJob, printer: PrinterConfig | null, now = Date.now()): TicketLine[] {
  const cols = printer ? areaFor(printer).width : 48;
  if (job.kind === "teste" && !job.bill)
    return curiosityLayout({
      title: job.sector,
      subtitle: `Teste enviado pelo site${job.createdByName ? ` por ${job.createdByName}` : ""}`,
      text: curiosityFor(job.id),
      cols,
      now: job.createdAt ?? now,
      feed: printer?.style.feed ?? 3,
      topFeed: printer?.style.topFeed,
    });
  return ticketLayout(job, cols, now, printer?.style);
}

/** Conta de exemplo para a prévia e o teste dos ajustes (sai marcada TESTE). */
export function sampleBill(now: number): PrintJob {
  return {
    ...sampleJob("Caixa", now),
    items: [],
    bill: [
      { left: "2x Chopp Pilsen 500ml", right: "36,00" },
      { left: "1x Pizza 1/2 Calabresa + 1/2 Frango Cremoso (Grande)", right: "89,90" },
      { left: "> Borda de catupiry", right: "12,00", sub: true },
      { left: "1x Suco de Laranja", right: "14,00" },
      { rule: true },
      { left: "Subtotal", right: "151,90" },
      { left: "Serviço 10%", right: "15,19" },
      { left: "TOTAL", right: "R$ 167,09", bold: true },
    ],
  };
}

/** Comanda de exemplo para o teste dos ajustes (sai marcada TESTE: a cozinha não prepara). */
export function sampleJob(sector: string, now: number): PrintJob {
  return {
    id: "teste-ajustes",
    kind: "teste",
    sector,
    comanda: "1001",
    table: "5",
    waiter: "Ana",
    items: [
      { qty: 1, name: "OBS: mesa com criança", obs: true },
      { qty: 2, name: "Chopp Pilsen 500ml" },
      { qty: 1, name: "Pizza 1/2 Calabresa + 1/2 Frango Cremoso (Grande)", notes: "Borda de catupiry · sem cebola" },
      { qty: 1, name: "Hambúrguer artesanal", notes: "Batata frita · Bacon extra · carne mal passada" },
      { qty: 1, name: "Suco de Laranja", notes: "Combo Carcapromo" },
    ],
    status: "imprimindo",
    createdAt: now,
    createdBy: "",
    attempts: 0,
  };
}
