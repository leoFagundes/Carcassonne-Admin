"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { LuTriangleAlert } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";

/*
 * Confirmação dentro da página, no lugar do confirm() do navegador: o admin
 * instalado no celular (tela cheia) pode bloquear a janela do navegador, e aí
 * a ação nunca acontece.
 *
 *   const ask = useConfirm();
 *   if (!(await ask({ title: "Apagar a foto?", confirmLabel: "Apagar", danger: true }))) return;
 *
 * Esc, clicar fora ou o "voltar" do celular = Cancelar. Enter aperta o botão em foco (em ação
 * perigosa o foco começa em Cancelar).
 */

export type ConfirmOptions = {
  title: string;
  /** Explicação abaixo do título (opcional). */
  message?: ReactNode;
  /** Texto do botão de confirmar (padrão: "Confirmar"). */
  confirmLabel?: string;
  /** Ação que apaga ou tira algo: botão vermelho. */
  danger?: boolean;
};

type Ask = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Ask | null>(null);

export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext);
  if (!ask) throw new Error("useConfirm deve ser usado dentro de um ConfirmProvider");
  return ask;
}

type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const pendingRef = useRef<Pending | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const confirmBtn = useRef<HTMLButtonElement>(null);
  const cancelBtn = useRef<HTMLButtonElement>(null);

  const finish = useCallback((ok: boolean) => {
    const current = pendingRef.current;
    if (!current) return;
    pendingRef.current = null;
    setPending(null);
    current.resolve(ok);
    // Volta o foco para o botão que abriu a pergunta
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el?.isConnected) requestAnimationFrame(() => el.focus());
  }, []);

  useBackToClose(!!pending, () => finish(false), { esc: false });

  const ask = useCallback<Ask>(
    (options) =>
      new Promise<boolean>((resolve) => {
        // Uma pergunta por vez: a que estava aberta conta como Cancelar
        pendingRef.current?.resolve(false);
        returnFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const next = { ...options, resolve };
        pendingRef.current = next;
        setPending(next);
      }),
    [],
  );

  useEffect(() => {
    if (!pending) return;
    // Ação perigosa: o foco começa em Cancelar (Enter sem querer não apaga nada)
    (pending.danger ? cancelBtn : confirmBtn).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      } else if (e.key === "Tab") {
        // Prende o Tab entre os dois botões
        const first = cancelBtn.current;
        const last = confirmBtn.current;
        if (!first || !last) return;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pending, finish]);

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {pending && (
        <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]" onClick={() => finish(false)}>
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="confirm-title"
            aria-describedby={pending.message ? "confirm-message" : undefined}
            onClick={(e) => e.stopPropagation()}
            className="modal-skin flex w-full max-w-md flex-col gap-4 rounded-2xl border border-primary-gold/25 bg-primary-black p-5 shadow-card"
          >
            <div className="flex items-start gap-3">
              {pending.danger && (
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-400/10 text-red-300">
                  <LuTriangleAlert size={18} />
                </span>
              )}
              <div className="flex min-w-0 flex-col gap-1.5">
                <h2 id="confirm-title" className="text-base font-bold leading-snug text-primary-gold">
                  {pending.title}
                </h2>
                {pending.message && (
                  <div id="confirm-message" className="text-sm leading-relaxed text-primary-gold/70">
                    {pending.message}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                ref={cancelBtn}
                type="button"
                onClick={() => finish(false)}
                className="cursor-pointer rounded-lg border border-primary-gold/25 px-4 py-2 text-sm font-medium text-primary-gold/75 transition-colors hover:border-primary-gold/50 hover:text-primary-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-gold"
              >
                Cancelar
              </button>
              <button
                ref={confirmBtn}
                type="button"
                onClick={() => finish(true)}
                className={`cursor-pointer rounded-lg border px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  pending.danger
                    ? "border-red-400/60 bg-red-500/15 text-red-200 hover:bg-red-500/25 focus-visible:outline-red-300"
                    : "border-primary-gold bg-primary-gold text-primary-black hover:bg-primary-gold/90 focus-visible:outline-primary-gold"
                }`}
              >
                {pending.confirmLabel ?? "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}
