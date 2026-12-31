"use client";

import Checkbox from "@/components/checkbox";
import type { GeneralConfigsType } from "@/types";
import { CLIENT_EDIT_FIELDS, CLIENT_EDIT_FIELD_LABEL, type ClientEditField } from "@/reserves/clientEdit";
import { SettingsPanel, useGeneralConfigSection } from "./settings-ui";

// O cliente altera a própria reserva em Consultar / Editar, com o código. Desligado por padrão.

const FIELDS = ["clientEditEnabled", "clientEditFields"] as const satisfies readonly (keyof GeneralConfigsType)[];

export default function ClientEditSettings() {
  const s = useGeneralConfigSection(FIELDS);
  if (!s.loaded) return <p className="px-1 text-xs text-primary-gold/50">Carregando...</p>;

  const enabled = !!s.configs.clientEditEnabled;
  const saved = s.configs.clientEditFields;
  const chosen: ClientEditField[] = Array.isArray(saved) ? CLIENT_EDIT_FIELDS.filter((f) => saved.includes(f)) : [...CLIENT_EDIT_FIELDS];
  const toggleField = (field: ClientEditField, on: boolean) =>
    s.set({ clientEditFields: CLIENT_EDIT_FIELDS.filter((f) => (f === field ? on : chosen.includes(f))) });

  return (
    <SettingsPanel
      id="cliente-altera"
      title="Cliente altera a reserva"
      info={
        <>
          <p>
            <strong>O que é:</strong> ligada, a página <strong>Consultar</strong> do site vira{" "}
            <strong>Consultar / Editar</strong>: com o código que chegou no e-mail, o cliente vê a reserva e o botão{" "}
            <strong>Alterar reserva</strong>. Pelo e-mail e telefone, dá só para ver. Os campos são os marcados aqui. O
            código não muda, e cancelar continua numa página separada.
          </p>
          <p>
            As regras do site continuam valendo e aparecem para o cliente antes de alterar: aumentar pessoas só se o dia
            tiver lugar e até o máximo por reserva (passou da lotação, o site trava e avisa); horário só entre os da
            lista. Dá para alterar até o horário da reserva. Reserva cancelada ou com check-in não muda.
          </p>
          <p>
            Na página Reservas, a reserva alterada mostra o que o cliente mudou e quando.
          </p>
        </>
      }
      dirty={s.dirty}
      saving={s.saving}
      saved={s.saved}
      onSave={s.save}
    >
      <div className="-mt-1 flex flex-col gap-1.5">
        <Checkbox
          checked={enabled}
          setChecked={(e) => s.set({ clientEditEnabled: e.target.checked })}
          label="Deixar o cliente alterar a própria reserva com o código"
          variant
        />
        <p className="text-[11px] leading-relaxed text-primary-gold/45">
          {enabled
            ? "Ligada: quem tem o código da reserva pode alterar os campos marcados abaixo. Pelo e-mail e telefone, dá só para consultar."
            : "Desligada: o cliente só consegue cancelar. Para mudar algo, fala com o pub."}
        </p>
      </div>
      <div className={`flex flex-col gap-2 border-t border-primary-gold/10 pt-3 transition-opacity ${enabled ? "" : "pointer-events-none opacity-45"}`}>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">O que o cliente pode alterar</span>
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {CLIENT_EDIT_FIELDS.map((field) => (
            <Checkbox
              key={field}
              checked={chosen.includes(field)}
              setChecked={(e) => toggleField(field, e.target.checked)}
              label={CLIENT_EDIT_FIELD_LABEL[field]}
              variant
            />
          ))}
        </div>
        {enabled && chosen.length === 0 && (
          <p className="text-[11px] text-orange-300/85">Nenhum campo marcado: o formulário de alterar não aparece.</p>
        )}
      </div>
    </SettingsPanel>
  );
}
