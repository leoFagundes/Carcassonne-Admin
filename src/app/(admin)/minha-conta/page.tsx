"use client";

/**
 * Minha conta (clique no próprio nome no pé do menu): foto, nome, senha e a
 * sessão deste aparelho. Aberta para todo admin, sem permissão própria.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "firebase/auth";
import { LuAward, LuCrown, LuKeyRound, LuLogOut, LuMonitorSmartphone, LuPencil, LuRefreshCw, LuShieldCheck, LuShieldOff, LuUserRound } from "react-icons/lu";
import AdminNameEditor from "@/components/adminNameEditor";
import FreelancerPhotoPicker from "@/components/freelancerPhotoPicker";
import AchievementSeal, { ACHIEVEMENT_BAIT, ACHIEVEMENT_NAME } from "@/components/lenda/achievementSeal";
import LendaSeal from "@/components/lenda/lendaSeal";
import WaxSeal from "@/components/lenda/waxSeal";
import { useLenda } from "@/contexts/lendaProvider";
import Link from "next/link";
import { formatDay } from "@/components/lenda/shared";
import { hasAchievement } from "@/lenda/core";
import { useAlert } from "@/contexts/alertProvider";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import type { Access } from "@/permissions/catalog";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { auth } from "@/services/firebaseConfig";
import { accountApi } from "@/services/rentalApi";
import AdminRepository from "@/services/repositories/AdminRepository";
import { adminDisplayName } from "@/utils/adminName";
import { sessionHours } from "@/utils/generalSettings";
import { renewSession, sessionExpiresAt, sessionStartedAt } from "../sessionTimer";

const card = "flex flex-col gap-4 rounded-2xl border border-primary-gold/15 bg-secondary-black/55 p-4 sm:p-5";
const btn =
  "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border px-3.5 py-2 text-sm font-semibold transition-colors disabled:cursor-wait disabled:opacity-50";
const btnGold = `${btn} border-primary-gold/30 text-primary-gold/85 hover:border-primary-gold/60 hover:bg-primary-gold/10 hover:text-primary-gold`;
const btnDanger = `${btn} border-invalid-color/35 text-invalid-color/90 hover:border-invalid-color/70 hover:bg-invalid-color/10`;

/** "10/12/2026 às 21:40" */
function when(ms: number): string {
  const d = new Date(ms);
  const date = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  const time = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${date} às ${time}`;
}

/** 24 → "1 dia"; 8 → "8 horas"; 36 → "36 horas". */
function hoursLabel(h: number): string {
  if (h % 24 === 0) return h === 24 ? "1 dia" : `${h / 24} dias`;
  return h === 1 ? "1 hora" : `${h} horas`;
}

/** "Chrome no Windows", "Safari no iPhone"... (só para reconhecer o aparelho). */
function deviceLabel(ua: string): string {
  const system = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\/|FxiOS/.test(ua) ? "Firefox" : /Chrome\/|CriOS/.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Navegador";
  return system ? `${browser} no ${system}` : browser;
}

function accessLabel(access: Access): { text: string; icon: ReactNode } {
  switch (access.kind) {
    case "master":
      return { text: "Master (pode tudo)", icon: <LuCrown size={13} /> };
    case "total":
      return { text: "Acesso total", icon: <LuShieldCheck size={13} /> };
    case "profile":
      return { text: `Perfil ${access.name}`, icon: <LuShieldCheck size={13} /> };
    default:
      return { text: "Sem acesso liberado", icon: <LuShieldOff size={13} /> };
  }
}

function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className={card} aria-label={title}>
      <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.12em] text-primary-gold/70">
        <span className="text-primary-gold/55">{icon}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-3">
      <span className="w-44 shrink-0 text-[11px] uppercase tracking-wider text-primary-gold/40">{label}</span>
      <span className="min-w-0 break-words text-sm text-primary-gold/85">{children}</span>
    </div>
  );
}

export default function MinhaContaPage() {
  const router = useRouter();
  const { addAlert } = useAlert();
  const configs = useSiteConfig();
  const { ready, uid, me, access } = usePermissions();
  const lenda = useLenda();
  const [editingName, setEditingName] = useState(false);
  const [savingPhoto, setSavingPhoto] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  const [endingAll, setEndingAll] = useState(false);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [device, setDevice] = useState("");

  // O prazo anda com o uso: relê a cada 30 s
  useEffect(() => {
    setDevice(deviceLabel(navigator.userAgent));
    sessionStartedAt().then(setStartedAt);
    const read = () => setExpiresAt(sessionExpiresAt());
    read();
    const timer = window.setInterval(read, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!ready || !uid) return null;

  const user = auth.currentUser;
  const hasPassword = !!user?.providerData.some((p) => p.providerId === "password");
  const lastSignIn = user?.metadata.lastSignInTime ? Date.parse(user.metadata.lastSignInTime) : null;
  const idleHours = sessionHours(configs?.adminSessionHours);
  const role = accessLabel(access);
  const guardian = hasAchievement(me.achievements);
  const lendaDone = !!lenda.progress?.finishedAt || !!guardian;

  async function changePhoto(photo: { url: string; source: "upload" | "mural" } | null) {
    if (!uid) return;
    setSavingPhoto(true);
    try {
      await AdminRepository.setPhoto(uid, photo, { url: me.photoUrl ?? undefined, source: me.photoSource ?? undefined });
      addAlert(photo ? "Foto salva." : "Foto removida.");
    } catch (error) {
      console.error("Erro ao salvar a foto:", error);
      addAlert("Não foi possível salvar a foto. Confira a internet e tente de novo.");
    } finally {
      setSavingPhoto(false);
    }
  }

  async function sendReset() {
    if (!me.email) return;
    setSendingReset(true);
    const result = await accountApi.sendPasswordReset(me.email, "admin");
    setSendingReset(false);
    addAlert(result.ok ? `Link para trocar a senha enviado para ${me.email}. Confira também o spam.` : result.message);
  }

  function renew() {
    renewSession();
    const next = sessionExpiresAt();
    setExpiresAt(next);
    if (next) addAlert(`Sessão renovada. Sem uso, sai em ${when(next)}.`);
  }

  async function logout() {
    try {
      await signOut(auth);
      router.push("/");
    } catch (error) {
      console.error("Erro ao sair:", error);
    }
  }

  async function endAll() {
    setEndingAll(true);
    const result = await accountApi.signOutEverywhere();
    setEndingAll(false);
    setConfirmAll(false);
    // Deu certo: a marca nova chega pelo cadastro e a sessão cai sozinha (inclusive aqui)
    if (!result.ok) addAlert(result.message);
  }

  return (
    <div className="flex w-full flex-col gap-5 pb-8">
      <div className="flex shrink-0 flex-col gap-2">
        <div className="flex w-full items-center justify-center gap-2">
          <LuUserRound size={32} className="shrink-0 text-primary-gold/70" />
          <h1 className="text-3xl font-semibold text-primary-gold">Minha conta</h1>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
        <Card title="Perfil" icon={<LuUserRound size={16} />}>
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
            <div className="flex flex-col items-center gap-1.5">
              <div className="relative">
                <div className={savingPhoto ? "pointer-events-none opacity-60" : undefined}>
                  <FreelancerPhotoPicker photoUrl={me.photoUrl ?? undefined} onChange={changePhoto} size={104} folder="admins" alt="Sua foto" />
                </div>
                {/* Lenda da Muralha: selo junto ao retrato, fora da área da foto (só para quem está no capítulo) */}
                <LendaSeal spot="retrato" className="absolute bottom-0 left-full" />
              </div>
              <span className="text-[11px] text-primary-gold/40">{savingPhoto ? "Salvando…" : "Toque para trocar"}</span>
            </div>

            <div className="flex w-full min-w-0 flex-1 flex-col gap-3">
              {editingName ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-[11px] uppercase tracking-wider text-primary-gold/40">Nome</span>
                  <AdminNameEditor
                    initial={me.name ?? ""}
                    label="Seu nome"
                    onSave={async (name) => {
                      await AdminRepository.setName(uid, name);
                      addAlert(name ? `Nome salvo: ${name}.` : "Nome apagado.");
                    }}
                    onClose={() => setEditingName(false)}
                  />
                </div>
              ) : (
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-xl font-semibold text-primary-gold">{adminDisplayName({ name: me.name, email: me.email, id: uid })}</span>
                      {/* Lenda da Muralha: atalho de volta ao pergaminho, só para quem já começou; acende quando termina */}
                      {lenda.started && (
                        <Link
                          href="/lenda"
                          aria-label="A Lenda da Muralha"
                          title="A Lenda da Muralha"
                          className="group/seal grid size-8 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary-gold"
                        >
                          <span
                            className={`block -rotate-[10deg] transition-[rotate,scale,opacity] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-safe:group-hover/seal:-rotate-[4deg] motion-safe:group-hover/seal:scale-110 ${lendaDone ? "opacity-100" : "opacity-80 group-hover/seal:opacity-100"}`}
                            style={{ filter: "drop-shadow(0 1.5px 1.5px rgba(0,0,0,0.55))" }}
                          >
                            <WaxSeal size={22} lit={lendaDone} className="block" />
                          </span>
                        </Link>
                      )}
                    </span>
                    {!me.name && <span className="text-xs text-orange-300/80">Sem nome: aparece o começo do e-mail.</span>}
                  </div>
                  <button type="button" onClick={() => setEditingName(true)} className={`${btnGold} min-h-9 shrink-0 px-3 py-1.5`}>
                    <LuPencil size={13} /> {me.name ? "Trocar nome" : "Pôr nome"}
                  </button>
                </div>
              )}
              <span className="text-[11px] leading-snug text-primary-gold/40">O nome aparece em Usuários e sai na comanda impressa como garçom.</span>
              <div className="h-px w-full bg-primary-gold/10" />
              <Row label="E-mail">{me.email ?? "—"}</Row>
              <Row label="Acesso">
                <span className="inline-flex items-center gap-1.5">
                  {role.icon} {role.text}
                </span>
              </Row>
            </div>
          </div>
        </Card>

        <Card title="Conquistas" icon={<LuAward size={16} />}>
          <div className="flex items-center gap-4">
            <AchievementSeal achievements={me.achievements} size={56} showLocked />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className={`text-base font-semibold ${guardian ? "text-primary-gold" : "text-primary-gold/55"}`}>{ACHIEVEMENT_NAME}</span>
              <span className={`text-sm ${guardian ? "text-primary-gold/65" : "italic text-primary-gold/45"}`}>
                {guardian ? (guardian.at ? `Desvendou a lenda em ${formatDay(guardian.at)}.` : "Desvendou a lenda.") : ACHIEVEMENT_BAIT}
              </span>
            </div>
          </div>
        </Card>

        <Card title="Senha" icon={<LuKeyRound size={16} />}>
          {hasPassword ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-primary-gold/65">
                Um link para criar a senha nova vai para <span className="text-primary-gold/90">{me.email}</span>.
              </p>
              <button type="button" onClick={sendReset} disabled={sendingReset || !me.email} className={`${btnGold} shrink-0`}>
                <LuKeyRound size={14} /> {sendingReset ? "Enviando…" : "Enviar link"}
              </button>
            </div>
          ) : (
            <p className="text-sm text-primary-gold/65">Esta conta entra sem senha do site (por outro serviço de login). Não há senha para trocar aqui.</p>
          )}
        </Card>

        <Card title="Sessão neste aparelho" icon={<LuMonitorSmartphone size={16} />}>
          <div className="flex flex-col gap-2.5">
            <Row label="Aparelho">{device || "—"}</Row>
            <Row label="Entrou aqui em">{startedAt ? when(startedAt) : "—"}</Row>
            <Row label="Último login na conta">{lastSignIn ? `${when(lastSignIn)} (em qualquer aparelho)` : "—"}</Row>
            <Row label="Sai sozinha após">{hoursLabel(idleHours)} sem uso</Row>
            <Row label="Sem uso, sai em">{expiresAt ? when(expiresAt) : "—"}</Row>
          </div>
          <p className="text-[11px] leading-snug text-primary-gold/40">
            Qualquer movimento no admin já renova a sessão. O tempo sem uso é definido em Configurações → Geral.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={renew} className={btnGold}>
              <LuRefreshCw size={14} /> Renovar agora
            </button>
            <button type="button" onClick={logout} className={btnGold}>
              <LuLogOut size={14} /> Sair deste aparelho
            </button>
          </div>
        </Card>

        <Card title="Todos os aparelhos" icon={<LuShieldOff size={16} />}>
          <p className="text-sm text-primary-gold/65">
            Para quando o admin ficou aberto em outro computador ou celular. Encerra a sessão em todos, inclusive neste. Depois é só entrar de novo.
          </p>
          {confirmAll ? (
            <div role="alert" className="flex flex-col gap-3 rounded-xl border border-invalid-color/30 bg-invalid-color/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-sm text-primary-gold/85">Sair de todos os aparelhos agora? Este também sai.</span>
              <div className="flex shrink-0 gap-2">
                <button type="button" onClick={() => setConfirmAll(false)} disabled={endingAll} className={btnGold}>
                  Cancelar
                </button>
                <button type="button" onClick={endAll} disabled={endingAll} className={btnDanger}>
                  <LuLogOut size={14} /> {endingAll ? "Encerrando…" : "Sair de todos"}
                </button>
              </div>
            </div>
          ) : (
            <div>
              <button type="button" onClick={() => setConfirmAll(true)} className={btnDanger}>
                <LuLogOut size={14} /> Sair de todos os aparelhos
              </button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
