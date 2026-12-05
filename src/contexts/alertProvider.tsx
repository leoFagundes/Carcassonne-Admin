"use client";

import React, { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion, type PanInfo } from "framer-motion";
import { LuCircleAlert, LuCircleCheck, LuInfo, LuTriangleAlert, LuX } from "react-icons/lu";
import type { IconType } from "react-icons";
import { alertDuration, alertTone, type AlertTone } from "@/utils/alertTone";

/*
 * Alertas do site (toasts). `addAlert("Mensagem")` continua como sempre: o
 * tipo (sucesso, erro, atenção, informação) sai do texto; dá para forçar com
 * `addAlert(msg, { tone: "error" })`. Pausa com o mouse em cima, some ao
 * arrastar para o lado (celular), não repete a mesma mensagem e mostra no
 * máximo 4 de cada vez.
 */

export type AlertOptions = { tone?: AlertTone; duration?: number };

interface Alert {
  id: number;
  message: string;
  tone: AlertTone;
  duration: number;
}

interface AlertContextType {
  addAlert: (message: string, options?: AlertOptions) => void;
}

const AlertContext = createContext<AlertContextType | undefined>(undefined);

export const useAlert = () => {
  const context = useContext(AlertContext);
  if (!context) {
    throw new Error("useAlert deve ser usado dentro de um AlertProvider");
  }
  return context;
};

const MAX_VISIBLE = 4;

const TONES: Record<AlertTone, { Icon: IconType; label: string; accent: string; icon: string; bar: string }> = {
  success: {
    Icon: LuCircleCheck,
    label: "Sucesso",
    accent: "before:bg-emerald-400",
    icon: "text-emerald-300 bg-emerald-400/10",
    bar: "bg-emerald-400/60",
  },
  error: {
    Icon: LuCircleAlert,
    label: "Erro",
    accent: "before:bg-red-400",
    icon: "text-red-300 bg-red-400/10",
    bar: "bg-red-400/60",
  },
  warning: {
    Icon: LuTriangleAlert,
    label: "Atenção",
    accent: "before:bg-orange-400",
    icon: "text-orange-300 bg-orange-400/10",
    bar: "bg-orange-400/60",
  },
  info: {
    Icon: LuInfo,
    label: "Aviso",
    accent: "before:bg-primary-gold",
    icon: "text-primary-gold bg-primary-gold/10",
    bar: "bg-primary-gold/60",
  },
};

function Toast({ alert, onClose }: { alert: Alert; onClose: () => void }) {
  const tone = TONES[alert.tone];
  const reduced = useReducedMotion();
  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (Math.abs(info.offset.x) > 80 || Math.abs(info.velocity.x) > 500) onClose();
  };

  return (
    <motion.div
      layout={!reduced}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduced ? { opacity: 0 } : { opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={{ type: "spring", stiffness: 420, damping: 34 }}
      drag={reduced ? false : "x"}
      dragSnapToOrigin
      dragElastic={0.6}
      onDragEnd={onDragEnd}
      role={alert.tone === "error" ? "alert" : "status"}
      className={`group pointer-events-auto relative w-full overflow-hidden rounded-xl border border-white/[0.07] bg-[#1b1916]/95 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.8),0_2px_8px_rgba(0,0,0,0.45)] backdrop-blur-md before:absolute before:inset-y-0 before:left-0 before:w-[3px] sm:w-[360px] ${tone.accent}`}
    >
      <div className="flex items-start gap-3 py-3 pl-4 pr-2">
        <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${tone.icon}`}>
          <tone.Icon size={16} aria-hidden="true" />
        </span>
        <p className="min-w-0 flex-1 self-center break-words py-0.5 text-[13.5px] font-medium leading-snug text-[#f4ecd6]">
          <span className="sr-only">{tone.label}: </span>
          {alert.message}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar aviso"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#f4ecd6]/45 transition-colors hover:bg-white/[0.06] hover:text-[#f4ecd6] cursor-pointer"
        >
          <LuX size={15} />
        </button>
      </div>
      {/* Tempo restante: pausa com o mouse em cima; ao terminar, o aviso some */}
      <span
        aria-hidden="true"
        onAnimationEnd={onClose}
        style={{ animationDuration: `${alert.duration}ms` }}
        className={`toast-progress absolute bottom-0 left-0 h-[2px] w-full origin-left group-hover:[animation-play-state:paused] ${tone.bar}`}
      />
    </motion.div>
  );
}

export function AlertProvider({ children }: { children: ReactNode }) {
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const idCounter = useRef(0);

  const removeAlert = useCallback((id: number) => {
    setAlerts((prev) => prev.filter((alert) => alert.id !== id));
  }, []);

  const addAlert = useCallback((message: string, options?: AlertOptions) => {
    const text = String(message ?? "").trim();
    if (!text) return;
    const tone = options?.tone ?? alertTone(text);
    const duration = options?.duration ?? alertDuration(tone, text);
    const id = ++idCounter.current;
    setAlerts((prev) => {
      // Mesma mensagem já na tela: troca pela nova (o tempo recomeça), sem empilhar
      const rest = prev.filter((alert) => alert.message !== text);
      return [...rest, { id, message: text, tone, duration }].slice(-MAX_VISIBLE);
    });
  }, []);

  const value = useMemo(() => ({ addAlert }), [addAlert]);

  return (
    <AlertContext.Provider value={value}>
      {children}
      {/* Celular: embaixo, largura toda; computador: canto inferior direito */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-[10050] flex flex-col-reverse items-center gap-2 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-4 sm:items-end sm:px-0 sm:pb-4"
      >
        <AnimatePresence initial={false}>
          {alerts.map((alert) => (
            <Toast key={alert.id} alert={alert} onClose={() => removeAlert(alert.id)} />
          ))}
        </AnimatePresence>
      </div>
    </AlertContext.Provider>
  );
}
