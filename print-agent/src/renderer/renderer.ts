/**
 * Tela do programa: entrar com a conta do pub, ver as comandas que
 * chegam, cadastrar as impressoras (e os setores de cada uma) e pausar.
 * Tudo funciona pelo teclado (Tab, Enter, Esc, Ctrl+P pausa, Ctrl+F busca nas
 * últimas impressões e Enter imprime de novo a primeira achada).
 * Versão 0.4.0: situação ao vivo das impressoras, aviso com som, últimas 20
 * impressões, registro em arquivo, aviso de versão nova e "Fechar o programa".
 * Versão 0.5.0: como sai o papel em cada impressora (letra, espaços, o que
 * aparece), com prévia e teste; "Imprimir teste" sai como curiosidade.
 * Versão 0.6.1: visual novo (barra de título escura, faixa de situação com a
 * impressora animada, ícones, fontes e logo do site, papel com picote).
 * Versão 0.6.2: margem esquerda e direita no papel (padrão 3 letras de cada
 * lado), feita com espaços para funcionar em qualquer marca de impressora.
 * Versão 0.7.0: tamanho de letra de cada parte do papel, espaço em cima e
 * embaixo, mesa em destaque na comanda e prévia sempre à vista na edição.
 */
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { getDownloadURL, getMetadata, ref } from "firebase/storage";
import { DEFAULT_PEDIDOS_CONFIG, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC, sanitizePedidosConfig } from "../../../src/pedidos/config";
import {
  DEFAULT_TICKET_STYLE,
  isJobExpired,
  lineSize,
  MAX_FEED,
  MAX_MARGIN,
  MAX_ITEM_GAP,
  PRINT_AGENT_FILE,
  printerForSector,
  printQueueHoursOf,
  queueMaxAgeMs,
  sizeCols,
  TEXT_SIZES,
  ticketLayout,
  type PrintJob,
  type TextSize,
  type TicketLine,
  type TicketStyle,
} from "../../../src/pedidos/printJobs";
import { filterRecent, recentCode, type RecentPrint } from "../shared/history";
import { ipcErrorMessage, type AgentApi, type AgentInfo, type WindowsPrinter } from "../shared/ipc";
import {
  ALL_SECTORS,
  cleanSectors,
  areaFor,
  colsFor,
  MAX_PRINTERS,
  printerProblem,
  printerTarget,
  type AgentSettings,
  type PrinterConfig,
} from "../shared/settings";
import { isNewerVersion } from "../shared/status";
import { h, mount } from "./dom";
import { heroPrinter, icon, type IconName } from "./icons";
import { auth, db, storage } from "./firebase";
import { Runner } from "./runner";
import { jobLines, sampleBill, sampleJob } from "../shared/testPrints";

declare global {
  interface Window {
    agent: AgentApi;
  }
}

const api = window.agent;
const root = document.getElementById("app") as HTMLElement;

let info: AgentInfo;
let settings: AgentSettings;
let user: User | null = null;
let runner: Runner | null = null;
let editing: PrinterConfig | null = null;
/** Prévia da edição: a comanda ou a conta do cliente. */
let previewBill = false;
let windowsPrinters: WindowsPrinter[] | null = null;
let autoStart = false;
/** Setores cadastrados no site (Pedidos → Setores), ao vivo. */
let siteSectors: string[] = [...DEFAULT_PEDIDOS_CONFIG.sectors];
let stopSectors: Unsubscribe | null = null;
let stopQueueRule: Unsubscribe | null = null;
/** Documento das regras da conta no site (Pedidos → Regras), onde fica a "Fila de impressão". */
const CLOSING_RULES_DOC = "fechamento";
const openJobs = new Set<string>();
const busy = new Set<string>();
/** Últimas 20 impressões deste computador (guardadas pelo processo principal). */
let recentList: RecentPrint[] = [];
const openRecent = new Set<string>();
/** Busca nas últimas impressões (código do papel ou número da comanda). */
let recentQuery = "";
/** Versão nova publicada no site (Pedidos → Impressão). */
let update: { version: string; url: string } | null = null;
const UPDATE_CHECK_MS = 6 * 3_600_000;

/** Mudança de impressoras mandada pelo site (mostra no cartão por 15 min). */
let remoteNote: { by: string; at: number } | null = null;
const REMOTE_NOTE_MS = 15 * 60_000;
/** Comandas já vistas: a que chega depois entra com destaque. */
const seenJobs = new Set<string>();
let jobsPrimed = false;

const el = {
  titlebar: h("header", { class: "titlebar" }),
  hero: h("section", { class: "hero", "aria-label": "Situação deste computador" }),
  update: h("div", { class: "banner-slot" }),
  jobs: h("section", { class: "card jobs", "aria-label": "Comandas" }),
  printers: h("section", { class: "card printers", "aria-label": "Impressoras" }),
  recent: h("section", { class: "card recent", "aria-label": "Últimas impressões" }),
  options: h("section", { class: "card options", "aria-label": "Este computador" }),
  toast: h("div", { class: "toast", role: "status", "aria-live": "polite" }),
};

// ── Utilidades ──

const hhmm = (ms: number) => new Date(ms).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const sectorLabel = (s: string) => (s === ALL_SECTORS ? "Qualquer outro setor" : s);
const dayTime = (ms: number) =>
  new Date(ms).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Impressoras fora agora (desligada, sem papel, travada…), com o motivo. */
const downPrinters = () =>
  settings.printers.flatMap((p) => {
    const health = runner?.printerHealth(p);
    return health && !health.ok ? [{ printer: p, error: health.error ?? "Com problema." }] : [];
  });

/** Três bipes (impressora caiu com pedido esperando). */
function alarm() {
  try {
    const ctx = new AudioContext();
    const t = ctx.currentTime;
    [0, 0.35, 0.7].forEach((d, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = i === 1 ? 660 : 880;
      gain.gain.setValueAtTime(0.0001, t + d);
      gain.gain.exponentialRampToValueAtTime(0.2, t + d + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.28);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t + d);
      osc.stop(t + d + 0.3);
    });
    window.setTimeout(() => void ctx.close(), 1500);
  } catch (e) {
    console.warn("Som de aviso:", e);
  }
}

let toastTimer: number | undefined;
function toast(message: string, tone: "ok" | "bad" = "ok") {
  mount(el.toast, icon(tone === "ok" ? "checkCircle" : "alertCircle", 18), h("span", {}, message));
  el.toast.className = `toast show ${tone}`;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (el.toast.className = "toast"), 5000);
}

/** Só redesenha quando algo mudou (não rouba o foco de quem usa o teclado). */
const lastDrawn = new Map<string, string>();
function changed(key: string, value: unknown) {
  const sig = JSON.stringify(value);
  if (lastDrawn.get(key) === sig) return false;
  lastDrawn.set(key, sig);
  return true;
}

type Tone = "ok" | "warn" | "bad" | "busy" | "muted";

