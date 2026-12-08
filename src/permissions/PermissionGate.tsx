"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { LuArrowRight, LuEye, LuHourglass, LuShieldOff } from "react-icons/lu";
import { canEditRoute, canOpenRoute, firstAllowedRoute, JUST_SIGNED_IN, landingAfterLogin, routeRule, ROUTE_ACCESS } from "./catalog";
import { usePermissions } from "./PermissionsProvider";
import ConstructionGate from "@/components/constructionGate";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { maintenancePage, visibleAdminPages } from "@/utils/adminMenu";

/** Ordem do menu: para onde mandar quem não pode abrir a página. */
export const ADMIN_ROUTE_ORDER = ["/myreserves", "/mapa", "/aluguel-admin", "/caixa", "/pedidos", "/collection", "/menu", "/musicRecommendation", "/links", "/eventos", "/add", "/carcassonne", "/usuarios", "/ajuda"];

const titleOf = (path: string) => ROUTE_ACCESS.find((r) => r.prefix === path)?.title ?? (path === "/ajuda" ? "Ajuda" : path);

/**
 * Em volta das páginas do admin: sem permissão, mostra um aviso no lugar da
 * página; só com permissão de ver, avisa no topo que mudanças não salvam.
 */
export default function PermissionGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { ready, access, can } = usePermissions();
  const allowed = canOpenRoute(pathname, can);
  const configs = useSiteConfig();
  // Primeiro as páginas do menu (na ordem escolhida), depois as ocultas
  const next = firstAllowedRoute(can, [...visibleAdminPages(configs?.adminMenu).map((p) => p.path), ...ADMIN_ROUTE_ORDER]);
  const maintenance = maintenancePage(pathname, configs?.adminMenu);

  // Depois do login cai em Reservas. Quem atende no salão vai direto para o Lançar
  // (só nessa hora); quem não vê reservas, para a primeira página liberada.
  const landed = useRef(false);
  useEffect(() => {
    if (!ready) return;
    if (sessionStorage.getItem(JUST_SIGNED_IN) === "1") {
      sessionStorage.removeItem(JUST_SIGNED_IN);
      const landing = landingAfterLogin(can);
      if (landing) {
        landed.current = true;
        if (pathname !== landing) router.replace(landing);
        return;
      }
    }
    if (landed.current) return;
    // "Sem acesso" fica na mensagem de boas-vindas (não tem para onde ir)
    if (!allowed && access.kind !== "none" && pathname === "/myreserves" && next !== pathname) router.replace(next);
  }, [ready, can, allowed, access.kind, pathname, next, router]);

  // Espera também as configurações: página em manutenção não aparece nem por um instante
  if (!ready || !configs) return null;

  if (!allowed) {
    const rule = routeRule(pathname);
    if (access.kind === "none") {
      return (
        <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
          <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-primary-gold/20 bg-secondary-black/70 p-6 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full border border-primary-gold/30 bg-primary-gold/10 text-primary-gold/80">
              <LuHourglass size={26} />
            </span>
            <div className="flex flex-col gap-1.5">
              <h1 className="text-lg font-semibold text-primary-gold">Seu acesso foi aprovado!</h1>
              <p className="text-sm leading-relaxed text-primary-gold/60">
                Falta só um administrador escolher o seu perfil, que diz o que você vai poder ver e fazer aqui. Assim que ele escolher, o menu aparece sozinho, sem
                precisar entrar de novo.
              </p>
            </div>
            <Link
              href="/ajuda"
              className="flex items-center gap-2 rounded-xl border border-primary-gold/40 px-4 py-2.5 text-sm font-semibold text-primary-gold transition-colors hover:bg-primary-gold/10"
            >
              Enquanto isso, abrir a Ajuda <LuArrowRight size={15} />
            </Link>
          </div>
        </div>
      );
    }
    return (
      <div className="flex min-h-[60vh] w-full items-center justify-center p-4">
        <div className="flex w-full max-w-md flex-col items-center gap-4 rounded-2xl border border-primary-gold/20 bg-secondary-black/70 p-6 text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full border border-primary-gold/30 bg-primary-gold/10 text-primary-gold/80">
            <LuShieldOff size={26} />
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-lg font-semibold text-primary-gold">Seu perfil não abre {rule?.title ? `“${rule.title}”` : "esta página"}</h1>
            <p className="text-sm text-primary-gold/60">
              {access.kind === "missing"
                ? "O perfil de permissão da sua conta foi apagado. Peça a um administrador para escolher outro em Usuários."
                : `Você está no perfil ${access.kind === "profile" ? `“${access.name}”` : ""}. Se precisar desta página, peça a um administrador para liberar em Usuários → Perfis de permissão.`}
            </p>
          </div>
          <Link
            href={next}
            className="flex items-center gap-2 rounded-xl bg-primary-gold px-4 py-2.5 text-sm font-semibold text-primary-black transition-colors hover:bg-primary-gold/90"
          >
            Ir para {titleOf(next)} <LuArrowRight size={15} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <>
      {!canEditRoute(pathname, can) && (
        <div role="status" className="mb-4 flex items-start gap-2 rounded-xl border border-primary-gold/25 bg-primary-gold/[0.06] px-3 py-2 text-xs text-primary-gold/75">
          <LuEye size={15} className="mt-0.5 shrink-0" />
          <span>
            <strong className="text-primary-gold">Só para ver.</strong> Seu perfil abre esta página, mas não deixa mudar nada aqui; o que você tentar salvar
            vai ser recusado.
          </span>
        </div>
      )}
      {maintenance ? (
        <ConstructionGate
          key={maintenance.path}
          title={`${maintenance.label} em manutenção`}
          description="Esta página está em manutenção. Para abrir mesmo assim, é preciso a senha de testes."
          storageKey={`maintenance:${maintenance.path}`}
        >
          {children}
        </ConstructionGate>
      ) : (
        children
      )}
    </>
  );
}
