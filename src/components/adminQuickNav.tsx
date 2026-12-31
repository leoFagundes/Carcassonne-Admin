"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ComponentType, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { onAuthStateChanged } from "firebase/auth";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "framer-motion";
import {
  LuArrowRight,
  LuCalendarPlus,
  LuCalendarSearch,
  LuCalendarX,
  LuDices,
  LuGamepad2,
  LuInfo,
  LuLayoutDashboard,
  LuLink,
  LuMap,
  LuMusic,
  LuQrCode,
  LuShieldCheck,
  LuTrophy,
  LuUtensils,
  LuX,
} from "react-icons/lu";
import { afterLayersClose, useBackToClose } from "@/components/useBackToClose";
import { auth } from "@/services/firebaseConfig";
import AdminRepository from "@/services/repositories/AdminRepository";
import EventRepository from "@/services/repositories/EventRepository";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { adminSessionExpired, lastAdminPath } from "@/utils/adminReturn";
import { adminPageLabel } from "@/utils/adminMenu";
import { getLucideIcon } from "@/utils/utilFunctions";
import { useScrollLock } from "@/components/showcase/scrollLock";
import PageQrOverlay, { pageQrUrl } from "@/components/pageQrOverlay";
import type { SiteArea } from "@/types";
import { siteAreaOff } from "@/utils/clientView";

// Mesma chave do prazo da sessão do admin (sessionTimer.tsx)
const SESSION_EXPIRES_KEY = "session_expires_at";
// Já conferido nesta aba: não lê o banco de novo a cada página aberta
const CHECKED_KEY = "carcassonne-admin-return:";

type IconType = ComponentType<{ size?: number; className?: string }>;
type SitePage = { href: string; label: string; icon: IconType; area?: SiteArea; music?: boolean };

/** Páginas do site, na ordem do painel. `area`: pode estar desligada em Configurações → Geral. */
const SITE_PAGES: SitePage[] = [
  { href: "/clientMenu", label: "Cardápio", icon: LuUtensils, area: "cardapio" },
  { href: "/reserve", label: "Reservar", icon: LuCalendarPlus, area: "reservas" },
  { href: "/minhas-reservas", label: "Consultar / Editar reserva", icon: LuCalendarSearch, area: "reservas" },
  { href: "/cancelreserve", label: "Cancelar reserva", icon: LuCalendarX, area: "reservas" },
  { href: "/clientCollection", label: "Ludoteca", icon: LuDices, area: "ludoteca" },
  { href: "/salao", label: "Mapa do salão", icon: LuMap, area: "salao" },
  { href: "/aluguel", label: "Aluguel de jogos", icon: LuGamepad2 },
  { href: "/clientMusicRecommendation", label: "Recomendar música", icon: LuMusic, music: true },
  { href: "/linktree", label: "Links", icon: LuLink },
  { href: "/rulesAndRegulations", label: "Contato e regulamentos", icon: LuInfo },
];

type QuickEvent = { id: string; name: string; icon?: string };

async function isAdmin(uid: string): Promise<boolean> {
  try {
    if (sessionStorage.getItem(CHECKED_KEY + uid) === "1") return true;
  } catch {
    // segue para a leitura
  }
  try {
    const ok = !!(await AdminRepository.getAdmin(uid));
    if (ok) sessionStorage.setItem(CHECKED_KEY + uid, "1");
    return ok;
  } catch {
    return false;
  }
}

/** Admin logado neste aparelho, com a sessão no prazo? (sem login, nenhuma leitura no banco) */
function useAdminSession(): boolean {
  const [admin, setAdmin] = useState(false);
  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        if (!user || !user.emailVerified) return setAdmin(false);
        let expired = false;
        try {
          expired = adminSessionExpired(localStorage.getItem(SESSION_EXPIRES_KEY));
        } catch {
          // sem armazenamento: vale o login
        }
        setAdmin(!expired && (await isAdmin(user.uid)));
      }),
    [],
  );
  return admin;
}

