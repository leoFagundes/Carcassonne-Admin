"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LuAppWindow, LuBellOff, LuBellRing, LuExternalLink, LuEye, LuSparkles } from "react-icons/lu";
import { useAlert } from "@/contexts/alertProvider";
import GeneralConfigsRepository from "@/services/repositories/GeneralConfigsRepository ";
import type { SiteThemeId, SiteThemeStyle } from "@/types";
import {
  SITE_THEMES,
  SITE_THEME_STYLE_LABELS,
  describeReminderPeriod,
  type SiteThemeParts,
} from "@/utils/siteThemes";
import {
  draftChanges,
  draftParts,
  draftPayload,
  draftStyle,
  emptyDraft,
  withParts,
  withStyle,
  type SavedThemeState,
  type ThemeDraft,
} from "@/utils/siteThemeDraft";
import ThemeThumbnail from "@/components/siteTheme/ThemeThumbnail";
import {
  useSiteTheme,
  useSiteThemeReminders,
  useSiteThemeStyle,
} from "@/components/siteTheme/siteThemeContext";
import { Ink } from "@/components/siteTheme/ink";
import { ThemePicker } from "./themes/picker";
import { VersionPanel } from "./themes/version";
import { ReminderSection } from "./themes/reminders";
import { PreviewPanel, type PreviewDevice } from "./themes/preview";
import { TabBar } from "./settings-ui";
import ModalColorSection from "./themes/modalColor";
import { ApplyBar, PreviewOverlay } from "./themes/applyBar";
import { CARD, THEME_ICONS, capitalize } from "./themes/shared";

type ThemesTab = "sazonais" | "janelas";

/** Aba Temas (Configurações): os temas sazonais do site e a cor das janelas do admin. */
export default function ThemesSettings() {
  const [tab, setTab] = useState<ThemesTab>("sazonais");
  return (
    <div className="flex flex-col gap-4">
      <TabBar
        label="Partes de Temas"
        items={[
          { key: "sazonais", label: "Temas sazonais", icon: <LuSparkles size={14} aria-hidden /> },
          { key: "janelas", label: "Janelas do admin", icon: <LuAppWindow size={14} aria-hidden /> },
        ]}
        value={tab}
        onChange={setTab}
      />
      {/* Continua montada: trocar de aba não perde o tema escolhido e ainda não aplicado */}
      <div hidden={tab !== "sazonais"}>
        <SeasonalThemes />
      </div>
      {tab === "janelas" && <ModalColorSection />}
    </div>
  );
}

/**
 * Temas sazonais: escolher o tema do site, a versão e — na
 * personalizada — cada parte. Tudo vai para a prévia na hora, mas o site só
 * muda ao tocar em "Aplicar no site" (de uma vez). Os avisos para ativar são
 * lembretes do admin: não mudam o site e são salvos na hora.
 */
