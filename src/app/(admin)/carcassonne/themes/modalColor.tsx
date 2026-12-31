"use client";

import { useLayoutEffect, useState } from "react";
import { LuAppWindow, LuCheck } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import { MODAL_COLORS, modalColorOf, paintModals, type ModalColor, type ModalColorId } from "@/utils/modalColors";
import BottomSheet from "../../lancar/bottomSheet";
import { CARD } from "./shared";

/** Uma janela em miniatura, com as cores de verdade: título, texto, um campo e os botões. */
function Mini({ c }: { c: ModalColor }) {
  const soft = `color-mix(in oklab, ${c.ink} 65%, transparent)`;
  return (
    <span aria-hidden className="flex h-24 w-full items-end justify-center overflow-hidden rounded-lg bg-[#0e0d0d] px-3 pt-3">
      <span className="flex h-full w-full flex-col gap-1.5 rounded-t-lg border border-b-0 px-2.5 pt-2 text-left" style={{ background: c.bg, borderColor: c.edge }}>
        <span className="truncate text-[11px] font-bold leading-none text-[#e6c56b]">Comanda 1003</span>
        <span className="truncate text-[10px] leading-none" style={{ color: soft }}>
          Mesa 7 · aberta há 40 min
        </span>
        <span className="h-5 truncate rounded px-1.5 text-[10px] leading-5" style={{ background: c.input, color: c.ink }}>
          2x Chopp Pilsen
        </span>
        <span className="flex gap-1">
          <span className="h-3 flex-1 rounded-sm border" style={{ borderColor: `color-mix(in oklab, ${c.ink} 30%, transparent)` }} />
          <span className="h-3 flex-1 rounded-sm bg-[#e6c56b]" />
        </span>
      </span>
    </span>
  );
}

/** Aba Temas: a cor das janelas do admin. Vale na hora, para todo o admin; o site do cliente não muda. */
export default function ModalColorSection() {
  const { addAlert } = useAlert();
  const configs = useSiteConfig();
  const current = modalColorOf(configs?.adminModalColor);
  const [saving, setSaving] = useState<ModalColorId | null>(null);
  // A cor da janela de exemplo aberta; só esta tela é pintada, nada é gravado
  const [sample, setSample] = useState<ModalColorId | null>(null);
  useLayoutEffect(() => {
    if (!sample) return;
    paintModals(modalColorOf(sample));
    return () => paintModals(modalColorOf(current.id));
  }, [sample, current.id]);

  const pick = async (id: ModalColorId) => {
    if (saving || id === current.id) return;
    setSaving(id);
    const ok = await GeneralConfigsRepository.update({ adminModalColor: id });
    setSaving(null);
    addAlert(ok ? `Janelas do admin na cor ${modalColorOf(id).name}.` : "Não foi possível mudar a cor. Confira a internet e tente de novo.");
  };

  return (
    <section aria-labelledby="cor-das-janelas" className={`${CARD} flex flex-col gap-3 p-4`}>
      <div className="flex flex-col gap-0.5">
        <h2 id="cor-das-janelas" className="text-base font-semibold text-primary-gold">
          Cor das janelas do admin
        </h2>
        <p className="text-xs leading-relaxed text-primary-gold/65">Gavetas e avisos que abrem por cima da tela. Tocar numa cor já muda para todos os usuários do admin; o exemplo só mostra, sem mudar nada. O site do cliente continua igual.</p>
      </div>
      <div role="group" aria-label="Cores" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        {MODAL_COLORS.map((c) => {
          const on = c.id === current.id;
          return (
            <div key={c.id} className={`flex min-w-0 flex-col overflow-hidden rounded-xl border transition-colors ${on ? "border-primary-gold bg-primary-gold/10" : "border-primary-gold/15 hover:border-primary-gold/50"} ${saving === c.id ? "opacity-60" : ""}`}>
              <button type="button" aria-pressed={on} disabled={saving !== null} onClick={() => void pick(c.id)} className="flex flex-1 cursor-pointer flex-col gap-2 p-2 text-left disabled:cursor-wait">
                <Mini c={c} />
                <span className="flex flex-col gap-0.5 px-0.5">
                  <span className="flex items-center gap-1.5 text-sm font-semibold text-primary-gold">
                    {c.name} {on && <LuCheck size={15} aria-label="em uso" />}
                  </span>
                  <span className="text-xs leading-snug text-primary-gold/65">{c.about}</span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSample(c.id)}
                aria-label={`Abrir um exemplo na cor ${c.name}`}
                className="flex h-10 cursor-pointer items-center justify-center gap-1.5 border-t border-primary-gold/15 text-xs font-semibold text-primary-gold/80 transition-colors hover:bg-primary-gold/10 hover:text-primary-gold"
              >
                <LuAppWindow size={14} aria-hidden /> Abrir exemplo
              </button>
            </div>
          );
        })}
      </div>
      {sample && (
        <BottomSheet
          title="Comanda 1003"
          subtitle={`Exemplo na cor ${modalColorOf(sample).name}${sample === current.id ? ", a que está em uso" : ""}`}
          onClose={() => setSample(null)}
          footer={
            <div className="flex gap-2">
              <button type="button" onClick={() => setSample(null)} className="h-12 flex-1 cursor-pointer rounded-xl border border-primary-gold/25 text-sm text-primary-gold/80 hover:border-primary-gold/60">
                Voltar
              </button>
              <button
                type="button"
                disabled={saving !== null}
                onClick={async () => {
                  await pick(sample);
                  setSample(null);
                }}
                className="h-12 flex-1 cursor-pointer rounded-xl bg-primary-gold text-sm font-bold text-primary-black hover:brightness-105 disabled:cursor-wait disabled:opacity-60"
              >
                {sample === current.id ? "Manter esta cor" : "Usar esta cor"}
              </button>
            </div>
          }
        >
          <div className="flex flex-col gap-3 text-sm">
            <ul className="flex flex-col divide-y divide-primary-gold/10 rounded-xl border border-primary-gold/15 bg-secondary-black/60">
              {[
                ["2x Chopp Pilsen", "R$ 30,00"],
                ["1x Porção de fritas", "R$ 28,00"],
              ].map(([a, b]) => (
                <li key={a} className="flex justify-between gap-3 px-3 py-2.5 text-primary-gold/90">
                  {a} <span className="tabular-nums">{b}</span>
                </li>
              ))}
            </ul>
            <div role="group" aria-label="Exemplo de escolha" className="grid grid-cols-2 gap-2">
              <span aria-current="true" className="flex h-11 items-center justify-center rounded-lg border border-primary-gold bg-primary-gold/15 font-semibold text-primary-gold">
                Escolhida
              </span>
              <span className="flex h-11 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/75">Outra opção</span>
            </div>
            <input aria-label="Campo de exemplo" placeholder="Um campo de texto" className="h-11 rounded-lg border border-primary-gold/25 bg-primary-black/60 px-3 text-base text-primary-gold outline-none placeholder:text-primary-gold/50 focus:border-primary-gold" />
          </div>
        </BottomSheet>
      )}
    </section>
  );
}
