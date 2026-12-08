"use client";

/**
 * Configurações → Pedidos: as mesmas regras de Pedidos → Regras (entrada,
 * serviço, consumo, modelos de desconto, Ao vivo, impressão da conta).
 */
import { useEffect, useState } from "react";
import type { ClosingRules } from "@/pedidos/closingRules";
import { DEFAULT_PEDIDOS_CONFIG, type PedidosConfig } from "@/pedidos/config";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { saveClosingRules, subscribeClosingRules } from "@/services/repositories/ContaRepository";
import { loadSaleCatalog, subscribePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import ClosingRulesTab from "../pedidos/closingRulesTab";
import type { Catalog } from "../pedidos/saleCatalog";
import { AlsoInNote } from "./settings-ui";

function Rules({ canEdit }: { canEdit: boolean }) {
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [failed, setFailed] = useState(false);
  const [config, setConfig] = useState<PedidosConfig>(DEFAULT_PEDIDOS_CONFIG);
  const [catalog, setCatalog] = useState<Catalog | null>(null);

  useEffect(
    () =>
      subscribeClosingRules(
        (r) => {
          setRules(r);
          setFailed(false);
        },
        (e) => {
          console.error("Erro ao ler as regras do fechamento:", e);
          setFailed(true);
        },
      ),
    [],
  );
  useEffect(() => subscribePedidosConfig(setConfig, (e) => console.error("Erro ao ler os setores:", e)), []);
  useEffect(() => {
    loadSaleCatalog()
      .then(setCatalog)
      .catch((e) => console.error("Erro ao ler o cardápio de vendas:", e));
  }, []);

  return <ClosingRulesTab rules={rules} failed={failed} canEdit={canEdit} sectors={config.sectors} catalog={catalog} onSave={saveClosingRules} />;
}

export default function PedidosRulesPanel() {
  const { can } = usePermissions();
  return (
    <div className="flex flex-col gap-3">
      <AlsoInNote alsoIn={{ label: "Pedidos → Regras", href: "/pedidos?aba=regras" }} />
      <Rules canEdit={can("pedidos.cardapio")} />
    </div>
  );
}
