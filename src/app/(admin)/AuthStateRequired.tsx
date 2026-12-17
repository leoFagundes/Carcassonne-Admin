"use client";

import { onAuthStateChanged, signOut } from "firebase/auth";
import React, { useEffect, useState } from "react";
import { auth } from "@/services/firebaseConfig";
import { useRouter } from "next/navigation";
import LoaderFullscreen from "@/components/loaderFullscreen";
import { useAlert } from "@/contexts/alertProvider";
import AdminRepository from "@/services/repositories/AdminRepository";

/** Quanto esperar o login voltar antes de mandar para a tela de entrar. */
const NO_USER_GRACE_MS = 1500;

export default function AuthStateRequired() {
  const [loading, setLoading] = useState(true);
  const router = useRouter();

  const { addAlert } = useAlert();

  useEffect(() => {
    // Login que some por um instante (outra aba mexendo no armazenamento do
    // login) não tira ninguém da página: só sai se continuar sem login.
    let leaveTimer: number | undefined;
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      window.clearTimeout(leaveTimer);
      if (!user) {
        leaveTimer = window.setTimeout(() => {
          if (auth.currentUser) return;
          setLoading(true);
          addAlert("Você precisa estar logado para acessar esta página.");
          router.push("/");
        }, NO_USER_GRACE_MS);
        return;
      }
      setLoading(true);

      // Estar logado não basta: só quem tem documento em /admins entra.
      // Contas comuns (ex.: clientes do aluguel) são deslogadas aqui.
      let admin;
      try {
        admin = await AdminRepository.getAdmin(user.uid);
      } catch (error) {
        console.error("Erro ao verificar acesso de administrador:", error);
        addAlert("Não foi possível verificar seu acesso. Atualize a página.");
        return;
      }
      if (!admin) {
        await signOut(auth);
        addAlert("Esta conta não tem acesso à área do administrador.");
        router.push("/");
        return;
      }

      // Admins criados à mão no console podem estar sem e-mail — completa
      // para aparecerem identificados na página de Usuários.
      if (!admin.email && user.email) {
        AdminRepository.update(user.uid, { email: user.email });
      }
      setLoading(false);
    });

    return () => {
      window.clearTimeout(leaveTimer);
      unsubscribe();
    };
  }, [router]);

  return <div>{loading && <LoaderFullscreen />}</div>;
}
