/**
 * Tela do programa: entrar com a conta do pub, ver as comandas que
 * chegam, cadastrar as impressoras (e os setores de cada uma) e pausar.
 * Tudo funciona pelo teclado (Tab, Enter, Esc, Ctrl+P pausa).
 * Versão 0.4.0: situação ao vivo das impressoras, aviso com som, últimas 20
 * impressões, registro em arquivo, aviso de versão nova e "Fechar o programa".
 * Versão 0.5.0: como sai o papel em cada impressora (letra, espaços, o que
 * aparece), com prévia e teste; "Imprimir teste" sai como curiosidade.
 */
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from "firebase/auth";
import { doc, onSnapshot, type Unsubscribe } from "firebase/firestore";
import { getDownloadURL, getMetadata, ref } from "firebase/storage";
import { DEFAULT_PEDIDOS_CONFIG, PEDIDOS_CONFIG_COLLECTION, PEDIDOS_CONFIG_DOC, sanitizePedidosConfig } from "../../../src/pedidos/config";
import { DEFAULT_TICKET_STYLE, isJobExpired, MAX_FEED, MAX_ITEM_GAP, PRINT_AGENT_FILE, printerForSector, ticketLayout, type PrintJob, type TicketLine, type TicketStyle } from "../../../src/pedidos/printJobs";
import { filterRecent, recentCode, type RecentPrint } from "../shared/history";
import { ipcErrorMessage, type AgentApi, type AgentInfo, type WindowsPrinter } from "../shared/ipc";
import {
  ALL_SECTORS,
  cleanSectors,
  colsFor,
  MAX_PRINTERS,
  printerProblem,
  printerTarget,
  type AgentSettings,
  type PrinterConfig,
} from "../shared/settings";
import { isNewerVersion } from "../shared/status";
import { h, mount } from "./dom";
import { auth, db, storage } from "./firebase";
import { Runner } from "./runner";
import { jobLines, sampleJob } from "../shared/testPrints";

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
let windowsPrinters: WindowsPrinter[] | null = null;
let autoStart = false;
/** Setores cadastrados no site (Pedidos → Setores), ao vivo. */
let siteSectors: string[] = [...DEFAULT_PEDIDOS_CONFIG.sectors];
let stopSectors: Unsubscribe | null = null;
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

