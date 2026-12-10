"use client";

import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { STARTED_KEY, type LendaProgress } from "@/lenda/core";
import { usePermissions } from "@/permissions/PermissionsProvider";
import LendaRepository from "@/services/repositories/LendaRepository";

// Lenda da Muralha no admin: o progresso do admin logado, ao vivo. Os selos
// escondidos e o selo da barra lateral leem daqui se devem aparecer.

interface LendaValue {
  /** Progresso salvo no servidor (null = ainda não começou ou ainda lendo). */
  progress: LendaProgress | null;
  /** Começou: tem progresso salvo ou abriu o prólogo neste aparelho. */
  started: boolean;
  /** Já leu o progresso do admin logado. */
  ready: boolean;
}

const LendaContext = createContext<LendaValue>({ progress: null, started: false, ready: false });

function subscribeStorage(cb: () => void): () => void {
  window.addEventListener("storage", cb);
  return () => window.removeEventListener("storage", cb);
}

function readStarted(): boolean {
  try {
    return localStorage.getItem(STARTED_KEY) !== null;
  } catch {
    return false;
  }
}

export function LendaProvider({ children }: { children: ReactNode }) {
  const { uid } = usePermissions();
  // Guarda de quem é o progresso: trocar de conta não mostra o do anterior
  const [loaded, setLoaded] = useState<{ uid: string; progress: LendaProgress | null } | null>(null);
  const startedHere = useSyncExternalStore(subscribeStorage, readStarted, () => false);

  useEffect(() => {
    if (!uid) return;
    return LendaRepository.subscribeProgress(uid, (progress) => setLoaded({ uid, progress }));
  }, [uid]);

  const value = useMemo<LendaValue>(() => {
    const mine = uid && loaded?.uid === uid ? loaded : null;
    const progress = mine?.progress ?? null;
    return { progress, started: !!progress || startedHere, ready: !!mine };
  }, [uid, loaded, startedHere]);

  return <LendaContext.Provider value={value}>{children}</LendaContext.Provider>;
}

export function useLenda(): LendaValue {
  return useContext(LendaContext);
}
