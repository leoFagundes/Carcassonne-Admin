"use client";

import { useEffect, useMemo, useState } from "react";
import { LuRefreshCw, LuTrophy } from "react-icons/lu";
import type { RentalGameType } from "@/types";
import { useAlert } from "@/contexts/alertProvider";
import RentalGameRepository from "@/services/repositories/RentalGameRepository";
import { rentalApi } from "@/services/rentalApi";
import { timesRented } from "@/rental/catalogSort";

const SHOWN = 10;

/**
 * Ranking dos jogos mais alugados (só conta aluguel devolvido) e o botão
 * para refazer a contagem a partir do histórico.
 */
export default function PopularityPanel({ enabled }: { enabled: boolean }) {
  const { addAlert } = useAlert();
  const [games, setGames] = useState<(RentalGameType & { id: string })[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => RentalGameRepository.subscribeToAll(setGames), []);

  const ranked = useMemo(
    () =>
      (games ?? [])
        .filter((game) => game.isActive && !game.testOnly)
        .map((game) => ({ id: game.id, name: game.name, image: game.image, count: timesRented(game) }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "pt-BR")),
    [games],
  );
  const counted = ranked.filter((game) => game.count > 0);
  const top = counted[0]?.count ?? 0;
  const shown = showAll ? counted : counted.slice(0, SHOWN);

  const recount = async () => {
    if (busy) return;
    setBusy(true);
    const result = await rentalApi.recountPopularity();
    setBusy(false);
    addAlert(
      result.ok
        ? `Contagem refeita: ${result.data.rentals} ${result.data.rentals === 1 ? "aluguel devolvido" : "aluguéis devolvidos"} em ${result.data.games} jogos.`
        : result.message,
    );
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-gold/65">
          <LuTrophy size={13} /> Mais alugados
        </span>
        <button
          type="button"
          onClick={recount}
          disabled={busy}
          title="Conta de novo todos os aluguéis devolvidos (use se excluiu histórico ou para incluir os antigos)"
          className="flex items-center gap-1.5 rounded-lg border border-primary-gold/20 px-2.5 py-1 text-[11px] text-primary-gold/65 transition-colors hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-50 cursor-pointer"
        >
          <LuRefreshCw size={12} className={busy ? "animate-spin" : ""} /> {busy ? "Contando…" : "Refazer a contagem"}
        </button>
      </div>

      {games === null ? (
        <span className="text-xs text-primary-gold/45">Carregando…</span>
      ) : counted.length === 0 ? (
        <p className="text-xs leading-relaxed text-primary-gold/50">
          Nenhum jogo foi alugado e devolvido ainda. A contagem começa na primeira devolução — ou toque em{" "}
          <strong>Refazer a contagem</strong> para contar os aluguéis devolvidos antes desta opção existir.
        </p>
      ) : (
        <>
          <ol className="flex flex-col gap-1.5">
            {shown.map((game, index) => (
              <li key={game.id} className="flex items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    index < 3 ? "bg-primary-gold text-primary-black" : "border border-primary-gold/25 text-primary-gold/60"
                  }`}
                >
                  {index + 1}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="flex items-baseline justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-primary-gold/90">{game.name}</span>
                    <span className="shrink-0 text-primary-gold/55">
                      {game.count} {game.count === 1 ? "vez" : "vezes"}
                    </span>
                  </span>
                  <span className="h-1 overflow-hidden rounded-full bg-primary-gold/10">
                    <span className="block h-full rounded-full bg-primary-gold/60" style={{ width: `${(game.count / top) * 100}%` }} />
                  </span>
                </span>
              </li>
            ))}
          </ol>
          {counted.length > SHOWN && (
            <button
              type="button"
              onClick={() => setShowAll((v) => !v)}
              className="self-start text-[11px] text-primary-gold/55 underline-offset-2 hover:text-primary-gold hover:underline cursor-pointer"
            >
              {showAll ? "Mostrar só os 10 primeiros" : `Ver todos (${counted.length})`}
            </button>
          )}
          <p className="text-[11px] leading-relaxed text-primary-gold/40">
            {enabled
              ? "O catálogo dos clientes começa por esta ordem (eles não veem a contagem nem um selo)."
              : "A ordem dos clientes está desligada: o catálogo começa em ordem alfabética, mas a contagem continua."}{" "}
            Jogos que nunca voltaram de um aluguel ficam em ordem alfabética depois deles.
          </p>
        </>
      )}
    </div>
  );
}
