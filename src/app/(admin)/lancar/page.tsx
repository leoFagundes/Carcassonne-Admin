"use client";

import { findClosedSince, launchOrder, subscribeComandaOrders, subscribeOpenComanda } from "@/services/repositories/ComandaRepository";
import { subscribeClosingRules } from "@/services/repositories/ContaRepository";
import { subscribeAgents } from "@/services/repositories/PrintJobRepository";
import { loadSaleCatalog, subscribeExtras, subscribePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import { subscribeSideDishes } from "@/services/repositories/SideDishRepository";
import LancarScreen, { type LancarServices } from "./lancarScreen";

const SERVICES: LancarServices = { loadSaleCatalog, subscribePedidosConfig, subscribeExtras, subscribeOpenComanda, launchOrder, subscribeComandaOrders, subscribeClosingRules, findClosedSince, subscribeAgents, subscribeSideDishes };

/** Lançar pedidos (garçons). A tela fica em lancarScreen.tsx. */
export default function LancarPage() {
  return <LancarScreen services={SERVICES} />;
}
