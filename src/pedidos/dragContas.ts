/**
 * Arrastar no Ao vivo: juntar e separar contas (e as contas de uma mesa
 * separada) e juntar mesas. Diz se pode, o que vai acontecer e o arranjo
 * antes e depois (o de antes serve para desfazer). Sem banco e sem tela: a
 * gravação usa planGroups + saveGroups, como as Contas da mesa.
 * Desenho: docs/superpowers/specs/2026-12-16-arrastar-contas-ao-vivo-design.md.
 */
import { MAX_COMANDAS_PER_CONTA } from "./contas";
import { leaveLock, lockText, type PendingConta } from "./pendingConta";
import { planGroups, type GroupPlan } from "./tableContas";

/**
 * Mesa: `tables` quando o cartão junta várias mesas (ligadas por conta); `ids`:
 * as comandas do cartão (o cartão das mesas juntas leva só as da conta junta).
 */
/** `conta`: a conta junta inteira (as comandas dela vão juntas). */
export type DragItem = { kind: "comanda"; id: string } | { kind: "conta"; pendingId: string } | { kind: "mesa"; table: number; tables?: number[]; ids?: string[] };
export type DropTarget =
  | { kind: "comanda"; id: string }
  | { kind: "conta"; pendingId: string }
  | { kind: "mesa"; table: number; tables?: number[]; ids?: string[] }
  | { kind: "nova"; grupo: string }
  /** Conta junta: ela e o que foi solto ficam no mesmo grupo, cada um na sua conta. */
  | { kind: "sub"; pendingId: string }
  | { kind: "sozinha" };
/** Contas de um mesmo grupo (mesa separada) ou, com `grupo: null`, contas e comandas soltas. */
export type Scope = { grupo: string | null; groups: string[][] };
export type OpenComanda = { id: string; number: number; table: number };

export type DropPlan =
  | { ok: false; reason: string }
  | {
      ok: true;
      label: string;
      message: string;
      before: Scope[];
      after: Scope[];
      /** Contas impressas que mudam (voltam para montagem). */
      printed: number[][];
      /** Troca de mesa (comanda ou conta solta no cartão de outra mesa). Sem conta que muda: before e after vazios. */
      tables?: TableMove[];
    };
export type TableMove = { id: string; number: number; from: number; to: number };

type Entry = { grupo: string | null; ids: string[]; pending: PendingConta | null };

/** Grupo novo (conta junta que ganhou uma subconta): a tela troca por um id de verdade ao gravar. */
export const NEW_GRUPO = "__novo__";

const SEPARADA = "Mesa separada em contas: arraste cada comanda para a conta certa.";
const MESMA = "Já está nesta conta.";
/** O fechamento numera as contas do grupo de 1 a 9. */
export const MAX_CONTAS_GRUPO = 9;