function status(): { tone: Tone; text: string } {
  const s = runner?.state;
  if (!s) return { tone: "warn", text: "Conectando…" };
  if (s.listenError) return { tone: "bad", text: s.listenError.startsWith("Esta conta") ? "Conta sem permissão" : "Sem conexão" };
  if (!s.connected) return { tone: "bad", text: "Sem conexão" };
  if (settings.paused) return { tone: "warn", text: "Pausado" };
  if (!settings.printers.length) return { tone: "warn", text: "Sem impressora" };
  if (s.printing) return { tone: "busy", text: "Imprimindo…" };
  const down = downPrinters();
  if (down.length === 1) return { tone: "bad", text: `Impressora ${down[0].printer.name} com problema` };
  if (down.length) return { tone: "bad", text: `${down.length} impressoras com problema` };
  return { tone: "ok", text: "Pronto para imprimir" };
}

async function saveSettings(next: AgentSettings) {
  settings = await api.saveSettings(next);
  runner?.settingsChanged();
  renderLive();
}

async function togglePause() {
  if (!runner) return;
  await saveSettings({ ...settings, paused: !settings.paused });
  toast(settings.paused ? "Impressão pausada. As comandas ficam aguardando." : "Impressão retomada.");
}

async function logout() {
  if (!confirm("Sair da conta? As comandas param de sair neste computador até entrar de novo.")) return;
  runner?.stop();
  runner = null;
  await signOut(auth);
}

// ── Barra de título e situação ──

/** Barra de cima (arrasta a janela; os botões do Windows ficam à direita). */
function titlebar(account: boolean) {
  return h(
    "div",
    { class: "titlebar-inner" },
    h("img", { src: "logo.png", alt: "", class: "titlebar-logo" }),
    h("strong", { class: "titlebar-name" }, "Carcassonne", h("span", {}, " · Impressão")),
    h("span", { class: "titlebar-meta" }, `${info.computer} · versão ${info.version}`),
    h("div", { class: "spacer" }),
    account &&
      h(
        "div",
        { class: "account" },
        h("span", { class: "account-mail", title: "Conta conectada" }, user?.email ?? ""),
        h("button", { class: "tb-btn", onClick: () => void logout(), title: "Sair desta conta" }, icon("logOut", 14), "Sair"),
        h(
          "button",
          { class: "tb-btn danger", onClick: () => api.quit(), title: "Fecha de vez (pergunta antes). Fechado, nada é impresso. O X só esconde perto do relógio." },
          icon("power", 14),
          "Fechar o programa",
        ),
      ),
  );
}

function renderTop() {
  const st = status();
  api.setTrayState({ paused: settings.paused, status: st.text, alert: st.tone === "bad" });
  if (changed("titlebar", [user?.email])) mount(el.titlebar, titlebar(true));
  renderHero();
}

type HeroLook = { tone: Tone; icon: "printer" | IconName; title: string; detail: string[] };

/** O que a faixa de situação diz agora (a frase mais importante primeiro). */
function heroLook(): HeroLook {
  const s = runner?.state;
  if (!s) return { tone: "warn", icon: "loader", title: "Conectando…", detail: [] };
  if (s.listenError) {
    const noPerm = s.listenError.startsWith("Esta conta");
    return { tone: "bad", icon: noPerm ? "lock" : "wifiOff", title: noPerm ? "Conta sem permissão" : "Sem conexão", detail: [s.listenError] };
  }
  if (!s.connected) return { tone: "bad", icon: "wifiOff", title: "Sem conexão", detail: ["As comandas ficam guardadas no site e saem quando a internet voltar."] };
  if (settings.paused) return { tone: "warn", icon: "pause", title: "Impressão pausada", detail: ["As comandas ficam aguardando até retomar."] };
  if (!settings.printers.length) return { tone: "warn", icon: "printer", title: "Nenhuma impressora", detail: ["Cadastre a impressora ao lado para as comandas começarem a sair."] };
  const down = downPrinters();
  if (down.length)
    return {
      tone: "bad",
      icon: "alert",
      title: down.length === 1 ? `${down[0].printer.name} sem imprimir` : `${down.length} impressoras sem imprimir`,
      detail: [
        ...down.map((d) => `${d.printer.name}: ${d.error}`),
        `As comandas ${down.length > 1 ? "delas" : "dela"} ficam aguardando e saem sozinhas quando voltar. Confira cabo, energia, papel e tampa.`,
      ],
    };
  if (s.printing) {
    const job = s.jobs.find((j) => j.id === s.printing);
    const next = s.jobs.filter((j) => j.id !== s.printing && j.status === "pendente" && !isJobExpired(j, Date.now(), runner?.queueMaxAgeMs)).length;
    return { tone: "busy", icon: "printer", title: "Imprimindo…", detail: [job ? jobTitle(job) : "", next ? `Depois dela: mais ${next} na fila.` : ""].filter(Boolean) };
  }
  const orphan = unattendedSectors();
  if (orphan.length)
    return {
      tone: "warn",
      icon: "alert",
      title: orphan.length > 1 ? "Setores sem impressora" : `${orphan[0]} sem impressora`,
      detail: [`Comandas de ${orphan.join(", ")} aguardando: nenhuma impressora deste computador atende. Marque o setor numa impressora (Editar).`],
    };
  return { tone: "ok", icon: "printer", title: "Pronto para imprimir", detail: ["As comandas do site saem aqui assim que chegam."] };
}

/** Números da faixa: impressoras, impressos nas últimas horas, regra da fila. */
function heroStats(): string[] {
  const jobs = runner?.state.jobs ?? [];
  const printed = jobs.filter((j) => j.status === "impresso");
  const last = printed.reduce((m, j) => Math.max(m, j.printedAt ?? 0), 0);
  const waiting = jobs.filter((j) => (j.status === "pendente" || j.status === "erro") && !isJobExpired(j, Date.now(), runner?.queueMaxAgeMs)).length;
  const maxAge = runner?.queueMaxAgeMs;
  return [
    `${settings.printers.length} ${settings.printers.length === 1 ? "impressora" : "impressoras"}`,
    `${printed.length} ${printed.length === 1 ? "papel" : "papéis"} nas últimas 6 h${last ? ` · último às ${hhmm(last)}` : ""}`,
    waiting ? `${waiting} aguardando` : "",
    maxAge === null ? "Fila sem limite de tempo" : `Fila: até ${Math.round((maxAge ?? 0) / 3_600_000)} h`,
  ].filter(Boolean);
}

function renderHero() {
  const look = heroLook();
  const stats = runner ? heroStats() : [];
  if (!changed("hero", [look, stats, settings.paused])) return;
  const art = look.icon === "printer" ? heroPrinter() : icon(look.icon, 30, look.icon === "loader" ? "spin" : "");
  mount(
    el.hero,
    h(
      "div",
      { class: `hero-card ${look.tone}${look.tone === "busy" ? " printing" : ""}`, role: look.tone === "bad" ? "alert" : "status" },
      h("div", { class: "hero-art" }, art),
      h(
        "div",
        { class: "hero-text" },
        h("h1", {}, look.title),
        look.detail.map((d, i) => h("p", { class: i === 0 ? "hero-detail" : "hero-detail sub" }, d)),
        stats.length > 0 && h("ul", { class: "hero-stats", "aria-label": "Resumo" }, stats.map((t) => h("li", {}, t))),
      ),
      h(
        "button",
        { class: settings.paused ? "btn primary hero-btn" : "btn hero-btn", onClick: () => void togglePause(), title: "Atalho: Ctrl+P" },
        icon(settings.paused ? "play" : "pause", 16),
        settings.paused ? "Retomar a impressão" : "Pausar",
        h("kbd", {}, "Ctrl+P"),
      ),
    ),
  );
}

