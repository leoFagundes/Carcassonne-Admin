"use client";

import { useEffect } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/services/firebaseConfig";
import AdminPresenceRepository from "@/services/repositories/AdminPresenceRepository";
import { HEARTBEAT_CHECK_MS, IDLE_MS, heartbeatDue } from "@/utils/presence";

// Compartilhados entre as abas do admin no mesmo navegador
const INPUT_KEY = "presence-last-input";
const WRITE_KEY = "presence-last-write";
const INPUT_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"] as const;

function readMs(key: string): number | null {
  try {
    const v = Number(localStorage.getItem(key));
    return Number.isFinite(v) && v > 0 ? v : null;
  } catch {
    return null;
  }
}

function writeMs(key: string, value: number | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    // sem armazenamento: cada aba manda o seu
  }
}

/**
 * Sinal de vida do admin logado (Usuários → quem está no admin agora): a cada
 * ~75 s diz há quanto tempo ninguém mexe no admin. Uma aba manda por vez;
 * voltar a mexer depois de ausente avisa na hora; fechar a aba avisa a saída.
 */
export default function PresencePing() {
  useEffect(() => {
    let uid: string | null = null;
    let localInput = Date.now(); // abrir o admin conta como uso
    let lastMark = 0;
    writeMs(INPUT_KEY, Math.max(readMs(INPUT_KEY) ?? 0, localInput));
    const lastInput = () => Math.max(localInput, readMs(INPUT_KEY) ?? 0);

    const send = (offline = false) => {
      if (!uid) return;
      const now = Date.now();
      // Ao sair, libera para outra aba aberta mandar logo o sinal dela
      writeMs(WRITE_KEY, offline ? null : now);
      AdminPresenceRepository.beat(uid, now - lastInput(), offline).catch(() => {
        // sem internet ou sem acesso: o próximo sinal tenta de novo
      });
    };

    const onInput = () => {
      const now = Date.now();
      if (now - lastMark < 5_000) return;
      const before = lastInput();
      lastMark = now;
      localInput = now;
      writeMs(INPUT_KEY, now);
      if (now - before >= IDLE_MS) send(); // estava ausente: avisa que voltou
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") onInput();
    };
    const onLeave = () => send(true);

    const stopAuth = onAuthStateChanged(auth, (user) => {
      uid = user?.uid ?? null;
      if (uid) send();
    });
    const timer = window.setInterval(() => {
      if (heartbeatDue(Date.now(), readMs(WRITE_KEY))) send();
    }, HEARTBEAT_CHECK_MS);
    for (const e of INPUT_EVENTS) window.addEventListener(e, onInput, { passive: true, capture: true });
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("pagehide", onLeave);

    return () => {
      stopAuth();
      window.clearInterval(timer);
      for (const e of INPUT_EVENTS) window.removeEventListener(e, onInput, { capture: true });
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("pagehide", onLeave);
    };
  }, []);
  return null;
}
