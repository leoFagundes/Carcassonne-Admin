/**
 * Fila de impressão das comandas (coleção printJobs). Compartilhado entre o
 * site (cria os pedidos de impressão) e o programa de impressão do pub
 * (print-agent/, que lê, imprime e marca como impresso).
 *
 * Sem imports com "@/": o print-agent junta este arquivo no programa dele.
 *
 * Andamento de um pedido de impressão:
 *   pendente → imprimindo → impresso
 *                        ↘ erro → (nova tentativa) → imprimindo → …
 */

export const PRINT_JOBS_COLLECTION = "printJobs";

/** Setores que já existem no pub (cada impressora atende um ou mais). */
export const DEFAULT_SECTORS = ["Bar", "Cozinha"] as const;

/** "cancelado": alguém cancelou no site antes de sair (não imprime mais). */
export type PrintJobStatus = "pendente" | "imprimindo" | "impresso" | "erro" | "cancelado";
export type PrintJobKind = "teste" | "comanda";

/** `obs`: observação ("OBS: …"), sai sem a quantidade na frente. */
export type PrintJobItem = { qty: number; name: string; notes?: string; obs?: boolean };

/**
 * Linha da conta impressa (fechar conta): texto à esquerda e valor à direita.
 * `sub`: detalhe abaixo da linha (recuado). O site monta; o programa só desenha.
 */
export type BillPrintRow = { left: string; right?: string; bold?: boolean; sub?: boolean } | { rule: true };
export const MAX_BILL_ROWS = 200;

export type PrintJob = {
  id: string;
  kind: PrintJobKind;
  /** Setor de destino ("Bar", "Cozinha"…): o programa escolhe a impressora por ele. */
  sector: string;
  comanda?: string;
  table?: string;
  waiter?: string;
  items: PrintJobItem[];
  notes?: string;
  status: PrintJobStatus;
  /** Quando foi pedido (ms). Null enquanto o servidor ainda não gravou. */
  createdAt: number | null;
  createdBy: string;
  createdByName?: string;
  attempts: number;
  error?: string;
  /** Qual computador pegou para imprimir, e quando (ms). */
  agent?: string;
  claimedAt?: number;
  printedAt?: number;
  /** Nome da impressora que imprimiu. */
  printer?: string;
  /** Pedido lançado (comandaPedidos) que gerou esta impressão. */
  orderId?: string;
  /** Reenvio: id do pedido original (a comanda sai marcada como REENVIO). */
  resentFrom?: string;
  /** Papel da mesa (Lançar → mesa, "um papel por setor"): MESA em cima e as comandas embaixo. Programa v0.5.3 em diante. */
  round?: boolean;
  /** Aviso escrito no site (Ao vivo → Aviso): o texto vem nos itens, como observação, e sai em letra grande. */
  notice?: boolean;
  /** Conta para o cliente (fechar conta): sai no lugar dos itens. Programa v0.3.0 em diante. */
  bill?: BillPrintRow[];
  contaId?: string;
  /** Quem cancelou no site, e quando (ms). */
  canceledByName?: string;
  canceledAt?: number;
};

export const MAX_JOB_ITEMS = 60;
const MAX_TEXT = 120;

const text = (v: unknown, max = MAX_TEXT) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const ms = (v: unknown): number | null => {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  // Timestamp do Firestore (tem toMillis)
  if (v && typeof v === "object" && typeof (v as { toMillis?: unknown }).toMillis === "function") return (v as { toMillis: () => number }).toMillis();
  return null;
};
const STATUSES: PrintJobStatus[] = ["pendente", "imprimindo", "impresso", "erro", "cancelado"];

/** Pode cancelar no site? Só o que ainda não saiu (e não está saindo agora). */
export const canCancelJob = (job: PrintJob) => job.status === "pendente" || job.status === "erro";

