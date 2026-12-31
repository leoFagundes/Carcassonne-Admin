"use client";

/**
 * Pedidos (em construção). Abas: Ao vivo (comandas abertas e fechar conta, para
 * quem tem pedidos.aovivo), Contas (contas fechadas, pedidos.fechar), Cardápio
 * de vendas (código, preço e setor de cada item), Regras (o que o fechamento
 * aplica sozinho), Setores (setores de impressão e o de cada categoria) e
 * Impressão (programa do computador do pub e fila). A página nasce em manutenção
 * (Configurações → Geral → Menu do admin).
 */
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { LuCircleArrowUp, LuDownload, LuLayers, LuMoon, LuListOrdered, LuPrinter, LuRadio, LuReceipt, LuReceiptText, LuShieldAlert, LuSlidersHorizontal, LuUpload } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import type { ClosingRules } from "@/pedidos/closingRules";
import { DEFAULT_PRINT_QUEUE_HOURS, queueMaxAgeMs } from "@/pedidos/printJobs";
import { closingCombos } from "@/pedidos/manualCombo";
import { buildLaunchIndex } from "@/pedidos/orders";
import { DEFAULT_PEDIDOS_CONFIG, type PedidosConfig } from "@/pedidos/config";
import { formatBytes } from "@/rental/videos";
import { loadSaleCatalog, saveExtras, saveSoldOutItems, subscribeExtras, subscribePedidosConfig, subscribeSoldOutItems } from "@/services/repositories/SaleCatalogRepository";
import { UploadProgress } from "../aluguel-admin/videoLibrary";
import { agentFileProblem, latestAgentVersion, loadAgentFile, uploadAgentFile, type AgentFile } from "./printAgent";
import { outdatedAgents } from "@/pedidos/agentVersion";
import type { PrintAgentInfo } from "@/pedidos/printJobs";
import { cancelOrderLine, moveOrderLine, openEmptyComanda, setComandaAniversariante, setComandaName, setComandaTable, subscribeComandaOrders, subscribeJobs, subscribeOpenComandas, subscribeOrdersSince } from "@/services/repositories/ComandaRepository";
import {
  closeConta,
  deletePendingConta,
  deleteTestContas,
  findContasByNumber,
  loadDeletedContas,
  loadTestContas,
  printConta,
  reopenConta,
  saveClosingRules,
  savePrintedConta,
  setContaTeste,
  setContaCpf,
  setContaCatedral,
  saveDraftConta,
  saveDraftContaAt,
  subscribeClosingRules,
  subscribeContasOfDay,
  subscribePaymentMethods,
  subscribeRepiqueStaff,
  fetchStaffMonth,
  subscribePendingContas,
  updatePendingConta,
} from "@/services/repositories/ContaRepository";
import { cancelJob, resendJob, sendNotice, sendTestJob, subscribeAgents, subscribeOpenJobs } from "@/services/repositories/PrintJobRepository";
import NightCloseModal, { type NightCloseServices } from "./nightCloseModal";
import ClosingRulesTab from "./closingRulesTab";
import { AlsoInNote } from "../carcassonne/settings-ui";
import { canOpenRoute } from "@/permissions/catalog";
import ContasTab, { type ContasServices } from "./contasTab";
import type { CloseServices } from "./fechar/closeBill";
import { deleteTableSplit, subscribeRecentTableSplits, subscribeTableSplits } from "@/services/repositories/TableSplitRepository";
import LiveComandas, { type LiveServices } from "./liveComandas";
import { setPrepMarks, subscribePrepState } from "@/services/repositories/PreparoRepository";
import PrintQueue from "./printQueue";
import SaleCatalog, { type Catalog } from "./saleCatalog";
import SectorsConfig from "./sectorsConfig";
import PrintStatusPill, { usePrintStatus } from "./printStatusPill";
import ShortcutsHelp, { useBindings, useShortcut } from "./shortcuts";
import { comboLabel } from "@/pedidos/shortcuts";
import SoldOutPanel, { type SoldOutServices } from "./soldOutPanel";
import { setSideDishAvailable, subscribeSideDishes } from "@/services/repositories/SideDishRepository";

const SOLD_OUT_SERVICES: SoldOutServices = { subscribeSideDishes, setSideDishAvailable, subscribeSoldOutItems, saveSoldOutItems };
const EXTRAS_SERVICES = { subscribeExtras, saveExtras };

