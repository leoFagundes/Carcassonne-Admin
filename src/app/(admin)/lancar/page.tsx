"use client";

import { createRoundJobs, findClosedSince, launchOrder, newOrderId, newPrintJobId, openEmptyComanda, orderExists, setComandaName, setComandaTable, subscribeComandaOrders, subscribeOpenComanda, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import { subscribeClosingRules, subscribePendingContas, subscribePendingForComanda } from "@/services/repositories/ContaRepository";
import { sendNotice, subscribeAgents } from "@/services/repositories/PrintJobRepository";
import { latestAgentVersion } from "../pedidos/printAgent";
import { loadSaleCatalog, subscribeExtras, subscribePedidosConfig, subscribeSoldOutItems } from "@/services/repositories/SaleCatalogRepository";
import { subscribeSideDishes } from "@/services/repositories/SideDishRepository";
import { deleteTableSplit, subscribeTableSplits } from "@/services/repositories/TableSplitRepository";
import AdminRepository from "@/services/repositories/AdminRepository";
import LancarScreen, { type LancarServices } from "./lancarScreen";

const SERVICES: LancarServices = { loadSaleCatalog, subscribePedidosConfig, subscribeExtras, subscribeOpenComanda, launchOrder, newOrderId, orderExists, setComandaName, setComandaTable, openEmptyComanda, sendNotice, subscribeComandaOrders, subscribeClosingRules, findClosedSince, subscribeAgents, latestAgentVersion, subscribeSideDishes, subscribePendingForComanda, subscribePendingContas, subscribeTableSplits, deleteTableSplit, subscribeOpenComandas, newPrintJobId, createRoundJobs, subscribeSoldOutItems, setLaunchFavorites: (uid, keys) => AdminRepository.setLaunchFavorites(uid, keys), setLaunchRecents: (uid, on) => AdminRepository.setLaunchRecents(uid, on) };

/** Lançar pedidos (garçons). A tela fica em lancarScreen.tsx. */
export default function LancarPage() {
  return <LancarScreen services={SERVICES} />;
}
