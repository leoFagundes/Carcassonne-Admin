"use client";

import { startTransition, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LuBookOpen, LuCalendarCheck, LuHouse, LuRotateCw, LuTriangleAlert } from "react-icons/lu";

type Variant = "site" | "admin";

interface Props {
  error: Error & { digest?: string };
  reset: () => void;
  variant?: Variant;
  /** Sem o roteador do Next (erro no layout raiz): "Tentar de novo" recarrega a página. */
  hardReload?: boolean;
}

const SITE_LINKS = [
  { href: "/linktree", label: "Início", icon: LuHouse },
  { href: "/clientMenu", label: "Cardápio", icon: LuBookOpen },
  { href: "/reserve", label: "Reservar mesa", icon: LuCalendarCheck },
];

const TEXT: Record<Variant, string> = {
  site: "Esta página não carregou como deveria. Tentar de novo costuma resolver. Se continuar, os atalhos abaixo levam às outras áreas do site.",
  admin: "Esta tela não carregou como deveria. Tentar de novo costuma resolver. Se continuar, vale avisar quem cuida do sistema e passar o código abaixo.",
};

/** Tela de erro no visual do site, no lugar da página branca padrão. */
export default function ErrorScreen({ error, reset, variant = "site", hardReload = false }: Props) {
  const router = useRouter();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    console.error(error);
  }, [error]);

  const retry = () => {
    if (hardReload) {
      window.location.reload();
      return;
    }
    setRetrying(true);
    // Busca a página de novo no servidor e só então redesenha
    startTransition(() => {
      router.refresh();
      reset();
      setRetrying(false);
    });
  };

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&display=swap');
        .font-cinzel { font-family: 'Cinzel', serif; }
        .err-hex {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='100'%3E%3Cpath d='M28 66L0 50V16L28 0l28 16v34zm0 0l28 16v34l-28 16L0 116V82z' fill='none' stroke='%23e6c56b' stroke-opacity='0.03' stroke-width='1'/%3E%3C/svg%3E");
        }
        @keyframes err-in { from { opacity: 0; transform: translateY(16px); } to { opacity: 1; transform: none; } }
        .err-in { animation: err-in 0.5s ease both; }
        @keyframes err-tilt { 0%, 100% { transform: rotate(-6deg); } 50% { transform: rotate(6deg); } }
        .err-tilt { animation: err-tilt 3.2s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) { .err-in, .err-tilt { animation: none; } }
      `}</style>

      <div
        role="alert"
        className="relative flex min-h-[80vh] flex-col items-center justify-center px-6 py-16 text-center text-primary-gold"
      >
        <div className="err-hex pointer-events-none fixed inset-0 z-0" />
        <div
          className="pointer-events-none fixed left-1/2 top-0 z-0 h-[400px] w-[600px] -translate-x-1/2"
          style={{ background: "radial-gradient(ellipse at center, rgba(251,146,60,0.07) 0%, transparent 70%)" }}
        />

        <div className="err-in relative z-10 flex w-full max-w-sm flex-col items-center gap-5">
          <span className="err-tilt flex h-16 w-16 items-center justify-center rounded-2xl border border-orange-300/30 bg-orange-400/10 text-orange-300">
            <LuTriangleAlert size={30} aria-hidden />
          </span>

          <h1 className="font-cinzel text-xl font-semibold tracking-wide text-primary-gold/90 sm:text-2xl">
            Algo deu errado
          </h1>

          <p className="text-sm leading-relaxed text-primary-gold/65 sm:text-base">{TEXT[variant]}</p>

          <button
            type="button"
            onClick={retry}
            disabled={retrying}
            autoFocus
            className="mt-1 inline-flex items-center gap-2 rounded-xl border border-primary-gold/40 bg-primary-gold/10 px-6 py-2.5 text-sm font-semibold text-primary-gold transition hover:border-primary-gold/70 hover:bg-primary-gold/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold disabled:opacity-60"
          >
            <LuRotateCw size={16} aria-hidden className={retrying ? "animate-spin" : undefined} />
            {retrying ? "Tentando…" : "Tentar de novo"}
          </button>

          {variant === "site" ? (
            <nav aria-label="Atalhos" className="flex flex-wrap justify-center gap-2">
              {SITE_LINKS.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-primary-gold/20 px-3 py-1.5 text-xs text-primary-gold/75 transition hover:border-primary-gold/50 hover:text-primary-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold"
                >
                  <Icon size={14} aria-hidden />
                  {label}
                </Link>
              ))}
            </nav>
          ) : (
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg border border-primary-gold/20 px-3 py-1.5 text-xs text-primary-gold/75 transition hover:border-primary-gold/50 hover:text-primary-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold"
            >
              <LuHouse size={14} aria-hidden />
              Voltar ao início
            </Link>
          )}

          {error.digest && (
            <p className="text-[11px] tracking-wide text-primary-gold/35">
              Código do erro: <span className="font-mono select-all">{error.digest}</span>
            </p>
          )}

          <p className="text-xs uppercase tracking-widest text-primary-gold/25">Carcassonne Pub</p>
        </div>
      </div>
    </>
  );
}