const el = {
  top: h("header", { class: "top" }),
  update: h("div", { class: "banner-slot" }),
  banner: h("div", { class: "banner-slot" }),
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
  el.toast.textContent = message;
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

// ── Topo e avisos ──

function renderTop() {
  const st = status();
  api.setTrayState({ paused: settings.paused, status: st.text, alert: st.tone === "bad" });
  if (!changed("top", [st, settings.paused, user?.email])) return;
  mount(
    el.top,
    h(
      "div",
      { class: "brand" },
      h("img", { src: "icon.png", alt: "" }),
      h("div", {}, h("strong", {}, "Carcassonne · Impressão"), h("small", {}, `${info.computer} · versão ${info.version}`)),
    ),
    h("div", { class: `pill ${st.tone}` }, h("span", { class: "dot" }), st.text),
    h("div", { class: "spacer" }),
    h(
      "button",
      { class: settings.paused ? "btn primary" : "btn", onClick: () => void togglePause(), title: "Atalho: Ctrl+P" },
      settings.paused ? "Retomar a impressão" : "Pausar",
      h("kbd", {}, "Ctrl+P"),
    ),
    h(
      "div",
      { class: "account" },
      h("span", {}, user?.email ?? ""),
      h("button", { class: "link", onClick: () => void logout() }, "Sair"),
      h("button", { class: "link danger", onClick: () => api.quit(), title: "Fecha de vez (pergunta antes). Fechado, nada é impresso." }, "Fechar o programa"),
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
        h("span", {}, `Versão nova disponível: ${update.version} (esta é a ${info.version}). Depois de baixar, feche este programa (Fechar o programa) e abra o arquivo novo.`),
        h("button", { class: "btn small", onClick: () => update && api.openExternal(update.url) }, "Baixar a versão nova"),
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
    if ((job.status === "pendente" || job.status === "erro") && !isJobExpired(job, now) && !printerForSector(settings.printers, job.sector)) sectors.add(job.sector);
  }
  return [...sectors];
}

function renderBanner() {
  const s = runner?.state;
  const orphan = settings.printers.length ? unattendedSectors() : [];
  const down = downPrinters();
  const msg: [Tone, string] | null = s?.listenError
    ? ["bad", s.listenError]
    : settings.paused
      ? ["warn", "Impressão pausada: as comandas ficam aguardando até retomar."]
      : down.length
        ? [
            "bad",
            `${down.map((d) => `${d.printer.name}: ${d.error}`).join(" · ")} As comandas ${down.length > 1 ? "delas" : "dela"} ficam aguardando e saem sozinhas quando voltar. Confira cabo, energia, papel e tampa.`,
          ]
      : !settings.printers.length
        ? ["warn", "Cadastre a impressora ao lado para as comandas começarem a sair."]
        : orphan.length
          ? ["warn", `Comandas de ${orphan.join(", ")} aguardando: nenhuma impressora deste computador atende ${orphan.length > 1 ? "esses setores" : "esse setor"}. Marque o setor numa impressora (Editar).`]
          : null;
  if (!changed("banner", msg)) return;
  mount(el.banner, msg && h("div", { class: `banner ${msg[0]}`, role: "alert" }, msg[1]));
}

// ── Comandas ──

const JOB_STATUS: Record<PrintJob["status"], [Tone, string]> = {
  pendente: ["warn", "Aguardando"],
  imprimindo: ["busy", "Imprimindo"],
  impresso: ["ok", "Impresso"],
  erro: ["bad", "Erro"],
  cancelado: ["muted", "Cancelado"],
};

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

function jobRow(job: PrintJob, now: number) {
  const expired = job.status !== "impresso" && job.status !== "cancelado" && isJobExpired(job, now);
  const [tone, label] = expired ? (["muted", "Não impresso: pedido antigo"] as [Tone, string]) : JOB_STATUS[job.status];
  const title = `${job.sector}${job.kind === "teste" ? " · teste" : job.comanda ? ` · comanda ${job.comanda}` : ""}${job.resentFrom ? " · reenvio" : ""}`;
  const meta = [job.table && `Mesa ${job.table}`, job.waiter && `Garçom: ${job.waiter}`, job.kind === "teste" && job.createdByName && `Enviado por ${job.createdByName}`]
    .filter(Boolean)
    .join(" · ");
  const open = openJobs.has(job.id);
  const printer = printerForSector(settings.printers, job.sector);
  const cols = printer ? colsFor(printer.width) : 32;
  return h(
    "li",
    { class: "job" },
    h(
      "div",
      { class: "job-main" },
      h("span", { class: `chip ${tone}` }, label),
      h("div", { class: "job-text" }, h("strong", {}, title), meta && h("small", {}, meta)),
      h("span", { class: "time" }, job.createdAt ? hhmm(job.createdAt) : "agora"),
    ),
    job.status === "impresso" && job.printer && h("small", { class: "job-note" }, `Saiu em ${job.printer}${job.printedAt ? ` às ${hhmm(job.printedAt)}` : ""}`),
    job.status === "cancelado" &&
      h("small", { class: "job-note" }, `Cancelado no site${job.canceledByName ? ` por ${job.canceledByName}` : ""}${job.canceledAt ? ` às ${hhmm(job.canceledAt)}` : ""}. Não sai sozinha.`),
    job.status === "erro" &&
      !expired &&
      h("small", { class: "job-note bad" }, `${job.error || "Falhou"} · ${job.attempts} ${job.attempts === 1 ? "tentativa" : "tentativas"}; tenta de novo sozinho.`),
    h(
      "div",
      { class: "job-actions" },
      h(
        "button",
        {
          class: "link",
          "aria-expanded": String(open),
          onClick: () => {
            if (open) openJobs.delete(job.id);
            else openJobs.add(job.id);
            lastDrawn.delete("jobs");
            renderJobs();
          },
        },
        open ? "Esconder a comanda" : "Ver a comanda",
      ),
      h(
        "button",
        { class: "btn small", disabled: busy.has(job.id) || !printer, title: printer ? `Imprime em ${printer.name}` : "Nenhuma impressora atende este setor", onClick: () => void reprint(job) },
        busy.has(job.id) ? "Imprimindo…" : job.status === "impresso" ? "Imprimir de novo" : "Imprimir agora",
      ),
    ),
    open && ticketPreview(jobLines(job, printer, now), cols),
  );
}

function renderJobs() {
  const s = runner?.state;
  const now = Date.now();
  const jobs = s?.jobs ?? [];
  if (!changed("jobs", [jobs, s?.printing, [...openJobs], [...busy], settings.printers, Math.floor(now / 60_000)])) return;
  mount(
    el.jobs,
    h("div", { class: "card-head" }, h("h2", {}, "Comandas"), h("small", {}, "Últimas 6 horas")),
    jobs.length
      ? h(
          "ul",
          { class: "job-list" },
          jobs.map((j) => jobRow(j, now)),
        )
      : h("p", { class: "empty" }, "Nenhuma comanda nas últimas horas. As que chegarem do site aparecem aqui e saem na impressora na hora."),
  );
}

// ── Prévia do papel ──

/** O papel como vai sair: letra grande desenhada grande (mesma largura do papel). */
function ticketPreview(lines: TicketLine[], cols: number) {
  return h(
    "div",
    { class: cols > 40 ? "ticket w80" : "ticket", role: "img", "aria-label": "Prévia do papel" },
    lines.flatMap((l) => {
      if (l.kind === "rule") return [h("div", {}, "-".repeat(cols))];
      if (l.kind === "feed") return Array.from({ length: Math.max(1, l.lines) }, () => h("div", {}, " "));
      const width = l.big ? Math.floor(cols / 2) : cols;
      const text = l.align === "center" ? " ".repeat(Math.max(0, Math.floor((width - l.text.length) / 2))) + l.text : l.text;
      return [h("div", { class: [l.big ? "big" : "", l.bold ? "bold" : ""].join(" ").trim() || false }, text || " ")];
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
  return h(
    "li",
    { class: "printer" },
    h("div", { class: "printer-head" }, h("strong", {}, p.name), h("span", { class: `dot ${health ? (health.ok ? "ok" : "bad") : "muted"}` })),
    h("small", {}, `${printerTarget(p)} · ${p.width} mm`),
    h(
      "div",
      { class: "chips" },
      p.sectors.map((s) =>
        s === ALL_SECTORS || siteSectors.some((x) => x.toLowerCase() === s.toLowerCase())
          ? h("span", { class: "chip muted" }, sectorLabel(s))
          : h("span", { class: "chip warn", title: "Este setor não está cadastrado no site (Pedidos → Setores): nenhuma comanda vai para ele." }, `${s} (fora do site)`),
      ),
    ),
    health &&
      h(
        "small",
        { class: health.ok ? "ok-text" : "job-note bad" },
        health.ok ? (health.at ? `Funcionando (último envio às ${hhmm(health.at)})` : "Ligada e pronta") : (health.error ?? "Falhou"),
      ),
    h(
      "div",
      { class: "job-actions" },
      h("button", { class: "btn small", disabled: busy.has(p.id), onClick: () => void testPrinter(p) }, busy.has(p.id) ? "Imprimindo…" : "Imprimir teste"),
      h("button", { class: "link", onClick: () => openForm(p) }, "Editar"),
      h("button", { class: "link danger", onClick: () => void removePrinter(p) }, "Remover"),
    ),
  );
}

function renderPrinters() {
  if (editing) return;
  if (!changed("printers", [settings.printers, runner?.state.health, runner?.state.live, [...busy], siteSectors])) return;
  mount(
    el.printers,
    h("div", { class: "card-head" }, h("h2", {}, "Impressoras"), h("small", {}, `${settings.printers.length} de ${MAX_PRINTERS}`)),
    settings.printers.length
      ? h(
          "ul",
          { class: "printer-list" },
          settings.printers.map(printerRow),
        )
      : h("p", { class: "empty" }, "Nenhuma impressora ainda. Cadastre cada impressora térmica e marque os setores que ela imprime (Bar, Cozinha…)."),
    settings.printers.length < MAX_PRINTERS && h("button", { class: "btn primary wide", onClick: () => openForm(null) }, "+ Adicionar impressora"),
  );
}

// ── Formulário da impressora ──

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
  renderForm();
  void loadWindowsPrinters();
}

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

  // ── Como sai o papel (prévia ao vivo) ──
  const preview = h("div", { class: "preview-slot" });
  const updatePreview = () => {
    const sector = p.sectors.find((s) => s !== ALL_SECTORS) ?? (p.name.trim() || "Cozinha");
    const cols = colsFor(p.width);
    mount(preview, ticketPreview(ticketLayout(sampleJob(sector, Date.now()), cols, Date.now(), p.style), cols));
  };
  const setStyle = (patch: Partial<TicketStyle>) => {
    p.style = { ...p.style, ...patch };
    updatePreview();
  };
  const styleCheck = (key: "bigSector" | "showTable" | "showWaiter" | "showTime" | "showCode", text: string) =>
    h(
      "label",
      { class: "check" },
      h("input", { type: "checkbox", id: `ps-${key}`, checked: p.style[key], onChange: (e: Event) => setStyle({ [key]: (e.target as HTMLInputElement).checked }) }),
      text,
    );
  const sizeRadio = (big: boolean, text: string) =>
    h(
      "label",
      { class: "check" },
      h("input", { type: "radio", name: "item-size", id: `ps-size-${big ? "big" : "normal"}`, checked: p.style.bigItems === big, onChange: () => setStyle({ bigItems: big }) }),
      text,
    );
  const numberSelect = (id: string, label: string, value: number, max: number, text: (n: number) => string, onPick: (n: number) => void) =>
    h(
      "label",
      { class: "field" },
      label,
      h(
        "select",
        { id, onChange: (e: Event) => onPick(Number((e.target as HTMLSelectElement).value)) },
        Array.from({ length: max + 1 }, (_, n) => h("option", { value: String(n), selected: n === value }, text(n))),
      ),
    );
  const testStyle = async (button: HTMLButtonElement) => {
    if (!runner) return;
    if (p.kind === "windows" && !p.windowsName) return void (errorEl.textContent = "Escolha a impressora do Windows para imprimir o teste.");
    if (p.kind === "rede" && printerProblem({ ...p, name: p.name || "x", sectors: ["x"] })) return void (errorEl.textContent = printerProblem({ ...p, name: p.name || "x", sectors: ["x"] }));
    errorEl.textContent = "";
    button.disabled = true;
    button.textContent = "Imprimindo…";
    try {
      await runner.testStyle(p);
      toast("Comanda de teste enviada. Se ficou bom, é só salvar.");
    } catch (error) {
      toast(ipcErrorMessage(error), "bad");
    } finally {
      button.disabled = false;
      button.textContent = "Imprimir teste com estes ajustes";
    }
  };
  const paperSection = h(
    "fieldset",
    {},
    h("legend", {}, "Como sai o papel"),
    h("div", { class: "row wrap" }, h("span", { class: "muted" }, "Letra dos itens:"), sizeRadio(false, "Normal"), sizeRadio(true, "Grande")),
    h(
      "div",
      { class: "row" },
      numberSelect("ps-gap", "Espaço entre os itens", p.style.itemGap, MAX_ITEM_GAP, (n) => (n === 0 ? "Nenhum" : n === 1 ? "1 linha" : `${n} linhas`), (n) => setStyle({ itemGap: n })),
      numberSelect("ps-feed", "Linhas em branco no fim", p.style.feed, MAX_FEED, (n) => (n === 0 ? "Nenhuma" : n === 1 ? "1 linha" : `${n} linhas`), (n) => setStyle({ feed: n })),
    ),
    styleCheck("bigSector", "Setor em letra grande no topo"),
    styleCheck("showTable", "Mesa"),
    styleCheck("showWaiter", "Garçom"),
    styleCheck("showTime", "Data e horário"),
    styleCheck("showCode", "Código no fim (#), para achar o papel nas últimas impressões"),
    h("small", { class: "hint" }, "Na conta do cliente valem só as linhas em branco do fim e o código. Prévia com uma comanda de exemplo:"),
    preview,
    h("button", { type: "button", class: "btn small", onClick: (e: Event) => void testStyle(e.currentTarget as HTMLButtonElement) }, "Imprimir teste com estes ajustes"),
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
    h("div", { class: "card-head" }, h("h2", {}, isNew ? "Nova impressora" : `Editar ${p.name}`), h("small", {}, "Esc cancela")),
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
            h("button", { type: "button", class: "btn small", onClick: () => void loadWindowsPrinters() }, "Atualizar"),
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
    errorEl,
    h("div", { class: "form-actions" }, h("button", { type: "submit", class: "btn primary" }, "Salvar"), h("button", { type: "button", class: "btn", onClick: closeForm }, "Cancelar")),
  );
  mount(el.printers, form);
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
    { class: "job" },
        h(
      "div",
      { class: "job-main" },
      h("div", { class: "job-text" }, h("strong", {}, r.docName, " ", h("span", { class: "paper-code" }, `#${recentCode(r)}`)), h("small", {}, `${r.printerName} · ${dayTime(r.at)}`)),
    ),
    h(
      "div",
      { class: "job-actions" },
      h(
        "button",
        {
          class: "link",
          "aria-expanded": String(open),
          onClick: () => {
            if (open) openRecent.delete(r.id);
            else openRecent.add(r.id);
            renderRecent();
          },
        },
        open ? "Esconder" : "Ver",
      ),
      h(
        "button",
        { class: "btn small", disabled: busy.has(key) || !printer, title: printer ? `Imprime em ${printer.name}` : "Essa impressora não está mais cadastrada", onClick: () => void reprintRecent(r) },
        busy.has(key) ? "Imprimindo…" : "Imprimir de novo",
      ),
    ),
    open && ticketPreview(r.lines, printer ? colsFor(printer.width) : 48),
  );
}

// A busca fica fora do redesenho da lista: digitar não perde o foco
const recentSearch = h("input", {
  type: "search",
  id: "recent-search",
  placeholder: "Buscar: código do papel (#rfKCtD) ou comanda",
  "aria-label": "Buscar nas últimas impressões pelo código do papel ou pelo número da comanda",
  onInput: (e: Event) => {
    recentQuery = (e.target as HTMLInputElement).value;
    renderRecent();
  },
  onKeydown: (e: KeyboardEvent) => {
    if (e.key === "Escape" && recentQuery) {
      e.preventDefault();
      recentSearch.value = "";
      recentQuery = "";
      renderRecent();
    }
  },
});
const recentListSlot = h("div", { class: "recent-scroll" });

function renderRecent() {
  if (!changed("recent", [recentList.map((r) => [r.id, r.at]), [...openRecent], [...busy].filter((k) => k.startsWith("r:")), settings.printers.map((p) => p.id), recentQuery])) return;
  if (!el.recent.contains(recentListSlot))
    mount(el.recent, h("div", { class: "card-head" }, h("h2", {}, "Últimas impressões"), h("small", {}, "deste computador")), recentSearch, recentListSlot);
  recentSearch.hidden = recentList.length === 0;
  const shown = filterRecent(recentList, recentQuery);
  mount(
    recentListSlot,
    !recentList.length
      ? h("p", { class: "empty" }, "As últimas 20 impressões aparecem aqui, para imprimir de novo (papel rasgou, cliente pediu outra via) sem abrir o site.")
      : shown.length
        ? h("ul", { class: "job-list" }, shown.map(recentRow))
        : h("p", { class: "empty" }, `Nada com "${recentQuery.trim()}" nas últimas 20 impressões.`),
  );
}

// ── Este computador ──

function renderOptions() {
  mount(
    el.options,
    h("div", { class: "card-head" }, h("h2", {}, "Este computador")),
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
}

// ── Telas ──

function renderLive() {
  if (!runner) return;
  renderTop();
  renderUpdate();
  renderBanner();
  renderJobs();
  renderPrinters();
  renderRecent();
}

async function startMain() {
  runner?.stop();
  lastDrawn.clear();
  editing = null;
  mount(root, el.top, el.update, el.banner, h("main", { class: "grid" }, el.jobs, h("aside", { class: "side" }, el.printers, el.recent, el.options)), el.toast);
  runner = new Runner(db, api, info, () => settings, renderLive, alarm);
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
  api.setTrayState({ paused: false, status: "Sem login", alert: true });
  const errorEl = h("p", { class: "form-error", role: "alert" });
  const email = h("input", { type: "email", id: "login-email", autocomplete: "username", required: true, autofocus: true });
  const password = h("input", { type: "password", id: "login-password", autocomplete: "current-password", required: true });
  const submit = h("button", { type: "submit", class: "btn primary wide" }, "Entrar");
  mount(
    root,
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
        h("img", { src: "icon.png", alt: "", class: "login-icon" }),
        h("h1", {}, "Carcassonne · Impressão"),
        h("p", { class: "muted" }, "Entre com a mesma conta do pub usada no painel do site. O programa fica conectado e abre sozinho com o Windows."),
        h("label", { class: "field" }, "E-mail", email),
        h("label", { class: "field" }, "Senha", password),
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
  });
  // Atualiza os "pedido antigo" e horários de vez em quando
  window.setInterval(() => renderJobs(), 60_000);
  onAuthStateChanged(auth, (u) => {
    const was = user?.uid;
    user = u;
    if (u && u.uid !== was) void startMain();
    if (!u) showLogin();
  });
}

void boot();
