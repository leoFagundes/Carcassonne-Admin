"use client";

/**
 * Imprimir aviso (Ao vivo): um texto livre que sai na impressora do setor, para
 * deixar na cozinha ou no bar ("Mesa 7 mudou para a 1", "Acabou o abacaxi").
 * Os últimos avisos deste aparelho ficam embaixo, para repetir com um toque.
 * Ctrl+Enter imprime; Enter pula linha.
 */
import { useEffect, useState } from "react";
import { LuPrinter } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import { cleanNotice, MAX_NOTICE } from "@/pedidos/notice";
import BottomSheet from "../lancar/bottomSheet";
import SectorPick, { useSectorPick } from "./sectorPick";

const RECENT_KEY = "aviso-recentes";
const MAX_RECENT = 5;

type Props = {
  sectors: string[];
  onSend: (text: string, sectors: string[]) => Promise<unknown>;
  onClose: () => void;
};

export default function NoticeSheet({ sectors, onSend, onClose }: Props) {
  const { addAlert } = useAlert();
  const [text, setText] = useState("");
  const [picked, toggle] = useSectorPick("aviso-setores", sectors, true);
  const [recents, setRecents] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    try {
      const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
      if (Array.isArray(raw)) setRecents(raw.filter((s): s is string => typeof s === "string").slice(0, MAX_RECENT));
    } catch {
      // guardado estragado: começa vazio
    }
  }, []);

  async function send() {
    const clean = cleanNotice(text);
    if (busy) return;
    if (!clean) return setErr("Escreva o aviso.");
    if (!picked.length) return setErr("Escolha onde imprimir.");
    setBusy(true);
    setErr("");
    try {
      await onSend(clean, picked);
      localStorage.setItem(RECENT_KEY, JSON.stringify([clean, ...recents.filter((r) => r !== clean)].slice(0, MAX_RECENT)));
      addAlert(`Aviso enviado para ${picked.join(" e ")}.`);
      onClose();
    } catch (e) {
      console.error("Erro ao imprimir o aviso:", e);
      setErr("Não foi possível enviar o aviso. Confira a internet e tente de novo.");
      setBusy(false);
    }
  }

  return (
    <BottomSheet
      title="Imprimir aviso"
      onClose={onClose}
      autoFocus="textarea"
      footer={
        <div className="flex flex-col gap-2">
          {err && <p role="alert" className="text-sm text-orange-200">{err}</p>}
          <button
            type="button"
            onClick={() => void send()}
            disabled={busy}
            className="flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary-gold text-base font-bold text-primary-black transition hover:brightness-105 disabled:opacity-50"
          >
            <LuPrinter size={17} aria-hidden /> {busy ? "Enviando…" : "Imprimir"}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setErr("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void send();
            }
          }}
          rows={4}
          maxLength={MAX_NOTICE}
          aria-label="Texto do aviso"
          placeholder="Ex.: Mesa 7 mudou para a mesa 1"
          className="w-full resize-none rounded-xl border border-primary-gold/30 bg-primary-black/60 px-3 py-2.5 text-base text-primary-gold outline-none placeholder:text-primary-gold/45 focus:border-primary-gold"
        />
        <SectorPick sectors={sectors} value={picked} onToggle={toggle} label="Onde imprimir" />
        {recents.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-primary-gold/85">Últimos avisos</span>
            <div className="flex flex-col gap-1.5">
              {recents.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setText(r);
                    setErr("");
                  }}
                  className="min-h-10 w-full cursor-pointer truncate rounded-lg border border-primary-gold/15 px-3 py-2 text-left text-sm text-primary-gold/85 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
                >
                  {r.replace(/\n/g, " · ")}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
