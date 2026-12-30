"use client";

/**
 * Aba "Regras" (Pedidos), em três grupos:
 *  - Conta: entrada por dia da semana, taxa de serviço, desconto na entrada por
 *    consumo, combos (agora no cadastro; os antigos daqui seguem valendo),
 *    modelos de desconto, pagamento e a impressora da conta.
 *  - Lançar: observações rápidas, vibração e o papel da mesa (m42).
 *  - Ao vivo: aviso de item cancelado e comanda esquecida.
 * Cada regra é uma linha fechada com o resumo do que vale; tocar abre o editor.
 * Mesmo layout dos Ajustes (índice ao lado / atalhos no celular); escolher uma
 * regra no índice já abre o editor dela. Uma barra só para salvar tudo.
 * Quem edita: "Editar o cardápio de vendas". Os outros só veem.
 */
import {
  createContext,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  LuBadgePercent,
  LuBan,
  LuBell,
  LuMap,
  LuUserRound,
  LuChevronDown,
  LuClock,
  LuHourglass,
  LuLayoutGrid,
  LuMessageSquareText,
  LuPackage,
  LuPercent,
  LuChefHat,
  LuPlus,
  LuRadio,
  LuReceipt,
  LuSmartphone,
  LuStar,
  LuTag,
  LuTicket,
  LuTrash2,
  LuVibrate,
  LuVolume2,
  LuVolumeX,
  LuWallet,
  LuX,
} from "react-icons/lu";
import {
  MAX_QUICK_NOTE_LEN,
  MAX_QUICK_NOTES,
  soundLabel,
  type PrepSound,
  type QuickNote,
  type TablePaper,
} from "@/pedidos/closingRules";
import { rulesSummary, type RuleKey } from "@/pedidos/rulesSummary";
import {
  MAX_DISCOUNT_TEMPLATES,
  templateScope,
  type DiscountTemplate,
} from "@/pedidos/discountTemplates";
import { useAlert } from "@/contexts/alertProvider";
import {
  amountToInput,
  bpsToPercentInput,
  parsePercent,
} from "@/caixa/amounts";
import { WEEKDAY_LONG, WEEKDAY_SHORT } from "@/caixa/dates";
import { PRINT_QUEUE_HOURS } from "@/pedidos/printJobs";
import { olderVersion } from "@/pedidos/agentPrinters";
import { saleItemName } from "@/pedidos/catalog";
import {
  DEFAULT_CLOSING_RULES,
  IDLE_MINUTES,
  PREP_FONTS,
  PREP_MINUTES,
  PREP_SOUNDS,
  type AutoCombo,
  type AutoComboSlot,
  type ClosingRules,
  type ConsumoRule,
} from "@/pedidos/closingRules";
import { parseBRL } from "@/rental/money";
import { pickItemsFrom, type PickItem } from "@/pedidos/itemPicker";
import ItemPicker from "./itemPicker";
import { playPrepSound, unlockPrepSound } from "./prepSound";
import type { Catalog } from "./saleCatalog";
import {
  SettingsBlock,
  SettingsLayout,
  type SettingsNavSection,
} from "../carcassonne/settings-layout";

const newId = () => Math.random().toString(36).slice(2, 10);
const MAX_SLOTS = 6;

const inputCls =
  "h-10 rounded-lg border bg-secondary-black/70 px-2.5 text-sm text-primary-gold outline-none focus:border-primary-gold disabled:opacity-60";

function MoneyField({
  cents,
  onChange,
  label,
  disabled,
  className = "",
}: {
  cents: number;
  onChange: (c: number) => void;
  label: string;
  disabled?: boolean;
  className?: string;
}) {
  const [text, setText] = useState(cents ? amountToInput(cents) : "0");
  useEffect(() => {
    // Valor mudou de fora (desfazer, banco): mostra o novo
    setText((t) =>
      parseBRL(t) === cents ? t : cents ? amountToInput(cents) : "0",
    );
  }, [cents]);
  const bad = parseBRL(text) === null;
  return (
    <input
      value={text}
      disabled={disabled}
      aria-label={label}
      aria-invalid={bad}
      inputMode="decimal"
      autoComplete="off"
      onChange={(e) => {
        setText(e.target.value);
        const c = parseBRL(e.target.value);
        if (c !== null) onChange(c);
      }}
      className={`${inputCls} text-right tabular-nums ${bad ? "border-orange-300/70" : "border-primary-gold/25"} ${className}`}
    />
  );
}

function PercentField({
  bps,
  onChange,
  label,
  disabled,
}: {
  bps: number;
  onChange: (b: number) => void;
  label: string;
  disabled?: boolean;
}) {
  const [text, setText] = useState(bpsToPercentInput(bps));
  useEffect(() => {
    setText((t) => (parsePercent(t) === bps ? t : bpsToPercentInput(bps)));
  }, [bps]);
  const bad = parsePercent(text) === null;
  return (
    <span className="flex items-center gap-1">
      <input
        value={text}
        disabled={disabled}
        aria-label={label}
        aria-invalid={bad}
        inputMode="decimal"
        autoComplete="off"
        onChange={(e) => {
          setText(e.target.value);
          const b = parsePercent(e.target.value);
          if (b !== null) onChange(b);
        }}
        className={`${inputCls} w-20 text-right tabular-nums ${bad ? "border-orange-300/70" : "border-primary-gold/25"}`}
      />
      <span className="text-sm text-primary-gold/60">%</span>
    </span>
  );
}

function MinutesField({
  minutes,
  onChange,
  disabled,
  min = IDLE_MINUTES.min,
  max = IDLE_MINUTES.max,
  label = "Minutos sem pedido para o alerta",
}: {
  minutes: number;
  onChange: (m: number) => void;
  disabled?: boolean;
  min?: number;
  max?: number;
  label?: string;
}) {
  const [text, setText] = useState(String(minutes));
  useEffect(
    () => setText((t) => (Number(t) === minutes ? t : String(minutes))),
    [minutes],
  );
  const n = Number(text);
  const bad =
    !Number.isInteger(n) || n < min || n > max;
  return (
    <input
      value={text}
      disabled={disabled}
      inputMode="numeric"
      autoComplete="off"
      aria-label={label}
      aria-invalid={bad}
      onChange={(e) => {
        const v = e.target.value.replace(/\D/g, "").slice(0, 3);
        setText(v);
        const m = Number(v);
        if (
          Number.isInteger(m) &&
          m >= min &&
          m <= max
        )
          onChange(m);
      }}
      className={`${inputCls} h-9 w-16 text-center tabular-nums ${bad ? "border-orange-300/70" : "border-primary-gold/25"}`}
    />
  );
}