/** Documento lido do banco → PrintJob (campos estranhos viram padrão seguro). */
export function sanitizePrintJob(id: string, raw: unknown): PrintJob {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const items = Array.isArray(r.items)
    ? r.items
        .slice(0, MAX_JOB_ITEMS)
        .map((it) => {
          const o = (it && typeof it === "object" ? it : {}) as Record<string, unknown>;
          const qty = typeof o.qty === "number" && Number.isFinite(o.qty) && o.qty > 0 ? Math.round(o.qty) : 1;
          const notes = text(o.notes);
          return { qty, name: text(o.name) || "Item", ...(notes ? { notes } : {}), ...(o.obs === true ? { obs: true } : {}) };
        })
    : [];
  const bill = Array.isArray(r.bill)
    ? r.bill.slice(0, MAX_BILL_ROWS).map((row): BillPrintRow => {
        const o = (row && typeof row === "object" ? row : {}) as Record<string, unknown>;
        if (o.rule === true) return { rule: true };
        const right = text(o.right, 40);
        return { left: text(o.left), ...(right ? { right } : {}), ...(o.bold === true ? { bold: true } : {}), ...(o.sub === true ? { sub: true } : {}) };
      })
    : null;
  const opt = (key: string) => (text(r[key]) ? { [key]: text(r[key]) } : {});
  const optMs = (key: string) => (ms(r[key]) !== null ? { [key]: ms(r[key]) as number } : {});
  return {
    id,
    kind: r.kind === "comanda" ? "comanda" : "teste",
    sector: text(r.sector, 40) || "Sem setor",
    items,
    status: STATUSES.includes(r.status as PrintJobStatus) ? (r.status as PrintJobStatus) : "pendente",
    createdAt: ms(r.createdAt),
    createdBy: text(r.createdBy, 128),
    attempts: typeof r.attempts === "number" && r.attempts >= 0 ? Math.floor(r.attempts) : 0,
    ...opt("comanda"),
    ...opt("table"),
    ...opt("waiter"),
    ...opt("notes"),
    ...opt("createdByName"),
    ...opt("error"),
    ...opt("agent"),
    ...opt("printer"),
    ...opt("resentFrom"),
    ...(r.round === true ? { round: true } : {}),
    ...(r.notice === true ? { notice: true } : {}),
    ...opt("orderId"),
    ...opt("contaId"),
    ...(bill ? { bill } : {}),
    ...opt("canceledByName"),
    ...optMs("canceledAt"),
    ...optMs("claimedAt"),
    ...optMs("printedAt"),
  };
}

/** Comanda de exemplo (Admin → Pedidos → Enviar comanda de teste). */
export function testJobItems(sector: string): PrintJobItem[] {
  return sector.toLowerCase().includes("cozinha")
    ? [
        { qty: 1, name: "Batata frita com cheddar e bacon", notes: "sem bacon" },
        { qty: 2, name: "Pastel de queijo" },
      ]
    : [
        { qty: 2, name: "Chopp Pilsen 500ml" },
        { qty: 1, name: "Caipirinha de limão", notes: "pouco açúcar" },
      ];
}

// ── Nova tentativa e pedido "preso" ──

/** Depois de quanto tempo um "imprimindo" sem resposta volta para a fila (o programa pode ter fechado no meio). */
export const STALE_CLAIM_MS = 2 * 60_000;

/** Espera antes da próxima tentativa: 15 s, 30 s, 1 min, 2 min… até 5 min. */
export function retryDelayMs(attempts: number): number {
  return Math.min(15_000 * 2 ** Math.max(0, attempts - 1), 5 * 60_000);
}

/**
 * Pedido mais velho que isso não sai sozinho (o computador ficou desligado e,
 * ao ligar, imprimiria a fila antiga inteira). Dá para imprimir de novo à mão.
 */
export const JOB_MAX_AGE_MS = 6 * 3_600_000;

/**
 * Regras → "Pedido esperando impressora": por quanto tempo ele ainda sai
 * sozinho (horas; null = sem limite). Fica em pedidosConfig/fechamento
 * (printQueueHours), lido pelo site e pelo programa (desde a 0.6.0).
 */
