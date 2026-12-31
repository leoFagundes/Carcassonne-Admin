import type { GeneralConfigsType } from "@/types";
import { reserveDateKey, type PublicReserve } from "./publicReserve";

// O cliente altera a própria reserva em Consultar / Editar (achada pelo código
// que chegou no e-mail), se a opção estiver ligada em Configurações → Reservas.
// Por padrão, desligada. O código da reserva não muda.
// Diferente do admin, aqui as regras do site valem: lotação, máximo por
// reserva, horários da lista e só até o horário da reserva.

export const CLIENT_EDIT_FIELDS = ["people", "time", "name", "observation"] as const;
export type ClientEditField = (typeof CLIENT_EDIT_FIELDS)[number];

export const CLIENT_EDIT_FIELD_LABEL: Record<ClientEditField, string> = {
  people: "Quantidade de pessoas",
  time: "Horário",
  name: "Nome",
  observation: "Observação",
};

const MAX_NAME = 120;
const MAX_OBSERVATION = 1000;
const MAX_PEOPLE = 500;

type Configs = Partial<
  Pick<GeneralConfigsType, "clientEditEnabled" | "clientEditFields" | "enabledTimes" | "maxCapacityInDay" | "maxCapacityInReserve">
> | null;
type Raw = Record<string, unknown>;

/** O que o cliente pode mudar (vazio = opção desligada). Sem lista salva, tudo. */
export function clientEditFields(configs: Configs): ClientEditField[] {
  if (!configs?.clientEditEnabled) return [];
  const saved = configs.clientEditFields;
  if (!Array.isArray(saved)) return [...CLIENT_EDIT_FIELDS];
  return CLIENT_EDIT_FIELDS.filter((f) => saved.includes(f));
}

