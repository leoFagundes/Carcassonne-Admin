"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { LuChevronDown, LuChevronsUpDown, LuChevronUp, LuClock, LuConstruction, LuGlobe, LuMapPin, LuUserCog, LuEye, LuEyeOff, LuFolder, LuFolderOpen, LuImagePlus, LuLock, LuPlus, LuRotateCcw, LuTrash2, LuTrophy } from "react-icons/lu";
import {
  ADMIN_PAGES,
  LOCKED_PAGE,
  MAX_MENU_GROUPS,
  MENU_GROUP_NAME_MAX,
  addMenuGroup,
  cleanAdminMenu,
  menuGroups,
  moveMenuGroup,
  moveMenuPage,
  movePageToGroup,
  removeMenuGroup,
  toggleMaintenance,
  type AdminMenuGroup,
} from "@/utils/adminMenu";
import { ConfirmDialog } from "../mapa/ui";
import Checkbox from "@/components/checkbox";
import ConstructionGate from "@/components/constructionGate";
import { NoticeBarView } from "@/components/siteNoticeBar";
import FabGroup from "@/components/fabGroup";
import { FAB_BUTTONS, FAB_MODES, fabLayout, fabOpenOrder, normalizeFabMode, normalizeFabOutside, type FabKey, type FabMode } from "@/utils/floatingButtons";
import { FaArrowUp, FaInfoCircle, FaMusic, FaSearch, FaStar } from "react-icons/fa";
import { useAlert } from "@/contexts/alertProvider";
import { usePubInfo } from "@/contexts/siteConfigProvider";
import { uploadImageToFirebase } from "@/services/repositories/FirebaseImageUtils";
import { todaySP } from "@/rental/dates";
import type {
  EffectsIntensity,
  GeneralConfigsType,
  OpeningHours,
  PubInfo,
  SiteNotice,
  SiteNoticeTone,
} from "@/types";
import {
  AREAS,
  DEFAULT_AREA_MESSAGE,
  DEFAULT_NOTICE,
  DEFAULT_PUB_INFO,
  DEFAULT_SHARE_META,
  SESSION_HOUR_OPTIONS,
  WEEKDAYS,
  formatPhoneBR,
  mergeEffectsPrefs,
  mergePubInfo,
  formatCep,
  mergeShareMeta,
  noticeActive,
  openStatus,
  parseEmails,
  sessionHours,
} from "@/utils/generalSettings";
import { SettingsPanel, useGeneralConfigSection } from "./settings-ui";
import { SettingsAnchor, SettingsBlock, SettingsLayout, type SettingsNavSection } from "./settings-layout";
import ClosedDaysSettings, { OpenDaysSettings } from "./closed-days-settings";
import { badgeOpenDays, rentalClosedDays } from "@/utils/closedDays";
import { SITE_LOGOS, SITE_LOGO_ORDER, siteLogo } from "@/utils/siteLogo";

// Painéis de Configurações → Geral. Cada um carrega e salva só os próprios campos.

const fieldClass =
  "w-full rounded-lg border border-primary-gold/20 bg-primary-black/50 px-3 py-2 text-sm text-primary-gold placeholder:text-primary-gold/30 outline-none focus:border-primary-gold/50 transition-colors";

function Field({ label, hint, children }: { label: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">{label}</span>
      {children}
      {hint && <span className="text-[11px] text-primary-gold/40">{hint}</span>}
    </label>
  );
}

