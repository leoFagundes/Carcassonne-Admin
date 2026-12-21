"use client";

/**
 * Pedidos → Impressão → Computadores do pub → "Gerenciar impressoras": muda as
 * impressoras de um computador pelo site (programa 0.6.0+). O site manda a
 * lista inteira desejada; o programa aplica sozinho (se ninguém mexeu nele
 * enquanto isso) e responde no sinal de vida. "Como sai o papel" fica só no
 * programa.
 */
import { useMemo, useState } from "react";
import { LuArrowDown, LuArrowUp, LuPlus, LuPrinter, LuTrash2 } from "react-icons/lu";
import {
  ALL_SECTORS,
  MAX_PRINTERS,
  printerProblem,
  toRemote,
  type AgentManage,
  type PrinterKind,
  type RemotePrinter,
} from "@/pedidos/agentPrinters";

const inputCls =
  "h-9 rounded-lg border border-primary-gold/20 bg-primary-black/50 px-2.5 text-sm text-primary-gold placeholder:text-primary-gold/35 focus:border-primary-gold/60 focus:outline-none disabled:opacity-50";
const chipCls = (on: boolean) =>
  `h-8 cursor-pointer rounded-lg border px-2.5 text-xs font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold ${
    on ? "border-primary-gold/60 bg-primary-gold/15 text-primary-gold" : "border-primary-gold/15 text-primary-gold/60 hover:text-primary-gold/85"
  }`;
const iconBtn =
  "flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-primary-gold/15 text-primary-gold/65 transition-colors hover:border-primary-gold/45 hover:text-primary-gold disabled:cursor-default disabled:opacity-30 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-gold";

const same = (a: { printers: RemotePrinter[]; paused: boolean }, b: { printers: RemotePrinter[]; paused: boolean }) =>
  a.paused === b.paused && JSON.stringify(a.printers.map(toRemote)) === JSON.stringify(b.printers.map(toRemote));

