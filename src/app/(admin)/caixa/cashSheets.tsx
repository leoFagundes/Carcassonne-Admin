"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LuDownload, LuFileSpreadsheet, LuFileUp, LuSheet, LuTriangleAlert, LuX } from "react-icons/lu";
import { useBackToClose } from "@/components/useBackToClose";
import { useAlert } from "@/contexts/alertProvider";
import { usePermissions } from "@/permissions/PermissionsProvider";
import CashRepository from "@/services/repositories/CashRepository";
import { dayTotals } from "@/caixa/calc";
import { monthLabel, monthOf } from "@/caixa/dates";
import { mainMonth, monthFromFileName, parseCashWorkbook, sameAsSaved, type ImportedDay, type InSheet } from "@/caixa/sheets";
import { buildCashWorkbook, workbookToSheets, type ExtraSheet } from "@/caixa/workbook";
import type { CashDay, CashSettings } from "@/caixa/types";
import { Btn } from "../mapa/ui";
import { brl, dayLabel, MonthPicker, Notice, useCashMonth, useMonthAttendance, useMonthDays } from "./cashShared";

/** Arquivo .xlsx → abas com os valores das células (linhas e colunas a partir de 0). */
async function readWorkbook(file: File): Promise<InSheet[]> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  return workbookToSheets(wb);
}

/** Planilha formatada do Caixa → download. */
async function downloadCash(args: { ym: string; settings: CashSettings; days: CashDay[]; extra?: ExtraSheet[] }, filename: string) {
  const ExcelJS = (await import("exceljs")).default;
  const buffer = await buildCashWorkbook(ExcelJS, args).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Bloco "Planilhas" do mês: modelo em branco, exportação (no formato do
 * modelo, mais as abas de resumo) e importação com prévia.
 */
export default function CashSheets({
  ym,
  current,
  settings,
  days,
  locked,
  summarySheets,
}: {
  ym: string;
  current: string;
  settings: CashSettings;
  days: CashDay[];
  locked: boolean;
  /** Abas de resumo do mês (vão junto na exportação). */
  summarySheets: () => ExtraSheet[];
}) {
  const { addAlert } = useAlert();
  const { can } = usePermissions();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; sheets: InSheet[] } | null>(null);
  const [reading, setReading] = useState(false);

  const download = async (kind: "modelo" | "export") => {
    try {
      if (kind === "modelo") await downloadCash({ ym, settings, days: [] }, `modelo-caixa-${ym}.xlsx`);
      else await downloadCash({ ym, settings, days, extra: summarySheets() }, `caixa-${ym}.xlsx`);
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível gerar a planilha. Tente novamente.", { tone: "error" });
    }
  };

  const pick = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (!/\.xlsx$/i.test(chosen.name)) return addAlert("Use um arquivo .xlsx (Excel). No Google Planilhas: Arquivo → Fazer download → Microsoft Excel.", { tone: "error" });
    setReading(true);
    try {
      setFile({ name: chosen.name, sheets: await readWorkbook(chosen) });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível ler a planilha. Confira se o arquivo abre no Excel.", { tone: "error" });
    } finally {
      setReading(false);
    }
  };

  return (
    <section className="flex flex-col gap-3 rounded-2xl border border-primary-gold/15 bg-secondary-black/40 p-4">
      <header className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-primary-gold/25 bg-primary-gold/10 text-primary-gold">
          <LuSheet size={17} />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="text-sm font-semibold text-primary-gold">Planilhas</span>
          <span className="text-[11px] leading-snug text-primary-gold/50">
            Modelo em branco para preencher, exportação do mês no mesmo formato e importação (do modelo ou da planilha antiga de fechamento).
          </span>
        </span>
      </header>
      <div className="flex flex-wrap gap-2">
        <Btn onClick={() => void download("modelo")} title={`Modelo em branco de ${monthLabel(ym)}`}>
          <LuDownload size={13} /> Baixar modelo
        </Btn>
        <Btn onClick={() => void download("export")} disabled={days.length === 0}>
          <LuFileSpreadsheet size={13} /> Exportar o mês
        </Btn>
        {can("caixa.lancar") && (
          <Btn tone="primary" onClick={() => inputRef.current?.click()} disabled={reading}>
            <LuFileUp size={13} /> {reading ? "Lendo…" : "Importar planilha"}
          </Btn>
        )}
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="hidden"
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
      </div>
      {file && <ImportDialog file={file} settings={settings} fallbackMonth={ym} current={current} onClose={() => setFile(null)} />}
      {locked && <span className="text-[11px] text-primary-gold/45">Mês travado: a importação para {monthLabel(ym)} fica bloqueada.</span>}
    </section>
  );
}

type Status = "new" | "same" | "changed";

