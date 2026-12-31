"use client";

import { useEffect, type ReactNode } from "react";
import { LuRotateCcw } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import { Btn } from "../mapa/ui";

/** Confirmação de reset (um dia ou o mês): explica o que some e só então reseta. */
export default function CashResetDialog({
  open,
  title,
  children,
  confirmLabel,
  busy,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useBackToClose(open, () => (busy ? false : onClose()), { esc: false });

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]" onClick={() => !busy && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="modal-skin flex w-full max-w-md flex-col gap-3 rounded-2xl border border-invalid-color/30 bg-primary-black p-5 shadow-card"
      >
        <h2 className="flex items-center gap-2 text-base font-bold text-primary-gold">
          <LuRotateCcw size={16} className="text-invalid-color" /> {title}
        </h2>
        <div className="flex flex-col gap-2 text-sm leading-relaxed text-primary-gold/75">{children}</div>
        <div className="flex flex-wrap justify-end gap-2">
          <Btn tone="ghost" onClick={onClose} disabled={busy}>
            Cancelar
          </Btn>
          <Btn tone="danger" onClick={onConfirm} disabled={busy}>
            <LuRotateCcw size={13} /> {busy ? "Resetando…" : confirmLabel}
          </Btn>
        </div>
      </div>
    </div>
  );
}
