"use client";

import { useMemo, useState } from "react";
import { LuBan, LuLightbulb, LuPlus, LuSearch, LuTrash2, LuX } from "react-icons/lu";
import type { RentalCustomQuickFilter, RentalCustomQuickKind, RentalQuickRule } from "@/types";
import { difficultiesOptions } from "@/utils/patternValues";
import {
  MAX_QUICK_LABEL,
  MAX_QUICK_RULES,
  QUICK_ICON_KEYS,
  QUICK_RULE_KINDS,
  fitQuickLabel,
  passesQuickRule,
  quickRuleInfo,
  sanitizeQuickRule,
  suggestQuickLabel,
  type QuickExtra,
  type QuickGame,
  type QuickIconKey,
} from "@/rental/catalogSort";
import { QUICK_ICONS, QuickIcon } from "@/rental/quickIcons";

export type PreviewGame = QuickGame & { id: string; name: string };

/** Condição sendo editada: o número fica como texto até ficar válido. */
type DraftRule = { kind: RentalCustomQuickKind; text?: string; values?: string[] };

const toDraft = (rule: RentalQuickRule): DraftRule => ({
  kind: rule.kind,
  ...(rule.value !== undefined ? { text: String(rule.value) } : {}),
  ...(rule.values ? { values: [...rule.values] } : {}),
});

const toRule = (draft: DraftRule): RentalQuickRule | null =>
  sanitizeQuickRule({ kind: draft.kind, value: draft.text === undefined || draft.text.trim() === "" ? NaN : Number(draft.text), values: draft.values });

const field =
  "h-9 rounded-lg border border-primary-gold/20 bg-primary-black px-2.5 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/50 transition-colors";
const tag = (on: boolean) =>
  `flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors cursor-pointer ${
    on ? "border-primary-gold bg-primary-gold text-primary-black font-semibold" : "border-primary-gold/20 text-primary-gold/65 hover:border-primary-gold/45 hover:text-primary-gold"
  }`;

/** Ideias prontas para começar (as de categoria só aparecem se a categoria existir). */
function ideas(types: string[]): { name: string; icon: QuickIconKey; rules: DraftRule[] }[] {
  const find = (re: RegExp) => types.find((type) => re.test(type));
  const coop = find(/coop/i);
  const family = find(/fam[ií]lia|infantil|crian/i);
  const party = find(/festa|party/i);
  return [
    { name: "Novidades", icon: "sparkles" as const, rules: [{ kind: "new" as const, text: "30" }] },
    { name: "Escolhas da casa", icon: "crown" as const, rules: [{ kind: "games" as const, values: [] }] },
    ...(coop ? [{ name: "Cooperativos", icon: "handshake" as const, rules: [{ kind: "type" as const, values: [coop] }] }] : []),
    ...(family ? [{ name: "Para a família", icon: "baby" as const, rules: [{ kind: "type" as const, values: [family] }] }] : []),
    ...(party ? [{ name: "Jogos de festa", icon: "party" as const, rules: [{ kind: "type" as const, values: [party] }] }] : []),
    { name: "Jogos longos", icon: "hourglass" as const, rules: [{ kind: "minTime" as const, text: "90" }] },
    { name: "Grupos grandes", icon: "users" as const, rules: [{ kind: "groupMin" as const, text: "6" }] },
    { name: "Baratinhos", icon: "tag" as const, rules: [{ kind: "maxPrice" as const, text: "20" }] },
  ];
}

