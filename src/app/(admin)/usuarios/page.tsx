"use client";

import PageHelp from "../pageHelp";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuContact, LuShieldCheck, LuUsers } from "react-icons/lu";
import LoaderFullscreen from "@/components/loaderFullscreen";
import type { PermissionProfile } from "@/permissions/catalog";
import { usePermissions } from "@/permissions/PermissionsProvider";
import AdminRepository from "@/services/repositories/AdminRepository";
import PermissionProfileRepository from "@/services/repositories/PermissionProfileRepository";
import type { AdminRequestType, AdminType } from "@/types";
import ProfilesTab from "./profilesTab";
import AccountsTab from "./accountsTab";
import UsersTab from "./usersTab";

type Tab = "usuarios" | "contas" | "perfis";

function byCreatedAt<T extends { createdAt?: { toMillis(): number } }>(a: T, b: T) {
  return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
}

/** Usuários: quem entra no admin (aba Usuários) e o que cada um pode fazer (aba Perfis de permissão). */
function UsuariosPage() {
  const router = useRouter();
  const pathname = usePathname();
  const aba = useSearchParams().get("aba");
  const tab: Tab = aba === "perfis" || aba === "contas" ? aba : "usuarios";
  const { uid, can, access } = usePermissions();

  const [admins, setAdmins] = useState<(AdminType & { id: string })[]>([]);
  const [requests, setRequests] = useState<(AdminRequestType & { id: string })[]>([]);
  const [profiles, setProfiles] = useState<PermissionProfile[]>([]);
  const [loaded, setLoaded] = useState({ admins: false, requests: false, profiles: false });

  useEffect(() => {
    const a = AdminRepository.subscribeToAdmins((list) => {
      setAdmins(list.sort(byCreatedAt));
      setLoaded((l) => ({ ...l, admins: true }));
    });
    const r = AdminRepository.subscribeToRequests((list) => {
      setRequests(list.sort(byCreatedAt));
      setLoaded((l) => ({ ...l, requests: true }));
    });
    const p = PermissionProfileRepository.subscribeAll(
      (list) => {
        setProfiles(list);
        setLoaded((l) => ({ ...l, profiles: true }));
      },
      () => setLoaded((l) => ({ ...l, profiles: true })),
    );
    return () => {
      a();
      r();
      p();
    };
  }, []);

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const a of admins) if (a.role !== "master" && a.profileId) m.set(a.profileId, (m.get(a.profileId) ?? 0) + 1);
    return m;
  }, [admins]);

  const go = (t: Tab) => router.replace(t === "usuarios" ? pathname : `${pathname}?aba=${t}`, { scroll: false });
  const loading = !loaded.admins || !loaded.requests || !loaded.profiles;

  // short: rótulo no celular (a barra vira grade de 3 colunas)
  const tabs: { id: Tab; label: string; short?: string; icon: React.ReactNode; count: number }[] = [
    { id: "usuarios", label: "Usuários", icon: <LuUsers size={15} />, count: admins.length + requests.length },
    { id: "contas", label: "Todas as contas", short: "Contas", icon: <LuContact size={15} />, count: -1 },
    { id: "perfis", label: "Perfis de permissão", short: "Perfis", icon: <LuShieldCheck size={15} />, count: profiles.length },
  ];

  return (
    <section className="relative flex h-full w-full flex-col gap-5 overflow-y-auto outline-none">
      {loading && <LoaderFullscreen />}

      <div className="admin-top flex shrink-0 flex-col gap-2">
        <div className="flex w-full items-center justify-center gap-2">
          <LuUsers size={32} className="shrink-0 text-primary-gold/70" />
          <h1 className="text-2xl font-semibold text-primary-gold sm:text-3xl">Usuários</h1>
          <span className="ml-2">
            <PageHelp area="usuarios" />
          </span>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div className="admin-top shrink-0">
      <div role="tablist" aria-label="Usuários" className="mx-auto grid w-full max-w-2xl shrink-0 grid-cols-3 gap-1 rounded-xl border border-primary-gold/20 bg-secondary-black/70 p-1 sm:flex sm:flex-wrap">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => go(t.id)}
            className={`flex min-h-12 min-w-0 flex-auto flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-lg px-1 py-1.5 text-xs font-semibold transition-colors sm:min-h-10 sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm ${
              tab === t.id ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/55 hover:text-primary-gold/85"
            }`}
          >
            {t.icon}{" "}
            <span className="flex items-center gap-1">
              {t.short ? (
                <>
                  <span className="sm:hidden">{t.short}</span>
                  <span className="hidden sm:inline">{t.label}</span>
                </>
              ) : (
                <span>{t.label}</span>
              )}
              {t.count >= 0 && <span className="rounded-full bg-primary-gold/10 px-1.5 text-[10px] text-primary-gold/70">{t.count}</span>}
            </span>
          </button>
        ))}
      </div>
      </div>

      {tab === "usuarios" ? (
        <UsersTab
          admins={admins}
          requests={requests}
          profiles={profiles}
          currentUid={uid}
          can={{ approve: can("usuarios.aprovar"), remove: can("usuarios.excluir"), profiles: can("usuarios.perfis") }}
          onManageProfiles={() => go("perfis")}
        />
      ) : tab === "contas" ? (
        <AccountsTab profiles={profiles} canPromote={can("usuarios.aprovar")} canPickProfile={can("usuarios.perfis")} canDelete={can("usuarios.excluir")} />
      ) : (
        <ProfilesTab profiles={profiles} usage={usage} canEdit={can("usuarios.perfis")} ownProfileId={access.kind === "profile" ? access.profileId : null} />
      )}
    </section>
  );
}

export default function UsuariosPageWrapper() {
  return (
    <Suspense fallback={<LoaderFullscreen />}>
      <UsuariosPage />
    </Suspense>
  );
}
