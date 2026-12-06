// Fechamento de caixa: tipos compartilhados pela tela, pelas contas e pelo banco.
// Dinheiro sempre em centavos; taxas em pontos-base (2,5% = 250).

export type CashKind = "dinheiro" | "credito" | "debito" | "pix" | "outro";

export const CASH_KINDS: { id: CashKind; label: string }[] = [
  { id: "dinheiro", label: "Dinheiro" },
  { id: "credito", label: "Crédito" },
  { id: "debito", label: "Débito" },
  { id: "pix", label: "Pix" },
  { id: "outro", label: "Outros" },
];

/** Forma de pagamento configurável (Caixa → Configurações). */
export interface CashMethod {
  id: string;
  name: string;
  /** Número que o gerente usa para lançar rápido (1 = dinheiro, 100 = Pix...). */
  code?: number;
  kind: CashKind;
  /** Taxa da maquininha em pontos-base (2,5% = 250). */
  feeBps: number;
  active: boolean;
  order: number;
}

/** Funcionário que divide o repique. */
export interface CashStaff {
  id: string;
  name: string;
  active: boolean;
  /** Dias da semana em que trabalha (0 = domingo … 6 = sábado). */
  weekdays: number[];
  /** Partes no repique (padrão 1). */
  shares: number;
}

/** Porcentagem da venda paga a alguém (ex.: "Participação", 1%). */
export interface CashParticipation {
  id: string;
  name: string;
  bps: number;
}

export interface CashSettings {
  methods: CashMethod[];
  staff: CashStaff[];
  participations: CashParticipation[];
  /** Meta de venda de um mês novo (centavos; 0 = sem meta). */
  defaultGoal: number;
  /** Início da semana (0 = domingo … 6 = sábado). */
  weekStartsOn: number;
  /** Antes desta hora, o fechamento conta para o dia anterior. */
  dayTurnHour: number;
}

/** Como a forma estava quando o dia foi fechado. */
export type CashMethodSnap = Pick<CashMethod, "id" | "name" | "code" | "kind" | "feeBps">;
/** Quem trabalhou no dia, com as partes daquele dia. */
export type CashStaffSnap = Pick<CashStaff, "id" | "name" | "shares">;

export interface CashActor {
  uid: string;
  name: string;
}

/** Um dia fechado (`cash-days/AAAA-MM-DD`). */
export interface CashDay {
  date: string;
  /** Valor por forma (id da forma → centavos). */
  amounts: Record<string, number>;
  /** Formas como estavam ao fechar (as com valor). */
  methods: CashMethodSnap[];
  repique: number;
  /** Clientes no dia (0 = não informado). */
  customers: number;
  staff: CashStaffSnap[];
  createdBy?: CashActor;
  updatedBy?: CashActor;
  createdAt?: number;
  updatedAt?: number;
}

/** Configuração de um mês (`cash-months/AAAA-MM`). */
export interface CashMonth {
  goal?: number;
  locked?: boolean;
  lockedBy?: CashActor;
  lockedAt?: number;
}