function renderUpdate() {
  if (!changed("update", update)) return;
  mount(
    el.update,
    update &&
      h(
        "div",
        { class: "banner ok", role: "status" },
        icon("sparkles", 18),
        h("span", {}, h("strong", {}, `Versão nova: ${update.version}`), ` (esta é a ${info.version}). Depois de baixar, feche este programa (Fechar o programa, no alto) e abra o arquivo novo.`),
        h("button", { class: "btn small", onClick: () => update && api.openExternal(update.url) }, icon("download", 14), "Baixar a versão nova"),
      ),
  );
}

/** Confere no site se há versão nova do programa (ao entrar e a cada 6 h). */
async function checkUpdate() {
  try {
    const fileRef = ref(storage, PRINT_AGENT_FILE);
    const meta = await getMetadata(fileRef);
    const version = meta.customMetadata?.version ?? "";
    if (isNewerVersion(version, info.version)) {
      if (update?.version !== version) api.log(`Versão nova disponível: ${version}`);
      update = { version, url: await getDownloadURL(fileRef) };
    } else update = null;
  } catch (e) {
    console.warn("Não deu para conferir a versão:", e);
  }
  renderUpdate();
}

/** Setores com comanda esperando que nenhuma impressora deste computador atende. */
function unattendedSectors(): string[] {
  const now = Date.now();
  const sectors = new Set<string>();
  for (const job of runner?.state.jobs ?? []) {
    if ((job.status === "pendente" || job.status === "erro") && !isJobExpired(job, now, runner?.queueMaxAgeMs) && !printerForSector(settings.printers, job.sector)) sectors.add(job.sector);
  }
  return [...sectors];
}

// ── Comandas ──

const JOB_STATUS: Record<PrintJob["status"], [Tone, string, IconName]> = {
  pendente: ["warn", "Aguardando", "clock"],
  imprimindo: ["busy", "Imprimindo", "loader"],
  impresso: ["ok", "Impresso", "check"],
  erro: ["bad", "Erro", "alertCircle"],
  cancelado: ["muted", "Cancelado", "ban"],
};

/** "Comanda 1015 · Cozinha" / "Teste · Bar". */
const jobTitle = (job: PrintJob) => (job.kind === "teste" ? `Teste · ${job.sector}` : (job.comanda ? `Comanda ${job.comanda} · ${job.sector}` : job.sector));

async function reprint(job: PrintJob) {
  if (!runner || busy.has(job.id)) return;
  busy.add(job.id);
  lastDrawn.delete("jobs");
  renderJobs();
  try {
    const printer = await runner.reprint(job);
    toast(`Enviado para ${printer}.`);
  } catch (error) {
    toast(`Não imprimiu: ${ipcErrorMessage(error)}`, "bad");
  } finally {
    busy.delete(job.id);
    lastDrawn.delete("jobs");
    renderJobs();
  }
}

function jobRow(job: PrintJob, now: number, fresh: boolean) {
  const expired = job.status !== "impresso" && job.status !== "cancelado" && isJobExpired(job, now, runner?.queueMaxAgeMs);
  const [tone, label, ic] = expired ? (["muted", "Não saiu", "clock"] as [Tone, string, IconName]) : JOB_STATUS[job.status];
  const meta = [job.table && `Mesa ${job.table}`, job.waiter && `Garçom: ${job.waiter}`, job.kind === "teste" && job.createdByName && `Enviado por ${job.createdByName}`]
    .filter(Boolean)
    .join(" · ");
  const open = openJobs.has(job.id);
  const printer = printerForSector(settings.printers, job.sector);
  const maxAge = runner?.queueMaxAgeMs;
  const note =
    job.status === "impresso" && job.printer
      ? h("small", { class: "job-note" }, `Saiu em ${job.printer}${job.printedAt ? ` às ${hhmm(job.printedAt)}` : ""}`)
      : job.status === "cancelado"
        ? h("small", { class: "job-note" }, `Cancelado no site${job.canceledByName ? ` por ${job.canceledByName}` : ""}${job.canceledAt ? ` às ${hhmm(job.canceledAt)}` : ""}. Não sai sozinha.`)
        : expired
          ? h("small", { class: "job-note" }, `Passou do tempo da fila${maxAge ? ` (${Math.round(maxAge / 3_600_000)} h)` : ""}. Se ainda precisar, imprima à mão.`)
          : job.status === "erro"
            ? h("small", { class: "job-note bad" }, `${job.error || "Falhou"} · ${job.attempts} ${job.attempts === 1 ? "tentativa" : "tentativas"}; tenta de novo sozinho.`)
            : null;
  return h(
    "li",
    { class: `job ${tone}${fresh ? " fresh" : ""}` },
    h("span", { class: `state ${tone}` }, icon(ic, 14, ic === "loader" ? "spin" : ""), label),
    h(
      "div",
      { class: "job-text" },
      h("strong", {}, jobTitle(job), job.resentFrom && h("span", { class: "tag" }, "reenvio")),
      meta && h("small", {}, meta),
      note,
    ),
    h("span", { class: "time", title: job.createdAt ? `Chegou às ${hhmm(job.createdAt)}` : "" }, job.createdAt ? hhmm(job.createdAt) : "agora"),
    h(
      "div",
      { class: "job-actions" },
      h(
        "button",
        {
          class: "icon-btn",
          "aria-expanded": String(open),
          "aria-label": open ? "Esconder o papel" : "Ver o papel",
          title: open ? "Esconder o papel" : "Ver o papel",
          onClick: () => {
            if (open) openJobs.delete(job.id);
            else openJobs.add(job.id);
            lastDrawn.delete("jobs");
            renderJobs();
          },
        },
        icon(open ? "eyeOff" : "eye", 16),
      ),
      h(
        "button",
        { class: "btn small", disabled: busy.has(job.id) || !printer, title: printer ? `Imprime em ${printer.name}` : "Nenhuma impressora atende este setor", onClick: () => void reprint(job) },
        icon(busy.has(job.id) ? "loader" : job.status === "impresso" ? "rotate" : "printer", 14, busy.has(job.id) ? "spin" : ""),
        busy.has(job.id) ? "Imprimindo…" : job.status === "impresso" ? "De novo" : "Imprimir",
      ),
    ),
    open && h("div", { class: "job-paper" }, ticketPreview(jobLines(job, printer, now), printer)),
  );
}

