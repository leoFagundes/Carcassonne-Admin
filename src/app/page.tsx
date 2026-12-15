"use client";

import Input from "@/components/input";
import { useEffect, useRef, useState } from "react";
import { FiLock, FiMail } from "react-icons/fi";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  UserCredential,
} from "firebase/auth";
import { auth } from "@/services/firebaseConfig";
import { accountApi, lendaApi } from "@/services/rentalApi";
import { AdminAccessStatus, User } from "@/types";
import AdminRepository from "@/services/repositories/AdminRepository";
import { useAlert } from "@/contexts/alertProvider";
import AuthBackground from "@/components/authBackground";
import AuthCard, { AuthLink, AuthSubmit } from "@/components/authCard";
import { AUTH_SCENE } from "@/utils/authScene";
import { sessionDuration } from "./(admin)/sessionTimer";
import { JUST_SIGNED_IN } from "@/permissions/catalog";
import Wall from "@/components/lenda/wall";
import Prologue from "@/components/lenda/prologue";
import WallReveal from "@/components/lenda/wallReveal";
import type { WallStone } from "@/lenda/core";
import { DURATION, useReducedMotionSafe } from "@/components/lenda/shared";

// Muralha da entrada: os nomes chegam pelo servidor (só os nomes, sem as contas),
// lidos quando alguém chega perto da pedra escondida.

