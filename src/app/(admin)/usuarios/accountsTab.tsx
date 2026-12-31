"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  LuArrowLeft,
  LuCircleAlert,
  LuClock,
  LuMailWarning,
  LuPackage,
  LuRefreshCw,
  LuSearch,
  LuShieldAlert,
  LuShieldPlus,
  LuTrash2,
  LuUserX,
  LuX,
} from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import LoaderFullscreen from "@/components/loaderFullscreen";
import { useAlert } from "@/contexts/alertProvider";
import { NO_ACCESS, type PermissionProfile } from "@/permissions/catalog";
import AdminRepository from "@/services/repositories/AdminRepository";
import { adminApi } from "@/services/rentalApi";
import type { AccountRow } from "@/app/api/accounts/list/route";
import ProfileDropdown, { accessLook } from "./profileDropdown";
import { ActionsMenu } from "./usersTab";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function when(ms: number | null): string {
  if (!ms) return "nunca";
  const days = Math.floor((Date.now() - ms) / 86_400_000);
  if (days <= 0) return "hoje";
  if (days === 1) return "ontem";
  if (days < 30) return `há ${days} dias`;
  return new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function Chip({ icon, children, tone }: { icon: React.ReactNode; children: React.ReactNode; tone?: "warn" | "muted" }) {
  return (
    <span
      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
        tone === "warn" ? "bg-yellow-500/10 text-yellow-300/85" : tone === "muted" ? "bg-primary-gold/5 text-primary-gold/45" : "bg-primary-gold/10 text-primary-gold/80"
      }`}
    >
      {icon} {children}
    </span>
  );
}

/**
 * Confirmação em duas etapas para tornar uma conta administradora: primeiro os
 * dados, o perfil e a caixinha "conheço esta pessoa"; depois o "tem certeza?".
 */
function PromoteDialog({
  account,
  profiles,
  canPickProfile,
  onCancel,
  onConfirm,
}: {
  account: AccountRow;
  profiles: PermissionProfile[];
  canPickProfile: boolean;
  onCancel: () => void;
  onConfirm: (profileId: string | null) => void;
}) {
  const [step, setStep] = useState<1 | 2>(1);
  const [profileId, setProfileId] = useState<string | null>(NO_ACCESS);
  const [known, setKnown] = useState(false);
  const look = accessLook(profileId, profiles);

  useBackToClose(true, onCancel, { esc: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div role="dialog" aria-modal="true" aria-labelledby="promote-title" className="modal-skin flex w-full max-w-md flex-col gap-4 rounded-2xl border border-primary-gold/30 bg-[#15120f] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
        <div className="flex items-start justify-between gap-3">
          <span className="flex items-center gap-2.5">
            <span className={`flex h-10 w-10 items-center justify-center rounded-full ${step === 1 ? "bg-primary-gold/15 text-primary-gold" : "bg-yellow-500/15 text-yellow-300"}`}>
              {step === 1 ? <LuShieldPlus size={19} /> : <LuShieldAlert size={19} />}
            </span>
            <span className="flex flex-col">
              <h2 id="promote-title" className="text-base font-bold text-primary-gold">
                {step === 1 ? "Tornar administrador" : "Tem certeza?"}
              </h2>
              <span className="text-[11px] text-primary-gold/45">Etapa {step} de 2</span>
            </span>
          </span>
          <button type="button" onClick={onCancel} aria-label="Cancelar" className="rounded-lg p-1.5 text-primary-gold/50 hover:text-primary-gold">
            <LuX size={17} />
          </button>
        </div>

        {step === 1 ? (
          <>
            <div className="flex flex-col gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-3">
              <span className="truncate text-sm font-semibold text-primary-gold">{account.email}</span>
              {account.customerName && <span className="text-xs text-primary-gold/60">Cliente do aluguel: {account.customerName}</span>}
              <span className="text-[11px] text-primary-gold/45">
                Conta criada {when(account.createdAt)} · último acesso {when(account.lastSignInAt)}
              </span>
              {!account.verified && (
                <span className="mt-1 flex items-start gap-1.5 text-[11px] text-yellow-300/85">
                  <LuMailWarning size={13} className="mt-px shrink-0" /> Ainda não confirmou o e-mail: só consegue entrar no admin depois de confirmar.
                </span>
              )}
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/50">Entra com o perfil</span>
              <ProfileDropdown
                label="Perfil do novo administrador"
                value={profileId}
                profiles={profiles}
                locked={!canPickProfile}
                lockedReason="Entra sem acesso. Escolher outro perfil precisa da permissão “Perfis de permissão”"
                onChange={setProfileId}
              />
              <span className="text-[11px] text-primary-gold/45">
                {profileId === NO_ACCESS ? "Sem acesso: a pessoa entra, mas não abre nada até você escolher um perfil para ela." : `Com “${look.name}”, ela vê e faz só o que esse perfil libera.`}
              </span>
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-primary-gold/15 p-3 text-xs leading-relaxed text-primary-gold/75 hover:border-primary-gold/35">
              <input type="checkbox" checked={known} onChange={(e) => setKnown(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#e6c56b]" />
              Conheço esta pessoa e quero dar acesso à área do administrador do Carcassonne Pub.
            </label>

            <div className="flex gap-2">
              <button type="button" onClick={onCancel} className="h-10 flex-1 rounded-xl border border-primary-gold/25 text-sm text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold">
                Cancelar
              </button>
              <button
                type="button"
                disabled={!known}
                onClick={() => setStep(2)}
                className="h-10 flex-1 rounded-xl bg-primary-gold text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Continuar
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2 rounded-xl border border-yellow-500/30 bg-yellow-500/[0.06] p-3.5 text-sm leading-relaxed text-primary-gold/85">
              <span>
                <strong className="text-primary-gold">{account.email}</strong> vai poder entrar na área do administrador com{" "}
                <strong className="text-primary-gold">{look.name}</strong>.
              </span>
              <span className="text-xs text-primary-gold/60">
                A conta continua a mesma{account.customerName ? " (os aluguéis e o cadastro de cliente não mudam)" : ""}. Para desfazer, use “Remover acesso” na aba Usuários.
              </span>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary-gold/25 text-sm text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
              >
                <LuArrowLeft size={15} /> Voltar
              </button>
              <button
                type="button"
                onClick={() => onConfirm(profileId)}
                className="h-10 flex-[1.4] rounded-xl bg-primary-gold text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90"
              >
                Sim, tornar administrador
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

/**
 * Excluir de vez, em duas etapas: o que vai sair (e a caixinha "não tem volta")
 * e depois o "tem certeza?". Um erro do servidor (ex.: aluguel em andamento)
 * aparece aqui mesmo, sem fechar a janela.
 */
function DeleteDialog({ account, onCancel, onConfirm }: { account: AccountRow; onCancel: () => void; onConfirm: () => Promise<string | null> }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [understood, setUnderstood] = useState(false);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useBackToClose(true, () => (working ? false : onCancel()), { esc: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !working && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel, working]);

  const gone = [
    "O login: a pessoa não consegue mais entrar com este e-mail (sai do Firebase Auth).",
    ...(account.customerName ? ["O cadastro de cliente do aluguel e o histórico de aluguéis encerrados."] : []),
    ...(account.requested ? ["O pedido de acesso ao admin."] : []),
  ];

  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 backdrop-blur-sm sm:items-center"
      onMouseDown={(e) => e.target === e.currentTarget && !working && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-title"
        className="modal-skin flex w-full max-w-md flex-col gap-4 rounded-2xl border border-invalid-color/40 bg-[#15120f] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.6)]"
      >
        <div className="flex items-start justify-between gap-3">
          <span className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-invalid-color/15 text-invalid-color">
              <LuTrash2 size={18} />
            </span>
            <span className="flex flex-col">
              <h2 id="delete-title" className="text-base font-bold text-primary-gold">
                {step === 1 ? "Excluir a conta" : "Tem certeza?"}
              </h2>
              <span className="text-[11px] text-primary-gold/45">Etapa {step} de 2</span>
            </span>
          </span>
          <button type="button" onClick={onCancel} disabled={working} aria-label="Cancelar" className="rounded-lg p-1.5 text-primary-gold/50 hover:text-primary-gold">
            <LuX size={17} />
          </button>
        </div>

        {step === 1 ? (
          <>
            <div className="flex flex-col gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-3">
              <span className="truncate text-sm font-semibold text-primary-gold">{account.email}</span>
              {account.customerName && <span className="text-xs text-primary-gold/60">Cliente do aluguel: {account.customerName}</span>}
              <span className="text-[11px] text-primary-gold/45">
                Conta criada {when(account.createdAt)} · último acesso {when(account.lastSignInAt)}
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/50">O que vai ser apagado</span>
              <ul className="flex flex-col gap-1 text-xs leading-relaxed text-primary-gold/75">
                {gone.map((g) => (
                  <li key={g} className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-invalid-color/70" />
                    {g}
                  </li>
                ))}
              </ul>
              <span className="text-[11px] text-primary-gold/45">Com aluguel em andamento ou reembolso pendente, a exclusão é recusada.</span>
            </div>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-invalid-color/25 p-3 text-xs leading-relaxed text-primary-gold/75 hover:border-invalid-color/45">
              <input type="checkbox" checked={understood} onChange={(e) => setUnderstood(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[#e05a4f]" />
              Entendo que a conta some de vez e que não dá para desfazer.
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={onCancel} className="h-10 flex-1 rounded-xl border border-primary-gold/25 text-sm text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold">
                Cancelar
              </button>
              <button
                type="button"
                disabled={!understood}
                onClick={() => setStep(2)}
                className="h-10 flex-1 rounded-xl border border-invalid-color/60 bg-invalid-color/15 text-sm font-bold text-invalid-color transition-colors hover:bg-invalid-color/25 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Continuar
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-2 rounded-xl border border-invalid-color/35 bg-invalid-color/[0.07] p-3.5 text-sm leading-relaxed text-primary-gold/85">
              <span>
                A conta <strong className="text-primary-gold">{account.email}</strong> vai ser excluída de vez, com o login.
              </span>
              <span className="text-xs text-primary-gold/60">Se a pessoa quiser voltar, vai precisar criar uma conta nova.</span>
            </div>
            {error && (
              <p role="alert" className="flex items-start gap-2 rounded-xl border border-invalid-color/40 bg-invalid-color/10 p-3 text-xs text-invalid-color">
                <LuCircleAlert size={14} className="mt-px shrink-0" /> {error}
              </p>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={working}
                onClick={() => setStep(1)}
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary-gold/25 text-sm text-primary-gold/75 hover:border-primary-gold/60 hover:text-primary-gold"
              >
                <LuArrowLeft size={15} /> Voltar
              </button>
              <button
                type="button"
                disabled={working}
                onClick={async () => {
                  setWorking(true);
                  setError(null);
                  const problem = await onConfirm();
                  setWorking(false);
                  if (problem) setError(problem);
                }}
                className="h-10 flex-[1.4] rounded-xl bg-invalid-color text-sm font-bold text-white transition-colors hover:bg-invalid-color/90 disabled:opacity-60"
              >
                {working ? "Excluindo…" : "Sim, excluir de vez"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

type Filter = "todas" | "clientes" | "pedidos";

/** Todas as contas do site que não são admin (clientes do aluguel e outras). */
export default function AccountsTab({
  profiles,
  canPromote,
  canPickProfile,
  canDelete,
}: {
  profiles: PermissionProfile[];
  canPromote: boolean;
  canPickProfile: boolean;
  canDelete: boolean;
}) {
  const { addAlert } = useAlert();
  const [state, setState] = useState<{ status: "loading" } | { status: "error"; message: string } | { status: "ready"; accounts: AccountRow[]; truncated: boolean }>({
    status: "loading",
  });
  const [attempt, setAttempt] = useState(0);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("todas");
  const [promoting, setPromoting] = useState<AccountRow | null>(null);
  const [deleting, setDeleting] = useState<AccountRow | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setState({ status: "loading" });
    adminApi.listAccounts().then((res) => {
      if (!alive) return;
      setState(res.ok ? { status: "ready", accounts: res.data.accounts, truncated: res.data.truncated } : { status: "error", message: res.message });
    });
    return () => {
      alive = false;
    };
  }, [attempt]);

  const accounts = state.status === "ready" ? state.accounts : [];
  const shown = useMemo(() => {
    const words = fold(q).split(/\s+/).filter(Boolean);
    return accounts.filter((a) => {
      if (filter === "clientes" && !a.customerName) return false;
      if (filter === "pedidos" && !a.requested) return false;
      const hay = fold(`${a.email} ${a.customerName ?? ""}`);
      return words.every((w) => hay.includes(w));
    });
  }, [accounts, q, filter]);

  const promote = async (a: AccountRow, profileId: string | null) => {
    setPromoting(null);
    setBusy(true);
    const ok = await AdminRepository.promote(a.uid, a.email, profileId);
    setBusy(false);
    if (ok) {
      addAlert(`${a.email} agora é administrador (${accessLook(profileId, profiles).name}).`);
      setState((s) => (s.status === "ready" ? { ...s, accounts: s.accounts.filter((x) => x.uid !== a.uid) } : s));
    } else addAlert("Não foi possível tornar a conta administradora. Confira se seu perfil tem “Aprovar e remover acessos”.");
  };

  /** Exclui pela mesma rota da aba Usuários (dados e login). Devolve o erro para mostrar na janela. */
  const remove = async (a: AccountRow): Promise<string | null> => {
    const res = await adminApi.deleteAccount(a.uid);
    if (!res.ok) return res.message;
    setDeleting(null);
    addAlert(`Conta de ${a.email} excluída.`);
    setState((s) => (s.status === "ready" ? { ...s, accounts: s.accounts.filter((x) => x.uid !== a.uid) } : s));
    return null;
  };

  const counts = { todas: accounts.length, clientes: accounts.filter((a) => a.customerName).length, pedidos: accounts.filter((a) => a.requested).length };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-6">
      {busy && <LoaderFullscreen />}
      {promoting && (
        <PromoteDialog account={promoting} profiles={profiles} canPickProfile={canPickProfile} onCancel={() => setPromoting(null)} onConfirm={(id) => promote(promoting, id)} />
      )}
      {deleting && <DeleteDialog account={deleting} onCancel={() => setDeleting(null)} onConfirm={() => remove(deleting)} />}

      <p className="text-xs leading-relaxed text-primary-gold/55">
        Todo mundo que tem login no site e <strong className="text-primary-gold/80">não</strong> é administrador: clientes do aluguel e contas que pediram acesso. Daqui dá para
        transformar uma conta em administrador sem a pessoa precisar pedir.
      </p>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-primary-gold/20 bg-secondary-black/70 px-3 focus-within:border-primary-gold/60">
          <LuSearch size={15} className="shrink-0 text-primary-gold/50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Procurar por e-mail ou nome"
            className="min-w-0 flex-1 bg-transparent text-sm text-primary-gold outline-none placeholder:text-primary-gold/35"
          />
          {q && (
            <button type="button" onClick={() => setQ("")} aria-label="Limpar a busca" className="text-primary-gold/50 hover:text-primary-gold">
              <LuX size={14} />
            </button>
          )}
        </label>
        <div role="radiogroup" aria-label="Filtrar contas" className="flex shrink-0 gap-1 rounded-xl border border-primary-gold/20 bg-secondary-black/70 p-1">
          {(
            [
              ["todas", "Todas"],
              ["clientes", "Clientes do aluguel"],
              ["pedidos", "Pediram acesso"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={filter === id}
              onClick={() => setFilter(id)}
              className={`flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                filter === id ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/55 hover:text-primary-gold/85"
              }`}
            >
              {label} <span className="text-[10px] opacity-70">{counts[id]}</span>
            </button>
          ))}
        </div>
      </div>

      {state.status === "loading" && (
        <div className="flex flex-col gap-2" aria-busy="true">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-[68px] animate-pulse rounded-2xl border border-primary-gold/10 bg-secondary-black/40" />
          ))}
        </div>
      )}

      {state.status === "error" && (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-invalid-color/30 bg-invalid-color/[0.05] p-5 text-center text-sm text-primary-gold/75">
          <LuCircleAlert size={22} className="text-invalid-color" />
          {state.message}
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="flex items-center gap-1.5 rounded-xl border border-primary-gold/30 px-3.5 py-2 text-xs font-semibold text-primary-gold hover:bg-primary-gold/10"
          >
            <LuRefreshCw size={13} /> Tentar de novo
          </button>
        </div>
      )}

      {state.status === "ready" && (
        <>
          {shown.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-primary-gold/20 px-5 py-8 text-center text-sm text-primary-gold/50">
              {accounts.length === 0 ? "Nenhuma conta além dos administradores." : "Nenhuma conta com esse filtro ou busca."}
            </p>
          ) : (
            <ul className="flex flex-col rounded-2xl border border-primary-gold/15 bg-secondary-black/40">
              {shown.map((a, i) => (
                <li key={a.uid} className={`flex flex-col gap-2.5 p-3.5 sm:flex-row sm:items-center ${i ? "border-t border-primary-gold/10" : ""}`}>
                  <div className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="truncate text-sm font-semibold text-primary-gold">{a.customerName ?? a.email}</span>
                    {a.customerName && <span className="truncate text-xs text-primary-gold/60">{a.email}</span>}
                    <span className="flex flex-wrap items-center gap-1.5">
                      {a.customerName && <Chip icon={<LuPackage size={10} />}>cliente do aluguel</Chip>}
                      {a.requested && (
                        <Chip icon={<LuClock size={10} />} tone="warn">
                          pediu acesso
                        </Chip>
                      )}
                      {!a.verified && (
                        <Chip icon={<LuMailWarning size={10} />} tone="warn">
                          e-mail não confirmado
                        </Chip>
                      )}
                      {a.disabled && (
                        <Chip icon={<LuUserX size={10} />} tone="muted">
                          conta desativada
                        </Chip>
                      )}
                      <span className="text-[11px] text-primary-gold/40">
                        criada {when(a.createdAt)} · último acesso {when(a.lastSignInAt)}
                      </span>
                    </span>
                  </div>
                  {(canPromote || canDelete) && (
                    <div className="flex shrink-0 gap-2">
                      {canPromote && (
                        <button
                          type="button"
                          onClick={() => setPromoting(a)}
                          className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded-xl border border-primary-gold/35 px-3.5 text-xs font-semibold text-primary-gold transition-colors hover:border-primary-gold/70 hover:bg-primary-gold/10 sm:flex-none"
                        >
                          <LuShieldPlus size={15} /> Tornar administrador
                        </button>
                      )}
                      {canDelete && (
                        <ActionsMenu items={[{ label: "Excluir a conta", icon: <LuTrash2 size={14} />, danger: true, onClick: () => setDeleting(a) }]} />
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {state.truncated && <p className="text-center text-[11px] text-primary-gold/40">Mostrando as primeiras 5.000 contas.</p>}
          {!canPromote && (
            <p className="text-center text-[11px] text-primary-gold/45">Tornar alguém administrador precisa da permissão “Aprovar e remover acessos”.</p>
          )}
        </>
      )}
    </div>
  );
}