export const PRINT_QUEUE_HOURS: readonly (number | null)[] = [1, 3, 6, 12, 24, null];
export const DEFAULT_PRINT_QUEUE_HOURS = 6;

export function printQueueHoursOf(rules: unknown): number | null {
  const v = rules && typeof rules === "object" ? (rules as Record<string, unknown>).printQueueHours : undefined;
  if (v === null) return null;
  return typeof v === "number" && PRINT_QUEUE_HOURS.includes(v) ? v : DEFAULT_PRINT_QUEUE_HOURS;
}

export const queueMaxAgeMs = (hours: number | null): number | null => (hours === null ? null : hours * 3_600_000);

/** Pedido mais velho que o prazo (maxAgeMs; null = sem limite) não sai sozinho. */
export const isJobExpired = (job: PrintJob, now: number, maxAgeMs: number | null = JOB_MAX_AGE_MS) =>
  maxAgeMs !== null && job.createdAt !== null && now - job.createdAt > maxAgeMs;

/**
 * O programa deve tentar imprimir este pedido agora?
 * `lastTry`: quando ESTE programa tentou pela última vez (ms), para o "erro".
 */
export function shouldPrintNow(job: PrintJob, now: number, lastTry?: number, maxAgeMs: number | null = JOB_MAX_AGE_MS): boolean {
  if (job.status === "impresso" || job.status === "cancelado" || isJobExpired(job, now, maxAgeMs)) return false;
  if (job.status === "pendente") return true;
  if (job.status === "imprimindo") return !job.claimedAt || now - job.claimedAt > STALE_CLAIM_MS;
  if (job.status === "erro") return lastTry === undefined || now - lastTry >= retryDelayMs(job.attempts);
  return false;
}

/** Os pedidos que o programa deve imprimir agora, do mais antigo para o mais novo. */
export function jobsToPrint(jobs: PrintJob[], now: number, lastTry: Record<string, number> = {}, maxAgeMs: number | null = JOB_MAX_AGE_MS): PrintJob[] {
  return jobs
    .filter((job) => shouldPrintNow(job, now, lastTry[job.id], maxAgeMs))
    .sort((a, b) => (a.createdAt ?? now) - (b.createdAt ?? now) || a.id.localeCompare(b.id));
}

// ── Desenho da comanda ──

/**
 * Tamanhos de letra (programa v0.7.0), do menor para o maior. "alta" só cresce
 * para cima (cabe o mesmo texto por linha); "media" usa a letra menor da
 * impressora dobrada, 1,5x a normal; "grande" é o dobro nos dois sentidos.
 */
export const TEXT_SIZES = ["normal", "alta", "media", "mediaAlta", "grande"] as const;
export type TextSize = (typeof TEXT_SIZES)[number];
/** Quantas vezes mais larga que a letra normal. */
const SIZE_WIDTH: Record<TextSize, number> = { normal: 1, alta: 1, media: 1.5, mediaAlta: 1.5, grande: 2 };
/** Letras que cabem por linha nesse tamanho (`cols`: letras na letra normal). */
export const sizeCols = (cols: number, size: TextSize) => Math.floor(cols / SIZE_WIDTH[size]);

export type TicketLine =
  | { kind: "text"; text: string; align?: "left" | "center"; bold?: boolean; /** Letra grande (o único tamanho até a 0.6.2). */ big?: boolean; size?: TextSize }
  | { kind: "rule" }
  | { kind: "feed"; lines: number };

/** O tamanho da linha (papel guardado antes da 0.7.0 só tem `big`). */
export const lineSize = (l: { big?: boolean; size?: TextSize }): TextSize => l.size ?? (l.big ? "grande" : "normal");
const sized = (size: TextSize): { big?: boolean; size?: TextSize } => (size === "normal" ? {} : size === "grande" ? { big: true } : { size });

/** Símbolos que a impressora não tem, escritos com letras simples ("½" → "1/2", "·" → "-"). */
export const paperText = (s: string) => s.replace(/½/g, "1/2").replace(/·/g, "-");