const LIVE_SERVICES: LiveServices = { subscribeOpenComandas, subscribeComandaOrders, subscribeJobs, resendJob, cancelJob, sendNotice, openEmptyComanda, cancelOrderLine, moveOrderLine, findContasByNumber, setComandaName, setComandaTable, subscribeClosingRules, subscribeOrdersSince, subscribePrepState, setPrepMarks };
const CLOSE_SERVICES: CloseServices = {
  subscribeComandaOrders,
  subscribeClosingRules,
  subscribePaymentMethods,
  subscribeRepiqueStaff,
  fetchStaffMonth,
  closeConta,
  printConta,
  subscribePendingContas,
  savePrintedConta,
  saveDraftConta,
  saveDraftContaAt,
  updatePendingConta,
  deletePendingConta,
  openEmptyComanda,
  setComandaAniversariante,
  subscribeTableSplits,
  subscribeRecentTableSplits,
  deleteTableSplit,
};
const NIGHT_SERVICES: NightCloseServices = { subscribeOpenComandas, subscribePendingContas, subscribeOpenJobs, subscribeContasOfDay, subscribePaymentMethods, setContaCatedral };
const CONTAS_SERVICES: ContasServices = { subscribeContasOfDay, printConta, findContasByNumber, reopenConta, setContaTeste, setContaCpf, setContaCatedral, loadTestContas, deleteTestContas, loadDeletedContas };

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** agents: computadores com o programa (null: sem acesso), para listar os que estão com versão antiga. */
function PrintAgentCard({ agents }: { agents: PrintAgentInfo[] | null }) {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const canUpload = can("pedidos.programa");
  const [file, setFile] = useState<AgentFile | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const load = () => {
    setFailed(false);
    loadAgentFile()
      .then(setFile)
      .catch((error) => {
        console.error("Erro ao ler o programa de impressão:", error);
        setFailed(true);
        setFile(null);
      });
  };
  useEffect(load, []);
  // Computadores ainda com versão anterior à publicada aqui
  const old = file && agents ? outdatedAgents(agents, file.version, Date.now()) : [];

  const send = async (chosen: File | undefined) => {
    if (input.current) input.current.value = "";
    if (!chosen) return;
    const problem = agentFileProblem(chosen);
    if (problem) return addAlert(problem);
    setProgress(0);
    try {
      await uploadAgentFile(chosen, setProgress);
      addAlert("Nova versão enviada. O botão de download já entrega ela.");
      load();
    } catch (error) {
      console.error("Erro ao enviar o programa:", error);
      addAlert("Não foi possível enviar o arquivo. Tente de novo.");
    } finally {
      setProgress(null);
    }
  };

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-primary-gold/15 bg-secondary-black/50 p-4 sm:p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-primary-gold/20 to-primary-gold/5 text-primary-gold ring-1 ring-primary-gold/15">
          <LuPrinter size={21} />
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-base font-semibold text-primary-gold">Programa de impressão</h2>
          <p className="text-sm leading-relaxed text-primary-gold/70">
            Roda no computador do pub ligado às impressoras térmicas e imprime os pedidos e as contas.
          </p>
        </div>
      </div>

      {file === undefined ? (
        <div className="h-11 animate-pulse rounded-xl bg-primary-gold/5" />
      ) : file ? (
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={file.url}
            download={file.fileName}
            className="flex items-center gap-2 rounded-xl bg-gradient-to-b from-[#f0d382] to-primary-gold px-5 py-2.5 text-sm font-semibold text-primary-black shadow-[0_10px_26px_-10px_rgba(230,197,107,0.55)] transition-all hover:brightness-105"
          >
            <LuDownload size={16} /> Baixar o programa
          </a>
          <span className="text-xs leading-relaxed text-primary-gold/65">
            {file.version ? `Versão ${file.version} · ` : ""}
            {formatBytes(file.size)} · enviado em {dateTime(file.updated)}
          </span>
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-primary-gold/20 px-4 py-3 text-sm text-primary-gold/70">
          {failed ? "Não foi possível ler o programa agora. Recarregue a página." : "Nenhuma versão enviada ainda."}
        </p>
      )}

      {old.length > 0 && (
        <div role="note" className="flex gap-2.5 rounded-xl border border-orange-300/30 bg-orange-300/[0.07] px-3.5 py-3 text-xs leading-relaxed text-orange-100/90">
          <LuCircleArrowUp size={16} className="mt-0.5 shrink-0 text-orange-200" />
          <span>
            <strong className="text-orange-100">{old.length === 1 ? "Um computador ainda usa versão antiga:" : `${old.length} computadores ainda usam versão antiga:`}</strong>{" "}
            {old.map((a) => `${a.computer} (${a.version || "sem versão"})`).join(", ")}. A antiga continua imprimindo. Para atualizar: baixar o programa acima nesse
            computador, fechar o antigo e abrir o novo. As impressoras e os ajustes continuam.
          </span>
        </div>
      )}

      {file && (
        <div className="flex gap-2.5 rounded-xl border border-primary-gold/15 bg-primary-black/30 px-3.5 py-3 text-xs leading-relaxed text-primary-gold/60">
          <LuShieldAlert size={16} className="mt-0.5 shrink-0 text-primary-gold/70" />
          <span>
            O programa não instala nada: é só abrir. Na primeira vez, o Windows pode avisar &ldquo;O Windows protegeu o computador&rdquo;. Toque em{" "}
            <strong className="text-primary-gold/85">Mais informações</strong> e depois em <strong className="text-primary-gold/85">Executar assim mesmo</strong>.
          </span>
        </div>
      )}

      {canUpload && (
        <div className="flex flex-col gap-2 border-t border-primary-gold/10 pt-4">
          {progress !== null ? (
            <UploadProgress percent={progress} label="Enviando o programa… não feche esta tela" />
          ) : (
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-primary-gold/30 px-3 py-1.5 text-xs text-primary-gold/65 transition-colors hover:border-primary-gold/60 hover:text-primary-gold"
            >
              <LuUpload size={13} /> {file ? "Enviar nova versão" : "Enviar o programa"} (.exe)
            </button>
          )}
          <input ref={input} type="file" accept=".exe" className="hidden" onChange={(e) => void send(e.target.files?.[0])} />
          <p className="text-[11px] text-primary-gold/60">A versão nova substitui a anterior para todos.</p>
        </div>
      )}
    </section>
  );
}