function Toggle({
  on,
  onChange,
  label,
  disabled,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className="flex cursor-pointer items-center gap-2.5 text-sm text-primary-gold/85 disabled:cursor-default"
    >
      <span
        className={`relative h-6 w-10 shrink-0 rounded-full transition-colors ${on ? "bg-primary-gold" : "bg-primary-gold/20"}`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full bg-primary-black transition-all ${on ? "left-[18px]" : "left-0.5"}`}
        />
      </span>
      {label}
    </button>
  );
}

type RulesCtx = {
  open: Set<RuleKey>;
  toggle: (k: RuleKey) => void;
  summary: Record<RuleKey, string>;
  dirty: (k: RuleKey) => boolean;
};
const Ctx = createContext<RulesCtx | null>(null);

/** Uma regra: linha fechada (ícone, nome e o resumo) que abre o editor ali mesmo. */
function Rule({
  k,
  title,
  icon,
  hint,
  children,
}: {
  k: RuleKey;
  title: string;
  icon: React.ReactNode;
  hint?: string;
  children: React.ReactNode;
}) {
  const ctx = useContext(Ctx)!;
  const id = useId();
  const open = ctx.open.has(k);
  const dirty = ctx.dirty(k);
  return (
    <li
      data-settings-anchor={k}
      className={`scroll-mt-28 overflow-hidden rounded-xl border transition-colors @4xl/settings:scroll-mt-4 ${
        dirty
          ? "border-yellow-400/35 bg-secondary-black/60"
          : open
            ? "border-primary-gold/30 bg-secondary-black/70"
            : "border-primary-gold/12 bg-secondary-black/40 hover:border-primary-gold/30"
      }`}
    >
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => ctx.toggle(k)}
        className="flex min-h-14 w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left"
      >
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${open ? "bg-primary-gold/20 text-primary-gold" : "bg-primary-gold/8 text-primary-gold/70"}`}
        >
          {icon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col leading-tight sm:flex-row sm:items-baseline sm:gap-3">
          <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
            {title}
            {dirty && (
              <span
                role="img"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-yellow-400"
                aria-label="mudou, falta salvar"
              />
            )}
          </span>
          <span className="truncate text-xs text-primary-gold/60 sm:ml-auto sm:text-right">
            {ctx.summary[k]}
          </span>
        </span>
        <LuChevronDown
          size={16}
          className={`shrink-0 text-primary-gold/60 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden
        />
      </button>
      {open && (
        <div
          id={id}
          className="flex flex-col gap-3 border-t border-primary-gold/10 px-3.5 pt-3 pb-4"
        >
          {hint && (
            <p className="text-xs leading-relaxed text-primary-gold/70">
              {hint}
            </p>
          )}
          {children}
        </div>
      )}
    </li>
  );
}

/** Blocos de regras e as regras de cada um (o índice ao lado e a faixa de atalhos). */
const NAV: (SettingsNavSection & {
  items: { id: RuleKey; label: string }[];
})[] = [
  {
    id: "regras-conta",
    title: "Conta",
    description:
      "O que o fechamento da conta aplica sozinho: entrada, serviço, descontos, combos e a impressão.",
    icon: <LuReceipt size={14} />,
    items: [
      { id: "entrada", label: "Entrada" },
      { id: "service", label: "Taxa de serviço" },
      { id: "consumo", label: "Desconto por consumo" },
      { id: "combos", label: "Combos automáticos" },
      { id: "discounts", label: "Modelos de desconto" },
      { id: "payment", label: "Pagamento" },
      { id: "staffCharge", label: "Consumo da equipe" },
      { id: "bill", label: "Impressão da conta" },
    ],
  },
  {
    id: "regras-lancar",
    title: "Lançar",
    description:
      "A tela do garçom: observações rápidas, vibração, favoritos, nome do cliente, entrega de comandas, o papel da mesa e a fila de impressão.",
    icon: <LuSmartphone size={14} />,
    items: [
      { id: "quickNotes", label: "Observações rápidas" },
      { id: "vibrate", label: "Vibração" },
      { id: "favorites", label: "Favoritos" },
      { id: "customerName", label: "Nome do cliente" },
      { id: "handOut", label: "Entrega de comandas" },
      { id: "tablePaper", label: "Papel da mesa" },
      { id: "printQueue", label: "Fila de impressão" },
    ],
  },
  {
    id: "regras-aovivo",
    title: "Ao vivo",
    description:
      "A aba das comandas abertas: avisos de cancelamento, comanda esquecida, som de pedido novo, o mapa das mesas e a tela de preparo.",
    icon: <LuRadio size={14} />,
    items: [
      { id: "cancelNotice", label: "Aviso de item cancelado" },
      { id: "idleAlert", label: "Comanda esquecida" },
      { id: "liveSound", label: "Som do Ao vivo" },
      { id: "liveMap", label: "Mapa das mesas" },
      { id: "preparo", label: "Tela de preparo" },
    ],
  },
];

const RULE_KEYS = new Set<string>(
  NAV.flatMap((section) => section.items.map((item) => item.id)),
);

function Group({
  index,
  children,
}: {
  index: number;
  children: React.ReactNode;
}) {
  return (
    <SettingsBlock section={NAV[index]}>
      <ul className="flex flex-col gap-1.5">{children}</ul>
    </SettingsBlock>
  );
}

/** Escolha em botões lado a lado (tela de preparo: letra e som). */
function PrepChoice<T extends string>({
  label,
  options,
  value,
  onChange,
  disabled,
  extra,
}: {
  label: string;
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  disabled: boolean;
  extra?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-primary-gold/70">{label}</span>
      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={label} className="flex flex-wrap rounded-lg border border-primary-gold/15 bg-primary-black/40 p-0.5">
          {options.map((o) => {
            const on = value === o.id;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                disabled={disabled}
                onClick={() => onChange(o.id)}
                className={`h-8 cursor-pointer rounded-md px-3 text-xs font-semibold transition-colors disabled:cursor-default disabled:opacity-60 ${on ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/60 hover:text-primary-gold/85"}`}
              >
                {o.label}
              </button>
            );
          })}
        </div>
        {!disabled && extra}
      </div>
    </div>
  );
}

/** Som de pedido novo: grade com os sons; escolher já toca (e "Ouvir" repete). */
function SoundChoice({ label, value, onChange, disabled }: { label: string; value: PrepSound; onChange: (v: PrepSound) => void; disabled: boolean }) {
  const play = (v: PrepSound) => void unlockPrepSound().then(() => playPrepSound(v));
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm text-primary-gold/70">{label}</span>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {PREP_SOUNDS.map((o) => {
          const on = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => (onChange(o.id), play(o.id))}
              className={`flex h-9 min-w-0 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-left text-xs font-semibold transition-colors disabled:cursor-default disabled:opacity-60 ${
                on ? "border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border-primary-gold/12 text-primary-gold/60 hover:border-primary-gold/30 hover:text-primary-gold/85"
              }`}
            >
              {o.id === "nenhum" ? <LuVolumeX size={13} className="shrink-0" aria-hidden /> : <LuVolume2 size={13} className="shrink-0" aria-hidden />}
              <span className="truncate">{o.label}</span>
            </button>
          );
        })}
      </div>
      {!disabled && value !== "nenhum" && (
        <button
          type="button"
          onClick={() => play(value)}
          className="flex h-9 cursor-pointer items-center gap-1.5 self-start rounded-lg border border-primary-gold/20 px-3 text-xs font-semibold text-primary-gold/80 hover:border-primary-gold/50 hover:text-primary-gold"
        >
          <LuVolume2 size={14} aria-hidden /> Ouvir {soundLabel(value)}
        </button>
      )}
    </div>
  );
}