function Pills<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-8 px-3 rounded-full border text-xs transition-colors cursor-pointer ${
            value === o.value
              ? "border-primary-gold/60 bg-primary-gold/15 text-primary-gold font-semibold"
              : "border-primary-gold/15 text-primary-gold/60 hover:border-primary-gold/40"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const INFO = {
  menu: (
    <>
      <p>
        <strong>O que é:</strong> separa o menu lateral do admin em categorias e escolhe a ordem dos itens, quais aparecem e
        quais páginas ficam em manutenção.
      </p>
      <p>
        <strong>Categorias:</strong> cada uma tem nome, ordem e duas escolhas: se dá para fechar pelo cabeçalho e se começa
        aberta. Aberta ou fechada fica guardado em cada aparelho. Quem não pode abrir nenhuma página de uma categoria não
        vê a categoria.
      </p>
      <p>
        <strong>Oculto:</strong> o item sai do menu de todos, mas a página continua abrindo pelo endereço e pelos atalhos.
        As permissões de cada perfil continuam valendo.
      </p>
      <p>
        <strong>Em manutenção:</strong> a página abre só com a senha de testes, para qualquer admin. Liberada uma vez,
        vale até fechar a aba. Configurações fica sempre visível e fora da manutenção, para dar para desfazer.
      </p>
    </>
  ),
  pub: (
    <>
      <p>
        <strong>O que é:</strong> endereço e contatos do Carcassonne num lugar só. Mudou o telefone? Muda aqui e vale em
        todo lugar.
      </p>
      <p>
        <strong>Onde aparece:</strong> o endereço na página de reserva, no regulamento, no PDF do cardápio e no e-mail
        de confirmação do aluguel; WhatsApp, Instagram, Facebook e mapa nos contatos do regulamento e no botão de
        WhatsApp das áreas desligadas; Instagram e site no rodapé do PDF do cardápio. O CEP aparece no verso e no
        regulamento do PDF do cardápio.
      </p>
      <p>
        Campo vazio volta ao valor padrão. O e-mail de confirmação de <em>reserva</em> tem o endereço próprio, editável
        em Configurações → E-mails.
      </p>
    </>
  ),
  hours: (
    <>
      <p>
        <strong>O que é:</strong> o horário de cada dia da semana. Aparece no selo &quot;Aberto agora / Fechado&quot;
        (linktree e página de reserva) e no verso do PDF do cardápio.
      </p>
      <p>
        Não muda os horários que o cliente pode reservar: esses ficam em{" "}
        <Link href="/carcassonne?tab=ajustes&section=reservas" className="underline underline-offset-2">Configurações → Reservas</Link>.
      </p>
      <p>
        Uma data diferente da semana normal (feriado, evento, segunda aberta) fica em <strong>Dias fechados</strong> ou{" "}
        <strong>Dias abertos extras</strong>, logo abaixo.
      </p>
    </>
  ),
  notice: (
    <>
      <p>
        <strong>O que é:</strong> uma faixa no topo de todas as páginas do site do cliente — cardápio, ludoteca,
        reservas, linktree, eventos e aluguel. Não aparece no admin.
      </p>
      <p>
        <strong>Quando aparece:</strong> com &quot;Mostrar o aviso&quot; marcado, com texto e dentro do período. Sem
        datas, fica no ar até você desmarcar.
      </p>
      <p>
        <strong>Para o cliente:</strong> ele pode fechar a faixa no X; ela volta numa nova visita ou quando o texto
        mudar.
      </p>
      <p>Exemplos: &quot;Hoje fechado para evento privado&quot;, &quot;Feriado: abrimos às 18h&quot;, &quot;Noite de Halloween no sábado — reserve já!&quot;.</p>
    </>
  ),
  fab: (
    <>
      <p>
        <strong>O que é:</strong> como aparecem os botões do canto de baixo do Cardápio e da Coleção de jogos
        (voltar ao topo, música, eventos, avaliação no Google e regulamento).
      </p>
      <p>
        <strong>Separados:</strong> cada botão sempre à vista, um embaixo do outro. No celular, o conteúdo deixa uma
        faixa livre à direita para os botões não cobrirem os textos.
      </p>
      <p>
        <strong>Agrupados num botão:</strong> um botão de opções (quatro quadradinhos) que, tocado, mostra todos os botões
        com o nome de cada um ao lado. Os marcados como <strong>Fora</strong> também ficam sempre à vista (padrão: voltar ao
        topo e a busca do Cardápio); os de <strong>Dentro</strong> só aparecem ao abrir. O conteúdo usa a tela toda.
      </p>
      <p>Toque no botão de opções da prévia para ver a animação.</p>
    </>
  ),
  areas: (
    <>
      <p>
        <strong>O que é:</strong> tira uma parte do site do ar sem apagar nada. Ao religar, tudo volta como estava.
      </p>
      <p>
        <strong>O que o cliente vê:</strong> no lugar da página, um cartão &quot;[Área] indisponível&quot; com a
        mensagem abaixo e botões para o linktree e o WhatsApp.
      </p>
      <p>
        <strong>Páginas:</strong> Reservas (fazer e cancelar reserva), Ludoteca (coleção e jogos à venda), Cardápio e
        Eventos. &quot;Recomendação de música&quot; desliga a página e o botão flutuante de música.
      </p>
      <p>O aluguel tem a própria chave, em <Link href="/carcassonne?tab=ajustes&section=aluguel" className="underline underline-offset-2">Configurações → Aluguel</Link>.</p>
    </>
  ),
  share: (
    <>
      <p>
        <strong>O que é:</strong> o cartão que aparece quando alguém manda o link do site no WhatsApp, Instagram,
        Facebook ou Telegram — imagem, título e descrição.
      </p>
      <p>
        <strong>Onde aparece:</strong> só nessas prévias e no nome da aba do navegador. Não muda nada dentro do site.
      </p>
      <p>
        A mudança leva até 5 minutos. O WhatsApp guarda a prévia de um link por um tempo; para testar, mande o link com
        algo no final, ex.: carcassonnepub.com.br/?v=2.
      </p>
    </>
  ),
  logo: (
    <>
      <p>
        <strong>O que é:</strong> qual das duas logos do Carcassonne é a padrão: a <strong>Original</strong> (a
        clássica, em vetor) ou a <strong>Variante</strong> (com as canecas e os dados).
      </p>
      <p>
        <strong>Onde aparece:</strong> no menu lateral do admin, no linktree, na página de reserva, na marca d&apos;água
        da impressão das reservas e no PDF do cardápio. No PDF dá para trocar na hora, só para aquele arquivo.
      </p>
      <p>Depois de salvar, o site do cliente passa a mostrar a escolhida ao abrir ou recarregar a página.</p>
    </>
  ),
  session: (
    <>
      <p>
        <strong>O que é:</strong> por quanto tempo o login do admin continua valendo sem uso. Cada clique ou tecla no
        admin renova o prazo; passado o tempo parado, é preciso entrar de novo.
      </p>
      <p>
        Vale para todos os administradores, em todos os aparelhos. Prazo curto é mais seguro em computador
        compartilhado; prazo longo evita ficar entrando toda hora.
      </p>
    </>
  ),
  effects: (
    <>
      <p>
        <strong>O que é:</strong> enfeites do mouse nas telas do admin — faíscas ao clicar, um brilho que segue o cursor
        e um rastro. O cliente não vê.
      </p>
      <p>
        <strong>Celular e &quot;reduzir movimento&quot;:</strong> por padrão os efeitos ficam desligados em telas de
        toque e para quem ativou &quot;reduzir movimento&quot; nas configurações de acessibilidade do aparelho.
      </p>
    </>
  ),
  staff: (
    <>
      <p>
        <strong>O que é:</strong> quem da equipe recebe o e-mail &quot;Nova reserva recebida&quot; a cada reserva feita
        no site.
      </p>
      <p>
        Um e-mail por linha (ou separados por vírgula). Vazio = vai para o e-mail de contato do pub. Quem decide o
        destino é o servidor, então ninguém de fora consegue mudar.
      </p>
      <p>Os avisos do aluguel têm o próprio e-mail, logo abaixo.</p>
    </>
  ),
};

const Loading = () => <p className="text-xs text-primary-gold/50 px-1">Carregando...</p>;

// ---------- Informações do pub ----------

// Contatos e horário moram no mesmo campo (pubInfo), em dois painéis: cada um
// grava só a própria parte (caminhos com ponto), para um não desfazer o outro.
const CONTACT_KEYS = ["address", "cep", "mapsUrl", "whatsapp", "instagram", "facebook", "email", "website"] as const;
const PUB_FIELDS = ["pubInfo"] as const satisfies readonly (keyof GeneralConfigsType)[];
const HOURS_FIELDS = ["pubInfo", "showOpenNow"] as const satisfies readonly (keyof GeneralConfigsType)[];

/** O que está digitado (campo vazio continua vazio); ao usar, vazio cai no padrão. */
const rawPubInfo = (saved?: Partial<PubInfo>): PubInfo => ({ ...DEFAULT_PUB_INFO, ...saved, hours: mergePubInfo(saved).hours });

function PubInfoSettings() {
  const s = useGeneralConfigSection(PUB_FIELDS, {
    write: (c) => (c.pubInfo ? Object.fromEntries(CONTACT_KEYS.map((key) => [`pubInfo.${key}`, c.pubInfo?.[key] ?? ""])) : {}),
  });
  const raw = rawPubInfo(s.configs.pubInfo);
  const setInfo = (patch: Partial<PubInfo>) => s.set({ pubInfo: { ...raw, ...patch } });

  if (!s.loaded) return <Loading />;

  const text = (key: Exclude<keyof PubInfo, "hours">, label: string, placeholder: string, hint?: ReactNode) => (
    <Field label={label} hint={hint}>
      <input
        className={fieldClass}
        value={raw[key]}
        placeholder={placeholder}
        onChange={(e) => setInfo({ [key]: e.target.value })}
      />
    </Field>
  );

  return (
    <SettingsPanel id="pub" title="Endereço e contatos" info={INFO.pub} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">{text("address", "Endereço", DEFAULT_PUB_INFO.address)}</div>
        <div className="sm:col-span-2">{text("mapsUrl", "Link do mapa", "https://maps.google.com/...")}</div>
        {text(
          "cep",
          "CEP",
          "70855-550",
          raw.cep.replace(/\D/g, "").length === 8 ? `Aparece como CEP ${formatCep(raw.cep)}` : "Aparece no verso do PDF do cardápio",
        )}
        {text(
          "whatsapp",
          "WhatsApp (com DDD)",
          "5561999999999",
          raw.whatsapp.replace(/\D/g, "").length >= 10 ? `Aparece como ${formatPhoneBR(raw.whatsapp)}` : "Só números, com 55 e DDD",
        )}
        {text("email", "E-mail de contato", "contato@...")}
        {text("instagram", "Instagram", "carcassonnepub", "Sem o @")}
        {text("facebook", "Facebook", "CARCASSONNEPUB", "O final do link da página")}
        {text("website", "Site", "carcassonnepub.com.br")}
      </div>
    </SettingsPanel>
  );
}

// ---------- Horário de funcionamento ----------

function HoursSettings() {
  const s = useGeneralConfigSection(HOURS_FIELDS, {
    write: (c) => ({
      ...(c.pubInfo ? { "pubInfo.hours": rawPubInfo(c.pubInfo).hours } : {}),
      ...(c.showOpenNow !== undefined ? { showOpenNow: c.showOpenNow } : {}),
    }),
  });
  const raw = rawPubInfo(s.configs.pubInfo);
  const setDay = (day: number, value: OpeningHours | null) =>
    // Só o horário muda (o resto fica como veio, para "desfazer" voltar a não ter alteração)
    s.set({ pubInfo: { ...s.configs.pubInfo, hours: raw.hours.map((h, i) => (i === day ? value : h)) } });
  const preview = openStatus(raw.hours, Date.now(), rentalClosedDays(s.configs.blockedDates), badgeOpenDays(s.configs.openDates));

  if (!s.loaded) return <Loading />;

  return (
    <SettingsPanel id="horario" title="Horário de funcionamento" info={INFO.hours} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <div className="flex flex-col gap-2">
        <p className="-mt-3 text-xs text-primary-gold/50 leading-relaxed">
          O horário de cada dia da semana. Se fechar depois da meia-noite, use o horário da madrugada (ex.: 18:00 às
          02:00). Exceções de uma data ficam nos dois quadros abaixo.
        </p>
        <div className="flex flex-col gap-1.5">
          {WEEKDAYS.map((name, day) => {
            const h = raw.hours[day];
            return (
              <div key={name} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg bg-primary-black/30 px-3 py-2">
                <span className="w-20 text-sm capitalize text-primary-gold/80">{name}</span>
                <Checkbox
                  checked={!!h}
                  setChecked={(e) => setDay(day, e.target.checked ? { open: "18:00", close: "00:00" } : null)}
                  label={h ? "Aberto" : "Fechado"}
                  variant
                />
                {h && (
                  <span className="flex items-center gap-2 text-xs text-primary-gold/60">
                    <input
                      type="time"
                      value={h.open}
                      onChange={(e) => e.target.value && setDay(day, { ...h, open: e.target.value })}
                      className={`${fieldClass} !w-auto !py-1`}
                    />
                    às
                    <input
                      type="time"
                      value={h.close}
                      onChange={(e) => e.target.value && setDay(day, { ...h, close: e.target.value })}
                      className={`${fieldClass} !w-auto !py-1`}
                    />
                  </span>
                )}
              </div>
            );
          })}
        </div>
        <Checkbox
          checked={!!s.configs.showOpenNow}
          setChecked={(e) => s.set({ showOpenNow: e.target.checked })}
          label='Mostrar o selo "Aberto agora / Fechado" no site'
          variant
        />
        {preview.state === "unknown" ? (
          <p className="text-[11px] text-primary-gold/40">Marque pelo menos um dia como aberto para o selo aparecer.</p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-primary-gold/45">
            <span>Prévia do selo agora:</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold bg-primary-black/80 ${
                preview.state === "open" ? "border-emerald-400/50 text-emerald-300" : "border-primary-gold/30 text-primary-gold/70"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${preview.state === "open" ? "bg-emerald-400" : "bg-primary-gold/50"}`} />
              {preview.text}
            </span>
            {!s.configs.showOpenNow && <span>(desligado: o cliente não vê)</span>}
          </div>
        )}
      </div>
    </SettingsPanel>
  );
}

// ---------- Aviso no site ----------

const NOTICE_FIELDS = ["siteNotice"] as const satisfies readonly (keyof GeneralConfigsType)[];

const TONES: { value: SiteNoticeTone; label: string }[] = [
  { value: "info", label: "Informação" },
  { value: "warning", label: "Atenção" },
  { value: "celebration", label: "Festa" },
];

function noticeStatus(notice: SiteNotice, today: string): string {
  if (!notice.enabled) return "Desligado";
  if (!notice.text.trim()) return "Sem texto: não aparece";
  if (noticeActive(notice, today)) return "No ar agora";
  if (notice.from && today < notice.from) return `Agendado: aparece a partir de ${notice.from.split("-").reverse().join("/")}`;
  return "Período encerrado: não aparece mais";
}

function SiteNoticeSettings() {
  const s = useGeneralConfigSection(NOTICE_FIELDS);
  const notice: SiteNotice = { ...DEFAULT_NOTICE, ...s.configs.siteNotice };
  const setNotice = (patch: Partial<SiteNotice>) => s.set({ siteNotice: { ...notice, ...patch } });

  if (!s.loaded) return <Loading />;

  return (
    <SettingsPanel id="aviso" title="Aviso no site" info={INFO.notice} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <Checkbox
        checked={notice.enabled}
        setChecked={(e) => setNotice({ enabled: e.target.checked })}
        label="Mostrar o aviso"
        variant
      />
      <Field label="Texto">
        <textarea
          rows={2}
          maxLength={240}
          className={fieldClass}
          value={notice.text}
          placeholder="Ex.: Hoje fechado para evento privado. Voltamos amanhã!"
          onChange={(e) => setNotice({ text: e.target.value })}
        />
      </Field>
      <Field label="Estilo">
        <Pills value={notice.tone} options={TONES} onChange={(tone) => setNotice({ tone })} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Aparece de" hint="Vazio = desde já">
          <input type="date" className={fieldClass} value={notice.from ?? ""} onChange={(e) => setNotice({ from: e.target.value })} />
        </Field>
        <Field label="Até" hint="Vazio = até desligar">
          <input type="date" className={fieldClass} value={notice.to ?? ""} onChange={(e) => setNotice({ to: e.target.value })} />
        </Field>
        <Field label="Link (opcional)">
          <input
            className={fieldClass}
            value={notice.linkUrl ?? ""}
            placeholder="https://... ou /reserve"
            onChange={(e) => setNotice({ linkUrl: e.target.value.trim() })}
          />
        </Field>
        <Field label="Texto do link">
          <input
            className={fieldClass}
            value={notice.linkLabel ?? ""}
            placeholder="Saiba mais"
            onChange={(e) => setNotice({ linkLabel: e.target.value })}
          />
        </Field>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">
          Prévia — como o cliente vê
        </span>
        <div
          className={`overflow-hidden rounded-lg border border-primary-gold/15 bg-primary-black transition-opacity ${
            noticeActive(notice, todaySP()) ? "" : "opacity-60"
          }`}
        >
          <div className="flex items-center gap-1.5 border-b border-primary-gold/10 bg-secondary-black/70 px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-primary-gold/25" />
            <span className="h-2 w-2 rounded-full bg-primary-gold/25" />
            <span className="h-2 w-2 rounded-full bg-primary-gold/25" />
            <span className="ml-2 text-[10px] text-primary-gold/35">carcassonnepub.com.br</span>
          </div>
          <NoticeBarView
            notice={{ ...notice, text: notice.text.trim() || "Escreva o texto do aviso acima" }}
            onClose={() => {}}
          />
          <div aria-hidden="true" className="flex flex-col items-center gap-2 px-4 py-5">
            <span className="h-3 w-28 rounded bg-primary-gold/15" />
            <span className="h-2 w-44 rounded bg-primary-gold/10" />
            <span className="h-2 w-36 rounded bg-primary-gold/10" />
          </div>
        </div>
        <span
          className={`text-[11px] ${noticeActive(notice, todaySP()) ? "text-emerald-300" : "text-primary-gold/50"}`}
        >
          {noticeStatus(notice, todaySP())}
          {!noticeActive(notice, todaySP()) && notice.text.trim() && " — o cliente não vê agora"}
        </span>
      </div>
    </SettingsPanel>
  );
}

// ---------- Áreas do site ----------

const AREA_FIELDS = [
  "disabledAreas",
  "disabledAreaMessage",
  "isMusicRecommendationEnable",
] as const satisfies readonly (keyof GeneralConfigsType)[];

function AreasSettings() {
  const s = useGeneralConfigSection(AREA_FIELDS);
  const disabled = s.configs.disabledAreas ?? {};

  if (!s.loaded) return <Loading />;

  return (
    <SettingsPanel id="areas" title="Áreas do site" info={INFO.areas} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <div className="flex flex-col gap-1.5">
        {AREAS.map((area) => (
          <div key={area.key} className="flex items-center justify-between gap-3 rounded-lg bg-primary-black/30 px-3 py-2">
            <span className="text-sm text-primary-gold/80">{area.label}</span>
            <Checkbox
              checked={!disabled[area.key]}
              setChecked={(e) => s.set({ disabledAreas: { ...disabled, [area.key]: !e.target.checked } })}
              label={disabled[area.key] ? "Desligada" : "Ligada"}
              variant
            />
          </div>
        ))}
        <div className="flex items-center justify-between gap-3 rounded-lg bg-primary-black/30 px-3 py-2">
          <span className="text-sm text-primary-gold/80">
            Recomendação de música <span className="text-[11px] text-primary-gold/40">(página e botão flutuante)</span>
          </span>
          <Checkbox
            checked={!!s.configs.isMusicRecommendationEnable}
            setChecked={(e) => s.set({ isMusicRecommendationEnable: e.target.checked })}
            label={s.configs.isMusicRecommendationEnable ? "Ligada" : "Desligada"}
            variant
          />
        </div>
      </div>
      <Field label="Mensagem para áreas desligadas">
        <textarea
          rows={2}
          maxLength={300}
          className={fieldClass}
          value={s.configs.disabledAreaMessage ?? ""}
          placeholder={DEFAULT_AREA_MESSAGE}
          onChange={(e) => s.set({ disabledAreaMessage: e.target.value })}
        />
      </Field>
    </SettingsPanel>
  );
}

// ---------- Botões flutuantes ----------

const FAB_FIELDS = ["floatingButtons", "floatingButtonsOutside"] as const satisfies readonly (keyof GeneralConfigsType)[];

const PREVIEW_ICONS: Record<FabKey, ReactNode> = {
  top: <FaArrowUp size={16} />,
  search: <FaSearch size={16} />,
  music: <FaMusic size={16} />,
  events: <LuTrophy size={16} />,
  review: <FaStar size={16} />,
  info: <FaInfoCircle size={16} />,
};
const ALL_FAB_KEYS = FAB_BUTTONS.map((b) => b.key);
const fabLabel = (key: FabKey) => FAB_BUTTONS.find((b) => b.key === key)!.label;

/** Botão parado da prévia (o de verdade abre páginas). */
function PreviewButton({ fabKey, accent = false, hidden = false }: { fabKey: FabKey; accent?: boolean; hidden?: boolean }) {
  return (
    <span
      title={fabLabel(fabKey)}
      className={`relative flex h-9 w-9 items-center justify-center rounded-lg border bg-dark-black/90 text-primary-gold transition-opacity duration-200 [&_svg]:size-3.5 ${
        accent ? "border-primary-gold/45" : "border-primary-gold/25"
      } ${hidden ? "opacity-0" : ""}`}
    >
      {PREVIEW_ICONS[fabKey]}
    </span>
  );
}

/** Celular de mentira com o canto dos botões, no modo e na divisão escolhidos. */
function FabPreview({ mode, outside }: { mode: FabMode; outside: FabKey[] }) {
  const layout = mode === "agrupados" ? fabLayout(ALL_FAB_KEYS, outside) : null;
  const grouped = !!layout && layout.inside.length > 0;
  const separated = !grouped;
  // Aberto, o leque mostra todos e os de fora somem do lugar
  const [open, setOpen] = useState(false);
  return (
    <div className="relative mx-auto flex h-[380px] w-[220px] flex-col justify-end overflow-hidden rounded-[1.6rem] border-[3px] border-primary-gold/20 bg-primary-black p-3 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)]">
      <div aria-hidden="true" className={`absolute inset-x-3 top-4 flex flex-col gap-2.5 transition-[right] duration-300 ${separated ? "right-[3.4rem]" : "right-3"}`}>
        <span className="mx-auto mb-1 h-2.5 w-24 rounded bg-primary-gold/20" />
        {[0, 1, 2, 3].map((n) => (
          <span key={n} className="flex flex-col gap-1.5 rounded-lg border border-primary-gold/10 bg-secondary-black/70 p-2">
            <span className="h-2 w-2/3 rounded bg-primary-gold/25" />
            <span className="h-1.5 w-full rounded bg-primary-gold/10" />
            <span className="h-1.5 w-4/5 rounded bg-primary-gold/10" />
          </span>
        ))}
      </div>
      {/* Sem position aqui: o fundo escuro do botão de opções cobre o celular todo */}
      <div className="ml-auto flex flex-col items-center gap-2">
        {grouped ? (
          <>
            {layout.above.map((key) => (
              <PreviewButton key={key} fabKey={key} hidden={open} />
            ))}
            <FabGroup
              contained
              onOpenChange={setOpen}
              items={fabOpenOrder(ALL_FAB_KEYS).map((key) => ({ key, label: fabLabel(key), icon: PREVIEW_ICONS[key], onClick: () => {} }))}
            />
            {layout.below.map((key) => (
              <PreviewButton key={key} fabKey={key} accent hidden={open} />
            ))}
          </>
        ) : (
          ALL_FAB_KEYS.map((key) => <PreviewButton key={key} fabKey={key} accent={key === "search"} />)
        )}
      </div>
    </div>
  );
}

function FloatingButtonsSettings() {
  const s = useGeneralConfigSection(FAB_FIELDS);
  const mode = normalizeFabMode(s.configs.floatingButtons);
  const outside = normalizeFabOutside(s.configs.floatingButtonsOutside);
  const setPlace = (key: FabKey, out: boolean) =>
    s.set({ floatingButtonsOutside: out ? [...outside.filter((k) => k !== key), key] : outside.filter((k) => k !== key) });
  const insideCount = ALL_FAB_KEYS.filter((k) => !outside.includes(k)).length;

  if (!s.loaded) return <Loading />;

  return (
    <SettingsPanel id="botoes" title="Botões flutuantes" info={INFO.fab} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[1fr_auto]">
        <div className="flex min-w-0 flex-col gap-4">
          <Field
            label="Como aparecem"
            hint={
              mode === "separados"
                ? "Cada botão à vista. No celular, o conteúdo deixa a faixa da direita livre."
                : "Um botão de opções abre todos os botões, com o nome de cada um. Os de fora também ficam sempre à vista."
            }
          >
            <Pills value={mode} options={FAB_MODES} onChange={(floatingButtons) => s.set({ floatingButtons })} />
          </Field>
          {mode === "agrupados" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">
                Dentro ou fora do botão de opções
              </span>
              {FAB_BUTTONS.map((b) => {
                const out = outside.includes(b.key);
                return (
                  <div key={b.key} className="flex items-center justify-between gap-3 rounded-lg bg-primary-black/30 px-3 py-2">
                    <span className="flex min-w-0 items-center gap-2.5 text-sm text-primary-gold/85">
                      <span className="shrink-0 text-primary-gold/70 [&_svg]:size-3.5">{PREVIEW_ICONS[b.key]}</span>
                      <span className="min-w-0">
                        {b.label}
                        {b.hint && <span className="block text-[11px] text-primary-gold/40">{b.hint}</span>}
                      </span>
                    </span>
                    <div role="radiogroup" aria-label={b.label} className="flex shrink-0 rounded-full border border-primary-gold/15 p-0.5">
                      {[
                        { value: false, label: "Dentro" },
                        { value: true, label: "Fora" },
                      ].map((o) => (
                        <button
                          key={o.label}
                          type="button"
                          role="radio"
                          aria-checked={out === o.value}
                          onClick={() => setPlace(b.key, o.value)}
                          className={`h-7 cursor-pointer rounded-full px-3 text-xs transition-colors ${
                            out === o.value ? "bg-primary-gold/15 font-semibold text-primary-gold" : "text-primary-gold/55 hover:text-primary-gold"
                          }`}
                        >
                          {o.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {insideCount < 2 && (
                <span className="text-[11px] text-orange-300/85">
                  Com menos de dois botões dentro, não há botão de opções: todos ficam separados.
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-primary-gold/55">
            Prévia{mode === "agrupados" && insideCount >= 2 ? " — toque no botão de opções" : ""}
          </span>
          <FabPreview mode={mode} outside={outside} />
        </div>
      </div>
    </SettingsPanel>
  );
}

// ---------- Menu do admin ----------

const MENU_FIELDS = ["adminMenu"] as const satisfies readonly (keyof GeneralConfigsType)[];

function AdminMenuSettings() {
  const s = useGeneralConfigSection(MENU_FIELDS);
  // Pôr ou tirar da manutenção pede a senha de testes (toda vez)
  const [asking, setAsking] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  if (!s.loaded) return <Loading />;
  const menu = cleanAdminMenu(s.configs.adminMenu);
  const groups = menuGroups(s.configs.adminMenu);
  const save = (patch: Partial<typeof menu> & { groups?: AdminMenuGroup[] }) => {
    const nextGroups = patch.groups ?? groups;
    s.set({ adminMenu: { ...menu, ...patch, groups: nextGroups, order: nextGroups.flatMap((g) => g.paths) } });
  };
  const setGroups = (next: AdminMenuGroup[]) => save({ groups: next });
  const patchGroup = (id: string, patch: Partial<AdminMenuGroup>) => setGroups(groups.map((g) => (g.id === id ? { ...g, ...patch } : g)));
  const toggle = (list: string[], path: string) => (list.includes(path) ? list.filter((p) => p !== path) : [...list, path]);
  const pageLabel = (path: string) => ADMIN_PAGES.find((p) => p.path === path)?.label ?? path;
  const allPaths = groups.flatMap((g) => g.paths);
  const arrow = "flex h-[18px] w-7 items-center justify-center rounded text-primary-gold/45 hover:bg-primary-gold/10 hover:text-primary-gold disabled:opacity-20 disabled:hover:bg-transparent cursor-pointer";
  const pill = (on: boolean) =>
    `flex h-7 items-center gap-1.5 rounded-lg border px-2.5 text-[11px] transition-colors cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
      on ? "border-primary-gold/40 bg-primary-gold/10 text-primary-gold" : "border-primary-gold/15 text-primary-gold/45 hover:text-primary-gold/80"
    }`;

  return (
    <SettingsPanel id="menu" title="Menu do admin" info={INFO.menu} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <ol className="flex flex-col gap-3" aria-label="Categorias do menu">
        {groups.map((group, gi) => (
          <li key={group.id} className="flex flex-col gap-2 rounded-xl border border-primary-gold/15 bg-primary-black/25 p-2.5">
            <div className="flex items-center gap-1.5">
              <span className="flex flex-col">
                <button type="button" onClick={() => setGroups(moveMenuGroup(groups, group.id, -1))} disabled={gi === 0} aria-label={`Subir a categoria ${group.name}`} className={arrow}>
                  <LuChevronUp size={14} />
                </button>
                <button type="button" onClick={() => setGroups(moveMenuGroup(groups, group.id, 1))} disabled={gi === groups.length - 1} aria-label={`Descer a categoria ${group.name}`} className={arrow}>
                  <LuChevronDown size={14} />
                </button>
              </span>
              <input
                value={group.name}
                maxLength={MENU_GROUP_NAME_MAX}
                onChange={(e) => patchGroup(group.id, { name: e.target.value })}
                onBlur={(e) => !e.target.value.trim() && patchGroup(group.id, { name: "Sem nome" })}
                aria-label="Nome da categoria"
                className="h-9 min-w-0 flex-1 rounded-lg border border-primary-gold/15 bg-transparent px-2.5 text-[12px] font-semibold uppercase tracking-[0.14em] text-primary-gold/85 outline-none focus:border-primary-gold/45"
              />
              <button
                type="button"
                onClick={() => setRemoving(group.id)}
                disabled={groups.length <= 1}
                aria-label={`Apagar a categoria ${group.name}`}
                title={groups.length <= 1 ? "Precisa de pelo menos uma categoria" : "Apagar a categoria"}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-gold/15 text-primary-gold/45 transition-colors hover:border-invalid-color/40 hover:text-invalid-color disabled:opacity-25 disabled:hover:border-primary-gold/15 disabled:hover:text-primary-gold/45 cursor-pointer disabled:cursor-not-allowed"
              >
                <LuTrash2 size={14} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 pl-9">
              <button type="button" aria-pressed={group.collapsible} onClick={() => patchGroup(group.id, { collapsible: !group.collapsible })} className={pill(group.collapsible)}>
                <LuChevronsUpDown size={12} /> Pode fechar
              </button>
              <button
                type="button"
                aria-pressed={group.collapsible ? group.startOpen : true}
                disabled={!group.collapsible}
                title={group.collapsible ? undefined : "Sem fechar, a categoria fica sempre aberta"}
                onClick={() => patchGroup(group.id, { startOpen: !group.startOpen })}
                className={pill(group.collapsible ? group.startOpen : true)}
              >
                {!group.collapsible || group.startOpen ? <LuFolderOpen size={12} /> : <LuFolder size={12} />} {!group.collapsible || group.startOpen ? "Começa aberta" : "Começa fechada"}
              </button>
            </div>
            {group.paths.length === 0 ? (
              <p className="pl-9 text-[11px] text-primary-gold/35">Sem páginas: some do menu até receber alguma.</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {group.paths.map((path) => {
                  const index = allPaths.indexOf(path);
                  const locked = path === LOCKED_PAGE;
                  const hidden = menu.hidden.includes(path);
                  const maintenance = menu.maintenance.includes(path);
                  const label = pageLabel(path);
                  return (
                    <li key={path} className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg bg-primary-black/30 py-1 pl-1 pr-1.5 ${hidden ? "opacity-60" : ""}`}>
                      <span className="flex flex-col">
                        <button type="button" onClick={() => setGroups(moveMenuPage(groups, path, -1))} disabled={index === 0} aria-label={`Subir ${label}`} className={arrow}>
                          <LuChevronUp size={14} />
                        </button>
                        <button type="button" onClick={() => setGroups(moveMenuPage(groups, path, 1))} disabled={index === allPaths.length - 1} aria-label={`Descer ${label}`} className={arrow}>
                          <LuChevronDown size={14} />
                        </button>
                      </span>
                      <span className="flex min-w-[120px] flex-1 flex-col">
                        <span className={`truncate text-sm ${hidden ? "text-primary-gold/50 line-through" : "text-primary-gold/85"}`}>{label}</span>
                        {maintenance && <span className="text-[10.5px] text-[#ff9a3c]/80">Em manutenção: abre só com a senha de testes</span>}
                      </span>
                      <span className="ml-auto flex shrink-0 items-center gap-1.5">
                      {groups.length > 1 && (
                        <select
                          value={group.id}
                          onChange={(e) => setGroups(movePageToGroup(groups, path, e.target.value))}
                          aria-label={`Categoria de ${label}`}
                          className="h-8 max-w-[120px] cursor-pointer rounded-lg border border-primary-gold/15 bg-secondary-black px-1.5 text-[11px] text-primary-gold/70 outline-none focus:border-primary-gold/45"
                        >
                          {groups.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      )}
                      {locked ? (
                        <span title="Sempre visível e fora da manutenção" className="flex items-center gap-1 text-[10.5px] text-primary-gold/40">
                          <LuLock size={12} /> fixo
                        </span>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setAsking(path)}
                            aria-pressed={maintenance}
                            aria-label={maintenance ? `Tirar ${label} da manutenção` : `Pôr ${label} em manutenção`}
                            title={maintenance ? "Tirar da manutenção" : "Pôr em manutenção"}
                            className={`flex h-8 items-center gap-1 rounded-lg border px-2 text-[11px] transition-colors cursor-pointer ${
                              maintenance ? "border-[#ff9a3c]/50 bg-[#ff9a3c]/10 text-[#ff9a3c]" : "border-primary-gold/15 text-primary-gold/45 hover:text-primary-gold/80"
                            }`}
                          >
                            <LuConstruction size={13} /> <span className="hidden sm:inline">Manutenção</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => save({ hidden: toggle(menu.hidden, path) })}
                            aria-pressed={!hidden}
                            aria-label={hidden ? `Mostrar ${label} no menu` : `Ocultar ${label} do menu`}
                            title={hidden ? "Mostrar no menu" : "Ocultar do menu"}
                            className={`flex h-8 w-[86px] items-center justify-center gap-1 rounded-lg border text-[11px] transition-colors cursor-pointer ${
                              hidden ? "border-primary-gold/15 text-primary-gold/45 hover:text-primary-gold/80" : "border-primary-gold/35 text-primary-gold/85"
                            }`}
                          >
                            {hidden ? <LuEyeOff size={13} /> : <LuEye size={13} />} {hidden ? "Oculto" : "Visível"}
                          </button>
                        </>
                      )}
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setGroups(addMenuGroup(groups, "Nova categoria"))}
          disabled={groups.length >= MAX_MENU_GROUPS}
          className="flex h-9 items-center gap-1.5 rounded-lg border border-primary-gold/25 px-3 text-xs text-primary-gold/80 transition-colors hover:border-primary-gold/50 hover:text-primary-gold disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          <LuPlus size={14} /> Nova categoria
        </button>
        <button
          type="button"
          onClick={() => setGroups(menuGroups({ ...menu, order: [] }))}
          className="flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs text-primary-gold/45 transition-colors hover:text-primary-gold/80 cursor-pointer"
        >
          <LuRotateCcw size={13} /> Categorias do padrão
        </button>
      </div>
      {removing && (() => {
        const i = groups.findIndex((g) => g.id === removing);
        const group = groups[i];
        if (!group) return null;
        const target = groups[i > 0 ? i - 1 : 1];
        return (
          <ConfirmDialog
            open
            title={`Apagar a categoria ${group.name}?`}
            onClose={() => setRemoving(null)}
            actions={[
              { label: "Cancelar", onClick: () => setRemoving(null) },
              {
                label: "Apagar",
                tone: "danger",
                onClick: () => {
                  setGroups(removeMenuGroup(groups, group.id));
                  setRemoving(null);
                },
              },
            ]}
          >
            {group.paths.length ? `As páginas dela (${group.paths.map(pageLabel).join(", ")}) vão para ${target.name}.` : "Ela está vazia."} Só vale depois de salvar.
          </ConfirmDialog>
        );
      })()}
      {asking && (() => {
        const on = menu.maintenance.includes(asking);
        return (
          <ConstructionGate
            title={on ? `Tirar ${pageLabel(asking)} da manutenção` : `Pôr ${pageLabel(asking)} em manutenção`}
            description={
              on
                ? "A página volta a abrir normalmente para todos (depois de salvar)."
                : "A página passa a pedir a senha de testes para qualquer admin (depois de salvar)."
            }
            storageKey="maintenance-toggle"
            onCancel={() => setAsking(null)}
            onUnlock={() => {
              const next = toggleMaintenance(menu, asking);
              save({ maintenance: next.maintenance, released: next.released });
              setAsking(null);
            }}
          />
        );
      })()}
      <p className="text-[11px] leading-relaxed text-primary-gold/45">
        Ajuda e Sair ficam sempre no rodapé do menu. Quem não tem permissão para uma página continua sem vê-la; categoria sem nenhuma página liberada some, e com uma só categoria
        sobrando o menu fica sem cabeçalho. Aberta ou fechada fica guardado em cada aparelho.
      </p>
    </SettingsPanel>
  );
}