function renderJobs() {
  const s = runner?.state;
  const now = Date.now();
  const jobs = s?.jobs ?? [];
  const maxAge = runner?.queueMaxAgeMs;
  if (!changed("jobs", [jobs, s?.printing, [...openJobs], [...busy], settings.printers, maxAge, Math.floor(now / 60_000)])) return;
  // A primeira lista (ao abrir) não pisca; depois, só o que chegou agora
  const fresh = new Set(jobsPrimed ? jobs.filter((j) => !seenJobs.has(j.id)).map((j) => j.id) : []);
  jobs.forEach((j) => seenJobs.add(j.id));
  if (s?.connected) jobsPrimed = true;
  const counts = { wait: 0, done: 0 };
  for (const j of jobs) {
    if (j.status === "impresso") counts.done++;
    else if ((j.status === "pendente" || j.status === "erro") && !isJobExpired(j, now, maxAge)) counts.wait++;
  }
  mount(
    el.jobs,
    h(
      "div",
      { class: "card-head" },
      h("h2", {}, icon("file", 18), "Comandas"),
      h("small", { title: "Regra do site: Pedidos → Regras → Fila de impressão" }, `Últimas 6 horas · ${counts.done} impressas${counts.wait ? ` · ${counts.wait} aguardando` : ""}`),
    ),
    jobs.length
      ? h(
          "ul",
          { class: "job-list" },
          jobs.map((j) => jobRow(j, now, fresh.has(j.id))),
        )
      : h(
          "div",
          { class: "empty big" },
          heroPrinter(),
          h("strong", {}, "Nenhuma comanda nas últimas horas"),
          h("span", {}, "As que chegarem do site aparecem aqui e saem na impressora na hora."),
        ),
  );
}

// ── Prévia do papel ──

/**
 * Prévia do papel como a impressora desenha: largura total do papel, margem
 * esquerda em letra normal (também antes das letras maiores) e o texto na área,
 * cada linha no tamanho dela.
 * Sem impressora (já apagada): 80 mm sem margem, como o papel foi montado.
 */
function ticketPreview(lines: TicketLine[], printer: Pick<PrinterConfig, "width" | "style"> | null) {
  const full = printer ? colsFor(printer.width) : 48;
  const { left, width: cols } = printer ? areaFor(printer) : { left: 0, width: 48 };
  // Um elemento por linha (o mesmo nó em duas linhas sairia de uma delas)
  const margin = () => (left ? h("span", { class: "m" }, " ".repeat(left)) : null);
  return h(
    "div",
    { class: full > 40 ? "ticket w80" : "ticket", role: "img", "aria-label": "Prévia do papel", style: `--cols:${full}` },
    lines.flatMap((l) => {
      if (l.kind === "rule") return [h("div", {}, margin(), "-".repeat(cols))];
      if (l.kind === "feed") return Array.from({ length: Math.max(1, l.lines) }, () => h("div", {}, " "));
      const size = lineSize(l);
      const width = sizeCols(cols, size);
      const text = l.align === "center" ? " ".repeat(Math.max(0, Math.floor((width - l.text.length) / 2))) + l.text : l.text;
      return [h("div", { class: `s-${size}${l.bold ? " bold" : ""}` }, margin(), h("span", { class: "t" }, text || " "))];
    }),
  );
}

// ── Impressoras ──

async function testPrinter(p: PrinterConfig) {
  if (!runner || busy.has(p.id)) return;
  busy.add(p.id);
  lastDrawn.delete("printers");
  renderPrinters();
  try {
    await runner.testPrint(p);
    toast(`Teste enviado para ${p.name}.`);
  } catch (error) {
    toast(`${p.name}: ${ipcErrorMessage(error)}`, "bad");
  } finally {
    busy.delete(p.id);
    lastDrawn.delete("printers");
    renderPrinters();
  }
}

async function removePrinter(p: PrinterConfig) {
  if (!confirm(`Remover a impressora ${p.name}? As comandas dos setores dela ficam aguardando até outra impressora atender.`)) return;
  await saveSettings({ ...settings, printers: settings.printers.filter((x) => x.id !== p.id) });
  toast(`${p.name} removida.`);
}

function printerRow(p: PrinterConfig) {
  const health = runner?.printerHealth(p) ?? null;
  const tone: Tone = health ? (health.ok ? "ok" : "bad") : "muted";
  return h(
    "li",
    { class: `printer ${tone}` },
    h(
      "div",
      { class: "printer-head" },
      h("span", { class: `printer-badge ${tone}` }, icon("printer", 18)),
      h(
        "div",
        { class: "printer-title" },
        h("strong", {}, p.name),
        h("small", {}, icon(p.kind === "rede" ? "network" : "usb", 12), `${printerTarget(p).replace(/^(Rede|Windows): /, "")} · ${p.width} mm${p.cut ? "" : " · sem corte"}`),
      ),
      h(
        "div",
        { class: "printer-tools" },
        h("button", { class: "icon-btn", "aria-label": `Editar ${p.name}`, title: "Editar", onClick: () => openForm(p) }, icon("pencil", 15)),
        h("button", { class: "icon-btn danger", "aria-label": `Remover ${p.name}`, title: "Remover", onClick: () => void removePrinter(p) }, icon("trash", 15)),
      ),
    ),
    h(
      "div",
      { class: "chips" },
      p.sectors.map((s) =>
        s === ALL_SECTORS || siteSectors.some((x) => x.toLowerCase() === s.toLowerCase())
          ? h("span", { class: "chip" }, sectorLabel(s))
          : h("span", { class: "chip warn", title: "Este setor não está cadastrado no site (Pedidos → Setores): nenhuma comanda vai para ele." }, `${s} (fora do site)`),
      ),
    ),
    h(
      "div",
      { class: "printer-foot" },
      h(
        "span",
        { class: `printer-state ${tone}` },
        h("span", { class: "dot" }),
        health ? (health.ok ? (health.at ? `Funcionando · último envio às ${hhmm(health.at)}` : "Ligada e pronta") : (health.error ?? "Falhou")) : "Esperando o primeiro sinal",
      ),
      h(
        "button",
        { class: "btn small", disabled: busy.has(p.id), onClick: () => void testPrinter(p) },
        icon(busy.has(p.id) ? "loader" : "printer", 14, busy.has(p.id) ? "spin" : ""),
        busy.has(p.id) ? "Imprimindo…" : "Imprimir teste",
      ),
    ),
  );
}

function renderPrinters() {
  if (editing) return;
  formLayout(false);
  const note = remoteNote && Date.now() - remoteNote.at < REMOTE_NOTE_MS ? remoteNote : null;
  if (!changed("printers", [settings.printers, runner?.state.health, runner?.state.live, [...busy], siteSectors, note])) return;
  mount(
    el.printers,
    h("div", { class: "card-head" }, h("h2", {}, icon("printer", 18), "Impressoras"), h("small", {}, `${settings.printers.length} de ${MAX_PRINTERS}`)),
    note &&
      h(
        "p",
        { class: "remote-note", role: "status" },
        icon("globe", 14),
        `Alteradas pelo site${note.by ? ` por ${note.by}` : ""} às ${hhmm(note.at)}`,
      ),
    settings.printers.length
      ? h(
          "ul",
          { class: "printer-list" },
          settings.printers.map(printerRow),
        )
      : h(
          "div",
          { class: "empty" },
          h("strong", {}, "Nenhuma impressora ainda"),
          h("span", {}, "Cadastre cada impressora térmica e marque os setores que ela imprime (Bar, Cozinha…). Também dá para cadastrar pelo site: Pedidos → Impressão."),
        ),
    settings.printers.length < MAX_PRINTERS && h("button", { class: "btn primary wide", onClick: () => openForm(null) }, icon("plus", 16), "Adicionar impressora"),
  );
}

