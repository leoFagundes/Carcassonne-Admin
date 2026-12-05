"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/services/firebaseConfig";
import AdminRepository from "@/services/repositories/AdminRepository";

/**
 * Quem está vendo o aluguel é admin? (vê o catálogo com o serviço desligado e
 * os jogos de teste). Só muda a tela: o servidor confere de novo no pedido.
 */
export function useIsRentalAdmin(): boolean {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(
    () =>
      onAuthStateChanged(auth, async (user) => {
        if (!user) return setIsAdmin(false);
        try {
          setIsAdmin((await AdminRepository.getAccessStatus(user.uid)) === "admin");
        } catch {
          setIsAdmin(false);
        }
      }),
    [],
  );
  return isAdmin;
}

/** O jogo aparece para quem está vendo? (de teste, só para admin) */
export const visibleToViewer = (game: { isActive: boolean; testOnly?: boolean }, isAdmin: boolean) =>
  game.isActive && (game.testOnly !== true || isAdmin);
