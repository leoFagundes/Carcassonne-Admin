"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { subscribeComandaOrders, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import { subscribeClosingRules, subscribePendingContas } from "@/services/repositories/ContaRepository";
import { loadSaleCatalog } from "@/services/repositories/SaleCatalogRepository";
import { sendTableSplit } from "@/services/repositories/TableSplitRepository";
import { usePermissions } from "@/permissions/PermissionsProvider";
import CalculatorScreen, { type CalculatorServices } from "./calculatorScreen";

const SERVICES: CalculatorServices = { subscribeOpenComandas, subscribeComandaOrders, subscribeClosingRules, subscribePendingContas, loadSaleCatalog, sendTableSplit };

/** ?c=12 ou ?c=12,34: já abre com essas comandas (vem da consulta do Lançar). */
function WithParams() {
  const params = useSearchParams();
  const { uid, me } = usePermissions();
  const numbers = (params.get("c") ?? "")
    .split(",")
    .map((x) => Number(x.trim()))
    .filter((n) => Number.isInteger(n) && n >= 1 && n <= 99999)
    .slice(0, 10);
  const sender = uid ? { uid, name: me.name || me.email || "Admin" } : null;
  return <CalculatorScreen services={SERVICES} initialNumbers={numbers} sender={sender} />;
}

/** Calculadora do garçom: divide a conta na mesa, sem lançar nem fechar nada. */
export default function CalculadoraPage() {
  return (
    <Suspense fallback={null}>
      <WithParams />
    </Suspense>
  );
}