/** Tira os acentos ("Garçom" → "Garcom"); o que não for letra simples vira "?". */
export const plainText = (s: string) =>
  paperText(s)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[ªº°]/g, "o")
    .replace(/[^\x20-\x7e\n]/g, "?");

/** Quebra um texto em linhas de até `cols` letras, sem cortar palavra quando dá. */
export function wrap(value: string, cols: number, indent = ""): string[] {
  const out: string[] = [];
  let line = "";
  for (const word of value.split(/\s+/).filter(Boolean)) {
    const prefix = out.length ? indent : "";
    const candidate = line ? `${line} ${word}` : `${prefix}${word}`;
    if (candidate.length <= cols) {
      line = candidate;
      continue;
    }
    if (line) out.push(line);
    let rest = `${out.length ? indent : ""}${word}`;
    while (rest.length > cols) {
      out.push(rest.slice(0, cols));
      rest = indent + rest.slice(cols);
    }
    line = rest;
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

const timeSP = (value: number) =>
  new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// ── Ajustes do papel (cada impressora no programa, v0.5.0) ──

export type TicketStyle = {
  /** Itens e "OBS:". */
  itemSize: TextSize;
  /** Observações dos itens ("> sem cebola") e a observação do pedido. */
  noteSize: TextSize;
  /** A linha principal: MESA (ou COMANDA, sem mesa). */
  topSize: TextSize;
  /** Comanda, garçom, data e horário. */
  infoSize: TextSize;
  /** Setor, no alto. */
  sectorSize: TextSize;
  /** Conta do cliente: itens e totais. */
  billSize: TextSize;
  /** Linhas em branco entre um item e outro (0 a 2). */
  itemGap: number;
  /** Linhas em branco em cima, antes do setor (0 a 10). */
  topFeed: number;
  /** Linhas em branco no fim, antes do corte (0 a 10). */
  feed: number;
  showTable: boolean;
  showWaiter: boolean;
  showTime: boolean;
  /** O código "#abc123" no fim (acha o papel no histórico). */
  showCode: boolean;
  /**
   * Margem em letras (da letra normal) de cada lado, v0.6.2. Sem margem o texto
   * encosta na borda, e em impressora com a cabeça deslocada chega a cortar.
   */
  marginLeft: number;
  marginRight: number;
};

/** O papel como sempre saiu (impressora sem ajustes). */
export const DEFAULT_TICKET_STYLE: TicketStyle = {
  itemSize: "normal",
  noteSize: "normal",
  topSize: "grande",
  infoSize: "normal",
  sectorSize: "grande",
  billSize: "normal",
  itemGap: 0,
  topFeed: 0,
  feed: 3,
  showTable: true,
  showWaiter: true,
  showTime: true,
  showCode: true,
  marginLeft: 3,
  marginRight: 3,
};
export const MAX_ITEM_GAP = 2;
export const MAX_FEED = 10;
export const MAX_MARGIN = 8;
/** Menor largura de texto aceita, por mais margem que se escolha. */
export const MIN_PRINT_COLS = 24;

/** Onde o texto cabe: `left` letras de margem e `width` letras de texto por linha. */
export type PaperArea = { left: number; width: number };

/** A área de texto de um papel com `cols` letras por linha, tirando as margens. */
export function paperArea(cols: number, style: Pick<TicketStyle, "marginLeft" | "marginRight"> = DEFAULT_TICKET_STYLE): PaperArea {
  const room = Math.max(0, cols - MIN_PRINT_COLS);
  const left = Math.min(style.marginLeft, room);
  const right = Math.min(style.marginRight, room - left);
  return { left, width: cols - left - right };
}

export function sanitizeTicketStyle(raw: unknown): TicketStyle {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.round(v))) : fallback);
  const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  const size = (v: unknown, fallback: TextSize) => (TEXT_SIZES.includes(v as TextSize) ? (v as TextSize) : fallback);
  const d = DEFAULT_TICKET_STYLE;
  return {
    // Até a 0.6.2 eram duas caixinhas (bigItems e bigSector): o que estava salvo continua valendo
    itemSize: size(r.itemSize, r.bigItems === true ? "grande" : d.itemSize),
    noteSize: size(r.noteSize, d.noteSize),
    topSize: size(r.topSize, d.topSize),
    infoSize: size(r.infoSize, d.infoSize),
    sectorSize: size(r.sectorSize, r.bigSector === false ? "normal" : d.sectorSize),
    billSize: size(r.billSize, d.billSize),
    itemGap: num(r.itemGap, MAX_ITEM_GAP, d.itemGap),
    topFeed: num(r.topFeed, MAX_FEED, d.topFeed),
    feed: num(r.feed, MAX_FEED, d.feed),
    showTable: flag(r.showTable, d.showTable),
    showWaiter: flag(r.showWaiter, d.showWaiter),
    showTime: flag(r.showTime, d.showTime),
    showCode: flag(r.showCode, d.showCode),
    marginLeft: num(r.marginLeft, MAX_MARGIN, d.marginLeft),
    marginRight: num(r.marginRight, MAX_MARGIN, d.marginRight),
  };
}