export function planDrop(item: DragItem, target: DropTarget, ctx: { open: OpenComanda[]; pendings: PendingConta[] }): DropPlan {
  const byId = new Map(ctx.open.map((c) => [c.id, c]));
  // Conta que já é de um grupo: a conta separada entra no grupo dela
  if (target.kind === "sub") {
    const g = ctx.pendings.find((x) => x.id === target.pendingId)?.grupo;
    if (g) return planDrop(item, { kind: "nova", grupo: g }, ctx);
  }
  // Conta inteira no cartão de uma mesa só: as comandas dela passam para a mesa (a conta fica)
  if (item.kind === "conta" && target.kind === "mesa" && !(target.tables && target.tables.length > 1)) {
    const p = ctx.pendings.find((x) => x.id === item.pendingId);
    const ids = p ? p.comandaIds.filter((id) => byId.has(id)) : [];
    if (ids.length && ids.some((id) => byId.get(id)!.table !== target.table)) return planTableMove(ids, target.table, ctx);
  }
  // Comanda no cartão de uma mesa só: muda de mesa (não junta conta). Na própria
  // mesa, vinda de uma conta com outra mesa: sai dessa conta e volta para o cartão dela.
  if (item.kind === "comanda" && target.kind === "mesa" && !(target.tables && target.tables.length > 1)) {
    const c = byId.get(item.id);
    if (c && c.table !== target.table) return planTableMove(item.id, target.table, ctx);
    if (c && target.ids && !target.ids.includes(item.id)) return planDrop(item, { kind: "sozinha" }, ctx);
  }
  const openIds = (p: PendingConta) => p.comandaIds.filter((id) => byId.has(id));
  const pendings = ctx.pendings.filter((p) => openIds(p).length > 0);
  const pendingOf = (id: string) => pendings.find((p) => p.comandaIds.includes(id)) ?? null;
  const num = (id: string) => byId.get(id)?.number ?? 0;
  const nums = (ids: string[]) => ids.map(num).join(" + ");
  const mesas = (m: { table: number; tables?: number[] }) => (m.tables?.length ? m.tables : [m.table]);
  const tableIds = (ts: number[]) => ctx.open.filter((c) => ts.includes(c.table)).map((c) => c.id);
  const mesaIds = (m: { table: number; tables?: number[]; ids?: string[] }) => (m.ids ? m.ids.filter((id) => byId.has(id)) : tableIds(mesas(m)));
  /** "a mesa 4" / "as mesas 1 + 2". */
  const mesaName = (ts: number[]) => (ts.length > 1 ? `as mesas ${ts.join(" + ")}` : `a mesa ${ts[0]}`);
  const inGrupo = (id: string) => !!pendingOf(id)?.grupo;

  // O que foi arrastado
  let dragged: string[];
  if (item.kind === "comanda") {
    if (!byId.has(item.id)) return { ok: false, reason: "Comanda não está aberta." };
    dragged = [item.id];
  } else if (item.kind === "conta") {
    const p = pendings.find((x) => x.id === item.pendingId);
    if (!p) return { ok: false, reason: "Essa conta não existe mais." };
    dragged = openIds(p);
  } else {
    dragged = mesaIds(item);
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
    targetIds = mesaIds(target);
    if (item.kind === "mesa" && (item.ids && target.ids ? dragged.some((id) => targetIds.includes(id)) : mesas(item).some((t) => ts.includes(t)))) return { ok: false, reason: "É a mesma mesa." };
    if (item.kind === "comanda" && (target.ids ? target.ids.includes(item.id) : ts.includes(byId.get(item.id)?.table ?? -1))) return { ok: false, reason: "Já é desta mesa." };
    if (item.kind === "conta" && (target.ids ? dragged.every((id) => target.ids!.includes(id)) : dragged.every((id) => ts.includes(byId.get(id)!.table)))) return { ok: false, reason: "Já é desta mesa." };
    if (!targetIds.length) return { ok: false, reason: "Mesa sem comanda aberta." };
    if (targetIds.some(inGrupo)) return { ok: false, reason: SEPARADA };
  } else if (target.kind === "nova") {
    if (!pendings.some((p) => p.grupo === target.grupo)) return { ok: false, reason: "Essa mesa não está mais separada." };
  }
  // Conta junta que vira grupo: ela não muda por dentro (só se a comanda saiu dela)
  const base = target.kind === "sub" ? pendings.find((x) => x.id === target.pendingId) : undefined;
  if (target.kind === "sub") {
    if (!base) return { ok: false, reason: "Essa conta não existe mais." };
    if (openIds(base).every((id) => dragged.includes(id))) return { ok: false, reason: MESMA };
  }

  // Contas envolvidas (a mesa separada entra inteira) e o arranjo de antes
  const touched = new Set<PendingConta>();
  for (const id of [...dragged, ...targetIds]) {
    const p = pendingOf(id);
    if (p) touched.add(p);
  }
  if (base) touched.add(base);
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
  const source = item.kind === "mesa" ? null : entryOf(dragged[0]);
  if (target.kind === "sozinha" && (!source || (source.ids.length < 2 && !source.grupo))) return { ok: false, reason: "Já está sozinha." };
  // Conta inteira na faixa: num grupo, sai dele (junta); fora, desfaz a conta junta
  const undoJoin = item.kind === "conta" && target.kind === "sozinha" && !source!.grupo;
  if (target.kind === "nova" && item.kind === "conta" && source?.grupo === target.grupo) return { ok: false, reason: "Já é uma conta deste grupo." };
  // No grupo maior (fora das contas): vira conta própria; já sozinha nele, nada muda
  if (target.kind === "nova" && source?.grupo === target.grupo && source.ids.length === 1) return { ok: false, reason: "Já está numa conta só dela." };

  // Destino (antes de tirar as arrastadas)
  let dest: Entry | null = null;
  if (target.kind === "comanda" || target.kind === "conta") dest = entryOf(targetIds[0]);
  // Sobre outra comanda da mesma conta (3+): as duas viram uma subconta
  const split = target.kind === "comanda" && item.kind === "comanda" && !!dest && dest.ids.includes(item.id) && dest.ids.length >= 3;
  if (dest && !split && dragged.every((id) => dest!.ids.includes(id))) return { ok: false, reason: MESMA };

  // Pagamento lançado ou item dividido: a comanda presa não sai (as outras saem, e qualquer uma entra)
  const leaving = split ? [...dragged, targetIds[0]] : dragged;
  const lock = leaving.map((id) => leaveLock(pendingOf(id), id)).find(Boolean);
  if (lock) return { ok: false, reason: `${lock}.` };
  // Juntar a mesa inteira: duas contas presas não viram uma só
  if (target.kind === "mesa" && new Set(targetIds.map(pendingOf).filter((p) => lockText(p))).size > 1) return { ok: false, reason: "Mesa com mais de uma conta com pagamento lançado: juntar no fechamento." };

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
      message = `${who} ${many ? "entraram" : "entrou"} na conta ${ts.length > 1 ? `das mesas ${ts.join(" + ")}` : `da mesa ${ts[0]}`}.`;
    }
  } else if (undoJoin) {
    label = "Separar as comandas";
    message = `${who} ficaram cada uma na sua conta.`;
  } else if (target.kind === "sozinha") {
    label = source!.grupo ? "Separar do grupo" : "Separar da conta";
    message = source!.grupo ? `${who} ${many ? "saíram" : "saiu"} do grupo.` : `A ${dn} saiu da conta.`;
  } else if (target.kind === "sub") {
    label = "Conta separada no grupo";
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
  } else if (target.kind === "sub") {
    const first = afterOf(entries.find((e) => e.pending === base)!);
    first.grupo = NEW_GRUPO;
    receiver = { grupo: NEW_GRUPO, ids: [...dragged], pending: null };
    after.splice(after.indexOf(first) + 1, 0, receiver);
  } else if (undoJoin) {
    // Cada comanda numa conta só dela (no lugar da conta junta)
    const singles = dragged.map((id) => ({ grupo: null, ids: [id], pending: null }));
    after.splice(entries.indexOf(source!) + 1, 0, ...singles);
    receiver = singles[0];
  } else {
    // Fora: sai da conta e do grupo
    receiver = { grupo: null, ids: [...dragged], pending: null };
    insertAfterGrupo(null, afterOf(source!), receiver);
  }
  if (receiver.ids.length > MAX_COMANDAS_PER_CONTA) return { ok: false, reason: `Uma conta vai até ${MAX_COMANDAS_PER_CONTA} comandas.` };
  after = after.filter((e) => e.ids.length > 0);
  if (receiver.grupo && after.filter((e) => e.grupo === receiver.grupo).length > MAX_CONTAS_GRUPO) return { ok: false, reason: `Um grupo vai até ${MAX_CONTAS_GRUPO} contas.` };
  if (target.kind === "nova") message = `${who} ${many ? "viraram" : "virou"} a Conta ${after.filter((x) => x.grupo === target.grupo).indexOf(receiver) + 1}.`;
  if (target.kind === "sub") message = `${who} ${many ? "ficaram" : "ficou"} numa conta separada, no grupo da ${nums(openIds(base!).filter((id) => !dragged.includes(id)))}.`;
  if (split) message = `${dn} e ${num(targetIds[0])} viraram a Conta ${after.filter((x) => x.grupo === receiver.grupo).indexOf(receiver) + 1}.`;
  // Mesa separada que ficou com uma conta só deixa de ser separada
  for (const g of grupos) if (after.filter((e) => e.grupo === g).length < 2) after = after.map((e) => (e.grupo === g ? { ...e, grupo: null } : e));

  const same = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));
  const printed = entries
    .filter((e) => e.pending && e.pending.printedAt !== null && !after.some((x) => same(x.ids, e.ids)))
    .map((e) => e.ids.map(num));

  return { ok: true, label, message, before, after: toScopes(after), printed };
}

