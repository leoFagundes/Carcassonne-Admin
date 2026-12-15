"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Timestamp } from "firebase/firestore";
import {
  LuBan,
  LuCheck,
  LuClock,
  LuCrown,
  LuEllipsis,
  LuPencil,
  LuShieldCheck,
  LuTrash2,
  LuTriangleAlert,
  LuUserMinus,
  LuUserPlus,
  LuUsers,
  LuX,
} from "react-icons/lu";
import LoaderFullscreen from "@/components/loaderFullscreen";
import { useAlert } from "@/contexts/alertProvider";
import { useConfirm } from "@/contexts/confirmProvider";
import { NO_ACCESS, type PermissionProfile } from "@/permissions/catalog";
import AdminRepository from "@/services/repositories/AdminRepository";
import { adminApi, lendaApi } from "@/services/rentalApi";
import type { AdminRequestType, AdminType } from "@/types";
import AdminNameEditor from "@/components/adminNameEditor";
import AdminAvatar from "@/components/adminAvatar";
import { EarnedBadges } from "@/components/achievements/achievementBadges";
import { lastAccess } from "@/utils/lastAccess";
import type { AdminActivity } from "@/app/api/accounts/admins-activity/route";
import AdminPresenceRepository from "@/services/repositories/AdminPresenceRepository";
import { awayFor, presenceOf, type PresenceDoc } from "@/utils/presence";
import ProfileDropdown, { accessLook } from "./profileDropdown";

