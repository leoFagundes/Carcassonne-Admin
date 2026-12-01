"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { LuCalendarPlus, LuMailQuestion, LuSearch } from "react-icons/lu";
import { FiSkipBack } from "react-icons/fi";
import Button from "@/components/button";
import Input from "@/components/input";
import Loader from "@/components/loader";
import DeviceReservesPanel from "@/components/reserves/deviceReservesPanel";
import ReserveCard from "@/components/reserves/reserveCard";
import { todaySP } from "@/rental/dates";
import { rememberReserve } from "@/reserves/deviceReserves";
import type { PublicReserve } from "@/reserves/publicReserve";
import { reserveApi } from "@/services/reserveApi";

type Search = { status: "idle" } | { status: "searching" } | { status: "done"; list: PublicReserve[] } | { status: "error"; message: string };

/** Minhas reservas: as deste aparelho e a consulta por e-mail + telefone (de qualquer aparelho). */
export default function MyReservesPage() {
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [search, setSearch] = useState<Search>({ status: "idle" });
  const [kept, setKept] = useState<Set<string>>(new Set());
  const today = todaySP();

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || phone.replace(/\D/g, "").length < 8) {
      setSearch({ status: "error", message: "Preencha o e-mail e o telefone usados na reserva." });
      return;
    }
    setSearch({ status: "searching" });
    const res = await reserveApi.find(email, phone);
    setSearch(res.ok ? { status: "done", list: res.data.reserves } : { status: "error", message: res.message });
  };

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
            <h1 className="mr-title font-cinzel text-center text-xl uppercase tracking-widest sm:text-2xl">Minhas reservas</h1>
            <p className="text-center text-xs text-primary-gold/55">Confira se a sua reserva está confirmada.</p>
          </div>

          <DeviceReservesPanel title="Neste aparelho" showMoreLink={false} />

          <form onSubmit={onSubmit} className="flex w-full flex-col gap-4 rounded-xl border border-primary-gold/20 bg-secondary-black/60 p-5">
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-2 text-sm font-semibold">
                <LuSearch size={15} /> Consultar pelo e-mail e telefone
              </span>
              <span className="text-xs leading-relaxed text-primary-gold/55">Use os mesmos que você informou ao reservar. Funciona em qualquer celular ou computador.</span>
            </div>
            <Input label="E-mail" placeholder="seu@email.com" type="email" autoComplete="email" inputMode="email" value={email} setValue={(e) => setEmail(e.target.value)} />
            <Input label="Telefone" placeholder="(61) 99999-9999" type="tel" autoComplete="tel" inputMode="tel" value={phone} setValue={(e) => setPhone(e.target.value)} />
            <Button type="submit" disabled={search.status === "searching"}>
              {search.status === "searching" ? <Loader /> : "Consultar"}
            </Button>

            {search.status === "error" && <p className="text-center text-sm text-invalid-color">{search.message}</p>}
            {search.status === "done" &&
              (search.list.length === 0 ? (
                <p className="text-center text-sm leading-relaxed text-primary-gold/60">
                  Não encontramos reservas de hoje em diante com esse e-mail e telefone. Confira se digitou igual ao da reserva ou fale com a gente pelo WhatsApp.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {search.list.map((r) => (
                    <div key={r.id} className="flex flex-col gap-1">
                      <ReserveCard r={r} today={today} />
                      <button
                        type="button"
                        disabled={kept.has(r.id)}
                        onClick={() => {
                          rememberReserve({ id: r.id, date: r.date });
                          setKept((s) => new Set(s).add(r.id));
                        }}
                        className="self-end text-[11px] text-primary-gold/50 transition-colors hover:text-primary-gold disabled:text-emerald-300/80"
                      >
                        {kept.has(r.id) ? "Guardada neste aparelho ✓" : "Guardar neste aparelho"}
                      </button>
                    </div>
                  ))}
                </div>
              ))}
          </form>

          <div className="flex w-full items-start gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/30 p-4 text-xs leading-relaxed text-primary-gold/60">
            <LuMailQuestion size={18} className="mt-0.5 shrink-0 text-primary-gold/70" />
            <span>
              <strong className="text-primary-gold/85">Não achou o e-mail de confirmação?</strong> Ele pode ter caído no <strong>Spam</strong>, no <strong>Lixo eletrônico</strong> ou na
              aba <strong>Promoções</strong> do Gmail. Procure por &quot;Carcassonne&quot;.
            </span>
          </div>

          <Link href="/reserve" className="flex items-center gap-1.5 text-sm text-primary-gold/70 transition-colors hover:text-primary-gold">
            <LuCalendarPlus size={15} /> Fazer uma reserva
          </Link>
        </div>
      </div>
    </>
  );
}