// ── Formulário da impressora ──

const SIZE_LABEL: Record<TextSize, string> = { normal: "Normal", alta: "Alta", media: "Média", mediaAlta: "Média alta", grande: "Grande" };

const looksThermal = (name: string) => /pos|t[ée]rmic|therm|epson|tm-|knup|elgin|bematech|daruma|tanca|sweda|control ?id|58|80/i.test(name);

function openForm(p: PrinterConfig | null) {
  editing = p
    ? { ...p, sectors: [...p.sectors], style: { ...p.style } }
    : {
        id: crypto.randomUUID(),
        name: "",
        kind: "windows",
        windowsName: "",
        ip: "",
        port: 9100,
        width: 80,
        sectors: settings.printers.length ? [] : [...siteSectors],
        cut: true,
        style: { ...DEFAULT_TICKET_STYLE },
      };
  previewBill = false;
  renderForm();
  el.printers.scrollIntoView({ block: "start" });
  void loadWindowsPrinters();
}

/** Editando: o formulário e a prévia usam a tela toda (a fila continua imprimindo). */
const formLayout = (on: boolean) => el.printers.closest(".grid")?.classList.toggle("editing", on);

function closeForm() {
  editing = null;
  lastDrawn.delete("printers");
  renderPrinters();
}

async function loadWindowsPrinters() {
  windowsPrinters = null;
  try {
    windowsPrinters = await api.listPrinters();
  } catch {
    windowsPrinters = [];
  }
  if (editing && editing.kind === "windows" && !editing.windowsName) {
    const guess = windowsPrinters.find((w) => looksThermal(w.name)) ?? windowsPrinters.find((w) => w.isDefault);
    if (guess) editing.windowsName = guess.name;
  }
  if (editing) renderForm();
}

async function testNetwork(button: HTMLButtonElement) {
  if (!editing) return;
  button.disabled = true;
  button.textContent = "Testando…";
  try {
    await api.testNetwork(editing.ip.trim(), editing.port);
    toast("Conectou na impressora.");
  } catch (error) {
    toast(ipcErrorMessage(error), "bad");
  } finally {
    button.disabled = false;
    button.textContent = "Testar conexão";
  }
}

