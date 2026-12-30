"use client";

// Comandas de teste (gerente): lista as contas marcadas como teste, de todos
// os dias, e apaga todas (conta, comandas e envios). As impressões ficam na
// fila, como as outras. Tudo por teclado: Esc fecha, a confirmação ganha foco.

import { useEffect, useState } from "react";
import { LuFlaskConical, LuLoaderCircle, LuTrash2, LuX } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import type { Conta } from "@/pedidos/contas";
import { testCleanupPlan, type DeletedConta } from "@/pedidos/testContas";
import { formatBRL } from "@/rental/money";
import type {
  deleteTestContas,
  loadDeletedContas,
  loadTestContas,
} from "@/services/repositories/ContaRepository";

export type TestContasServices = {
  loadTestContas: typeof loadTestContas;
  deleteTestContas: typeof deleteTestContas;
  loadDeletedContas: typeof loadDeletedContas;
};

const when = (ms: number | null) =>
  ms === null
    ? "—"
    : new Date(ms).toLocaleString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      });

export default function TestContasPanel({
  services,
  onClose,
}: {
  services: TestContasServices;
  onClose: () => void;
}) {
  const { addAlert } = useAlert();
  const [list, setList] = useState<Conta[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  // Registro das contas de teste já apagadas (as últimas)
  const [deleted, setDeleted] = useState<DeletedConta[] | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);

  const load = () => {
    setFailed(false);
    services
      .loadTestContas()
      .then(setList)
      .catch((e) => {
        console.error("Erro ao ler as comandas de teste:", e);
        setFailed(true);
      });
    services
      .loadDeletedContas()
      .then(setDeleted)
      .catch((e) => {
        console.error("Erro ao ler as contas de teste apagadas:", e);
        setDeleted([]);
      });
  };
  useEffect(load, [services]);

  const removeAll = async () => {
    if (!list?.length) return;
    setConfirming(false);
    setProgress(0);
    try {
      await services.deleteTestContas(testCleanupPlan(list), setProgress);
      addAlert(
        list.length === 1
          ? "Comanda de teste apagada."
          : `${list.length} contas de teste apagadas.`,
      );
      load();
    } catch (e) {
      console.error("Erro ao apagar as comandas de teste:", e);
      addAlert(
        "Parou no meio (internet ou permissão Dar desconto e cortesia). Dá para tentar de novo: continua de onde parou.",
      );
      load();
    } finally {
      setProgress(null);
    }
  };

  return (
    <section
      aria-label="Comandas de teste"
      onKeyDown={(e) => {
        if (e.key === "Escape" && progress === null) {
          e.preventDefault();
          e.stopPropagation();
          if (confirming) setConfirming(false);
          else onClose();
        }
      }}
      className="flex flex-col gap-3 rounded-xl border border-primary-gold/20 bg-secondary-black/50 p-3.5"
    >
      <div className="flex items-center gap-2">
        <LuFlaskConical size={15} className="text-primary-gold/60" />
        <h3 className="flex-1 text-sm font-semibold text-primary-gold">
          Comandas de teste
        </h3>
        <button
          type="button"
          autoFocus
          aria-label="Fechar"
          disabled={progress !== null}
          onClick={onClose}
          className="cursor-pointer text-primary-gold/65 hover:text-primary-gold disabled:opacity-40"
        >
          <LuX size={15} />
        </button>
      </div>
      <p className="text-xs text-primary-gold/70">
        Contas marcadas como teste, de todos os dias. Não entram no total do dia
        nem nas estatísticas.
      </p>
      {failed && (
        <p className="text-xs text-orange-200">
          Não foi possível ler as comandas de teste. Confira a internet.
        </p>
      )}
      {list === null && !failed && (
        <p className="text-xs text-primary-gold/65">Carregando…</p>
      )}
      {list !== null && !list.length && (
        <p className="text-xs text-primary-gold/65">
          Nenhuma comanda de teste.
        </p>
      )}
      {list !== null && list.length > 0 && (
        <ul className="flex max-h-64 flex-col gap-1 py-2 overflow-y-auto text-sm">
          {list.map((c) => (
            <li
              key={c.id}
              className="flex justify-between gap-3 text-primary-gold/80"
            >
              <span className="min-w-0 truncate">
                <span className="font-mono font-bold text-primary-gold">
                  {c.numbers.join(" + ")}
                </span>
                <span className="text-xs text-primary-gold/65">
                  {" "}
                  · {when(c.closedAt)}
                  {c.reopenedAt !== null ? " · reaberta" : ""}
                </span>
              </span>
              <span className="shrink-0 tabular-nums">
                {formatBRL(c.totalCents)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {confirming && list && (
        <div
          role="alertdialog"
          aria-label="Apagar as comandas de teste"
          className="flex flex-col gap-2 rounded-xl border border-invalid-color/40 bg-invalid-color/[0.06] p-3"
        >
          <p className="text-xs text-primary-gold/85">
            Apaga{" "}
            {list.length === 1
              ? "a conta de teste"
              : `as ${list.length} contas de teste`}
            , as comandas e os pedidos delas. Fica só um registro de cada uma
            (número, valor, quem fechou e quem apagou). Não dá para desfazer.
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="h-9 cursor-pointer rounded-lg px-3 text-xs text-primary-gold/70 hover:text-primary-gold"
            >
              Cancelar
            </button>
            <button
              type="button"
              autoFocus
              onClick={() => void removeAll()}
              className="h-9 cursor-pointer rounded-lg bg-invalid-color px-3 text-xs font-bold text-white hover:brightness-110"
            >
              Apagar tudo
            </button>
          </div>
        </div>
      )}
      {list !== null && list.length > 0 && !confirming && (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={progress !== null}
            onClick={() => setConfirming(true)}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-invalid-color/45 px-3 text-xs font-semibold text-invalid-color transition-colors hover:border-invalid-color disabled:opacity-60"
          >
            {progress !== null ? (
              <LuLoaderCircle size={13} className="animate-spin" />
            ) : (
              <LuTrash2 size={13} />
            )}
            {progress !== null
              ? `Apagando ${progress} de ${list.length}…`
              : `Apagar todas (${list.length})`}
          </button>
        </div>
      )}
      {deleted !== null && deleted.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-primary-gold/10 pt-2.5">
          <button
            type="button"
            aria-expanded={showDeleted}
            onClick={() => setShowDeleted((v) => !v)}
            className="cursor-pointer self-start text-xs text-primary-gold/65 hover:text-primary-gold"
          >
            {showDeleted ? "Esconder" : "Ver"} as apagadas por último ({deleted.length})
          </button>
          {showDeleted && (
            <ul className="flex max-h-64 flex-col gap-1 overflow-y-auto text-xs">
              {deleted.map((d) => (
                <li key={d.id} className="flex justify-between gap-3 text-primary-gold/75">
                  <span className="min-w-0">
                    <span className="font-mono font-bold text-primary-gold/90">{d.numbers.join(" + ")}</span>
                    {" "}· fechada {when(d.closedAt)} por {d.closedByName || "—"}
                    {d.testeByName ? ` · teste por ${d.testeByName}` : ""} · apagada {when(d.deletedAt)} por {d.deletedByName || "—"}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatBRL(d.totalCents)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