function SeasonalThemes() {
  const { addAlert } = useAlert();
  // O que está no ar e os avisos, em tempo real (os mesmos que o site inteiro usa)
  const liveTheme = useSiteTheme();
  const { styles, customs } = useSiteThemeStyle();
  const { reminders, pending, today } = useSiteThemeReminders();
  const saved: SavedThemeState = useMemo(
    () => ({ theme: liveTheme, styles, customs }),
    [liveTheme, styles, customs],
  );

  const [draft, setDraft] = useState<ThemeDraft>(() => emptyDraft(liveTheme));
  const [applying, setApplying] = useState(false);
  const [justApplied, setJustApplied] = useState(false);
  const [device, setDevice] = useState<PreviewDevice>("phone");
  const [overlay, setOverlay] = useState(false);
  const sectionRef = useRef<HTMLDivElement>(null);

  // Acompanha o tema no ar (carregou, ou foi trocado noutro aparelho) sem
  // atropelar uma escolha que ainda não foi aplicada.
  const previousLive = useRef(liveTheme);
  useEffect(() => {
    setDraft((current) =>
      current.theme === previousLive.current
        ? { ...current, theme: liveTheme }
        : current,
    );
    previousLive.current = liveTheme;
  }, [liveTheme]);

  const selected = draft.theme;
  const style = draftStyle(selected, saved, draft);
  const parts = draftParts(selected, saved, draft);
  const changes = draftChanges(saved, draft);
  const dirty = changes.length > 0;
  const changedThemes = useMemo(
    () => new Set(changes.map((change) => change.theme)),
    [changes],
  );
  const liveStyle: SiteThemeStyle = styles[liveTheme] ?? "full";

  // Sair da página com mudanças não aplicadas pede confirmação
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const select = (theme: SiteThemeId) =>
    setDraft((current) => ({ ...current, theme }));
  const changeStyle = (next: SiteThemeStyle) =>
    setDraft((current) => withStyle(saved, current, current.theme, next));
  const changeParts = (next: SiteThemeParts) =>
    setDraft((current) => withParts(saved, current, current.theme, next));
  const discard = () => setDraft(emptyDraft(liveTheme));

  const apply = async () => {
    if (!dirty || applying) return;
    setApplying(true);
    const ok = await GeneralConfigsRepository.applySiteTheme(
      draftPayload(saved, draft),
    );
    setApplying(false);
    if (!ok) {
      addAlert(
        "Não foi possível aplicar. Confira a conexão e tente novamente — nada foi mudado no site.",
      );
      return;
    }
    // O banco avisa na hora (o que está no ar vira o que foi escolhido)
    setDraft(emptyDraft(draft.theme));
    setJustApplied(true);
    setTimeout(() => setJustApplied(false), 2500);
    addAlert(
      draft.theme === "default"
        ? "Visual padrão de volta ao site!"
        : `Tema ${SITE_THEMES[draft.theme].name} aplicado no site!`,
    );
  };

  const showInPreview = (theme: SiteThemeId) => {
    select(theme);
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (window.matchMedia("(max-width: 1023px)").matches) setOverlay(true);
  };

  const silence = async (theme: SiteThemeId) => {
    const reminder = reminders[theme];
    if (!reminder) return;
    const ok = await GeneralConfigsRepository.setSiteThemeReminder(theme, {
      ...reminder,
      enabled: false,
    });
    addAlert(
      ok
        ? `Aviso do tema ${SITE_THEMES[theme].name} silenciado.`
        : "Não foi possível silenciar o aviso. Tente novamente.",
    );
  };

  const closeOverlay = useCallback(() => setOverlay(false), []);
  const live = SITE_THEMES[liveTheme];

  return (
    <div ref={sectionRef} className="flex flex-col gap-4 scroll-mt-4">
      {/* ── O que está no ar ── */}
      <section
        className={`${CARD} flex flex-col gap-3 p-4 sm:flex-row sm:items-center`}
      >
        <div className="relative h-16 w-full shrink-0 overflow-hidden rounded-xl border border-primary-gold/15 sm:h-[60px] sm:w-[104px]">
          <ThemeThumbnail theme={liveTheme} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-green-400">
            <span className="h-1.5 w-1.5 rounded-full bg-green-400 animate-pulse" />
            No ar agora
          </span>
          <span className="flex items-center gap-2 text-[15px] font-semibold text-primary-gold">
            <span className="w-5 shrink-0">
              <Ink icon={THEME_ICONS[liveTheme]} coarse />
            </span>
            {live.name}
            {liveTheme !== "default" && (
              <span className="font-normal text-primary-gold/50">
                · versão {SITE_THEME_STYLE_LABELS[liveStyle].toLowerCase()}
              </span>
            )}
          </span>
          <span className="text-[11.5px] leading-relaxed text-primary-gold/45">
            Escolha o tema e a versão: a prévia mostra na hora. O site só muda
            quando você tocar em{" "}
            <strong className="text-primary-gold/70">Aplicar no site</strong>.
          </span>
        </div>
        <a
          href="/linktree"
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-primary-gold/20 px-3 text-xs text-primary-gold/65 transition-colors hover:border-primary-gold/50 hover:text-primary-gold"
        >
          Abrir o site <LuExternalLink size={13} />
        </a>
      </section>

      {/* ── Avisos valendo agora ── */}
      {pending.length > 0 && (
        <section className="flex flex-col gap-2 rounded-2xl border border-[#ff9a3c]/30 bg-[#ff9a3c]/[0.06] p-3 sm:p-4">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-widest text-[#ffb36b]">
            <LuBellRing size={13} className="animate-pulse" />
            {pending.length === 1
              ? "Época de ativar um tema"
              : `Época de ativar ${pending.length} temas`}
          </span>
          {pending.map(({ theme, reminder }) => (
            <div
              key={theme}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-[#ff9a3c]/20 bg-primary-black/40 p-2.5"
            >
              <span className="w-7 shrink-0">
                <Ink icon={THEME_ICONS[theme]} coarse />
              </span>
              <div className="flex min-w-[160px] flex-1 flex-col">
                <span className="text-sm font-semibold text-primary-gold">
                  {SITE_THEMES[theme].name}
                </span>
                <span className="text-[11px] text-primary-gold/50">
                  {capitalize(describeReminderPeriod(reminder))} — ainda não
                  está no ar.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => showInPreview(theme)}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-[#ff9a3c]/50 bg-[#ff9a3c]/10 px-3 text-xs font-semibold text-[#ffb36b] transition-all hover:bg-[#ff9a3c]/20 cursor-pointer"
                >
                  <LuEye size={13} /> Ver na prévia
                </button>
                <button
                  type="button"
                  onClick={() => silence(theme)}
                  className="flex h-8 items-center gap-1.5 rounded-lg border border-primary-gold/15 px-3 text-xs text-primary-gold/45 transition-all hover:border-primary-gold/40 hover:text-primary-gold/80 cursor-pointer"
                >
                  <LuBellOff size={13} /> Silenciar
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(300px,360px)] xl:grid-cols-[minmax(0,1fr)_400px]">
        <div className="flex min-w-0 flex-col gap-4">
          <ThemePicker
            selected={selected}
            liveTheme={liveTheme}
            styleOf={(theme) => draftStyle(theme, saved, draft)}
            changed={changedThemes}
            reminders={reminders}
            today={today}
            onSelect={select}
          />
          <VersionPanel
            theme={selected}
            style={style}
            parts={parts}
            onStyle={changeStyle}
            onParts={changeParts}
          />
          {/* A key recria o bloco ao trocar de tema ou quando o período salvo muda (inclusive vindo de outro aparelho) */}
          <ReminderSection
            key={`${selected}:${reminders[selected]?.start ?? ""}:${reminders[selected]?.end ?? ""}`}
            theme={selected}
            reminder={reminders[selected]}
            isLive={selected === liveTheme}
            today={today}
          />
        </div>

        {/* Prévia ao lado (no celular, abre pelo botão da barra) */}
        <div className="hidden lg:block lg:sticky lg:top-0">
          <PreviewPanel
            theme={selected}
            style={style}
            parts={parts}
            dirty={dirty}
            device={device}
            onDevice={setDevice}
          />
        </div>
      </div>

      <ApplyBar
        changes={changes}
        liveTheme={liveTheme}
        liveStyle={liveStyle}
        applying={applying}
        justApplied={justApplied}
        onApply={apply}
        onDiscard={discard}
        onPreview={() => setOverlay(true)}
      />

      {overlay && (
        <PreviewOverlay
          theme={selected}
          parts={parts}
          dirty={dirty}
          device={device}
          onDevice={setDevice}
          onClose={closeOverlay}
        />
      )}
    </div>
  );
}
