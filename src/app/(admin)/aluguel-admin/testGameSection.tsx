"use client";

import { useEffect, useState } from "react";
import { LuChevronDown, LuFlaskConical, LuTrash2 } from "react-icons/lu";
import type { RentalExtension, RentalGameType, RentalType } from "@/types";
import RentalRepository from "@/services/repositories/RentalRepository";
import { rentalApi } from "@/services/rentalApi";
import { DEFAULT_EXTENSION } from "@/rental/extension";
import ExtensionSettings from "./extensionSettings";
import { ToggleRow } from "./settingsBlocks";

/**
 * Área de testes do cadastro do jogo (fechada por padrão): jogo que só admin
 * vê e aluga, com regras próprias de "mais tempo", e a limpeza dos aluguéis
 * de teste. Para quem testa o sistema; o dia a dia do pub não precisa disto.
 */
export default function TestGameSection({
  testOnly,
  testRules,
  onChange,
  game,
}: {
  testOnly: boolean;
  testRules: RentalGameType["testRules"];
  onChange: (patch: { testOnly?: boolean; testRules?: RentalGameType["testRules"] }) => void;
  /** Nome, preço (centavos) e prazo atuais do formulário, para o exemplo. */
  game: { name: string; price: number; rentalDays: number };
}) {
  const ownExtension = testRules?.extension;

  // Aluguéis de teste de todos os jogos de teste (para a limpeza)
  const [testRentals, setTestRentals] = useState<(RentalType & { id: string })[] | null>(null);
  useEffect(() => RentalRepository.subscribeToAll((list) => setTestRentals(list.filter((r) => r.isTest))), []);
  const open = (testRentals ?? []).filter((r) => r.status !== "returned" && r.status !== "canceled").length;

  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const cleanup = async () => {
    setBusy(true);
    setResult(null);
    const r = await rentalApi.deleteTestRentals();
    setBusy(false);
    setConfirming(false);
    if (!r.ok) return setResult(r.message);
    const skipped = r.data.skipped;
    setResult(
      [
        r.data.deleted ? `${r.data.deleted} ${r.data.deleted === 1 ? "aluguel de teste apagado" : "aluguéis de teste apagados"}.` : "Nada apagado.",
        skipped.length ? `${skipped.length} ficaram: ${[...new Set(skipped.map((s) => s.message))].join(" ")}` : "",
        r.data.remaining ? `Ainda há ${r.data.remaining}: toque de novo para continuar.` : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
  };

  return (
    <details className="group rounded-xl border border-dashed border-sky-300/25 bg-sky-400/[0.03]" open={testOnly || undefined}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-3.5 py-3 [&::-webkit-details-marker]:hidden">
        <LuFlaskConical size={16} className="shrink-0 text-sky-200/80" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-sm font-semibold text-sky-100/90">Área de testes</span>
          <span className="text-[11px] text-primary-gold/45">Para testar o aluguel como cliente sem ninguém ver. O dia a dia do pub não precisa disto.</span>
        </span>
        {testOnly && (
          <span className="shrink-0 rounded-full border border-sky-300/50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-200">
            Jogo de teste
          </span>
        )}
        <LuChevronDown size={16} className="shrink-0 text-primary-gold/50 transition-transform group-open:rotate-180" />
      </summary>

      <div className="flex flex-col gap-4 border-t border-sky-300/15 px-3.5 pb-4 pt-3.5">
        <ToggleRow
          checked={testOnly}
          onChange={(next) => onChange({ testOnly: next, ...(next ? {} : { testRules: null }) })}
          title="Jogo de teste (só admin vê e aluga)"
          description={
            testOnly ? (
              <>
                No site, só quem está logado como admin vê este jogo (com o selo <strong>Teste</strong>) e consegue alugá-lo,
                passando por tudo que o cliente passa: pedido, pagamento, e-mails e Minha conta. Clientes não veem nem
                conseguem alugar, mesmo tentando burlar. Os aluguéis dele ficam marcados como teste e não entram nas
                estatísticas nem no &ldquo;mais pedidos&rdquo;.
              </>
            ) : (
              "Desligado: jogo normal, visível para os clientes (se estiver ativo)."
            )
          }
        />

        {testOnly && (
          <>
            <div className="flex flex-col gap-3">
              <ToggleRow
                checked={!!ownExtension}
                onChange={(next) => onChange({ testRules: next ? { extension: { ...DEFAULT_EXTENSION, enabled: true } } : null })}
                title="Regras próprias de mais tempo"
                description={
                  ownExtension
                    ? "Só neste jogo: experimente o mais tempo (ex.: 1 a 4 semanas) sem ligar para os outros jogos. As regras gerais não mudam."
                    : "Desligado: este jogo segue Regras → Mais tempo de aluguel, como os outros."
                }
              />
              {ownExtension && (
                <div className="rounded-xl border border-primary-gold/10 p-3">
                  <ExtensionSettings
                    value={ownExtension}
                    onChange={(extension: RentalExtension) => onChange({ testRules: { extension: { ...extension, enabled: true } } })}
                    game={game}
                  />
                </div>
              )}
            </div>

            <ul className="flex list-disc flex-col gap-1 rounded-xl bg-primary-gold/[0.04] py-2.5 pl-7 pr-3 text-xs leading-relaxed text-primary-gold/70">
              <li>O pagamento online é de verdade: deixe o preço em R$ 1,00 e, depois, cancele com reembolso (bom para testar isso também).</li>
              <li>Um pedido com jogo de teste só pode ter jogos de teste.</li>
              <li>As outras regras (dias de retirada, limites, fila, pagamento) são as gerais, iguais às do cliente.</li>
            </ul>

            <div className="flex flex-col gap-2 border-t border-sky-300/15 pt-3">
              <span className="text-xs font-semibold text-primary-gold/80">Limpar os testes</span>
              <span className="text-xs text-primary-gold/55">
                {testRentals === null
                  ? "Contando os aluguéis de teste…"
                  : testRentals.length === 0
                    ? "Nenhum aluguel de teste guardado."
                    : `${testRentals.length} ${testRentals.length === 1 ? "aluguel de teste" : "aluguéis de teste"} (de todos os jogos de teste)${open ? `, ${open} em andamento: as cópias são liberadas` : ""}.`}
              </span>
              {confirming ? (
                <span className="flex flex-wrap items-center gap-2 text-xs text-primary-gold/70">
                  Apagar de vez todos os aluguéis de teste?
                  <button type="button" onClick={cleanup} disabled={busy} className="rounded-lg bg-invalid-color/90 px-3 py-1.5 font-semibold text-primary-white hover:bg-invalid-color disabled:opacity-50 cursor-pointer">
                    {busy ? "Apagando…" : "Apagar"}
                  </button>
                  <button type="button" onClick={() => setConfirming(false)} disabled={busy} className="px-2 py-1.5 hover:text-primary-gold cursor-pointer">
                    Não
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirming(true)}
                  disabled={!testRentals?.length}
                  className="flex w-fit items-center gap-1.5 rounded-lg border border-primary-gold/20 px-3 py-1.5 text-xs text-primary-gold/75 hover:border-invalid-color/60 hover:text-invalid-color disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                >
                  <LuTrash2 size={13} /> Apagar aluguéis de teste
                </button>
              )}
              {result && <span className="text-xs text-primary-gold/70">{result}</span>}
              <span className="text-[11px] text-primary-gold/40">
                Pedido com pagamento em andamento ou reembolso pendente no Mercado Pago não é apagado (resolva antes).
              </span>
            </div>
          </>
        )}
      </div>
    </details>
  );
}
