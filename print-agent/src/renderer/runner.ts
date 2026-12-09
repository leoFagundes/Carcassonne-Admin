/**
 * A fila: escuta os pedidos de impressão das últimas horas, pega um de cada
 * vez (transação, para dois computadores nunca imprimirem o mesmo), imprime e
 * marca como impresso ou erro. Também avisa o site que está ligado (sinal de
 * vida a cada minuto).
 * Versão 0.4.0: recebe a situação ao vivo de cada impressora (processo
 * principal). Impressora fora: os pedidos dela ficam aguardando (não somem na
 * fila do Windows) e o computador avisa com notificação e som.
 */
import {
  collection,
  deleteField,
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
import { ipcErrorMessage, type AgentApi, type AgentInfo } from "../shared/ipc";
import { ALL_SECTORS, colsFor, type AgentSettings, type PrinterConfig } from "../shared/settings";
import { printersDownWithJobs, type LiveHealth } from "../shared/status";
import { curiosityLayout, jobLines, pickCuriosity, sampleJob } from "../shared/testPrints";

/** Repete o aviso de impressora fora (com pedido esperando) a cada 3 min. */
const ALERT_REPEAT_MS = 3 * 60_000;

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
    const down = printersDownWithJobs(settings.printers, health, [...this.jobs.values()], now);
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

  start() {
    this.subscribe();
    this.timers.push(window.setInterval(() => void this.pump(), 5000));
    // Anda a janela de "últimas 6 h" de vez em quando
    this.timers.push(window.setInterval(() => this.subscribe(), 30 * 60_000));
    this.timers.push(window.setInterval(() => this.heartbeat(), HEARTBEAT_MS));
    this.heartbeat();
  }

  stop() {
    this.stopped = true;
    this.unsub?.();
    this.unsub = null;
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

  private subscribe() {
    if (this.stopped) return;
    this.unsub?.();
    const since = Timestamp.fromMillis(Date.now() - JOB_MAX_AGE_MS);
    const q = query(collection(this.db, PRINT_JOBS_COLLECTION), where("createdAt", ">=", since), orderBy("createdAt", "desc"), limit(300));
    this.unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        this.jobs = new Map(snap.docs.map((d) => [d.id, sanitizePrintJob(d.id, d.data({ serverTimestamps: "estimate" }))]));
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
        const next = jobsToPrint([...this.jobs.values()], now, this.lastTry).find((j) => {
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
          if (!shouldPrintNow(fresh, Date.now(), this.lastTry[job.id])) return null;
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
      lastSeen: serverTimestamp(),
      offline,
    });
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
      cols: colsFor(printer.width),
      now: Date.now(),
      feed: printer.style.feed,
    });
    await this.printTest(printer, lines);
  }

  /** Teste dentro da edição: comanda de exemplo com os ajustes da tela (mesmo sem salvar). */
  async testStyle(printer: PrinterConfig): Promise<void> {
    const sector = printer.sectors.find((s) => s !== ALL_SECTORS) ?? printer.name;
    const now = Date.now();
    await this.printTest(printer, ticketLayout(sampleJob(sector, now), colsFor(printer.width), now, printer.style), true);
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
