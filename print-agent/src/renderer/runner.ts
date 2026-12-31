/**
 * A fila: escuta os pedidos de impressão das últimas horas, pega um de cada
 * vez (transação, para dois computadores nunca imprimirem o mesmo), imprime e
 * marca como impresso ou erro. Também avisa o site que está ligado (sinal de
 * vida a cada minuto).
 * Versão 0.4.0: recebe a situação ao vivo de cada impressora (processo
 * principal). Impressora fora: os pedidos dela ficam aguardando (não somem na
 * fila do Windows) e o computador avisa com notificação e som.
 * Versão 0.6.0: segue a regra "Fila de impressão" do site (por quanto tempo um
 * pedido que não saiu ainda sai sozinho) e aceita mudanças de impressora
 * mandadas pelo site (Pedidos → Impressão).
 */
import {
  collection,
  deleteField,
  type DocumentReference,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Firestore,
} from "firebase/firestore";
import {
  HEARTBEAT_MS,
  isJobExpired,
  JOB_MAX_AGE_MS,
  jobsToPrint,
  PRINT_AGENTS_COLLECTION,
  PRINT_JOBS_COLLECTION,
  printerForSector,
  sanitizePrintJob,
  shouldPrintNow,
  ticketLayout,
  type PrintJob,
  type TicketLine,
} from "../../../src/pedidos/printJobs";
import {
  applyPrinterCommand,
  configKey,
  PRINT_AGENT_COMMANDS_COLLECTION,
  sanitizePrinterCommand,
  toRemote,
  type CommandResult,
  type PrinterCommand,
} from "../../../src/pedidos/agentPrinters";
import { ipcErrorMessage, type AgentApi, type AgentInfo } from "../shared/ipc";
import { ALL_SECTORS, areaFor, fromRemote, type AgentSettings, type PrinterConfig } from "../shared/settings";
import { printersDownWithJobs, type LiveHealth } from "../shared/status";
import { curiosityLayout, jobLines, pickCuriosity, sampleBill, sampleJob } from "../shared/testPrints";

/** Repete o aviso de impressora fora (com pedido esperando) a cada 3 min. */
const ALERT_REPEAT_MS = 3 * 60_000;
/** Confere as impressoras instaladas no Windows (o site mostra ao adicionar). */
const WINDOWS_LIST_MS = 5 * 60_000;
/** Pedidos que não saíram, de qualquer hora (a regra da fila decide se ainda saem). */
const OPEN_JOBS_MAX = 200;

export type PrinterHealth = { ok: boolean; error?: string; at: number };

export type RunnerState = {
  /** Pedidos das últimas horas, mais novos primeiro. */
  jobs: PrintJob[];
  /** Recebendo do servidor (false = sem internet ou ainda conectando). */
  connected: boolean;
  listenError: string | null;
  /** Pedido sendo impresso agora. */
  printing: string | null;
  /** Último resultado de cada impressora (por id da configuração). */
  health: Record<string, PrinterHealth>;
  /** Situação ao vivo (Windows/rede), conferida sem parar pelo processo principal. */
  live: Record<string, LiveHealth>;
};

const docName = (job: PrintJob) => [job.kind === "teste" ? "Teste" : "Comanda", job.comanda, job.sector].filter(Boolean).join(" ");

export class Runner {
  readonly state: RunnerState = { jobs: [], connected: false, listenError: null, printing: null, health: {}, live: {} };
  private lastAlert: Record<string, number> = {};
  private jobs = new Map<string, PrintJob>();
  /** Últimas 6 h (lista na tela) e os que não saíram, de qualquer hora. */
  private recent = new Map<string, PrintJob>();
  private open = new Map<string, PrintJob>();
  private unsubOpen: (() => void) | null = null;
  private unsubCommands: (() => void) | null = null;
  /** Regra "Fila de impressão" do site; null = sem limite. */
  private maxAgeMs: number | null = JOB_MAX_AGE_MS;
  private windowsPrinters: string[] = [];
  private lastCommand: CommandResult | null = null;
  private applying = false;
  private queuedCommand: { ref: DocumentReference; cmd: PrinterCommand | null } | null = null;
  /** Guarda as impressoras mandadas pelo site (salva, avisa na tela). */
  onRemoteChange: ((next: { printers: PrinterConfig[]; paused: boolean }, by: string) => Promise<void>) | null = null;
  /** Motivo para não aplicar agora (alguém editando no computador); null = pode. */
  busyReason: () => string | null = () => null;
  private lastTry: Record<string, number> = {};
  private holdUntil: Record<string, number> = {};
  private notified = new Set<string>();
  private unsub: (() => void) | null = null;
  private timers: number[] = [];
  private retryTimer: number | null = null;
  private pumping = false;
  private stopped = false;