/** Observações rápidas: o texto e para quem vale (Todos ou categorias). */
function QuickNotesEditor({
  notes,
  categories,
  disabled,
  onChange,
}: {
  notes: QuickNote[];
  categories: string[];
  disabled: boolean;
  onChange: (n: QuickNote[]) => void;
}) {
  const setAt = (i: number, n: QuickNote) =>
    onChange(notes.map((x, j) => (j === i ? n : x)));
  const chip = (on: boolean) =>
    `h-8 cursor-pointer rounded-full border px-2.5 text-xs transition-colors disabled:cursor-default ${on ? "border-primary-gold/70 bg-primary-gold/15 font-semibold text-primary-gold" : "border-primary-gold/15 text-primary-gold/70 hover:border-primary-gold/40"}`;
  return (
    <div className="flex flex-col gap-2.5">
      {!notes.length && (
        <p className="text-sm text-primary-gold/65">
          Nenhuma observação rápida: o garçom escreve à mão.
        </p>
      )}
      <ul className="flex flex-col gap-2">
        {notes.map((n, i) => (
          <li
            key={i}
            className="flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-2.5"
          >
            <div className="flex items-center gap-2">
              <input
                value={n.text}
                disabled={disabled}
                maxLength={MAX_QUICK_NOTE_LEN}
                aria-label={`Observação ${i + 1}`}
                placeholder="ex.: sem gelo"
                onChange={(e) => setAt(i, { ...n, text: e.target.value })}
                className={`${inputCls} min-w-0 flex-1 border-primary-gold/25`}
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(notes.filter((_, j) => j !== i))}
                aria-label={`Tirar a observação ${n.text || i + 1}`}
                className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:text-invalid-color disabled:opacity-40"
              >
                <LuTrash2 size={15} />
              </button>
            </div>
            <div
              role="group"
              aria-label={`Para quem vale: ${n.text || "observação"}`}
              className="flex flex-wrap gap-1.5"
            >
              <button
                type="button"
                disabled={disabled}
                aria-pressed={!n.categories.length}
                onClick={() => setAt(i, { ...n, categories: [] })}
                className={chip(!n.categories.length)}
              >
                Todos
              </button>
              {categories.map((c) => {
                const on = n.categories.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={disabled}
                    aria-pressed={on}
                    onClick={() =>
                      setAt(i, {
                        ...n,
                        categories: on
                          ? n.categories.filter((x) => x !== c)
                          : [...n.categories, c],
                      })
                    }
                    className={chip(on)}
                  >
                    {c}
                  </button>
                );
              })}
            </div>
          </li>
        ))}
      </ul>
      {!disabled && notes.length < MAX_QUICK_NOTES && (
        <button
          type="button"
          onClick={() => onChange([...notes, { text: "", categories: [] }])}
          className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-2 text-xs text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
        >
          <LuPlus size={13} /> Nova observação
        </button>
      )}
    </div>
  );
}

