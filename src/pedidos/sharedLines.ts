/**
 * Dividir um item com uma comanda de outra conta do mesmo grupo (mesa separada
 * em contas, abertas juntas no Fechar conta).
 *
 * Quem lançou o item guarda a divisão (`out`): com quais comandas de fora, com
 * que peso e quanto cada uma ficou. A conta de cada uma recebe a parte dela
 * (`in`), que entra como uma linha. As duas pontas ficam nas opções da conta
 * (BillOptions.shared) e a soma das partes é sempre o valor do item.
 * Conta que já fechou não muda mais: a parte dela fica travada (`fixed`) e o
 * resto se ajusta. Comanda que saiu do grupo sem fechar desfaz a divisão.
 * Sem banco e sem tela.
 */
import { splitByShares } from "@/caixa/calc";

export type SharedTo = { comandaId: string; number: number; w: number; cents: number; serviceBaseCents: number; /** Já fechou: a parte não muda mais. */ fixed?: boolean };
export type SharedOut = {
  id: string;
  dir: "out";
  /** Linha da conta (bill.ts) e a linha lançada (a chave muda quando o item ganha desconto). */
  key: string;
  lineId: string | null;
  /** Comanda dona do item (combo com partes de várias: a primeira). */
  comandaId: string;
  number: number;
  /** Peso que fica nesta conta (0 = quem paga é só quem está de fora). */
  ownW: number;
  to: SharedTo[];
};
export type SharedIn = {
  id: string;
  dir: "in";
  /** Quem paga esta parte (comanda desta conta). */
  comandaId: string;
  label: string;
  of: "item" | "entrada" | "combo";
  qty: number;
  code?: number;
  cents: number;
  serviceBaseCents: number;
  /** De quem é o item. */
  fromId: string;
  fromNumber: number;
  wholeCents: number;
};
export type SharedLine = SharedOut | SharedIn;

/** O que a linha da conta mostra da divisão. */
export type RowShare = {
  id: string;
  dir: "out" | "in";
  of: "item" | "entrada" | "combo";
  /** Valor da linha antes de dividir com a outra conta. */
  wholeCents: number;
  note: string;
  /** `out`: peso que fica aqui, quem está de fora e quanto fica com cada uma. */
  ownW: number;
  to: SharedTo[];
};

const MAX_SHARED = 60;
const MAX_TO = 20;
const MAX_WEIGHT = 999;

const money = (cents: number) => `R$ ${String(Math.floor(cents / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".")},${String(cents % 100).padStart(2, "0")}`;
const names = (list: number[]) => (list.length <= 1 ? String(list[0] ?? "") : `${list.slice(0, -1).join(", ")} e ${list[list.length - 1]}`);

/**
 * Quanto fica nesta conta e com cada uma de fora, pelos pesos (maior resto). As
 * travadas ficam como estão; se isso não bate com a conta de agora (o item
 * mudou de preço), a diferença vai para quem ainda está aberto.
 */
export function allocateShared(total: number, ownW: number, to: Pick<SharedTo, "w" | "fixed">[], fixedAmounts: number[]): { own: number; to: number[] } {
  const parts = splitByShares(total, [ownW, ...to.map((t) => t.w)]);
  if (to.every((t, i) => !t.fixed || fixedAmounts[i] === parts[i + 1])) return { own: total - parts.slice(1).reduce((a, b) => a + b, 0), to: parts.slice(1) };
  const locked = to.reduce((s, t, i) => s + (t.fixed ? fixedAmounts[i] : 0), 0);
  const rest = Math.max(0, total - locked);
  const again = splitByShares(rest, [ownW, ...to.map((t) => (t.fixed ? 0 : t.w))]);
  const out = to.map((t, i) => (t.fixed ? fixedAmounts[i] : again[i + 1]));
  return { own: Math.max(0, rest - to.reduce((s, t, i) => s + (t.fixed ? 0 : again[i + 1]), 0)), to: out };
}

/** Texto da linha de quem lançou o item. */
export function outNote(share: { ownW: number; to: SharedTo[] }, wholeCents: number): string {
  const who = names(share.to.map((t) => t.number));
  return `${share.ownW > 0 ? "dividido com" : "pago por"} ${who} · valor cheio ${money(wholeCents)}`;
}

/** Texto da linha de quem recebeu a parte. */
export const inNote = (x: Pick<SharedIn, "fromNumber" | "qty" | "wholeCents">) => `parte ${x.qty > 1 ? `de ${x.qty}x ` : ""}da comanda ${x.fromNumber} · valor cheio ${money(x.wholeCents)}`;

export const inKey = (x: Pick<SharedIn, "id" | "comandaId">) => `parte:${x.id}:${x.comandaId}`;

/** A conta tem item dividido com outra conta? */
export const hasShared = (options: { shared?: SharedLine[] }) => (options.shared?.length ?? 0) > 0;

