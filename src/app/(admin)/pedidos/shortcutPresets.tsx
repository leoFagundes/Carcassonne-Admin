"use client";

/**
 * Configurações salvas dos atalhos (com nome), dentro da ajuda dos atalhos.
 * Salvar guarda os atalhos de agora; trocar um atalho depois muda só os do
 * pub, não a salva: para atualizar a salva, "Salvar por cima". "Usar" põe a
 * salva no pub todo e "Voltar ao padrão" volta aos atalhos de fábrica.
 * Tudo que mexe pede confirmação, na própria linha.
 */
import { useEffect, useRef, useState } from "react";
import { LuBookmark, LuCheck, LuRotateCcw, LuSave, LuTrash2 } from "react-icons/lu";
import { deletePreset, newPresetId, savePreset, subscribeShortcutPresets } from "@/services/repositories/ShortcutsRepository";
import { PRESET_NAME_MAX, presetInUse, presetNameProblem, sameBindings, type Bindings, type ShortcutPreset } from "@/pedidos/shortcuts";

type Ask = { kind: "usar" | "porCima" | "apagar"; preset: ShortcutPreset } | { kind: "padrao" };

const btn = "h-8 cursor-pointer rounded-lg px-2.5 text-xs transition-colors";
const when = (ms: number | null) =>
  ms ? new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "";

