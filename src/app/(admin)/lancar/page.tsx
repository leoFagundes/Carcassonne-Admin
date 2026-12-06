"use client";

import { launchOrder, subscribeOpenComanda } from "@/services/repositories/ComandaRepository";
import { loadSaleCatalog, subscribePedidosConfig } from "@/services/repositories/SaleCatalogRepository";
import LancarScreen, { type LancarServices } from "./lancarScreen";

const SERVICES: LancarServices = { loadSaleCatalog, subscribePedidosConfig, subscribeOpenComanda, launchOrder };

/** Lançar pedidos (garçons). A tela fica em lancarScreen.tsx. */
export default function LancarPage() {
  return <LancarScreen services={SERVICES} />;
}
