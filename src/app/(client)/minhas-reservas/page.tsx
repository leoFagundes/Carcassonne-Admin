"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { LuCalendarPlus, LuCheck, LuKeyRound, LuMail, LuMailQuestion, LuPencil, LuRefreshCw } from "react-icons/lu";
import { FiSkipBack } from "react-icons/fi";
import Button from "@/components/button";
import Input from "@/components/input";
import Loader from "@/components/loader";
import DeviceReservesPanel from "@/components/reserves/deviceReservesPanel";
import ReserveCard from "@/components/reserves/reserveCard";
import ReserveEditForm from "@/components/reserves/reserveEditForm";
import { todaySP } from "@/rental/dates";
import { clientEditFields, type EditableReserve } from "@/reserves/clientEdit";
import type { ContactReserve } from "@/reserves/publicReserve";
import { loadGeneralConfigs } from "@/services/publicData";
import { reserveApi } from "@/services/reserveApi";
import { normalizeReserveCode } from "@/utils/utilFunctions";

type ByCode = { status: "idle" | "searching" | "notFound" | "error" } | { status: "found"; reserve: EditableReserve };
type ByContact = { status: "idle" | "searching" } | { status: "done"; list: ContactReserve[] } | { status: "error"; message: string };

// Códigos antigos têm 6 caracteres e os novos 8: antes disso nem vale buscar.
const MIN_CODE_LENGTH = 6;

/**
 * Consultar / Editar reserva. Pelo código que chegou no e-mail dá para ver e
 * alterar (com a opção ligada em Configurações → Reservas); pelo e-mail e
 * telefone, só ver. Cancelar é outra página.
 */
