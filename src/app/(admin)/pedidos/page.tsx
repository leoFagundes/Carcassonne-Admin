"use client";

/**
 * Pedidos (em construção): por enquanto só o download do programa de impressão
 * das comandas, que roda no computador do pub. A página nasce em manutenção
 * (Configurações → Geral → Menu do admin).
 */
import { useEffect, useRef, useState } from "react";
import { LuConstruction, LuDownload, LuPrinter, LuReceiptText, LuShieldAlert, LuUpload } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { formatBytes } from "@/rental/videos";
import { UploadProgress } from "../aluguel-admin/videoLibrary";
import { agentFileProblem, loadAgentFile, uploadAgentFile, type AgentFile } from "./printAgent";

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

export default function PedidosPage() {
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
          <span>Em construção: aqui vão ficar os pedidos e as comandas do pub. Por enquanto, só o programa de impressão.</span>
        </div>
        <PrintAgentCard />
      </div>
    </section>
  );
}