// ---------- Prévia ao compartilhar ----------

const SHARE_FIELDS = ["shareMeta"] as const satisfies readonly (keyof GeneralConfigsType)[];

function ShareSettings() {
  const { addAlert } = useAlert();
  const s = useGeneralConfigSection(SHARE_FIELDS);
  const [uploading, setUploading] = useState(false);
  const meta = { ...DEFAULT_SHARE_META, ...s.configs.shareMeta };
  const shown = mergeShareMeta(s.configs.shareMeta);
  const setMeta = (patch: Partial<typeof meta>) => s.set({ shareMeta: { ...meta, ...patch } });

  const upload = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    try {
      const { url } = await uploadImageToFirebase(file, "share");
      setMeta({ image: url });
    } catch (error) {
      console.error(error);
      addAlert("Não foi possível enviar a imagem. Tente outra.");
    } finally {
      setUploading(false);
    }
  };

  if (!s.loaded) return <Loading />;

  return (
    <SettingsPanel id="compartilhar" title="Prévia ao compartilhar" info={INFO.share} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <Field label="Título">
        <input className={fieldClass} maxLength={70} value={meta.title} onChange={(e) => setMeta({ title: e.target.value })} />
      </Field>
      <Field label="Descrição" hint={`${meta.description.length}/200`}>
        <textarea
          rows={3}
          maxLength={200}
          className={fieldClass}
          value={meta.description}
          onChange={(e) => setMeta({ description: e.target.value })}
        />
      </Field>
      <Field label="Imagem" hint="Ideal: 1200 × 630, horizontal">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-primary-gold/30 text-xs text-primary-gold/80 hover:border-primary-gold/60 cursor-pointer">
            <LuImagePlus size={14} /> {uploading ? "Enviando..." : "Escolher imagem"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(e) => upload(e.target.files?.[0])}
            />
          </label>
          {meta.image && (
            <button
              type="button"
              onClick={() => setMeta({ image: "" })}
              className="text-xs text-primary-gold/50 underline underline-offset-2 hover:text-primary-gold cursor-pointer"
            >
              Remover imagem
            </button>
          )}
        </div>
      </Field>
      {meta.image && (
        <Field
          label="Fundo da imagem"
          hint={
            shown.imageStyle === "original"
              ? "A imagem vai como foi enviada (bom para fotos). Logo com fundo transparente aparece sobre branco no WhatsApp."
              : "A imagem vai num cartão escuro do tamanho certo (1200 × 630), com um brilho dourado. Ideal para o logo."
          }
        >
          <Pills
            options={[
              { value: "dark", label: "Cartão escuro" },
              { value: "original", label: "Como enviada" },
            ]}
            value={shown.imageStyle ?? "dark"}
            onChange={(imageStyle) => setMeta({ imageStyle })}
          />
        </Field>
      )}

      {/* Como fica (aproximação do cartão do WhatsApp) */}
      <div className="flex flex-col overflow-hidden rounded-lg border border-primary-gold/15 bg-[#1f2c33] max-w-sm">
        {shown.image && shown.imageStyle !== "original" ? (
          <div
            className="flex aspect-[1200/630] w-full items-center justify-center"
            style={{ background: "radial-gradient(circle at 50% 45%, rgba(230,197,107,0.16) 0%, #121111 62%)" }}
          >
            <img src={shown.image} alt="" className="max-h-[82%] max-w-[86%] object-contain" />
          </div>
        ) : shown.image ? (
          <img src={shown.image} alt="" className="aspect-[1200/630] w-full object-cover" />
        ) : (
          <div className="flex aspect-[1200/630] items-center justify-center text-[11px] text-white/40">Sem imagem</div>
        )}
        <div className="flex flex-col gap-0.5 px-3 py-2">
          <span className="text-sm font-semibold text-white/90 line-clamp-1">{shown.title}</span>
          <span className="text-xs text-white/60 line-clamp-2">{shown.description}</span>
          <span className="text-[10px] text-white/40">carcassonnepub.com.br</span>
        </div>
      </div>
    </SettingsPanel>
  );
}

