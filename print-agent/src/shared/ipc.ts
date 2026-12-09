/**
 * O que a tela (renderer) pode pedir ao processo principal. A tela não tem
 * acesso ao Node: só a estas funções, expostas pelo preload.
 */
import type { TicketLine } from "../../../src/pedidos/printJobs";
import type { RecentPrint } from "./history";
import type { AgentSettings, PrinterConfig } from "./settings";
import type { LiveHealth } from "./status";

export type WindowsPrinter = { name: string; displayName: string; isDefault: boolean };

export type AgentInfo = {
  version: string;
  /** Nome do computador no Windows. */
  computer: string;
  /** false quando roda pelo "npm start" (sem .exe). */
  packaged: boolean;
};

/** recordId: guarda nas últimas 20 impressões (o id do pedido); sem ele (teste), não guarda. */
/** draft: impressora da tela de edição, ainda sem salvar (teste dos ajustes). */
export type PrintRequest = { printerId: string; lines: TicketLine[]; docName: string; recordId?: string; draft?: PrinterConfig };

export type TrayState = { paused: boolean; status: string; alert: boolean };

export interface AgentApi {
  info(): Promise<AgentInfo>;
  getSettings(): Promise<AgentSettings>;
  saveSettings(settings: AgentSettings): Promise<AgentSettings>;
  listPrinters(): Promise<WindowsPrinter[]>;
  testNetwork(ip: string, port: number): Promise<string>;
  /** Imprime na impressora configurada; devolve o nome dela. */
  print(req: PrintRequest): Promise<{ printer: string }>;
  getAutoStart(): Promise<boolean>;
  setAutoStart(on: boolean): Promise<boolean>;
  notify(title: string, body: string): void;
  /** Atualiza o ícone da bandeja (dica e menu). */
  setTrayState(state: TrayState): void;
  /** O menu da bandeja pediu para pausar/retomar. */
  onTogglePause(cb: () => void): void;
  /** Situação ao vivo de cada impressora (por id), sempre que muda. */
  getLiveHealth(): Promise<Record<string, LiveHealth>>;
  onLiveHealth(cb: (health: Record<string, LiveHealth>) => void): void;
  /** Últimas 20 impressões deste computador. */
  recentPrints(): Promise<RecentPrint[]>;
  onRecentPrints(cb: (list: RecentPrint[]) => void): void;
  /** Imprime de novo uma das últimas 20; devolve o nome da impressora. */
  reprintRecent(id: string): Promise<string>;
  /** Escreve no registro do dia. */
  log(msg: string): void;
  openLogs(): Promise<void>;
  /** Fechar o programa de vez (pergunta antes). */
  quit(): void;
  /** O programa vai fechar: avisa o site que ficou desligado e chama `done`. */
  onGoodbye(cb: () => Promise<void>): void;
  openExternal(url: string): void;
}

export const IPC = {
  info: "agent:info",
  getSettings: "settings:get",
  saveSettings: "settings:save",
  listPrinters: "printers:list",
  testNetwork: "net:test",
  print: "print",
  getAutoStart: "autostart:get",
  setAutoStart: "autostart:set",
  notify: "notify",
  trayState: "tray:state",
  togglePause: "tray:toggle-pause",
  liveHealth: "health:live",
  getLiveHealth: "health:get",
  recent: "recent:list",
  recentChanged: "recent:changed",
  reprintRecent: "recent:reprint",
  log: "log:write",
  openLogs: "log:open",
  quit: "app:quit",
  goodbye: "app:goodbye",
  goodbyeDone: "app:goodbye-done",
  openExternal: "app:open-external",
} as const;

/** Tira o "Error invoking remote method 'x': Error:" que o Electron põe na frente. */
export const ipcErrorMessage = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, "").trim() || "Falhou";