function renderForm() {
  const p = editing;
  if (!p) return;
  const isNew = !settings.printers.some((x) => x.id === p.id);
  const errorEl = h("p", { class: "form-error", role: "alert" });
  const isSite = (s: string) => siteSectors.some((x) => x.toLowerCase() === s.toLowerCase());
  const extras = p.sectors.filter((s) => s !== ALL_SECTORS && !isSite(s));
  const setSectors = (list: string[]) => {
    p.sectors = cleanSectors(list);
    updatePreview();
  };
  const rerender = () => {
    const focused = document.activeElement?.id;
    renderForm();
    if (focused) document.getElementById(focused)?.focus();
  };

  const sectorBox = (value: string) =>
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        id: `sector-${value}`,
        checked: p.sectors.includes(value),
        onChange: (e: Event) => {
          const on = (e.target as HTMLInputElement).checked;
          setSectors(on ? [...p.sectors, value] : p.sectors.filter((s) => s !== value));
        },
      }),
      sectorLabel(value),
    );

  const kindRadio = (value: PrinterConfig["kind"], text: string) =>
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "radio",
        name: "kind",
        id: `kind-${value}`,
        checked: p.kind === value,
        onChange: () => {
          p.kind = value;
          rerender();
        },
      }),
      text,
    );

  const widthRadio = (value: 58 | 80) =>
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "radio",
        name: "width",
        id: `width-${value}`,
        checked: p.width === value,
        onChange: () => {
          p.width = value;
          updatePreview();
        },
      }),
      `${value} mm`,
    );

  // ── Como sai o papel (prévia ao vivo, sempre à vista ao lado) ──
  const preview = h("div", { class: "preview-slot" });
  const updatePreview = () => {
    const sector = p.sectors.find((s) => s !== ALL_SECTORS) ?? (p.name.trim() || "Cozinha");
    const now = Date.now();
    mount(preview, ticketPreview(ticketLayout(previewBill ? sampleBill(now) : sampleJob(sector, now), areaFor(p).width, now, p.style), p));
  };
  const showPreview = (bill: boolean) => {
    if (previewBill === bill) return;
    previewBill = bill;
    for (const [id, on] of [["pv-comanda", !bill], ["pv-conta", bill]] as const) (document.getElementById(id) as HTMLInputElement | null)!.checked = on;
    updatePreview();
  };
  const setStyle = (patch: Partial<TicketStyle>, bill = false) => {
    p.style = { ...p.style, ...patch };
    // Mexeu numa parte da conta (ou só da comanda): a prévia mostra o papel certo
    showPreview(bill);
    updatePreview();
  };
  const styleCheck = (key: "showTable" | "showWaiter" | "showTime" | "showCode", text: string) =>
    h(
      "label",
      { class: "check" },
      h("input", { type: "checkbox", id: `ps-${key}`, checked: p.style[key], onChange: (e: Event) => setStyle({ [key]: (e.target as HTMLInputElement).checked }) }),
      text,
    );
  const sizeSelect = (key: "topSize" | "itemSize" | "noteSize" | "infoSize" | "sectorSize" | "billSize", label: string) =>
    h(
      "label",
      { class: "field" },
      label,
      h(
        "select",
        { id: `ps-${key}`, onChange: (e: Event) => setStyle({ [key]: (e.target as HTMLSelectElement).value as TextSize }, key === "billSize") },
        TEXT_SIZES.map((v) => h("option", { value: v, selected: p.style[key] === v }, SIZE_LABEL[v] + (v === DEFAULT_TICKET_STYLE[key] ? " (padrão)" : ""))),
      ),
    );
  const numberSelect = (key: "itemGap" | "topFeed" | "feed" | "marginLeft" | "marginRight", label: string, max: number, unit: [string, string, string]) =>
    h(
      "label",
      { class: "field" },
      label,
      h(
        "select",
        { id: `ps-${key}`, onChange: (e: Event) => setStyle({ [key]: Number((e.target as HTMLSelectElement).value) }, previewBill && key !== "itemGap") },
        Array.from({ length: max + 1 }, (_, n) =>
          h("option", { value: String(n), selected: n === p.style[key] }, (n === 0 ? unit[0] : n === 1 ? `1 ${unit[1]}` : `${n} ${unit[2]}`) + (n === DEFAULT_TICKET_STYLE[key] ? " (padrão)" : "")),
        ),
      ),
    );
  const LINES: [string, string, string] = ["Nenhum", "linha", "linhas"];
  const LETTERS: [string, string, string] = ["Nenhuma", "letra", "letras"];
  const testStyle = async (button: HTMLButtonElement) => {
    if (!runner) return;
    if (p.kind === "windows" && !p.windowsName) return void (errorEl.textContent = "Escolha a impressora do Windows para imprimir o teste.");
    if (p.kind === "rede" && printerProblem({ ...p, name: p.name || "x", sectors: ["x"] })) return void (errorEl.textContent = printerProblem({ ...p, name: p.name || "x", sectors: ["x"] }));
    errorEl.textContent = "";
    button.disabled = true;
    button.textContent = "Imprimindo…";
    try {
      await runner.testStyle(p, previewBill);
      toast(`${previewBill ? "Conta" : "Comanda"} de teste enviada. Se ficou bom, é só salvar.`);
    } catch (error) {
      toast(ipcErrorMessage(error), "bad");
    } finally {
      button.disabled = false;
      button.textContent = "Imprimir teste com estes ajustes";
    }
  };
  const paperSection = [
    h(
      "fieldset",
      {},
      h("legend", {}, "Tamanho da letra"),
      h(
        "div",
        { class: "pairs" },
        sizeSelect("topSize", "Mesa (em destaque)"),
        sizeSelect("itemSize", "Itens"),
        sizeSelect("noteSize", "Observações dos itens"),
        sizeSelect("infoSize", "Comanda, garçom e horário"),
        sizeSelect("sectorSize", "Setor"),
        sizeSelect("billSize", "Conta do cliente"),
      ),
      h("small", { class: "hint" }, "Alta: mais alta, na mesma largura (cabe o mesmo texto por linha). Média: uma vez e meia a normal. Média alta: a média, mais alta. Grande: o dobro."),
      h("small", { class: "hint" }, "Se no papel a Média sair igual à Grande, a impressora não tem essa letra: a Alta funciona em todas."),
    ),
    h(
      "fieldset",
      {},
      h("legend", {}, "Espaços do papel"),
      h(
        "div",
        { class: "pairs" },
        numberSelect("topFeed", "Em cima", MAX_FEED, LINES),
        numberSelect("feed", "Embaixo, antes do corte", MAX_FEED, LINES),
        numberSelect("marginLeft", "Margem esquerda", MAX_MARGIN, LETTERS),
        numberSelect("marginRight", "Margem direita", MAX_MARGIN, LETTERS),
        numberSelect("itemGap", "Entre os itens", MAX_ITEM_GAP, LINES),
      ),
      h("small", { class: "hint" }, "Começo das linhas saindo cortado: aumente a margem esquerda. Texto encostado na borda: aumente as duas."),
    ),
    h(
      "fieldset",
      {},
      h("legend", {}, "O que aparece"),
      styleCheck("showTable", "Mesa (sem ela, o destaque é o número da comanda)"),
      styleCheck("showWaiter", "Garçom"),
      styleCheck("showTime", "Data e horário"),
      styleCheck("showCode", "Código no fim (#), para achar o papel nas últimas impressões"),
      h("small", { class: "hint" }, "Na conta do cliente valem a letra dela, os espaços do papel e o código."),
    ),
    h(
      "button",
      {
        type: "button",
        class: "btn small",
        onClick: () => {
          p.style = { ...DEFAULT_TICKET_STYLE };
          rerender();
        },
      },
      icon("rotate", 14),
      "Voltar o papel ao padrão",
    ),
  ];
  const previewTab = (bill: boolean, text: string) =>
    h(
      "label",
      { class: "check" },
      h("input", { type: "radio", name: "preview", id: bill ? "pv-conta" : "pv-comanda", checked: previewBill === bill, onChange: () => ((previewBill = bill), updatePreview()) }),
      text,
    );
  const previewPane = h(
    "aside",
    { class: "form-preview", "aria-label": "Prévia do papel" },
    h("div", { class: "row wrap" }, h("strong", {}, "Prévia"), previewTab(false, "Comanda"), previewTab(true, "Conta")),
    preview,
    h("button", { type: "button", class: "btn small", onClick: (e: Event) => void testStyle(e.currentTarget as HTMLButtonElement) }, icon("printer", 14), "Imprimir teste com estes ajustes"),
  );
  updatePreview();

  const form = h(
    "form",
    {
      class: "printer-form",
      onSubmit: async (e: Event) => {
        e.preventDefault();
        const problem = printerProblem(p);
        if (problem) {
          errorEl.textContent = problem;
          return;
        }
        const printers = isNew ? [...settings.printers, p] : settings.printers.map((x) => (x.id === p.id ? p : x));
        editing = null;
        await saveSettings({ ...settings, printers });
        toast(`${p.name} salva. Use "Imprimir teste" para conferir.`);
        (el.printers.querySelector(".printer:last-child button") as HTMLButtonElement | null)?.focus();
      },
      onKeydown: (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          closeForm();
        }
      },
    },
    h("div", { class: "card-head" }, h("h2", {}, icon(isNew ? "plus" : "pencil", 18), isNew ? "Nova impressora" : `Editar ${p.name}`), h("small", {}, h("kbd", {}, "Esc"), " cancela")),
    h(
      "div",
      { class: "form-cols" },
      h(
        "div",
        { class: "form-fields" },
        h(
          "label",
          { class: "field" },
          "Nome",
          h("input", { id: "pf-name", value: p.name, placeholder: "Bar, Cozinha…", maxLength: 40, autofocus: true, onInput: (e: Event) => (p.name = (e.target as HTMLInputElement).value) }),
        ),
        h("fieldset", {}, h("legend", {}, "Como ela está ligada"), kindRadio("windows", "No computador (cabo USB, instalada no Windows)"), kindRadio("rede", "Na rede (cabo de rede ou Wi-Fi)")),
        p.kind === "windows"
          ? h(
              "div",
              { class: "field" },
              h("label", { for: "pf-windows" }, "Impressora do Windows"),
              h(
                "div",
                { class: "row" },
                h(
                  "select",
                  { id: "pf-windows", onChange: (e: Event) => (p.windowsName = (e.target as HTMLSelectElement).value) },
                  h("option", { value: "" }, windowsPrinters === null ? "Carregando…" : "Escolha…"),
                  (windowsPrinters ?? []).map((w) => h("option", { value: w.name, selected: w.name === p.windowsName }, w.displayName + (w.isDefault ? " (padrão)" : ""))),
                  // Configurada antes e sumiu do Windows: continua aparecendo
                  p.windowsName && windowsPrinters && !windowsPrinters.some((w) => w.name === p.windowsName) && h("option", { value: p.windowsName, selected: true }, `${p.windowsName} (não encontrada)`),
                ),
                h("button", { type: "button", class: "btn small", onClick: () => void loadWindowsPrinters() }, icon("rotate", 14), "Atualizar"),
              ),
              h("small", { class: "hint" }, "Não aparece? Ligue o cabo e instale o driver do fabricante; depois toque em Atualizar."),
            )
          : h(
              "div",
              { class: "field" },
              h(
                "div",
                { class: "row" },
                h(
                  "label",
                  { class: "field grow" },
                  "IP da impressora",
                  h("input", { id: "pf-ip", value: p.ip, placeholder: "192.168.0.50", inputMode: "decimal", onInput: (e: Event) => (p.ip = (e.target as HTMLInputElement).value.trim()) }),
                ),
                h(
                  "label",
                  { class: "field port" },
                  "Porta",
                  h("input", { id: "pf-port", type: "number", value: String(p.port), min: 1, max: 65535, onInput: (e: Event) => (p.port = Number((e.target as HTMLInputElement).value)) }),
                ),
              ),
              h("button", { type: "button", class: "btn small", onClick: (e: Event) => void testNetwork(e.currentTarget as HTMLButtonElement) }, "Testar conexão"),
              h("small", { class: "hint" }, "O IP sai no cupom de configuração da impressora (em muitas, segurando o botão de avançar papel ao ligar)."),
            ),
        h("fieldset", {}, h("legend", {}, "Largura do papel"), widthRadio(80), widthRadio(58)),
        h(
          "fieldset",
          {},
          h("legend", {}, "Setores que ela imprime"),
          siteSectors.map(sectorBox),
          sectorBox(ALL_SECTORS),
          h(
            "label",
            { class: "field" },
            "Outros setores (separados por vírgula; o normal é criar o setor no site, em Pedidos → Setores)",
            h("input", {
              id: "pf-extra",
              value: extras.join(", "),
              placeholder: "Ex.: Caixa, Churrasqueira",
              onInput: (e: Event) => {
                const typed = (e.target as HTMLInputElement).value.split(",").map((s) => s.trim());
                setSectors([...p.sectors.filter((s) => s === ALL_SECTORS || isSite(s)), ...typed]);
              },
            }),
          ),
        ),
        h("label", { class: "check" }, h("input", { type: "checkbox", id: "pf-cut", checked: p.cut, onChange: (e: Event) => (p.cut = (e.target as HTMLInputElement).checked) }), "Cortar o papel no fim (impressora com guilhotina)"),
        paperSection,
      ),
      previewPane,
    ),
    errorEl,
    h("div", { class: "form-actions" }, h("button", { type: "submit", class: "btn primary" }, icon("check", 16), "Salvar"), h("button", { type: "button", class: "btn", onClick: closeForm }, "Cancelar")),
  );
  mount(el.printers, form);
  formLayout(true);
  if (!document.activeElement || document.activeElement === document.body) (form.querySelector("#pf-name") as HTMLInputElement | null)?.focus();
}