/**
 * Passar a comanda para outra mesa (arrastar para o cartão da mesa, ou "m12" no
 * Mover para…). Não junta conta: se ela estava numa conta com outras (ou numa
 * mesa separada), sai dela. Comanda presa na conta não sai.
 * Com várias (a conta junta inteira): todas vão para a mesa e continuam juntas;
 * se a conta era de uma mesa separada, sai do grupo.
 */
export function planTableMove(id: string | string[], table: number, ctx: { open: OpenComanda[]; pendings: PendingConta[] }): DropPlan {
  const ids = Array.isArray(id) ? id : [id];
  const cs = ids.map((x) => ctx.open.find((c) => c.id === x)).filter((c): c is OpenComanda => !!c);
  if (!cs.length) return { ok: false, reason: "Comanda não está aberta." };
  if (!Number.isInteger(table) || table < 1 || table > 999) return { ok: false, reason: "Mesa de 1 a 999." };
  const moving = cs.filter((c) => c.table !== table);
  if (!moving.length) return { ok: false, reason: "Já é desta mesa." };
  const openIds = new Set(ctx.open.map((x) => x.id));
  const mines = [...new Set(cs.map((c) => ctx.pendings.find((p) => p.comandaIds.includes(c.id))).filter((p): p is PendingConta => !!p))];
  const lock = cs.map((c) => leaveLock(mines.find((p) => p.comandaIds.includes(c.id)), c.id)).find(Boolean);
  if (lock) return { ok: false, reason: `${lock}.` };
  const tables = moving.map((c): TableMove => ({ id: c.id, number: c.number, from: c.table, to: table }));
  const label = `Passar para a mesa ${table}`;
  const who = cs.length > 1 ? `As ${cs.map((c) => c.number).join(" + ")} passaram` : `A ${cs[0].number} passou`;
  const mine = mines[0] ?? null;
  // Uma comanda: sai da conta com outras; a conta inteira: só sai do grupo
  const leave = cs.length > 1 ? !!mine?.grupo && mines.length === 1 : !!mine && (!!mine.grupo || mine.comandaIds.some((x) => x !== cs[0].id && openIds.has(x)));
  if (!leave) return { ok: true, label, message: `${who} para a mesa ${table}.`, before: [], after: [], printed: [], tables };
  const sep = planDrop(cs.length > 1 ? { kind: "conta", pendingId: mine!.id } : { kind: "comanda", id: cs[0].id }, { kind: "sozinha" }, ctx);
  if (!sep.ok) return sep;
  const out = mine!.grupo ? "do grupo" : "da conta";
  return { ...sep, label, message: `${who} para a mesa ${table} e ${cs.length > 1 ? "saíram" : "saiu"} ${out}.`, tables };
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
 * sem grupo. `drop`: contas que somem (vão na primeira chamada). `was`: ver planGroups.
 */
export function scopeCalls(scopes: Scope[], pendings: PendingConta[], was: PendingConta[] = []): { calls: { grupo: string | null; plans: GroupPlan[] }[]; drop: PendingConta[] } {
  const list = scopes.filter((s) => s.groups.length > 0).map((s) => ({ grupo: s.groups.length > 1 ? s.grupo : null, groups: s.groups }));
  const all = list.flatMap((s) => s.groups);
  const ids = new Set(all.flat());
  const { plans, drop } = planGroups(all, pendings.filter((p) => p.comandaIds.some((id) => ids.has(id))), was);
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
  /** "conta": muda dentro da própria conta/grupo; "juntar": vai para outra conta; "grupo": entra no grupo de outra conta, com a conta dela. */
  group: "conta" | "juntar" | "grupo";
  target: DropTarget;
  label: string;
  /** Comandas abertas do destino (para mostrar mesa e total). */
  ids: string[];
  plan: Extract<DropPlan, { ok: true }>;
};

/**
 * "Mover para…" sem arrastar (teclado, tela cheia): os mesmos destinos e as
 * mesmas regras do arrastar, já com o plano. Destinos da mesma mesa primeiro.
 * `blocked`: motivo quando a comanda não pode sair da conta dela (pagamento, item dividido).
 */
export function moveOptions(id: string, ctx: { open: OpenComanda[]; pendings: PendingConta[] }): { blocked: string | null; options: MoveOption[] } {
  const byId = new Map(ctx.open.map((c) => [c.id, c]));
  const me = byId.get(id);
  if (!me) return { blocked: "Comanda não está aberta.", options: [] };
  const openIds = (p: PendingConta) => p.comandaIds.filter((x) => byId.has(x));
  const pendings = ctx.pendings.filter((p) => openIds(p).length > 0);
  const mine = pendings.find((p) => p.comandaIds.includes(id)) ?? null;
  const lock = leaveLock(mine, id);
  if (lock) return { blocked: `${lock}.`, options: [] };

  const item: DragItem = { kind: "comanda", id };
  const options: MoveOption[] = [];
  const add = (group: MoveOption["group"], key: string, target: DropTarget, ids: string[]) => {
    const plan = planDrop(item, target, ctx);
    if (plan.ok) options.push({ key, group, target, label: plan.label, ids, plan });
  };

  // Na própria conta
  add("conta", "sozinha", { kind: "sozinha" }, [id]);
  if (mine?.grupo) add("conta", "nova", { kind: "nova", grupo: mine.grupo }, [id]);
  else if (mine) add("conta", "nova", { kind: "sub", pendingId: mine.id }, [id]);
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
  // Grupo de outra conta: entra com a conta separada (cada grupo aparece uma vez)
  const seen = new Set<string>();
  for (const d of dests) {
    const p = d.target.kind === "conta" ? pendings.find((x) => x.id === (d.target as { pendingId: string }).pendingId) : undefined;
    if (!p || (p.grupo && (p.grupo === mine?.grupo || seen.has(p.grupo)))) continue;
    if (p.grupo) seen.add(p.grupo);
    const ids = p.grupo ? pendings.filter((x) => x.grupo === p.grupo).flatMap(openIds) : d.ids;
    // Conta gravada com uma comanda só ainda não é conta junta
    if (ids.length > 1) add("grupo", `grupo-${p.id}`, { kind: "sub", pendingId: p.id }, ids);
  }
  return { blocked: null, options };
}

/**
 * O alvo é o lugar de onde o item saiu (a própria comanda, a conta ou a mesa
 * dela)? Ele continua recebendo o soltar, para nada mudar ali: sem isso, o soltar
 * cairia no que está em volta (o grupo faria uma conta nova; fora, pediria mesa).
 * `ids`: as comandas que estão sendo arrastadas.
 */
export function isHome(item: DragItem, target: DropTarget, ids: string[], pendings: PendingConta[]): boolean {
  if (target.kind === "comanda") return ids.includes(target.id);
  if (target.kind === "conta") return ids.some((id) => pendings.find((p) => p.id === target.pendingId)?.comandaIds.includes(id));
  if (target.kind === "mesa") return item.kind === "mesa" ? item.table === target.table && (item.ids ?? []).some((id) => target.ids?.includes(id)) : ids.some((id) => target.ids?.includes(id));
  return false;
}