/** Observações do item chegam juntas por " · " (acompanhamento · extras · observação). */
export const noteParts = (notes: string) =>
  notes
    .split("·")
    .map((s) => s.trim())
    .filter(Boolean);

type TextOpts = Omit<Extract<TicketLine, { kind: "text" }>, "kind" | "text">;

/** O fim do papel: código (ou só o aviso de nova tentativa) e as linhas antes do corte. */
function ticketEnd(job: PrintJob, style: TicketStyle, add: (t: string, o?: TextOpts) => void, lines: TicketLine[]) {
  lines.push({ kind: "rule" });
  const retry = job.attempts > 1 ? `(tentativa ${job.attempts})` : "";
  const end = style.showCode ? `#${job.id.slice(0, 6)}${retry ? `  ${retry}` : ""}` : retry;
  if (end) add(end, { align: "center" });
  if (style.feed > 0) lines.push({ kind: "feed", lines: style.feed });
}

/**
 * As linhas da comanda impressa. `cols`: letras por linha na letra normal
 * (58 mm = 32, 80 mm = 48); as letras maiores ocupam mais (sizeCols).
 * A mesa sai em destaque (é para onde vai) e a comanda embaixo, junto do
 * garçom; sem mesa, o destaque é da comanda.
 */
export function ticketLayout(job: PrintJob, cols: number, now = Date.now(), style: TicketStyle = DEFAULT_TICKET_STYLE): TicketLine[] {
  const lines: TicketLine[] = [];
  // A comanda sai sem acentos (todas as impressoras entendem, sem configurar nada)
  const add = (t: string, opts: TextOpts = {}) => lines.push({ kind: "text", text: plainText(t), ...opts });

  if (job.bill) return billLayout(job, job.bill, cols, now, style);
  if (style.topFeed > 0) lines.push({ kind: "feed", lines: style.topFeed });
  for (const l of wrap(job.sector.toUpperCase(), sizeCols(cols, style.sectorSize))) add(l, { align: "center", bold: true, ...sized(style.sectorSize) });
  if (job.kind === "teste") add("*** TESTE ***", { align: "center", bold: true });
  if (job.resentFrom) add("*** REENVIO ***", { align: "center", bold: true });
  lines.push({ kind: "rule" });

  const topCols = sizeCols(cols, style.topSize);
  const topOpts: TextOpts = { bold: true, ...sized(style.topSize) };
  const infoCols = sizeCols(cols, style.infoSize);
  const infoOpts = sized(style.infoSize);
  // Papel da mesa inteira: as comandas embaixo, quebrando a linha
  const round = job.round === true && !!job.table;
  const byTable = round || (style.showTable && !!job.table);
  if (byTable) add(`MESA ${job.table}`.slice(0, topCols), topOpts);
  else if (job.comanda) add(`COMANDA ${job.comanda}`.slice(0, topCols), topOpts);
  if (round && job.comanda) for (const l of wrap(`Comandas ${job.comanda}`, infoCols)) add(l, { bold: true, ...infoOpts });
  const who = [byTable && !round && job.comanda ? `Comanda ${job.comanda}` : "", style.showWaiter && job.waiter ? `Garçom: ${job.waiter}` : ""].filter(Boolean).join("  ");
  if (who) for (const l of wrap(who, infoCols)) add(l, infoOpts);
  if (style.showTime) for (const l of wrap(timeSP(job.createdAt ?? now), infoCols)) add(l, infoOpts);
  lines.push({ kind: "rule" });

  const itemSize = job.notice === true ? "grande" : style.itemSize;
  const itemCols = sizeCols(cols, itemSize);
  const itemOpts: TextOpts = { bold: true, ...sized(itemSize) };
  const noteCols = sizeCols(cols, style.noteSize);
  const noteOpts = sized(style.noteSize);
  job.items.forEach((item, i) => {
    if (i > 0 && style.itemGap > 0) lines.push({ kind: "feed", lines: style.itemGap });
    if (item.obs) {
      for (const l of wrap(item.name, itemCols)) add(l, itemOpts);
      return;
    }
    const head = `${item.qty}x `;
    wrap(item.name, itemCols - head.length).forEach((l, j) => add(j === 0 ? head + l : " ".repeat(head.length) + l, itemOpts));
    // Cada observação numa linha: "  > Batata frita", a continuação alinhada depois do ">"
    for (const part of noteParts(item.notes ?? "")) for (const l of wrap(`> ${part}`, noteCols - 2, "  ")) add(`  ${l}`, noteOpts);
  });
  if (!job.items.length) add("(sem itens)");

  if (job.notes) {
    lines.push({ kind: "rule" });
    for (const l of wrap(`Obs: ${job.notes}`, noteCols)) add(l, noteOpts);
  }
  ticketEnd(job, style, add, lines);
  return lines;
}

