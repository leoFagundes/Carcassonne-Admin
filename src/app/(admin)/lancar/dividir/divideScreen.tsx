"use client";

/**
 * Dividir conta (dentro do Lançar, feito para o celular): o garçom diz a
 * comanda ou a mesa, escolhe como dividir e recebe na mesa. Não fecha nada: o
 * que foi recebido vai para o fechamento (divideFlusher.tsx) e quem fecha confere.
 *  1. Qual conta (divideStart.tsx). Vindo de uma comanda digitada, pula direto.
 *  2. A conta: total, como dividir, quem deve quanto (divideConta.tsx).
 * Voltar do Android: fecha a gaveta, o quadro, a conta e, por último, volta
 * para o Lançar. Nada se perde ao voltar: a divisão fica guardada no aparelho.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { LuArrowLeft } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import { addSeen, newSession, worthKeeping, type DivideSession } from "@/pedidos/calcStore";
import { comandaPart, contaChoices, isEmptyId, type ContaChoice } from "@/pedidos/calculator";
import type { ClosingRules } from "@/pedidos/closingRules";
import type { ComboCatalog } from "@/pedidos/manualCombo";
import type { Comanda } from "@/pedidos/orders";
import type { PendingConta } from "@/pedidos/pendingConta";
import type { Picked } from "@/pedidos/pickComandas";
import { splitConfig, tableSplitDocFrom } from "@/pedidos/tableSplit";
import type { subscribeComandaOrders, subscribeOpenComandas } from "@/services/repositories/ComandaRepository";
import type { subscribeClosingRules, subscribePendingContas } from "@/services/repositories/ContaRepository";
import type { deleteTableSplit, subscribeTableSplits } from "@/services/repositories/TableSplitRepository";
import { LayerKeydown, ShortcutLayer } from "../layers";
import { PHONE_BAR, PHONE_FULL } from "../phoneBar";
import DivideConta from "./divideConta";
import DivideStart from "./divideStart";
import { addSession, getStore, removeSession, setOpenId, useDivideStore } from "./divideStore";

export type DivideServices = {
  subscribeOpenComandas: typeof subscribeOpenComandas;
  subscribeComandaOrders: typeof subscribeComandaOrders;
  subscribeClosingRules: typeof subscribeClosingRules;
  subscribePendingContas: typeof subscribePendingContas;
  subscribeTableSplits: typeof subscribeTableSplits;
  deleteTableSplit: typeof deleteTableSplit;
};

/** De onde veio: o que já estava digitado no Lançar, a consulta da comanda ou a divisão que estava aberta. */
export type DivideStartWith = { text: string; by: "comanda" | "mesa"; /** Só números de comanda (não é "comanda,mesa"). */ exact?: boolean } | { session: string } | null;

export const newId = () => Math.random().toString(36).slice(2, 10);

/** Barra do alto, igual à da comanda aberta no Lançar. */
export function TopBar({ title, sub, onBack }: { title: React.ReactNode; sub?: React.ReactNode; onBack: () => void }) {
  return (
    <div className={`flex w-full shrink-0 items-center gap-2 pt-2 max-md:pt-0 ${PHONE_BAR}`}>
      <span className="flex min-w-0 flex-1 flex-col leading-tight">
        <h1 className="truncate text-lg font-bold leading-tight text-primary-gold">{title}</h1>
        {sub && <span className="truncate text-[13px] leading-snug text-primary-gold/85">{sub}</span>}
      </span>
      <button
        type="button"
        onClick={onBack}
        className="flex h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3.5 text-sm font-semibold text-primary-gold/90 hover:border-primary-gold/60"
      >
        <LuArrowLeft size={16} aria-hidden /> Voltar
      </button>
    </div>
  );
}

