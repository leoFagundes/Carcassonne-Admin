"use client";

import { useLayoutEffect } from "react";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { modalColorOf, paintModals } from "@/utils/modalColors";

const KEY = "admin-modal-color";

/** Pinta as janelas do admin com a cor escolhida em Configurações → Temas. A última fica guardada no aparelho, para já abrir certa. */
export default function ModalColorSync() {
  const configs = useSiteConfig();
  const saved = configs?.adminModalColor;
  useLayoutEffect(() => {
    let id: unknown = saved;
    try {
      if (configs) localStorage.setItem(KEY, modalColorOf(saved).id);
      else id = localStorage.getItem(KEY);
    } catch {
      // Sem memória no aparelho: só espera o banco
    }
    paintModals(modalColorOf(id));
    return () => paintModals(modalColorOf(null));
  }, [configs, saved]);
  return null;
}
