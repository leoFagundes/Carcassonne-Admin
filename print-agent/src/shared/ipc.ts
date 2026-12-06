/**
 * O que a tela (renderer) pode pedir ao processo principal. A tela não tem
 * acesso ao Node: só a estas funções, expostas pelo preload.
 */
import type { TicketLine } from "../../../src/pedidos/printJobs";
import type { AgentSettings } from "./settings";

export type WindowsPrinter = { name: string; displayName: string; isDefault: boolean };

export type AgentInfo = {
  version: string;
  /** Nome do computador no Windows. */
  computer: string;
  /** false quando roda pelo "npm start" (sem .exe). */
  packaged: boolean;
};

export type PrintRequest = { printerId: string; lines: TicketLine[]; docName: string };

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
  setTrayState(state: { paused: boolean; status: string }): void;
  /** O menu da bandeja pediu para pausar/retomar. */
  onTogglePause(cb: () => void): void;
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
} as const;

/** Tira o "Error invoking remote method 'x': Error:" que o Electron põe na frente. */
export const ipcErrorMessage = (e: unknown) =>
  (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, "").trim() || "Falhou";