// ── Últimas impressões ──

async function reprintRecent(r: RecentPrint) {
  const key = `r:${r.id}`;
  if (busy.has(key)) return;
  busy.add(key);
  renderRecent();
  try {
    toast(`Enviado para ${await api.reprintRecent(r.id)}.`);
  } catch (error) {
    toast(`Não imprimiu: ${ipcErrorMessage(error)}`, "bad");
  } finally {
    busy.delete(key);
    renderRecent();
  }
}

function recentRow(r: RecentPrint) {
  const key = `r:${r.id}`;
  const open = openRecent.has(r.id);
  const printer = settings.printers.find((p) => p.id === r.printerId);
  return h(
    "li",
    { class: "recent-item" },
    h("div", { class: "job-text" }, h("strong", {}, r.docName), h("small", {}, h("span", { class: "paper-code" }, `#${recentCode(r)}`), ` · ${r.printerName} · ${dayTime(r.at)}`)),
    h(
      "div",
      { class: "job-actions" },
      h(
        "button",
        {
          class: "icon-btn",
          "aria-expanded": String(open),
          "aria-label": open ? "Esconder o papel" : "Ver o papel",
          title: open ? "Esconder o papel" : "Ver o papel",
          onClick: () => {
            if (open) openRecent.delete(r.id);
            else openRecent.add(r.id);
            renderRecent();
          },
        },
        icon(open ? "eyeOff" : "eye", 16),
      ),
      h(
        "button",
        {
          class: "icon-btn",
          disabled: busy.has(key) || !printer,
          "aria-label": `Imprimir de novo: ${r.docName}`,
          title: printer ? `Imprimir de novo em ${printer.name}` : "Essa impressora não está mais cadastrada",
          onClick: () => void reprintRecent(r),
        },
        icon(busy.has(key) ? "loader" : "rotate", 16, busy.has(key) ? "spin" : ""),
      ),
    ),
    open && h("div", { class: "job-paper" }, ticketPreview(r.lines, printer ?? null)),
  );
}

// A busca fica fora do redesenho da lista: digitar não perde o foco
const recentSearch = h("input", {
  type: "search",
  id: "recent-search",
  placeholder: "Código do papel ou comanda  (Ctrl+F)",
  "aria-label": "Buscar nas últimas impressões pelo código do papel ou pelo número da comanda. Enter imprime de novo a primeira achada.",
  onInput: (e: Event) => {
    recentQuery = (e.target as HTMLInputElement).value;
    renderRecent();
  },
  onKeydown: (e: KeyboardEvent) => {
    // Enter: a outra via sai na hora (a primeira achada)
    if (e.key === "Enter" && recentQuery.trim()) {
      e.preventDefault();
      const first = filterRecent(recentList, recentQuery)[0];
      if (first) void reprintRecent(first);
      else toast(`Nada com "${recentQuery.trim()}" nas últimas 20 impressões.`, "bad");
      return;
    }
    if (e.key === "Escape" && recentQuery) {
      e.preventDefault();
      recentSearch.value = "";
      recentQuery = "";
      renderRecent();
    }
  },
});
const recentListSlot = h("div", { class: "recent-scroll" });
const recentHint = h("small", { class: "hint search-hint", hidden: true }, h("kbd", {}, "Enter"), " imprime de novo a primeira da lista");

function renderRecent() {
  if (!changed("recent", [recentList.map((r) => [r.id, r.at]), [...openRecent], [...busy].filter((k) => k.startsWith("r:")), settings.printers.map((p) => p.id), recentQuery])) return;
  if (!el.recent.contains(recentListSlot))
    mount(el.recent, h("div", { class: "card-head" }, h("h2", {}, icon("history", 18), "Últimas impressões"), h("small", {}, "deste computador")), h("div", { class: "search" }, icon("search", 15), recentSearch), recentHint, recentListSlot);
  (recentSearch.parentElement as HTMLElement).hidden = recentList.length === 0;
  const shown = filterRecent(recentList, recentQuery);
  recentHint.hidden = !recentQuery.trim() || !shown.length;
  mount(
    recentListSlot,
    !recentList.length
      ? h("p", { class: "empty" }, "As últimas 20 impressões aparecem aqui, para imprimir de novo (papel rasgou, cliente pediu outra via) sem abrir o site.")
      : shown.length
        ? h("ul", { class: "recent-list" }, shown.map(recentRow))
        : h("p", { class: "empty" }, `Nada com "${recentQuery.trim()}" nas últimas 20 impressões.`),
  );
}

// ── Este computador ──