function ImportDialog({
  file,
  settings,
  fallbackMonth,
  current,
  onClose,
}: {
  file: { name: string; sheets: InSheet[] };
  settings: CashSettings;
  fallbackMonth: string;
  current: string;
  onClose: () => void;
}) {
  const { addAlert } = useAlert();
  const [oldMonth, setOldMonth] = useState(() => {
    const guess = monthFromFileName(file.name, Number(current.slice(0, 4)));
    return guess && guess <= current ? guess : fallbackMonth;
  });
  const parsed = useMemo(() => parseCashWorkbook(file.sheets, settings, oldMonth), [file, settings, oldMonth]);
  const target = parsed.format === "antiga" ? oldMonth : (mainMonth(parsed.days) ?? fallbackMonth);
  const inMonth = parsed.days.filter((d) => monthOf(d.date) === target);
  const outside = parsed.days.length - inMonth.length;
  const saved = useMonthDays(target);
  const month = useCashMonth(target);
  const attendance = useMonthAttendance(target);
  const [replace, setReplace] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  useBackToClose(true, () => (progress ? false : onClose()), { esc: false });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !progress && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, progress]);

  const rows = inMonth.map((imported) => {
    const previous = saved.data.find((d) => d.date === imported.date) ?? null;
    // Clientes que já existiam no dia: do fechamento salvo ou anotados antes (Reservas)
    const before = previous ? previous.customers : (attendance.data.get(imported.date) ?? 0);
    // Planilha sem clientes no dia: fica o número que já existia
    const day = { ...imported, customers: imported.customers || before };
    const status: Status = !previous ? "new" : sameAsSaved(day, previous) ? "same" : "changed";
    return {
      day,
      previous,
      status,
      total: dayTotals({ ...day }).total,
      customersBefore: before > 0 && day.customers !== before ? before : null,
      keptCustomers: !imported.customers && before > 0,
    };
  });
  const toSave = rows.filter((r) => r.status === "new" || (replace && r.status === "changed"));
  const changed = rows.filter((r) => r.status === "changed").length;
  const locked = month.data.locked === true;
  const loading = saved.loading || month.loading || attendance.loading;
  const customersChanged = toSave.filter((r) => r.customersBefore !== null).length;
  const customersKept = rows.filter((r) => r.keptCustomers).length;

  const run = async () => {
    setProgress({ done: 0, total: toSave.length });
    let done = 0;
    for (const { day, previous } of toSave) {
      try {
        const { staffGuessed, ...data } = day as ImportedDay;
        void staffGuessed;
        await CashRepository.saveDay(data, previous);
      } catch (error) {
        console.error(error);
        setProgress(null);
        addAlert(`Parou em ${dayLabel(day.date)}: não foi possível gravar.${done ? ` ${done} ${done === 1 ? "dia gravado" : "dias gravados"} antes.` : ""}`, { tone: "error" });
        return;
      }
      done++;
      setProgress({ done, total: toSave.length });
    }
    addAlert(`${done} ${done === 1 ? "dia importado" : "dias importados"} em ${monthLabel(target)}.`, { tone: "success" });
    onClose();
  };

  const badge: Record<Status, string> = {
    new: "border-emerald-400/40 text-emerald-300",
    same: "border-primary-gold/15 text-primary-gold/40",
    changed: "border-[#ff9a3c]/50 text-[#ff9a3c]",
  };
  const badgeText: Record<Status, string> = { new: "novo", same: "igual", changed: "diferente" };

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-4 backdrop-blur-[3px]" onClick={() => !progress && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Importar planilha"
        onClick={(e) => e.stopPropagation()}
        className="modal-skin flex max-h-[90dvh] w-full max-w-2xl flex-col gap-3 rounded-2xl border border-primary-gold/25 bg-primary-black p-5 shadow-card"
      >
        <header className="flex items-start gap-3">
          <span className="flex min-w-0 flex-1 flex-col">
            <h2 className="text-base font-bold text-primary-gold">Importar planilha</h2>
            <span className="truncate text-xs text-primary-gold/50">
              {file.name} ·{" "}
              {parsed.format === "caixa" ? "modelo do Caixa" : parsed.format === "antiga" ? "planilha antiga de fechamento" : "formato não reconhecido"}
            </span>
          </span>
          <button type="button" onClick={onClose} disabled={!!progress} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-lg text-primary-gold/55 hover:text-primary-gold disabled:opacity-30 cursor-pointer">
            <LuX size={16} />
          </button>
        </header>

        {parsed.format === "antiga" && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-primary-gold/[0.05] px-3 py-2">
            <span className="text-xs text-primary-gold/70">Mês desta planilha:</span>
            <MonthPicker value={oldMonth} onChange={setOldMonth} max={current} />
          </div>
        )}

        {parsed.warnings.length > 0 && (
          <Notice tone="warn">
            <ul className="flex flex-col gap-0.5">
              {parsed.warnings.slice(0, 6).map((w) => (
                <li key={w}>{w}</li>
              ))}
              {parsed.warnings.length > 6 && <li>… e mais {parsed.warnings.length - 6} avisos.</li>}
            </ul>
          </Notice>
        )}
        {outside > 0 && (
          <Notice tone="warn">
            {outside} {outside === 1 ? "dia é" : "dias são"} de outro mês e {outside === 1 ? "fica" : "ficam"} de fora. A importação é de um mês por vez ({monthLabel(target)}).
          </Notice>
        )}
        {locked && <Notice tone="error">{monthLabel(target)} está travado: destrave o mês (aba Mês) para importar.</Notice>}

        {parsed.format && !loading && rows.length === 0 && <Notice>Nenhum dia com valores encontrado para {monthLabel(target)}.</Notice>}
        {loading && parsed.format && <p className="py-4 text-center text-xs text-primary-gold/50">Conferindo os dias já fechados…</p>}

        {!loading && rows.length > 0 && (
          <>
            <div className="min-h-0 flex-1 overflow-y-auto rounded-xl border border-primary-gold/10">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-primary-black">
                  <tr className="text-left text-[10px] uppercase tracking-wider text-primary-gold/45">
                    <th className="px-3 py-2 font-semibold">Dia</th>
                    <th className="px-3 py-2 text-right font-semibold">Total</th>
                    <th className="px-3 py-2 text-right font-semibold">Repique</th>
                    <th className="px-3 py-2 text-right font-semibold">Clientes</th>
                    <th className="px-3 py-2 font-semibold">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const { day, status, total, previous } = r;
                    return (
                    <tr key={day.date} className="border-t border-primary-gold/[0.07] text-primary-gold/80">
                      <td className="whitespace-nowrap px-3 py-1.5">
                        {dayLabel(day.date)}
                        {day.staffGuessed && day.repique > 0 && <span title="Equipe do dia da semana (a planilha não diz quem trabalhou)" className="ml-1 text-primary-gold/35">*</span>}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{brl(total)}</td>
                      <td className="px-3 py-1.5 text-right tabular-nums">{brl(day.repique)}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-right tabular-nums">
                        {day.customers || "—"}
                        {status !== "same" && r.customersBefore !== null && (
                          <span className="ml-1 text-[10px] text-[#ffbd80]" title="Número de clientes que já estava anotado para este dia">
                            antes {r.customersBefore}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5">
                        <span className={`rounded-full border px-2 py-0.5 text-[10px] ${badge[status]}`}>{badgeText[status]}</span>
                        {status === "changed" && previous && (
                          <span className="ml-1.5 text-[10px] text-primary-gold/40">hoje {brl(dayTotals(previous).total)}</span>
                        )}
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.some((r) => r.day.repique > 0 && r.day.staff.length === 0) && (
              <Notice tone="warn">
                {rows.filter((r) => r.day.repique > 0 && r.day.staff.length === 0).length} dia(s) com repique ficam sem ninguém na divisão (nenhuma pessoa da equipe
                trabalha nesse dia da semana). Cadastre a equipe em Caixa → Configurações antes de importar, ou marque a equipe depois em Fechar o dia.
              </Notice>
            )}
            {customersChanged > 0 && (
              <Notice tone="warn">
                Em {customersChanged} {customersChanged === 1 ? "dia" : "dias"}, o número de clientes da planilha é diferente do que já estava anotado (aparece
                como &quot;antes&quot;). Ao importar, vale o da planilha.
              </Notice>
            )}
            {customersKept > 0 && (
              <p className="text-[11px] text-primary-gold/45">
                {customersKept} {customersKept === 1 ? "dia está" : "dias estão"} sem clientes na planilha e {customersKept === 1 ? "fica" : "ficam"} com o número
                que já estava anotado.
              </p>
            )}
            {rows.some((r) => r.day.staffGuessed && r.day.repique > 0) && (
              <p className="text-[11px] text-primary-gold/45">* Equipe do dia da semana (Caixa → Configurações); dá para corrigir depois em Fechar o dia.</p>
            )}
            {changed > 0 && (
              <label className="flex items-center gap-2 text-xs text-primary-gold/75 cursor-pointer">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="accent-[#e6c56b]" />
                Substituir {changed === 1 ? "o dia já fechado que está diferente" : `os ${changed} dias já fechados que estão diferentes`} (a versão atual fica no histórico)
              </label>
            )}
          </>
        )}

        <footer className="flex flex-wrap items-center justify-end gap-2">
          {progress ? (
            <span className="mr-auto flex items-center gap-2 text-xs text-primary-gold/70">
              Gravando {progress.done} de {progress.total}… não feche esta tela
            </span>
          ) : (
            toSave.length === 0 &&
            rows.length > 0 && (
              <span className="mr-auto flex items-center gap-1.5 text-xs text-primary-gold/50">
                <LuTriangleAlert size={13} /> Nada novo para gravar.
              </span>
            )
          )}
          <Btn tone="ghost" onClick={onClose} disabled={!!progress}>
            Cancelar
          </Btn>
          <Btn tone="primary" onClick={() => void run()} disabled={!!progress || loading || locked || toSave.length === 0}>
            <LuFileUp size={13} /> {toSave.length > 1 ? `Importar ${toSave.length} dias` : "Importar"}
          </Btn>
        </footer>
      </div>
    </div>
  );
}
