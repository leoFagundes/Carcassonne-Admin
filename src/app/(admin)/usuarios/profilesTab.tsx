"use client";

import { useState } from "react";
import { LuCopy, LuCrown, LuInfo, LuPencil, LuPlus, LuShieldCheck, LuTrash2 } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { useConfirm } from "@/contexts/confirmProvider";
import { ALL_PERMISSIONS, PROFILE_COLORS, type PermissionProfile } from "@/permissions/catalog";
import PermissionProfileRepository from "@/services/repositories/PermissionProfileRepository";
import ProfileEditor, { SectionChips, type ProfileDraft } from "./profileEditor";

const EMPTY: ProfileDraft = { id: "", name: "", description: "", color: PROFILE_COLORS[0], permissions: [] };

/** Perfis de permissão: a lista e o editor. Só quem tem "Perfis de permissão" cria, edita e apaga. */
export default function ProfilesTab({
  profiles,
  usage,
  canEdit,
  ownProfileId,
}: {
  profiles: PermissionProfile[];
  /** Quantas pessoas usam cada perfil. */
  usage: ReadonlyMap<string, number>;
  canEdit: boolean;
  /** O perfil que a própria pessoa usa: ela não edita nem apaga (só master ou acesso total). */
  ownProfileId: string | null;
}) {
  const { addAlert } = useAlert();
  const ask = useConfirm();
  const [editing, setEditing] = useState<ProfileDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async (d: ProfileDraft) => {
    setSaving(true);
    try {
      if (d.id) await PermissionProfileRepository.update(d.id, d);
      else await PermissionProfileRepository.create(d);
      addAlert(d.id ? `Perfil “${d.name.trim()}” salvo.` : `Perfil “${d.name.trim()}” criado.`);
      setEditing(null);
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível salvar o perfil. Confira se você tem a permissão “Perfis de permissão”.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (p: PermissionProfile) => {
    const n = usage.get(p.id) ?? 0;
    if (n > 0) {
      addAlert(`“${p.name}” está em uso por ${n} ${n === 1 ? "pessoa" : "pessoas"}. Troque o perfil delas na aba Usuários antes de apagar.`);
      return;
    }
    if (!(await ask({ title: `Apagar o perfil “${p.name}”?`, message: "Não dá para desfazer.", confirmLabel: "Apagar", danger: true }))) return;
    try {
      await PermissionProfileRepository.remove(p.id);
      addAlert(`Perfil “${p.name}” apagado.`);
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível apagar o perfil.");
    }
  };

  if (editing) {
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 pb-6">
        <h2 className="text-lg font-semibold text-primary-gold">{editing.id ? `Editar “${editing.name}”` : "Novo perfil de permissão"}</h2>
        <ProfileEditor
          key={editing.id || "novo"}
          initial={editing}
          others={profiles}
          usedBy={editing.id ? usage.get(editing.id) ?? 0 : 0}
          saving={saving}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="max-w-lg text-xs leading-relaxed text-primary-gold/55">
          Cada perfil diz o que a pessoa pode ver e fazer no admin. Escolha o perfil de cada um na aba <strong className="text-primary-gold/80">Usuários</strong>.
        </p>
        {canEdit && (
          <button
            type="button"
            onClick={() => setEditing({ ...EMPTY, color: PROFILE_COLORS[profiles.length % PROFILE_COLORS.length] })}
            className="flex h-10 items-center gap-1.5 rounded-xl bg-primary-gold px-4 text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90"
          >
            <LuPlus size={16} /> Novo perfil
          </button>
        )}
      </div>

      {/* Os dois acessos fixos, que não são perfis */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex items-start gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3">
          <LuCrown size={17} className="mt-0.5 shrink-0 text-primary-gold" />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-primary-gold">Master</span>
            <span className="text-[11px] leading-snug text-primary-gold/50">Acesso máximo, sempre. Não dá para limitar nem trocar o perfil de um master.</span>
          </span>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3">
          <LuShieldCheck size={17} className="mt-0.5 shrink-0 text-primary-gold/70" />
          <span className="flex flex-col gap-0.5">
            <span className="text-sm font-semibold text-primary-gold">Acesso total (sem perfil)</span>
            <span className="text-[11px] leading-snug text-primary-gold/50">Quem não tem perfil pode tudo, como antes dos perfis existirem.</span>
          </span>
        </div>
      </div>

      {profiles.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-2xl border border-dashed border-primary-gold/25 px-6 py-10 text-center">
          <LuShieldCheck size={28} className="text-primary-gold/50" />
          <span className="text-sm font-semibold text-primary-gold/80">Nenhum perfil ainda</span>
          <span className="max-w-sm text-xs text-primary-gold/50">
            Crie perfis como “Atendimento” ou “Aluguel” para que cada pessoa veja só o que precisa. Dá para começar de um modelo pronto.
          </span>
        </div>
      ) : (
        <ul className="flex flex-col gap-2">
          {profiles.map((p) => {
            const n = usage.get(p.id) ?? 0;
            return (
              <li key={p.id} className="flex flex-col gap-2.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/45 p-4 sm:flex-row sm:items-start">
                <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: p.color }} />
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-bold text-primary-gold">{p.name}</span>
                    {p.id === ownProfileId && (
                      <span className="rounded-full bg-primary-gold px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-primary-black">seu perfil</span>
                    )}
                    <span className="text-[11px] text-primary-gold/45">
                      {p.permissions.length} de {ALL_PERMISSIONS.length} permissões · {n === 0 ? "ninguém usa" : `${n} ${n === 1 ? "pessoa" : "pessoas"}`}
                    </span>
                  </span>
                  {p.description && <span className="text-xs text-primary-gold/60">{p.description}</span>}
                  <SectionChips permissions={p.permissions} />
                </div>
                {canEdit && p.id === ownProfileId && (
                  <span className="shrink-0 self-center text-[11px] text-primary-gold/45" title="Para ninguém aumentar o próprio acesso">
                    Só outra pessoa edita o seu perfil
                  </span>
                )}
                {canEdit && p.id !== ownProfileId && (
                  <div className="flex shrink-0 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditing(p)}
                      className="flex items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3 py-1.5 text-xs font-semibold text-primary-gold/80 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
                    >
                      <LuPencil size={13} /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditing({ id: "", name: `${p.name} (cópia)`.slice(0, 40), description: p.description, color: p.color, permissions: p.permissions })}
                      title="Duplicar"
                      aria-label={`Duplicar ${p.name}`}
                      className="flex items-center rounded-lg border border-primary-gold/15 p-2 text-primary-gold/55 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
                    >
                      <LuCopy size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(p)}
                      title={n ? "Em uso: troque o perfil das pessoas antes" : "Apagar"}
                      aria-label={`Apagar ${p.name}`}
                      className="flex items-center rounded-lg border border-primary-gold/15 p-2 text-primary-gold/55 transition-colors hover:border-invalid-color/40 hover:text-invalid-color"
                    >
                      <LuTrash2 size={13} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!canEdit && (
        <div className="flex items-start gap-2 rounded-lg border border-primary-gold/10 bg-primary-gold/[0.03] px-3 py-2.5 text-xs leading-relaxed text-primary-gold/45">
          <LuInfo size={14} className="mt-0.5 shrink-0" />
          Seu perfil mostra os perfis, mas não deixa criar ou editar. Isso precisa da permissão “Perfis de permissão”.
        </div>
      )}
    </div>
  );
}
