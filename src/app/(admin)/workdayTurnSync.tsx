"use client";

import { useEffect, useState } from "react";
import { usePermissions } from "@/permissions/PermissionsProvider";
import CashRepository from "@/services/repositories/CashRepository";
import { DEFAULT_TURN_HOUR, setWorkdayTurnHour } from "@/pedidos/turnHour";

/**
 * Mantém a virada do dia de Pedidos igual à do Caixa (Caixa → Configurações →
 * Virada do dia). Todo admin lê a cópia em pedidosConfig/virada. Quem pode
 * configurar o Caixa também confere a original e refaz a cópia se ela faltar
 * ou estiver diferente (ex.: a cópia falhou ao salvar).
 */
export default function WorkdayTurnSync() {
  const { ready, uid, can } = usePermissions();
  const canFix = can("caixa.config");
  // undefined = ainda lendo; null = cópia não existe
  const [copy, setCopy] = useState<number | null | undefined>(undefined);
  const [source, setSource] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (!ready || !uid) return;
    return CashRepository.subscribeTurnHour(
      (hour) => {
        setCopy(hour);
        setWorkdayTurnHour(hour ?? DEFAULT_TURN_HOUR);
      },
      (e) => console.error("Erro ao ler a virada do dia:", e),
    );
  }, [ready, uid]);

  useEffect(() => {
    if (!ready || !uid || !canFix) return;
    return CashRepository.subscribeSettings(
      (s) => setSource(s.dayTurnHour),
      (e) => console.error("Erro ao ler a configuração do Caixa:", e),
    );
  }, [ready, uid, canFix]);

  useEffect(() => {
    if (!canFix || copy === undefined || source === undefined) return;
    if (copy === source) return;
    CashRepository.saveTurnHour(source).catch((e) => console.error("Erro ao copiar a virada do dia para Pedidos:", e));
  }, [canFix, copy, source]);

  return null;
}