function formatDate(value?: Timestamp) {
  return value
    ? value
        .toDate()
        .toLocaleDateString("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })
    : "";
}

/** "hoje", "ontem", "há 3 dias", "há 2 meses". */
function since(value?: Timestamp): string {
  if (!value) return "";
  const days = Math.floor((Date.now() - value.toMillis()) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  const months = Math.floor(days / 30);
  return months < 12
    ? `há ${months} ${months === 1 ? "mês" : "meses"}`
    : `há ${Math.floor(months / 12)} ${months < 24 ? "ano" : "anos"}`;
}

const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Selo ao lado do nome: "ativo agora" ou "ausente há 12 min" (fora: nada). */
function PresenceBadge({ presence, now }: { presence?: PresenceDoc; now: number }) {
  const { kind, lastActiveAt } = presenceOf(presence, now);
  if (kind === "fora" || lastActiveAt === null) return null;
  const active = kind === "ativo";
  return (
    <span
      title={
        active
          ? "Mexeu no admin nos últimos minutos."
          : `Admin aberto, sem uso desde ${clock(lastActiveAt)} (pode ter saído de perto ou estar em outra aba).`
      }
      className={`flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-px text-[9px] font-semibold ${
        active
          ? "border-emerald-400/40 text-emerald-300"
          : "border-yellow-400/35 text-yellow-300/90"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-400" : "bg-yellow-400"}`}
      />
      {active ? "ativo agora" : `ausente há ${awayFor(now - lastActiveAt)}`}
    </span>
  );
}

/**
 * "Último acesso hoje às 14:32 · " (o mais recente entre o login, a sessão
 * aberta e o sinal de vida). Some enquanto a pessoa está no admin (o selo diz).
 */
function LastAccess({
  activity,
  presence,
  now,
}: {
  activity?: AdminActivity;
  presence?: PresenceDoc;
  now: number;
}) {
  const live = presenceOf(presence, now);
  if (live.kind !== "fora") return null;
  const { at, label } = lastAccess(
    [activity?.lastSignInAt, activity?.lastRefreshAt, live.lastActiveAt],
    now,
  );
  const login = activity?.lastSignInAt
    ? new Date(activity.lastSignInAt).toLocaleString("pt-BR", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "nunca";
  return (
    <span
      title={`Último login com senha: ${login}. Com o admin aberto, o acesso é atualizado mais ou menos a cada hora.`}
      className={at ? "text-primary-gold/70" : undefined}
    >
      {at ? `Último acesso ${label}` : "Nunca entrou"}
      {" · "}
    </span>
  );
}

/** Bolinha com as iniciais, na cor do perfil. */
function Avatar({
  email,
  name,
  color,
  master,
  photoUrl,
}: {
  email: string;
  name?: string;
  photoUrl?: string;
  color: string;
  master?: boolean;
}) {
  return (
    <span className="relative flex h-10 w-10 shrink-0">
      <AdminAvatar name={name} email={email} photoUrl={photoUrl} size={40} />
      <span
        className="absolute -bottom-0.5 -right-0.5 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#1b1714]"
        style={{ background: master ? "#e6c56b" : color || "#3d342a" }}
      >
        {master && <LuCrown size={8} className="text-primary-black" />}
      </span>
    </span>
  );
}

function Stat({
  icon,
  value,
  label,
  tone,
}: {
  icon: ReactNode;
  value: number;
  label: string;
  tone?: "warn";
}) {
  return (
    <div
      className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 ${tone === "warn" ? "border-yellow-500/30 bg-yellow-500/[0.05]" : "border-primary-gold/15 bg-secondary-black/45"}`}
    >
      <span
        className={
          tone === "warn" ? "text-yellow-400/85" : "text-primary-gold/60"
        }
      >
        {icon}
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-lg font-bold text-primary-gold">{value}</span>
        <span className="text-[11px] text-primary-gold/50">{label}</span>
      </span>
    </div>
  );
}

/** Menu "⋯" com as ações que mexem na conta (para não ficarem soltas e serem tocadas sem querer). */
export function ActionsMenu({
  items,
}: {
  items: {
    label: string;
    icon: ReactNode;
    onClick: () => void;
    danger?: boolean;
  }[];
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) =>
      !ref.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  if (!items.length) return <span className="hidden w-10 sm:block" />;
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="Mais ações"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${open ? "border-primary-gold/60 text-primary-gold" : "border-primary-gold/15 text-primary-gold/55 hover:border-primary-gold/45 hover:text-primary-gold"}`}
      >
        <LuEllipsis size={17} />
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-1.5 w-52 overflow-hidden rounded-xl border border-primary-gold/30 bg-[#15120f] p-1 shadow-[0_12px_32px_rgba(0,0,0,0.55)]"
        >
          {items.map((it) => (
            <button
              key={it.label}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                it.onClick();
              }}
              className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors ${
                it.danger
                  ? "text-invalid-color/90 hover:bg-invalid-color/10"
                  : "text-primary-gold/80 hover:bg-primary-gold/10 hover:text-primary-gold"
              }`}
            >
              {it.icon} {it.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function SectionTitle({
  icon,
  title,
  count,
  hint,
}: {
  icon: ReactNode;
  title: string;
  count: number;
  hint?: string;
}) {
  return (
    <div className="flex items-end justify-between gap-2 px-1">
      <span className="flex items-center gap-2 text-primary-gold/70">
        {icon}
        <span className="text-xs font-semibold uppercase tracking-widest">
          {title}
        </span>
        <span className="rounded-full bg-primary-gold/10 px-1.5 text-[10px] text-primary-gold/70">
          {count}
        </span>
      </span>
      {hint && (
        <span className="hidden text-[11px] text-primary-gold/40 sm:block">
          {hint}
        </span>
      )}
    </div>
  );
}

export default function UsersTab({
  admins,
  requests,
  profiles,
  currentUid,
  can,
  onManageProfiles,
}: {
  admins: (AdminType & { id: string })[];
  requests: (AdminRequestType & { id: string })[];
  profiles: PermissionProfile[];
  currentUid: string | null;
  can: { approve: boolean; remove: boolean; profiles: boolean };
  onManageProfiles: () => void;
}) {
  const { addAlert } = useAlert();
  const ask = useConfirm();
  const [busy, setBusy] = useState(false);
  // Linha com o nome em edição (a própria, ou qualquer uma para um master)
  const [editingName, setEditingName] = useState<string | null>(null);
  // Perfil escolhido para cada pedido antes de aprovar (padrão: Sem acesso, até alguém escolher)
  const [approveAs, setApproveAs] = useState<Record<string, string | null>>({});
  const defaultProfile: string | null = NO_ACCESS;
  const chosenFor = (id: string) =>
    id in approveAs ? approveAs[id] : defaultProfile;
  // Último acesso de cada admin (só o servidor lê do login); null = ainda carregando ou falhou
  const [activity, setActivity] = useState<Record<string, AdminActivity> | null>(null);
  const adminIds = admins.map((a) => a.id).join(",");
  useEffect(() => {
    let alive = true;
    adminApi.adminsActivity().then((res) => {
      if (alive && res.ok) setActivity(res.data.activity);
    });
    return () => {
      alive = false;
    };
  }, [adminIds]);
  // Quem está no admin agora (sinal de vida); o relógio refaz "ausente há…" e "fora"
  const [presence, setPresence] = useState<Record<string, PresenceDoc>>({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const stop = AdminPresenceRepository.subscribe(setPresence, () => {});
    const tick = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      stop();
      window.clearInterval(tick);
    };
  }, []);

  async function run(
    action: () => Promise<boolean>,
    success: string,
    failure: string,
  ) {
    setBusy(true);
    const ok = await action();
    setBusy(false);
    addAlert(ok ? success : failure);
  }

  async function handleApprove(request: AdminRequestType & { id: string }) {
    const profileId = chosenFor(request.id);
    const name = accessLook(profileId, profiles).name;
    if (!(await ask({ title: `Liberar o admin para ${request.email}?`, message: <>Com o perfil <b>{name}</b>.</>, confirmLabel: "Liberar" })))
      return;
    run(
      () => AdminRepository.approve(request.id, request.email, profileId),
      `${request.email} agora é administrador (${name}).`,
      "Erro ao aprovar o pedido.",
    );
  }

  async function handleReject(request: AdminRequestType & { id: string }) {
    if (!(await ask({ title: `Recusar o pedido de ${request.email}?`, confirmLabel: "Recusar", danger: true }))) return;
    run(
      () => AdminRepository.reject(request.id),
      "Pedido recusado.",
      "Erro ao recusar o pedido.",
    );
  }

  async function handleRevoke(admin: AdminType & { id: string }) {
    const label = admin.email ?? admin.id;
    if (
      !(await ask({
        title: `Remover o acesso de administrador de ${label}?`,
        message: "A conta continua existindo; a pessoa só deixa de entrar no admin.",
        confirmLabel: "Remover acesso",
        danger: true,
      }))
    )
      return;
    run(
      () => AdminRepository.revoke(admin.id),
      `${label} não é mais administrador.`,
      "Erro ao remover o acesso.",
    );
  }

  function handleProfile(
    admin: AdminType & { id: string },
    profileId: string | null,
  ) {
    if (!currentUid) return;
    const label = admin.email ?? admin.id;
    run(
      () => AdminRepository.setProfile(admin.id, profileId, currentUid),
      `${label} agora está em “${accessLook(profileId, profiles).name}”.`,
      "Erro ao trocar o perfil.",
    );
  }

  async function handleDelete(uid: string, label: string) {
    if (
      !(await ask({
        title: `Excluir de vez a conta de ${label}?`,
        message: "Apaga o login e todos os dados da conta (inclusive aluguéis encerrados, se ela também alugou jogos). Não dá para desfazer.",
        confirmLabel: "Excluir conta",
        danger: true,
      }))
    )
      return;
    setBusy(true);
    const result = await adminApi.deleteAccount(uid);
    setBusy(false);
    addAlert(result.ok ? `Conta de ${label} excluída.` : result.message);
  }

  // Master só é removido/excluído por outro master (também garantido nas regras do banco).
  const currentIsMaster = admins.some(
    (a) => a.id === currentUid && a.role === "master",
  );
  const masters = admins.filter((a) => a.role === "master").length;
  const total = admins.filter(
    (a) => a.role !== "master" && !a.profileId,
  ).length;
  const noAccess = admins.filter(
    (a) => a.role !== "master" && a.profileId === NO_ACCESS,
  ).length;
  const withProfile = admins.length - masters - total - noAccess;
  const manage = can.profiles ? onManageProfiles : undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 pb-6">
      {busy && <LoaderFullscreen />}

      {/* Resumo */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Stat
          icon={<LuUsers size={18} />}
          value={admins.length}
          label="administradores"
        />
        <Stat
          icon={<LuShieldCheck size={18} />}
          value={withProfile}
          label="com perfil"
        />
        <Stat
          icon={<LuBan size={18} />}
          value={noAccess}
          label="sem acesso"
          tone={noAccess > 0 ? "warn" : undefined}
        />
        <Stat
          icon={<LuTriangleAlert size={18} />}
          value={total}
          label="acesso total"
          tone={total > 0 && profiles.length > 0 ? "warn" : undefined}
        />
        <Stat
          icon={<LuClock size={18} />}
          value={requests.length}
          label={
            requests.length === 1 ? "pedido esperando" : "pedidos esperando"
          }
          tone={requests.length ? "warn" : undefined}
        />
      </div>

      {/* Pedidos de acesso */}
      {requests.length > 0 && (
        <section className="flex flex-col gap-2">
          <SectionTitle
            icon={<LuUserPlus size={15} />}
            title="Pedidos de acesso"
            count={requests.length}
            hint="Escolha o perfil antes de aprovar"
          />
          {requests.map((request) => (
            <div
              key={request.id}
              className="flex flex-col gap-3 rounded-2xl border border-yellow-500/30 bg-yellow-500/[0.04] p-3.5 sm:flex-row sm:items-center"
            >
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar email={request.email} color="" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm font-semibold text-primary-gold">
                    {request.email}
                  </span>
                  <span className="text-[11px] text-primary-gold/45">
                    Pediu acesso {since(request.createdAt)}
                  </span>
                </span>
              </div>
              {can.approve ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <ProfileDropdown
                    label={`Perfil de ${request.email}`}
                    value={chosenFor(request.id)}
                    profiles={profiles}
                    locked={!can.profiles}
                    lockedReason="Entra sem acesso. Escolher outro perfil precisa da permissão “Perfis de permissão”"
                    onChange={(id) =>
                      setApproveAs((m) => ({ ...m, [request.id]: id }))
                    }
                    onManage={manage}
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleReject(request)}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary-gold/20 px-3 text-xs font-semibold text-primary-gold/60 transition-colors hover:border-invalid-color/50 hover:text-invalid-color sm:flex-none"
                    >
                      <LuX size={14} /> Recusar
                    </button>
                    <button
                      onClick={() => handleApprove(request)}
                      className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary-gold px-4 text-xs font-bold text-primary-black transition-colors hover:bg-primary-gold/90 sm:flex-none"
                    >
                      <LuCheck size={14} strokeWidth={3} /> Aprovar
                    </button>
                    <ActionsMenu
                      items={
                        can.remove
                          ? [
                              {
                                label: "Excluir a conta",
                                icon: <LuTrash2 size={14} />,
                                danger: true,
                                onClick: () =>
                                  handleDelete(request.id, request.email),
                              },
                            ]
                          : []
                      }
                    />
                  </div>
                </div>
              ) : (
                <span className="text-[11px] text-primary-gold/45">
                  Aprovar precisa da permissão “Aprovar e remover acessos”.
                </span>
              )}
            </div>
          ))}
        </section>
      )}

      {/* Administradores */}
      <section className="flex flex-col gap-2">
        <SectionTitle
          icon={<LuShieldCheck size={15} />}
          title="Administradores"
          count={admins.length}
          hint="O perfil diz o que cada um pode fazer"
        />
        <div className="flex flex-col overflow-visible rounded-2xl border border-primary-gold/15 bg-secondary-black/40">
          {admins.map((admin, i) => {
            const isSelf = admin.id === currentUid;
            const isMasterRow = admin.role === "master";
            const protectedRow = isMasterRow && !currentIsMaster;
            const look = accessLook(admin.profileId, profiles, isMasterRow);
            const email = admin.email ?? admin.id;
            const actions =
              isSelf || protectedRow
                ? []
                : [
                    ...(can.approve
                      ? [
                          {
                            label: "Remover acesso",
                            icon: <LuUserMinus size={14} />,
                            onClick: () => handleRevoke(admin),
                          },
                        ]
                      : []),
                    ...(can.remove
                      ? [
                          {
                            label: "Excluir a conta",
                            icon: <LuTrash2 size={14} />,
                            danger: true,
                            onClick: () => handleDelete(admin.id, email),
                          },
                        ]
                      : []),
                  ];
            return (
              <div
                key={admin.id}
                className={`flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center ${i ? "border-t border-primary-gold/10" : ""}`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <Avatar
                    email={email}
                    name={admin.name}
                    photoUrl={admin.photoUrl}
                    color={look.color}
                    master={isMasterRow}
                  />
                  {editingName === admin.id ? (
                    <AdminNameEditor
                      initial={admin.name ?? ""}
                      label={`Nome de ${email}`}
                      onSave={async (name) => {
                        await AdminRepository.setName(admin.id, name);
                        // A muralha da lenda acompanha (falhar aqui não desfaz o nome)
                        if (name) lendaApi.syncWallName(admin.id, admin.name ?? null).catch(() => {});
                        addAlert(
                          name
                            ? `Nome de ${email}: ${name}.`
                            : `Nome de ${email} apagado.`,
                        );
                      }}
                      onClose={() => setEditingName(null)}
                    />
                  ) : (
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-primary-gold">
                          {admin.name?.trim() || email}
                        </span>
                        {/* Conquistas: só as que a pessoa tem (todas aparecem em Minha conta) */}
                        <EarnedBadges achievements={admin.achievements} />
                        {isSelf && (
                          <span className="shrink-0 rounded-full bg-primary-gold px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-primary-black">
                            você
                          </span>
                        )}
                        <PresenceBadge presence={presence[admin.id]} now={now} />
                        {!admin.name?.trim() && (
                          <span className="shrink-0 rounded-full border border-orange-300/40 px-1.5 py-px text-[9px] font-semibold text-orange-300/90">
                            sem nome
                          </span>
                        )}
                        {(isSelf || currentIsMaster) && (
                          <button
                            type="button"
                            onClick={() => setEditingName(admin.id)}
                            aria-label={`Trocar o nome de ${email}`}
                            title="Trocar o nome"
                            className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-md text-primary-gold/40 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
                          >
                            <LuPencil size={12} />
                          </button>
                        )}
                      </span>
                      {/* E-mail numa linha (corta só ele); o resto quebra linha em vez de sumir */}
                      {admin.name?.trim() && <span className="truncate text-[11px] text-primary-gold/45">{email}</span>}
                      <span className="text-[11px] leading-snug text-primary-gold/45">
                        {activity && (
                          <LastAccess
                            activity={activity[admin.id]}
                            presence={presence[admin.id]}
                            now={now}
                          />
                        )}
                        {admin.createdAt
                          ? `Admin desde ${formatDate(admin.createdAt)}`
                          : "Admin"}
                        {protectedRow && " · protegido (só outro master mexe)"}
                      </span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {isMasterRow ? (
                    <span
                      title="Master tem acesso máximo, sempre: não dá para limitar."
                      className="flex h-10 flex-1 items-center gap-2 rounded-xl border border-primary-gold/40 bg-primary-gold/[0.08] px-3 sm:w-[230px] sm:flex-none"
                    >
                      <LuCrown
                        size={14}
                        className="shrink-0 text-primary-gold"
                      />
                      <span className="flex min-w-0 flex-col leading-tight">
                        <span className="text-[13px] font-bold text-primary-gold">
                          Master
                        </span>
                        <span className="text-[10px] text-primary-gold/50">
                          Acesso máximo, sempre
                        </span>
                      </span>
                    </span>
                  ) : (
                    <div className="min-w-0 flex-1 sm:flex-none">
                      <ProfileDropdown
                        label={`Perfil de ${email}`}
                        value={admin.profileId}
                        profiles={profiles}
                        // Ninguém troca o próprio perfil (garantido também no banco)
                        locked={!can.profiles || isSelf}
                        lockedReason={
                          isSelf
                            ? "Ninguém troca o próprio perfil"
                            : "Trocar o perfil precisa da permissão “Perfis de permissão”"
                        }
                        onChange={(id) => handleProfile(admin, id)}
                        onManage={manage}
                      />
                    </div>
                  )}
                  <ActionsMenu items={actions} />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