// ---------- Sessão do admin ----------

const SESSION_FIELDS = ["adminSessionHours"] as const satisfies readonly (keyof GeneralConfigsType)[];

function SessionSettings() {
  const s = useGeneralConfigSection(SESSION_FIELDS);
  if (!s.loaded) return <Loading />;
  return (
    <SettingsPanel id="sessao" title="Sessão do admin" info={INFO.session} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <Pills
        value={sessionHours(s.configs.adminSessionHours)}
        options={SESSION_HOUR_OPTIONS.map((o) => ({ value: o.hours, label: o.label }))}
        onChange={(hours) => s.set({ adminSessionHours: hours })}
      />
    </SettingsPanel>
  );
}

// ---------- Efeitos de mouse ----------

const EFFECTS_FIELDS = [
  "clickEffect",
  "followCursor",
  "canvasCursor",
  "effectsPrefs",
] as const satisfies readonly (keyof GeneralConfigsType)[];

const INTENSITIES: { value: EffectsIntensity; label: string }[] = [
  { value: "soft", label: "Suave" },
  { value: "normal", label: "Normal" },
  { value: "strong", label: "Forte" },
];

function EffectsSettings() {
  const s = useGeneralConfigSection(EFFECTS_FIELDS);
  const prefs = mergeEffectsPrefs(s.configs.effectsPrefs);
  const setPrefs = (patch: Partial<typeof prefs>) => s.set({ effectsPrefs: { ...prefs, ...patch } });

  if (!s.loaded) return <Loading />;

  return (
    <SettingsPanel id="efeitos" title="Efeitos de mouse" info={INFO.effects} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <div className="flex flex-col gap-2">
        <Checkbox checked={!!s.configs.clickEffect} setChecked={(e) => s.set({ clickEffect: e.target.checked })} label="Ativar efeito de clique" variant />
        <Checkbox checked={!!s.configs.followCursor} setChecked={(e) => s.set({ followCursor: e.target.checked })} label="Ativar destaque de cursor" variant />
        <Checkbox checked={!!s.configs.canvasCursor} setChecked={(e) => s.set({ canvasCursor: e.target.checked })} label="Ativar efeito de cursor" variant />
      </div>
      <Field label="Intensidade do clique">
        <Pills value={prefs.intensity} options={INTENSITIES} onChange={(intensity) => setPrefs({ intensity })} />
      </Field>
      <div className="flex flex-col gap-2 pt-2 border-t border-primary-gold/10">
        <Checkbox
          checked={prefs.disableOnTouch}
          setChecked={(e) => setPrefs({ disableOnTouch: e.target.checked })}
          label="Desligar no celular e no tablet"
          variant
        />
        <Checkbox
          checked={prefs.respectReducedMotion}
          setChecked={(e) => setPrefs({ respectReducedMotion: e.target.checked })}
          label='Desligar para quem pediu "reduzir movimento" no sistema'
          variant
        />
      </div>
    </SettingsPanel>
  );
}