function PrinterEditor({
  printer,
  index,
  count,
  sectors,
  windowsPrinters,
  onChange,
  onMove,
  onRemove,
}: {
  printer: RemotePrinter;
  index: number;
  count: number;
  sectors: string[];
  windowsPrinters: string[];
  onChange: (p: RemotePrinter) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}) {
  const set = (patch: Partial<RemotePrinter>) => onChange({ ...printer, ...patch });
  const toggleSector = (s: string) => set({ sectors: printer.sectors.includes(s) ? printer.sectors.filter((x) => x !== s) : [...printer.sectors, s] });
  // Setor que a impressora atende mas saiu da aba Setores: continua visível para dar para tirar
  const sectorOptions = [...sectors, ...printer.sectors.filter((s) => s !== ALL_SECTORS && !sectors.includes(s))];
  const windowsOptions = printer.windowsName && !windowsPrinters.includes(printer.windowsName) ? [printer.windowsName, ...windowsPrinters] : windowsPrinters;
  const problem = printerProblem(printer);
  const label = printer.name.trim() || "Impressora";

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-primary-gold/15 bg-primary-black/35 p-3" aria-label={`Impressora ${label}`}>
      <div className="flex flex-wrap items-center gap-2">
        <LuPrinter size={15} className="shrink-0 text-primary-gold/60" />
        <input
          value={printer.name}
          onChange={(e) => set({ name: e.target.value.slice(0, 40) })}
          aria-label="Nome da impressora"
          placeholder="Nome (ex.: Bar)"
          className={`${inputCls} min-w-0 flex-1`}
        />
        <button type="button" className={iconBtn} disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Subir ${label}`} title="Subir">
          <LuArrowUp size={14} />
        </button>
        <button type="button" className={iconBtn} disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Descer ${label}`} title="Descer">
          <LuArrowDown size={14} />
        </button>
        <button
          type="button"
          className={`${iconBtn} hover:border-invalid-color/60 hover:text-invalid-color`}
          onClick={onRemove}
          aria-label={`Tirar ${label}`}
          title="Tirar esta impressora"
        >
          <LuTrash2 size={14} />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div role="radiogroup" aria-label={`Conexão de ${label}`} className="flex rounded-lg border border-primary-gold/15 bg-primary-black/40 p-0.5">
          {(["windows", "rede"] as PrinterKind[]).map((k) => (
            <button key={k} type="button" role="radio" aria-checked={printer.kind === k} onClick={() => set({ kind: k })} className={`${chipCls(printer.kind === k)} border-transparent`}>
              {k === "windows" ? "Instalada no Windows" : "Na rede (IP)"}
            </button>
          ))}
        </div>
        {printer.kind === "windows" ? (
          windowsOptions.length ? (
            <select
              value={printer.windowsName}
              onChange={(e) => set({ windowsName: e.target.value })}
              aria-label={`Impressora do Windows para ${label}`}
              className={`${inputCls} min-w-0 max-w-full flex-1`}
            >
              {!printer.windowsName && <option value="">Escolha a impressora…</option>}
              {windowsOptions.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs text-orange-300/85">O computador não informou nenhuma impressora instalada no Windows.</span>
          )
        ) : (
          <>
            <input
              value={printer.ip}
              onChange={(e) => set({ ip: e.target.value.replace(/[^\d.]/g, "").slice(0, 15) })}
              inputMode="decimal"
              aria-label={`IP de ${label}`}
              placeholder="192.168.0.50"
              className={`${inputCls} w-36`}
            />
            <input
              value={String(printer.port)}
              onChange={(e) => set({ port: Number(e.target.value.replace(/\D/g, "").slice(0, 5)) || 0 })}
              inputMode="numeric"
              aria-label={`Porta de ${label}`}
              placeholder="9100"
              className={`${inputCls} w-20`}
            />
          </>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-xs text-primary-gold/60">Setores que esta impressora atende</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Setores de ${label}`}>
          {sectorOptions.map((s) => (
            <button key={s} type="button" aria-pressed={printer.sectors.includes(s)} onClick={() => toggleSector(s)} className={chipCls(printer.sectors.includes(s))}>
              {s}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={printer.sectors.includes(ALL_SECTORS)}
            onClick={() => toggleSector(ALL_SECTORS)}
            className={chipCls(printer.sectors.includes(ALL_SECTORS))}
            title="Atende qualquer setor que não tenha impressora própria"
          >
            Todos os outros
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div role="radiogroup" aria-label={`Largura do papel de ${label}`} className="flex items-center gap-1.5">
          <span className="text-xs text-primary-gold/60">Papel</span>
          {([58, 80] as const).map((w) => (
            <button key={w} type="button" role="radio" aria-checked={printer.width === w} onClick={() => set({ width: w })} className={chipCls(printer.width === w)}>
              {w} mm
            </button>
          ))}
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-primary-gold/75">
          <input type="checkbox" checked={printer.cut} onChange={(e) => set({ cut: e.target.checked })} className="h-4 w-4 accent-[#e6c56b]" />
          Cortar o papel no fim
        </label>
      </div>

      {problem && <p className="text-xs text-orange-300/90">{problem}</p>}
    </li>
  );
}

export default function AgentPrintersEditor({
  manage,
  paused,
  sectors,
  sending,
  onSend,
  onClose,
}: {
  manage: AgentManage;
  paused: boolean;
  sectors: string[];
  sending: boolean;
  /** Manda a lista desejada (com a chave da configuração vista ao abrir). */
  onSend: (change: { baseKey: string; printers: RemotePrinter[]; paused: boolean }) => void;
  onClose: () => void;
}) {
  // Foto do que o computador tinha ao abrir: é contra ela que o programa confere
  const [base, setBase] = useState(() => ({ key: manage.key, printers: manage.printers.map(toRemote), paused }));
  const [draft, setDraft] = useState(() => ({ printers: manage.printers.map(toRemote), paused }));
  const changedOnComputer = manage.key !== base.key;
  const dirty = !same(draft, base);
  const problems = useMemo(
    () => draft.printers.flatMap((p) => (printerProblem(p) ? [`${p.name.trim() || "Impressora"}: ${printerProblem(p)}`] : [])),
    [draft.printers],
  );

  const setPrinter = (i: number, p: RemotePrinter) => setDraft((d) => ({ ...d, printers: d.printers.map((x, j) => (j === i ? p : x)) }));
  const move = (i: number, dir: -1 | 1) =>
    setDraft((d) => {
      const list = [...d.printers];
      const j = i + dir;
      if (j < 0 || j >= list.length) return d;
      [list[i], list[j]] = [list[j], list[i]];
      return { ...d, printers: list };
    });
  const remove = (i: number) => setDraft((d) => ({ ...d, printers: d.printers.filter((_, j) => j !== i) }));
  const add = () =>
    setDraft((d) => ({
      ...d,
      printers: [
        ...d.printers,
        {
          id: crypto.randomUUID(),
          name: "",
          kind: manage.windowsPrinters.length ? "windows" : "rede",
          windowsName: "",
          ip: "",
          port: 9100,
          width: 80,
          sectors: [],
          cut: true,
        },
      ],
    }));
  const reload = () => {
    const fresh = { key: manage.key, printers: manage.printers.map(toRemote), paused };
    setBase(fresh);
    setDraft({ printers: fresh.printers, paused: fresh.paused });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-primary-gold/20 bg-secondary-black/60 p-3">
      {changedOnComputer && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg border border-orange-400/30 bg-orange-400/[0.06] px-3 py-2 text-xs text-orange-200/90">
          A configuração mudou no computador depois que esta tela abriu.
          <button type="button" onClick={reload} className="cursor-pointer font-semibold underline underline-offset-2">
            Carregar a de agora
          </button>
        </div>
      )}

      {draft.printers.length ? (
        <ul className="flex flex-col gap-2">
          {draft.printers.map((p, i) => (
            <PrinterEditor
              key={p.id}
              printer={p}
              index={i}
              count={draft.printers.length}
              sectors={sectors}
              windowsPrinters={manage.windowsPrinters}
              onChange={(np) => setPrinter(i, np)}
              onMove={(dir) => move(i, dir)}
              onRemove={() => remove(i)}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-lg border border-dashed border-orange-400/30 px-3 py-2 text-xs text-orange-300/85">
          Sem impressora, este computador não imprime nada: os pedidos ficam esperando na fila.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={add}
          disabled={draft.printers.length >= MAX_PRINTERS}
          className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3 text-xs font-semibold text-primary-gold/85 hover:border-primary-gold/55 disabled:cursor-default disabled:opacity-40"
        >
          <LuPlus size={14} /> Adicionar impressora
        </button>
        <label className="flex cursor-pointer items-center gap-2 text-xs text-primary-gold/75">
          <input type="checkbox" checked={draft.paused} onChange={(e) => setDraft((d) => ({ ...d, paused: e.target.checked }))} className="h-4 w-4 accent-[#e6c56b]" />
          Pausar a impressão neste computador
        </label>
      </div>

      <p className="text-[11px] leading-relaxed text-primary-gold/50">
        A ordem vale quando duas impressoras atendem o mesmo setor: sai na de cima. &quot;Como sai o papel&quot; (letra, espaços) continua no programa, em cada impressora.
      </p>

      {problems.length > 0 && (
        <ul className="flex flex-col gap-0.5 text-xs text-orange-300/90">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 cursor-pointer rounded-lg px-3 text-xs font-semibold text-primary-gold/65 hover:text-primary-gold">
          {dirty ? "Descartar" : "Fechar"}
        </button>
        <button
          type="button"
          disabled={!dirty || problems.length > 0 || sending || changedOnComputer}
          onClick={() => onSend({ baseKey: base.key, printers: draft.printers, paused: draft.paused })}
          className="h-9 cursor-pointer rounded-lg bg-primary-gold px-4 text-xs font-bold text-primary-black transition-opacity disabled:cursor-default disabled:opacity-40"
        >
          {sending ? "Mandando…" : "Mandar para o computador"}
        </button>
      </div>
    </div>
  );
}
