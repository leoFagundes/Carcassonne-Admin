"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { IconType } from "react-icons";
import {
  LuCalendar,
  LuCheck,
  LuDices,
  LuExternalLink,
  LuLink2,
  LuMap,
  LuMinus,
  LuMusic,
  LuPackage,
  LuPizza,
  LuSearch,
  LuSettings,
  LuTrophy,
  LuUsers,
  LuWallet,
  LuReceiptText,
  LuX,
} from "react-icons/lu";
import {
  ALL_PERMISSIONS,
  PERMISSION_SECTIONS,
  PROFILE_COLORS,
  PROFILE_TEMPLATES,
  permissionDef,
  profileProblems,
  sectionState,
  togglePermission,
  toggleSection,
  type Permission,
  type PermissionProfile,
  type SectionId,
} from "@/permissions/catalog";

export const SECTION_ICONS: Record<SectionId, IconType> = {
  reservas: LuCalendar,
  mapa: LuMap,
  aluguel: LuPackage,
  caixa: LuWallet,
  pedidos: LuReceiptText,
  cardapio: LuPizza,
  colecao: LuDices,
  eventos: LuTrophy,
  musicas: LuMusic,
  links: LuExternalLink,
  configuracoes: LuSettings,
  usuarios: LuUsers,
};

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Caixinha de verdade (com o estado "algumas" da área). */
function Box({ state }: { state: "all" | "some" | "none" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border transition-colors ${
        state === "none" ? "border-primary-gold/35 bg-primary-black/40" : "border-primary-gold bg-primary-gold text-primary-black"
      }`}
    >
      {state === "all" && <LuCheck size={13} strokeWidth={3.5} />}
      {state === "some" && <LuMinus size={13} strokeWidth={3.5} />}
    </span>
  );
}

export type ProfileDraft = Pick<PermissionProfile, "id" | "name" | "description" | "color" | "permissions">;

/**
 * Formulário do perfil: nome, descrição, cor e as permissões, área por área.
 * Marcar uma ação marca o "ver" da área; tirar o "ver" tira as ações.
 */
export default function ProfileEditor({
  initial,
  others,
  usedBy,
  saving,
  onSave,
  onCancel,
}: {
  initial: ProfileDraft;
  /** Os outros perfis (para não repetir o nome e para copiar). */
  others: PermissionProfile[];
  /** Quantas pessoas usam este perfil (mudanças valem para elas na hora). */
  usedBy: number;
  saving: boolean;
  onSave: (draft: ProfileDraft) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ProfileDraft>(initial);
  const [query, setQuery] = useState("");
  const [tried, setTried] = useState(false);
  const isNew = !initial.id;
  const problems = profileProblems(draft, others);
  const set = (patch: Partial<ProfileDraft>) => setDraft((d) => ({ ...d, ...patch }));
  const perms = draft.permissions;

  const q = fold(query.trim());
  const sections = useMemo(
    () =>
      PERMISSION_SECTIONS.map((s) => ({
        ...s,
        shown: s.permissions.filter((p) => !q || fold(`${s.title} ${p.label} ${p.description}`).includes(q)),
      })).filter((s) => s.shown.length > 0),
    [q],
  );

  const save = () => {
    setTried(true);
    if (!problems.length) onSave(draft);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Nome, descrição e cor */}
      <div className="flex flex-col gap-3 rounded-2xl border border-primary-gold/20 bg-secondary-black/50 p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/50">Nome do perfil</span>
            <input
              value={draft.name}
              maxLength={40}
              onChange={(e) => set({ name: e.target.value })}
              placeholder="Ex.: Atendimento, Gerente, Bar"
              className="h-10 rounded-xl border border-primary-gold/20 bg-primary-black/60 px-3 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/60"
            />
          </label>
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/50">Cor</span>
            <div role="radiogroup" aria-label="Cor do perfil" className="flex h-10 items-center gap-1.5">
              {PROFILE_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={draft.color === c}
                  aria-label={`Cor ${c}`}
                  onClick={() => set({ color: c })}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${draft.color === c ? "scale-110 border-white" : "border-transparent hover:scale-105"}`}
                  style={{ background: c }}
                />
              ))}
            </div>
          </div>
        </div>
        <label className="flex flex-col gap-1">
          <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/50">
            Descrição <span className="normal-case tracking-normal text-primary-gold/30">(opcional)</span>
          </span>
          <input
            value={draft.description}
            maxLength={200}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Para quem é este perfil e o que a pessoa faz"
            className="h-10 rounded-xl border border-primary-gold/20 bg-primary-black/60 px-3 text-sm text-primary-gold outline-none placeholder:text-primary-gold/30 focus:border-primary-gold/60"
          />
        </label>

        {/* Atalhos para começar */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-primary-gold/45">{isNew ? "Começar de um modelo:" : "Copiar permissões de:"}</span>
          {isNew &&
            PROFILE_TEMPLATES.map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() => set({ permissions: t.permissions, ...(draft.name.trim() ? {} : { name: t.name, description: t.description, color: t.color }) })}
                className="rounded-full border border-primary-gold/25 px-2.5 py-0.5 text-[11px] font-semibold text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
              >
                {t.name}
              </button>
            ))}
          {others
            .filter((o) => o.id !== draft.id)
            .map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => set({ permissions: o.permissions })}
                className="flex items-center gap-1 rounded-full border border-primary-gold/15 px-2.5 py-0.5 text-[11px] text-primary-gold/60 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
              >
                <span className="h-2 w-2 rounded-full" style={{ background: o.color }} /> {o.name}
              </button>
            ))}
          <span className="mx-1 h-3 w-px bg-primary-gold/15" />
          <button type="button" onClick={() => set({ permissions: ALL_PERMISSIONS.map((p) => p.key) })} className="text-[11px] text-primary-gold/55 hover:text-primary-gold">
            Marcar tudo
          </button>
          <button type="button" onClick={() => set({ permissions: [] })} className="text-[11px] text-primary-gold/55 hover:text-primary-gold">
            Limpar
          </button>
        </div>
      </div>

      {/* Busca e contagem */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex h-10 w-full min-w-0 items-center gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/70 px-3 focus-within:border-primary-gold/60 sm:w-auto sm:max-w-sm sm:flex-1">
          <LuSearch size={15} className="shrink-0 text-primary-gold/50" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Procurar permissão (ex.: cancelar, PDF)"
            className="min-w-0 flex-1 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/35"
          />
          {query && (
            <button type="button" onClick={() => setQuery("")} aria-label="Limpar a busca" className="text-primary-gold/50 hover:text-primary-gold">
              <LuX size={14} />
            </button>
          )}
        </label>
        <span className="ml-auto text-xs text-primary-gold/55">
          <strong className="text-primary-gold">{perms.length}</strong> de {ALL_PERMISSIONS.length} permissões marcadas
        </span>
      </div>

      {/* As áreas */}
      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        {sections.map((s) => {
          const Icon = SECTION_ICONS[s.id];
          const state = sectionState(perms, s.id);
          const total = s.permissions.length;
          const on = s.permissions.filter((p) => perms.includes(p.key)).length;
          return (
            <section
              key={s.id}
              className={`flex flex-col overflow-hidden rounded-2xl border transition-colors ${state === "none" ? "border-primary-gold/12 bg-secondary-black/35" : "border-primary-gold/35 bg-secondary-black/60"}`}
            >
              <button
                type="button"
                onClick={() => set({ permissions: toggleSection(perms, s.id, state !== "all") })}
                aria-label={`${state === "all" ? "Desmarcar" : "Marcar"} a área ${s.title} inteira`}
                className="flex items-center gap-3 border-b border-primary-gold/10 px-4 py-3 text-left transition-colors hover:bg-primary-gold/[0.04]"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-gold/10 text-primary-gold">
                  <Icon size={18} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-sm font-bold text-primary-gold">{s.title}</span>
                  <span className="truncate text-[11px] text-primary-gold/50">{s.description}</span>
                </span>
                <span className="shrink-0 text-[11px] font-semibold text-primary-gold/55">
                  {on}/{total}
                </span>
                <Box state={state} />
              </button>
              <ul className="flex flex-col py-1">
                {s.shown.map((p) => {
                  const checked = perms.includes(p.key);
                  const req = "requires" in p ? (p.requires as Permission) : undefined;
                  return (
                    <li key={p.key}>
                      <label className={`flex cursor-pointer items-start gap-3 px-4 py-2 transition-colors hover:bg-primary-gold/[0.04] ${req ? "pl-9" : ""}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => set({ permissions: togglePermission(perms, p.key, e.target.checked) })}
                          className="peer sr-only"
                        />
                        <span className="mt-0.5 rounded-[5px] peer-focus-visible:ring-2 peer-focus-visible:ring-primary-gold/70">
                          <Box state={checked ? "all" : "none"} />
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className={`text-[13px] font-semibold ${checked ? "text-primary-gold" : "text-primary-gold/70"}`}>{p.label}</span>
                          <span className="text-[11px] leading-snug text-primary-gold/45">{p.description}</span>
                          {req && !checked && (
                            <span className="mt-0.5 flex items-center gap-1 text-[10px] text-primary-gold/35">
                              <LuLink2 size={10} /> marca junto “{permissionDef(req).label}”
                            </span>
                          )}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {sections.length === 0 && <p className="py-6 text-center text-sm text-primary-gold/50 xl:col-span-2">Nenhuma permissão com esse nome.</p>}
      </div>

      {/* Salvar */}
      <div className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 rounded-2xl border border-primary-gold/25 bg-primary-black/95 p-3 backdrop-blur sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col text-xs">
          {tried && problems.length > 0 ? (
            problems.map((m) => (
              <span key={m} className="text-invalid-color">
                {m}
              </span>
            ))
          ) : (
            <span className="text-primary-gold/55">
              {usedBy > 0
                ? `Usado por ${usedBy} ${usedBy === 1 ? "pessoa" : "pessoas"}: as mudanças valem para ${usedBy === 1 ? "ela" : "elas"} na hora.`
                : "Depois de salvar, escolha este perfil para as pessoas na aba Usuários."}
            </span>
          )}
        </div>
        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="h-10 rounded-xl border border-primary-gold/25 px-4 text-sm text-primary-gold/75 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="h-10 rounded-xl bg-primary-gold px-5 text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90 disabled:opacity-60"
          >
            {saving ? "Salvando…" : isNew ? "Criar perfil" : "Salvar perfil"}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Resumo das áreas do perfil em pílulas (cheia = tudo; vazada = parte). */
export function SectionChips({ permissions }: { permissions: readonly Permission[] }): ReactNode {
  return (
    <span className="flex flex-wrap gap-1">
      {PERMISSION_SECTIONS.map((s) => {
        const st = sectionState(permissions, s.id);
        if (st === "none") return null;
        const Icon = SECTION_ICONS[s.id];
        return (
          <span
            key={s.id}
            title={st === "all" ? `${s.title}: tudo` : `${s.title}: parte`}
            className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              st === "all" ? "bg-primary-gold/15 text-primary-gold" : "border border-dashed border-primary-gold/30 text-primary-gold/65"
            }`}
          >
            <Icon size={10} /> {s.title}
          </span>
        );
      })}
    </span>
  );
}