/** "HH:MM" de agora em Brasília. */
export function nowHM(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

const peopleOf = (raw: Raw) => (Number(raw.adults) || 0) + (Number(raw.childs) || 0);
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** Por que não dá para alterar agora (null = dá). */
export function clientEditBlock(raw: Raw, today: string, now: Date): "canceled" | "arrived" | "past" | null {
  if (raw.status !== "confirmed") return "canceled";
  if (raw.isArrived === true) return "arrived";
  const date = reserveDateKey(raw.bookingDate);
  if (!date || date < today) return "past";
  if (date === today && typeof raw.time === "string" && raw.time <= nowHM(now)) return "past";
  return null;
}

/** O que a tela do cliente precisa para mostrar o formulário de alteração. */
export interface ClientEditView {
  fields: ClientEditField[];
  name: string;
  observation: string;
  /** Horários que dá para escolher (já sem os que passaram, se for hoje). */
  times: string[];
  /** Máximo de pessoas que esta reserva pode ter agora (máximo por reserva e lotação do dia). */
  maxPeople: number;
  /** Máximo por reserva do site (0 = sem limite). */
  perReserve: number;
  /**
   * Reserva acima do máximo do site (feita pela equipe): ao diminuir, vai
   * direto para este número, ou menos. Null = a reserva está dentro do máximo.
   */
  lowerTo: number | null;
  /** Lugares livres no dia, sem contar esta reserva (null = sem limite de lotação). */
  dayFree: number | null;
  /** Por que não dá para aumentar (null = dá). */
  increaseBlock: "day_full" | "per_reserve" | null;
  /** Até quando dá para alterar: "19:00 de 27/12". */
  until: string;
}

/** `othersPeople`: pessoas das outras reservas confirmadas do mesmo dia. */
export function clientEditView(raw: Raw, configs: Configs, today: string, now: Date, othersPeople = 0): ClientEditView | null {
  const fields = clientEditFields(configs);
  if (!fields.length || clientEditBlock(raw, today, now)) return null;
  const date = reserveDateKey(raw.bookingDate);
  const current = typeof raw.time === "string" ? raw.time : "";
  const hm = nowHM(now);
  const listed = [...(configs?.enabledTimes ?? [])].sort();
  const times = (listed.includes(current) || !current ? listed : [...listed, current].sort()).filter(
    (t) => date !== today || t > hm || t === current,
  );
  const before = peopleOf(raw);
  const perReserve = configs?.maxCapacityInReserve ?? 0;
  const perDay = configs?.maxCapacityInDay ?? 0;
  const dayFree = perDay > 0 ? Math.max(0, perDay - othersPeople - before) : null;
  const byReserve = perReserve > 0 ? perReserve : MAX_PEOPLE;
  const byDay = dayFree === null ? MAX_PEOPLE : before + dayFree;
  // Nunca abaixo do que já tem (reserva feita pela equipe pode passar das regras).
  const maxPeople = Math.max(before, Math.min(byReserve, byDay));
  const increaseBlock = maxPeople > before ? null : byDay <= byReserve ? "day_full" : "per_reserve";
  return {
    fields,
    name: text(raw.name).slice(0, MAX_NAME),
    observation: text(raw.observation).slice(0, MAX_OBSERVATION),
    times,
    maxPeople,
    perReserve,
    lowerTo: perReserve > 0 && before > perReserve ? perReserve : null,
    dayFree,
    increaseBlock,
    until: `${current || "o horário"} de ${date!.slice(8, 10)}/${date!.slice(5, 7)}`,
  };
}

/** Reserva consultada pelo código; quando dá para alterar, traz o que o formulário precisa. */
export type EditableReserve = PublicReserve & { edit?: ClientEditView };

/** Reserva guardada neste aparelho, dizendo se dá para alterar pelo site agora. */
export type DeviceReserveView = PublicReserve & { editable?: boolean };

export type ClientEditInput = { people?: unknown; time?: unknown; name?: unknown; observation?: unknown };

export type ClientEditResult =
  | { ok: true; patch: Record<string, unknown>; changes: string[] }
  | { ok: false; code: string; message: string };

export const DAY_FULL = "O dia está lotado: não dá para aumentar a reserva. Para mais pessoas, fale com o pub pelo WhatsApp.";

const fail = (code: string, message: string): ClientEditResult => ({ ok: false, code, message });

/**
 * Confere e monta a alteração. `othersPeople`: pessoas das outras reservas
 * confirmadas do dia (para a lotação, só quando aumenta).
 */
export function applyClientEdit(
  raw: Raw,
  input: ClientEditInput,
  configs: Configs,
  othersPeople: number,
  today: string,
  now: Date,
): ClientEditResult {
  const fields = clientEditFields(configs);
  if (!fields.length) return fail("edit_off", "Alterar a reserva pelo site não está disponível. Fale com o pub pelo WhatsApp.");
  const block = clientEditBlock(raw, today, now);
  if (block === "canceled") return fail("canceled", "Essa reserva está cancelada.");
  if (block === "arrived") return fail("arrived", "A reserva já foi usada.");
  if (block === "past") return fail("past", "O horário dessa reserva já passou.");

  const patch: Record<string, unknown> = {};
  const changes: string[] = [];
  const view = clientEditView(raw, configs, today, now, othersPeople)!;

  if (input.people !== undefined && fields.includes("people")) {
    const people = input.people;
    if (typeof people !== "number" || !Number.isInteger(people) || people < 1 || people > MAX_PEOPLE) {
      return fail("invalid_people", "Informe quantas pessoas vêm.");
    }
    const before = peopleOf(raw);
    if (people !== before) {
      if (people > before && people > view.maxPeople) {
        if (view.increaseBlock === "day_full") return fail("day_full", DAY_FULL);
        if (view.increaseBlock === "per_reserve") return fail("per_reserve", `O máximo por reserva é de ${view.perReserve} pessoas.`);
        const dayLimited = view.dayFree !== null && before + view.dayFree === view.maxPeople;
        return fail(
          dayLimited ? "day_full" : "per_reserve",
          dayLimited
            ? `O dia só tem lugar para até ${view.maxPeople} pessoas nesta reserva.`
            : `O máximo por reserva é de ${view.perReserve} pessoas.`,
        );
      }
      // Feita pela equipe acima do máximo: diminuir só para dentro da regra
      if (view.lowerTo !== null && people > view.lowerTo) {
        return fail("per_reserve", `O máximo por reserva é de ${view.lowerTo} pessoas: para mudar, escolha até ${view.lowerTo}.`);
      }
      patch.adults = people;
      patch.childs = 0;
      changes.push(`Pessoas: ${before} → ${people}`);
    }
  }

  if (input.time !== undefined && fields.includes("time")) {
    const time = text(input.time);
    const before = typeof raw.time === "string" ? raw.time : "";
    if (time !== before) {
      if (!view.times.includes(time)) return fail("invalid_time", "Escolha um dos horários da lista.");
      patch.time = time;
      changes.push(`Horário: ${before} → ${time}`);
    }
  }

  if (input.name !== undefined && fields.includes("name")) {
    const name = text(input.name);
    if (!name) return fail("invalid_name", "Preencha o nome.");
    if (name.length > MAX_NAME) return fail("invalid_name", "O nome está grande demais.");
    if (name !== text(raw.name)) {
      patch.name = name;
      changes.push(`Nome: ${text(raw.name)} → ${name}`);
    }
  }

  if (input.observation !== undefined && fields.includes("observation")) {
    if (typeof input.observation !== "string") return fail("invalid_observation", "Observação inválida.");
    const observation = input.observation.trim();
    if (observation.length > MAX_OBSERVATION) return fail("invalid_observation", "A observação está grande demais.");
    if (observation !== text(raw.observation)) {
      patch.observation = observation;
      changes.push(observation ? "Observação alterada" : "Observação apagada");
    }
  }

  if (!changes.length) return fail("no_changes", "Nada mudou na reserva.");
  return { ok: true, patch, changes };
}
