/**
 * Arrastar no Ao vivo: juntar e separar contas (e as contas de uma mesa
 * separada) e juntar mesas. Diz se pode, o que vai acontecer e o arranjo
 * antes e depois (o de antes serve para desfazer). Sem banco e sem tela: a
 * gravação usa planGroups + saveGroups, como as Contas da mesa.
 * Desenho: docs/superpowers/specs/2026-12-16-arrastar-contas-ao-vivo-design.md.
 */
import { MAX_COMANDAS_PER_CONTA } from "./contas";
import type { PendingConta } from "./pendingConta";
import { planGroups, type GroupPlan } from "./tableContas";

/** Mesa: `tables` quando o cartão junta várias mesas (ligadas por conta). */
export type DragItem = { kind: "comanda"; id: string } | { kind: "mesa"; table: number; tables?: number[] };
export type DropTarget =
  | { kind: "comanda"; id: string }
  | { kind: "conta"; pendingId: string }
  | { kind: "mesa"; table: number; tables?: number[] }
  | { kind: "nova"; grupo: string }
  | { kind: "sozinha" };
/** Contas de um mesmo grupo (mesa separada) ou, com `grupo: null`, contas e comandas soltas. */
export type Scope = { grupo: string | null; groups: string[][] };
export type OpenComanda = { id: string; number: number; table: number };

export type DropPlan =
  | { ok: false; reason: string }
  | { ok: true; label: string; message: string; before: Scope[]; after: Scope[]; /** Contas impressas que mudam (voltam para montagem). */ printed: number[][] };

type Entry = { grupo: string | null; ids: string[]; pending: PendingConta | null };

/** Grupo novo (conta junta que ganhou uma subconta): a tela troca por um id de verdade ao gravar. */
export const NEW_GRUPO = "__novo__";

const SEPARADA = "Mesa separada em contas: arraste cada comanda para a conta certa.";
const PAGO = "Conta com pagamento lançado: mudar no fechamento.";
const MESMA = "Já está nesta conta.";

