/**
 * Fila de envios do Lançar guardada no aparelho (localStorage): sem internet,
 * o pedido fica aqui e sai sozinho quando a conexão volta. Cada envio já nasce
 * com o id do pedido, então mandar de novo um que já tinha chegado não duplica
 * (o banco confere o id antes de gravar).
 */
import { cleanCustomerName, MAX_COMANDA, MAX_ORDER_LINES, MAX_TABLE, sanitizeComandaOrder, type OrderLine } from "./orders";
import { sanitizeRoundPrint, type RoundPrint } from "./tableLaunch";

export const SEND_QUEUE_KEY = "carcassonne.lancar.fila";
export const MAX_QUEUE = 30;
/** Enviar demorou mais que isso: trata como sem conexão (a fila tenta de novo, sem duplicar). */
export const SEND_TIMEOUT_MS = 12_000;
/** De quanto em quanto tempo a fila tenta de novo enquanto houver envio parado. */
export const QUEUE_RETRY_MS = 15_000;

export type QueuedOrder = {
  /** Id do pedido no banco (o mesmo em todas as tentativas). */
  id: string;
  /** Quem lançou: só essa conta manda (o banco confere quem cria o pedido). */
  uid: string;
  number: number;
  table: number | null;
  lines: OrderLine[];
  waiterName: string;
  sectorOrder: string[];
  totalCents: number;
  queuedAt: number;
  /** Recusado pelo banco por um motivo que tentar de novo não resolve. */
  error: string | null;
  /** Pedido de uma mesa com o papel por setor (Lançar → m42). */
  round?: RoundPrint;
  /** Nome do cliente digitado no Lançar (vai junto quando a comanda é aberta neste envio). */
  customerName?: string;
  /**
   * A comanda que estava aberta com esse número quando o pedido foi feito. Se ela
   * fechar antes de o pedido chegar, o banco recusa (não abre outra com o número).
   */
  expectComandaId?: string;
};

/** Recusa do envio cuja comanda fechou enquanto o pedido esperava (começa com "A comanda": a mensagem aparece como está). */
export const closedWhileQueuedMessage = (n: number) => `A comanda ${n} fechou antes de este pedido chegar. Não entrou: confira com o caixa antes de lançar de novo.`;

const NETWORK_CODES = new Set(["unavailable", "deadline-exceeded", "network-request-failed"]);

/** O envio falhou por falta de conexão (vale guardar e tentar depois)? */
export function isNetworkError(e: unknown, online: boolean): boolean {
  if (!online) return true;
  const code = (e as { code?: unknown })?.code;
  if (typeof code === "string" && NETWORK_CODES.has(code)) return true;
  if (e instanceof Error) {
    if (e.name === "SendTimeout") return true;
    if (/offline|network|internet/i.test(e.message)) return true;
  }
  return false;
}

export function enqueue(list: QueuedOrder[], item: QueuedOrder): QueuedOrder[] {
  const rest = list.filter((x) => x.id !== item.id);
  if (rest.length >= MAX_QUEUE) throw new Error(`A fila do aparelho está cheia (${MAX_QUEUE} envios). Espere a internet voltar.`);
  return [...rest, item];
}

export const dequeue = (list: QueuedOrder[], id: string): QueuedOrder[] => list.filter((x) => x.id !== id);

export const markFailed = (list: QueuedOrder[], id: string, error: string): QueuedOrder[] => list.map((x) => (x.id === id ? { ...x, error } : x));

export const retryQueued = (list: QueuedOrder[], id: string): QueuedOrder[] => list.map((x) => (x.id === id ? { ...x, error: null } : x));

/** O que dá para mandar agora por essa conta, na ordem em que foi lançado. */
export function readyToSend(list: QueuedOrder[], uid: string): QueuedOrder[] {
  return list.filter((x) => x.uid === uid && x.error === null).sort((a, b) => a.queuedAt - b.queuedAt);
}

const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const str = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);

/** Lê a fila guardada, conferindo cada peça (o que não fecha é descartado). */
export function parseQueue(raw: unknown): QueuedOrder[] {
  if (!Array.isArray(raw)) return [];
  const out: QueuedOrder[] = [];
  for (const r of raw.slice(0, MAX_QUEUE)) {
    const x = obj(r);
    const id = str(x.id, 64);
    const uid = str(x.uid, 128);
    const number = int(x.number, 1, MAX_COMANDA);
    const items = Array.isArray(x.lines) ? x.lines.slice(0, MAX_ORDER_LINES) : [];
    if (!id || !uid || number === null || !items.length) continue;
    out.push({
      id,
      uid,
      number,
      table: int(x.table, 1, MAX_TABLE),
      lines: sanitizeComandaOrder(id, { items }).items,
      waiterName: str(x.waiterName, 60),
      sectorOrder: (Array.isArray(x.sectorOrder) ? x.sectorOrder : []).map((s) => str(s, 40)).filter(Boolean).slice(0, 30),
      totalCents: int(x.totalCents, 0, Number.MAX_SAFE_INTEGER) ?? 0,
      queuedAt: int(x.queuedAt, 0, Number.MAX_SAFE_INTEGER) ?? 0,
      error: typeof x.error === "string" && x.error ? x.error.slice(0, 200) : null,
    });
    const round = sanitizeRoundPrint(x.round);
    if (round) out[out.length - 1].round = round;
    const customerName = cleanCustomerName(x.customerName);
    if (customerName) out[out.length - 1].customerName = customerName;
    const expect = str(x.expectComandaId, 64);
    if (expect) out[out.length - 1].expectComandaId = expect;
  }
  return out;
}

/** Espera o envio até `ms`; passou disso, falha como "SendTimeout" (a fila tenta de novo, sem duplicar). */
export function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => {
      const e = new Error("Demorou demais para enviar.");
      e.name = "SendTimeout";
      reject(e);
    }, ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** Mensagem do erro ao enviar, sem termos técnicos. */
export function sendErrorMessage(e: unknown): string {
  const code = (e as { code?: string })?.code;
  const message = e instanceof Error ? e.message : "";
  if (message.startsWith("Comanda nova") || message.startsWith("A comanda")) return message;
  if (code === "permission-denied") return "Sem permissão para lançar. Confira o perfil (Lançar pedidos) e se as regras do banco foram publicadas.";
  return "Não enviado. Confira a internet e tente de novo (nada foi gravado).";
}
