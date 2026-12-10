"use client";

/**
 * Configurações → E-mails → "Avisos do aluguel": o e-mail da equipe que
 * recebe aluguel pago e reembolso (e a cópia oculta das confirmações pagas na
 * retirada). Salva só esse campo, sem mexer nas regras do aluguel.
 */
import { useEffect, useRef, useState } from "react";
import { useAlert } from "@/contexts/alertProvider";
import RentalConfigRepository from "@/services/repositories/RentalConfigRepository";
import { SettingsPanel } from "./settings-ui";

const fieldClass =
  "w-full rounded-lg border border-primary-gold/20 bg-primary-black/50 px-3 py-2 text-sm text-primary-gold placeholder:text-primary-gold/30 outline-none focus:border-primary-gold/50 transition-colors";

const INFO = (
  <>
    <p>
      <strong>O que é:</strong> quem recebe os avisos de aluguel pago e de reembolso, e uma cópia oculta das
      confirmações dos pedidos pagos na retirada.
    </p>
    <p>Vazio: os avisos vão para os mesmos e-mails dos avisos de reserva.</p>
  </>
);

export default function RentalStaffEmail() {
  const { addAlert } = useAlert();
  const [saved, setSaved] = useState<string | null>(null);
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);

  // Ao vivo: se mudar em outro lugar, o campo acompanha (enquanto não foi mexido aqui)
  const savedRef = useRef<string | null>(null);
  useEffect(
    () =>
      RentalConfigRepository.subscribeSettings((s) => {
        const email = s.staffEmail ?? "";
        const prev = savedRef.current;
        savedRef.current = email;
        setValue((v) => (prev === null || v === prev ? email : v));
        setSaved(email);
      }),
    [],
  );

  if (saved === null) return <p className="px-1 text-xs text-primary-gold/50">Carregando...</p>;

  const clean = value.trim();
  const invalid = !!clean && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);

  const save = async () => {
    if (invalid) {
      addAlert("Informe um e-mail válido (ou deixe vazio).");
      return;
    }
    setSaving(true);
    try {
      await RentalConfigRepository.setStaffEmail(clean);
      setJustSaved(true);
      window.setTimeout(() => setJustSaved(false), 2000);
    } catch (error) {
      console.error("Erro ao salvar o e-mail do aluguel:", error);
      addAlert("Não foi possível salvar. Confira a internet e a permissão Regras do aluguel.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SettingsPanel title="Avisos do aluguel" info={INFO} dirty={clean !== saved} saving={saving} saved={justSaved} onSave={save}>
      <label className="flex min-w-0 flex-col gap-1">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">E-mail da equipe</span>
        <input
          type="email"
          className={fieldClass}
          value={value}
          placeholder="equipe@exemplo.com"
          onChange={(e) => setValue(e.target.value)}
        />
        <span className={`text-[11px] ${invalid ? "text-orange-300" : "text-primary-gold/40"}`}>
          {invalid ? "Não parece um e-mail." : clean ? "Recebe os avisos do aluguel." : "Vazio: vai para os e-mails dos avisos de reserva."}
        </span>
      </label>
    </SettingsPanel>
  );
}