// ---------- Avisos de reserva (aparece em Configurações → E-mails) ----------

const STAFF_FIELDS = ["staffReserveEmails"] as const satisfies readonly (keyof GeneralConfigsType)[];

export function StaffEmailsSettings() {
  const s = useGeneralConfigSection(STAFF_FIELDS);
  const [text, setText] = useState<string | null>(null);
  const pubEmail = usePubInfo().email;

  // Texto inicial = lista salva (uma por linha), assim que carregar.
  useEffect(() => {
    if (s.loaded && text === null) setText((s.configs.staffReserveEmails ?? []).join("\n"));
  }, [s.loaded, s.configs.staffReserveEmails, text]);

  if (!s.loaded || text === null) return <Loading />;
  const { valid, invalid } = parseEmails(text);

  return (
    <SettingsPanel title="Avisos de reserva" info={INFO.staff} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <Field
        label="Aviso de nova reserva"
        hint={valid.length ? `${valid.length === 1 ? "1 e-mail" : `${valid.length} e-mails`} vão receber.` : `Vazio: vai para o e-mail de contato do pub (${pubEmail}).`}
      >
        <textarea
          rows={3}
          className={fieldClass}
          value={text}
          placeholder={"gerente@exemplo.com\nequipe@exemplo.com"}
          onChange={(e) => {
            setText(e.target.value);
            s.set({ staffReserveEmails: parseEmails(e.target.value).valid });
          }}
        />
      </Field>
      {invalid.length > 0 && (
        <p className="text-[11px] text-orange-300 -mt-3">Ignorados (não parecem e-mails): {invalid.join(", ")}</p>
      )}
    </SettingsPanel>
  );
}

