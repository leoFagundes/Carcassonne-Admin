/**
 * A fila: escuta os pedidos de impressão das últimas horas, pega um de cada
 * vez (transação, para dois computadores nunca imprimirem o mesmo), imprime e
 * marca como impresso ou erro. Também avisa o site que está ligado (sinal de
 * vida a cada minuto).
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
  testJobItems,
  ticketLayout,
  type PrintJob,
} from "../../../src/pedidos/printJobs";
import { ipcErrorMessage, type AgentApi, type AgentInfo } from "../shared/ipc";
import { ALL_SECTORS, colsFor, type AgentSettings, type PrinterConfig } from "../shared/settings";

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
};

const docName = (job: PrintJob) => [job.kind === "teste" ? "Teste" : "Comanda", job.comanda, job.sector].filter(Boolean).join(" ");

export class Runner {
  readonly state: RunnerState = { jobs: [], connected: false, listenError: null, printing: null, health: {} };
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
  ) {}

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
        const next = jobsToPrint([...this.jobs.values()], now, this.lastTry).find(
          (j) => (this.holdUntil[j.id] ?? 0) <= now && printerForSector(printers, j.sector) !== null,
        );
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
      await this.api.print({ printerId: printer.id, lines: ticketLayout(claimed, colsFor(printer.width)), docName: docName(claimed) });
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
    const before = this.state.health[printer.id];
    this.state.health[printer.id] = { ok, at: Date.now(), ...(error ? { error } : {}) };
    // Mudou de situação: o site fica sabendo na hora
    if (!before || before.ok !== ok) this.heartbeat();
  }

  /** Avisa o site que este computador está ligado e quais impressoras atendem cada setor. */
  heartbeat() {
    if (this.stopped) return;
    const s = this.getSettings();
    setDoc(doc(this.db, PRINT_AGENTS_COLLECTION, s.agentId), {
      computer: this.info.computer,
      version: this.info.version,
      paused: s.paused,
      printers: s.printers.map((p) => {
        const h = this.state.health[p.id];
        return { name: p.name, sectors: p.sectors, ok: h ? h.ok : true, ...(h && !h.ok && h.error ? { error: h.error } : {}) };
      }),
      lastSeen: serverTimestamp(),
    }).catch((e) => console.warn("Sinal de vida não foi", e));
  }

  /** Imprime de novo à mão (não mexe no andamento do pedido no site). */
  async reprint(job: PrintJob): Promise<string> {
    const printer = printerForSector(this.getSettings().printers, job.sector);
    if (!printer) throw new Error(`Nenhuma impressora atende o setor ${job.sector}.`);
    try {
      await this.api.print({ printerId: printer.id, lines: ticketLayout(job, colsFor(printer.width)), docName: docName(job) });
      this.setHealth(printer, true);
      return printer.name;
    } catch (error) {
      this.setHealth(printer, false, ipcErrorMessage(error));
      throw error;
    } finally {
      this.emit();
    }
  }

  /** Cupom de teste numa impressora (botão "Imprimir teste"). */
  async testPrint(printer: PrinterConfig): Promise<void> {
    const sector = printer.sectors.find((s) => s !== ALL_SECTORS) ?? printer.name;
    const job: PrintJob = {
      id: "teste-programa",
      kind: "teste",
      sector,
      comanda: "000",
      table: "Teste",
      waiter: "Programa",
      items: testJobItems(sector),
      notes: `Impressora ${printer.name}, papel ${printer.width} mm`,
      status: "imprimindo",
      createdAt: Date.now(),
      createdBy: "",
      attempts: 0,
    };
    try {
      await this.api.print({ printerId: printer.id, lines: ticketLayout(job, colsFor(printer.width)), docName: "Teste" });
      this.setHealth(printer, true);
    } catch (error) {
      this.setHealth(printer, false, ipcErrorMessage(error));
      throw error;
    } finally {
      this.emit();
    }
  }
}