/** A conta do cliente: cabeçalho, linhas com o valor à direita e o total. Dos ajustes: a letra da conta, o espaço em cima e embaixo e o código. */
function billLayout(job: PrintJob, rows: BillPrintRow[], paperCols: number, now: number, style: TicketStyle): TicketLine[] {
  const cols = sizeCols(paperCols, style.billSize);
  const size = sized(style.billSize);
  const lines: TicketLine[] = [];
  const add = (t: string, opts: TextOpts = {}) => lines.push({ kind: "text", text: plainText(t), ...opts });

  if (style.topFeed > 0) lines.push({ kind: "feed", lines: style.topFeed });
  add("CONTA", { align: "center", big: true, bold: true });
  add("Carcassonne Pub", { align: "center" });
  if (job.kind === "teste") add("*** TESTE ***", { align: "center", bold: true });
  lines.push({ kind: "rule" });
  if (job.comanda) for (const l of wrap(`${job.comanda.includes(",") ? "Comandas" : "Comanda"} ${job.comanda}`, cols)) add(l, { bold: true, ...size });
  for (const l of wrap([job.table ? `Mesa ${job.table}` : "", timeSP(job.createdAt ?? now)].filter(Boolean).join("  "), cols)) add(l, size);
  lines.push({ kind: "rule" });

  for (const row of rows) {
    if ("rule" in row) {
      lines.push({ kind: "rule" });
      continue;
    }
    // Detalhe recuado em 1 letra (58 mm tem só 32 por linha); "> parte do combo" continua alinhada depois do ">"
    const indent = row.sub ? " " : "";
    const left = plainText(row.left);
    const right = plainText(row.right ?? "");
    const opts: TextOpts = { ...(row.bold ? { bold: true } : {}), ...size };
    const parts = wrap(left, cols - indent.length, row.sub && left.startsWith("> ") ? "  " : "").map((p) => indent + p);
    const last = parts.pop() ?? "";
    for (const p of parts) add(p, opts);
    if (!right) add(last, opts);
    else if (last.length + 1 + right.length <= cols) add(last.padEnd(cols - right.length) + right, opts);
    else {
      // O valor não cabe ao lado: vai sozinho na linha de baixo, à direita
      add(last, opts);
      add(right.padStart(cols), opts);
    }
  }

  ticketEnd(job, style, add, lines);
  return lines;
}

