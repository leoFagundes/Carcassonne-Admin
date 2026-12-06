"use client";

/**
 * Pedidos (em construção). Abas: Cardápio de vendas (código, preço e setor de
 * cada item), Setores (setores de impressão e o de cada categoria) e Impressão
 * (programa do computador do pub e fila). A página nasce em manutenção
 * (Configurações → Geral → Menu do admin).
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuConstruction, LuDownload, LuLayers, LuListOrdered, LuPrinter, LuReceiptText, LuShieldAlert, LuUpload } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { DEFAULT_PEDIDOS_CONFIG, type PedidosConfig } from "@/pedidos/config";
import { formatBytes } from "@/rental/videos";
import { loadSaleCatalog, subscribePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import { UploadProgress } from "../aluguel-admin/videoLibrary";
import { agentFileProblem, loadAgentFile, uploadAgentFile, type AgentFile } from "./printAgent";
import PrintQueue from "./printQueue";
import SaleCatalog, { type Catalog } from "./saleCatalog";
import SectorsConfig from "./sectorsConfig";

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

function PrintAgentCard() {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const canUpload = can("pedidos.programa");
  const [file, setFile] = useState<AgentFile | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = () => {
    setFailed(false);
    loadAgentFile()
      .then(setFile)
      .catch((error) => {
        console.error("Erro ao ler o programa de impressão:", error);
        setFailed(true);
        setFile(null);
      });
  };
  useEffect(load, []);

  const send = async (chosen: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!chosen) return;
    const problem = agentFileProblem(chosen);
    if (problem) return addAlert(problem);
    setProgress(0);
    try {
      await uploadAgentFile(chosen, setProgress);
      addAlert("Nova versão enviada. O botão de download já entrega ela.");
      load();
    } catch (error) {
      console.error("Erro ao enviar o programa:", error);
      addAlert("Não foi possível enviar o arquivo. Tente de novo.");
    } finally {
      setProgress(null);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-primary-gold/20 to-primary-gold/5 text-primary-gold ring-1 ring-primary-gold/15">
          <LuPrinter size={21} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-base font-semibold text-primary-gold">Programa de impressão</h2>
          <p className="text-sm leading-relaxed text-primary-gold/55">
            Roda no computador do pub ligado às impressoras térmicas e imprime as comandas. Por enquanto imprime só um cupom de teste.
          </p>
        </div>
      </div>

      {file === undefined ? (
        <div className="h-11 animate-pulse rounded-xl bg-primary-gold/5" />
      ) : file ? (
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={file.url}
            download={file.fileName}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#f0d382] to-primary-gold px-5 py-2.5 text-sm font-semibold text-primary-black shadow-[0_10px_26px_-10px_rgba(230,197,107,0.55)] transition-all hover:brightness-105"
          >
            <LuDownload size={16} /> Baixar o programa
          </a>
          <span className="text-xs leading-relaxed text-primary-gold/50">
            {file.version ? `Versão ${file.version} · ` : ""}
            {formatBytes(file.size)} · enviado em {dateTime(file.updated)}
          </span>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-3 text-sm text-primary-gold/55">
          {failed ? "Não foi possível ler o programa agora. Recarregue a página." : "Nenhuma versão enviada ainda."}
        </p>
      )}

      {file && (
        <div className="flex gap-2.5 rounded-xl border border-primary-gold/15 bg-primary-black/30 px-3.5 py-3 text-xs leading-relaxed text-primary-gold/60">
          <LuShieldAlert size={16} className="mt-0.5 shrink-0 text-primary-gold/70" />
          <span>
            O programa não instala nada: é só abrir. Na primeira vez, o Windows pode avisar &ldquo;O Windows protegeu o computador&rdquo;. Toque em{" "}
            <strong className="text-primary-gold/85">Mais informações</strong> e depois em <strong className="text-primary-gold/85">Executar assim mesmo</strong>.
          </span>
        </div>
      )}

      {canUpload && (
        <div className="flex flex-col gap-2 border-t border-primary-gold/10 pt-4">
          {progress !== null ? (
            <UploadProgress percent={progress} label="Enviando o programa… não feche esta tela" />
          ) : (
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/65 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
            >
              <LuUpload size={13} /> {file ? "Enviar nova versão" : "Enviar o programa"} (.exe)
            </button>
          )}
          <input ref={input} type="file" accept=".exe" className="hidden" onChange={(e) => void send(e.target.files?.[0])} />
          <p className="text-[11px] text-primary-gold/40">A versão nova substitui a anterior para todos.</p>
        </div>
      )}
    </section>
  );
}

type Tab = "vendas" | "setores" | "impressao";
const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: "vendas", label: "Cardápio de vendas", icon: <LuListOrdered size={15} /> },
  { id: "setores", label: "Setores", icon: <LuLayers size={15} /> },
  { id: "impressao", label: "Impressão", icon: <LuPrinter size={15} /> },
];

function PedidosPage() {
  const router = useRouter();
  const pathname = usePathname();
  const aba = useSearchParams().get("aba");
  const tab: Tab = aba === "setores" || aba === "impressao" ? aba : "vendas";
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const canEditCatalog = can("pedidos.cardapio");

  const [config, setConfig] = useState<PedidosConfig>(DEFAULT_PEDIDOS_CONFIG);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);

  useEffect(
    () =>
      subscribePedidosConfig(setConfig, (e) => {
        console.error("Erro ao ler os setores:", e);
        addAlert("Não foi possível ler os setores. As regras do banco já foram publicadas?");
      }),
    [],
  );

  const loadCatalog = () => {
    setCatalogFailed(false);
    loadSaleCatalog()
      .then(setCatalog)
      .catch((error) => {
        console.error("Erro ao ler o cardápio:", error);
        setCatalogFailed(true);
      });
  };
  useEffect(loadCatalog, []);

  const go = (t: Tab) => router.replace(t === "vendas" ? pathname : `${pathname}?aba=${t}`, { scroll: false });
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].id;
    go(next);
    document.getElementById(`pedidos-tab-${next}`)?.focus();
  };

  return (
    <section className="flex h-full w-full flex-col gap-5 overflow-y-auto px-0 py-2 sm:px-6">
      <div className="admin-top flex flex-col gap-2">
        <div className="flex w-full items-center justify-center gap-2">
          <LuReceiptText size={32} className="shrink-0 text-primary-gold/70" />
          <h1 className="text-2xl font-semibold text-primary-gold sm:text-3xl">Pedidos</h1>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-10">
        <div className="flex gap-2.5 rounded-xl border border-[#ff9a3c]/25 bg-[#ff9a3c]/[0.07] px-4 py-3 text-sm leading-relaxed text-[#ffcf9e]/90">
          <LuConstruction size={18} className="mt-0.5 shrink-0 text-[#ff9a3c]" />
          <span>
            Em construção: o lançamento dos pedidos vem depois. Agora dá para preparar o cardápio de vendas (código, preço e setor de cada item), os setores e a
            impressão.
          </span>
        </div>

        <div role="tablist" aria-label="Pedidos" onKeyDown={onTabKey} className="flex flex-wrap gap-1 rounded-xl border border-primary-gold/20 bg-secondary-black/70 p-1">
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`pedidos-tab-${t.id}`}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              aria-controls={`pedidos-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => go(t.id)}
              className={`flex min-h-10 flex-auto items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${
                tab === t.id ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/55 hover:text-primary-gold/85"
              }`}
            >
              {t.icon} <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* As abas ficam montadas: o que foi digitado e não salvo não se perde ao trocar de aba */}
        <div id="pedidos-panel-vendas" role="tabpanel" aria-labelledby="pedidos-tab-vendas" hidden={tab !== "vendas"}>
          {catalog ? (
            <SaleCatalog catalog={catalog} setCatalog={setCatalog} config={config} canEdit={canEditCatalog} onGoToSectors={() => go("setores")} />
          ) : catalogFailed ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/55">
              Não foi possível ler o cardápio.
              <button type="button" onClick={loadCatalog} className="cursor-pointer text-xs text-primary-gold underline">
                Tentar de novo
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="h-40 animate-pulse rounded-2xl bg-primary-gold/5" />
              <div className="h-64 animate-pulse rounded-2xl bg-primary-gold/5" />
            </div>
          )}
        </div>
        <div id="pedidos-panel-setores" role="tabpanel" aria-labelledby="pedidos-tab-setores" hidden={tab !== "setores"}>
          <SectorsConfig config={config} catalog={catalog} canEdit={canEditCatalog} />
        </div>
        <div id="pedidos-panel-impressao" role="tabpanel" aria-labelledby="pedidos-tab-impressao" hidden={tab !== "impressao"} className="flex flex-col gap-4">
          <PrintAgentCard />
          <PrintQueue sectors={config.sectors} />
        </div>
      </div>
    </section>
  );
}

export default function PedidosPageWrapper() {
  return (
    <Suspense fallback={null}>
      <PedidosPage />
    </Suspense>
  );
}