// ---------- Logo ----------

const LOGO_FIELDS = ["siteLogo"] as const satisfies readonly (keyof GeneralConfigsType)[];

function LogoSettings() {
  const s = useGeneralConfigSection(LOGO_FIELDS);
  if (!s.loaded) return <Loading />;
  const value = siteLogo(s.configs.siteLogo);
  return (
    <SettingsPanel id="logo" title="Logo" info={INFO.logo} dirty={s.dirty} saving={s.saving} saved={s.saved} onSave={s.save}>
      <div className="grid grid-cols-2 gap-3">
        {SITE_LOGO_ORDER.map((key) => {
          const logo = SITE_LOGOS[key];
          const on = value === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={on}
              onClick={() => s.set({ siteLogo: key })}
              className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border p-3 transition-all ${
                on ? "border-primary-gold/70 bg-primary-gold/10" : "border-primary-gold/15 hover:border-primary-gold/40"
              }`}
            >
              <span className="flex aspect-square w-full max-w-[120px] items-center justify-center rounded-lg bg-primary-black/60 p-2">
                <img src={logo.src} alt={`Logo ${logo.label.toLowerCase()}`} className="h-full w-full object-contain" />
              </span>
              <span className={`text-sm font-semibold ${on ? "text-primary-gold" : "text-primary-gold/60"}`}>{logo.label}</span>
              <span className="text-[11px] leading-snug text-primary-gold/40">{logo.hint}</span>
            </button>
          );
        })}
      </div>
    </SettingsPanel>
  );
}

// ---------- A página: blocos por assunto, com índice ----------

type PanelEntry = { id: string; label: string; render: () => ReactNode };
type SectionEntry = { id: string; title: string; description: string; icon: ReactNode; panels: PanelEntry[]; pair?: string[] };

const SECTIONS: SectionEntry[] = [
  {
    id: "bloco-pub",
    title: "Pub",
    description: "Endereço e contatos usados no site, no regulamento e no PDF do cardápio.",
    icon: <LuMapPin size={14} />,
    panels: [{ id: "pub", label: "Endereço e contatos", render: () => <PubInfoSettings /> }],
  },
  {
    id: "bloco-funcionamento",
    title: "Funcionamento",
    description: "Quando o pub abre: a semana normal e as exceções de cada data.",
    icon: <LuClock size={14} />,
    panels: [
      { id: "horario", label: "Horário da semana", render: () => <HoursSettings /> },
      { id: "dias-fechados", label: "Dias fechados", render: () => <ClosedDaysSettings /> },
      { id: "dias-abertos", label: "Dias abertos extras", render: () => <OpenDaysSettings /> },
    ],
  },
  {
    id: "bloco-site",
    title: "Site",
    description: "O que o cliente vê além dos dados do pub: aviso, áreas, botões flutuantes, logo e o link compartilhado.",
    icon: <LuGlobe size={14} />,
    panels: [
      { id: "aviso", label: "Aviso no site", render: () => <SiteNoticeSettings /> },
      { id: "areas", label: "Áreas do site", render: () => <AreasSettings /> },
      { id: "botoes", label: "Botões flutuantes", render: () => <FloatingButtonsSettings /> },
      { id: "logo", label: "Logo", render: () => <LogoSettings /> },
      { id: "compartilhar", label: "Prévia ao compartilhar", render: () => <ShareSettings /> },
    ],
  },
  {
    id: "bloco-admin",
    title: "Admin",
    description: "Só para quem usa o admin: menu, tempo de sessão e efeitos.",
    icon: <LuUserCog size={14} />,
    panels: [
      { id: "menu", label: "Menu do admin", render: () => <AdminMenuSettings /> },
      { id: "sessao", label: "Sessão do admin", render: () => <SessionSettings /> },
      { id: "efeitos", label: "Efeitos de mouse", render: () => <EffectsSettings /> },
    ],
    // Painéis pequenos: lado a lado em telas largas
    pair: ["sessao", "efeitos"],
  },
];

const NAV: SettingsNavSection[] = SECTIONS.map(({ panels, ...section }) => ({
  ...section,
  items: panels.map(({ id, label }) => ({ id, label })),
}));

/** Configurações → Geral: blocos por assunto (Pub, Funcionamento, Site, Admin), com índice ao lado. */
export default function GeneralSettings() {
  return (
    <SettingsLayout label="Partes da configuração geral" sections={NAV}>
      {SECTIONS.map((section, i) => {
        const paired = section.panels.filter((panel) => section.pair?.includes(panel.id));
        const single = section.panels.filter((panel) => !section.pair?.includes(panel.id));
        const anchor = (panel: PanelEntry) => (
          <SettingsAnchor key={panel.id} id={panel.id}>
            {panel.render()}
          </SettingsAnchor>
        );
        return (
          <SettingsBlock key={section.id} section={NAV[i]}>
            {single.map(anchor)}
            {paired.length > 0 && <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">{paired.map(anchor)}</div>}
          </SettingsBlock>
        );
      })}
    </SettingsLayout>
  );
}