export default function DivideScreen({
  services,
  catalog,
  sender,
  start,
  onLeave,
}: {
  services: DivideServices;
  /** Combos do cadastro; undefined = ainda carregando, null = não deu para ler. */
  catalog: ComboCatalog | null | undefined;
  sender: { uid: string; name: string };
  start: DivideStartWith;
  onLeave: () => void;
}) {
  const { sessions } = useDivideStore();
  // ── Dados (só leitura) ──
  const [open, setOpen] = useState<Comanda[] | null>(null);
  const [rules, setRules] = useState<ClosingRules | null>(null);
  const [pendings, setPendings] = useState<PendingConta[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const fail = (what: string) => (e: Error) => {
      console.error(`Erro ao ler ${what}:`, e);
      setFailed(true);
    };
    const offs = [
      services.subscribeOpenComandas(setOpen, fail("as comandas abertas")),
      services.subscribeClosingRules(setRules, fail("as regras do fechamento")),
      services.subscribePendingContas(setPendings, (e) => {
        fail("as contas montadas no computador")(e);
        setPendings([]);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [services]);

  const [sid, setSid] = useState<string | null>(start && "session" in start ? start.session : null);
  // Entrou direto numa conta: o voltar sai para o Lançar, sem passar pela escolha
  const [direct, setDirect] = useState(!!start);
  // O que veio digitado do Lançar vale uma vez: voltando de uma conta, ela não abre de novo sozinha
  const [first, setFirst] = useState(start && "text" in start ? start : null);
  const session = sessions.find((s) => s.id === sid) ?? null;

  // Recarregar a página (ou o celular fechar o navegador) volta para a conta que estava na tela
  useEffect(() => {
    setOpenId(sid);
    return () => setOpenId(null);
  }, [sid]);
  // Abriu e não mexeu em nada: não fica na lista
  const current = useRef(sid);
  useEffect(() => {
    const before = current.current;
    current.current = sid;
    if (before && before !== sid) tidy(before);
  }, [sid]);
  useEffect(() => () => void (current.current && tidy(current.current)), []);

  /** Abre a conta: retoma a que já estava em andamento, ou começa uma. */
  const openConta = (list: Picked[], pending: PendingConta | null) => {
    const ids = new Set(list.map((c) => c.id));
    const mine = getStore().sessions.filter((s) => s.source === "comandas" && worthKeeping(s));
    const has = (s: (typeof mine)[number]) => list.every((c) => s.comandas.some((x) => x.id === c.id));
    // A mesma conta, ou uma maior que já inclui estas comandas
    const resume = mine.find((s) => has(s) && s.comandas.length === ids.size) ?? mine.find(has);
    if (resume) return setSid(resume.id);
    // Divisões menores destas comandas (recebeu a 1001 sozinha, agora é a mesa): os pagamentos vêm junto
    const parts = mine.filter((s) => s.comandas.every((c) => ids.has(c.id)));
    const split = pending?.split;
    const s = newSession(newId(), Date.now(), {
      comandas: list,
      mode: split && split.mode !== "livre" && !(split.mode === "comanda" && list.length < 2) ? split.mode : list.length > 1 ? "comanda" : "igual",
      people: split && split.mode !== "livre" ? split.people : 2,
      owners: split?.owners ?? {},
      moves: split?.moves ?? {},
      payments: parts.flatMap((p) => p.payments),
      shared: parts.some((p) => p.shared),
      sentId: parts.find((p) => p.sentId)?.sentId ?? null,
      seen: addSeen([], parts.flatMap((p) => [...p.seen, ...p.sentPayments])),
    });
    parts.forEach((p) => removeSession(p.id));
    addSession(s);
    setSid(s.id);
  };
  /**
   * O computador separou a mesa em contas com a divisão em andamento: cada conta
   * vira uma. Pagamento de "Comanda N" vai com a comanda; o resto, com a escolhida.
   */
  const separate = (s: DivideSession, choices: ContaChoice[], chosen: number) => {
    const lists = choices.map((c) => refs(c.ids));
    const owner = (person: string) => lists.findIndex((l) => l.some((c) => comandaPart(c.number) === person));
    let open = "";
    lists.forEach((list, i) => {
      const payments = s.payments.filter((p) => {
        const o = owner(p.person);
        return o === i || (o < 0 && i === chosen);
      });
      if (i !== chosen && !payments.length) return;
      const mode = list.length > 1 ? "comanda" : s.mode === "comanda" ? "livre" : s.mode;
      const seen = addSeen(s.seen, s.sentPayments);
      const totalCents = choices[i].pending?.printed.totalCents ?? 0;
      const next = newSession(newId(), Date.now(), {
        comandas: list,
        serviceOn: s.serviceOn,
        mode,
        people: s.people,
        payments,
        fresh: !payments.length,
        shared: payments.length > 0,
        sentId: i === chosen ? s.sentId : null,
        seen,
        totalCents,
        leftCents: Math.max(0, totalCents - payments.reduce((t, p) => t + p.amountCents, 0)),
      });
      // A que não vai abrir agora sai já: a divisão antiga, que tinha estes pagamentos, some do computador
      if (i !== chosen && list.some((c) => !isEmptyId(c.id))) {
        const doc = tableSplitDocFrom({ comandas: list, mode, people: s.people, owners: {}, moves: {}, service: s.serviceOn, payments, totalCents, byUid: sender.uid, byName: sender.name });
        next.outbox = { doc, config: splitConfig({ ...doc, owners: {}, moves: {} }), base: [], replaces: [], seen };
      }
      addSession(next);
      if (i === chosen) open = next.id;
    });
    removeSession(s.id);
    setDirect(false);
    setSid(open);
  };
  const openValue = (valueCents: number) => {
    const s = newSession(newId(), Date.now(), { source: "valor", valueCents });
    addSession(s);
    setSid(s.id);
  };
  const openIds = useMemo(() => (open ?? []).map((c) => c.id), [open]);
  const choicesFor = (list: Picked[]): ContaChoice[] =>
    contaChoices(
      list.map((c) => c.id),
      pendings ?? [],
      openIds,
    );
  const refs = (ids: string[]): Picked[] => ids.map((id) => ({ id, number: open?.find((c) => c.id === id)?.number ?? (isEmptyId(id) ? Number(id.split(":")[1]) : 0) }));

  const toStart = () => {
    setFirst(null);
    setDirect(false);
    setSid(null);
  };
  const back = () => (sid && !direct ? toStart() : onLeave());
  useBackToClose(true, onLeave, { esc: false });
  useBackToClose(!!sid && !direct, toStart, { esc: false });

  return (
    <ShortcutLayer>
      <LayerKeydown
        onKey={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          back();
        }}
      />
      <section aria-label="Dividir conta" className={`flex h-full w-full flex-col overflow-hidden ${PHONE_FULL}`}>
        {session ? (
          <DivideConta
            key={session.id}
            session={session}
            open={open}
            pendings={pendings}
            rules={rules}
            catalog={catalog}
            services={services}
            sender={sender}
            failed={failed}
            choicesFor={choicesFor}
            refs={refs}
            onOpenConta={openConta}
            onSeparate={(choices, i) => separate(session, choices, i)}
            onBack={back}
            onDone={() => {
              removeSession(session.id);
              onLeave();
            }}
            onErase={() => {
              const id = session.sentId;
              // Apagar aqui tira também do computador (o fechamento não oferece mais)
              if (id) void services.deleteTableSplit(id).catch((e) => console.error("Erro ao apagar a divisão da mesa:", e));
              removeSession(session.id);
              toStart();
            }}
          />
        ) : (
          <DivideStart
            first={first}
            open={open}
            ready={!!open && !!pendings && !!rules}
            rules={rules}
            failed={failed}
            sessions={sessions}
            choicesFor={choicesFor}
            refs={refs}
            onOpenConta={openConta}
            onValue={(v) => {
              setDirect(false);
              openValue(v);
            }}
            onResume={(id) => {
              setDirect(false);
              setSid(id);
            }}
            onStay={() => setDirect(false)}
            onBack={onLeave}
          />
        )}
      </section>
    </ShortcutLayer>
  );
}

function tidy(id: string) {
  const s = getStore().sessions.find((x) => x.id === id);
  if (s && !worthKeeping(s)) removeSession(id);
}