  constructor(
    private db: Firestore,
    private api: AgentApi,
    private info: AgentInfo,
    private getSettings: () => AgentSettings,
    private onChange: () => void,
    /** Impressora caiu com pedido esperando: toca o som de aviso. */
    private onAlarm: () => void = () => undefined,
  ) {}

  /** Situação que vale para a tela e o site: a ao vivo manda quando a impressora está fora. */
  printerHealth(p: PrinterConfig): { ok: boolean; error?: string; at?: number } | null {
    const live = this.state.live[p.id];
    if (live && !live.ok) return live;
    return this.state.health[p.id] ?? (live ? { ok: true } : null);
  }

  private isDown = (p: PrinterConfig) => this.state.live[p.id]?.ok === false;

  /** O processo principal mandou a situação ao vivo das impressoras. */
  setLive(live: Record<string, LiveHealth>) {
    const okBefore = this.getSettings().printers.map((p) => this.printerHealth(p)?.ok ?? true);
    this.state.live = live;
    const okAfter = this.getSettings().printers.map((p) => this.printerHealth(p)?.ok ?? true);
    // Mudou de situação: o site fica sabendo na hora
    if (okBefore.join() !== okAfter.join()) this.heartbeat();
    this.emit();
    void this.pump();
  }

  /** Impressora fora com pedido esperando: notificação + som (e de novo a cada 3 min). */
  private checkAlerts() {
    const settings = this.getSettings();
    if (settings.paused || !this.state.connected) return;
    const now = Date.now();
    const health: Record<string, LiveHealth> = {};
    for (const p of settings.printers) {
      const h = this.printerHealth(p);
      if (h) health[p.id] = h;
    }
    const down = printersDownWithJobs(settings.printers, health, [...this.jobs.values()], now, this.maxAgeMs);
    const ids = new Set(down.map((d) => d.id));
    for (const id of Object.keys(this.lastAlert)) if (!ids.has(id)) delete this.lastAlert[id];
    for (const d of down) {
      if (now - (this.lastAlert[d.id] ?? 0) < ALERT_REPEAT_MS) continue;
      this.lastAlert[d.id] = now;
      const what = d.count === 1 ? "1 pedido esperando" : `${d.count} pedidos esperando`;
      this.api.notify(`Impressora ${d.name} sem imprimir`, `${d.error ?? "Com problema."} ${what}; sai assim que ela voltar.`);
      this.api.log(`Aviso: impressora ${d.name} fora (${d.error ?? "com problema"}), ${what}.`);
      this.onAlarm();
    }
  }

  /** Por quanto tempo um pedido que não saiu ainda sai sozinho (regra do site). */
  get queueMaxAgeMs() {
    return this.maxAgeMs;
  }

  setQueueMaxAge(ms: number | null) {
    if (ms === this.maxAgeMs) return;
    this.maxAgeMs = ms;
    this.api.log(ms === null ? "Fila de impressão: sem limite de tempo." : `Fila de impressão: até ${Math.round(ms / 3_600_000)} h.`);
    this.merge();
    this.emit();
    void this.pump();
  }

  start() {
    this.subscribe();
    this.subscribeCommands();
    void this.refreshWindowsPrinters();
    this.timers.push(window.setInterval(() => void this.refreshWindowsPrinters(), WINDOWS_LIST_MS));
    this.timers.push(window.setInterval(() => void this.pump(), 5000));
    // Anda a janela de "últimas 6 h" de vez em quando (e o que venceu pela regra sai da lista)
    this.timers.push(window.setInterval(() => this.subscribe(), 30 * 60_000));
    this.timers.push(window.setInterval(() => this.heartbeat(), HEARTBEAT_MS));
    this.heartbeat();
  }

  stop() {
    this.stopped = true;
    this.unsub?.();
    this.unsub = null;
    this.unsubOpen?.();
    this.unsubOpen = null;
    this.unsubCommands?.();
    this.unsubCommands = null;
    this.timers.forEach((t) => window.clearInterval(t));
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
  }

  /** Configuração mudou (impressoras, pausa): avisa o site e volta a olhar a fila. */
  settingsChanged() {
    this.heartbeat();
    void this.pump();
  }

