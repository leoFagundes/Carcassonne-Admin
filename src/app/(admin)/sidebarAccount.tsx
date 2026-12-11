"use client";

/**
 * Quem está logado, no pé do menu lateral. Abre Minha conta (foto, nome,
 * senha e sessão).
 */
import { usePathname, useRouter } from "next/navigation";
import { LuChevronRight } from "react-icons/lu";
import AdminAvatar from "@/components/adminAvatar";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { adminDisplayName } from "@/utils/adminName";

export const ACCOUNT_PATH = "/minha-conta";

export default function SidebarAccount({ onNavigate }: { onNavigate?: () => void }) {
  const { ready, uid, me } = usePermissions();
  const router = useRouter();
  const pathname = usePathname();
  if (!ready || !uid) return null;

  const label = adminDisplayName({ name: me.name, email: me.email, id: uid });
  const active = pathname === ACCOUNT_PATH;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          router.push(ACCOUNT_PATH);
          onNavigate?.();
        }}
        title="Minha conta"
        aria-current={active ? "page" : undefined}
        className={`group flex w-full cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
          active ? "border-primary-gold/25 bg-primary-gold/10" : "border-transparent hover:border-primary-gold/15 hover:bg-primary-gold/5"
        }`}
      >
        <AdminAvatar name={me.name} email={me.email} photoUrl={me.photoUrl} size={32} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate text-[13px] font-semibold text-primary-gold/85">{label}</span>
          <span className={`truncate text-[10px] ${me.name ? "text-primary-gold/35" : "text-orange-300/80"}`}>{me.name ? me.email : "Sem nome: toque para definir"}</span>
        </span>
        <LuChevronRight size={14} className="shrink-0 text-primary-gold/30 transition-colors group-hover:text-primary-gold/70" />
      </button>
    </div>
  );
}
