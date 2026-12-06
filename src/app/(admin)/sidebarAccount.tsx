"use client";

/**
 * Quem está logado, no pé do menu lateral. A própria pessoa troca o nome aqui
 * (é o nome que aparece em Usuários e sai na comanda como garçom).
 */
import { useState } from "react";
import { LuPencil } from "react-icons/lu";
import AdminNameEditor from "@/components/adminNameEditor";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import AdminRepository from "@/services/repositories/AdminRepository";
import { adminDisplayName, adminInitials } from "@/utils/adminName";

export default function SidebarAccount() {
  const { ready, uid, me } = usePermissions();
  const { addAlert } = useAlert();
  const [editing, setEditing] = useState(false);
  if (!ready || !uid) return null;

  const label = adminDisplayName({ name: me.name, email: me.email, id: uid });

  if (editing) {
    return (
      <div className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/25 bg-primary-black/40 px-2.5 py-2">
        <span className="text-[10px] uppercase tracking-widest text-primary-gold/45">Nome</span>
        <AdminNameEditor
          compact
          initial={me.name ?? ""}
          label="Nome"
          onSave={async (name) => {
            await AdminRepository.setName(uid, name);
            addAlert(name ? `Nome salvo: ${name}.` : "Nome apagado.");
          }}
          onClose={() => setEditing(false)}
        />
        <span className="text-[10px] leading-snug text-primary-gold/40">Aparece em Usuários e na comanda impressa.</span>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title="Trocar o nome"
      className="group flex w-full cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-primary-gold/15 hover:bg-primary-gold/5"
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-primary-gold/25 bg-primary-black/60 text-[11px] font-bold text-primary-gold">
        {adminInitials({ name: me.name, email: me.email })}
      </span>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <span className="truncate text-[13px] font-semibold text-primary-gold/85">{label}</span>
        <span className={`truncate text-[10px] ${me.name ? "text-primary-gold/35" : "text-orange-300/80"}`}>{me.name ? me.email : "Sem nome: toque para definir"}</span>
      </span>
      <LuPencil size={12} className="shrink-0 text-primary-gold/30 transition-colors group-hover:text-primary-gold/70" />
    </button>
  );
}