  private emit() {
    this.state.jobs = [...this.jobs.values()].sort((a, b) => (b.createdAt ?? Infinity) - (a.createdAt ?? Infinity));
    this.onChange();
    this.checkAlerts();
  }

  /** Junta as duas escutas; o que não saiu e já passou da regra fica de fora. */
  private merge() {
    const now = Date.now();
    const merged = new Map<string, PrintJob>();
    for (const [id, j] of this.open) if (!isJobExpired(j, now, this.maxAgeMs)) merged.set(id, j);
    for (const [id, j] of this.recent) merged.set(id, j);
    this.jobs = merged;
  }

  private subscribe() {
    if (this.stopped) return;
    this.unsub?.();
    this.unsubOpen?.();
    // Os que não saíram, de qualquer hora: a regra da fila pode ir além das 6 h
    this.unsubOpen = onSnapshot(
      query(collection(this.db, PRINT_JOBS_COLLECTION), where("status", "in", ["pendente", "erro", "imprimindo"]), limit(OPEN_JOBS_MAX)),
      (snap) => {
        this.open = new Map(snap.docs.map((d) => [d.id, sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" }))]));
        this.merge();
        this.emit();
        void this.pump();
      },
      (error) => console.warn("Erro ao ouvir os pedidos que não saíram:", error),
    );
    const since = Timestamp.fromMillis(Date.now() - JOB_MAX_AGE_MS);
    const q = query(collection(this.db, PRINT_JOBS_COLLECTION), where("createdAt", ">=", since), orderBy("createdAt", "desc"), limit(300));
    this.unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        this.recent = new Map(snap.docs.map((d) => [d.id, sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" }))]));
        this.merge();
        this.state.connected = !snap.metadata.fromCache;
        this.state.listenError = null;
        this.emit();
        void this.pump();
      },
      (error) => {
        console.error("Erro ao ouvir a fila:", error);
        this.api.log(`Sem receber a fila: ${error.code || error.message}`);
        this.state.connected = false;
        this.state.listenError =
          error.code === "permission-denied"
            ? "Esta conta não tem permissão para imprimir. No painel do site (Usuários), o perfil desta conta precisa da permissão Imprimir as comandas."
            : "Sem conexão com o servidor. Tentando de novo…";
        this.emit();
        this.retryTimer = window.setTimeout(() => this.subscribe(), 30_000);
      },
    );
  }

  private async pump() {
    if (this.pumping || this.stopped) return;
    const settings = this.getSettings();
    // Sem impressora configurada, o pedido fica "aguardando" (não vira erro à toa)
    if (settings.paused || !settings.printers.length || !this.state.connected) return;
    this.pumping = true;
    try {
      for (let guard = 0; guard < 100 && !this.stopped && !this.getSettings().paused; guard++) {
        const now = Date.now();
        const { printers } = this.getSettings();
        // Só pega o que alguma impressora DESTE computador atende: com dois
        // computadores (bar e cozinha), cada um fica com os seus setores
        // Impressora fora (desligada, sem papel, travada): o pedido espera aqui
        // em vez de ir parar na fila do Windows e ser dado como impresso
        const next = jobsToPrint([...this.jobs.values()], now, this.lastTry, this.maxAgeMs).find((j) => {
          const printer = printerForSector(printers, j.sector);
          return (this.holdUntil[j.id] ?? 0) <= now && printer !== null && !this.isDown(printer);
        });
        if (!next) break;
        await this.handle(next);
      }
    } finally {
      this.pumping = false;
    }
  }

  private async handle(job: PrintJob) {
    const ref = doc(this.db, PRINT_JOBS_COLLECTION, job.id);
    const { agentId } = this.getSettings();

    // 1. Pega o pedido (se outro computador pegou antes, desiste)
    let claimed: PrintJob | null;
    try {
      claimed = await runTransaction(
        this.db,
        async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return null;
          const fresh = sanitizePrintJob(snap.id, snap.data());
          if (!shouldPrintNow(fresh, Date.now(), this.lastTry[job.id], this.maxAgeMs)) return null;
          tx.update(ref, { status: "imprimindo", agent: agentId, claimedAt: serverTimestamp(), attempts: fresh.attempts + 1 });
          return { ...fresh, status: "imprimindo" as const, attempts: fresh.attempts + 1, agent: agentId };
        },
        { maxAttempts: 2 },
      );
    } catch (error) {
      console.warn("Não deu para pegar o pedido", job.id, error);
      this.holdUntil[job.id] = Date.now() + 15_000;
      return;
    }
    if (!claimed) {
      this.holdUntil[job.id] = Date.now() + 10_000;
      return;
    }

    // 2. Imprime
    this.lastTry[job.id] = Date.now();
    this.jobs.set(job.id, claimed);
    this.state.printing = job.id;
    this.emit();
    const printer = printerForSector(this.getSettings().printers, claimed.sector);
    try {
      if (!printer) throw new Error(`Nenhuma impressora atende o setor ${claimed.sector}.`);
      await this.api.print({ printerId: printer.id, lines: jobLines(claimed, printer), docName: docName(claimed), recordId: claimed.id });
      this.setHealth(printer, true);
      // 3. Marca como impresso (sem internet, fica guardado e sobe depois)
      this.jobs.set(job.id, { ...claimed, status: "impresso", printer: printer.name, printedAt: Date.now() });
      updateDoc(ref, { status: "impresso", printedAt: serverTimestamp(), printer: printer.name, error: deleteField() }).catch((e) =>
        console.warn("Não marcou como impresso", job.id, e),
      );
    } catch (error) {
      const msg = ipcErrorMessage(error).slice(0, 200);
      if (printer) this.setHealth(printer, false, msg);
      this.jobs.set(job.id, { ...claimed, status: "erro", error: msg });
      updateDoc(ref, { status: "erro", error: msg }).catch((e) => console.warn("Não marcou o erro", job.id, e));
      if (!this.notified.has(job.id)) {
        this.notified.add(job.id);
        this.api.notify(`Comanda não impressa (${claimed.sector})`, `${msg} O programa tenta de novo sozinho.`);
      }
    } finally {
      this.state.printing = null;
      this.emit();
    }
  }

  private setHealth(printer: PrinterConfig, ok: boolean, error?: string) {
    const before = this.printerHealth(printer)?.ok;
    this.state.health[printer.id] = { ok, at: Date.now(), ...(error ? { error } : {}) };
    // Mudou de situação: o site fica sabendo na hora
    if (before !== this.printerHealth(printer)?.ok) this.heartbeat();
  }

  /** Programa fechando: para tudo e avisa o site que este computador desligou. */
  async goodbye() {
    if (this.stopped) return;
    this.stop();
    await this.writeAgent(true);
  }

  /** Avisa o site que este computador está ligado e quais impressoras atendem cada setor. */
  heartbeat() {
    if (this.stopped) return;
    this.writeAgent(false).catch((e) => console.warn("Sinal de vida não foi", e));
  }

  private writeAgent(offline: boolean) {
    const s = this.getSettings();
    return setDoc(doc(this.db, PRINT_AGENTS_COLLECTION, s.agentId), {
      computer: this.info.computer,
      version: this.info.version,
      paused: s.paused,
      printers: s.printers.map((p) => {
        const h = this.printerHealth(p);
        return { name: p.name, sectors: p.sectors, ok: h ? h.ok : true, ...(h && !h.ok && h.error ? { error: h.error } : {}) };
      }),
      // Para o site gerenciar as impressoras (0.6.0)
      manage: {
        key: configKey(s.printers, s.paused),
        printers: s.printers.map(toRemote),
        windowsPrinters: this.windowsPrinters,
        lastCommand: this.lastCommand,
      },
      lastSeen: serverTimestamp(),
      offline,
    });
  }

  private async refreshWindowsPrinters() {
    try {
      const names = (await this.api.listPrinters()).map((w) => w.name).slice(0, 40);
      if (names.join("\n") === this.windowsPrinters.join("\n")) return;
      this.windowsPrinters = names;
      this.heartbeat();
    } catch (error) {
      console.warn("Não listou as impressoras do Windows", error);
    }
  }

  // ── Mudanças mandadas pelo site ──

  private subscribeCommands() {
    this.unsubCommands?.();
    const ref = doc(this.db, PRINT_AGENT_COMMANDS_COLLECTION, this.getSettings().agentId);
    this.unsubCommands = onSnapshot(
      ref,
      (snap) => {
        if (snap.exists()) void this.handleCommand(ref, sanitizePrinterCommand(snap.data()));
      },
      (error) => {
        // Regras antigas no banco: só não recebe mudanças do site
        console.warn("Sem receber as mudanças do site:", error);
        this.api.log(`Sem receber as mudanças de impressora do site: ${error.code || error.message}`);
      },
    );
  }

  /** Apaga o pedido só se ainda for o mesmo (o site pode ter mandado outro no meio). */
  private async dropCommand(ref: DocumentReference, sentAt: number | null) {
    try {
      await runTransaction(this.db, async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists() && sanitizePrinterCommand(snap.data())?.sentAt === sentAt) tx.delete(ref);
      });
    } catch (error) {
      // Sem internet: na volta o pedido chega de novo e cai aqui outra vez
      console.warn("Não apagou o pedido do site", error);
    }
  }

  private async handleCommand(ref: DocumentReference, cmd: PrinterCommand | null) {
    if (this.stopped) return;
    if (this.applying) {
      this.queuedCommand = { ref, cmd };
      return;
    }
    if (!cmd) return void this.dropCommand(ref, null);
    // Hora do servidor ainda não chegou: o próximo aviso traz
    if (cmd.sentAt === null) return;
    if (this.lastCommand?.sentAt === cmd.sentAt) return void this.dropCommand(ref, cmd.sentAt);

    this.applying = true;
    let result: CommandResult;
    try {
      const busy = this.busyReason();
      const r = busy ? ({ ok: false, message: busy } as const) : applyPrinterCommand(this.getSettings(), cmd, fromRemote);
      if (r.ok && !this.onRemoteChange) throw new Error("Programa ainda abrindo.");
      if (r.ok) await this.onRemoteChange!({ printers: r.printers, paused: r.paused }, cmd.by);
      result = { sentAt: cmd.sentAt, ok: r.ok, message: r.ok ? "" : r.message };
      this.api.log(r.ok ? `Impressoras alteradas pelo site${cmd.by ? ` por ${cmd.by}` : ""}.` : `Mudança do site não aplicada: ${r.message}`);
    } catch (error) {
      result = { sentAt: cmd.sentAt, ok: false, message: `Não salvou no computador: ${ipcErrorMessage(error)}`.slice(0, 200) };
      this.api.log(`Mudança do site não aplicada: ${result.message}`);
    } finally {
      this.applying = false;
    }
    this.lastCommand = result;
    this.heartbeat();
    await this.dropCommand(ref, cmd.sentAt);
    const next = this.queuedCommand;
    this.queuedCommand = null;
    if (next) void this.handleCommand(next.ref, next.cmd);
  }

  /** Imprime de novo à mão (não mexe no andamento do pedido no site). */
  async reprint(job: PrintJob): Promise<string> {
    const printer = printerForSector(this.getSettings().printers, job.sector);
    if (!printer) throw new Error(`Nenhuma impressora atende o setor ${job.sector}.`);
    try {
      await this.api.print({ printerId: printer.id, lines: jobLines(job, printer), docName: docName(job), recordId: job.id });
      this.setHealth(printer, true);
      return printer.name;
    } catch (error) {
      this.setHealth(printer, false, ipcErrorMessage(error));
      throw error;
    } finally {
      this.emit();
    }
  }

  /** Botão "Imprimir teste": uma curiosidade sobre Carcassonne (só confere se a impressora funciona). */
  async testPrint(printer: PrinterConfig): Promise<void> {
    const lines = curiosityLayout({
      title: printer.name,
      subtitle: `Teste do programa, papel ${printer.width} mm`,
      text: pickCuriosity(),
      cols: areaFor(printer).width,
      now: Date.now(),
      feed: printer.style.feed,
      topFeed: printer.style.topFeed,
    });
    await this.printTest(printer, lines);
  }

  /** Teste dentro da edição: comanda (ou conta) de exemplo com os ajustes da tela (mesmo sem salvar). */
  async testStyle(printer: PrinterConfig, bill = false): Promise<void> {
    const sector = printer.sectors.find((s) => s !== ALL_SECTORS) ?? printer.name;
    const now = Date.now();
    await this.printTest(printer, ticketLayout(bill ? sampleBill(now) : sampleJob(sector, now), areaFor(printer).width, now, printer.style), true);
  }

  private async printTest(printer: PrinterConfig, lines: TicketLine[], draft = false): Promise<void> {
    // Impressora ainda não salva: não entra na situação mostrada na lista
    const saved = this.getSettings().printers.some((p) => p.id === printer.id);
    try {
      await this.api.print({ printerId: printer.id, lines, docName: "Teste", ...(draft ? { draft: printer } : {}) });
      if (saved) this.setHealth(printer, true);
    } catch (error) {
      if (saved) this.setHealth(printer, false, ipcErrorMessage(error));
      throw error;
    } finally {
      this.emit();
    }
  }
}