type Tab = "aovivo" | "contas" | "vendas" | "regras" | "setores" | "impressao";
// Dois grupos: o dia a dia (Ao vivo, Contas) e os ajustes. short: rótulo no celular
const ALL_TABS: { id: Tab; label: string; short?: string; icon: React.ReactNode; group: "movimento" | "ajustes" }[] = [
  { id: "aovivo", label: "Ao vivo", icon: <LuRadio size={15} />, group: "movimento" },
  { id: "contas", label: "Contas", icon: <LuReceipt size={15} />, group: "movimento" },
  { id: "vendas", label: "Cardápio de vendas", short: "Cardápio", icon: <LuListOrdered size={15} />, group: "ajustes" },
  { id: "regras", label: "Regras", icon: <LuSlidersHorizontal size={15} />, group: "ajustes" },
  { id: "setores", label: "Setores", icon: <LuLayers size={15} />, group: "ajustes" },
  { id: "impressao", label: "Impressão", icon: <LuPrinter size={15} />, group: "ajustes" },
];

function PedidosPage() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const aba = params.get("aba");
  // Link de outra tela (ex.: consumo da equipe no Caixa): abre a aba Contas no dia e na conta
  const focusDay = params.get("dia");
  const focusConta = params.get("conta");
  const contaFocus = useMemo(
    () => (focusDay && focusConta && /^\d{4}-\d{2}-\d{2}$/.test(focusDay) ? { day: focusDay, contaId: focusConta } : null),
    [focusDay, focusConta],
  );
  const { addAlert } = useAlert();
  const { can, me } = usePermissions();
  const canEditCatalog = can("pedidos.cardapio");
  const canLive = can("pedidos.aovivo");
  const canBill = canLive && can("pedidos.fechar");
  // Ao vivo só para quem acompanha as comandas; é a primeira aba (a mais usada no movimento)
  const TABS = ALL_TABS.filter((t) => (t.id !== "aovivo" || canLive) && (t.id !== "contas" || canBill));
  const defaultTab = TABS[0].id;
  const tab: Tab = TABS.some((t) => t.id === aba) ? (aba as Tab) : defaultTab;

  // Ao vivo em Blocos: a aba usa a largura toda da tela
  const [liveWide, setLiveWide] = useState(false);
  const [config, setConfig] = useState<PedidosConfig>(DEFAULT_PEDIDOS_CONFIG);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogFailed, setCatalogFailed] = useState(false);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [rulesFailed, setRulesFailed] = useState(false);
  const [nightOpen, setNightOpen] = useState(false);

  useEffect(
    () =>
      subscribeClosingRules(
        (r) => {
          setRules(r);
          setRulesFailed(false);
        },
        (e) => {
          console.error("Erro ao ler as regras do fechamento:", e);
          setRulesFailed(true);
        },
      ),
    [],
  );

  useEffect(
    () =>
      subscribePedidosConfig(
        (c) => {
          setConfig(c);
          setConfigLoaded(true);
        },
        (e) => {
        console.error("Erro ao ler os setores:", e);
        addAlert("Não foi possível ler os setores. As regras do banco já foram publicadas?");
        },
      ),
    [],
  );

  const loadCatalog = () => {
    setCatalogFailed(false);
    loadSaleCatalog()
      .then(setCatalog)
      .catch((error) => {
        console.error("Erro ao ler o cardápio:", error);
        setCatalogFailed(true);
      });
  };
  useEffect(loadCatalog, []);
  // Combos para montar na mão no fechamento (cardápio + Regras de fechamento)
  // Itens prontos para lançar (por código): "Pôr na conta" no fechamento
  const menuPicks = useMemo(
    () =>
      catalog
        ? [...buildLaunchIndex(catalog, config).values()].flatMap((e) => (e.kind === "item" ? [{ code: e.code, name: e.name, priceCents: e.priceCents }] : [])).sort((a, b) => a.code - b.code)
        : [],
    [catalog, config],
  );
  // Código → categoria (modelos de desconto por categoria)
  const codeCategory = useMemo(() => {
    const m: Record<number, string> = {};
    for (const it of catalog?.items ?? []) for (const o of it.sale?.options ?? []) if (o.code !== null) m[o.code] = it.type;
    return m;
  }, [catalog]);
  // "Acabou hoje" (Em falta): um por item do cardápio de vendas, com os códigos de cada tamanho
  const soldOutPicks = useMemo(
    () =>
      (catalog?.items ?? [])
        .flatMap((it) => {
          const codes = (it.sale?.options ?? []).flatMap((o) => (o.code !== null ? [o.code] : []));
          return it.sale && codes.length ? [{ refId: it.id, name: it.name, codes }] : [];
        })
        .sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    [catalog],
  );
  const combos = useMemo(() => (catalog ? closingCombos(catalog, rules) : (rules?.combos.filter((c) => c.active) ?? [])), [catalog, config, rules]);

  const print = usePrintStatus(subscribeAgents, config.sectors, latestAgentVersion);
  // Setores → "Ver": abre o item no Cardápio de vendas, já buscado
  const [seek, setSeek] = useState<{ term: string; key: number } | null>(null);

  // Alt+1 a Alt+6: vai direto para a aba (a que a pessoa não vê fica de fora)
  const bindings = useBindings();
  const has = (t: Tab) => TABS.some((x) => x.id === t);
  const jump = (t: Tab) => {
    go(t);
    document.getElementById(`pedidos-tab-${t}`)?.focus();
  };
  useShortcut("abas.aovivo", () => jump("aovivo"), has("aovivo"));
  useShortcut("abas.contas", () => jump("contas"), has("contas"));
  useShortcut("abas.vendas", () => jump("vendas"), has("vendas"));
  useShortcut("abas.regras", () => jump("regras"), has("regras"));
  useShortcut("abas.setores", () => jump("setores"), has("setores"));
  useShortcut("abas.impressao", () => jump("impressao"), has("impressao"));

  const movimento = TABS.filter((t) => t.group === "movimento");
  const ajustes = TABS.filter((t) => t.group === "ajustes");
  const tabButton = (t: (typeof TABS)[number], big: boolean) => (
    <button
      key={t.id}
      id={`pedidos-tab-${t.id}`}
      type="button"
      role="tab"
      aria-selected={tab === t.id}
      aria-controls={`pedidos-panel-${t.id}`}
      tabIndex={tab === t.id ? 0 : -1}
      title={`${t.label} (${comboLabel(bindings[`abas.${t.id}`])})`}
      onClick={() => go(t.id)}
      className={`flex min-w-0 flex-auto cursor-pointer items-center justify-center whitespace-nowrap rounded-lg font-semibold transition-colors ${
        big ? "min-h-11 gap-2 px-3 text-sm" : "min-h-12 flex-col gap-0.5 px-1 py-1.5 text-xs sm:min-h-10 sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm"
      } ${tab === t.id ? "border border-primary-gold/50 bg-primary-gold/15 text-primary-gold" : "border border-transparent text-primary-gold/70 hover:bg-primary-gold/5 hover:text-primary-gold/85"}`}
    >
      {t.icon}
      {t.short ? (
        <>
          <span className="sm:hidden">{t.short}</span>
          <span className="hidden sm:inline">{t.label}</span>
        </>
      ) : (
        <span>{t.label}</span>
      )}
    </button>
  );

  const go = (t: Tab) => router.replace(t === defaultTab ? pathname : `${pathname}?aba=${t}`, { scroll: false });
  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + (e.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length].id;
    go(next);
    document.getElementById(`pedidos-tab-${next}`)?.focus();
  };

  return (
    <section className="flex h-full w-full flex-col gap-5 overflow-y-auto py-2 pl-0 pr-3 sm:px-6">
      <div className="admin-top flex flex-col gap-2">
        <div className="flex w-full items-center justify-center gap-2">
          <LuReceiptText size={32} className="shrink-0 text-primary-gold/70" />
          <h1 className="text-2xl font-semibold text-primary-gold sm:text-3xl">Pedidos</h1>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <PrintStatusPill status={print.status} agents={print.agents} latest={print.latest} />
          <ShortcutsHelp areas={["abas", "aovivo", "fechar", "contas", "vendas"]} />
          {canBill && (
            <button
              type="button"
              onClick={() => setNightOpen(true)}
              className="flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border border-primary-gold/30 px-3 text-xs font-semibold text-primary-gold/85 transition-colors hover:border-primary-gold hover:text-primary-gold"
            >
              <LuMoon size={13} className="shrink-0" /> Fechamento da noite
            </button>
          )}
        </div>
        {nightOpen && (
          <NightCloseModal
            services={NIGHT_SERVICES}
            canCash={can("caixa.lancar")}
            queueMaxAgeMs={queueMaxAgeMs(rules?.printQueueHours ?? DEFAULT_PRINT_QUEUE_HOURS)}
            onClose={() => setNightOpen(false)}
            onGoLive={() => {
              setNightOpen(false);
              go("aovivo");
            }}
            onGoQueue={() => {
              setNightOpen(false);
              go("impressao");
            }}
          />
        )}
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
      </div>

      {/* Regras e Cardápio de vendas usam o layout dos Ajustes (índice ao lado); Ao vivo em Blocos e Mesas usa a largura toda (menos o "Em falta") */}
      <div className={`mx-auto flex w-full flex-col gap-4 pb-10 ${tab === "aovivo" && liveWide ? "max-w-[110rem]" : tab === "regras" || tab === "vendas" ? "max-w-6xl" : "max-w-3xl"}`}>
        <div role="tablist" aria-label="Pedidos" onKeyDown={onTabKey} className="mx-auto flex w-full max-w-3xl flex-col gap-1.5 sm:flex-row sm:items-stretch sm:gap-2">
          {movimento.length > 0 && (
            <div role="none" className="flex flex-col gap-1 sm:shrink-0">
              <span aria-hidden className="px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-gold/60 sm:hidden">
                No movimento
              </span>
              <div role="none" className="grid grid-cols-2 gap-1 rounded-xl border border-primary-gold/25 bg-secondary-black/80 p-1 sm:flex">
                {movimento.map((t) => tabButton(t, true))}
              </div>
            </div>
          )}
          <div role="none" className="flex min-w-0 flex-1 flex-col gap-1">
            <span aria-hidden className="px-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary-gold/60 sm:hidden">
              Ajustes
            </span>
            <div role="none" className="grid grid-cols-4 gap-1 rounded-xl border border-primary-gold/15 bg-secondary-black/50 p-1 sm:flex">
              {ajustes.map((t) => tabButton(t, false))}
            </div>
          </div>
        </div>

        {/* As abas ficam montadas: o que foi digitado e não salvo não se perde ao trocar de aba */}
        {canLive && (
          <div id="pedidos-panel-aovivo" role="tabpanel" aria-labelledby="pedidos-tab-aovivo" hidden={tab !== "aovivo"}>
            {(can("cardapio.editar") || can("pedidos.cardapio")) && (
              <div className="mx-auto mb-3 w-full max-w-3xl">
                <SoldOutPanel services={SOLD_OUT_SERVICES} active={tab === "aovivo"} items={soldOutPicks} />
              </div>
            )}
            <LiveComandas
              active={tab === "aovivo"}
              onWide={setLiveWide}
              services={LIVE_SERVICES}
              sectors={config.sectors}
              billing={canBill ? { services: CLOSE_SERVICES, canDiscount: can("pedidos.desconto"), sectors: config.sectors, myName: me.name || me.email || "Admin", combos, menu: menuPicks, codeCategory, contas: { services: CONTAS_SERVICES, canReopen: can("pedidos.desconto") }, onShow: () => go("aovivo") } : undefined}
            />
          </div>
        )}
        {canBill && (
          <div id="pedidos-panel-contas" role="tabpanel" aria-labelledby="pedidos-tab-contas" hidden={tab !== "contas"}>
            <ContasTab focus={contaFocus} services={CONTAS_SERVICES} sectors={config.sectors} billSector={rules?.billSector ?? ""} active={tab === "contas"} canReopen={can("pedidos.desconto")} />
          </div>
        )}
        <div id="pedidos-panel-vendas" role="tabpanel" aria-labelledby="pedidos-tab-vendas" hidden={tab !== "vendas"}>
          {catalog ? (
            <SaleCatalog catalog={catalog} setCatalog={setCatalog} config={config} canEdit={canEditCatalog} onGoToSectors={() => go("setores")} extrasServices={EXTRAS_SERVICES} active={tab === "vendas"} seek={seek} />
          ) : catalogFailed ? (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-primary-gold/20 px-4 py-6 text-center text-sm text-primary-gold/70">
              Não foi possível ler o cardápio.
              <button type="button" onClick={loadCatalog} className="cursor-pointer text-xs text-primary-gold underline">
                Tentar de novo
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="h-40 animate-pulse rounded-2xl bg-primary-gold/5" />
              <div className="h-64 animate-pulse rounded-2xl bg-primary-gold/5" />
            </div>
          )}
        </div>
        <div id="pedidos-panel-regras" role="tabpanel" aria-labelledby="pedidos-tab-regras" hidden={tab !== "regras"}>
          <ClosingRulesTab
            rules={rules}
            failed={rulesFailed}
            canEdit={canEditCatalog}
            sectors={config.sectors}
            catalog={catalog}
            onSave={saveClosingRules}
            agents={print.agents}
            top={
              canOpenRoute("/carcassonne", can) && (
                <AlsoInNote alsoIn={{ label: "Configurações → Pedidos", href: "/carcassonne?tab=ajustes&section=pedidos" }} />
              )
            }
          />
        </div>
        <div id="pedidos-panel-setores" role="tabpanel" aria-labelledby="pedidos-tab-setores" hidden={tab !== "setores"}>
          <SectorsConfig
            config={configLoaded ? config : null}
            catalog={catalog}
            canEdit={canEditCatalog}
            agents={print.status ? print.agents : null}
            sendTestJob={sendTestJob}
            onOpenItem={(term) => {
              setSeek({ term, key: Date.now() });
              go("vendas");
            }}
          />
        </div>
        <div id="pedidos-panel-impressao" role="tabpanel" aria-labelledby="pedidos-tab-impressao" hidden={tab !== "impressao"} className="flex flex-col gap-4">
          <PrintAgentCard agents={print.status ? print.agents : null} />
          <PrintQueue sectors={config.sectors} active={tab === "impressao"} maxAgeMs={queueMaxAgeMs(rules?.printQueueHours ?? DEFAULT_PRINT_QUEUE_HOURS)} />
        </div>
      </div>
    </section>
  );
}

export default function PedidosPageWrapper() {
  return (
    <Suspense fallback={null}>
      <PedidosPage />
    </Suspense>
  );
}
