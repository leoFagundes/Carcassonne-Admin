"use client";

import { onAuthStateChanged } from "firebase/auth";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { auth } from "@/services/firebaseConfig";
import AdminRepository from "@/services/repositories/AdminRepository";
import PermissionProfileRepository from "@/services/repositories/PermissionProfileRepository";
import type { AdminType } from "@/types";
import { accessCan, resolveAccess, NO_ACCESS, type Access, type Permission, type PermissionProfile } from "./catalog";

interface PermissionsValue {
  /** Já sabe quem é e o que pode (antes disso, nada é escondido nem liberado). */
  ready: boolean;
  uid: string | null;
  /** Nome e e-mail do admin logado (Usuários), ao vivo. */
  me: { name: string | null; email: string | null };
  access: Access;
  can: (p: Permission) => boolean;
  canAny: (ps: readonly Permission[]) => boolean;
}

const LOADING: PermissionsValue = {
  ready: false,
  uid: null,
  me: { name: null, email: null },
  access: { kind: "missing", profileId: "" },
  can: () => false,
  canAny: () => false,
};

const PermissionsContext = createContext<PermissionsValue>(LOADING);

/**
 * O que o admin logado pode fazer, ao vivo: trocar o perfil dele (ou editar o
 * perfil) vale na hora, sem sair e entrar de novo.
 */
export function PermissionsProvider({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [admin, setAdmin] = useState<(AdminType & { id: string }) | null | undefined>(undefined);
  const [profile, setProfile] = useState<PermissionProfile | null | undefined>(undefined);

  useEffect(() => onAuthStateChanged(auth, (u) => setUid(u?.uid ?? null)), []);

  useEffect(() => {
    if (!uid) {
      setAdmin(uid === null ? null : undefined);
      return;
    }
    setAdmin(undefined);
    return AdminRepository.subscribeToAdmin(uid, setAdmin, (e) => {
      console.error("Erro ao ler o acesso do administrador:", e);
      setAdmin(null);
    });
  }, [uid]);

  // "Sem acesso" não tem documento de perfil: nem precisa ler
  const profileId = admin && admin.role !== "master" && admin.profileId !== NO_ACCESS ? admin.profileId ?? null : null;
  useEffect(() => {
    if (!profileId) {
      setProfile(null);
      return;
    }
    setProfile(undefined);
    // Perfil apagado ou sem permissão de ler: sem acesso (nunca libera tudo por engano)
    return PermissionProfileRepository.subscribe(profileId, setProfile, () => setProfile(null));
  }, [profileId]);

  const value = useMemo<PermissionsValue>(() => {
    if (!uid || !admin || profile === undefined) return LOADING;
    const access = resolveAccess(admin, profile);
    const can = (p: Permission) => accessCan(access, p);
    const me = { name: admin.name?.trim() || null, email: admin.email ?? auth.currentUser?.email ?? null };
    return { ready: true, uid, me, access, can, canAny: (ps) => ps.some(can) };
  }, [uid, admin, profile]);

  return <PermissionsContext.Provider value={value}>{children}</PermissionsContext.Provider>;
}

export function usePermissions(): PermissionsValue {
  return useContext(PermissionsContext);
}

/** Atalho: pode fazer isto? (false enquanto carrega) */
export function useCan(p: Permission): boolean {
  return usePermissions().can(p);
}
