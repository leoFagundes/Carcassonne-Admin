"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuShieldCheck, LuUsers } from "react-icons/lu";
import LoaderFullscreen from "@/components/loaderFullscreen";
import type { PermissionProfile } from "@/permissions/catalog";
import { usePermissions } from "@/permissions/PermissionsProvider";
import AdminRepository from "@/services/repositories/AdminRepository";
import PermissionProfileRepository from "@/services/repositories/PermissionProfileRepository";
import type { AdminRequestType, AdminType } from "@/types";
import ProfilesTab from "./profilesTab";
import UsersTab from "./usersTab";

type Tab = "usuarios" | "perfis";

function byCreatedAt<T extends { createdAt?: { toMillis(): number } }>(a: T, b: T) {
  return (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0);
}

/** Usuários: quem entra no admin (aba Usuários) e o que cada um pode fazer (aba Perfis de permissão). */
function UsuariosPage() {
  const router = useRouter();
  const pathname = usePathname();
  const tab: Tab = useSearchParams().get("aba") === "perfis" ? "perfis" : "usuarios";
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

  const go = (t: Tab) => router.replace(t === "perfis" ? `${pathname}?aba=perfis` : pathname, { scroll: false });
  const loading = !loaded.admins || !loaded.requests || !loaded.profiles;

  const tabs: { id: Tab; label: string; icon: React.ReactNode; count: number }[] = [
    { id: "usuarios", label: "Usuários", icon: <LuUsers size={15} />, count: admins.length + requests.length },
    { id: "perfis", label: "Perfis de permissão", icon: <LuShieldCheck size={15} />, count: profiles.length },
  ];

  return (
    <section className="relative flex h-full w-full flex-col gap-5 overflow-y-auto outline-none">
      {loading && <LoaderFullscreen />}

      <div className="flex flex-col gap-2">
        <div className="flex w-full items-center justify-center gap-2">
          <LuUsers size={32} className="shrink-0 text-primary-gold/70" />
          <h1 className="text-3xl font-semibold text-primary-gold">Usuários</h1>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div role="tablist" aria-label="Usuários" className="mx-auto flex w-full max-w-md gap-1 rounded-xl border border-primary-gold/20 bg-secondary-black/70 p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => go(t.id)}
            className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-colors ${
              tab === t.id ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/55 hover:text-primary-gold/85"
            }`}
          >
            {t.icon} {t.label}
            <span className="rounded-full bg-primary-gold/10 px-1.5 text-[10px] text-primary-gold/70">{t.count}</span>
          </button>
        ))}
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
