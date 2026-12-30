"use client";

import { onAuthStateChanged } from "firebase/auth";
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { auth } from "@/services/firebaseConfig";
import AdminRepository from "@/services/repositories/AdminRepository";
import PermissionProfileRepository from "@/services/repositories/PermissionProfileRepository";
import type { AdminType } from "@/types";
import type { Achievement } from "@/lenda/core";
import { sanitizeFavorites } from "@/pedidos/favorites";
import { accessCan, resolveAccess, NO_ACCESS, type Access, type Permission, type PermissionProfile } from "./catalog";

interface PermissionsValue {
  /** Já sabe quem é e o que pode (antes disso, nada é escondido nem liberado). */
  ready: boolean;
  uid: string | null;
  /** Nome e e-mail do admin logado (Usuários), ao vivo. */
  me: Me;
  access: Access;
  can: (p: Permission) => boolean;
  canAny: (ps: readonly Permission[]) => boolean;
}

/** Nome, e-mail e foto do admin logado (Usuários, Minha conta), ao vivo. */
export interface Me {
  name: string | null;
  email: string | null;
  photoUrl: string | null;
  photoSource: "upload" | "mural" | null;
  /** "Sair de todos os aparelhos" (ms): sessão aberta antes disso cai. */
  sessionsRevokedAt: number | null;
  /** Conquistas gravadas pelo servidor (ex.: a Lenda da Muralha). */
  achievements: Achievement[];
  /** Favoritos do Lançar desta conta (chaves de @/pedidos/favorites). */
  launchFavorites: string[];
  /** Lançar: mostrar as comandas recentes (Meus favoritos). */
  launchRecents: boolean;
}

const NO_ME: Me = { name: null, email: null, photoUrl: null, photoSource: null, sessionsRevokedAt: null, achievements: [], launchFavorites: [], launchRecents: false };

/** Só o que tem cara de conquista: id em texto e data em ms (0 se faltar). */
function cleanAchievements(raw: unknown): Achievement[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((it: unknown) => {
    if (typeof it !== "object" || it === null) return [];
    const { id, at } = it as { id?: unknown; at?: unknown };
    if (typeof id !== "string") return [];
    return [{ id, at: typeof at === "number" && Number.isFinite(at) ? at : 0 }];
  });
}

const LOADING: PermissionsValue = {
  ready: false,
  uid: null,
  me: NO_ME,
  access: { kind: "missing", profileId: "" },
  can: () => false,
  canAny: () => false,
};

const PermissionsContext = createContext<PermissionsValue>(LOADING);

/** Quanto esperar o login voltar antes de tratar como "saiu". */
const NO_USER_GRACE_MS = 1500;

/**
 * O que o admin logado pode fazer, ao vivo: trocar o perfil dele (ou editar o
 * perfil) vale na hora, sem sair e entrar de novo.
 */
export function PermissionsProvider({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null | undefined>(undefined);
  const [admin, setAdmin] = useState<(AdminType & { id: string }) | null | undefined>(undefined);
  const [profile, setProfile] = useState<PermissionProfile | null | undefined>(undefined);

  // Login que some por um instante (outra aba mexendo no armazenamento do
  // login) não zera as permissões: senão a página some e volta do zero.
  useEffect(() => {
    let dropTimer: number | undefined;
    const off = onAuthStateChanged(auth, (u) => {
      window.clearTimeout(dropTimer);
      if (u) return setUid(u.uid);
      dropTimer = window.setTimeout(() => {
        if (!auth.currentUser) setUid(null);
      }, NO_USER_GRACE_MS);
    });
    return () => {
      window.clearTimeout(dropTimer);
      off();
    };
  }, []);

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
    const me: Me = {
      name: admin.name?.trim() || null,
      email: admin.email ?? auth.currentUser?.email ?? null,
      photoUrl: admin.photoUrl || null,
      photoSource: admin.photoSource ?? null,
      sessionsRevokedAt: typeof admin.sessionsRevokedAt === "number" ? admin.sessionsRevokedAt : null,
      achievements: cleanAchievements(admin.achievements),
      launchFavorites: sanitizeFavorites(admin.launchFavorites),
      launchRecents: admin.launchRecents === true,
    };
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