/** A comanda como texto puro (prévia na tela e testes). `cols`: largura do texto; `left`: margem esquerda. */
export function ticketText(lines: TicketLine[], cols: number, left = 0): string {
  const margin = " ".repeat(left);
  return lines
    .map((l) => {
      if (l.kind === "feed") return Array(Math.max(1, l.lines)).fill("").join("\n");
      return margin + lineText(l, cols);
    })
    .join("\n");
}

function lineText(l: TicketLine, cols: number): string {
  if (l.kind === "rule") return "-".repeat(cols);
  if (l.kind === "feed") return "";
  const width = sizeCols(cols, lineSize(l));
  const t = l.align === "center" ? " ".repeat(Math.max(0, Math.floor((width - l.text.length) / 2))) + l.text : l.text;
  return l.big ? t.split("").join(" ") : t;
}

// ── Computadores com o programa (sinal de vida) ──

export const PRINT_AGENTS_COLLECTION = "printAgents";
/** O .exe do programa no Storage (Pedidos → Impressão envia; o programa lê a versão para avisar de versão nova). */
export const PRINT_AGENT_FILE = "downloads/carcassonne-impressao.exe";
/** O programa avisa que está ligado a cada 30 s (até a 0.4.0: a cada minuto). */
export const HEARTBEAT_MS = 30_000;
/** Sem sinal por mais que isso: considerado desligado (folga para o programa antigo, de 60 s). */
export const AGENT_OFFLINE_MS = 95_000;

import { sanitizeAgentManage, type AgentManage } from "./agentPrinters";

export type PrintAgentPrinter = { name: string; sectors: string[]; ok: boolean; error?: string };

export type PrintAgentInfo = {
  id: string;
  /** Nome do computador no Windows. */
  computer: string;
  version: string;
  lastSeen: number | null;
  /** O programa avisou que foi fechado (desde a 0.4.1). */
  offline: boolean;
  paused: boolean;
  printers: PrintAgentPrinter[];
  /** Impressoras para gerenciar pelo site (programa 0.6.0+); null = programa antigo. */
  manage?: AgentManage | null;
};

export function sanitizePrintAgent(id: string, raw: unknown): PrintAgentInfo {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const printers = Array.isArray(r.printers)
    ? r.printers.slice(0, 20).map((p) => {
        const o = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
        const error = text(o.error);
        return {
          name: text(o.name, 80) || "Impressora",
          sectors: Array.isArray(o.sectors) ? o.sectors.map((s) => text(s, 40)).filter(Boolean).slice(0, 20) : [],
          ok: o.ok !== false,
          ...(error ? { error } : {}),
        };
      })
    : [];
  return {
    id,
    computer: text(r.computer, 80) || "Computador",
    version: text(r.version, 20),
    lastSeen: ms(r.lastSeen),
    offline: r.offline === true,
    paused: r.paused === true,
    printers,
    manage: sanitizeAgentManage(r),
  };
}

/** O programa desse computador está ligado agora? */
export const isAgentOnline = (agent: PrintAgentInfo, now: number) => !agent.offline && agent.lastSeen !== null && now - agent.lastSeen <= AGENT_OFFLINE_MS;

/** Qual impressora atende o setor ("*" = atende qualquer setor sem impressora própria). */
export function printerForSector<T extends { sectors: string[] }>(printers: T[], sector: string): T | null {
  const norm = (s: string) => s.trim().toLowerCase();
  return printers.find((p) => p.sectors.some((s) => norm(s) === norm(sector))) ?? printers.find((p) => p.sectors.includes("*")) ?? null;
}
