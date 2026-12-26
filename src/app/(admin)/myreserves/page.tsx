"use client";

import PageHelp from "../pageHelp";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Calendar } from "@heroui/react";
import { today, getLocalTimeZone, CalendarDate } from "@internationalized/date";
import ReserveRepository from "@/services/repositories/ReserveRepository";
import {
  DayNoteType,
  FreelancerBookingStatus,
  FreelancerBookingType,
  FreelancerType,
  GeneralConfigsType,
  ReserveType,
} from "@/types";
import {
  LuBookCheck,
  LuBookX,
  LuCalendar,
  LuCalendarCheck,
  LuCalendarCog,
  LuCalendarDays,
  LuCalendarPlus,
  LuCalendarSearch,
  LuCalendarX,
  LuChevronDown,
  LuChevronUp,
  LuDollarSign,
  LuLink,
  LuMap,
  LuNotebookText,
  LuPencil,
  LuPrinter,
  LuSearch,
  LuSettings,
  LuSquare,
  LuSquareCheck,
  LuSquareCheckBig,
  LuTrash,
  LuUser,
  LuUserRoundCheck,
  LuUsers,
  LuX,
} from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import Checkbox from "@/components/checkbox";
import { useAlert } from "@/contexts/alertProvider";
import LoaderFullscreen from "@/components/loaderFullscreen";
import {
  normalizeReserveCode,
  openEmail,
} from "@/utils/utilFunctions";
import { fillReserveWhatsapp, reserveWhatsappUrl } from "@/utils/reserveWhatsapp";
import Input from "@/components/input";
import Modal from "@/components/modal";
import ReserveSettings from "../carcassonne/reserve-settings";
import ReserveAdminForms from "@/components/reserveAdminForms";
import dynamic from "next/dynamic";

// Atalho do mapa (carrega só quando abre)
const QuickMap = dynamic(() => import("../mapa/quickMap"), { ssr: false });
import FreelancerBookingRepository from "@/services/repositories/FreelancerBookingRepository";
import FreelancerRepository from "@/services/repositories/FreelancerRepository";
import DayNoteRepository from "@/services/repositories/DayNoteRepository";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import PrintModal from "./printModal";
import CancelReserveDialog from "./cancelReserveDialog";
import { adminApi } from "@/services/rentalApi";
import ReserveMonthCalendar from "./reserveMonthCalendar";
import { dayKey, nextBusyDay, summarizeByDay } from "@/utils/reserveMonth";
import { reserveDateKey } from "@/reserves/publicReserve";

const WEEKDAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dayLabel = (year: number, month: number, day: number) =>
  `${WEEKDAY_SHORT[new Date(year, month - 1, day).getDay()]}, ${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}`;
import { FiX } from "react-icons/fi";
import { useSiteTheme } from "@/components/siteTheme/siteThemeContext";
import { usePermissions } from "@/permissions/PermissionsProvider";

const FREELA_STATUS_ORDER: FreelancerBookingStatus[] = ["confirmed", "standby"];

const FREELA_STATUS_META: Record<
  FreelancerBookingStatus,
  { label: string; icon: React.ReactNode; className: string }
> = {
  confirmed: {
    label: "Confirmado",
    icon: <LuSquareCheckBig size={14} />,
    className: "border-green-700/50 text-green-700",
  },
  standby: {
    label: "Sobreaviso",
    icon: <LuSquareCheck size={14} />,
    className: "border-yellow-600/50 text-yellow-600",
  },
};

// Borda e fundo dos cards de reserva. Com um tema ativo (Configurações →
// Temas) o fundo fica mais opaco, para as decorações animadas por trás não
// atrapalharem a leitura.
function reserveCardTone(
  reserve: { status: ReserveType["status"]; isArrived?: boolean },
  themed: boolean,
) {
  if (reserve.status === "canceled") {
    return themed
      ? "border-invalid-color/25 bg-[color-mix(in_srgb,var(--color-invalid-color)_8%,var(--color-secondary-black)_74%)]"
      : "border-invalid-color/20 bg-invalid-color/5";
  }
  if (reserve.isArrived) {
    return themed
      ? "border-green-700/40 bg-[color-mix(in_srgb,var(--color-green-700)_8%,var(--color-secondary-black)_74%)]"
      : "border-green-700/40 bg-green-700/5";
  }
  return themed
    ? "border-primary-gold/15 bg-secondary-black/80"
    : "border-primary-gold/15 bg-secondary-black/40";
}

export type PrintProps = {
  printTime: boolean;
  printIncludeChecks: boolean;
  printIncludeObservation: boolean;
  printPosition: "top" | "center";
  printWaterMark: boolean;
  printWaterMarkOpacity: number;
  printFontSize: "small" | "medium" | "large";
  printSeparateByAge: boolean;
};

const TODAY = today(getLocalTimeZone());
/** Por quanto tempo uma reserva que chegou com a página aberta fica destacada. */
const FRESH_MS = 3 * 60 * 1000;

