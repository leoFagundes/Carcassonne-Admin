"use client";

import { useEffect, useState, type ReactNode } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import {
  LuBellRing,
  LuCalendarCheck,
  LuCalendarX,
  LuChartColumn,
  LuEye,
  LuEyeOff,
  LuKeyRound,
  LuPackage,
  LuPencil,
  LuReceipt,
  LuTriangleAlert,
  LuUndo2,
  LuUserCheck,
  LuWallet,
} from "react-icons/lu";
import Modal from "@/components/modal";
import ReservationEmailForms from "@/components/reservationEmailForms";
import { db } from "@/services/firebaseConfig";
import { useAlert } from "@/contexts/alertProvider";
import {
  EMAIL_CATEGORIES,
  EMAIL_SWITCHES,
  isEmailPaused,
  type EmailEntry,
  type EmailKind,
  type EmailSwitches,
} from "@/utils/emailCatalog";
import type { EmailTemplateId } from "@/utils/emailTemplates";
import TemplateEmailEditor from "./template-email-editor";
import Link from "next/link";
import { usePermissions } from "@/permissions/PermissionsProvider";
import { StaffEmailsSettings } from "./general-settings";
import MaintenanceMirror from "./maintenance-mirror";
import RentalStaffEmail from "./rental-staff-email";

const ICONS: Record<EmailKind, ReactNode> = {
  "reserve-client": <LuCalendarCheck size={16} />,
  "reserve-staff": <LuBellRing size={16} />,
  "reserve-canceled": <LuCalendarX size={16} />,
  "rental-order": <LuPackage size={16} />,
  "rental-refund": <LuUndo2 size={16} />,
  "rental-staff-paid": <LuWallet size={16} />,
  "rental-staff-refund": <LuReceipt size={16} />,
  "account-verify": <LuUserCheck size={16} />,
  "account-reset": <LuKeyRound size={16} />,
};

/** E-mails pausados, ao vivo (o mesmo documento que o servidor lê antes de enviar). */
function useEmailSwitches() {
  const [switches, setSwitches] = useState<EmailSwitches | null>(null);
  useEffect(
    () =>
      onSnapshot(
        doc(db, EMAIL_SWITCHES.collection, EMAIL_SWITCHES.doc),
        (snap) => setSwitches((snap.data() as EmailSwitches | undefined) ?? {}),
        (error) => {
          console.error("Erro ao ler os e-mails pausados:", error);
          setSwitches({});
        },
      ),
    [],
  );
  return switches;
}