export type SyncContext = {
  /** Comandas desta conta. */
  ids: string[];
  /** A comanda segue aberta (fora disso, a parte dela está travada). */
  isOpen: (comandaId: string) => boolean;
  /** Está em outra conta desta tela. */
  isMate: (comandaId: string) => boolean;
  /** A conta de onde a parte vem já carregou (antes disso, vale o que está gravado). */
  isReady: (comandaId: string) => boolean;
  /** Partes que as outras contas da tela mandam agora. */
  incoming: SharedIn[];
  /** Linhas desta conta que estão divididas (id da divisão → quanto ficou com cada uma). */
  rows: Map<string, { key: string; lineId: string | null; to: SharedTo[] }>;
};
export type SyncResult = {
  shared: SharedLine[];
  /** Divisões desfeitas (id), para avisar. */
  undone: string[];
  /** Quem estava de fora veio para esta conta: a divisão vira "quem paga" daqui. */
  moved: { key: string; comandaId: string; w: number; ownW: number }[];
};

/** Acerta a divisão com o que mudou nas outras contas da tela. */
export function syncShared(shared: SharedLine[], ctx: SyncContext): SyncResult {
  const undone: string[] = [];
  const moved: SyncResult["moved"] = [];
  const out: SharedLine[] = [];
  for (const x of shared) {
    if (x.dir !== "out") continue;
    const row = ctx.rows.get(x.id);
    if (!ctx.ids.includes(x.comandaId) || !row) {
      undone.push(x.id);
      continue;
    }
    const to: SharedTo[] = [];
    for (const t of x.to) {
      const now = row.to.find((r) => r.comandaId === t.comandaId) ?? t;
      if (ctx.ids.includes(t.comandaId)) moved.push({ key: row.key, comandaId: t.comandaId, w: t.w, ownW: x.ownW });
      else if (t.fixed || !ctx.isOpen(t.comandaId)) to.push({ ...t, cents: now.cents, serviceBaseCents: now.serviceBaseCents, fixed: true });
      else if (ctx.isMate(t.comandaId)) to.push({ ...t, cents: now.cents, serviceBaseCents: now.serviceBaseCents });
      else if (!undone.includes(x.id)) undone.push(x.id);
    }
    if (to.length) out.push({ ...x, key: row.key, lineId: row.lineId, to });
  }
  const live = ctx.incoming.filter((x) => ctx.ids.includes(x.comandaId));
  const ins: SharedIn[] = [];
  for (const x of shared) {
    if (x.dir !== "in" || !ctx.ids.includes(x.comandaId)) continue;
    const now = live.find((y) => inKey(y) === inKey(x));
    if (now) ins.push(now);
    // Quem dividiu já fechou, ou ainda está carregando: fica como estava
    else if (!ctx.isOpen(x.fromId) || (ctx.isMate(x.fromId) && !ctx.isReady(x.fromId))) ins.push(x);
    else if (!ctx.isMate(x.fromId)) undone.push(x.id);
  }
  for (const y of live) if (!ins.some((x) => inKey(x) === inKey(y))) ins.push(y);
  return { shared: [...out, ...ins], undone, moved };
}

/** Divisões lidas do banco (as quebradas saem). */
export function sanitizeShared(raw: unknown): SharedLine[] {
  const txt = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");
  const int = (v: unknown, min: number, max: number) => (typeof v === "number" && Number.isInteger(v) && v >= min && v <= max ? v : null);
  const MAX_CENTS = 100_000_00;
  return (Array.isArray(raw) ? raw : []).slice(0, MAX_SHARED).flatMap((v): SharedLine[] => {
    const x = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
    const id = txt(x.id, 24);
    const comandaId = txt(x.comandaId, 64);
    if (!id || !comandaId) return [];
    if (x.dir === "out") {
      const key = txt(x.key, 200);
      const to = (Array.isArray(x.to) ? x.to : []).slice(0, MAX_TO).flatMap((t): SharedTo[] => {
        const y = (t && typeof t === "object" ? t : {}) as Record<string, unknown>;
        const cid = txt(y.comandaId, 64);
        const w = int(y.w, 1, MAX_WEIGHT);
        return cid && w ? [{ comandaId: cid, number: int(y.number, 0, 999_999) ?? 0, w, cents: int(y.cents, 0, MAX_CENTS) ?? 0, serviceBaseCents: int(y.serviceBaseCents, 0, MAX_CENTS) ?? 0, ...(y.fixed === true ? { fixed: true } : {}) }] : [];
      });
      return key && to.length ? [{ id, dir: "out", key, lineId: txt(x.lineId, 120) || null, comandaId, number: int(x.number, 0, 999_999) ?? 0, ownW: int(x.ownW, 0, MAX_WEIGHT) ?? 1, to }] : [];
    }
    const label = txt(x.label, 120);
    const cents = int(x.cents, 1, MAX_CENTS);
    const fromId = txt(x.fromId, 64);
    if (x.dir !== "in" || !label || cents === null || !fromId) return [];
    const code = int(x.code, 0, 99_999);
    return [
      {
        id,
        dir: "in",
        comandaId,
        label,
        of: x.of === "entrada" || x.of === "combo" ? x.of : "item",
        qty: int(x.qty, 1, 999) ?? 1,
        ...(code !== null ? { code } : {}),
        cents,
        serviceBaseCents: Math.min(cents, int(x.serviceBaseCents, 0, MAX_CENTS) ?? 0),
        fromId,
        fromNumber: int(x.fromNumber, 0, 999_999) ?? 0,
        wholeCents: int(x.wholeCents, 0, MAX_CENTS) ?? cents,
      },
    ];
  });
}