/** Papel da mesa: um por comanda (padrão) ou um por setor para a mesa inteira. */
function TablePaperPicker({
  value,
  onChange,
  disabled,
  oldAgents,
}: {
  value: TablePaper;
  onChange: (v: TablePaper) => void;
  disabled: boolean;
  oldAgents: string[];
}) {
  const options: { id: TablePaper; title: string; text: string }[] = [
    {
      id: "comanda",
      title: "Um papel por comanda",
      text: "Como numa comanda sozinha: cada comanda da mesa sai no seu papel, em cada setor.",
    },
    {
      id: "mesa",
      title: "Um papel por setor para a mesa",
      text: "MESA 42 em letra grande, as comandas embaixo e os itens iguais somados (5x Chopp).",
    },
  ];
  return (
    <div className="flex flex-col gap-2">
      <div
        role="radiogroup"
        aria-label="Papel da mesa"
        className="grid grid-cols-1 gap-2 sm:grid-cols-2"
      >
        {options.map((o) => {
          const on = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onChange(o.id)}
              className={`flex cursor-pointer flex-col gap-1 rounded-xl border p-3 text-left transition-colors disabled:cursor-default ${on ? "border-primary-gold/70 bg-primary-gold/10" : "border-primary-gold/15 hover:border-primary-gold/40"}`}
            >
              <span className="flex items-center gap-2 text-sm font-semibold text-primary-gold">
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${on ? "border-primary-gold" : "border-primary-gold/40"}`}
                >
                  {on && (
                    <span className="h-2 w-2 rounded-full bg-primary-gold" />
                  )}
                </span>
                {o.title}
              </span>
              <span className="pl-6 text-xs leading-relaxed text-primary-gold/70">
                {o.text}
              </span>
            </button>
          );
        })}
      </div>
      {value === "mesa" && oldAgents.length > 0 && (
        <p
          role="alert"
          className="rounded-lg border border-orange-300/30 bg-orange-300/10 px-3 py-2 text-xs leading-relaxed text-orange-200"
        >
          Programa de impressão desatualizado em {oldAgents.join(", ")}: o papel
          da mesa sai cortado. Atualize em Pedidos → Impressão.
        </p>
      )}
    </div>
  );
}

/** "A cada R$ X de consumo, uma entrada ganha Y (R$ ou %) de desconto." */
function ConsumoSentence({
  rule,
  onChange,
  disabled,
  prefix = "",
}: {
  rule: ConsumoRule;
  onChange: (r: ConsumoRule) => void;
  disabled: boolean;
  prefix?: string;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-primary-gold/75">
      A cada R$
      <MoneyField
        cents={rule.everyCents}
        onChange={(everyCents) => onChange({ ...rule, everyCents })}
        label={`${prefix}A cada quanto de consumo`}
        disabled={disabled}
        className="w-24"
      />
      de consumo, uma entrada ganha
      {rule.mode === "valor" ? (
        <MoneyField
          cents={rule.amount}
          onChange={(amount) => onChange({ ...rule, amount })}
          label={`${prefix}Desconto em reais`}
          disabled={disabled}
          className="w-24"
        />
      ) : (
        <PercentField
          bps={rule.amount}
          onChange={(amount) => onChange({ ...rule, amount })}
          label={`${prefix}Desconto em porcentagem`}
          disabled={disabled}
        />
      )}
      <select
        value={rule.mode}
        disabled={disabled}
        aria-label={`${prefix}Tipo do desconto`}
        onChange={(e) =>
          onChange({
            ...rule,
            mode: e.target.value === "percentual" ? "percentual" : "valor",
            amount: e.target.value === "percentual" ? 10000 : 1000,
          })
        }
        className={`${inputCls} border-primary-gold/25`}
      >
        <option value="valor">em reais</option>
        <option value="percentual">em %</option>
      </select>
      de desconto.
    </div>
  );
}

function SlotEditor({
  slot,
  names,
  pick,
  categories,
  disabled,
  onChange,
  onRemove,
}: {
  slot: AutoComboSlot;
  names: Map<number, string>;
  pick: PickItem[];
  categories: string[];
  disabled: boolean;
  onChange: (s: AutoComboSlot) => void;
  onRemove?: () => void;
}) {
  const toggleCode = (c: number) =>
    onChange({
      ...slot,
      codes: slot.codes.includes(c)
        ? slot.codes.filter((x) => x !== c)
        : [...slot.codes, c],
    });
  return (
    <li className="flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={slot.label}
          disabled={disabled}
          maxLength={40}
          aria-label="Nome da parte"
          onChange={(e) => onChange({ ...slot, label: e.target.value })}
          className={`${inputCls} min-w-0 flex-1 border-primary-gold/25`}
        />
        <label className="flex items-center gap-2 text-xs text-primary-gold/75">
          <input
            type="checkbox"
            checked={slot.entrada}
            disabled={disabled}
            onChange={(e) =>
              onChange({
                ...slot,
                entrada: e.target.checked,
                codes: e.target.checked ? [] : slot.codes,
              })
            }
            className="h-4 w-4 accent-[#e6c56b]"
          />
          É a entrada
        </label>
        {onRemove && !disabled && (
          <button
            type="button"
            onClick={onRemove}
            aria-label="Tirar esta parte"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
          >
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
      {slot.entrada ? (
        <p className="text-xs text-primary-gold/65">
          Usa a entrada da comanda (o preço do dia).
        </p>
      ) : (
        <>
          <ul
            className="flex flex-wrap gap-1.5"
            aria-label="Itens que servem nesta parte"
          >
            {slot.codes.map((c) => (
              <li
                key={c}
                className="flex h-8 items-center gap-1 rounded-full border border-primary-gold/25 pl-2.5 pr-1 text-xs text-primary-gold/85"
              >
                <span className="font-mono text-primary-gold/65">{c}</span>{" "}
                {names.get(c) ?? "(código sem item)"}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({
                        ...slot,
                        codes: slot.codes.filter((x) => x !== c),
                      })
                    }
                    aria-label={`Tirar ${names.get(c) ?? c}`}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-primary-gold/60 hover:text-invalid-color"
                  >
                    <LuX size={12} />
                  </button>
                )}
              </li>
            ))}
            {!slot.codes.length && (
              <li className="text-xs text-orange-200/80">Nenhum item ainda.</li>
            )}
          </ul>
          {!disabled && (
            <ItemPicker
              items={pick}
              categories={categories}
              selected={slot.codes}
              onToggle={toggleCode}
              label={`Itens da parte ${slot.label || ""}`.trim()}
            />
          )}
        </>
      )}
    </li>
  );
}

function ComboEditor({
  combo,
  names,
  pick,
  categories,
  disabled,
  onChange,
  onRemove,
}: {
  combo: AutoCombo;
  names: Map<number, string>;
  pick: PickItem[];
  categories: string[];
  disabled: boolean;
  onChange: (c: AutoCombo) => void;
  onRemove: () => void;
}) {
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.03] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={combo.name}
          disabled={disabled}
          maxLength={60}
          placeholder="Nome (ex.: CarcaPromo)"
          aria-label="Nome do combo"
          onChange={(e) => onChange({ ...combo, name: e.target.value })}
          className={`${inputCls} min-w-0 flex-1 border-primary-gold/25 font-semibold`}
        />
        <span className="flex items-center gap-1 text-sm text-primary-gold/60">
          R${" "}
          <MoneyField
            cents={combo.priceCents}
            onChange={(priceCents) => onChange({ ...combo, priceCents })}
            label="Preço do combo"
            disabled={disabled}
            className="w-24"
          />
        </span>
        <Toggle
          on={combo.active}
          onChange={(active) => onChange({ ...combo, active })}
          label="Ativo"
          disabled={disabled}
        />
        {!disabled && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Apagar o combo ${combo.name}`}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
          >
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
      <ul className="flex flex-col gap-2">
        {combo.slots.map((s, i) => (
          <SlotEditor
            key={s.id}
            slot={s}
            names={names}
            pick={pick}
            categories={categories}
            disabled={disabled}
            onChange={(next) =>
              onChange({
                ...combo,
                slots: combo.slots.map((x, j) => (j === i ? next : x)),
              })
            }
            onRemove={
              combo.slots.length > 1
                ? () =>
                    onChange({
                      ...combo,
                      slots: combo.slots.filter((_, j) => j !== i),
                    })
                : undefined
            }
          />
        ))}
      </ul>
      {!disabled && combo.slots.length < MAX_SLOTS && (
        <button
          type="button"
          onClick={() =>
            onChange({
              ...combo,
              slots: [
                ...combo.slots,
                { id: newId(), label: "Parte", codes: [], entrada: false },
              ],
            })
          }
          className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/70 hover:border-primary-gold/60 hover:text-primary-gold"
        >
          <LuPlus size={13} /> Outra parte
        </button>
      )}
    </li>
  );
}

function DiscountEditor({
  t,
  names,
  pick,
  categories,
  disabled,
  onChange,
  onRemove,
}: {
  t: DiscountTemplate;
  names: Map<number, string>;
  pick: PickItem[];
  categories: string[];
  disabled: boolean;
  onChange: (t: DiscountTemplate) => void;
  onRemove: () => void;
}) {
  const toggleCode = (c: number) =>
    onChange({
      ...t,
      codes: t.codes.includes(c)
        ? t.codes.filter((x) => x !== c)
        : [...t.codes, c],
    });
  const toggleCat = (c: string) =>
    onChange({
      ...t,
      categories: t.categories.includes(c)
        ? t.categories.filter((x) => x !== c)
        : [...t.categories, c],
    });
  // Categoria que saiu do cardápio continua aparecendo (para poder tirar)
  const shownCats = [
    ...categories,
    ...t.categories.filter((c) => !categories.includes(c)),
  ];
  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-sky-300/15 bg-sky-300/[0.03] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          value={t.name}
          disabled={disabled}
          maxLength={40}
          placeholder="Nome (ex.: Funcionário)"
          aria-label="Nome do modelo de desconto"
          onChange={(e) => onChange({ ...t, name: e.target.value })}
          className={`${inputCls} min-w-0 flex-1 border-primary-gold/25 font-semibold`}
        />
        <PercentField
          bps={t.bps}
          onChange={(bps) => onChange({ ...t, bps })}
          label={`Desconto do modelo ${t.name}`}
          disabled={disabled}
        />
        <Toggle
          on={t.active}
          onChange={(active) => onChange({ ...t, active })}
          label="Ativo"
          disabled={disabled}
        />
        {!disabled && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Apagar o modelo ${t.name}`}
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-primary-gold/60 hover:bg-invalid-color/10 hover:text-invalid-color"
          >
            <LuTrash2 size={15} />
          </button>
        )}
      </div>
      {shownCats.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-xs text-primary-gold/70">Categorias</span>
          <div className="flex flex-wrap gap-1.5">
            {shownCats.map((c) => {
              const on = t.categories.includes(c);
              return (
                <button
                  key={c}
                  type="button"
                  disabled={disabled}
                  aria-pressed={on}
                  onClick={() => toggleCat(c)}
                  className={`h-8 cursor-pointer rounded-full border px-3 text-xs transition-colors disabled:cursor-default ${on ? "border-sky-300/60 bg-sky-300/15 text-sky-100" : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/45"}`}
                >
                  {c}
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-primary-gold/70">
          Itens específicos{" "}
          {t.categories.length > 0 && "(além das categorias marcadas)"}
        </span>
        {t.codes.length > 0 && (
          <ul className="flex flex-wrap gap-1.5" aria-label="Itens do modelo">
            {t.codes.map((c) => (
              <li
                key={c}
                className="flex h-8 items-center gap-1 rounded-full border border-primary-gold/25 pl-2.5 pr-1 text-xs text-primary-gold/85"
              >
                <span className="font-mono text-primary-gold/65">{c}</span>{" "}
                {names.get(c) ?? "(código sem item)"}
                {!disabled && (
                  <button
                    type="button"
                    onClick={() =>
                      onChange({ ...t, codes: t.codes.filter((x) => x !== c) })
                    }
                    aria-label={`Tirar ${names.get(c) ?? c}`}
                    className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-primary-gold/60 hover:text-invalid-color"
                  >
                    <LuX size={12} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
        {!disabled && (
          <ItemPicker
            items={pick}
            categories={categories}
            selected={t.codes}
            onToggle={toggleCode}
            label={`Itens do modelo ${t.name || "de desconto"}`}
          />
        )}
      </div>
      <p className="text-xs text-sky-100/70">
        Vale para: <strong className="font-semibold">{templateScope(t)}</strong>
        {!t.categories.length &&
          !t.codes.length &&
          " (sem categoria e sem item, o desconto vai na conta toda)"}
      </p>
    </li>
  );
}

/** O que impede salvar (null = pode). */
function problem(r: ClosingRules): string | null {
  if (r.quickNotes.some((n) => !n.text.trim()))
    return "Escreva o texto de cada observação rápida (ou tire a vazia).";
  for (const t of r.discounts) {
    if (!t.name.trim()) return "Dê um nome a cada modelo de desconto.";
    if (t.bps <= 0) return `Informe a porcentagem do modelo ${t.name}.`;
  }
  for (const c of r.combos) {
    if (!c.name.trim()) return "Dê um nome a cada combo automático.";
    if (c.priceCents <= 0) return `Informe o preço do combo ${c.name}.`;
    if (c.slots.some((s) => !s.entrada && !s.codes.length))
      return `No combo ${c.name}, toda parte precisa de pelo menos um item (ou ser a entrada).`;
  }
  if (r.consumo.enabled && !r.consumo.byWeekday && r.consumo.amount <= 0)
    return "Informe o desconto por consumo.";
  if (r.consumo.enabled && r.consumo.byWeekday) {
    const i = r.consumo.days.findIndex((d) => d.enabled && d.amount <= 0);
    if (i >= 0) return `Informe o desconto por consumo de ${WEEKDAY_LONG[i]}.`;
  }
  return null;
}

type Props = {
  rules: ClosingRules | null;
  failed: boolean;
  canEdit: boolean;
  sectors: string[];
  catalog: Catalog | null;
  onSave: (r: ClosingRules) => Promise<void>;
  /** Programas de impressão ligados (o papel da mesa pede a 0.5.3). */
  agents?: { computer: string; version: string }[];
  /** Conteúdo acima dos blocos (ex.: o aviso de que as regras também estão em outro lugar). */
  top?: React.ReactNode;
};

/** Campos de cada regra (o ponto de "falta salvar" na linha). */
const FIELDS: Record<RuleKey, (keyof ClosingRules)[]> = {
  entrada: ["entrada"],
  service: ["service"],
  consumo: ["consumo"],
  combos: ["combos"],
  discounts: ["discounts"],
  payment: ["payByKind"],
  bill: ["billSector", "printOnClose"],
  quickNotes: ["quickNotes"],
  vibrate: ["vibrate"],
  favorites: ["favorites"],
  tablePaper: ["tablePaper"],
  cancelNotice: ["cancelNotice"],
  idleAlert: ["idleAlert"],
  liveSound: ["liveSound"],
  liveMap: ["liveMap"],
  customerName: ["customerName"],
  handOut: ["handOut"],
  staffCharge: ["staffCharge"],
  preparo: ["preparo"],
  printQueue: ["printQueueHours"],
};

export default function ClosingRulesTab({
  rules,
  failed,
  canEdit,
  sectors,
  catalog,
  onSave,
  agents = [],
  top,
}: Props) {
  const { addAlert } = useAlert();
  const [draft, setDraft] = useState<ClosingRules>(
    rules ?? DEFAULT_CLOSING_RULES,
  );
  const [saving, setSaving] = useState(false);
  const base = rules ?? DEFAULT_CLOSING_RULES;
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const disabled = !canEdit || saving;

  // Mudou no banco e aqui não tem nada por salvar: mostra o novo
  const lastBase = useRef<ClosingRules>(base);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    if (!rules) return;
    if (JSON.stringify(draftRef.current) === JSON.stringify(lastBase.current))
      setDraft(rules);
    lastBase.current = rules;
  }, [rules]);

  const names = useMemo(() => {
    const m = new Map<number, string>();
    for (const it of catalog?.items ?? [])
      for (const o of it.sale?.options ?? [])
        if (o.code !== null) m.set(o.code, saleItemName(it.name, o));
    return m;
  }, [catalog]);
  const pick = useMemo(() => pickItemsFrom(catalog?.items ?? []), [catalog]);
  // Categorias do cardápio de vendas, na ordem do cardápio
  const categories = useMemo(() => {
    const types = new Set(
      (catalog?.items ?? []).filter((it) => it.sale).map((it) => it.type),
    );
    const ordered = (catalog?.categories ?? [])
      .map((c) => c.name)
      .filter((n) => types.has(n));
    return [
      ...ordered,
      ...[...types]
        .filter((t) => !ordered.includes(t))
        .sort((a, b) => a.localeCompare(b, "pt-BR")),
    ];
  }, [catalog]);

  const set = (patch: Partial<ClosingRules>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const [open, setOpen] = useState<Set<RuleKey>>(new Set());
  const ctx: RulesCtx = {
    open,
    toggle: (k) =>
      setOpen((o) =>
        o.has(k) ? new Set([...o].filter((x) => x !== k)) : new Set([...o, k]),
      ),
    summary: rulesSummary(draft),
    dirty: (k) =>
      FIELDS[k].some(
        (f) => JSON.stringify(draft[f]) !== JSON.stringify(base[f]),
      ),
  };
  // Índice: o que falta salvar em cada regra; ir até uma regra fechada já a abre
  const dirtyByRule = Object.fromEntries(
    (Object.keys(FIELDS) as RuleKey[]).map((k) => [k, ctx.dirty(k)]),
  );
  const openRule = (id: string) => {
    if (!RULE_KEYS.has(id)) return;
    setOpen((o) => (o.has(id as RuleKey) ? o : new Set([...o, id as RuleKey])));
  };
  const oldAgents = agents
    .filter((a) => a.version && olderVersion(a.version, "0.5.3"))
    .map((a) => a.computer || "um computador");
  const queueOldAgents = agents
    .filter((a) => a.version && olderVersion(a.version, "0.6.0"))
    .map((a) => a.computer || "um computador");
  const save = async () => {
    const p = problem(draft);
    if (p) return addAlert(p);
    setSaving(true);
    try {
      await onSave(draft);
      addAlert("Regras salvas.");
    } catch (e) {
      console.error("Erro ao salvar as regras:", e);
      addAlert(
        "Não foi possível salvar. Confira a internet e a permissão Editar o cardápio de vendas.",
      );
    } finally {
      setSaving(false);
    }
  };

  const setDay = (i: number, r: ConsumoRule) =>
    setDraft((d) => ({
      ...d,
      consumo: {
        ...d.consumo,
        days: d.consumo.days.map((x, j) => (j === i ? r : x)),
      },
    }));
  // Primeira vez por dia (dias nunca mexidos): cada dia começa com a regra de todo dia
  const switchToByDay = () =>
    setDraft((d) => {
      const untouched =
        JSON.stringify(d.consumo.days) ===
        JSON.stringify(DEFAULT_CLOSING_RULES.consumo.days);
      const { everyCents, mode, amount } = d.consumo;
      const days = untouched
        ? d.consumo.days.map(() => ({
            enabled: true,
            everyCents,
            mode,
            amount,
          }))
        : d.consumo.days;
      return { ...d, consumo: { ...d.consumo, byWeekday: true, days } };
    });

  return (
    <Ctx.Provider value={ctx}>
      <SettingsLayout
        label="Partes das regras de pedidos"
        sections={NAV}
        dirty={dirtyByRule}
        onNavigate={openRule}
        top={
          (top || failed || !canEdit) && (
            <div className="flex flex-col gap-3">
              {top}
              {failed && (
                <p className="rounded-xl border border-orange-300/30 px-3 py-2 text-xs text-orange-200">
                  Não foi possível ler as regras. Confira a internet e se as
                  regras do banco foram publicadas.
                </p>
              )}
              {!canEdit && (
                <p className="text-xs text-primary-gold/65">
                  Só quem pode editar o cardápio de vendas muda as regras.
                </p>
              )}
            </div>
          )
        }
      >
        <Group index={0}>
          <Rule
            k="entrada"
            title="Entrada"
            icon={<LuTicket size={16} />}
            hint="Cobrada uma vez em cada comanda, pelo dia em que a comanda abriu (antes das 6h conta como o dia anterior)."
          >
            <Toggle
              on={draft.entrada.enabled}
              onChange={(enabled) =>
                set({ entrada: { ...draft.entrada, enabled } })
              }
              label="Cobrar entrada em toda comanda"
              disabled={disabled}
            />
            <label className="flex items-center gap-2 text-sm text-primary-gold/75">
              Nome na conta
              <input
                value={draft.entrada.label}
                disabled={disabled}
                maxLength={30}
                onChange={(e) =>
                  set({ entrada: { ...draft.entrada, label: e.target.value } })
                }
                className={`${inputCls} w-40 border-primary-gold/25`}
              />
            </label>
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
              {WEEKDAY_SHORT.map((d, i) => (
                <label
                  key={d}
                  className="flex flex-col gap-1 text-[11px] uppercase tracking-wider text-primary-gold/70"
                >
                  {d}
                  <MoneyField
                    cents={draft.entrada.byWeekday[i]}
                    label={`Entrada de ${d}`}
                    disabled={disabled || !draft.entrada.enabled}
                    onChange={(c) =>
                      set({
                        entrada: {
                          ...draft.entrada,
                          byWeekday: draft.entrada.byWeekday.map((v, j) =>
                            j === i ? c : v,
                          ),
                        },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </Rule>

          <Rule
            k="service"
            title="Taxa de serviço"
            icon={<LuPercent size={16} />}
            hint="Entra sozinha em toda conta; no fechamento dá para tirar quando o cliente recusa."
          >
            <label className="flex items-center gap-3 text-sm text-primary-gold/75">
              Porcentagem
              <PercentField
                bps={draft.service.bps}
                onChange={(bps) => set({ service: { ...draft.service, bps } })}
                label="Taxa de serviço"
                disabled={disabled}
              />
            </label>
            <label className="flex items-center gap-2 text-sm text-primary-gold/75">
              <input
                type="checkbox"
                checked={draft.service.onEntrada}
                disabled={disabled}
                onChange={(e) =>
                  set({
                    service: { ...draft.service, onEntrada: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#e6c56b]"
              />
              Cobrar serviço também sobre a entrada
            </label>
          </Rule>

          <Rule
            k="consumo"
            title="Desconto na entrada por consumo"
            icon={<LuTag size={16} />}
            hint="Vale para a conta toda: comandas juntas somam o consumo. Consumo = itens pelo preço do cardápio, sem as entradas; cortesias e cancelados não contam. Por dia da semana, vale o dia em que a primeira comanda abriu."
          >
            <Toggle
              on={draft.consumo.enabled}
              onChange={(enabled) =>
                set({ consumo: { ...draft.consumo, enabled } })
              }
              label="Dar desconto na entrada por consumo"
              disabled={disabled}
            />
            <fieldset
              className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-primary-gold/80"
              disabled={disabled || !draft.consumo.enabled}
            >
              <legend className="sr-only">Quando vale</legend>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="consumo-dias"
                  checked={!draft.consumo.byWeekday}
                  onChange={() =>
                    set({ consumo: { ...draft.consumo, byWeekday: false } })
                  }
                  className="h-4 w-4 accent-[#e6c56b]"
                />
                Mesma regra todo dia
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input
                  type="radio"
                  name="consumo-dias"
                  checked={draft.consumo.byWeekday}
                  onChange={switchToByDay}
                  className="h-4 w-4 accent-[#e6c56b]"
                />
                Uma regra para cada dia da semana
              </label>
            </fieldset>
            {draft.consumo.byWeekday ? (
              <ul
                className="flex flex-col gap-2"
                aria-label="Desconto por consumo em cada dia"
              >
                {WEEKDAY_LONG.map((name, i) => {
                  const day = draft.consumo.days[i];
                  const off = disabled || !draft.consumo.enabled;
                  return (
                    <li
                      key={name}
                      className={`flex flex-col gap-2 rounded-xl border border-primary-gold/12 bg-primary-black/30 p-3 ${day.enabled ? "" : "opacity-70"}`}
                    >
                      <label className="flex w-fit cursor-pointer items-center gap-2 text-sm font-medium capitalize text-primary-gold/90">
                        <input
                          type="checkbox"
                          checked={day.enabled}
                          disabled={off}
                          onChange={(e) =>
                            setDay(i, { ...day, enabled: e.target.checked })
                          }
                          className="h-4 w-4 accent-[#e6c56b]"
                        />
                        {name}
                        {!day.enabled && (
                          <span className="text-xs font-normal normal-case text-primary-gold/60">
                            sem desconto
                          </span>
                        )}
                      </label>
                      {day.enabled && (
                        <ConsumoSentence
                          rule={day}
                          onChange={(r) => setDay(i, r)}
                          disabled={off}
                          prefix={`${name}: `}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            ) : (
              <ConsumoSentence
                rule={draft.consumo}
                onChange={(r) =>
                  set({
                    consumo: {
                      ...draft.consumo,
                      ...r,
                      enabled: draft.consumo.enabled,
                    },
                  })
                }
                disabled={disabled || !draft.consumo.enabled}
              />
            )}
          </Rule>

          <Rule
            k="combos"
            title="Combos automáticos"
            icon={<LuPackage size={16} />}
            hint="Os combos ficam no cadastro: em Vendas, no fim da lista, cada combo tem “Juntar sozinho no fechamento”. Marcado, quando a conta tem um item de cada parte, junta no preço do combo (só se sair mais barato). Sem marcar, dá para montar na mão no fechamento. Item com desconto ou cortesia não entra."
          >
            {draft.combos.length > 0 && (
              <p className="text-xs leading-relaxed text-amber-200/80">
                Combos antigos, de antes do cadastro: continuam valendo. O ideal
                é marcar o combo do cadastro e remover daqui.
              </p>
            )}
            <ul className="flex flex-col gap-3">
              {draft.combos.map((c, i) => (
                <ComboEditor
                  key={c.id}
                  combo={c}
                  names={names}
                  pick={pick}
                  categories={categories}
                  disabled={disabled}
                  onChange={(next) =>
                    set({
                      combos: draft.combos.map((x, j) => (j === i ? next : x)),
                    })
                  }
                  onRemove={() =>
                    set({ combos: draft.combos.filter((_, j) => j !== i) })
                  }
                />
              ))}
            </ul>
          </Rule>

          <Rule
            k="discounts"
            title="Modelos de desconto"
            icon={<LuBadgePercent size={16} />}
            hint="Ex.: Funcionário 20% em Bebidas. No fechamento, quem pode dar desconto aplica com um toque: o desconto entra em cada item que se encaixa (item que já tem ajuste fica como está) e dá para tirar do mesmo jeito."
          >
            <ul className="flex flex-col gap-3">
              {draft.discounts.map((t, i) => (
                <DiscountEditor
                  key={t.id}
                  t={t}
                  names={names}
                  pick={pick}
                  categories={categories}
                  disabled={disabled}
                  onChange={(next) =>
                    set({
                      discounts: draft.discounts.map((x, j) =>
                        j === i ? next : x,
                      ),
                    })
                  }
                  onRemove={() =>
                    set({
                      discounts: draft.discounts.filter((_, j) => j !== i),
                    })
                  }
                />
              ))}
            </ul>
            {!draft.discounts.length && (
              <p className="text-sm text-primary-gold/65">
                Nenhum modelo de desconto.
              </p>
            )}
            {canEdit && draft.discounts.length < MAX_DISCOUNT_TEMPLATES && (
              <button
                type="button"
                disabled={disabled}
                onClick={() =>
                  set({
                    discounts: [
                      ...draft.discounts,
                      {
                        id: newId(),
                        name: "",
                        bps: 1000,
                        categories: [],
                        codes: [],
                        active: true,
                      },
                    ],
                  })
                }
                className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-2 text-xs text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
              >
                <LuPlus size={13} /> Novo modelo de desconto
              </button>
            )}
          </Rule>

          <Rule
            k="payment"
            title="Pagamento"
            icon={<LuWallet size={16} />}
            hint="Como as formas de pagamento aparecem no fechamento da conta."
          >
            <div className="flex flex-col gap-1">
              <Toggle
                on={draft.payByKind}
                onChange={(payByKind) => set({ payByKind })}
                label="No fechamento, só o tipo (Dinheiro, Crédito, Débito, Pix)"
                disabled={disabled}
              />
              <p className="pl-[50px] text-xs leading-relaxed text-primary-gold/65">
                Em vez de cada forma do Caixa (cada maquininha ou bandeira),
                quem fecha escolhe só o tipo. No Caixa → Fechar dia, &quot;Levar
                para o Caixa&quot; traz o total de cada tipo: se o tipo tem uma
                forma só, ela já vem preenchida; se tem mais de uma, o valor
                fica em &quot;Separar por forma&quot; para dividir entre elas.
                Desligada, o fechamento mostra todas as formas, como antes.
              </p>
            </div>
          </Rule>

          <Rule
            k="staffCharge"
            title="Consumo da equipe"
            icon={<LuUserRound size={16} />}
            hint="Quando alguém da equipe consome e o valor vai ser descontado do repique dele no fim do mês."
          >
            <div className="flex flex-col gap-1">
              <Toggle
                on={draft.staffCharge}
                onChange={(staffCharge) => set({ staffCharge })}
                label='Forma de pagamento "Descontar do repique"'
                disabled={disabled}
              />
              <p className="pl-[50px] text-xs leading-relaxed text-primary-gold/65">
                Ligada, o fechamento da conta ganha a forma{" "}
                <strong className="text-primary-gold/80">Descontar do repique</strong>, que pede quem
                consumiu (a equipe cadastrada no Caixa → Configurações). No
                Caixa, &quot;Levar para o Caixa&quot; traz esse valor para o
                consumo da equipe do dia, e a aba Repique mostra quanto cada um
                recebe com o consumo já descontado. O consumo também pode ser
                lançado direto no Caixa → Fechar o dia.
              </p>
            </div>
          </Rule>

          <Rule
            k="bill"
            title="Impressão da conta"
            icon={<LuReceipt size={16} />}
            hint="Impressora (setor) que imprime a conta para o cliente. A conta pode ser impressa antes de fechar (botão Imprimir conta), para o cliente conferir."
          >
            <select
              value={draft.billSector || sectors[0] || ""}
              disabled={disabled}
              onChange={(e) => set({ billSector: e.target.value })}
              aria-label="Setor da conta"
              className={`${inputCls} w-fit border-primary-gold/25`}
            >
              {sectors.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <Toggle
              on={draft.printOnClose}
              onChange={(printOnClose) => set({ printOnClose })}
              label="Imprimir a conta de novo ao fechar (já com os pagamentos)"
              disabled={disabled}
            />
          </Rule>
        </Group>

        <Group index={1}>
          <Rule
            k="quickNotes"
            title="Observações rápidas"
            icon={<LuMessageSquareText size={16} />}
            hint="Aparecem como botões no detalhe do item, no Lançar: um toque escreve a observação. Cada uma vale para todos os itens ou só para as categorias marcadas."
          >
            <QuickNotesEditor
              notes={draft.quickNotes}
              categories={categories}
              disabled={disabled}
              onChange={(quickNotes) => set({ quickNotes })}
            />
          </Rule>
          <Rule
            k="vibrate"
            title="Vibração"
            icon={<LuVibrate size={16} />}
            hint="O celular vibra de leve ao pôr um item, duas vezes ao enviar e mais forte quando algo dá errado. Funciona no Android; o iPhone não deixa sites vibrarem."
          >
            <Toggle
              on={draft.vibrate}
              onChange={(vibrate) => set({ vibrate })}
              label="Vibrar no Lançar"
              disabled={disabled}
            />
          </Rule>
          <Rule
            k="favorites"
            title="Favoritos"
            icon={<LuStar size={16} />}
            hint="Cada conta marca os itens que mais lança (ícone de estrela no Lançar) e eles aparecem primeiro, na categoria Favoritos. Desligado, a estrela e a categoria somem para todos; os favoritos de cada conta continuam guardados."
          >
            <Toggle
              on={draft.favorites}
              onChange={(favorites) => set({ favorites })}
              label="Favoritos no Lançar"
              disabled={disabled}
            />
          </Rule>
          <Rule
            k="customerName"
            title="Nome do cliente"
            icon={<LuUserRound size={16} />}
            hint="Um campo opcional para pôr o nome de quem está com a comanda (ex.: 1001 · João). Ajuda a achar a comanda certa numa mesa grande. Nunca é obrigatório: lançar e fechar funcionam igual sem nome."
          >
            <Toggle
              on={draft.customerName}
              onChange={(customerName) => set({ customerName })}
              label="Nome do cliente na comanda"
              disabled={disabled}
            />
            <p className="text-xs leading-relaxed text-primary-gold/60">
              Ligado, aparece o botão <strong className="text-primary-gold/75">Nome do cliente (opcional)</strong> no Lançar (embaixo do número da comanda) e dentro da comanda no Ao vivo. O nome aparece na Lista e no Mapa do Ao vivo. Desligar só esconde o botão: os nomes já postos continuam aparecendo.
            </p>
          </Rule>
          <Rule
            k="handOut"
            title="Entrega de comandas"
            icon={<LuTicket size={16} />}
            hint="Registrar a mesa de cada comanda na hora em que ela é entregue, antes do primeiro pedido. Mostra desde a chegada onde está cada comanda, já com a entrada."
          >
            <Toggle
              on={draft.handOut}
              onChange={(handOut) => set({ handOut })}
              label="Entregar comandas"
              disabled={disabled}
            />
            <p className="text-xs leading-relaxed text-primary-gold/60">
              Ligado, aparece o botão <strong className="text-primary-gold/75">Entregar comandas</strong> no começo do Lançar e no Ao vivo: a mesa e os números (1001-1006 põe o bloco inteiro; 1001,1004, só as digitadas), e todas abrem de uma vez. É opcional: comanda que não passou por aqui abre no primeiro pedido, como sempre.
            </p>
          </Rule>
          <Rule
            k="tablePaper"
            title="Papel da mesa"
            icon={<LuLayoutGrid size={16} />}
            hint="Quando o garçom lança para várias comandas de uma vez (m42 no Lançar)."
          >
            <TablePaperPicker
              value={draft.tablePaper}
              onChange={(tablePaper) => set({ tablePaper })}
              disabled={disabled}
              oldAgents={oldAgents}
            />
          </Rule>
          <Rule
            k="printQueue"
            title="Fila de impressão"
            icon={<LuHourglass size={16} />}
            hint="Pedido que não saiu porque nenhuma impressora estava ligada fica esperando na fila. Passado esse tempo, ele não sai mais sozinho (aparece como pedido antigo em Impressão e dá para reenviar à mão). Serve para o computador não imprimir a noite anterior inteira quando é ligado no dia seguinte."
          >
            <PrepChoice
              label="O pedido sai sozinho por até"
              options={PRINT_QUEUE_HOURS.map((h) => ({ id: h === null ? "sem" : String(h), label: h === null ? "Sem limite" : `${h} h` }))}
              value={draft.printQueueHours === null ? "sem" : String(draft.printQueueHours)}
              onChange={(v) => set({ printQueueHours: v === "sem" ? null : Number(v) })}
              disabled={disabled}
            />
            {draft.printQueueHours === null && (
              <p className="rounded-lg border border-orange-400/30 bg-orange-400/[0.06] px-3 py-2 text-xs leading-relaxed text-orange-200/90">
                Sem limite: ao ligar o computador, tudo o que ficou esperando sai, mesmo de dias anteriores.
              </p>
            )}
            {queueOldAgents.length > 0 && (
              <p className="text-xs leading-relaxed text-primary-gold/60">
                Programa de impressão desatualizado em {queueOldAgents.join(", ")}: até atualizar para a versão 0.6.0, ele continua usando 6 h.
              </p>
            )}
          </Rule>
        </Group>

        <Group index={2}>
          <Rule
            k="cancelNotice"
            title="Aviso de item cancelado"
            icon={<LuBan size={16} />}
            hint="Ao cancelar um item já lançado, sai um papel “CANCELAR” na impressora do setor que prepara (com o item, a quantidade e o motivo). Item que não imprime não gera aviso."
          >
            <Toggle
              on={draft.cancelNotice}
              onChange={(cancelNotice) => set({ cancelNotice })}
              label="Imprimir o aviso ao cancelar"
              disabled={disabled}
            />
          </Rule>
          <Rule
            k="idleAlert"
            title="Comanda esquecida"
            icon={<LuClock size={16} />}
            hint="Destaca no Ao vivo a comanda aberta sem pedido novo há um tempo. Ajuda a lembrar de cobrar quem já foi embora."
          >
            <Toggle
              on={draft.idleAlert.enabled}
              onChange={(enabled) =>
                set({ idleAlert: { ...draft.idleAlert, enabled } })
              }
              label="Destacar comanda sem pedido"
              disabled={disabled}
            />
            <div className="flex flex-wrap items-center gap-2 text-sm text-primary-gold/70">
              Depois de
              <MinutesField
                minutes={draft.idleAlert.minutes}
                onChange={(minutes) =>
                  set({ idleAlert: { ...draft.idleAlert, minutes } })
                }
                disabled={disabled || !draft.idleAlert.enabled}
              />
              minutos sem pedido (de {IDLE_MINUTES.min} a {IDLE_MINUTES.max}).
            </div>
          </Rule>
          <Rule
            k="liveSound"
            title="Som do Ao vivo"
            icon={<LuBell size={16} />}
            hint="Toca quando chega pedido novo numa comanda, com o Ao vivo aberto (em Lista ou Mesas; a tela de preparo tem o som dela). A comanda que recebeu o pedido também fica destacada por alguns segundos, com ou sem som."
          >
            <SoundChoice label="Som quando chega pedido" value={draft.liveSound} onChange={(liveSound) => set({ liveSound })} disabled={disabled} />
            <p className="text-xs leading-relaxed text-primary-gold/60">
              Vale para todos os computadores. Quem não quiser som num computador silencia só o dele, no botão de som do Ao vivo. O navegador só toca depois de um toque na tela: um aviso pede esse toque quando falta.
            </p>
          </Rule>
          <Rule
            k="liveMap"
            title="Mapa das mesas"
            icon={<LuMap size={16} />}
            hint="Põe o botão Mapa no Ao vivo, ao lado de Lista e Mesas: a planta do pub (a mesma da aba Mapa, com a arrumação do dia) com a cor de cada mesa pela situação, quantas comandas tem e o total. Tocar numa mesa mostra as comandas dela e o que tem em cada uma."
          >
            <Toggle
              on={draft.liveMap}
              onChange={(liveMap) => set({ liveMap })}
              label="Mostrar o Mapa no Ao vivo"
              disabled={disabled}
            />
            <p className="text-xs leading-relaxed text-primary-gold/60">
              A mesa da planta é achada pelo nome dela no Mapa (12 ou Mesa 12 = mesa 12 da comanda). Comanda numa mesa que não está na planta aparece em <strong className="text-primary-gold/75">Fora do mapa</strong>. Desligar só tira o botão: nada muda nas comandas nem no Mapa.
            </p>
          </Rule>
          <Rule
            k="preparo"
            title="Tela de preparo"
            icon={<LuChefHat size={16} />}
            hint="Mostra os pedidos como comandas numa tela própria, para um tablet no bar ou na cozinha: cada setor vê o que tem para fazer e a cor muda com o tempo. Abre pelo botão Preparo no Ao vivo, ao lado de Lista e Mesas. Pronto, prioridade e itens riscados aparecem em todos os aparelhos, mas não fecham nem mudam a comanda."
          >
            <Toggle
              on={draft.preparo.enabled}
              onChange={(enabled) => set({ preparo: { ...draft.preparo, enabled } })}
              label="Mostrar a tela de preparo"
              disabled={disabled}
            />
            <div className="flex flex-wrap items-center gap-2 text-sm text-primary-gold/70">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-300" aria-hidden />
              Amarelo depois de
              <MinutesField
                minutes={draft.preparo.warnMinutes}
                onChange={(warnMinutes) => set({ preparo: { ...draft.preparo, warnMinutes } })}
                min={PREP_MINUTES.min}
                max={draft.preparo.lateMinutes - 1}
                label="Minutos para o cartão ficar amarelo"
                disabled={disabled || !draft.preparo.enabled}
              />
              min
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-primary-gold/70">
              <span className="h-2.5 w-2.5 rounded-full bg-red-400" aria-hidden />
              Vermelho depois de
              <MinutesField
                minutes={draft.preparo.lateMinutes}
                onChange={(lateMinutes) => set({ preparo: { ...draft.preparo, lateMinutes } })}
                min={draft.preparo.warnMinutes + 1}
                max={PREP_MINUTES.max}
                label="Minutos para o cartão ficar vermelho"
                disabled={disabled || !draft.preparo.enabled}
              />
              min (até {PREP_MINUTES.max}). Antes disso, verde.
            </div>
            <Toggle
              on={draft.preparo.totals}
              onChange={(totals) => set({ preparo: { ...draft.preparo, totals } })}
              label="Mostrar os totais do que falta fazer (ex.: 6x Chopp, 3x Batata frita)"
              disabled={disabled || !draft.preparo.enabled}
            />
            <PrepChoice
              label="Tamanho da letra"
              options={PREP_FONTS}
              value={draft.preparo.fontSize}
              onChange={(fontSize) => set({ preparo: { ...draft.preparo, fontSize } })}
              disabled={disabled || !draft.preparo.enabled}
            />
            <SoundChoice
              label="Som quando chega pedido"
              value={draft.preparo.sound}
              onChange={(sound) => set({ preparo: { ...draft.preparo, sound } })}
              disabled={disabled || !draft.preparo.enabled}
            />
            {draft.preparo.sound !== "nenhum" && (
              <p className="text-xs leading-relaxed text-primary-gold/60">
                O navegador só toca som depois de um toque na tela: ao abrir a tela de preparo, um aviso pede esse toque quando falta. Cada aparelho pode silenciar o seu, no botão de som da própria tela.
              </p>
            )}
          </Rule>
        </Group>

        {canEdit && (
          <div className="sticky bottom-0 z-10 flex items-center justify-end gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/90 p-2 backdrop-blur">
            {dirty && (
              <span className="mr-auto min-w-0 pl-1 text-xs leading-tight text-orange-200/85">
                Alterações não salvas
              </span>
            )}
            <button
              type="button"
              disabled={!dirty || saving}
              onClick={() => setDraft(base)}
              className="h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-lg px-3 text-sm text-primary-gold/65 hover:text-primary-gold disabled:opacity-40"
            >
              Desfazer
            </button>
            <button
              type="button"
              disabled={!dirty || saving}
              onClick={() => void save()}
              className="h-10 shrink-0 cursor-pointer whitespace-nowrap rounded-lg bg-primary-gold px-4 text-sm font-semibold text-primary-black transition hover:brightness-105 disabled:opacity-40"
            >
              {saving ? "Salvando…" : "Salvar regras"}
            </button>
          </div>
        )}
      </SettingsLayout>
    </Ctx.Provider>
  );
}