function EmailRow({
  entry,
  paused,
  busy,
  onToggle,
  onEdit,
}: {
  entry: EmailEntry;
  paused: boolean;
  busy: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  return (
    <li
      className={`flex flex-col gap-2 rounded-xl border px-3 py-3 transition-colors sm:flex-row sm:items-center sm:gap-3 ${
        paused ? "border-orange-300/25 bg-orange-300/[0.04]" : "border-primary-gold/10 bg-primary-black/20"
      }`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <span className={`mt-0.5 shrink-0 ${paused ? "text-primary-gold/30" : "text-primary-gold/65"}`}>{ICONS[entry.kind]}</span>
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={`text-sm font-medium ${paused ? "text-primary-gold/50 line-through decoration-primary-gold/30" : "text-primary-gold/90"}`}>
              {entry.title}
            </span>
            <span className="rounded-full border border-primary-gold/20 px-2 py-px text-[10px] text-primary-gold/55">
              {entry.to === "cliente" ? "para o cliente" : "para a equipe"}
            </span>
            {paused && (
              <span className="rounded-full border border-orange-300/40 bg-orange-300/10 px-2 py-px text-[10px] font-semibold text-orange-200">
                Pausado: não está sendo enviado
              </span>
            )}
          </div>
          <span className={`text-xs leading-relaxed ${paused ? "text-primary-gold/35" : "text-primary-gold/50"}`}>{entry.description}</span>
          {paused && entry.pauseWarning && (
            <span className="flex items-start gap-1.5 text-[11px] leading-snug text-orange-200/80">
              <LuTriangleAlert size={12} className="mt-px shrink-0 text-orange-300" />
              {entry.pauseWarning}
            </span>
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center justify-end gap-1.5 pl-7 sm:pl-0">
        <button
          type="button"
          onClick={onToggle}
          disabled={busy}
          aria-pressed={paused}
          aria-label={paused ? `Ligar o e-mail ${entry.title}` : `Pausar o e-mail ${entry.title}`}
          title={paused ? "Pausado. Toque para voltar a enviar" : "Enviando. Toque para pausar"}
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-wait ${
            paused
              ? "border-orange-300/40 text-orange-200 hover:border-orange-300/70"
              : "border-primary-gold/20 text-primary-gold/60 hover:border-primary-gold/50 hover:text-primary-gold"
          }`}
        >
          {paused ? <LuEyeOff size={14} /> : <LuEye size={14} />}
          <span>{paused ? "Ligar" : "Pausar"}</span>
        </button>
        <button
          type="button"
          onClick={onEdit}
          className="flex h-8 items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3 text-xs text-primary-gold/80 hover:border-primary-gold/60 hover:text-primary-gold cursor-pointer"
        >
          <LuPencil size={12} /> Editar
        </button>
      </div>
    </li>
  );
}

/**
 * Configurações → E-mails: todos os e-mails automáticos, por categoria (cada
 * um pode ser editado e pausado: pausado, o servidor não envia até ser ligado
 * de novo) e quem da equipe recebe os avisos. Cada parte aparece para quem
 * tem a permissão de mexer nela.
 */
export default function EmailsTab({
  openEditorOnLoad = false,
  onEditorOpened,
}: {
  openEditorOnLoad?: boolean;
  /** Avisa que o pedido de abrir já foi atendido (não reabre ao voltar à aba). */
  onEditorOpened?: () => void;
}) {
  const { addAlert } = useAlert();
  const { can, canAny } = usePermissions();
  const canTemplates = can("config.emails");
  // Quem configura a área (o banco também deixa: as regras pedem uma destas)
  const canReserveStaff = canAny(["config.geral", "reservas.config"]);
  const canRentalStaff = can("aluguel.regras");
  const switches = useEmailSwitches();
  const [busy, setBusy] = useState<EmailKind | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState<EmailTemplateId | null>(null);

  useEffect(() => {
    if (!openEditorOnLoad) return;
    setIsEditorOpen(true);
    onEditorOpened?.();
  }, [openEditorOnLoad, onEditorOpened]);

  const all = EMAIL_CATEGORIES.flatMap((c) => c.entries);
  const pausedCount = all.filter((e) => isEmailPaused(switches, e.kind)).length;

  const toggle = async (entry: EmailEntry) => {
    const pause = !isEmailPaused(switches, entry.kind);
    setBusy(entry.kind);
    try {
      await setDoc(
        doc(db, EMAIL_SWITCHES.collection, EMAIL_SWITCHES.doc),
        { off: { [entry.kind]: pause }, updatedAt: serverTimestamp() },
        { merge: true },
      );
      addAlert(
        pause
          ? `“${entry.title}” pausado: não será enviado até ser ligado de novo.`
          : `“${entry.title}” ligado: volta a ser enviado.`,
      );
    } catch (error) {
      console.error("Erro ao pausar/ligar o e-mail:", error);
      addAlert("Não foi possível salvar a alteração do e-mail.");
    } finally {
      setBusy(null);
    }
  };

  const edit = (kind: EmailKind) => (kind === "reserve-client" ? setIsEditorOpen(true) : setTemplateOpen(kind));

  return (
    <div className="flex flex-col gap-4 w-full max-w-3xl mx-auto">
      {canTemplates && (
      <>
      <div className="flex flex-col gap-1.5 px-1">
        <p className="text-xs leading-relaxed text-primary-gold/55">
          Todos os e-mails que o site manda sozinho. Em <strong className="text-primary-gold/75">Editar</strong> ficam o
          assunto, os textos, a prévia e o envio de teste. Em <strong className="text-primary-gold/75">Pausar</strong>, o
          e-mail deixa de ser enviado até ser ligado de novo; o envio de teste continua funcionando.
        </p>
        <p className="text-[11px] text-primary-gold/40">
          {switches === null
            ? "Carregando..."
            : pausedCount === 0
              ? `${all.length} e-mails, todos sendo enviados.`
              : `${all.length - pausedCount} sendo enviados · ${pausedCount} ${pausedCount === 1 ? "pausado" : "pausados"}`}
        </p>
      </div>

      {EMAIL_CATEGORIES.map((category) => (
        <section key={category.id} className="flex flex-col gap-2.5 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-4">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-sans text-[11px] font-semibold uppercase tracking-widest text-primary-gold/70">{category.title}</h2>
            <p className="text-xs text-primary-gold/40">{category.description}</p>
          </div>
          <ul className="flex flex-col gap-1.5">
            {category.entries.map((entry) => (
              <EmailRow
                key={entry.kind}
                entry={entry}
                paused={isEmailPaused(switches, entry.kind)}
                busy={busy === entry.kind || switches === null}
                onToggle={() => toggle(entry)}
                onEdit={() => edit(entry.kind)}
              />
            ))}
          </ul>
        </section>
      ))}
      </>
      )}

      {(canReserveStaff || canRentalStaff) && (
        <section aria-label="Quem da equipe recebe" className="flex flex-col gap-3">
          <div className="flex flex-col gap-0.5 px-1">
            <h2 className="font-sans text-[11px] font-semibold uppercase tracking-widest text-primary-gold/70">Quem da equipe recebe</h2>
            <p className="text-xs text-primary-gold/40">Para onde vão os avisos de reserva e de aluguel.</p>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">
            {canReserveStaff && <StaffEmailsSettings />}
            {canRentalStaff && (
              <MaintenanceMirror path="/aluguel-admin">
                <RentalStaffEmail />
              </MaintenanceMirror>
            )}
          </div>
        </section>
      )}

      {can("config.estatisticas") && (
        <Link
          href="/carcassonne?tab=estatisticas&section=emails"
          className="mx-auto flex items-center gap-1.5 text-xs text-primary-gold/50 underline-offset-2 hover:text-primary-gold hover:underline"
        >
          <LuChartColumn size={13} /> Envios, entregas e histórico: Estatísticas → E-mails
        </Link>
      )}

      <Modal isOpen={isEditorOpen} onClose={() => setIsEditorOpen(false)} noPadding isFixed patternCloseButton={false}>
        <ReservationEmailForms closeForms={() => setIsEditorOpen(false)} />
      </Modal>

      <Modal isOpen={templateOpen !== null} onClose={() => setTemplateOpen(null)} noPadding isFixed patternCloseButton={false}>
        {templateOpen && <TemplateEmailEditor key={templateOpen} id={templateOpen} onClose={() => setTemplateOpen(null)} />}
      </Modal>
    </div>
  );
}
