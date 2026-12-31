"use client";

import { useCallback, useEffect, useState } from "react";
import NumberPicker from "./numberPicker";
import AddToCalendar from "./addToCalendar";
import Button from "@/components/button";
import Calendar from "react-calendar";
import { reserveApi } from "@/services/reserveApi";
import { rememberReserve } from "@/reserves/deviceReserves";
import { reserveDateKey } from "@/reserves/publicReserve";
import DeviceReservesPanel from "@/components/reserves/deviceReservesPanel";
import { GeneralConfigsType, ReserveType } from "@/types";
import {
  daysArray,
  longMonths,
  patternGeneralConfigs,
} from "@/utils/patternValues";
import {
  LuBadgeInfo,
  LuCalendar,
  LuCircleAlert,
  LuClock,
  LuMessageCircleWarning,
  LuPartyPopper,
  LuUsers,
} from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import Input from "@/components/input";
import { useAlert } from "@/contexts/alertProvider";
import CelebrationConfetti from "./celebrationConfetti";
import ReserveTicket from "./reserveTicket";
import { clientEditFields } from "@/reserves/clientEdit";
import { loadGeneralConfigs } from "@/services/publicData";
import { whatsappUrl } from "@/utils/generalSettings";
import LoaderFullscreen from "@/components/loaderFullscreen";
import Loader from "@/components/loader";
import ThemeLogoAccessory from "@/components/siteTheme/ThemeLogoAccessory";
import OpenNowBadge from "@/components/openNowBadge";
import { usePubInfo, useSiteLogo } from "@/contexts/siteConfigProvider";
import { SITE_LOGOS } from "@/utils/siteLogo";
import { openDateFor } from "@/utils/closedDays";

type ValuePiece = Date | null;
type Value = ValuePiece | [ValuePiece, ValuePiece];

const STAR = (
  <svg
    width="7"
    height="7"
    viewBox="0 0 10 10"
    className="text-primary-gold/50 shrink-0"
  >
    <polygon
      points="5,0 6.5,3.5 10,3.5 7.5,5.5 8.5,9 5,7 1.5,9 2.5,5.5 0,3.5 3.5,3.5"
      fill="currentColor"
    />
  </svg>
);

