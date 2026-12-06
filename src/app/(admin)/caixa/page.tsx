"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuCircleHelp, LuWallet } from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { isCashDate } from "@/caixa/defaults";
import CloseDayTab from "./closeDayTab";
import MonthTab from "./monthTab";
import RepiqueTab from "./repiqueTab";
import SettingsTab from "./settingsTab";

const TABS = [
  { key: "dia", label: "Fechar o dia" },
  { key: "mes", label: "Mês" },
  { key: "repique", label: "Repique" },
  { key: "config", label: "Configurações" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

function Caixa() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { can } = usePermissions();
  const tabOk: Record<TabKey, boolean> = { dia: true, mes: true, repique: true, config: can("caixa.config") };
  const asked: TabKey = TABS.find((t) => t.key === params.get("tab"))?.key ?? "dia";
  const tab: TabKey = tabOk[asked] ? asked : "dia";
  const dateParam = params.get("data");
  const date = isCashDate(dateParam) ? dateParam : null;
  const monthParam = params.get("mes");
  const month = monthParam && /^\d{4}-\d{2}$/.test(monthParam) ? monthParam : null;

  const go = (next: TabKey, extra: Record<string, string> = {}) => {
    const q = new URLSearchParams({ tab: next, ...extra });
    router.replace(`${pathname}?${q.toString()}`, { scroll: false });
  };

  return (
    <section className="flex flex-col gap-5 w-full h-full overflow-y-auto py-2 px-0 sm:px-6">
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-center gap-4 w-full">
          <div className="flex items-center gap-2 min-w-0">
            <LuWallet size={32} className="text-primary-gold/70 shrink-0" />
            <h1 className="text-2xl sm:text-3xl font-semibold text-primary-gold">Caixa</h1>
          </div>
          <Tooltip direction="bottom" content="Como funciona o caixa">
            <Link
              href="/ajuda?area=caixa"
              aria-label="Como funciona o caixa"
              className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all"
            >
              <LuCircleHelp size={16} />
            </Link>
          </Tooltip>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      <div className="flex items-center justify-center gap-2 flex-wrap">
        {TABS.filter((t) => tabOk[t.key]).map((t) => (
          <button
            key={t.key}
            onClick={() => go(t.key)}
            className={`text-xs px-4 py-1.5 rounded-full border transition-all cursor-pointer ${
              tab === t.key
                ? "bg-primary-gold text-primary-black border-primary-gold font-semibold"
                : "border-primary-gold/20 text-primary-gold/50 hover:border-primary-gold/50 hover:text-primary-gold"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="mx-auto flex w-full max-w-5xl flex-col gap-5 pb-10">
        {tab === "dia" && <CloseDayTab date={date} onDate={(d) => go("dia", { data: d })} />}
        {tab === "mes" && (
          <MonthTab month={month} onMonth={(m) => go("mes", { mes: m })} onOpenDay={(d) => go("dia", { data: d })} />
        )}
        {tab === "repique" && <RepiqueTab month={month} onMonth={(m) => go("repique", { mes: m })} />}
        {tab === "config" && <SettingsTab />}
      </div>
    </section>
  );
}

export default function CaixaPage() {
  return (
    <Suspense fallback={null}>
      <Caixa />
    </Suspense>
  );
}