export default function QuickShortcutBuilder({
  initial,
  games,
  extraOf,
  onSave,
  onDelete,
  onCancel,
}: {
  /** Atalho sendo editado; null = criando um novo. */
  initial: RentalCustomQuickFilter | null;
  games: PreviewGame[];
  extraOf: (game: PreviewGame) => QuickExtra;
  onSave: (next: { label: string; icon?: QuickIconKey; rules: RentalQuickRule[] }) => void;
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const [label, setLabel] = useState(initial?.label ?? "");
  const [icon, setIcon] = useState<QuickIconKey | "">((initial?.icon as QuickIconKey | undefined) ?? "");
  const [rules, setRules] = useState<DraftRule[]>(() => (initial ? initial.rules.map(toDraft) : []));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [gameQuery, setGameQuery] = useState("");

  const typeCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const game of games) for (const type of game.types ?? []) counts.set(type, (counts.get(type) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [games]);
  const nameOf = useMemo(() => new Map(games.map((game) => [game.id, game.name])), [games]);

  const parsed = rules.map(toRule);
  const valid = rules.length > 0 && parsed.every(Boolean);
  const cleanRules = parsed.filter((rule): rule is RentalQuickRule => !!rule);
  const suggested = suggestQuickLabel(cleanRules);
  const matches = valid ? games.filter((game) => cleanRules.every((rule) => passesQuickRule(game, rule, extraOf(game)))) : [];
  const shownLabel = fitQuickLabel(label.trim() || suggested || "Novo atalho");

  const used = new Set(rules.map((rule) => rule.kind));
  const update = (index: number, patch: Partial<DraftRule>) =>
    setRules((current) => current.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)));
  const addRule = (kind: RentalCustomQuickKind) => {
    const info = quickRuleInfo(kind);
    setRules((current) => [...current, info.input === "number" ? { kind, text: String(info.initial) } : info.input === "list" ? { kind, values: [] } : { kind }]);
  };
  const toggleValue = (index: number, value: string) => {
    const current = rules[index].values ?? [];
    update(index, { values: current.includes(value) ? current.filter((item) => item !== value) : [...current, value] });
  };

  const save = () => {
    if (!valid) return;
    onSave({ label: fitQuickLabel(label.trim() || suggested), ...(icon ? { icon } : {}), rules: cleanRules });
  };

  const ruleError = (rule: DraftRule, index: number): string | null => {
    if (parsed[index]) return null;
    const info = quickRuleInfo(rule.kind);
    if (info.input === "number") return `Use um número de ${info.limits![0]} a ${info.limits![1]}.`;
    if (rule.kind === "games") return "Escolha pelo menos um jogo.";
    return "Escolha pelo menos uma opção.";
  };

  const gameResults = (() => {
    const words = gameQuery
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (!words.length) return [];
    return games
      .filter((game) => {
        const name = game.name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
        return words.every((word) => name.includes(word));
      })
      .slice(0, 8);
  })();

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-primary-gold/30 bg-primary-black/60 p-3.5 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-primary-gold">{initial ? `Editar “${initial.label}”` : "Novo atalho"}</span>
        <button type="button" onClick={onCancel} aria-label="Fechar sem salvar" className="flex h-8 w-8 items-center justify-center rounded-lg text-primary-gold/60 hover:bg-primary-gold/10 hover:text-primary-gold cursor-pointer">
          <LuX size={16} />
        </button>
      </div>

      {/* Ideias prontas (só ao criar, antes de escolher condições) */}
      {!initial && rules.length === 0 && (
        <div className="flex flex-col gap-2">
          <span className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-primary-gold/50">
            <LuLightbulb size={12} /> Começar de uma ideia
          </span>
          <div className="flex flex-wrap gap-1.5">
            {ideas(typeCounts.map(([type]) => type)).map((idea) => (
              <button
                key={idea.name}
                type="button"
                onClick={() => {
                  setLabel(idea.name);
                  setIcon(idea.icon);
                  setRules(idea.rules.map((rule) => ({ ...rule, values: rule.values ? [...rule.values] : undefined })));
                }}
                className="flex items-center gap-1.5 rounded-full border border-dashed border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold cursor-pointer"
              >
                <QuickIcon icon={idea.icon} size={13} />
                {idea.name}
              </button>
            ))}
          </div>
          <span className="text-[11px] text-primary-gold/40">Ou monte do zero escolhendo as condições abaixo.</span>
        </div>
      )}

      {/* 1. Condições */}
      <div className="flex flex-col gap-2">
        <span className="text-[11px] uppercase tracking-wider text-primary-gold/50">
          Mostra os jogos que… {rules.length > 1 && <span className="normal-case tracking-normal text-primary-gold/40">(precisam passar em todas)</span>}
        </span>

        {rules.map((rule, index) => {
          const info = quickRuleInfo(rule.kind);
          const error = ruleError(rule, index);
          return (
            <div key={rule.kind} className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-secondary-black/60 p-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 flex-col">
                  <span className="text-[13px] font-semibold text-primary-gold">{info.label}</span>
                  <span className="text-[11px] text-primary-gold/50">{info.hint}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setRules((current) => current.filter((_, i) => i !== index))}
                  aria-label={`Tirar a condição ${info.label}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-primary-gold/50 hover:bg-primary-gold/10 hover:text-invalid-color cursor-pointer"
                >
                  <LuX size={14} />
                </button>
              </div>

              {info.input === "number" && (
                <label className="flex items-center gap-2">
                  <input
                    type="number"
                    inputMode="numeric"
                    min={info.limits![0]}
                    max={info.limits![1]}
                    value={rule.text ?? ""}
                    onChange={(event) => update(index, { text: event.target.value })}
                    aria-label={info.label}
                    className={`${field} w-24`}
                  />
                  <span className="text-xs text-primary-gold/60">{info.unit}</span>
                </label>
              )}

              {(rule.kind === "type" || rule.kind === "difficulty") && (
                <div className="flex flex-wrap gap-1.5">
                  {(rule.kind === "type" ? typeCounts : difficultiesOptions.map((d) => [d, games.filter((g) => g.difficulty === d).length] as const)).map(
                    ([value, count]) => (
                      <button key={value} type="button" aria-pressed={rule.values?.includes(value)} onClick={() => toggleValue(index, value)} className={tag(!!rule.values?.includes(value))}>
                        {value}
                        <span className="opacity-60">{count}</span>
                      </button>
                    ),
                  )}
                  {rule.kind === "type" && typeCounts.length === 0 && <span className="text-xs text-primary-gold/45">Nenhuma categoria nos jogos do aluguel ainda.</span>}
                </div>
              )}

              {rule.kind === "games" && (
                <div className="flex flex-col gap-2">
                  {(rule.values ?? []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {(rule.values ?? []).map((id) => (
                        <span key={id} className="flex items-center gap-1 rounded-full border border-primary-gold bg-primary-gold py-1 pl-2.5 pr-1 text-xs font-semibold text-primary-black">
                          {nameOf.get(id) ?? "Jogo removido"}
                          <button type="button" onClick={() => toggleValue(index, id)} aria-label={`Tirar ${nameOf.get(id) ?? "jogo"}`} className="flex h-5 w-5 items-center justify-center rounded-full hover:bg-black/15 cursor-pointer">
                            <LuX size={11} />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                  <div className="relative">
                    <LuSearch size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-primary-gold/40" />
                    <input value={gameQuery} onChange={(event) => setGameQuery(event.target.value)} placeholder="Buscar jogo pelo nome" aria-label="Buscar jogo" className={`${field} w-full pl-8`} />
                  </div>
                  {gameResults.length > 0 && (
                    <div className="flex flex-col overflow-hidden rounded-lg border border-primary-gold/15">
                      {gameResults.map((game) => {
                        const on = !!rule.values?.includes(game.id);
                        return (
                          <button
                            key={game.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => toggleValue(index, game.id)}
                            className={`flex items-center justify-between gap-2 border-b border-primary-gold/10 px-3 py-2 text-left text-sm last:border-b-0 cursor-pointer ${on ? "bg-primary-gold/15 text-primary-gold" : "text-primary-gold/75 hover:bg-primary-gold/5"}`}
                          >
                            <span className="truncate">{game.name}</span>
                            <span className="shrink-0 text-[11px] text-primary-gold/50">{on ? "Escolhido ✓" : "Escolher"}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {gameQuery.trim() && gameResults.length === 0 && <span className="text-xs text-primary-gold/45">Nenhum jogo do aluguel com esse nome.</span>}
                </div>
              )}

              {error && <span className="text-[11px] text-orange-300">{error}</span>}
            </div>
          );
        })}

        {rules.length < MAX_QUICK_RULES && (
          <div className="flex flex-col gap-1.5">
            {rules.length > 0 && <span className="text-[11px] text-primary-gold/45">Juntar outra condição:</span>}
            <div className="flex flex-wrap gap-1.5">
              {QUICK_RULE_KINDS.filter((info) => !used.has(info.kind)).map((info) => (
                <button
                  key={info.kind}
                  type="button"
                  onClick={() => addRule(info.kind)}
                  title={info.hint}
                  className="flex items-center gap-1 rounded-full border border-primary-gold/20 px-2.5 py-1 text-xs text-primary-gold/70 hover:border-primary-gold/50 hover:text-primary-gold cursor-pointer"
                >
                  <LuPlus size={12} /> {info.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 2. Nome e ícone */}
      <div className="flex flex-col gap-2">
        <span className="text-[11px] uppercase tracking-wider text-primary-gold/50">Nome e ícone no site</span>
        <input
          value={label}
          maxLength={MAX_QUICK_LABEL + 4}
          onChange={(event) => setLabel(event.target.value)}
          placeholder={suggested || "Ex.: Escolhas da casa"}
          aria-label="Nome do atalho no site"
          className={`${field} w-full`}
        />
        {!label.trim() && suggested && <span className="text-[11px] text-primary-gold/40">Vazio, fica “{suggested}”.</span>}
        <div className="flex flex-wrap gap-1" role="radiogroup" aria-label="Ícone do atalho">
          <button
            type="button"
            role="radio"
            aria-checked={icon === ""}
            aria-label="Sem ícone"
            title="Sem ícone"
            onClick={() => setIcon("")}
            className={`flex h-9 w-9 items-center justify-center rounded-lg border cursor-pointer ${icon === "" ? "border-primary-gold bg-primary-gold/15 text-primary-gold" : "border-primary-gold/15 text-primary-gold/40 hover:text-primary-gold"}`}
          >
            <LuBan size={15} />
          </button>
          {QUICK_ICON_KEYS.map((key) => (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={icon === key}
              aria-label={QUICK_ICONS[key].label}
              title={QUICK_ICONS[key].label}
              onClick={() => setIcon(key)}
              className={`flex h-9 w-9 items-center justify-center rounded-lg border cursor-pointer ${icon === key ? "border-primary-gold bg-primary-gold text-primary-black" : "border-primary-gold/15 text-primary-gold/70 hover:border-primary-gold/45 hover:text-primary-gold"}`}
            >
              <QuickIcon icon={key} size={16} />
            </button>
          ))}
        </div>
      </div>

      {/* 3. Prévia */}
      <div className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-secondary-black/50 p-3">
        <span className="text-[11px] uppercase tracking-wider text-primary-gold/50">Prévia</span>
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex h-9 items-center gap-1.5 rounded-full border border-primary-gold/25 bg-secondary-black/70 px-3.5 text-[12.5px] font-medium text-primary-gold/80">
            <QuickIcon icon={icon || undefined} size={13} className="opacity-80" />
            {shownLabel}
          </span>
          {valid && (
            <span className={`text-xs ${matches.length ? "text-primary-gold/70" : "text-orange-300"}`}>
              {matches.length} {matches.length === 1 ? "jogo hoje" : "jogos hoje"}
            </span>
          )}
        </div>
        {!valid && <span className="text-xs text-primary-gold/45">{rules.length ? "Complete as condições para ver os jogos." : "Escolha uma ideia ou uma condição acima."}</span>}
        {valid && matches.length > 0 && (
          <span className="text-xs leading-relaxed text-primary-gold/55">
            {matches
              .slice(0, 8)
              .map((game) => game.name)
              .join(", ")}
            {matches.length > 8 && ` e mais ${matches.length - 8}`}
          </span>
        )}
        {valid && matches.length === 0 && (
          <span className="text-xs text-orange-300/90">Nenhum jogo hoje: no site, o atalho fica escondido até algum jogo se encaixar.</span>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        {onDelete ? (
          confirmDelete ? (
            <span className="flex items-center gap-2 text-xs text-primary-gold/70">
              Apagar este atalho?
              <button type="button" onClick={onDelete} className="rounded-lg bg-invalid-color/90 px-3 py-1.5 font-semibold text-primary-white hover:bg-invalid-color cursor-pointer">
                Apagar
              </button>
              <button type="button" onClick={() => setConfirmDelete(false)} className="px-2 py-1.5 hover:text-primary-gold cursor-pointer">
                Não
              </button>
            </span>
          ) : (
            <button type="button" onClick={() => setConfirmDelete(true)} className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-primary-gold/55 hover:text-invalid-color cursor-pointer">
              <LuTrash2 size={14} /> Apagar atalho
            </button>
          )
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          <button type="button" onClick={onCancel} className="h-9 rounded-lg px-3 text-xs text-primary-gold/65 hover:text-primary-gold cursor-pointer">
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!valid}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-primary-gold px-4 text-xs font-semibold text-primary-black transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            {initial ? "Salvar atalho" : (
              <>
                <LuPlus size={14} /> Adicionar atalho
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