function renderOptions() {
  mount(
    el.options,
    h("div", { class: "card-head" }, h("h2", {}, icon("monitor", 18), "Este computador")),
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        checked: autoStart,
        disabled: !info.packaged,
        onChange: async (e: Event) => {
          autoStart = await api.setAutoStart((e.target as HTMLInputElement).checked);
          renderOptions();
          toast(autoStart ? "O programa vai abrir sozinho quando o computador ligar." : "O programa não abre mais sozinho.");
        },
      }),
      "Abrir junto com o Windows",
    ),
    !info.packaged && h("small", { class: "hint" }, "Só no programa baixado (.exe)."),
    h("small", { class: "hint" }, "Fechar no X deixa o programa rodando perto do relógio (bandeja). Para fechar de vez: botão Fechar o programa, no topo, ou botão direito no ícone → Fechar o programa."),
    h(
      "button",
      { class: "btn small", onClick: () => void api.openLogs() },
      icon("folder", 14),
      "Abrir os registros",
    ),
    h("small", { class: "hint" }, "Registro do que foi impresso, das falhas e de quando cada impressora caiu ou voltou, um arquivo por dia (14 dias)."),
    h("small", { class: "hint" }, "Deixe o .exe numa pasta fixa (Documentos, por exemplo). Se mudar o arquivo de lugar, desmarque e marque de novo o \"Abrir junto com o Windows\"."),
  );
}

/** Acompanha os setores do site. Sem acesso (regras antigas): fica com Bar e Cozinha. */
function watchSectors() {
  stopSectors?.();
  stopSectors = onSnapshot(
    doc(db, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC),
    (snap) => {
      siteSectors = sanitizePedidosConfig(snap.exists() ? snap.data() : {}).sectors;
      renderPrinters();
    },
    (error) => console.warn("Setores do site indisponíveis:", error.message),
  );
  // Regra "Fila de impressão" (por quanto tempo um pedido que não saiu ainda sai sozinho)
  stopQueueRule?.();
  stopQueueRule = onSnapshot(
    doc(db, PEDIDOS_CONFIG_COLLECTION, CLOSING_RULES_DOC),
    (snap) => runner?.setQueueMaxAge(queueMaxAgeMs(printQueueHoursOf(snap.exists() ? snap.data() : {}))),
    (error) => console.warn("Regra da fila indisponível (fica 6 h):", error.message),
  );
}

// ── Telas ──

function renderLive() {
  if (!runner) return;
  renderTop();
  renderUpdate();
  renderJobs();
  renderPrinters();
  renderRecent();
}

async function startMain() {
  runner?.stop();
  lastDrawn.clear();
  editing = null;
  mount(root, el.titlebar, h("div", { class: "app-body" }, el.hero, el.update, h("main", { class: "grid" }, el.jobs, h("aside", { class: "side" }, el.printers, el.recent, el.options))), el.toast);
  runner = new Runner(db, api, info, () => settings, renderLive, alarm);
  // Mudança de impressoras mandada pelo site (Pedidos → Impressão)
  runner.busyReason = () => (editing ? "Alguém está mexendo nas impressoras no computador agora. Mande de novo daqui a pouco." : null);
  runner.onRemoteChange = async (next, by) => {
    remoteNote = { by, at: Date.now() };
    await saveSettings({ ...settings, printers: next.printers, paused: next.paused });
    lastDrawn.delete("printers");
    renderPrinters();
    toast(`Impressoras alteradas pelo site${by ? ` por ${by}` : ""}.`);
  };
  runner.start();
  api.log(`Entrou como ${user?.email ?? "?"}.`);
  void api.getLiveHealth().then((live) => runner?.setLive(live));
  void api.recentPrints().then((list) => {
    recentList = list;
    renderRecent();
  });
  void checkUpdate();
  watchSectors();
  renderLive();
  // Na primeira vez, já deixa abrindo junto com o Windows
  if (info.packaged && !settings.autoStartSet) {
    autoStart = await api.setAutoStart(true);
    settings = await api.saveSettings({ ...settings, autoStartSet: true });
  } else {
    autoStart = await api.getAutoStart();
  }
  renderOptions();
}

const AUTH_ERRORS: Record<string, string> = {
  "auth/invalid-credential": "E-mail ou senha incorretos.",
  "auth/invalid-email": "E-mail inválido.",
  "auth/user-disabled": "Esta conta foi desativada.",
  "auth/too-many-requests": "Muitas tentativas. Espere alguns minutos e tente de novo.",
  "auth/network-request-failed": "Sem internet. Confira a conexão do computador.",
};

function showLogin() {
  runner?.stop();
  runner = null;
  stopSectors?.();
  stopSectors = null;
  stopQueueRule?.();
  stopQueueRule = null;
  api.setTrayState({ paused: false, status: "Sem login", alert: true });
  const errorEl = h("p", { class: "form-error", role: "alert" });
  const email = h("input", { type: "email", id: "login-email", autocomplete: "username", required: true, autofocus: true });
  const password = h("input", { type: "password", id: "login-password", autocomplete: "current-password", required: true });
  const submit = h("button", { type: "submit", class: "btn primary wide" }, "Entrar");
  lastDrawn.delete("titlebar");
  mount(el.titlebar, titlebar(false));
  mount(
    root,
    el.titlebar,
    h(
      "main",
      { class: "login" },
      h(
        "form",
        {
          class: "card login-card",
          onSubmit: async (e: Event) => {
            e.preventDefault();
            errorEl.textContent = "";
            submit.disabled = true;
            submit.textContent = "Entrando…";
            try {
              await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
            } catch (error) {
              const code = (error as { code?: string }).code ?? "";
              errorEl.textContent = AUTH_ERRORS[code] ?? "Não foi possível entrar. Tente de novo.";
              submit.disabled = false;
              submit.textContent = "Entrar";
              password.select();
            }
          },
        },
        h("img", { src: "logo.png", alt: "", class: "login-logo" }),
        h("h1", {}, "Impressão das comandas"),
        h("p", { class: "muted" }, "Entre com a mesma conta do pub usada no painel do site. O programa fica conectado e abre sozinho com o Windows."),
        h("label", { class: "field" }, "E-mail", h("span", { class: "input-icon" }, icon("mail", 16), email)),
        h("label", { class: "field" }, "Senha", h("span", { class: "input-icon" }, icon("lock", 16), password)),
        errorEl,
        submit,
        h("small", { class: "hint center" }, `${info.computer} · versão ${info.version}`),
      ),
    ),
    el.toast,
  );
  email.focus();
}

async function boot() {
  [info, settings] = await Promise.all([api.info(), api.getSettings()]);
  api.onTogglePause(() => void togglePause());
  api.onGoodbye(async () => {
    await runner?.goodbye();
  });
  api.onLiveHealth((live) => runner?.setLive(live));
  api.onRecentPrints((list) => {
    recentList = list;
    renderRecent();
  });
  window.setInterval(() => runner && void checkUpdate(), UPDATE_CHECK_MS);
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "p") {
      e.preventDefault();
      void togglePause();
    }
    // Ctrl+F: busca nas últimas impressões (cliente pediu outra via)
    if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "f" && runner && recentList.length) {
      e.preventDefault();
      recentSearch.scrollIntoView({ block: "center", behavior: "smooth" });
      recentSearch.focus();
      recentSearch.select();
    }
  });
  // Atualiza os "não saiu", horários e avisos de vez em quando
  window.setInterval(() => {
    if (!runner) return;
    renderJobs();
    renderPrinters();
    renderHero();
  }, 60_000);
  onAuthStateChanged(auth, (u) => {
    const was = user?.uid;
    user = u;
    if (u && u.uid !== was) void startMain();
    if (!u) showLogin();
  });
}

void boot();
