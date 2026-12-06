"use client";

import PageHelp from "../pageHelp";

import { Suspense, useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuLink, LuPackage, LuPackagePlus } from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import Modal from "@/components/modal";
import NewRentalForm from "./newRentalForm";
import GamesTab from "./gamesTab";
import RentalsTab from "./rentalsTab";
import CustomersTab from "./customersTab";
import RulesAndSettingsTab from "./rulesAndSettingsTab";
import type { RentalOrderType, RentalType } from "@/types";
import RentalRepository from "@/services/repositories/RentalRepository";
import RentalOrderRepository from "@/services/repositories/RentalOrderRepository";
import { rentalAttention } from "@/rental/attention";
import { useToday } from "./rentalShared";
import { usePermissions } from "@/permissions/PermissionsProvider";

/** Pendências de hoje (retiradas, devoluções, atrasos, reembolsos) para o selo da aba. */
function usePendingCount(): number {
  const today = useToday();
  const [rentals, setRentals] = useState<RentalType[]>([]);
  const [orders, setOrders] = useState<RentalOrderType[]>([]);
  useEffect(() => RentalRepository.subscribeToAll(setRentals), []);
  useEffect(() => RentalOrderRepository.subscribeToAll(setOrders), []);
  const a = rentalAttention(rentals, today, orders);
  return (
    a.pickupsToday +
    a.returnsToday +
    a.overdue +
    a.notPickedUp +
    a.toCheck +
    a.refundReviews
  );
}

const TABS = [
  { key: "alugueis", label: "Aluguéis" },
  { key: "jogos", label: "Jogos" },
  { key: "clientes", label: "Clientes" },
  { key: "regras", label: "Regras" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function AluguelAdmin() {
  const router = useRouter();
  const pathname = usePathname();
  const param = useSearchParams().get("tab");
  // Clientes (dados pessoais) e Regras só com a permissão própria
  const { can } = usePermissions();
  const tabOk: Record<TabKey, boolean> = { alugueis: true, jogos: true, clientes: can("aluguel.clientes"), regras: can("aluguel.regras") };
  const asked: TabKey = TABS.find((t) => t.key === param)?.key ?? "alugueis";
  const tab: TabKey = tabOk[asked] ? asked : "alugueis";
  const pending = usePendingCount();
  const [newOpen, setNewOpen] = useState(false);
  const [newKey, setNewKey] = useState(0);

  return (
    <section className="flex flex-col gap-5 w-full h-full overflow-y-auto py-2 px-0 sm:px-6">
      <div className="admin-top flex flex-col gap-2">
        {/* Mesmo cabeçalho da página de Reservas: título e, ao lado, os botões em grupo. */}
        <div className="flex items-center justify-center gap-4 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <LuPackage size={32} className="text-primary-gold/70 shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-semibold text-primary-gold">
              Aluguel de Jogos
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <Tooltip direction="bottom" content="Novo aluguel no balcão">
              <button
                onClick={() => setNewOpen(true)}
                aria-label="Novo aluguel no balcão"
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuPackagePlus size={16} />
              </button>
            </Tooltip>
            <Tooltip direction="bottom" content="Ir para visão do cliente">
              <button
                onClick={() =>
                  window.open("/aluguel", "_blank", "noopener,noreferrer")
                }
                aria-label="Ir para visão do cliente"
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuLink size={16} />
              </button>
            </Tooltip>
            <PageHelp area="aluguel" />
          </div>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div className="admin-top flex items-center justify-center gap-2 flex-wrap">
        {TABS.filter((t) => tabOk[t.key]).map((t) => (
          <button
            key={t.key}
            onClick={() => router.replace(`${pathname}?tab=${t.key}`)}
            className={`relative text-xs px-4 py-1.5 rounded-full border transition-all cursor-pointer ${
              tab === t.key
                ? "bg-primary-gold text-primary-black border-primary-gold font-semibold"
                : "border-primary-gold/20 text-primary-gold/50 hover:border-primary-gold/50 hover:text-primary-gold"
            }`}
          >
            {t.label}
            {t.key === "alugueis" && pending > 0 && (
              <span
                title="Pendências de hoje"
                className="absolute -top-1.5 -right-1.5 flex items-center justify-center min-w-[16px] h-4 px-1 rounded-full bg-[#ff9a3c] text-primary-black text-[9px] font-bold"
              >
                {pending}
              </span>
            )}
          </button>
        ))}
      </div>

      {tab === "alugueis" && <RentalsTab />}
      {tab === "jogos" && <GamesTab />}
      {tab === "clientes" && <CustomersTab />}
      {tab === "regras" && <RulesAndSettingsTab />}

      <Modal isOpen={newOpen} onClose={() => setNewOpen(false)} noPadding isFixed patternCloseButton={false}>
        {newOpen && (
          <NewRentalForm
            key={newKey}
            onClose={() => setNewOpen(false)}
            onAgain={() => setNewKey((k) => k + 1)}
          />
        )}
      </Modal>
    </section>
  );
}

export default function AluguelAdminPage() {
  return (
    <Suspense fallback={null}>
      <AluguelAdmin />
    </Suspense>
  );
}