const isHere = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/** Nome da página aberta, para o QR: o do painel, o do evento ou o da aba do navegador. */
function currentPageLabel(pathname: string, events: QuickEvent[] | null): string {
  const page = SITE_PAGES.find((p) => isHere(pathname, p.href));
  if (page) return page.label;
  const event = events?.find((e) => pathname === `/clientEventos/${e.id}`);
  if (event) return event.name;
  return document.title.split(" · ")[0]?.trim() || "Esta página";
}


const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * Atalhos do admin nas páginas do cliente: um botão no canto de baixo à esquerda,
 * só para quem está com a sessão do admin ativa neste aparelho. Tocado, abre um painel
 * com todas as páginas do site e a volta para a última página do admin aberta.
 */
export default function AdminQuickNav() {
  const admin = useAdminSession();
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const configs = useSiteConfig();
  const reduce = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [adminHref, setAdminHref] = useState("/myreserves");
  const [events, setEvents] = useState<QuickEvent[] | null>(null);
  // QR code da página: fechado até tocar no botão do painel
  const [qr, setQr] = useState<{ label: string; url: string } | null>(null);
  const closeQr = useCallback(() => setQr(null), []);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  // Trava a rolagem e pausa as animações do tema enquanto o painel está aberto
  useScrollLock(open);

  useEffect(() => setMounted(true), []);

  useBackToClose(open, () => setOpen(false), { esc: false });

  // Trocou de página: fecha o painel e o QR
  useEffect(() => {
    setOpen(false);
    setQr(null);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    setAdminHref(lastAdminPath());
    // Eventos ativos: lidos só na primeira abertura
    if (events === null) {
      EventRepository.getAll()
        .then((all) => setEvents(all.filter((e) => e.isActive).map((e) => ({ id: e.id, name: e.name, icon: e.icon }))))
        .catch(() => setEvents([]));
    }
    const frame = requestAnimationFrame(() => panel.current?.querySelector<HTMLElement>("a")?.focus({ preventScroll: true }));
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, events]);

  if (!admin || !mounted) return null;

  const adminLabel = adminPageLabel(adminHref.split("?")[0]);
  const eventsOff = !!configs?.disabledAreas?.eventos;

  // Só transformação e transparência (nada de desfoque): roda liso mesmo com o tema animando atrás
  const item: Variants = reduce
    ? { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.15 } } }
    : {
        hidden: { opacity: 0, y: 10 },
        show: { opacity: 1, y: 0, transition: { duration: 0.26, ease: EASE } },
      };
  const list: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduce ? 0 : 0.018, delayChildren: reduce ? 0 : 0.06 } },
  };

  const close = (focusTrigger = false) => {
    setOpen(false);
    if (focusTrigger) trigger.current?.focus();
  };

  /** Fecha o painel e abre a página (Ctrl/Shift + clique: nova aba, como todo link). */
  const go = (href: string) => (e: MouseEvent) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    close();
    afterLayersClose(() => router.push(href));
  };

  const tile = (key: string, href: string, label: string, Icon: IconType, off: boolean) => {
    const here = isHere(pathname, href);
    return (
      <motion.li key={key} variants={item}>
        <Link
          href={href}
          onClick={go(href)}
          aria-current={here ? "page" : undefined}
          className={`group flex h-full min-h-[3.25rem] items-center gap-2.5 rounded-xl border px-3 py-2 text-[13px] leading-tight transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary-gold/60 ${
            here
              ? "border-primary-gold/55 bg-primary-gold/[0.12] text-primary-gold"
              : "border-primary-gold/12 bg-white/[0.02] text-primary-white/85 hover:border-primary-gold/35 hover:bg-primary-gold/[0.06] hover:text-primary-gold"
          }`}
        >
          <Icon size={16} className={`shrink-0 ${here ? "text-primary-gold" : "text-primary-gold/70 group-hover:text-primary-gold"}`} />
          <span className="flex min-w-0 flex-col">
            <span className="line-clamp-2">{label}</span>
            {(here || off) && (
              <span className={`text-[10px] uppercase tracking-wider ${here ? "text-primary-gold/70" : "text-orange-300/80"}`}>
                {here ? "Aberta agora" : "Desligada"}
              </span>
            )}
          </span>
        </Link>
      </motion.li>
    );
  };

  return createPortal(
    <>
      {/* Canto de baixo à esquerda, na altura dos botões flutuantes da direita.
          Sobe sozinho se a página tiver algo preso nesse canto (data-dock-left, globals.css). */}
      <motion.button
        ref={trigger}
        type="button"
        aria-label="Atalhos do admin"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.9 }}
        animate={open ? { opacity: 0, y: 0, scale: reduce ? 1 : 0.9 } : { opacity: 1, y: 0, scale: 1 }}
        transition={reduce ? { duration: 0.15 } : { type: "spring", stiffness: 500, damping: 34 }}
        whileTap={reduce ? undefined : { scale: 0.94 }}
        style={{ pointerEvents: open ? "none" : "auto" }}
        className="admin-quick-anchor fixed left-3 floating-bottom z-[45] flex h-12 cursor-pointer items-center gap-2 rounded-xl border border-primary-gold/45 bg-[#141210]/95 pl-3 pr-3.5 text-primary-gold shadow-[0_8px_22px_rgba(0,0,0,0.55)] hover:border-primary-gold/70"
      >
        <span className="relative flex">
          <LuShieldCheck size={18} />
          {/* Sessão ativa */}
          <span aria-hidden="true" className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-emerald-400 ring-2 ring-[#141210]" />
        </span>
        <span className="text-sm font-medium">Admin</span>
      </motion.button>

      <AnimatePresence>
        {open && (
          <>
            {/* Véu sem desfoque: desfocar o tema animando por baixo é o que mais pesa no celular */}
            <motion.div
              key="admin-quick-backdrop"
              aria-hidden="true"
              onClick={() => close()}
              className="fixed inset-0 z-[70] bg-black/65"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, transition: { duration: 0.2 } }}
              exit={{ opacity: 0, transition: { duration: 0.18 } }}
            />
            <div className="pointer-events-none fixed inset-3 z-[71] flex items-end justify-start [padding-bottom:env(safe-area-inset-bottom)] [padding-top:env(safe-area-inset-top)]">
              <motion.div
                key="admin-quick-panel"
                ref={panel}
                role="dialog"
                aria-modal="true"
                aria-label="Atalhos do admin"
                // Cresce a partir do botão, no canto de baixo à esquerda
                style={{ transformOrigin: "bottom left", willChange: "transform, opacity" }}
                initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.9, y: 14 }}
                animate={
                  reduce
                    ? { opacity: 1, transition: { duration: 0.15 } }
                    : { opacity: 1, scale: 1, y: 0, transition: { type: "spring", stiffness: 460, damping: 38, mass: 0.8 } }
                }
                exit={
                  reduce
                    ? { opacity: 0, transition: { duration: 0.12 } }
                    : { opacity: 0, scale: 0.94, y: 10, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } }
                }
                className="modal-skin pointer-events-auto flex max-h-full w-[min(22rem,100%)] flex-col overflow-hidden rounded-[20px] border border-primary-gold/25 bg-[#161412] shadow-[0_24px_60px_rgba(0,0,0,0.6)]"
              >
                <motion.div
                  variants={list}
                  initial="hidden"
                  animate="show"
                  className="flex flex-col gap-4 overflow-y-auto overscroll-contain p-4"
                >
                  <motion.div variants={item} className="flex items-start justify-between gap-3">
                    <div className="flex flex-col">
                      <span className="font-cinzel text-[11px] uppercase tracking-[0.25em] text-primary-gold/60">Atalhos do admin</span>
                      <span className="text-sm text-primary-white/90">Acesso rápido às páginas</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Fechar os atalhos"
                      onClick={() => close(true)}
                      className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/75 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
                    >
                      <LuX size={16} />
                    </button>
                  </motion.div>

                  <motion.p
                    variants={item}
                    className="flex gap-2 rounded-xl border border-primary-gold/15 bg-primary-gold/[0.05] px-3 py-2.5 text-xs leading-relaxed text-primary-white/70"
                  >
                    <LuShieldCheck size={15} className="mt-0.5 shrink-0 text-primary-gold/70" />
                    <span>
                      Este painel só aparece para quem está com a sessão do admin ativa neste aparelho. Clientes não
                      veem o botão nem os atalhos. Ao sair da conta ou quando a sessão expira, o botão some.
                    </span>
                  </motion.p>

                  <motion.div variants={item}>
                    <button
                      type="button"
                      onClick={() => {
                        setOpen(false);
                        setQr({ label: currentPageLabel(pathname, events), url: pageQrUrl(window.location.href) });
                      }}
                      className="group flex w-full cursor-pointer items-center gap-3 rounded-xl border border-primary-gold/25 bg-white/[0.02] px-3 py-2.5 text-left transition-colors hover:border-primary-gold/50 hover:bg-primary-gold/[0.06]"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-gold/10 text-primary-gold">
                        <LuQrCode size={18} />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col leading-tight">
                        <span className="text-sm text-primary-gold">QR code desta página</span>
                        <span className="text-xs text-primary-white/55">Para o cliente escanear com a câmera</span>
                      </span>
                      <LuArrowRight size={16} className="shrink-0 text-primary-gold/60 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  </motion.div>

                  <section className="flex flex-col gap-2">
                    <motion.h2 variants={item} className="text-[11px] uppercase tracking-[0.2em] text-primary-gold/55">
                      Páginas do site
                    </motion.h2>
                    <motion.ul variants={list} className="grid grid-cols-2 gap-2">
                      {SITE_PAGES.map((page) => tile(page.href, page.href, page.label, page.icon, siteAreaOff(configs, page)))}
                    </motion.ul>
                  </section>

                  {events && events.length > 0 && (
                    <section className="flex flex-col gap-2">
                      <motion.h2 variants={item} initial="hidden" animate="show" className="text-[11px] uppercase tracking-[0.2em] text-primary-gold/55">
                        Eventos ativos
                      </motion.h2>
                      <motion.ul variants={list} initial="hidden" animate="show" className="grid grid-cols-2 gap-2">
                        {events.map((event) =>
                          tile(
                            `event-${event.id}`,
                            `/clientEventos/${event.id}`,
                            event.name,
                            (getLucideIcon(event.icon ?? "") as IconType | null) ?? LuTrophy,
                            eventsOff,
                          ),
                        )}
                      </motion.ul>
                    </section>
                  )}
                </motion.div>

                {/* Ação principal embaixo, perto do polegar e de onde o botão estava */}
                <div className="border-t border-primary-gold/15 bg-[#121010] p-3">
                  <Link
                    href={adminHref}
                    onClick={go(adminHref)}
                    className="group flex items-center gap-3 rounded-xl bg-primary-gold px-4 py-3 text-primary-black outline-none transition-[filter,transform] hover:brightness-105 active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-primary-white/70"
                  >
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-black/10">
                      <LuLayoutDashboard size={19} />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col leading-tight">
                      <span className="text-sm font-semibold">Voltar ao admin</span>
                      <span className="truncate text-xs opacity-70">
                        {adminLabel ? `Continuar em ${adminLabel}` : "Área do administrador"}
                      </span>
                    </span>
                    <LuArrowRight size={18} className="shrink-0 transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>

      <AnimatePresence>{qr && <PageQrOverlay key="page-qr" label={qr.label} url={qr.url} onClose={closeQr} />}</AnimatePresence>
    </>,
    document.body,
  );
}
