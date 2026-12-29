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
  /** Consumo da equipe neste dia: sai do repique de cada um no fim do mês (não entra no total). */
  staffCharges?: CashStaffCharge[];
  createdBy?: CashActor;
  updatedBy?: CashActor;
  createdAt?: number;
  updatedAt?: number;
}

/** Consumo de um funcionário, descontado do repique dele no fim do mês. */
export interface CashStaffCharge {
  id: string;
  staffId: string;
  name: string;
  cents: number;
  /** Veio de Pedidos (forma "Descontar do repique"): as contas e o que tinha nelas. Lançado à mão: sem. */
  from?: StaffChargeOrigin[];
  /** Valor que veio de Pedidos, quando foi corrigido depois no Caixa. */
  originalCents?: number;
}

/** Um item da conta, como saiu no fechamento. */
export interface StaffChargeItem {
  label: string;
  detail?: string;
  qty: number;
  /** Valor da linha, com os descontos. */
  cents: number;
}

/** A conta de Pedidos de onde veio o consumo. */
export interface StaffChargeOrigin {
  contaId: string;
  /** Comandas da conta. */
  numbers: number[];
  tables: number[];
  /** Dia de trabalho da conta (para abrir em Pedidos → Contas). */
  workday?: string;
  closedAt?: number;
  closedByName?: string;
  /** Conta dividida: a parte que a pessoa pagou (ex.: "Pessoa 2"). */
  part?: string;
  /** Quanto desta conta foi descontado do repique. */
  cents: number;
  totalCents: number;
  /** Tudo o que tinha na conta (numa conta dividida, inclui o das outras partes). */
  items: StaffChargeItem[];
}

/** O que o gerente decidiu com o saldo negativo de alguém no mês. */
export interface StaffBalanceDecision {
  /** carry = passa para o mês seguinte; settled = acertado por fora. */
  action: "carry" | "settled";
  /** Quanto devia quando decidiu. */
  cents: number;
  name: string;
  by?: CashActor;
  at?: number;
}

/** Sobre qual número o bônus do gerente é calculado. */
export type ManagerBonusBase = "total" | "net" | "sales";

/** Bônus do gerente: porcentagem de um número do mês, dividida entre os gerentes. */
export interface CashManagerBonus {
  /** Porcentagem em pontos-base (1% = 100). */
  bps: number;
  /** total = arrecadação; net = líquido depois das taxas; sales = venda (sem repique). */
  base: ManagerBonusBase;
  /** Quantos gerentes dividem (1 a 10). */
  managers: number;
  /** true = só é pago se o mês bater a meta de venda; false = independente da meta. */
  requireGoal: boolean;
}

/** Configuração de um mês (`cash-months/AAAA-MM`). */
export interface CashMonth {
  goal?: number;
  /** Regra do bônus do gerente guardada ao travar o mês (destravado, vale a regra geral). */
  managerBonus?: CashManagerBonus;
  /** Saldo negativo de cada pessoa (id do funcionário → decisão). */
  staffBalances?: Record<string, StaffBalanceDecision>;
  locked?: boolean;
  lockedBy?: CashActor;
  lockedAt?: number;
}