export default function Rerserve() {
  const themed = useSiteTheme() !== "default";
  const [date, setDate] = useState(TODAY);
  const [quickMapOpen, setQuickMapOpen] = useState(false);
  // O que o perfil de permissão libera nesta página
  const { can } = usePermissions();
  // Configurações de reserva (o mesmo painel de Configurações → Reservas).
  const [settingsOpen, setSettingsOpen] = useState(false);
  useEffect(() => {
    // Vindo do aviso "Também disponível em Reservas" (?config=1): já abre o painel.
    const params = new URLSearchParams(window.location.search);
    if (params.get("config") !== "1") return;
    setSettingsOpen(true);
    params.delete("config");
    const rest = params.toString();
    window.history.replaceState(
      null,
      "",
      window.location.pathname + (rest ? `?${rest}` : ""),
    );
  }, []);
  const [fullCalendarDate, setFullCalendarDate] = useState(
    today(getLocalTimeZone()),
  );
  const [reserves, setReserves] = useState<ReserveType[]>([]);
  // Reservas que chegaram com a página aberta: ficam destacadas por um tempo.
  const [freshIds, setFreshIds] = useState<Set<string>>(() => new Set());
  const [freelancers, setFrelancers] = useState<FreelancerBookingType[]>([]);
  const [allReserves, setAllReserves] = useState<ReserveType[]>([]);
  const [allFreelancers, setAllFreelancers] = useState<FreelancerBookingType[]>(
    [],
  );

  const [loading, setLoading] = useState(false);
  const [expandedCalendarModal, setExpandedCalendarModal] = useState(false);
  const [calendarFormsModal, setCalendarFormsModal] = useState(false);
  const [currentFormsType, setCurrentFormsType] = useState<"edit" | "add" | "">(
    "",
  );
  const [currentReserve, setCurrentReserve] = useState<ReserveType>();
  const [printModal, setPrintModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [deleteConfirmModal, setDeleteConfirmModal] = useState<{
    title: string;
    description: string;
    onConfirm: () => void;
  } | null>(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState("");
  const [cancelTarget, setCancelTarget] = useState<ReserveType | null>(null);
  const [simpleConfirmModal, setSimpleConfirmModal] = useState<{
    message: string;
    onConfirm: () => void;
  } | null>(null);

  const [printConfigs, setPrintConfigs] = useState<PrintProps>({
    printTime: false,
    printIncludeChecks: false,
    printIncludeObservation: false,
    printPosition: "top",
    printWaterMark: true,
    printWaterMarkOpacity: 0.1,
    printFontSize: "small",
    printSeparateByAge: false,
  });

  const [personCheckModeEnabled, setPersonCheckModeEnabled] = useState(false);
  const [expandedPersonChecks, setExpandedPersonChecks] = useState<
    Record<string, boolean>
  >({});
  const [freelancerProfiles, setFreelancerProfiles] = useState<
    (FreelancerType & { id: string })[]
  >([]);
  const [dayNotes, setDayNotes] = useState<(DayNoteType & { id: string })[]>(
    [],
  );
  const [noteDraft, setNoteDraft] = useState("");
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [savingNote, setSavingNote] = useState(false);

  // Lotação, dias fechados e datas especiais (calendário expandido)
  const [calendarConfigs, setCalendarConfigs] = useState<GeneralConfigsType | null>(null);
  const onCalendarMonth = useCallback(
    (year: number, month: number) => setFullCalendarDate(new CalendarDate(year, month, 1)),
    [],
  );
  const { addAlert } = useAlert();
  const router = useRouter();

  // Mensagem de confirmação no WhatsApp (Configurações → Reservas). Ao vivo:
  // mudar na engrenagem desta página já vale no próximo toque no telefone.
  const [whatsappConfig, setWhatsappConfig] = useState<{ enabled: boolean; message: string }>({
    enabled: false,
    message: "",
  });
  useEffect(
    () =>
      GeneralConfigsRepository.subscribe((c) =>
        setWhatsappConfig({ enabled: !!c?.reserveWhatsappEnabled, message: c?.reserveWhatsappMessage ?? "" }),
      ),
    [],
  );
  const withWhatsappMessage = (reserve: ReserveType) => whatsappConfig.enabled && reserve.status !== "canceled";
  const openReserveWhatsApp = (reserve: ReserveType) => {
    const text = withWhatsappMessage(reserve) ? fillReserveWhatsapp(whatsappConfig.message, reserve) : undefined;
    window.open(reserveWhatsappUrl(reserve.phone, text), "_blank", "noopener");
  };
  const whatsappTitle = (reserve: ReserveType) =>
    withWhatsappMessage(reserve) ? "Abrir o WhatsApp com a mensagem de confirmação" : "Abrir o WhatsApp";

  useEffect(() => {
    if (typeof window === "undefined") return; // garante que roda só no client

    const params = new URLSearchParams(window.location.search);
    const createreserve = params.get("createreserve");

    if (createreserve === "true") {
      setCalendarFormsModal(true);
      setCurrentFormsType("add");
    }
  }, []);

  // O "check por pessoa" é uma preferência geral do admin (não por dia), salva
  // no documento único de configurações gerais.
  useEffect(() => {
    async function getPersonCheckPreference() {
      try {
        const generalConfigs = await GeneralConfigsRepository.get();
        setCalendarConfigs(generalConfigs ?? null);
        setPersonCheckModeEnabled(
          generalConfigs?.isPersonCheckEnabled ?? false,
        );
      } catch (error) {
        console.error(
          "Erro ao carregar preferência de check por pessoa:",
          error,
        );
      }
    }

    getPersonCheckPreference();
  }, []);

  // Reservas do dia, ao vivo: reserva nova pelo site, check-in ou mesa
  // marcados em outro aparelho aparecem sem recarregar. Só o dia é lido.
  useEffect(() => {
    setLoading(true);
    const day = dayKey(date.year, date.month, date.day);
    const unsubscribe = ReserveRepository.subscribeByDate(
      new Date(date.year, date.month - 1, date.day),
      (dayReserves, addedIds) => {
        setReserves(dayReserves);
        setLoading(false);
        // A busca e o calendário do mês usam a lista geral: o dia fica em dia nela também.
        setAllReserves((prev) => [...prev.filter((r) => reserveDateKey(r.bookingDate) !== day), ...dayReserves]);
        if (addedIds.length === 0) return;
        const added = dayReserves.filter((r) => addedIds.includes(r.id));
        for (const r of added) {
          addAlert(`Nova reserva: ${r.name} · ${r.time} · ${r.adults + r.childs} ${r.adults + r.childs === 1 ? "pessoa" : "pessoas"}`);
        }
        setFreshIds((prev) => {
          const next = new Set(prev);
          addedIds.forEach((id) => next.add(id));
          return next;
        });
        setTimeout(
          () =>
            setFreshIds((prev) => {
              const next = new Set(prev);
              addedIds.forEach((id) => next.delete(id));
              return next;
            }),
          FRESH_MS,
        );
      },
      (error) => {
        setLoading(false);
        addAlert("Erro ao carregar as reservas desse dia.");
        console.error(error);
      },
    );
    return unsubscribe;
    // A escuta troca só quando o dia muda.
  }, [date]);

  useEffect(() => {
    async function getFrelancers() {
      setLoading(true);
      try {
        const dataBusca = new Date(date.year, date.month - 1, date.day); // mês é 0-indexado (7 = agosto)
        const fetchedFreelancers =
          await FreelancerBookingRepository.getByDate(dataBusca);
        setFrelancers(fetchedFreelancers);
      } catch (error) {
        addAlert("Erro ao carregar os freelancers desse dia.");
        console.error(error);
      } finally {
        setLoading(false);
      }
    }

    async function getDayNotes() {
      try {
        const dataBusca = new Date(date.year, date.month - 1, date.day);
        const notes = await DayNoteRepository.getByDate(dataBusca);
        setDayNotes(notes);
      } catch (error) {
        console.error("Erro ao carregar anotações do dia:", error);
      }
      // Anotação sendo escrita/editada não deve vazar entre dias diferentes.
      setNoteDraft("");
      setEditingNoteId(null);
    }

    getFrelancers();
    getDayNotes();
  }, [date, calendarFormsModal]);

  useEffect(() => {
    async function getAllReserves() {
      try {
        const allReserves = await ReserveRepository.getAll();
        setAllReserves(allReserves);
      } catch (error) {
        addAlert("Erro ao carregar as reservas.");
        console.error(error);
      }
    }

    async function getAllFreelancers() {
      try {
        const allFreelasFecthed = await FreelancerBookingRepository.getAll();
        setAllFreelancers(allFreelasFecthed);
      } catch (error) {
        addAlert("Erro ao carregar as freelancers.");
        console.error(error);
      }
    }

    async function getFreelancerProfiles() {
      try {
        const profiles = await FreelancerRepository.getAll();
        setFreelancerProfiles(profiles);
      } catch (error) {
        console.error("Erro ao carregar os perfis de freelancers:", error);
      }
    }

    getAllFreelancers();
    getAllReserves();
    getFreelancerProfiles();
  }, [expandedCalendarModal]);

  async function changeReserveStatus(
    id: string | undefined,
    newStatus: "confirmed" | "canceled",
    reserve: ReserveType,
    /** Ao cancelar: motivo (opcional) e se o cliente é avisado por e-mail. */
    cancel: { reason?: string; notify?: boolean } = {},
  ) {
    try {
      if (id) {
        const statusChanges = {
          status: newStatus,
          ...(newStatus === "canceled" && {
            canceledAt: new Date().toISOString(),
            canceledBy: "admin" as const,
            ...(cancel.reason ? { canceledReason: cancel.reason.slice(0, 500) } : {}),
          }),
        };
        const ok = await ReserveRepository.update(id, statusChanges);

        // ReserveRepository.update captura o erro internamente e retorna
        // false em vez de lançar — sem checar isso aqui, uma escrita que
        // falhou era exibida como sucesso e a tela ficava com o status
        // "trocado" só localmente, sem refletir o banco de verdade.
        if (!ok) {
          addAlert("Erro ao alterar o status da reserva. Tente novamente.");
          return;
        }

        const reserveWithNewStatus = { ...reserve, ...statusChanges };
        const reservesUpdated = reserves.map((r) =>
          r.id === id ? reserveWithNewStatus : r,
        );
        setReserves(reservesUpdated);

        if (newStatus === "canceled" && cancel.notify) {
          // E-mail "Reserva cancelada" (Configurações → E-mails); o servidor
          // confere de novo se pode enviar e nunca manda dois do mesmo cancelamento.
          const r = await adminApi.reserveCanceledEmail(id);
          addAlert(
            !r.ok
              ? `Reserva #${reserve.code} cancelada, mas o e-mail ao cliente não saiu: ${r.message}`
              : r.data.sent
                ? `Reserva #${reserve.code} cancelada. O cliente foi avisado por e-mail.`
                : `Reserva #${reserve.code} cancelada (sem e-mail ao cliente).`,
          );
        } else {
          addAlert(`Status da reserva #${reserve.code} alterada com sucesso.`);
        }
      } else {
        addAlert("Erro ao buscar ID da reserva");
      }
    } catch (error) {
      addAlert("Erro ao alterar o status da reserva");
      console.error(error);
    }
  }

  function openDeleteConfirm(
    title: string,
    description: string,
    onConfirm: () => void,
  ) {
    setDeleteConfirmInput("");
    setDeleteConfirmModal({ title, description, onConfirm });
  }

  async function deleteTodayReserves() {
    openDeleteConfirm(
      `Excluir reservas de ${date.day < 10 ? `0${date.day}` : date.day}/${date.month < 10 ? `0${date.month}` : date.month}`,
      `Isso irá remover permanentemente ${reserves.length} reserva${reserves.length !== 1 ? "s" : ""} do dia. Esta ação não pode ser desfeita.`,
      async () => {
        setLoading(true);
        try {
          await Promise.all(
            reserves
              .filter((r) => r.id)
              .map((r) => ReserveRepository.delete(r.id!)),
          );
          setReserves([]);
          addAlert("Reservas do dia foram deletadas com sucesso.");
        } catch (error) {
          addAlert(`Erro ao deletar reservas do dia.`);
          console.error(error);
        } finally {
          setLoading(false);
        }
      },
    );
  }

  async function deleteThisMonthReserves(year: number, month: number) {
    const monthNames = [
      "Janeiro",
      "Fevereiro",
      "Março",
      "Abril",
      "Maio",
      "Junho",
      "Julho",
      "Agosto",
      "Setembro",
      "Outubro",
      "Novembro",
      "Dezembro",
    ];
    openDeleteConfirm(
      `Excluir todas as reservas de ${monthNames[month - 1]} ${year}`,
      `Isso irá remover permanentemente todas as reservas do mês inteiro. Esta ação não pode ser desfeita.`,
      async () => {
        setLoading(true);
        try {
          await ReserveRepository.deleteByMonth(year, month);
          const updated = await ReserveRepository.getAll();
          setAllReserves(updated);
          addAlert("Reservas do mês foram deletadas com sucesso.");
        } catch (error) {
          addAlert(`Erro ao deletar reservas do mês.`);
          console.error(error);
        } finally {
          setLoading(false);
        }
      },
    );
  }

  async function deleteReserve(id: string) {
    setSimpleConfirmModal({
      message: "Tem certeza que deseja deletar essa reserva?",
      onConfirm: async () => {
        setLoading(true);
        try {
          await ReserveRepository.delete(id);
          const dataBusca = new Date(date.year, date.month - 1, date.day);
          const fetchedReserves = await ReserveRepository.getByDate(dataBusca);
          setReserves(fetchedReserves);
          addAlert("Reserva deletada com sucesso.");
        } catch (error) {
          addAlert("Erro ao deletar reserva.");
          console.error(error);
        } finally {
          setLoading(false);
        }
      },
    });
  }

  // Dia vazio: atalho para o próximo dia com reservas
  const nextDayWithReserves = useMemo(
    () => nextBusyDay(summarizeByDay(allReserves, []), dayKey(date.year, date.month, date.day)),
    [allReserves, date],
  );

  const groupedReservesByTime = reserves.reduce(
    (groups, reserve) => {
      const time = reserve.time;

      if (!groups[time]) {
        groups[time] = [];
      }

      groups[time].push(reserve);

      return groups;
    },
    {} as Record<string, ReserveType[]>,
  );

  const confirmedPeople = reserves
    .filter((reserve) => reserve.status !== "canceled")
    .reduce((total, reserve) => total + reserve.adults + reserve.childs, 0);
  const confirmedReserves = reserves.filter(
    (reserve) => reserve.status === "confirmed",
  ).length;
  const canceledReserves = reserves.filter(
    (reserve) => reserve.status === "canceled",
  ).length;
  const activeFreelancers = freelancers.length;

  const isSearching = searchQuery.trim().length > 0;
  const searchResults = isSearching
    ? [...allReserves]
        .filter((r) => {
          const q = searchQuery.toLowerCase();
          const qCode = normalizeReserveCode(searchQuery);
          // Telefone: só os números, com qualquer máscara dos dois lados
          // ("61999" acha "(61) 99968-4186"; o 55 na frente não atrapalha).
          const qDigits = searchQuery.replace(/\D/g, "");
          const phone = (r.phone ?? "").replace(/\D/g, "");
          return (
            r.name?.toLowerCase().includes(q) ||
            r.phone?.includes(q) ||
            (qDigits.length >= 3 && (phone.includes(qDigits) || (qDigits.startsWith("55") && phone.includes(qDigits.slice(2))))) ||
            r.email?.toLowerCase().includes(q) ||
            (qCode !== "" && normalizeReserveCode(r.code ?? "").includes(qCode))
          );
        })
        .sort((a, b) => {
          const dA = new Date(
            Number(a.bookingDate.year),
            Number(a.bookingDate.month) - 1,
            Number(a.bookingDate.day),
          );
          const dB = new Date(
            Number(b.bookingDate.year),
            Number(b.bookingDate.month) - 1,
            Number(b.bookingDate.day),
          );
          return dB.getTime() - dA.getTime();
        })
    : [];

  const handleTableChange = async (id: string, newTable: string) => {
    setReserves((prev) =>
      prev.map((r) => (r.id === id ? { ...r, table: newTable } : r)),
    );

    try {
      await ReserveRepository.update(id, { table: newTable });
    } catch (error) {
      console.error("Erro ao atualizar mesa:", error);
    }
  };

  async function handleFreelaStatusCycle(freela: FreelancerBookingType) {
    if (!freela.id) {
      addAlert("Erro: agendamento sem ID.");
      return;
    }

    try {
      const nextStatus =
        FREELA_STATUS_ORDER[
          (FREELA_STATUS_ORDER.indexOf(freela.status) + 1) %
            FREELA_STATUS_ORDER.length
        ];
      const updatedFreela = { ...freela, status: nextStatus };
      await FreelancerBookingRepository.update(freela.id, {
        status: nextStatus,
      });

      setFrelancers((prev) =>
        prev.map((f) => (f.id === freela.id ? updatedFreela : f)),
      );

      addAlert(
        `${freela.freelancerName} agora está ${FREELA_STATUS_META[nextStatus].label.toLowerCase()}.`,
      );
    } catch (error) {
      console.error("Erro ao atualizar status do freelancer:", error);
      addAlert("Erro ao atualizar o status do freelancer.");
    }
  }

  async function handleFreelaPaymentStatus(freela: FreelancerBookingType) {
    if (!freela.id) {
      addAlert("Erro: agendamento sem ID.");
      return;
    }

    try {
      const updatedFreela = { ...freela, isPayed: !freela.isPayed };
      await FreelancerBookingRepository.update(freela.id, {
        isPayed: updatedFreela.isPayed,
      });

      setFrelancers((prev) =>
        prev.map((f) => (f.id === freela.id ? updatedFreela : f)),
      );

      addAlert(
        `Pagamento de ${freela.freelancerName} marcado como ${
          updatedFreela.isPayed ? "Pago ✅" : "Não Pago ❌"
        }.`,
      );
    } catch (error) {
      console.error("Erro ao atualizar pagamento:", error);
      addAlert("Erro ao atualizar o status de pagamento do freelancer.");
    }
  }

  async function handleDeleteFreela(freela: FreelancerBookingType) {
    if (!freela.id) {
      addAlert("Erro: agendamento sem ID.");
      return;
    }

    setSimpleConfirmModal({
      message: `Tem certeza que deseja remover ${freela.freelancerName} desse dia?`,
      onConfirm: async () => {
        try {
          const success = await FreelancerBookingRepository.delete(freela.id!);
          if (success) {
            setFrelancers((prev) => prev.filter((f) => f.id !== freela.id));
            addAlert(`${freela.freelancerName} removido desse dia.`);
          } else {
            addAlert("Erro ao remover freelancer do dia.");
          }
        } catch (error) {
          console.error("Erro ao remover freelancer do dia:", error);
          addAlert("Erro ao remover freelancer do dia.");
        }
      },
    });
  }

  async function handleSaveNote() {
    if (!noteDraft.trim() || savingNote) return;
    setSavingNote(true);
    try {
      const dataBusca = new Date(date.year, date.month - 1, date.day);
      const ok = editingNoteId
        ? await DayNoteRepository.update(editingNoteId, noteDraft.trim())
        : await DayNoteRepository.create(dataBusca, noteDraft.trim());
      if (!ok) {
        addAlert(
          editingNoteId
            ? "Erro ao atualizar anotação."
            : "Erro ao salvar anotação.",
        );
        return;
      }
      const notes = await DayNoteRepository.getByDate(dataBusca);
      setDayNotes(notes);
      setNoteDraft("");
      setEditingNoteId(null);
    } catch (error) {
      addAlert("Erro ao salvar anotação.");
      console.error(error);
    } finally {
      setSavingNote(false);
    }
  }

  function handleEditNote(note: DayNoteType & { id: string }) {
    setEditingNoteId(note.id);
    setNoteDraft(note.text);
  }

  function handleCancelEditNote() {
    setEditingNoteId(null);
    setNoteDraft("");
  }

  function handleDeleteNote(note: DayNoteType & { id: string }) {
    setSimpleConfirmModal({
      message: "Tem certeza que deseja excluir essa anotação?",
      onConfirm: async () => {
        try {
          const ok = await DayNoteRepository.delete(note.id);
          if (!ok) {
            addAlert("Erro ao excluir anotação.");
            return;
          }
          setDayNotes((prev) => prev.filter((n) => n.id !== note.id));
          if (editingNoteId === note.id) {
            setEditingNoteId(null);
            setNoteDraft("");
          }
          addAlert("Anotação excluída.");
        } catch (error) {
          addAlert("Erro ao excluir anotação.");
          console.error(error);
        }
      },
    });
  }

  async function handleToggleArrived(reserve: ReserveType) {
    if (!reserve.id) return;
    const nextValue = !reserve.isArrived;
    try {
      await ReserveRepository.update(reserve.id, { isArrived: nextValue });
      setReserves((prev) =>
        prev.map((r) =>
          r.id === reserve.id ? { ...r, isArrived: nextValue } : r,
        ),
      );
    } catch (error) {
      addAlert("Erro ao atualizar o check-in da reserva.");
      console.error(error);
    }
  }

  async function handleTogglePersonCheck(
    reserve: ReserveType,
    personIndex: number,
  ) {
    if (!reserve.id) return;
    const totalPeople = reserve.adults + reserve.childs;
    const base = reserve.arrivedPeople ?? [];
    const nextArrivedPeople = Array.from(
      { length: totalPeople },
      (_, i) => base[i] ?? false,
    );
    nextArrivedPeople[personIndex] = !nextArrivedPeople[personIndex];

    const allArrived = nextArrivedPeople.every(Boolean);
    const updates: Partial<ReserveType> = { arrivedPeople: nextArrivedPeople };
    if (allArrived && !reserve.isArrived) {
      updates.isArrived = true;
    }

    try {
      await ReserveRepository.update(reserve.id, updates);
      setReserves((prev) =>
        prev.map((r) => (r.id === reserve.id ? { ...r, ...updates } : r)),
      );
    } catch (error) {
      addAlert("Erro ao atualizar o check-in por pessoa.");
      console.error(error);
    }
  }

  function togglePersonChecksExpanded(reserveId: string) {
    setExpandedPersonChecks((prev) => ({
      ...prev,
      // Fica expandido por padrão assim que o modo é ligado; aqui só
      // guardamos quando o admin fecha manualmente uma reserva específica.
      [reserveId]: !(prev[reserveId] ?? true),
    }));
  }

  return (
    <div className="flex flex-col gap-5 w-full h-full overflow-y-auto">
      {loading && <LoaderFullscreen />}
      {quickMapOpen && (
        <QuickMap
          date={`${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`}
          onClose={() => setQuickMapOpen(false)}
        />
      )}

      {/* Header */}
      <div className="admin-top flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-3 w-full">
          <div className="flex items-center gap-2">
            <LuCalendar size={32} className="text-primary-gold/70 shrink-0" />
            <div className="flex flex-col">
              <h1 className="text-3xl font-semibold text-primary-gold">
                Reservas
              </h1>
              <span className="text-xs text-primary-gold/40">
                {date.day < 10 ? `0${date.day}` : date.day}/
                {date.month < 10 ? `0${date.month}` : date.month}/{date.year}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {can("reservas.gerenciar") && (
            <Tooltip direction="bottom" content="Criar uma nova reserva">
              <button
                onClick={() => {
                  setCalendarFormsModal(true);
                  setCurrentFormsType("add");
                }}
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuCalendarPlus size={16} />
              </button>
            </Tooltip>
            )}
            {can("reservas.config") && (
            <Tooltip direction="bottom" content="Configurações de reserva">
              <button
                onClick={() => setSettingsOpen(true)}
                aria-label="Configurações de reserva"
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuSettings size={16} />
              </button>
            </Tooltip>
            )}
            {can("reservas.freelancers") && (
            <Tooltip direction="bottom" content="Gerenciar freelancers">
              <button
                onClick={() => router.push("/myreserves/freelancer")}
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuUsers size={16} />
              </button>
            </Tooltip>
            )}
            {can("mapa.ver") && (
            <Tooltip direction="bottom" content="Mesas livres neste dia (atalho do mapa)">
              <button
                onClick={() => setQuickMapOpen(true)}
                aria-label="Mesas livres neste dia"
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuMap size={16} />
              </button>
            </Tooltip>
            )}
            <Tooltip direction="bottom" content="Ir para visão do cliente">
              <button
                onClick={() =>
                  window.open("/reserve", "_blank", "noopener,noreferrer")
                }
                className="p-2.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuLink size={16} />
              </button>
            </Tooltip>
            <Tooltip direction="bottom" content="Abrir área de impressão">
              <button
                onClick={() => setPrintModal(true)}
                className="p-2.5 sm:flex hidden rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuPrinter size={16} />
              </button>
            </Tooltip>
            <PageHelp area="reservas" />
          </div>
        </div>
        <div className="h-px w-full bg-gradient-to-r from-transparent via-primary-gold/25 to-transparent" />
        {/* Search bar */}
        <div className="relative w-full max-w-sm mx-auto">
          <LuSearch
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-primary-gold/35 pointer-events-none"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome, telefone, email ou código..."
            className="w-full bg-secondary-black/40 border border-primary-gold/15 rounded-xl pl-8 pr-8 py-2 text-sm text-primary-gold placeholder:text-primary-gold/25 focus:outline-none focus:border-primary-gold/35 transition-colors"
          />
          {isSearching && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-primary-gold/35 hover:text-primary-gold/70 transition-colors cursor-pointer"
            >
              <LuX size={13} />
            </button>
          )}
        </div>
      </div>
      <div className="flex gap-4 flex-wrap sm:flex-nowrap items-start py-2 px-6">
        {/* Left panel */}
        <section className="flex flex-col gap-3 shrink-0">
          {/* Calendar header */}
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-primary-gold/70 flex items-center gap-1.5">
              <LuCalendar size={15} /> Carcarlendário
            </span>
            <div className="flex items-center gap-1.5">
              <Tooltip direction="bottom" content="Ir para hoje">
                <button
                  onClick={() => setDate(TODAY)}
                  disabled={date.compare(TODAY) === 0}
                  className="flex items-center gap-1 px-2 py-1 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer text-[10px] font-medium disabled:opacity-30 disabled:cursor-default"
                >
                  <LuCalendarDays size={11} />
                  Hoje
                </button>
              </Tooltip>
              <Tooltip direction="bottom" content="Expandir calendário">
                <button
                  onClick={() => setExpandedCalendarModal(true)}
                  className="p-1.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
                >
                  <LuCalendarSearch size={13} />
                </button>
              </Tooltip>
            </div>
          </div>

          <Calendar
            aria-label="Date (Invalid on weekends)"
            value={date}
            onChange={setDate}
            className="bg-secondary-black/40 border border-primary-gold/15 rounded-xl shadow-card"
            classNames={{
              cell: "text-primary-gold",
              cellButton:
                "hover:bg-dark-black cursor-pointer data-[selected=true]:bg-primary-gold data-[selected=true]:text-primary-black data-[selected=true]:font-semibold data-[outside-month=true]:text-gray-400",
              header: "bg-transparent",
              title: "text-primary-gold font-bold",
              gridHeaderCell: "text-primary-gold font-semibold",
              prevButton: "text-primary-gold hover:text-secondary-gold",
              nextButton: "text-primary-gold hover:text-secondary-gold",
              errorMessage: "text-primary-gold text-sm italic",
            }}
          />

          {/* Stats */}
          <div className="flex flex-col gap-1.5 bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-3 text-sm">
            <span className="flex items-center gap-2 text-primary-gold/80">
              <LuUserRoundCheck
                size={14}
                className="text-primary-gold/50 shrink-0"
              />
              {confirmedPeople}{" "}
              {confirmedPeople === 1
                ? "pessoa confirmada"
                : "pessoas confirmadas"}
            </span>
            <span className="flex items-center gap-2 text-primary-gold/80">
              <LuUserRoundCheck
                size={14}
                className="text-primary-gold/50 shrink-0"
              />
              {activeFreelancers}{" "}
              {activeFreelancers === 1 ? "freelancer" : "freelancers"}
            </span>
            <div className="h-px w-full bg-primary-gold/10 my-0.5" />
            <span className="flex items-center gap-2 text-primary-gold/80">
              <LuBookCheck size={14} className="text-green-600 shrink-0" />
              {confirmedReserves}{" "}
              {confirmedReserves === 1 ? "reserva ativa" : "reservas ativas"}
            </span>
            <span className="flex items-center gap-2 text-primary-gold/80">
              <LuBookX size={14} className="text-invalid-color shrink-0" />
              {canceledReserves}{" "}
              {canceledReserves === 1
                ? "reserva cancelada"
                : "reservas canceladas"}
            </span>
          </div>

          {/* Anotações do dia */}
          <div className="flex flex-col gap-2 bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-3 max-w-[267.84px]">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm font-semibold text-primary-gold/70 flex items-center gap-1.5">
                <LuNotebookText size={14} /> Anotações
              </span>
              <span className="text-xs text-primary-gold/35">
                {date.day < 10 ? `0${date.day}` : date.day}/
                {date.month < 10 ? `0${date.month}` : date.month}/{date.year}
              </span>
            </div>
            {dayNotes.length > 0 && (
              <div className="flex flex-col gap-2 pb-2 border-b border-primary-gold/10">
                {dayNotes.map((note) => {
                  const isEditing = editingNoteId === note.id;
                  return (
                    <div
                      key={note.id}
                      className={`flex flex-col gap-2 p-2.5 rounded-lg border bg-primary-black/40 ${
                        isEditing
                          ? "border-primary-gold/40"
                          : "border-primary-gold/10"
                      }`}
                    >
                      {isEditing ? (
                        <>
                          <Input
                            placeholder="Escreva uma anotação..."
                            value={noteDraft}
                            setValue={(e) => setNoteDraft(e.target.value)}
                            multiline
                            rows={3}
                            width="w-full"
                          />
                          <div className="flex items-center gap-2 justify-end">
                            <button
                              onClick={handleCancelEditNote}
                              className="text-xs px-3 py-1.5 rounded-lg border border-primary-gold/15 text-primary-gold/40 hover:text-primary-gold hover:border-primary-gold/40 transition-all cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              onClick={handleSaveNote}
                              disabled={!noteDraft.trim() || savingNote}
                              className="text-xs px-3 py-1.5 rounded-lg border border-primary-gold/40 text-primary-gold hover:bg-primary-gold/10 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            >
                              {savingNote ? "Salvando..." : "Salvar edição"}
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="relative pr-6">
                          <p className="text-sm text-primary-gold/80 whitespace-pre-wrap break-words">
                            {note.text}
                          </p>
                          <div className="absolute -top-1 -right-1">
                            <NoteActionsMenu
                              onEdit={() => handleEditNote(note)}
                              onDelete={() => handleDeleteNote(note)}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {!editingNoteId && (
              <>
                <Input
                  placeholder="Escreva uma anotação..."
                  value={noteDraft}
                  setValue={(e) => setNoteDraft(e.target.value)}
                  multiline
                  rows={4}
                  width="w-full"
                />
                <div className="flex items-center gap-2 justify-end">
                  <button
                    onClick={handleSaveNote}
                    disabled={!noteDraft.trim() || savingNote}
                    className="text-xs px-3 py-1.5 rounded-lg border border-primary-gold/40 text-primary-gold hover:bg-primary-gold/10 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                  >
                    {savingNote ? "Salvando..." : "Salvar"}
                  </button>
                </div>
              </>
            )}
          </div>

          {/* Freelancers */}
          {freelancers.length > 0 && (
            <div className="flex flex-col gap-2 bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-3">
              <div className="flex items-center justify-between mb-1">
                <span className="text-sm font-semibold text-primary-gold/70">
                  Freelas
                </span>
                <span className="text-xs text-primary-gold/35">
                  {date.day < 10 ? `0${date.day}` : date.day}/
                  {date.month < 10 ? `0${date.month}` : date.month}/{date.year}
                </span>
              </div>
              {freelancers.map((freela, index) => {
                const profile = freelancerProfiles.find(
                  (f) => f.id === freela.freelancerId,
                );
                return (
                  <div
                    className="flex w-full items-center justify-between py-2 px-3 bg-primary-black/40 border border-primary-gold/10 rounded-lg gap-2"
                    key={freela.id ?? index}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {profile?.photoUrl ? (
                        <img
                          src={profile.photoUrl}
                          alt={freela.freelancerName}
                          className="w-8 h-8 rounded-full object-cover border border-primary-gold/25 shrink-0"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-full bg-primary-black/60 border border-primary-gold/15 flex items-center justify-center shrink-0">
                          <LuUser size={13} className="text-primary-gold/30" />
                        </div>
                      )}
                      <span className="text-sm text-primary-gold/80 truncate">
                        {freela.freelancerName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Tooltip
                        direction="top"
                        content={FREELA_STATUS_META[freela.status].label}
                      >
                        <button
                          onClick={() => handleFreelaStatusCycle(freela)}
                          className={`p-1.5 rounded-lg border transition-all cursor-pointer bg-primary-black/60 ${FREELA_STATUS_META[freela.status].className}`}
                        >
                          {FREELA_STATUS_META[freela.status].icon}
                        </button>
                      </Tooltip>
                      <Tooltip
                        direction="top"
                        content={freela.isPayed ? "Pago" : "Não Pago"}
                      >
                        <button
                          onClick={() => handleFreelaPaymentStatus(freela)}
                          className={`p-1.5 rounded-lg border transition-all cursor-pointer ${freela.isPayed ? "border-green-700/50 text-green-700" : "border-invalid-color/50 text-invalid-color"} bg-primary-black/60`}
                        >
                          <LuDollarSign size={14} />
                        </button>
                      </Tooltip>
                      <Tooltip
                        direction="top"
                        content={`Remover ${freela.freelancerName} desse dia`}
                      >
                        <button
                          onClick={() => handleDeleteFreela(freela)}
                          className="p-1.5 rounded-lg border border-primary-gold/15 hover:border-invalid-color/50 hover:text-invalid-color text-primary-gold/40 bg-primary-black/60 transition-all cursor-pointer"
                        >
                          <LuTrash size={14} />
                        </button>
                      </Tooltip>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Interruptor do check por pessoa */}
          <div className="flex flex-col gap-2 bg-secondary-black/40 border border-primary-gold/15 rounded-xl p-3">
            <Checkbox
              label="Ativar checks por pessoa"
              checked={personCheckModeEnabled}
              setChecked={() => {
                const next = !personCheckModeEnabled;
                setPersonCheckModeEnabled(next);
                if (!next) setExpandedPersonChecks({});
                GeneralConfigsRepository.update({
                  isPersonCheckEnabled: next,
                }).then((ok) => {
                  if (!ok) {
                    addAlert(
                      "Erro ao salvar a preferência de check por pessoa.",
                    );
                  }
                });
              }}
              width="w-full pl-2"
            />
          </div>

          {/* Delete today */}
          {reserves.length > 0 && (
            <button
              onClick={() => deleteTodayReserves()}
              className="flex items-center gap-2 text-primary-gold/40 hover:text-invalid-color border border-primary-gold/10 hover:border-invalid-color/30 rounded-xl px-3 py-2.5 text-sm cursor-pointer transition-all duration-200"
            >
              <LuTrash size={14} className="shrink-0" />
              <span className="italic">Excluir reservas de hoje</span>
            </button>
          )}
        </section>
        {isSearching ? (
          <section className="flex flex-col text-primary-gold w-full gap-3">
            <div className="flex items-center gap-2 text-xs text-primary-gold/40">
              <LuSearch size={12} />
              {searchResults.length === 0
                ? "Nenhuma reserva encontrada"
                : `${searchResults.length} reserva${searchResults.length !== 1 ? "s" : ""} encontrada${searchResults.length !== 1 ? "s" : ""}`}
            </div>
            {searchResults.map((reserve) => {
              const d = reserve.bookingDate;
              const dateStr = `${String(d.day).padStart(2, "0")}/${String(d.month).padStart(2, "0")}/${d.year}`;
              return (
                <div
                  key={reserve.id}
                  className={`flex justify-between border rounded-xl p-3 w-full gap-2 flex-wrap transition-all duration-200 ${reserveCardTone(
                    { status: reserve.status },
                    themed,
                  )}`}
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-gold/10 border border-primary-gold/20 text-primary-gold/60 font-mono">
                        {dateStr} · {reserve.time}h
                      </span>
                      {reserve.status === "canceled" && (
                        <span className="text-[10px] text-invalid-color/70">
                          cancelada
                        </span>
                      )}
                    </div>
                    <div className="flex sm:flex-row flex-col gap-1 sm:gap-2 text-sm items-start sm:items-center">
                      <span className="font-semibold">#{reserve.code}</span>
                      <span className="hidden sm:block text-primary-gold/30">
                        —
                      </span>
                      <span className="font-semibold">{reserve.name}</span>
                      <span className="hidden sm:block text-primary-gold/30">
                        —
                      </span>
                      <span className="font-semibold">
                        {reserve.adults + reserve.childs} pessoas
                      </span>
                    </div>
                    <div className="text-xs flex flex-col gap-0.5 text-primary-gold/80 mt-0.5">
                      <span
                        onClick={() => openReserveWhatsApp(reserve)}
                        title={whatsappTitle(reserve)}
                        className="cursor-pointer hover:underline"
                      >
                        {reserve.phone}
                      </span>
                      <span
                        onClick={() =>
                          reserve.email &&
                          openEmail(
                            reserve.email,
                            "Sobre a sua reserva no Carcassonne Pub 🍻",
                            "",
                          )
                        }
                        className="cursor-pointer hover:underline"
                      >
                        {reserve.email || <span className="italic text-primary-gold/40">sem e-mail</span>}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      const cd = new CalendarDate(
                        Number(d.year),
                        Number(d.month),
                        Number(d.day),
                      );
                      setDate(cd);
                      setSearchQuery("");
                    }}
                    className="self-start text-[10px] px-2 py-1 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/40 hover:text-primary-gold transition-all cursor-pointer whitespace-nowrap"
                  >
                    Ver dia
                  </button>
                </div>
              );
            })}
          </section>
        ) : reserves.length === 0 ? (
          <section
            role="status"
            className="flex flex-col items-center justify-center gap-3 px-6 py-10 w-full rounded-xl border border-primary-gold/15 bg-secondary-black/40 text-center"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full border border-primary-gold/25 bg-primary-gold/[0.04] text-primary-gold/60">
              <LuCalendarX size={28} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <p className="text-base sm:text-lg text-primary-gold/75">
              Nenhuma reserva para {dayLabel(date.year, date.month, date.day)}
            </p>
            {nextDayWithReserves ? (
              <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-primary-gold/55">
                <span>
                  Próxima: {dayLabel(nextDayWithReserves.year, nextDayWithReserves.month, nextDayWithReserves.day)} ·{" "}
                  {nextDayWithReserves.active} reserva{nextDayWithReserves.active !== 1 ? "s" : ""} ·{" "}
                  {nextDayWithReserves.people} pessoa{nextDayWithReserves.people !== 1 ? "s" : ""}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setDate(new CalendarDate(nextDayWithReserves.year, nextDayWithReserves.month, nextDayWithReserves.day))
                  }
                  className="text-xs px-3 py-1.5 rounded-lg border border-primary-gold/30 text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold transition-colors cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold"
                >
                  Ver dia
                </button>
              </div>
            ) : (
              <p className="text-sm text-primary-gold/45">Nenhuma reserva marcada nos dias seguintes.</p>
            )}
          </section>
        ) : (
          <section className="flex flex-col text-primary-gold w-full gap-4">
            {Object.entries(groupedReservesByTime)
              .sort(([timeA], [timeB]) => {
                const [hA, mA] = timeA.split(":").map(Number);
                const [hB, mB] = timeB.split(":").map(Number);
                return hA * 60 + mA - (hB * 60 + mB);
              })
              .map(([time, reserves]) => (
                <div key={time} className="flex flex-col w-full gap-2">
                  {/* Time group header */}
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm px-2 py-0.5 rounded-md bg-primary-gold/10 border border-primary-gold/25 text-primary-gold">
                      {time}h
                    </span>
                    <span className="text-primary-gold/45 text-xs">
                      {reserves.reduce((t, r) => t + r.adults + r.childs, 0)}{" "}
                      pessoas · {reserves.length}{" "}
                      {reserves.length === 1 ? "reserva" : "reservas"}
                    </span>
                    <div className="flex-1 h-px bg-primary-gold/10" />
                  </div>

                  <div className="flex flex-col gap-2 w-full pl-2">
                    {reserves.map((reserve) => {
                      const totalPeople = reserve.adults + reserve.childs;
                      const arrivedCount = (reserve.arrivedPeople ?? []).filter(
                        Boolean,
                      ).length;
                      // Expandido por padrão assim que o check por pessoa é
                      // ligado — só fica fechado se o admin recolher manualmente.
                      const isExpanded = reserve.id
                        ? (expandedPersonChecks[reserve.id] ?? true)
                        : true;
                      return (
                        <div
                          className={`flex flex-col border rounded-xl p-3 w-full gap-2 transition-all duration-200 ${reserveCardTone(
                            reserve,
                            themed,
                          )}`}
                          key={reserve.id}
                        >
                          <div className="flex justify-between gap-2 flex-wrap">
                            <div className="flex flex-col gap-1">
                              <div className="flex sm:flex-row flex-col gap-1 sm:gap-2 text-sm items-start sm:items-center mb-2 sm:mb-0">
                                <div className="flex items-center gap-1">
                                  <ReserveActionsMenu
                                    reserve={reserve}
                                    onConfirm={() =>
                                      changeReserveStatus(
                                        reserve.id,
                                        "confirmed",
                                        reserve,
                                      )
                                    }
                                    onCancel={() => setCancelTarget(reserve)}
                                    onDelete={() => {
                                      if (reserve.id) deleteReserve(reserve.id);
                                      else
                                        addAlert(
                                          "Recarregue a página e tente novamente",
                                        );
                                    }}
                                    onEdit={() => {
                                      setCalendarFormsModal(true);
                                      setCurrentFormsType("edit");
                                      setCurrentReserve(reserve);
                                    }}
                                  />
                                  <span className="font-semibold text-center">
                                    #{reserve.code}
                                  </span>{" "}
                                </div>
                                <span className="hidden sm:block">-</span>
                                <span className="flex gap-1 font-semibold text-center">
                                  <span className="block sm:hidden">-</span>
                                  {reserve.name}
                                  {reserve.id && freshIds.has(reserve.id) && (
                                    <span className="ml-1 self-center rounded-full border border-emerald-400/40 bg-emerald-400/10 px-1.5 py-px text-[10px] font-semibold uppercase tracking-wider text-emerald-300 animate-pulse">
                                      nova
                                    </span>
                                  )}
                                </span>{" "}
                                <span className="hidden sm:block">-</span>
                                <span className="flex gap-1 font-semibold text-center">
                                  <span className="block sm:hidden">-</span>
                                  {reserve.adults + reserve.childs} pessoas
                                </span>
                              </div>
                              <div className="text-xs flex flex-col gap-1 text-primary-gold/90">
                                <div>
                                  <span className="font-semibold">
                                    telefone:{" "}
                                  </span>
                                  <span
                                    onClick={() => openReserveWhatsApp(reserve)}
                                    title={whatsappTitle(reserve)}
                                    className="cursor-pointer hover:underline"
                                  >
                                    {reserve.phone}{" "}
                                  </span>
                                  <span className="font-semibold">email: </span>
                                  <span
                                    onClick={() =>
                                      reserve.email &&
                                      openEmail(
                                        reserve.email,
                                        "Sobre a sua reserva no Carcassonne Pub 🍻",
                                        `Olá!

Recebemos sua solicitação de reserva no Carcassonne Pub e estamos muito felizes por você querer passar esse momento conosco!

🗓️ Data: ${reserve.bookingDate.day}/${reserve.bookingDate.month}/${
                                          reserve.bookingDate.year
                                        }
⏰ Horário: ${reserve.time}h
👥 Quantidade de pessoas: ${reserve.childs + reserve.adults} pessoas

Caso precise alterar ou cancelar sua reserva, por favor nos avise com antecedência respondendo a este e-mail.

Nos vemos em breve! 🍺
Equipe Carcassonne Pub`,
                                      )
                                    }
                                    className="cursor-pointer hover:underline"
                                  >
                                    {reserve.email || <span className="italic text-primary-gold/40">sem e-mail</span>}
                                  </span>
                                </div>
                                {reserve.observation && (
                                  <div>
                                    <span className="font-semibold">
                                      observação:{" "}
                                    </span>
                                    <span>{reserve.observation}</span>
                                  </div>
                                )}
                                {reserve.clientEditedAt && reserve.clientEditNote && (
                                  <div className="w-fit rounded-md border border-sky-300/25 bg-sky-300/[0.06] px-2 py-1 text-sky-200/85">
                                    <span className="font-semibold">
                                      Alterada pelo cliente em{" "}
                                      {new Date(reserve.clientEditedAt).toLocaleString("pt-BR", {
                                        day: "2-digit",
                                        month: "2-digit",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                      :{" "}
                                    </span>
                                    {reserve.clientEditNote}
                                  </div>
                                )}
                                {reserve.createdAt && (
                                  <div>
                                    <span className="font-semibold">
                                      Reserva criada em{" "}
                                    </span>
                                    {reserve.createdAt
                                      .toDate()
                                      .toLocaleString("pt-BR", {
                                        day: "2-digit",
                                        month: "2-digit",
                                        year: "numeric",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                  </div>
                                )}
                                {reserve.status === "canceled" && (
                                  <div className="mt-1 flex flex-col gap-0.5 border-t border-invalid-color/15 pt-1">
                                    {reserve.canceledBy && (
                                      <span className="text-invalid-color/90 font-semibold">
                                        {reserve.canceledBy === "user"
                                          ? "Cancelada pelo usuário"
                                          : "Cancelada pelo Administrador"}
                                      </span>
                                    )}
                                    {reserve.canceledAt && (
                                      <span className="text-invalid-color/70">
                                        <span className="font-semibold">
                                          Em:{" "}
                                        </span>
                                        {new Date(
                                          reserve.canceledAt,
                                        ).toLocaleString("pt-BR", {
                                          day: "2-digit",
                                          month: "2-digit",
                                          year: "numeric",
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })}
                                      </span>
                                    )}
                                    {reserve.canceledReason && (
                                      <span className="text-invalid-color/70">
                                        <span className="font-semibold">
                                          Motivo:{" "}
                                        </span>
                                        {reserve.canceledReason}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            {reserve.status !== "canceled" && (
                              <div className="flex items-stretch gap-2 shrink-0">
                                <div className="flex flex-col items-center gap-2 px-3 py-2 rounded-lg border border-primary-gold/10 bg-primary-black/30">
                                  <span className="text-[9px] font-semibold uppercase tracking-wider text-primary-gold/35 whitespace-nowrap">
                                    Check-in
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      onClick={() =>
                                        handleToggleArrived(reserve)
                                      }
                                      className={`flex items-center justify-center w-8 h-8 rounded-lg border transition-all cursor-pointer bg-primary-black/60 ${
                                        reserve.isArrived
                                          ? "border-green-700/50 text-green-700"
                                          : "border-primary-gold/15 text-primary-gold/40 hover:border-primary-gold/40 hover:text-primary-gold"
                                      }`}
                                    >
                                      {reserve.isArrived ? (
                                        <LuSquareCheckBig size={15} />
                                      ) : (
                                        <LuSquare size={15} />
                                      )}
                                    </button>

                                    {personCheckModeEnabled && (
                                      <Tooltip
                                        direction="top"
                                        content="Check por pessoa"
                                      >
                                        <button
                                          onClick={() =>
                                            reserve.id &&
                                            togglePersonChecksExpanded(
                                              reserve.id,
                                            )
                                          }
                                          className={`flex items-center gap-1 h-8 px-2 rounded-lg border transition-all cursor-pointer bg-primary-black/60 ${
                                            arrivedCount === totalPeople &&
                                            totalPeople > 0
                                              ? "border-green-700/50 text-green-700"
                                              : "border-primary-gold/15 text-primary-gold/40 hover:border-primary-gold/40 hover:text-primary-gold"
                                          }`}
                                        >
                                          <span className="text-[10px] font-semibold tabular-nums">
                                            {arrivedCount}/{totalPeople}
                                          </span>
                                          {isExpanded ? (
                                            <LuChevronUp size={12} />
                                          ) : (
                                            <LuChevronDown size={12} />
                                          )}
                                        </button>
                                      </Tooltip>
                                    )}
                                  </div>
                                </div>
                                <div className="flex flex-col items-center gap-2 px-3 py-2 rounded-lg border border-primary-gold/10 bg-primary-black/30">
                                  <span className="text-[9px] font-semibold uppercase tracking-wider text-primary-gold/35">
                                    Mesa
                                  </span>
                                  <Input
                                    placeholder="-"
                                    value={reserve.table ? reserve.table : ""}
                                    setValue={(e) =>
                                      handleTableChange(
                                        reserve.id ? reserve.id : "",
                                        e.target.value,
                                      )
                                    }
                                    width="!w-[40px] !min-w-[80px] !py-1 !px-2"
                                  />
                                </div>
                              </div>
                            )}
                          </div>

                          {personCheckModeEnabled &&
                            reserve.status !== "canceled" &&
                            isExpanded && (
                              <div className="flex flex-wrap gap-1.5 pt-2 border-t border-primary-gold/10">
                                {Array.from({ length: totalPeople }).map(
                                  (_, personIndex) => {
                                    const isChecked =
                                      reserve.arrivedPeople?.[personIndex] ??
                                      false;
                                    return (
                                      <button
                                        key={personIndex}
                                        onClick={() =>
                                          handleTogglePersonCheck(
                                            reserve,
                                            personIndex,
                                          )
                                        }
                                        title={`Pessoa ${personIndex + 1}`}
                                        className={`flex items-center justify-center w-6 h-6 rounded-md border transition-all cursor-pointer bg-primary-black/60 ${
                                          isChecked
                                            ? "border-green-700/50 text-green-700"
                                            : "border-primary-gold/15 text-primary-gold/30 hover:border-primary-gold/40 hover:text-primary-gold"
                                        }`}
                                      >
                                        {isChecked ? (
                                          <LuSquareCheckBig size={11} />
                                        ) : (
                                          <LuSquare size={11} />
                                        )}
                                      </button>
                                    );
                                  },
                                )}
                              </div>
                            )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
          </section>
        )}
      </div>
      <Modal
        isOpen={expandedCalendarModal}
        onClose={() => setExpandedCalendarModal(false)}
        noPadding
        patternCloseButton={false}
      >
        <div className="bg-secondary-black/95 border border-primary-gold/20 rounded-2xl w-[96vw] max-w-[1200px] max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3 border-b border-primary-gold/10 shrink-0">
            <span className="text-sm font-semibold text-primary-gold/70 flex items-center gap-2">
              <LuCalendarSearch size={15} /> Calendário de Reservas
            </span>
            <button
              onClick={() => setExpandedCalendarModal(false)}
              className="p-1.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/60 hover:text-primary-gold transition-all cursor-pointer"
            >
              <LuX size={15} />
            </button>
          </div>

          {/* Calendar */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4">
            <ReserveMonthCalendar
              reserves={allReserves}
              freelancers={allFreelancers}
              configs={calendarConfigs}
              todayKey={dayKey(TODAY.year, TODAY.month, TODAY.day)}
              selectedKey={dayKey(date.year, date.month, date.day)}
              onPick={(year, month, day) => {
                setDate(new CalendarDate(year, month, day));
                setExpandedCalendarModal(false);
              }}
              onMonthChange={onCalendarMonth}
            />
          </div>

          {/* Footer */}
          <div className="shrink-0 border-t border-primary-gold/10 px-5 py-3">
            <button
              onClick={() =>
                deleteThisMonthReserves(
                  fullCalendarDate.year,
                  fullCalendarDate.month,
                )
              }
              className="flex items-center gap-2 text-primary-gold/35 hover:text-invalid-color text-sm italic cursor-pointer transition-all duration-200"
            >
              <LuTrash size={13} className="shrink-0" />
              Excluir reservas de {fullCalendarDate.month}/
              {fullCalendarDate.year}
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        isOpen={calendarFormsModal}
        onClose={() => setCalendarFormsModal(false)}
        noPadding
        patternCloseButton={false}
      >
        <ReserveAdminForms
          dateProps={date}
          type={currentFormsType}
          reserve={currentReserve}
          onClose={() => setCalendarFormsModal(false)}
        />
      </Modal>
      <PrintModal
        isOpen={printModal}
        onClose={() => setPrintModal(false)}
        printConfigs={printConfigs}
        setPrintConfigs={setPrintConfigs}
      >
        <div
          className={`p-6 rounded-md w-full ${printConfigs.printFontSize === "small" ? "text-sm" : printConfigs.printFontSize === "large" ? "text-lg" : "texxt-base"} font-mono flex flex-col items-center max-w-[800px]`}
        >
          {/* Data */}
          <div className="text-center mb-4 font-semibold text-lg">
            {date.day < 10 ? `0${date.day}` : date.day}/
            {date.month < 10 ? `0${date.month}` : date.month}/{date.year}
          </div>

          {/* Cabeçalho */}
          <div
            className={`grid items-center w-full gap-2 font-semibold border-b border-gray-400 pb-1 mb-2 ${
              printConfigs.printIncludeChecks
                ? "grid-cols-[40px_1fr_100px_60px_60px]"
                : "grid-cols-[40px_1fr_100px_60px]"
            }`}
          >
            <div className="text-right">ㅤ</div>
            <div>Nome</div>
            {printConfigs.printIncludeChecks && (
              <div className="text-center">Check</div>
            )}
            <div className="text-center">Pessoas</div>
            <div className="text-center">Mesa</div>
          </div>

          {/* Lista de reservas */}
          <div className="flex flex-col gap-6 w-full">
            {reserves
              .filter((reserve) => reserve.status !== "canceled")
              .sort((a, b) => {
                const [ah, am] = a.time.split(":").map(Number);
                const [bh, bm] = b.time.split(":").map(Number);
                return ah * 60 + am - (bh * 60 + bm);
              })
              .map((reserve, index) => (
                <div
                  key={index}
                  className={`grid w-full gap-2 ${
                    printConfigs.printIncludeChecks
                      ? "grid-cols-[40px_1fr_100px_60px_60px]"
                      : "grid-cols-[40px_1fr_100px_60px]"
                  }`}
                >
                  {/* Número */}
                  <div className="text-right font-semibold">
                    {index < 9 ? `0${index + 1}` : index + 1}.
                  </div>

                  {/* Nome */}
                  <div className="flex flex-col gap-1">
                    <span>{reserve.name}</span>
                    {printConfigs.printIncludeObservation &&
                      reserve.observation && (
                        <span>
                          <span className="font-semibold">Observação:</span>{" "}
                          {reserve.observation}
                        </span>
                      )}
                  </div>

                  {/* Check */}
                  {printConfigs.printIncludeChecks && (
                    <div className="flex justify-center gap-1 flex-wrap">
                      {Array.from({
                        length: reserve.adults + reserve.childs,
                      }).map((_, i) => (
                        <div
                          key={i}
                          className="w-4 h-4 rounded-[2px] border"
                        ></div>
                      ))}
                    </div>
                  )}

                  {/* Pessoas */}
                  <div className="text-center">
                    {!printConfigs.printSeparateByAge ? (
                      `${reserve.adults + reserve.childs}`
                    ) : (
                      <div className="flex flex-col items-center">
                        <div className="flex gap-1 justify-center">
                          <span>{reserve.adults}a</span>
                          <span>|</span>
                          <span>{reserve.childs}c</span>
                        </div>
                        <span>({reserve.adults + reserve.childs})</span>
                      </div>
                    )}
                  </div>

                  {/* Mesa */}
                  <div className="text-center">{reserve.table}</div>
                </div>
              ))}
          </div>
        </div>
      </PrintModal>

      {/* Modal de confirmação simples */}
      {simpleConfirmModal && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={() => setSimpleConfirmModal(null)}
        >
          <div
            className="bg-secondary-black border border-primary-gold/20 rounded-2xl w-full max-w-[380px] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 flex flex-col gap-4">
              <p className="text-sm text-primary-gold/80">
                {simpleConfirmModal.message}
              </p>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setSimpleConfirmModal(null)}
                  className="px-4 py-1.5 text-sm rounded-lg border border-primary-gold/20 text-primary-gold/50 hover:text-primary-gold hover:border-primary-gold/40 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  onClick={() => {
                    simpleConfirmModal.onConfirm();
                    setSimpleConfirmModal(null);
                  }}
                  className="px-4 py-1.5 text-sm rounded-lg border border-invalid-color/40 text-invalid-color bg-invalid-color/10 hover:bg-invalid-color/20 transition-all cursor-pointer"
                >
                  Confirmar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cancelTarget && (
        <CancelReserveDialog
          reserve={cancelTarget}
          onClose={() => setCancelTarget(null)}
          onConfirm={({ reason, notify }) => {
            const target = cancelTarget;
            setCancelTarget(null);
            changeReserveStatus(target.id, "canceled", target, { reason, notify });
          }}
        />
      )}

      {/* Modal de confirmação de exclusão em massa */}
      {deleteConfirmModal && (
        <div
          className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={() => setDeleteConfirmModal(null)}
        >
          <div
            className="bg-secondary-black border border-invalid-color/30 rounded-2xl w-full max-w-[420px] shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3 border-b border-invalid-color/20">
              <span className="text-sm font-semibold text-invalid-color flex items-center gap-2">
                <LuTrash size={14} />
                {deleteConfirmModal.title}
              </span>
              <button
                onClick={() => setDeleteConfirmModal(null)}
                className="p-1.5 rounded-lg border border-primary-gold/20 hover:border-primary-gold/50 text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              >
                <LuX size={13} />
              </button>
            </div>
            <div className="px-5 py-4 flex flex-col gap-4">
              <p className="text-sm text-primary-gold/60">
                {deleteConfirmModal.description}
              </p>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-primary-gold/40">
                  Digite{" "}
                  <span className="font-mono font-bold text-invalid-color/80">
                    EXCLUIR
                  </span>{" "}
                  para confirmar
                </label>
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder="EXCLUIR"
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && deleteConfirmInput === "EXCLUIR") {
                      deleteConfirmModal.onConfirm();
                      setDeleteConfirmModal(null);
                    }
                  }}
                  className="bg-primary-black/50 border border-primary-gold/20 rounded-lg px-3 py-2 text-sm text-primary-gold placeholder:text-primary-gold/20 focus:outline-none focus:border-invalid-color/40 transition-colors font-mono"
                />
              </div>
              <div className="flex gap-2 justify-end">
                <button
                  onClick={() => setDeleteConfirmModal(null)}
                  className="px-4 py-1.5 text-sm rounded-lg border border-primary-gold/20 text-primary-gold/50 hover:text-primary-gold hover:border-primary-gold/40 transition-all cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  disabled={deleteConfirmInput !== "EXCLUIR"}
                  onClick={() => {
                    deleteConfirmModal.onConfirm();
                    setDeleteConfirmModal(null);
                  }}
                  className="px-4 py-1.5 text-sm rounded-lg border border-invalid-color/40 text-invalid-color bg-invalid-color/10 hover:bg-invalid-color/20 transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  Excluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <Modal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        noPadding
        isFixed
        patternCloseButton={false}
      >
        <div className="relative w-[min(100%-2rem,820px)] max-h-[90vh] overflow-y-auto rounded-2xl border border-primary-gold/20 bg-primary-black shadow-2xl">
          {/* Cabeçalho fixo: a faixa de atalhos para logo abaixo dele */}
          <div className="sticky top-0 z-30 flex h-12 items-center justify-between gap-3 border-b border-primary-gold/10 bg-primary-black/95 px-4 backdrop-blur">
            <span className="text-sm font-semibold uppercase tracking-widest text-primary-gold/80">Configurações de reserva</span>
            <button
              onClick={() => setSettingsOpen(false)}
              aria-label="Fechar"
              className="p-1.5 rounded-lg text-primary-gold/50 hover:text-primary-gold hover:bg-primary-gold/10 transition-all cursor-pointer"
            >
              <LuX size={16} />
            </button>
          </div>
          <ReserveSettings
            alsoIn={{
              label: "Configurações → Reservas",
              href: "/carcassonne?tab=ajustes&section=reservas",
            }}
            className="p-4 pb-6 sm:p-5"
            stickyTop="top-14"
          />
        </div>
      </Modal>
    </div>
  );
}

function ReserveActionsMenu({
  reserve,
  onConfirm,
  onCancel,
  onDelete,
  onEdit,
}: {
  reserve: ReserveType;
  onConfirm: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onEdit: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="cursor-pointer p-2 -m-2"
      >
        {reserve.status === "confirmed" ? (
          <LuCalendarCheck className="text-green-600 min-w-[16px]" />
        ) : (
          <LuCalendarX className="text-red-900 min-w-[16px]" />
        )}
      </button>
      {open && (
        <div
          className={`absolute left-0 top-6 z-50 bg-secondary-black border border-primary-gold/20 rounded-lg shadow-xl p-1 flex flex-col gap-0.5 min-w-[250px]`}
        >
          <div className="flex items-center justify-between p-2 border-b border-primary-gold/60 w-full">
            <span className="text-center font-semibold">
              Reserva #{reserve.code}
            </span>
            <div
              className=" p-1 border border-primary-gold/20 hover:border-primary-gold/50 rounded text-primary-gold/50 hover:text-primary-gold transition-all cursor-pointer"
              onClick={() => setOpen(false)}
            >
              <FiX />
            </div>
          </div>
          {reserve.status !== "confirmed" && (
            <button
              onClick={() => {
                onConfirm();
                setOpen(false);
              }}
              className="flex items-center gap-2 text-base font-medium px-3 py-3.5 rounded hover:bg-primary-gold/10 text-left cursor-pointer transition-colors"
            >
              <LuCalendarCheck className="text-green-600 min-w-[16px]" />
              confirmar reserva
            </button>
          )}
          {reserve.status === "confirmed" && (
            <button
              onClick={() => {
                onCancel();
                setOpen(false);
              }}
              className="flex items-center gap-2 text-base font-medium px-3 py-3.5 rounded hover:bg-primary-gold/10 text-left cursor-pointer transition-colors"
            >
              <LuCalendarX className="text-red-900 min-w-[16px]" />
              cancelar reserva
            </button>
          )}
          <button
            onClick={() => {
              onDelete();
              setOpen(false);
            }}
            className="flex items-center gap-2 text-base font-medium px-3 py-3.5 rounded hover:bg-primary-gold/10 text-left cursor-pointer transition-colors"
          >
            <LuTrash className="text-red-900 min-w-[16px]" />
            excluir reserva
          </button>
          <button
            onClick={() => {
              onEdit();
              setOpen(false);
            }}
            className="flex items-center gap-2 text-base font-medium px-3 py-3.5 rounded hover:bg-primary-gold/10 text-left cursor-pointer transition-colors"
          >
            <LuCalendarCog className="text-primary-gold/80 min-w-[16px]" />
            editar reserva
          </button>
        </div>
      )}
    </div>
  );
}

function NoteActionsMenu({
  onEdit,
  onDelete,
}: {
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="p-1.5 rounded-lg text-primary-gold/35 hover:text-primary-gold hover:bg-primary-gold/10 transition-all cursor-pointer"
      >
        <LuSettings size={13} />
      </button>
      {open && (
        <div className="absolute right-0 top-7 z-50 bg-secondary-black border border-primary-gold/20 rounded-lg shadow-xl p-1 flex flex-col gap-0.5 min-w-[130px]">
          <button
            onClick={() => {
              onEdit();
              setOpen(false);
            }}
            className="flex items-center gap-2 text-sm px-2.5 py-2 rounded hover:bg-primary-gold/10 text-left cursor-pointer transition-colors text-primary-gold/80"
          >
            <LuPencil size={13} className="text-primary-gold/60 min-w-[13px]" />
            editar
          </button>
          <button
            onClick={() => {
              onDelete();
              setOpen(false);
            }}
            className="flex items-center gap-2 text-sm px-2.5 py-2 rounded hover:bg-primary-gold/10 text-left cursor-pointer transition-colors text-invalid-color"
          >
            <LuTrash size={13} className="min-w-[13px]" />
            excluir
          </button>
        </div>
      )}
    </div>
  );
}
