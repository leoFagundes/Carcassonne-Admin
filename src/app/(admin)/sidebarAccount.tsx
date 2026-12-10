"use client";

/**
 * Quem está logado, no pé do menu lateral. Abre Minha conta (foto, nome,
 * senha e sessão). Quem começou a Lenda da Muralha vê um selo de cera ao lado
 * do nome: um link à parte para /lenda (não abre Minha conta), aceso depois
 * que a lenda termina.
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LuChevronRight } from "react-icons/lu";
import AdminAvatar from "@/components/adminAvatar";
import WaxSeal from "@/components/lenda/waxSeal";
import { useLenda } from "@/contexts/lendaProvider";
import { hasAchievement } from "@/lenda/core";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { adminDisplayName } from "@/utils/adminName";

export const ACCOUNT_PATH = "/minha-conta";
const LENDA_PATH = "/lenda";

export default function SidebarAccount({ onNavigate }: { onNavigate?: () => void }) {
  const { ready, uid, me } = usePermissions();
  const { started, progress } = useLenda();
  const router = useRouter();
  const pathname = usePathname();
  if (!ready || !uid) return null;

  const label = adminDisplayName({ name: me.name, email: me.email, id: uid });
  const active = pathname === ACCOUNT_PATH;
  const finished = !!progress?.finishedAt || !!hasAchievement(me.achievements);
  const inLenda = pathname === LENDA_PATH;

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
        {/* lugar do selo (o link fica por cima, fora do botão) */}
        {started && <span aria-hidden="true" className="w-5 shrink-0" />}
        <LuChevronRight size={14} className="shrink-0 text-primary-gold/30 transition-colors group-hover:text-primary-gold/70" />
      </button>

      {started && (
        <Link
          href={LENDA_PATH}
          onClick={() => onNavigate?.()}
          aria-label="A Lenda da Muralha"
          title="A Lenda da Muralha"
          aria-current={inLenda ? "page" : undefined}
          className="group/seal absolute right-7 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-gold"
        >
          {/* cera prensada na borda do cartão: inclinada, com sombra curta; acende quando a lenda termina */}
          <span
            className={`block -rotate-[10deg] transition-[rotate,scale,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover/seal:-rotate-[4deg] motion-safe:group-hover/seal:scale-110 ${
              finished || inLenda ? "opacity-100" : "opacity-80 group-hover/seal:opacity-100"
            }`}
            style={{ filter: "drop-shadow(0 1.5px 1.5px rgba(0,0,0,0.55))" }}
          >
            <WaxSeal size={20} lit={finished} className="block" />
          </span>
        </Link>
      )}
    </div>
  );
}