export default function ShortcutPresets({
  current,
  canEdit,
  by,
  onUse,
}: {
  /** Os atalhos trocados do pub agora (o resto é o padrão). */
  current: Partial<Bindings>;
  canEdit: boolean;
  by: string;
  /** Põe estes atalhos no pub todo; devolve o erro (ou null). */
  onUse: (bindings: Partial<Bindings>) => Promise<string | null>;
}) {
  const [presets, setPresets] = useState<ShortcutPreset[] | null>(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState("");
  const [ask, setAsk] = useState<Ask | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const nameRef = useRef<HTMLInputElement>(null);
  const yesRef = useRef<HTMLButtonElement>(null);

  useEffect(
    () =>
      subscribeShortcutPresets(setPresets, (e) => {
        console.warn("Configurações salvas indisponíveis:", e.message);
        setPresets([]);
      }),
    [],
  );
  useEffect(() => {
    if (naming) nameRef.current?.focus();
  }, [naming]);
  useEffect(() => {
    if (ask) yesRef.current?.focus();
  }, [ask]);
  useEffect(() => {
    if (!done) return;
    const t = setTimeout(() => setDone(""), 4000);
    return () => clearTimeout(t);
  }, [done]);

  const list = presets ?? [];
  const inUse = presetInUse(current, list);
  const isDefault = sameBindings(current, {});
  const unsaved = !isDefault && !inUse;
  const nameOf = (id: string | null) => list.find((p) => p.id === id)?.name ?? "";

  /**
   * Roda a ação sem esperar o site (como as trocas de atalho): a lista já
   * muda na hora; o "salvo" aparece quando o site confirma, e o erro se não der.
   */
  const run = (action: () => Promise<unknown>, ok: string) => {
    setError("");
    setDone("");
    setAsk(null);
    action()
      .then((failed) => (typeof failed === "string" ? setError(failed) : setDone(ok)))
      .catch((e) => {
        console.error("Erro nas configurações salvas:", e);
        setError("Não deu para salvar no site. Confira a internet (e se as regras do banco já foram publicadas).");
      });
  };

  const create = () => {
    const problem = presetNameProblem(name, list);
    if (problem) return setError(problem);
    run(() => savePreset(newPresetId(), name, current, by), `Salva como “${name.trim()}”.`);
    setNaming(false);
    setName("");
  };

  const confirmAsk = () => {
    if (!ask) return;
    if (ask.kind === "padrao") return run(() => onUse({}), "Atalhos de volta ao padrão no pub todo.");
    const p = ask.preset;
    if (ask.kind === "usar") return run(() => onUse(p.bindings), `Agora vale “${p.name}” no pub todo.`);
    if (ask.kind === "porCima") return run(() => savePreset(p.id, p.name, current, by), `“${p.name}” atualizada com os atalhos de agora.`);
    run(() => deletePreset(p.id), `“${p.name}” apagada.`);
  };

  const question = (a: Ask): string => {
    const lose = unsaved ? " Os atalhos de agora não estão salvos em nenhuma configuração e vão se perder." : "";
    if (a.kind === "padrao") return `Voltar todos os atalhos ao padrão, no pub todo?${lose}`;
    if (a.kind === "usar") return `Trocar os atalhos do pub todo pelos de “${a.preset.name}”?${lose}`;
    if (a.kind === "porCima") return `Guardar os atalhos de agora em “${a.preset.name}”? O que estava salvo nela antes se perde.`;
    return `Apagar “${a.preset.name}”? Os atalhos em uso não mudam.`;
  };
  const yesLabel = (a: Ask) => (a.kind === "padrao" ? "Sim, voltar" : a.kind === "usar" ? "Sim, usar" : a.kind === "porCima" ? "Sim, salvar por cima" : "Sim, apagar");

  const confirmBox = (a: Ask) => (
    <div
      role="alertdialog"
      aria-label="Confirmar"
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        setAsk(null);
      }}
      className="flex flex-col gap-2.5 rounded-lg border border-orange-400/40 bg-orange-400/[0.08] p-3 text-xs text-orange-100"
    >
      <p className="leading-relaxed">{question(a)}</p>
      <div className="flex flex-wrap gap-2">
        <button
          ref={yesRef}
          type="button"
          onClick={confirmAsk}
          className="h-9 cursor-pointer rounded-lg bg-orange-300 px-3 text-xs font-semibold text-primary-black hover:bg-orange-200"
        >
          {yesLabel(a)}
        </button>
        <button type="button" onClick={() => setAsk(null)} className="h-9 cursor-pointer rounded-lg px-3 text-xs text-orange-100/80 hover:text-orange-100">
          Cancelar
        </button>
      </div>
    </div>
  );

  if (!canEdit && !list.length) return null;

  return (
    <section className="flex flex-col gap-2" aria-label="Configurações salvas">
      <h3 className="text-[11px] font-semibold uppercase tracking-widest text-primary-gold/70">Configurações salvas</h3>
      <p className="text-xs text-primary-gold/60" role="status">
        {"Agora: "}
        {isDefault ? (
          <strong className="text-primary-gold/85">padrão</strong>
        ) : inUse ? (
          <strong className="text-primary-gold/85">igual a “{nameOf(inUse)}”</strong>
        ) : (
          <>
            <strong className="text-sky-200">não está salva</strong>
            {canEdit ? " (trocas feitas depois de salvar não mudam a salva: use Salvar por cima ou salve uma nova)" : ""}
          </>
        )}
        .
      </p>

      {presets === null ? (
        <p className="text-xs text-primary-gold/60">Carregando…</p>
      ) : list.length === 0 ? (
        <p className="text-xs text-primary-gold/60">Nenhuma salva ainda. Salve a configuração atual para poder voltar a ela depois.</p>
      ) : (
        <ul className="flex flex-col divide-y divide-primary-gold/10 rounded-xl border border-primary-gold/15">
          {list.map((p) => {
            const active = p.id === inUse;
            const asking = ask && ask.kind !== "padrao" && ask.preset.id === p.id ? ask : null;
            return (
              <li key={p.id} className={`flex flex-col gap-2 px-3 py-2 ${active ? "bg-emerald-400/[0.06]" : ""}`}>
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <LuBookmark size={13} className={`shrink-0 ${active ? "text-emerald-300" : "text-primary-gold/50"}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-primary-gold/90">{p.name}</span>
                    <span className="block text-[11px] text-primary-gold/50">
                      Salva{p.by ? ` por ${p.by}` : ""}
                      {p.savedAt ? `, ${when(p.savedAt)}` : ""}
                    </span>
                  </span>
                  {active && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-emerald-300/40 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                      <LuCheck size={11} /> Em uso
                    </span>
                  )}
                  {canEdit && !active && (
                    <button type="button" onClick={() => (setAsk({ kind: "usar", preset: p }), setError(""))} className={`${btn} font-semibold text-primary-gold hover:bg-primary-gold/10`} aria-label={`Usar a configuração ${p.name}`}>
                      Usar
                    </button>
                  )}
                  {canEdit && !active && (
                    <button type="button" onClick={() => (setAsk({ kind: "porCima", preset: p }), setError(""))} className={`${btn} text-primary-gold/60 hover:text-primary-gold`} aria-label={`Salvar os atalhos de agora por cima de ${p.name}`}>
                      Salvar por cima
                    </button>
                  )}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => (setAsk({ kind: "apagar", preset: p }), setError(""))}
                      className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-primary-gold/50 hover:text-orange-300"
                      aria-label={`Apagar a configuração ${p.name}`}
                      title="Apagar"
                    >
                      <LuTrash2 size={13} />
                    </button>
                  )}
                </div>
                {asking && confirmBox(asking)}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit &&
        (naming ? (
          <form
            onSubmit={(e) => (e.preventDefault(), create())}
            onKeyDown={(e) => {
              if (e.key !== "Escape") return;
              e.preventDefault();
              e.stopPropagation();
              setNaming(false);
              setError("");
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              ref={nameRef}
              value={name}
              onChange={(e) => (setName(e.target.value), setError(""))}
              maxLength={PRESET_NAME_MAX + 10}
              placeholder="Nome (ex.: Sábado à noite)"
              aria-label="Nome da configuração"
              className="h-9 min-w-0 flex-1 rounded-lg border border-primary-gold/30 bg-primary-black/60 px-3 text-sm text-primary-gold placeholder:text-primary-gold/40 focus:border-primary-gold/70 focus:outline-none"
            />
            <button type="submit" className="h-9 cursor-pointer rounded-lg bg-primary-gold px-3 text-xs font-semibold text-primary-black hover:bg-primary-gold/90">
              Salvar
            </button>
            <button type="button" onClick={() => (setNaming(false), setError(""))} className="h-9 cursor-pointer rounded-lg px-3 text-xs text-primary-gold/60 hover:text-primary-gold">
              Cancelar
            </button>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => (setNaming(true), setAsk(null), setError(""))}
              className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-primary-gold/30 px-3 text-xs font-semibold text-primary-gold hover:border-primary-gold/60"
            >
              <LuSave size={13} /> Salvar a configuração atual
            </button>
            {!isDefault && (
              <button
                type="button"
                onClick={() => (setAsk({ kind: "padrao" }), setNaming(false), setError(""))}
                className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-3 text-xs text-primary-gold/60 hover:text-primary-gold"
              >
                <LuRotateCcw size={13} /> Voltar ao padrão
              </button>
            )}
          </div>
        ))}
      {ask?.kind === "padrao" && confirmBox(ask)}
      {error && (
        <span role="alert" className="text-xs text-orange-300">
          {error}
        </span>
      )}
      {done && (
        <span role="status" className="flex items-center gap-1.5 text-xs text-emerald-300">
          <LuCheck size={12} /> {done}
        </span>
      )}
    </section>
  );
}