export function planDrop(item: DragItem, target: DropTarget, ctx: { open: OpenComanda[]; pendings: PendingConta[] }): DropPlan {
  const byId = new Map(ctx.open.map((c) => [c.id, c]));
  const openIds = (p: PendingConta) => p.comandaIds.filter((id) => byId.has(id));
  const pendings = ctx.pendings.filter((p) => openIds(p).length > 0);
  const pendingOf = (id: string) => pendings.find((p) => p.comandaIds.includes(id)) ?? null;
  const num = (id: string) => byId.get(id)?.number ?? 0;
  const nums = (ids: string[]) => ids.map(num).join(" + ");
  const mesas = (m: { table: number; tables?: number[] }) => (m.tables?.length ? m.tables : [m.table]);
  const tableIds = (ts: number[]) => ctx.open.filter((c) => ts.includes(c.table)).map((c) => c.id);
  /** "a mesa 4" / "as mesas 1 + 2". */
  const mesaName = (ts: number[]) => (ts.length > 1 ? `as mesas ${ts.join(" + ")}` : `a mesa ${ts[0]}`);
  const inGrupo = (id: string) => !!pendingOf(id)?.grupo;

  // O que foi arrastado
  let dragged: string[];
  if (item.kind === "comanda") {
    if (!byId.has(item.id)) return { ok: false, reason: "Comanda não está aberta." };
    dragged = [item.id];
  } else {
    dragged = tableIds(mesas(item));
    if (!dragged.length) return { ok: false, reason: "Mesa sem comanda aberta." };
    if (dragged.some(inGrupo)) return { ok: false, reason: SEPARADA };
  }

  // Comandas que o alvo toca
  let targetIds: string[] = [];
  if (target.kind === "comanda") {
    if (dragged.includes(target.id)) return { ok: false, reason: MESMA };
    if (!byId.has(target.id)) return { ok: false, reason: "Comanda não está aberta." };
    targetIds = [target.id];
  } else if (target.kind === "conta") {
    const p = pendings.find((x) => x.id === target.pendingId);
    if (!p) return { ok: false, reason: "Essa conta não existe mais." };
    targetIds = openIds(p);
  } else if (target.kind === "mesa") {
    const ts = mesas(target);
    if (item.kind === "mesa" && mesas(item).some((t) => ts.includes(t))) return { ok: false, reason: "É a mesma mesa." };
    if (item.kind === "comanda" && ts.includes(byId.get(item.id)?.table ?? -1)) return { ok: false, reason: "Já é desta mesa." };
    targetIds = tableIds(ts);
    if (!targetIds.length) return { ok: false, reason: "Mesa sem comanda aberta." };
    if (targetIds.some(inGrupo)) return { ok: false, reason: SEPARADA };
  } else if (target.kind === "nova") {
    if (!pendings.some((p) => p.grupo === target.grupo)) return { ok: false, reason: "Essa mesa não está mais separada." };
  }

  // Contas envolvidas (a mesa separada entra inteira) e o arranjo de antes
  const touched = new Set<PendingConta>();
  for (const id of [...dragged, ...targetIds]) {
    const p = pendingOf(id);
    if (p) touched.add(p);
  }
  const grupos = new Set([...touched].flatMap((p) => (p.grupo ? [p.grupo] : [])));
  if (target.kind === "nova") grupos.add(target.grupo);
  for (const p of pendings) if (p.grupo && grupos.has(p.grupo)) touched.add(p);
  const ordered = pendings.filter((p) => touched.has(p));
  const entries: Entry[] = [];
  for (const g of grupos) {
    const list = ordered.filter((p) => p.grupo === g).sort((a, b) => (a.grupoN ?? 0) - (b.grupoN ?? 0));
    for (const p of list) entries.push({ grupo: g, ids: openIds(p), pending: p });
  }
  for (const p of ordered) if (!p.grupo) entries.push({ grupo: null, ids: openIds(p), pending: p });
  for (const id of [...dragged, ...targetIds]) if (!pendingOf(id) && !entries.some((e) => e.ids.includes(id))) entries.push({ grupo: null, ids: [id], pending: null });
  const before = toScopes(entries);
  const entryOf = (id: string) => entries.find((e) => e.ids.includes(id)) ?? null;
  const contaN = (e: Entry) => entries.filter((x) => x.grupo === e.grupo).indexOf(e) + 1;

  // Fora (faixa de separar): sai da conta com outras, ou do grupo
  const source = item.kind === "comanda" ? entryOf(item.id) : null;
  if (target.kind === "sozinha" && (!source || (source.ids.length < 2 && !source.grupo))) return { ok: false, reason: "Já está sozinha." };
  // No grupo maior (fora das contas): vira conta própria; já sozinha nele, nada muda
  if (target.kind === "nova" && source?.grupo === target.grupo && source.ids.length === 1) return { ok: false, reason: "Já está numa conta só dela." };

  // Destino (antes de tirar as arrastadas)
  let dest: Entry | null = null;
  if (target.kind === "comanda" || target.kind === "conta") dest = entryOf(targetIds[0]);
  // Sobre outra comanda da mesma conta (3+): as duas viram uma subconta
  const split = target.kind === "comanda" && item.kind === "comanda" && !!dest && dest.ids.includes(item.id) && dest.ids.length >= 3;
  if (dest && !split && dragged.every((id) => dest!.ids.includes(id))) return { ok: false, reason: MESMA };

  // Pagamento lançado: nem sai, nem entra
  const direct = new Set([...dragged, ...targetIds].map(pendingOf).filter((p): p is PendingConta => !!p));
  if ([...direct].some((p) => p.payments.length > 0)) return { ok: false, reason: PAGO };

  // Textos (com o arranjo de antes)
  const dn = nums(dragged);
  // Uma comanda ou várias (mesa arrastada): "A 1003 entrou" / "As 2001 + 2002 entraram"
  const many = dragged.length > 1;
  const who = `${many ? "As" : "A"} ${dn}`;
  let label = "";
  let message = "";
  if (split) {
    label = `Formar uma conta com a ${num(targetIds[0])}`;
  } else if (target.kind === "comanda" || target.kind === "conta") {
    const d = dest!;
    if (d.grupo) {
      label = `Passar para a Conta ${contaN(d)}`;
      message = `${who} ${many ? "foram" : "foi"} para a Conta ${contaN(d)}.`;
    } else if (d.ids.length > 1) {
      label = `Juntar na conta de ${nums(d.ids)}`;
      message = `${who} ${many ? "entraram" : "entrou"} na conta de ${nums(d.ids)}.`;
    } else {
      label = `Juntar com a ${num(d.ids[0])}`;
      message = `${dn} e ${num(d.ids[0])} viraram uma conta.`;
    }
  } else if (target.kind === "mesa") {
    if (item.kind === "mesa") {
      const all = [...mesas(item), ...mesas(target)];
      label = `Juntar ${mesaName(mesas(item))} com ${mesaName(mesas(target))}`;
      message = `Mesas ${all.slice(0, -1).join(", ")} e ${all[all.length - 1]} viraram uma conta.`;
    } else {
      const ts = mesas(target);
      label = ts.length > 1 ? `Juntar às mesas ${ts.join(" + ")}` : `Juntar à mesa ${ts[0]}`;
      message = `A ${dn} entrou na conta ${ts.length > 1 ? `das mesas ${ts.join(" + ")}` : `da mesa ${ts[0]}`}.`;
    }
  } else if (target.kind === "sozinha") {
    label = source!.grupo ? "Separar do grupo" : "Separar da conta";
    message = source!.grupo ? `A ${dn} saiu do grupo.` : `A ${dn} saiu da conta.`;
  } else {
    label = "Nova conta";
  }

  // O arranjo de depois
  let after: Entry[] = entries.map((e) => ({ ...e, ids: e.ids.filter((id) => !dragged.includes(id)) }));
  const afterOf = (e: Entry) => after[entries.indexOf(e)];
  const insertAfterGrupo = (grupo: string | null, at: Entry, e: Entry) => {
    const last = grupo ? after.map((x) => x.grupo).lastIndexOf(grupo) : after.indexOf(at);
    after.splice(last + 1, 0, e);
  };
  let receiver: Entry;
  if (split) {
    const rest = afterOf(dest!);
    const g = dest!.grupo ?? NEW_GRUPO;
    rest.ids = rest.ids.filter((id) => id !== targetIds[0]);
    rest.grupo = g;
    receiver = { grupo: g, ids: [targetIds[0], ...dragged], pending: null };
    after.splice(after.indexOf(rest) + 1, 0, receiver);
  } else if (target.kind === "comanda" || target.kind === "conta") {
    receiver = afterOf(dest!);
    receiver.ids.push(...dragged);
  } else if (target.kind === "mesa") {
    const merged = [...new Set(targetIds.map((id) => afterOf(entryOf(id)!)))];
    receiver = { grupo: null, ids: merged.flatMap((e) => e.ids), pending: null };
    after = after.map((e) => (e === merged[0] ? receiver : e)).filter((e) => !merged.includes(e) || e === receiver);
    receiver.ids.push(...dragged);
  } else if (target.kind === "nova") {
    receiver = { grupo: target.grupo, ids: [...dragged], pending: null };
    insertAfterGrupo(target.grupo, receiver, receiver);
  } else {
    // Fora: sai da conta e do grupo
    receiver = { grupo: null, ids: [...dragged], pending: null };
    insertAfterGrupo(null, afterOf(source!), receiver);
  }
  if (receiver.ids.length > MAX_COMANDAS_PER_CONTA) return { ok: false, reason: `Uma conta vai até ${MAX_COMANDAS_PER_CONTA} comandas.` };
  after = after.filter((e) => e.ids.length > 0);
  if (target.kind === "nova") message = `A ${dn} virou a Conta ${after.filter((x) => x.grupo === target.grupo).indexOf(receiver) + 1}.`;
  if (split) message = `${dn} e ${num(targetIds[0])} viraram a Conta ${after.filter((x) => x.grupo === receiver.grupo).indexOf(receiver) + 1}.`;
  // Mesa separada que ficou com uma conta só deixa de ser separada
  for (const g of grupos) if (after.filter((e) => e.grupo === g).length < 2) after = after.map((e) => (e.grupo === g ? { ...e, grupo: null } : e));

  const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  const printed = entries
    .filter((e) => e.pending && e.pending.printedAt !== null && !after.some((x) => same(x.ids, e.ids)))
    .map((e) => e.ids.map(num));

  return { ok: true, label, message, before, after: toScopes(after), printed };
}