export default function Home() {
  const [user, setUser] = useState<User>({ email: "", password: " " });
  const [loading, setLoading] = useState(false);
  // Conta que existe (ex.: cliente do aluguel) mas não é admin: oferece pedir acesso
  const [askAccess, setAskAccess] = useState<{ uid: string; email: string } | null>(null);

  // Pedra solta: desliza primeiro, o pergaminho desenrola logo depois
  const [stoneOpen, setStoneOpen] = useState(false);
  const [prologueOpen, setPrologueOpen] = useState(false);
  const wallRef = useRef<HTMLDivElement>(null);
  // null = ainda não leu (a primeira lista vira a base e não anima)
  const [stones, setStones] = useState<WallStone[] | null>(null);
  const wallAsked = useRef(false);
  function loadWall() {
    if (wallAsked.current) return;
    wallAsked.current = true;
    // Sem conexão ou com erro, a muralha só fica sem nomes, sem aviso
    void lendaApi.publicWall().then((r) => setStones(r.ok ? r.data.stones : []));
  }
  const stoneTimer = useRef<number | undefined>(undefined);
  const reduceMotion = useReducedMotionSafe();

  const router = useRouter();
  const { addAlert } = useAlert();

  useEffect(() => {
    const img = new Image();
    img.src = AUTH_SCENE.image.src;
  }, []);

  useEffect(() => () => window.clearTimeout(stoneTimer.current), []);

  function openPrologue() {
    if (stoneOpen) return;
    setStoneOpen(true);
    window.clearTimeout(stoneTimer.current);
    stoneTimer.current = window.setTimeout(
      () => setPrologueOpen(true),
      reduceMotion ? 0 : 280,
    );
  }

  function closePrologue() {
    setPrologueOpen(false);
    // O foco volta para a pedra; ela volta ao lugar enquanto o pergaminho some
    wallRef.current?.querySelector("button")?.focus({ preventScroll: true });
    window.clearTimeout(stoneTimer.current);
    stoneTimer.current = window.setTimeout(
      () => setStoneOpen(false),
      reduceMotion ? 0 : DURATION.micro * 1000,
    );
  }

  useEffect(() => {
    const storedEmail = localStorage.getItem("carcassonneAdminEmail");
    if (storedEmail) {
      setUser((prev) => ({ ...prev, email: storedEmail, password: "" }));
    } else {
      setUser((prev) => ({ ...prev, email: "", password: "" }));
    }
  }, []);

  useEffect(() => {
    localStorage.setItem("carcassonneAdminEmail", user.email);
  }, [user.email]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (currentUser) {
        const expiresAt = localStorage.getItem("session_expires_at");
        if (expiresAt && Date.now() > Number(expiresAt)) return;
        if (currentUser.emailVerified) {
          // Sessão ativa de uma conta que não é admin (ex.: cliente do
          // aluguel) não redireciona — o login segue disponível.
          const status = await AdminRepository.getAccessStatus(
            currentUser.uid,
          ).catch(() => "none" as const);
          if (status !== "admin") return;
          setLoading(true);
          addAlert("Sua sessão está ativa.");
          sessionStorage.setItem(JUST_SIGNED_IN, "1");
          router.push("/myreserves");
        }
      }
    });
    return () => unsubscribe();
  }, [router]);

  async function validateAccount() {
    setLoading(true);
    try {
      const authUser: UserCredential = await signInWithEmailAndPassword(
        auth,
        user.email,
        user.password,
      );
      if (!authUser.user.emailVerified) {
        addAlert("Você precisa verificar seu e-mail antes de fazer login.");
        return;
      }

      let status: AdminAccessStatus;
      try {
        status = await AdminRepository.getAccessStatus(authUser.user.uid);
      } catch (error) {
        console.error("Erro ao verificar acesso:", error);
        await signOut(auth);
        addAlert("Não foi possível verificar seu acesso. Tente novamente.");
        return;
      }
      if (status === "none") {
        // Fica logada só até a pessoa decidir: o pedido precisa ser feito pela própria conta
        setAskAccess({ uid: authUser.user.uid, email: authUser.user.email ?? user.email });
        return;
      }
      if (status !== "admin") {
        await signOut(auth);
        addAlert("Seu acesso está aguardando a aprovação de um administrador.");
        return;
      }

      localStorage.setItem(
        "session_expires_at",
        String(Date.now() + sessionDuration()),
      );
      sessionStorage.setItem(JUST_SIGNED_IN, "1");
          router.push("/myreserves");
    } catch (error: unknown) {
      if (error instanceof Error) {
        console.error("Erro ao fazer login:", error.message);
        addAlert("Usuário ou senha inválidos.");
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword() {
    try {
      if (!user.email) {
        addAlert(
          "Digite o e-mail no respectivo campo e depois tente novamente.",
        );
        return;
      }
      const result = await accountApi.sendPasswordReset(user.email, "admin");
      addAlert(
        result.ok
          ? "Se o e-mail estiver cadastrado, enviaremos as instruções."
          : result.message,
      );
    } catch {
      addAlert("Não foi possível enviar o e-mail. Tente novamente.");
    }
  }

  return (
    <>
      {/* Instalar o admin no celular (o React põe no <head>) */}
      <link rel="manifest" href="/admin.webmanifest" />
      <meta name="theme-color" content="#121111" />
      <div className="flex min-h-[100dvh] w-full flex-col overflow-x-clip">
        {/* Cena de fundo viva na tela inteira (o login não usa o tema do site) */}
        <AuthBackground image={AUTH_SCENE.image} lights={AUTH_SCENE.lights} />

        <div className="flex flex-1 flex-col items-center justify-center gap-5 px-4 py-10">

          {/* ── CONTA SEM ACESSO: PEDIR ACESSO ── */}
          {askAccess && (
            <section className="auth-card relative w-full max-w-[380px] overflow-hidden rounded-2xl border border-primary-gold/25 bg-[#0c0a08]/85 text-primary-gold backdrop-blur-md shadow-[0_30px_80px_-12px_rgba(0,0,0,0.8)]">
              <div className="flex flex-col gap-5 px-7 py-8 text-center sm:px-9">
                <div className="flex flex-col gap-2">
                  <h1 className="font-cinzel text-lg font-semibold uppercase tracking-[0.14em]">Pedir acesso</h1>
                  <p className="text-sm leading-relaxed text-primary-gold/65">
                    A conta <strong className="text-primary-gold">{askAccess.email}</strong> existe (por exemplo, do aluguel de jogos), mas ainda não
                    entra na área do administrador.
                  </p>
                  <p className="text-xs leading-relaxed text-primary-gold/45">
                    Se você trabalha no pub, peça acesso: um administrador precisa aprovar. Sua conta e seus aluguéis continuam iguais.
                  </p>
                </div>
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      setLoading(true);
                      const ok = await AdminRepository.requestAccess(askAccess.uid, askAccess.email);
                      await signOut(auth);
                      setAskAccess(null);
                      setLoading(false);
                      addAlert(
                        ok
                          ? "Pedido enviado! Assim que um administrador aprovar, é só entrar com esta conta."
                          : "Não foi possível enviar o pedido agora. Tente de novo ou fale com um administrador.",
                      );
                    }}
                    className="h-11 rounded-xl bg-primary-gold text-sm font-bold text-primary-black transition-colors hover:bg-primary-gold/90 disabled:opacity-60"
                  >
                    Pedir acesso de administrador
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOut(auth);
                      setAskAccess(null);
                    }}
                    className="h-10 rounded-xl border border-primary-gold/25 text-sm text-primary-gold/70 transition-colors hover:border-primary-gold/55 hover:text-primary-gold"
                  >
                    Agora não
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* ── LOGIN CARD ── */}
          {!askAccess && (
          <AuthCard
            eyebrow="Área do administrador"
            onSubmit={validateAccount}
            footer={
              <>
                Ainda não tem acesso?{" "}
                <AuthLink onClick={() => router.push("/signup")}>
                  Criar conta
                </AuthLink>
              </>
            }
          >
            <Input
              icon={<FiMail size={17} />}
              label="E-mail"
              placeholder="E-mail"
              type="email"
              value={user.email}
              setValue={(e) => setUser({ ...user, email: e.target.value })}
            />
            <div className="flex flex-col gap-2">
              <Input
                icon={<FiLock size={17} />}
                label="Senha"
                placeholder="Senha"
                type="password"
                value={user.password}
                setValue={(e) => setUser({ ...user, password: e.target.value })}
              />
              <button
                type="button"
                onClick={handleForgotPassword}
                className="self-end cursor-pointer text-[11px] text-primary-gold/45 transition-colors hover:text-primary-gold"
              >
                Esqueci minha senha
              </button>
            </div>
            <AuthSubmit loading={loading}>Entrar</AuthSubmit>
          </AuthCard>
          )}
        </div>

        {/* ── MURALHA: faixa no pé da tela, no fluxo da página (nunca cobre o formulário) ── */}
        {/* Começa escondida (só uma pedrinha no chão); clicar faz a muralha subir. */}
        {/* as ameias sobem sobre o respiro do conteúdo: a página não fica mais alta que a tela */}
        <WallReveal
          wallRef={wallRef}
          onIntent={loadWall}
          caption={stones && stones.length > 0 ? "Gravados aqui: quem venceu a Lenda da Muralha" : undefined}
          className="relative -mt-7 w-full sm:-mt-9"
        >
          <Wall
            variant="login"
            stones={stones}
            looseStone={{ label: "Pedra solta", onOpen: openPrologue, open: stoneOpen }}
          />
        </WallReveal>
      </div>

      <Prologue open={prologueOpen} onClose={closePrologue} />
    </>
  );
}