export default function Reserve() {
  const pub = usePubInfo();
  const logo = useSiteLogo();
  const [page, setPage] = useState(1);
  // "Voltar" do celular: volta um passo da reserva (na confirmação, sai da página)
  useBackToClose(page >= 2 && page <= 4, () => backToPeople(), { esc: false });
  useBackToClose(page >= 3 && page <= 4, () => setPage(2), { esc: false });
  useBackToClose(page === 4, () => setPage(3), { esc: false });
  const [adults, setAdults] = useState(2);
  // Distinção adultos/crianças removida da reserva — agora é só "pessoas".
  // Mantido comentado (em vez de removido) e substituído por uma constante
  // porque o campo "childs" continua existindo no banco (não alterado).
  // const [childs, setChilds] = useState(0);
  const childs = 0;
  const [date, setDate] = useState<Value>();
  // Pessoas confirmadas por dia ("AAAA-MM-DD"): só o número, sem dados de ninguém
  const [occupancy, setOccupancy] = useState<Record<string, number>>({});
  const [pageLoading, setPageLoading] = useState(true);
  const [componentLoading, setcomponentLoading] = useState(false);
  const [localGeneralConfigs, setLocalGeneralConfigs] =
    useState<GeneralConfigsType>(patternGeneralConfigs);
  // Sem as configurações, o calendário não sabe quais dias abrir: a página
  // espera por elas e, se não vierem, mostra um aviso com "Tentar de novo".
  const [configStatus, setConfigStatus] = useState<"carregando" | "pronto" | "falhou">("carregando");
  /** Volta da data para as pessoas (a data escolhida sai). */
  function backToPeople() {
    setPage(1);
    setDate(undefined);
    setReserve((r) => ({ ...r, time: "", bookingDate: { day: "", month: "", year: "" } }));
  }

  const [reserve, setReserve] = useState<ReserveType>({
    name: "",
    code: "",
    bookingDate: { day: "", month: "", year: "" },
    time: "",
    phone: "",
    email: "",
    observation: "",
    adults: 2,
    childs: 0,
    status: "confirmed",
    table: "",
  });

  useEffect(() => {
    reserveApi
      .newCode()
      .then((res) => res.ok && setReserve((prev) => ({ ...prev, code: res.data.code })))
      // Se falhar (rede), o código é gerado de novo na hora de confirmar.
      .catch((error) => console.error(error));
  }, []);

  const { addAlert } = useAlert();

  useEffect(() => {
    if (date instanceof Date) {
      setReserve((prev) => ({
        ...prev,
        childs,
        adults,
        bookingDate: {
          day: date
            .getDate()
            .toLocaleString("pt-BR", { minimumIntegerDigits: 2 }),
          month: (date.getMonth() + 1).toLocaleString("pt-BR", {
            minimumIntegerDigits: 2,
          }),
          year: date.getFullYear().toString(),
        },
      }));
    } else {
      const firstDate = date;
      if (firstDate instanceof Date) {
        setReserve((prev) => ({
          ...prev,
          bookingDate: {
            day: firstDate
              .getDate()
              .toLocaleString("pt-BR", { minimumIntegerDigits: 2 }),
            month: (firstDate.getMonth() + 1).toLocaleString("pt-BR", {
              minimumIntegerDigits: 2,
            }),
            year: firstDate.getFullYear().toString(),
          },
        }));
      }
    }
  }, [date, childs, adults]);

  useEffect(() => {
    async function fetchReserves() {
      setPageLoading(true);
      try {
        const res = await reserveApi.occupancy();
        if (res.ok) setOccupancy(res.data.days);
        else console.error("Lotação dos dias:", res.message);
      } catch (error) {
        console.error(error);
      } finally {
        setPageLoading(false);
      }
    }
    fetchReserves();
  }, []);

  // Pelo servidor primeiro: em alguns celulares (iPhone, navegador do
  // Instagram) a leitura direta do banco trava sem nunca responder.
  const fetchGeneralConfigs = useCallback(async () => {
    setConfigStatus("carregando");
    const generalConfigs = await loadGeneralConfigs();
    if (generalConfigs) {
      setLocalGeneralConfigs(generalConfigs);
      setConfigStatus("pronto");
    } else {
      setConfigStatus("falhou");
    }
  }, []);

  useEffect(() => {
    fetchGeneralConfigs();
  }, [fetchGeneralConfigs]);

  /** Pessoas com reserva confirmada no dia (a conta é feita no servidor). */
  function getTotalPeopleOnDate(date: Date): number {
    const key = reserveDateKey({ day: date.getDate(), month: date.getMonth() + 1, year: date.getFullYear() });
    return key ? occupancy[key] ?? 0 : 0;
  }

  /**
   * Dia fechado para reservas: dia da semana sem reserva (a não ser que a data
   * tenha sido aberta à parte), passado, além do prazo ou hoje depois do horário limite.
   */
  function isOutsideBookingWindow(date: Date): boolean {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const maxDate = new Date(today);
    maxDate.setMonth(
      maxDate.getMonth() + localGeneralConfigs.maxMonthsInAdvance,
    );
    if (localGeneralConfigs.disabledDays.includes(date.getDay()) && !getOpenDate(date)) return true;
    const now = new Date();
    if (
      date.getTime() === today.getTime() &&
      now.getHours() >= localGeneralConfigs.hoursToCloseReserve
    )
      return true;
    return date < today || date > maxDate;
  }

  function disableDate({ date, view }: { date: Date; view: string }): boolean {
    if (view !== "month") return false;
    if (isOutsideBookingWindow(date)) return true;
    return (
      getTotalPeopleOnDate(date) + adults + childs >
      localGeneralConfigs.maxCapacityInDay
    );
  }

  // Lotação de cada dia no calendário (opção nas configurações de reserva)
  const showOccupancy =
    !!localGeneralConfigs.showDayOccupancy && localGeneralConfigs.maxCapacityInDay > 0;

  function renderOccupancy({ date, view }: { date: Date; view: string }) {
    if (view !== "month" || isOutsideBookingWindow(date) || getBlockedDate(date)) {
      return null;
    }
    const taken = getTotalPeopleOnDate(date);
    const max = localGeneralConfigs.maxCapacityInDay;
    const level = taken >= max ? "rc-occupancy-full" : taken / max >= 0.8 ? "rc-occupancy-high" : "";
    return (
      <span className={`rc-occupancy ${level}`}>
        {taken}/{max}
      </span>
    );
  }

  function getBlockedDate(date: Date) {
    return (localGeneralConfigs.blockedDates ?? []).find((b) => {
      const [y, m, d] = b.date.split("-").map(Number);
      return (
        y === date.getFullYear() &&
        m === date.getMonth() + 1 &&
        d === date.getDate()
      );
    });
  }

  /** Dia aberto extra (Configurações → Geral): as duas opções abrem as reservas de mesa. */
  function getOpenDate(date: Date) {
    const key = reserveDateKey({ day: date.getDate(), month: date.getMonth() + 1, year: date.getFullYear() });
    return key ? openDateFor(localGeneralConfigs.openDates, key) : undefined;
  }

  function getSpecialDate(date: Date) {
    return (localGeneralConfigs.specialDates ?? []).find((s) => {
      const [y, m, d] = s.date.split("-").map(Number);
      return (
        y === date.getFullYear() &&
        m === date.getMonth() + 1 &&
        d === date.getDate()
      );
    });
  }

  function isValidEmail(email: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  function isValidPhone(phone: string) {
    const d = phone.replace(/\D/g, "");
    return d.length >= 8 && d.length <= 15;
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (componentLoading) return;

    if (!reserve.name.trim()) {
      addAlert("Por favor, preencha o nome.");
      return;
    }
    if (!isValidEmail(reserve.email)) {
      addAlert("Por favor, insira um e-mail válido.");
      return;
    }
    if (!isValidPhone(reserve.phone)) {
      addAlert("Por favor, insira um telefone válido.");
      return;
    }

    setcomponentLoading(true);

    // O código é gerado quando a página abre; se aquilo falhou (rede) ou
    // ainda não terminou, tenta de novo aqui. Nunca salvar reserva sem
    // código — sem ele o cliente não tem como cancelar depois.
    let code = reserve.code;
    if (!code) {
      const res = await reserveApi.newCode();
      if (res.ok) {
        code = res.data.code;
        setReserve((prev) => ({ ...prev, code }));
      } else {
        console.error("Código da reserva:", res.message);
        addAlert(
          "Não foi possível gerar o código da sua reserva. Confira sua conexão e tente novamente.",
        );
        setcomponentLoading(false);
        return;
      }
    }
    let reserveToSave = { ...reserve, code };

    try {
      // O servidor grava (e confere o horário limite de hoje, no horário de Brasília)
      const created = await reserveApi.create(reserveToSave);
      if (!created.ok) {
        addAlert(created.message);
        return;
      }
      if (created.data.code !== code) {
        reserveToSave = { ...reserveToSave, code: created.data.code };
        setReserve((prev) => ({ ...prev, code: created.data.code }));
      }

      // Guarda neste navegador (só o id e o dia) para mostrar "Sua reserva" no site
      const savedDate = reserveDateKey(reserveToSave.bookingDate);
      if (savedDate) rememberReserve({ id: created.data.id, date: savedDate });

      const res = await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: reserveToSave.email,
          // Assunto e conteúdo vêm do editor de e-mail (montados na rota)
          props: {
            name: reserveToSave.name,
            code: reserveToSave.code,
            bookingDate: reserveToSave.bookingDate,
            time: reserveToSave.time,
            adults: reserveToSave.adults,
            childs: reserveToSave.childs,
            observation: reserveToSave.observation,
          },
          template: "client",
        }),
      });

      await fetch("/api/send-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          // Destinatários: definidos no servidor (Configurações → E-mails → Avisos de reserva).
          subject: `Nova reserva recebida - Carcassonne Pub`,
          props: {
            name: reserveToSave.name,
            code: reserveToSave.code,
            bookingDate: reserveToSave.bookingDate,
            time: reserveToSave.time,
            adults: reserveToSave.adults,
            childs: reserveToSave.childs,
            email: reserveToSave.email,
            phone: reserveToSave.phone,
            observation: reserveToSave.observation,
          },
          template: "staff",
        }),
      });

      addAlert("Reserva realizada com sucesso.");
      setPage(5);

      const data = await res.json();
      if (!data.success) {
        addAlert(
          "Erro ao enviar os detalhes por email, entre em contato pelo WhatsApp.",
        );
      } else {
        addAlert("Os detalhes da sua reserva foram enviados para o seu e-mail");
      }
    } catch (error) {
      console.error(error);
      addAlert(`Erro ao realizar a reserva.`);
    } finally {
      setcomponentLoading(false);
    }
  }

  const blockedInfo = date instanceof Date ? getBlockedDate(date) : undefined;
  const specialInfo = date instanceof Date ? getSpecialDate(date) : undefined;
  // Dia aberto extra: mensagem só quando foi marcado como evento (senão é um dia normal)
  const openInfo = date instanceof Date ? getOpenDate(date) : undefined;
  const openEvent = openInfo?.highlight ? openInfo : undefined;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&display=swap');
        .font-cinzel { font-family: 'Cinzel', serif; }
        @keyframes shimmer-gold {
          0%   { background-position: -200% center; }
          100% { background-position: 200% center; }
        }
        .text-shimmer-gold {
          background: linear-gradient(135deg, #e6c56b 0%, #f5e09a 40%, #d4af37 70%, #e6c56b 100%);
          background-size: 200% auto;
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
          background-clip: text;
          animation: shimmer-gold 4s linear infinite;
        }
        .hex-bg-reserve {
          background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='56' height='100'%3E%3Cpath d='M28 66L0 50V16L28 0l28 16v34zm0 0l28 16v34l-28 16L0 116V82z' fill='none' stroke='%23e6c56b' stroke-opacity='0.03' stroke-width='1'/%3E%3C/svg%3E");
        }
      `}</style>

      <div className="relative flex flex-col items-center px-4 py-8 gap-6 min-h-screen text-primary-gold">
        {(pageLoading || configStatus === "carregando") && (
          <LoaderFullscreen
            messages={["Carregando Reservas", "Preparando o Ambiente"]}
          />
        )}

        <div className="hex-bg-reserve fixed inset-0 pointer-events-none z-0" />
        <div
          className="fixed top-0 left-1/2 -translate-x-1/2 w-[600px] h-[300px] pointer-events-none z-0"
          style={{
            background:
              "radial-gradient(ellipse at center, rgba(230,197,107,0.06) 0%, transparent 70%)",
          }}
        />

        {/* Header */}
        <div className="relative z-10 flex flex-col items-center gap-3 w-full max-w-[420px] mt-2">
          <div className="flex items-center gap-4">
            <span className="relative isolate shrink-0">
              <img
                className="block rounded-lg w-[60px] sm:w-[72px] shadow-card"
                src={SITE_LOGOS[logo].src}
                alt="Carcassonne Pub"
              />
              <ThemeLogoAccessory />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="font-cinzel text-base sm:text-lg font-semibold text-shimmer-gold tracking-wide">
                Carcassonne Pub
              </span>
              <span className="text-[10px] text-primary-gold/45 italic leading-relaxed uppercase">
                {pub.address}
              </span>
              <OpenNowBadge className="self-start mt-1" />
            </div>
          </div>

          <div className="flex items-center gap-3 w-full">
            <div className="flex-1 h-px bg-gradient-to-r from-transparent to-primary-gold/40" />
            {STAR}
            <span className="font-cinzel text-[9px] tracking-[0.3em] uppercase text-primary-gold/50 whitespace-nowrap">
              Reservas
            </span>
            {STAR}
            <div className="flex-1 h-px bg-gradient-to-l from-transparent to-primary-gold/40" />
          </div>

          {/* Step dots */}
          {page <= 4 && (
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4].map((step) => (
                <div
                  key={step}
                  className={`h-1.5 rounded-full transition-all duration-300 ${
                    step === page
                      ? "w-6 bg-primary-gold"
                      : step < page
                        ? "w-1.5 bg-primary-gold/50"
                        : "w-1.5 bg-primary-gold/20"
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* Page 1 — pessoas */}
        {page === 1 && (
          <div className="relative z-10 w-full max-w-[420px]">
            {/* Reservas já feitas neste aparelho (some quando não tem nenhuma) */}
            <DeviceReservesPanel />
          </div>
        )}

        {configStatus === "falhou" && page <= 2 && (
          <div
            role="alert"
            className="relative z-10 flex flex-col items-center gap-4 w-full max-w-[420px] bg-secondary-black/60 border border-primary-gold/20 rounded-xl p-6 text-center"
          >
            <p className="text-lg font-semibold">Não foi possível carregar o calendário de reservas</p>
            <p className="text-sm text-primary-gold/60">
              A conexão com o site falhou. Tentar de novo costuma resolver; se continuar, a reserva também pode ser feita pelo WhatsApp.
            </p>
            <div className="flex flex-col gap-2 w-full max-w-[260px]">
              <Button onClick={fetchGeneralConfigs}>Tentar de novo</Button>
              <a
                href={whatsappUrl(pub.whatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center rounded-xl border border-primary-gold/30 px-4 py-2.5 text-sm text-primary-gold hover:bg-primary-gold/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold"
              >
                Reservar pelo WhatsApp
              </a>
            </div>
          </div>
        )}

        {page === 1 && configStatus === "pronto" && (
          <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-[420px] bg-secondary-black/60 border border-primary-gold/20 rounded-xl p-6">
            <p className="text-lg sm:text-xl font-semibold text-center">
              Quantidade de pessoas
            </p>

            <div className="flex flex-col items-center gap-2 w-full">
              <span className="text-sm text-primary-gold/70">Pessoas</span>
              <NumberPicker
                currentNumber={adults}
                setCurrentNumber={setAdults}
                initialNumber={1}
                max={localGeneralConfigs.maxCapacityInReserve}
              />
            </div>

            {/* Distinção adultos/crianças removida — reserva agora conta só
                o total de pessoas.
            <div className="flex flex-col items-center gap-2 w-full">
              <span className="text-sm text-primary-gold/70">Crianças</span>
              <NumberPicker
                currentNumber={childs}
                setCurrentNumber={setChilds}
                initialNumber={0}
                max={localGeneralConfigs.maxCapacityInReserve}
              />
            </div>
            */}

            {childs + adults === 1 && (
              <p className="text-invalid-color text-center text-sm">
                O grupo mínimo para reservas é de 2 pessoas.
              </p>
            )}
            {localGeneralConfigs.maxCapacityInReserve !== 0 &&
              childs + adults >= localGeneralConfigs.maxCapacityInReserve && (
                <p className="text-invalid-color text-center text-sm">
                  O grupo máximo para reservas é de{" "}
                  {localGeneralConfigs.maxCapacityInReserve} pessoas.
                </p>
              )}

            <Button disabled={childs + adults === 1} onClick={() => setPage(2)}>
              Continuar
            </Button>

            {/* Quem já reservou: consultar, editar (se ligado) ou cancelar */}
            <nav
              aria-label="Já tem uma reserva"
              className="flex w-full flex-col items-center gap-2 border-t border-primary-gold/10 pt-4"
            >
              <span className="text-[11px] uppercase tracking-[0.2em] text-primary-gold/40">
                Já tem uma reserva?
              </span>
              <div className="flex items-center gap-3 text-sm">
                <a
                  href="/minhas-reservas"
                  className="rounded-md px-2 py-1 font-medium text-primary-gold/75 underline-offset-4 transition-colors hover:text-primary-gold hover:underline"
                >
                  {clientEditFields(localGeneralConfigs).length ? "Consultar / Editar" : "Consultar"}
                </a>
                <span aria-hidden className="h-3.5 w-px bg-primary-gold/20" />
                <a
                  href="/cancelreserve"
                  className="rounded-md px-2 py-1 font-medium text-invalid-color/80 underline-offset-4 transition-colors hover:text-invalid-color hover:underline"
                >
                  Cancelar
                </a>
              </div>
            </nav>
          </div>
        )}

        {/* Page 2 — data e horário */}
        {page === 2 && configStatus === "pronto" && (
          <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-[420px]">
            <div className="w-full bg-secondary-black/60 border border-primary-gold/20 rounded-xl p-4 sm:p-5 flex flex-col items-center gap-4">
              <p className="text-lg sm:text-xl font-semibold text-center">
                Data e Horário
              </p>

              <Calendar
                onChange={setDate}
                value={date}
                className={showOccupancy ? "rc-with-occupancy" : undefined}
                tileContent={showOccupancy ? renderOccupancy : undefined}
                tileDisabled={disableDate}
                tileClassName={({ date, view }) => {
                  if (view !== "month") return null;
                  if (disableDate({ date, view })) return "my-disabled-day";
                  if (getBlockedDate(date)) return "my-blocked-day";
                  // Dia aberto extra só fica verde quando foi marcado como evento
                  if (getSpecialDate(date) || getOpenDate(date)?.highlight) return "my-special-day";
                  return null;
                }}
                showNeighboringMonth={false}
              />

              {reserve.bookingDate.day &&
                reserve.bookingDate.month &&
                reserve.bookingDate.year && (
                  <span className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-sm text-primary-gold/70">
                    <span>
                      {reserve.bookingDate.day}/{reserve.bookingDate.month}/
                      {reserve.bookingDate.year}
                    </span>
                    {showOccupancy && date instanceof Date && !blockedInfo && (
                      <span className="text-xs text-primary-gold/50">
                        · {getTotalPeopleOnDate(date)} de{" "}
                        {localGeneralConfigs.maxCapacityInDay} lugares reservados
                      </span>
                    )}
                  </span>
                )}

              {blockedInfo && (
                <div className="w-full flex items-start gap-2.5 bg-invalid-color/10 border border-invalid-color/40 rounded-lg px-4 py-3 text-sm text-invalid-color">
                  <LuCircleAlert size={18} className="shrink-0 mt-0.5" />
                  <span className="font-medium">
                    {blockedInfo.reason?.trim()
                      ? blockedInfo.reason
                      : "O Carcassonne Pub não estará aberto nesse dia."}
                  </span>
                </div>
              )}

              {!blockedInfo && specialInfo && (
                <div className="w-full flex items-start gap-2.5 bg-green-500/10 border border-green-500/40 rounded-lg px-4 py-3 text-sm text-green-400">
                  <LuPartyPopper size={18} className="shrink-0 mt-0.5" />
                  <span className="font-medium">
                    {specialInfo.description?.trim()
                      ? specialInfo.description
                      : "Dia especial no Carcassonne Pub!"}
                  </span>
                </div>
              )}

              {!blockedInfo && !specialInfo && openEvent && (
                <div className="w-full flex items-start gap-2.5 bg-green-500/10 border border-green-500/40 rounded-lg px-4 py-3 text-sm text-green-400">
                  <LuPartyPopper size={18} className="shrink-0 mt-0.5" />
                  <span className="font-medium">
                    {openEvent.reason?.trim()
                      ? openEvent.reason
                      : "Aberto excepcionalmente nesse dia."}
                  </span>
                </div>
              )}

              {/* Time pills */}
              {!blockedInfo && (
                <div className="flex gap-2 flex-wrap justify-center">
                  {localGeneralConfigs.enabledTimes.map((time, index) => (
                    <div
                      key={index}
                      onClick={() => setReserve({ ...reserve, time })}
                      className={`py-2 px-5 rounded-lg border text-sm cursor-pointer transition-all duration-200 ${
                        time === reserve.time
                          ? "border-primary-gold bg-primary-gold/10 text-primary-gold"
                          : "border-primary-gold/20 bg-primary-black/40 text-primary-gold/70 hover:border-primary-gold/50"
                      }`}
                    >
                      {time}
                    </div>
                  ))}
                </div>
              )}

              {/* minWidth 0: em celulares bem estreitos os dois botões dividem o
                  espaço em vez de passar da borda do card */}
              <div className="flex gap-2 w-full max-w-[260px]">
                <Button
                  style={{ minWidth: 0 }}
                  onClick={backToPeople}
                >
                  Voltar
                </Button>
                <Button
                  disabled={
                    !!blockedInfo ||
                    !reserve.time ||
                    !(
                      reserve.bookingDate.day &&
                      reserve.bookingDate.month &&
                      reserve.bookingDate.year
                    )
                  }
                  style={{ minWidth: 0 }}
                  onClick={() => setPage(3)}
                >
                  Continuar
                </Button>
              </div>
            </div>

            {/* Info box */}
            <div className="w-full bg-primary-black/40 border border-primary-gold/15 rounded-xl p-4 flex flex-col gap-2">
              <span className="flex items-center gap-2 text-xs font-semibold text-primary-gold/80">
                <LuMessageCircleWarning size={15} className="min-w-[15px]" />
                Datas indisponíveis se enquadram em:
              </span>
              <div className="flex flex-col text-xs text-primary-gold/60 gap-1 mt-1">
                <span>
                  • É{" "}
                  {localGeneralConfigs.disabledDays
                    .map((d) => daysArray[d])
                    .join(" ou ")}
                </span>
                <span>
                  • Limite de {localGeneralConfigs.maxCapacityInDay} pessoas no
                  dia atingido
                </span>
                <span>
                  • Passou do horário limite (
                  {localGeneralConfigs.hoursToCloseReserve}h) para hoje
                </span>
                <span>
                  • Além de {localGeneralConfigs.maxMonthsInAdvance}{" "}
                  {localGeneralConfigs.maxMonthsInAdvance === 1
                    ? "mês"
                    : "meses"}{" "}
                  de antecedência
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Page 3 — revisão */}
        {page === 3 && (
          <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-[420px] bg-secondary-black/60 border border-primary-gold/20 rounded-xl p-6">
            <p className="text-lg sm:text-xl font-semibold text-center">
              Revise sua reserva
            </p>

            <div className="w-full flex flex-col gap-3 border border-primary-gold/20 rounded-xl p-4 bg-primary-black/30">
              <span className="flex items-center gap-3 text-sm">
                <LuCalendar
                  size={18}
                  className="min-w-[18px] text-primary-gold/60 shrink-0"
                />
                {reserve.bookingDate.day} de{" "}
                {longMonths[reserve.bookingDate.month]} de{" "}
                {reserve.bookingDate.year}
              </span>
              <span className="flex items-center gap-3 text-sm">
                <LuClock
                  size={18}
                  className="min-w-[18px] text-primary-gold/60 shrink-0"
                />
                {reserve.time}h
              </span>
              <span className="flex items-center gap-3 text-sm">
                <LuUsers
                  size={18}
                  className="min-w-[18px] text-primary-gold/60 shrink-0"
                />
                {reserve.adults + reserve.childs} pessoas
              </span>
              <div className="h-px w-full bg-primary-gold/10" />
              <div className="flex gap-3">
                <LuBadgeInfo
                  size={18}
                  className="min-w-[18px] text-primary-gold/60 shrink-0 mt-0.5"
                />
                <div className="flex flex-col gap-2 text-xs text-primary-gold/70">
                  <span>
                    <strong className="text-primary-gold/90">
                      Tolerância de 15 min de atraso
                    </strong>{" "}
                    — após esse horário não podemos garantir a disponibilidade
                    da mesa.
                  </span>
                  <span>
                    <strong className="text-primary-gold/90">
                      Valor da entrada:
                    </strong>{" "}
                    R$ 20 por pessoa às quartas-feiras e R$ 25 nos demais dias.
                  </span>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button onClick={() => setPage(2)}>Voltar</Button>
              <Button disabled={!reserve.time} onClick={() => setPage(4)}>
                Continuar
              </Button>
            </div>
          </div>
        )}

        {/* Page 4 — dados pessoais */}
        {page === 4 && (
          <div className="relative z-10 flex flex-col items-center gap-5 w-full max-w-[420px] bg-secondary-black/60 border border-primary-gold/20 rounded-xl p-6">
            <p className="text-lg sm:text-xl font-semibold text-center">
              Seus dados
            </p>

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-5 w-full"
            >
              <Input
                label="Reservar em nome de:"
                placeholder="Reservar em nome de:"
                value={reserve.name}
                setValue={(e) =>
                  setReserve({ ...reserve, name: e.target.value })
                }
              />
              <Input
                label="Email"
                placeholder="Email"
                value={reserve.email}
                setValue={(e) =>
                  setReserve({ ...reserve, email: e.target.value })
                }
              />
              <Input
                label="Telefone"
                placeholder="Telefone"
                value={reserve.phone}
                setValue={(e) =>
                  setReserve({ ...reserve, phone: e.target.value })
                }
              />
              <Input
                label="Observação"
                placeholder="Observação (opcional)"
                value={reserve.observation || ""}
                setValue={(e) =>
                  setReserve({ ...reserve, observation: e.target.value })
                }
                multiline
                rows={2}
              />
              <div className="flex gap-2">
                <Button onClick={() => setPage(3)}>Voltar</Button>
                <Button
                  type="submit"
                  disabled={
                    !reserve.name.trim() ||
                    !reserve.email.trim() ||
                    !reserve.phone.trim() ||
                    componentLoading
                  }
                >
                  {componentLoading ? <Loader /> : "Finalizar"}
                </Button>
              </div>
            </form>
          </div>
        )}

        {/* Page 5 — sucesso: ingresso minimalista (reserveTicket.tsx) */}
        {page === 5 && (
          <div className="z-10 flex flex-col items-center gap-5 text-primary-gold max-w-[400px] w-full">
            <CelebrationConfetti />

            <ReserveTicket
              code={reserve.code}
              bookingDate={reserve.bookingDate}
              time={reserve.time}
              adults={reserve.adults}
              childs={reserve.childs}
              name={reserve.name}
              onCopied={() => addAlert("Código copiado!")}
            />

            <div className="flex w-full flex-col items-center gap-4 text-center">
              <div className="flex flex-col items-center gap-1">
                <p className="text-xs text-primary-gold/55">
                  Os detalhes foram enviados para o e-mail informado.
                </p>
                <p className="text-[11px] leading-relaxed text-primary-gold/40 max-w-[300px]">
                  Não chegou? Olhe no Spam, no Lixo eletrônico ou em Promoções. A reserva também aparece em{" "}
                  <a href="/minhas-reservas" className="underline underline-offset-2 hover:text-primary-gold">
                    Consultar reserva
                  </a>
                  .
                </p>
              </div>

              <AddToCalendar
                code={reserve.code}
                bookingDate={reserve.bookingDate}
                time={reserve.time}
                people={(reserve.adults || 0) + (reserve.childs || 0)}
                address={pub.address}
                closeTime={(() => {
                  const d = new Date(Number(reserve.bookingDate.year), Number(reserve.bookingDate.month) - 1, Number(reserve.bookingDate.day));
                  // Dia aberto extra com horário próprio vale mais que o do dia da semana
                  return getOpenDate(d)?.hours?.close ?? pub.hours?.[d.getDay()]?.close;
                })()}
              />
            </div>
          </div>
        )}
      </div>
    </>
  );
}