/** Agrupa por grupo, na ordem em que aparecem. */
function toScopes(entries: Entry[]): Scope[] {
  const out: Scope[] = [];
  for (const e of entries) {
    const s = out.find((x) => x.grupo === e.grupo);
    if (s) s.groups.push([...e.ids]);
    else out.push({ grupo: e.grupo, groups: [[...e.ids]] });
  }
  return out;
}

/**
 * Como gravar um arranjo: um planGroups para tudo (nenhuma conta serve a dois
 * grupos) e uma chamada de saveGroups por grupo. Grupo com uma conta só grava
 * sem grupo. `drop`: contas que somem (vão na primeira chamada).
 */
export function scopeCalls(scopes: Scope[], pendings: PendingConta[]): { calls: { grupo: string | null; plans: GroupPlan[] }[]; drop: PendingConta[] } {
  const list = scopes.filter((s) => s.groups.length > 0).map((s) => ({ grupo: s.groups.length > 1 ? s.grupo : null, groups: s.groups }));
  const all = list.flatMap((s) => s.groups);
  const ids = new Set(all.flat());
  const { plans, drop } = planGroups(all, pendings.filter((p) => p.comandaIds.some((id) => ids.has(id))));
  let at = 0;
  const calls = list.map((s) => {
    const part = plans.slice(at, at + s.groups.length);
    at += s.groups.length;
    return { grupo: s.grupo, plans: part };
  });
  return { calls, drop };
}