export default function MyReservesPage() {
  const [mode, setMode] = useState<"code" | "contact">("code");
  const [canEdit, setCanEdit] = useState(false);
  const [code, setCode] = useState("");
  const [byCode, setByCode] = useState<ByCode>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  const [editing, setEditing] = useState(false);
  /** Quantas alterações já foram salvas (0 = nenhuma): mostra o aviso e atualiza a lista deste aparelho. */
  const [saves, setSaves] = useState(0);
  const [justSaved, setJustSaved] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [byContact, setByContact] = useState<ByContact>({ status: "idle" });
  const lookupId = useRef(0);
  // "Alterar reserva" de um cartão: já abre o formulário quando a reserva chegar
  const openWhenFound = useRef(false);
  const codePanel = useRef<HTMLElement>(null);
  const today = todaySP();
  const normalized = normalizeReserveCode(code);

  useEffect(() => {
    loadGeneralConfigs().then((c) => setCanEdit(clientEditFields(c).length > 0));
    const fromLink = new URLSearchParams(window.location.search).get("codigo");
    if (fromLink) {
      openWhenFound.current = true;
      setCode(normalizeReserveCode(fromLink));
    }
  }, []);

  // Busca enquanto o cliente digita (esperando parar um instante). Só a busca mais recente vale.
  useEffect(() => {
    const id = ++lookupId.current;
    setEditing(false);
    setJustSaved(false);
    if (normalized.length < MIN_CODE_LENGTH) {
      setByCode({ status: "idle" });
      return;
    }
    setByCode({ status: "searching" });
    const timer = setTimeout(async () => {
      const res = await reserveApi.lookupToEdit(normalized);
      if (id !== lookupId.current) return;
      if (!res.ok) {
        setByCode({ status: "error" });
        return;
      }
      const { reserve } = res.data;
      setByCode(reserve ? { status: "found", reserve } : { status: "notFound" });
      setEditing(openWhenFound.current && !!reserve?.edit);
      openWhenFound.current = false;
    }, 500);
    return () => clearTimeout(timer);
  }, [normalized, retry]);

  /** Do cartão "Neste aparelho": o código já é conhecido. */
  const editFromDevice = (deviceCode: string) => {
    openWhenFound.current = true;
    setMode("code");
    setCode(normalizeReserveCode(deviceCode));
    setRetry((n) => n + 1);
    requestAnimationFrame(() => codePanel.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };

  const searchByContact = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || phone.replace(/\D/g, "").length < 8) {
      setByContact({ status: "error", message: "Preencha o e-mail e o telefone usados na reserva." });
      return;
    }
    setByContact({ status: "searching" });
    const res = await reserveApi.find(email, phone);
    setByContact(res.ok ? { status: "done", list: res.data.reserves } : { status: "error", message: res.message });
  };

  const found = byCode.status === "found" ? byCode.reserve : null;

  return (
    <>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600;700&display=swap');
        .font-cinzel { font-family: 'Cinzel', serif; }
        @keyframes mr-shimmer { 0% { background-position: -200% center; } 100% { background-position: 200% center; } }
        .mr-title {
          background: linear-gradient(135deg, #e6c56b 0%, #f5e09a 40%, #d4af37 70%, #e6c56b 100%);
          background-size: 200% auto; -webkit-background-clip: text; background-clip: text; -webkit-text-fill-color: transparent;
          animation: mr-shimmer 4s linear infinite;
        }
        @media (prefers-reduced-motion: reduce) { .mr-title { animation: none; } }
      `}</style>

      <div className="relative flex min-h-screen w-full flex-col items-center px-4 py-14 text-primary-gold">
        <Link
          href="/reserve"
          className="absolute left-4 top-4 z-10 flex items-center gap-1.5 rounded-lg border border-primary-gold/20 bg-primary-black/30 px-2.5 py-1.5 text-primary-gold/70 backdrop-blur-sm transition-all hover:border-primary-gold/50 hover:text-primary-gold"
        >
          <FiSkipBack size={15} />
          <span className="text-sm font-medium">Reservar</span>
        </Link>

        <div className="relative z-10 flex w-full max-w-[420px] flex-col items-center gap-6">
          <div className="flex w-full flex-col items-center gap-2">
            <h1 className="mr-title font-cinzel text-center text-xl uppercase tracking-widest sm:text-2xl">
              {canEdit ? "Consultar / Editar" : "Consultar reserva"}
            </h1>
            <p className="text-center text-xs leading-relaxed text-primary-gold/55">
              {canEdit ? "Confira se a reserva está confirmada ou mude algum detalhe dela." : "Confira se a reserva está confirmada."}
            </p>
          </div>

          <DeviceReservesPanel key={saves} title="Neste aparelho" showMoreLink={false} onEdit={editFromDevice} />

          <section ref={codePanel} className="flex w-full scroll-mt-4 flex-col gap-4 rounded-xl border border-primary-gold/20 bg-secondary-black/60 p-4 sm:p-5">
            <div role="tablist" aria-label="Como encontrar a reserva" className="grid grid-cols-2 gap-1 rounded-xl border border-primary-gold/15 bg-primary-black/40 p-1">
              {(
                [
                  { key: "code", label: "Código", hint: canEdit ? "ver e alterar" : "do e-mail", icon: LuKeyRound },
                  { key: "contact", label: "E-mail", hint: canEdit ? "só ver" : "e telefone", icon: LuMail },
                ] as const
              ).map(({ key, label, hint, icon: Icon }) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={mode === key}
                  onClick={() => setMode(key)}
                  className={`flex min-w-0 cursor-pointer flex-col items-center rounded-lg px-2 py-2 transition-colors ${
                    mode === key ? "bg-primary-gold text-primary-black" : "text-primary-gold/65 hover:bg-primary-gold/10 hover:text-primary-gold"
                  }`}
                >
                  <span className="flex items-center gap-1.5 text-sm font-semibold">
                    <Icon size={14} className="shrink-0" /> {label}
                  </span>
                  <span className="text-[11px] opacity-75">{hint}</span>
                </button>
              ))}
            </div>

            {mode === "code" ? (
              <>
                <p className="text-xs leading-relaxed text-primary-gold/60">
                  O código chegou no e-mail da reserva. <span className="text-primary-gold/40">Ex.: h4kw9tmz</span>
                </p>
                <Input
                  label="Código da reserva"
                  placeholder="Código da reserva"
                  value={code}
                  setValue={(e) => setCode(e.target.value.toLowerCase())}
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />

                <div aria-live="polite" className="flex flex-col gap-3 empty:hidden">
                  {byCode.status === "searching" && (
                    <p className="flex items-center justify-center gap-2 py-1 text-sm text-primary-gold/50">
                      <Loader /> Buscando a reserva...
                    </p>
                  )}
                  {byCode.status === "notFound" && (
                    <p className="text-center text-sm leading-relaxed text-primary-gold/60">
                      Nenhuma reserva com esse código. Confira se está igual ao do e-mail.
                    </p>
                  )}
                  {byCode.status === "error" && (
                    <div className="flex flex-col items-center gap-2 text-center text-sm text-invalid-color">
                      Não foi possível consultar agora. Confira a conexão.
                      <button
                        type="button"
                        onClick={() => setRetry((n) => n + 1)}
                        className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3.5 py-2 text-xs font-medium text-primary-gold/80 transition-all hover:border-primary-gold/60 hover:text-primary-gold"
                      >
                        <LuRefreshCw size={13} /> Tentar de novo
                      </button>
                    </div>
                  )}
                  {found && (
                    <>
                      {justSaved && (
                        <p className="flex items-center gap-2 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-xs text-emerald-200">
                          <LuCheck size={14} className="shrink-0" /> Reserva alterada. O código continua o mesmo.
                        </p>
                      )}
                      <ReserveCard r={found} today={today} />
                      {found.edit && !editing && (
                        <Button
                          onClick={() => {
                            setJustSaved(false);
                            setEditing(true);
                          }}
                        >
                          <LuPencil size={14} /> Alterar reserva
                        </Button>
                      )}
                      {found.edit && editing && (
                        <ReserveEditForm
                          reserve={{ ...found, edit: found.edit }}
                          onClose={() => setEditing(false)}
                          onSaved={(reserve) => {
                            setByCode({ status: "found", reserve });
                            setEditing(false);
                            setJustSaved(true);
                            setSaves((n) => n + 1);
                          }}
                        />
                      )}
                      {!found.edit && found.status === "confirmed" && !found.arrived && (
                        <p className="text-center text-xs leading-relaxed text-primary-gold/50">
                          {canEdit ? "O horário desta reserva já passou: não dá mais para alterar." : "Para mudar algo na reserva, fale com o pub pelo WhatsApp."}
                        </p>
                      )}
                    </>
                  )}
                </div>
              </>
            ) : (
              <form onSubmit={searchByContact} className="flex flex-col gap-4">
                <p className="text-xs leading-relaxed text-primary-gold/60">Os mesmos dados informados ao reservar.</p>
                <Input label="E-mail" placeholder="seu@email.com" type="email" inputMode="email" value={email} setValue={(e) => setEmail(e.target.value)} />
                <Input label="Telefone" placeholder="(61) 99999-9999" type="tel" inputMode="tel" value={phone} setValue={(e) => setPhone(e.target.value)} />
                <Button type="submit" disabled={byContact.status === "searching"}>
                  {byContact.status === "searching" ? <Loader /> : "Consultar"}
                </Button>

                {byContact.status === "error" && <p className="text-center text-sm text-invalid-color">{byContact.message}</p>}
                {byContact.status === "done" &&
                  (byContact.list.length === 0 ? (
                    <p className="text-center text-sm leading-relaxed text-primary-gold/60">
                      Nenhuma reserva de hoje em diante com esse e-mail e telefone. Confira se estão iguais aos da reserva ou fale com o pub pelo WhatsApp.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-2">
                      {byContact.list.map((r, i) => (
                        <ReserveCard key={`${r.date}-${r.time}-${i}`} r={r} today={today} />
                      ))}
                      {canEdit && byContact.list.some((r) => r.status === "confirmed" && !r.arrived) && (
                        <button
                          type="button"
                          onClick={() => setMode("code")}
                          className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-primary-gold/25 px-3 py-2.5 text-xs font-medium text-primary-gold/75 transition-all hover:border-primary-gold/50 hover:text-primary-gold"
                        >
                          <LuPencil size={13} className="shrink-0" /> Para alterar, use o código do e-mail
                        </button>
                      )}
                    </div>
                  ))}
              </form>
            )}
          </section>

          <div className="flex w-full items-start gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-4 text-xs leading-relaxed text-primary-gold/60">
            <LuMailQuestion size={18} className="mt-0.5 shrink-0 text-primary-gold/70" />
            <span>
              <strong className="text-primary-gold/85">Não achou o e-mail com o código?</strong> Ele pode ter caído no <strong>Spam</strong>, no <strong>Lixo eletrônico</strong> ou na
              aba <strong>Promoções</strong> do Gmail. Procure por &quot;Carcassonne&quot;.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-sm">
            <Link href="/reserve" className="flex items-center gap-1.5 text-primary-gold/70 transition-colors hover:text-primary-gold">
              <LuCalendarPlus size={15} /> Fazer uma reserva
            </Link>
            <Link href="/cancelreserve" className="text-invalid-color/80 transition-colors hover:text-invalid-color">
              Cancelar reserva
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
