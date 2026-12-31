import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import Sidebar from "./sidebar";
import ConfigGroup from "@/components/configGroup";
import AuthStateRequired from "./AuthStateRequired";
import SessionTimer from "./sessionTimer";
import PresencePing from "./presencePing";
import SendQueueFlusher from "./lancar/sendQueueFlusher";
import DivideFlusher from "./lancar/dividir/divideFlusher";
import { PermissionsProvider } from "@/permissions/PermissionsProvider";
import PermissionGate from "@/permissions/PermissionGate";
import AdminScroll from "./adminScroll";
import DocumentTitle from "./documentTitle";
import RememberAdminPath from "./rememberAdminPath";
import ModalColorSync from "./modalColorSync";
import WorkdayTurnSync from "./workdayTurnSync";
import { ConfirmProvider } from "@/contexts/confirmProvider";
import { LendaProvider } from "@/contexts/lendaProvider";

export const metadata: Metadata = {
  title: { absolute: "Carcassonne Admin" }, // cada página troca pelo nome dela (documentTitle.tsx)
  description: "Área de administrador do Carcassonne Pub",
  // Instalar no celular como app (tela cheia, ícone na tela inicial). Só no
  // admin: o cardápio do cliente não oferece instalar a área de login.
  manifest: "/admin.webmanifest",
  appleWebApp: { capable: true, title: "Carcassonne", statusBarStyle: "black" },
};

export const viewport: Viewport = { themeColor: "#121111" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ConfigGroup>
      {/* O que cada admin pode fazer (Usuários → Perfis de permissão) */}
      <PermissionsProvider>
      {/* Lenda da Muralha: progresso do admin logado (selos escondidos, selo do menu) */}
      <LendaProvider>
      {/* Perguntas "Tem certeza?" dentro da página (o confirm() do navegador pode ser bloqueado) */}
      <ConfirmProvider>
      {/* h-dvh: no celular, 100vh passa da área visível (barra do navegador) e corta o que fica embaixo */}
      {/* lining-nums: datas e números nos títulos com a mesma altura */}
      <div className="flex flex-col md:flex-row items-start w-screen h-dvh lining-nums">
        <AuthStateRequired />
        <SessionTimer />
        <PresencePing />
        {/* Pedidos do Lançar guardados sem internet: saem sozinhos de qualquer tela */}
        <SendQueueFlusher />
        {/* O que foi recebido na mesa (Dividir conta): idem */}
        <DivideFlusher />
        {/* Nome da página na aba do navegador */}
        <DocumentTitle />
        {/* Última página aberta: o "Voltar ao admin" do site leva de volta para ela */}
        <Suspense fallback={null}>
          <RememberAdminPath />
        </Suspense>
        {/* Virada do dia de trabalho (Caixa → Configurações) também em Pedidos */}
        <WorkdayTurnSync />
        {/* Cor das janelas (Configurações → Temas) */}
        <ModalColorSync />
        <Sidebar />
        <AdminScroll>
          <PermissionGate>{children}</PermissionGate>
          {/* Background effects */}
          <div className="hex-bg fixed inset-0 pointer-events-none z-[-1]" />
        </AdminScroll>
      </div>
      <style>{`
        .hex-bg {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='100'%3E%3Cpath d='M28 66L0 50V16L28 0l28 16v34zm0 0l28 16v34l-28 16L0 116V82z' fill='none' stroke='%23e6c56b' stroke-opacity='0.03' stroke-width='1'/%3E%3C/svg%3E");
        }
      `}</style>
      </ConfirmProvider>
      </LendaProvider>
      </PermissionsProvider>
    </ConfigGroup>
  );
}