export type MoveOption = {
  key: string;
  /** "conta": muda dentro da própria conta/grupo; "juntar": vai para outra conta. */
  group: "conta" | "juntar";
  target: DropTarget;
  label: string;
  /** Comandas abertas do destino (para mostrar mesa e total). */
  ids: string[];
  plan: Extract<DropPlan, { ok: true }>;
};

/**
 * "Mover para…" sem arrastar (teclado, tela cheia): os mesmos destinos e as
 * mesmas regras do arrastar, já com o plano. Destinos da mesma mesa primeiro.
 * `blocked`: motivo quando a própria conta não deixa mexer (pagamento).
 */
export function moveOptions(id: string, ctx: { open: OpenComanda[]; pendings: PendingConta[] }): { blocked: string | null; options: MoveOption[] } {
  const byId = new Map(ctx.open.map((c) => [c.id, c]));
  const me = byId.get(id);
  if (!me) return { blocked: "Comanda não está aberta.", options: [] };
  const openIds = (p: PendingConta) => p.comandaIds.filter((x) => byId.has(x));
  const pendings = ctx.pendings.filter((p) => openIds(p).length > 0);
  const mine = pendings.find((p) => p.comandaIds.includes(id)) ?? null;
  if (mine?.payments.length) return { blocked: PAGO, options: [] };

  const item: DragItem = { kind: "comanda", id };
  const options: MoveOption[] = [];
  const add = (group: MoveOption["group"], key: string, target: DropTarget, ids: string[]) => {
    const plan = planDrop(item, target, ctx);
    if (plan.ok) options.push({ key, group, target, label: plan.label, ids, plan });
  };

  // Na própria conta
  add("conta", "sozinha", { kind: "sozinha" }, [id]);
  if (mine?.grupo) add("conta", "nova", { kind: "nova", grupo: mine.grupo }, [id]);
  if (mine && openIds(mine).length >= 3)
    for (const other of openIds(mine).filter((x) => x !== id).sort((a, b) => byId.get(a)!.number - byId.get(b)!.number)) add("conta", `sub-${other}`, { kind: "comanda", id: other }, [other]);

  // Outras contas e comandas soltas
  const dests: { key: string; target: DropTarget; ids: string[] }[] = [];
  for (const p of pendings) if (p !== mine) dests.push({ key: `conta-${p.id}`, target: { kind: "conta", pendingId: p.id }, ids: openIds(p) });
  for (const c of ctx.open) if (c.id !== id && !pendings.some((p) => p.comandaIds.includes(c.id))) dests.push({ key: `comanda-${c.id}`, target: { kind: "comanda", id: c.id }, ids: [c.id] });
  const rank = (ids: string[]) => {
    const cs = ids.map((x) => byId.get(x)!);
    return [cs.some((c) => c.table === me.table) ? 0 : 1, Math.min(...cs.map((c) => c.table)), Math.min(...cs.map((c) => c.number))];
  };
  dests.sort((a, b) => {
    const [x, y] = [rank(a.ids), rank(b.ids)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  for (const d of dests) add("juntar", d.key, d.target, d.ids);
  return { blocked: null, options };
}
