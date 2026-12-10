"use client";

import { useEffect } from "react";
import { auth } from "@/services/firebaseConfig";
import { signOut, onAuthStateChanged } from "firebase/auth";
import { useAlert } from "@/contexts/alertProvider";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { DEFAULT_SESSION_HOURS, sessionHours } from "@/utils/generalSettings";

const ONE_HOUR = 60 * 60 * 1000;

/** Padrão (1 dia) enquanto a configuração não chega. */
export const SESSION_DURATION = DEFAULT_SESSION_HOURS * ONE_HOUR;

const DURATION_KEY = "session_duration_ms";
/** Quando a sessão deste aparelho expira se ninguém mexer (ms). */
export const SESSION_EXPIRES_KEY = "session_expires_at";

function readMs(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

/**
 * Tempo sem uso até o login do admin expirar (Configurações → Geral → Sessão).
 * Guardado neste aparelho para valer já no próximo login, antes do banco responder.
 */
export function sessionDuration(): number {
  return readMs(DURATION_KEY) ?? SESSION_DURATION;
}

/** Começa a contar de novo o tempo sem uso deste aparelho. */
export function renewSession(): void {
  try {
    localStorage.setItem(SESSION_EXPIRES_KEY, String(Date.now() + sessionDuration()));
  } catch {
    // sem armazenamento: não há prazo para renovar
  }
}

/** Quando a sessão deste aparelho sai sozinha se ninguém mexer (ms). */
export function sessionExpiresAt(): number | null {
  return readMs(SESSION_EXPIRES_KEY);
}

/**
 * Quando este aparelho entrou na conta (ms), pela hora do servidor do login
 * (não pelo relógio do aparelho, que pode estar errado).
 */
export async function sessionStartedAt(): Promise<number | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    const ms = Date.parse((await user.getIdTokenResult()).authTime);
    return Number.isFinite(ms) ? ms : null;
  } catch {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_EXPIRES_KEY);
  } catch {
    // sem armazenamento: nada guardado
  }
}

export default function SessionTimer() {
  const { addAlert } = useAlert();
  const configs = useSiteConfig();
  const { me } = usePermissions();

  // Duração salva no admin; renova o prazo atual já com o valor novo.
  useEffect(() => {
    if (!configs) return;
    try {
      const ms = sessionHours(configs.adminSessionHours) * ONE_HOUR;
      localStorage.setItem(DURATION_KEY, String(ms));
      if (localStorage.getItem(SESSION_EXPIRES_KEY)) {
        localStorage.setItem(SESSION_EXPIRES_KEY, String(Date.now() + ms));
      }
    } catch {
      // sem armazenamento: segue o padrão
    }
  }, [configs]);

  // "Sair de todos os aparelhos" (Minha conta): quem entrou antes cai na hora.
  // Hora de entrada e da marca são do servidor: relógio errado não atrapalha.
  useEffect(() => {
    const revokedAt = me.sessionsRevokedAt;
    if (!revokedAt) return;
    let cancelled = false;
    sessionStartedAt().then((startedAt) => {
      if (cancelled || !startedAt || startedAt >= revokedAt || !auth.currentUser) return;
      clearSession();
      signOut(auth);
      addAlert("A sessão foi encerrada em todos os aparelhos. Entre de novo.");
    });
    return () => {
      cancelled = true;
    };
  }, [me.sessionsRevokedAt, addAlert]);

  useEffect(() => {
    const checkSessionExpiration = () => {
      const expiresAt = readMs(SESSION_EXPIRES_KEY);
      if (expiresAt && Date.now() > expiresAt) {
        signOut(auth);
        clearSession();
        addAlert("Sua sessão expirou.");
        return true;
      }
      return false;
    };

    if (checkSessionExpiration()) {
      return;
    }

    const activityEvents = ["mousemove", "keydown", "click", "scroll"];
    activityEvents.forEach((event) => window.addEventListener(event, renewSession));

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        renewSession();
      } else {
        clearSession();
      }
    });

    const interval = setInterval(checkSessionExpiration, 10 * 1000);

    return () => {
      unsubscribe();
      clearInterval(interval);
      activityEvents.forEach((event) => window.removeEventListener(event, renewSession));
    };
  }, []);

  return null;
}
