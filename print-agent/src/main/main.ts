/**
 * Processo principal: janela, ícone na bandeja, abrir com o Windows e a
 * conversa com as impressoras. A fila (Firebase) roda na tela (renderer),
 * que pede a impressão por aqui.
 */
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, Notification, powerSaveBlocker, shell, Tray } from "electron";
import os from "node:os";
import path from "node:path";
import type { TicketLine } from "../../../src/pedidos/printJobs";
import { IPC, type PrintRequest, type WindowsPrinter } from "../shared/ipc";
import { colsFor, isIp, isPort, printerTarget } from "../shared/settings";
import { encodeTicket } from "./escpos";
import { printWindowsRaw, sendTcp } from "./printers";
import { settingsStore } from "./settingsFile";

const APP_ID = "br.com.carcassonne.impressao";
/** Aberto pelo Windows ao ligar: começa escondido na bandeja. */
const HIDDEN_ARG = "--bandeja";

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let hideNoticeShown = false;
let trayState = { paused: false, status: "Iniciando…" };

const icon = (name: string) => path.join(__dirname, name);
const store = () => settingsStore(app.getPath("userData"));

/** O .exe portátil roda de uma cópia temporária: o atalho do Windows precisa do arquivo original. */
const exePath = () => process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;

function showWindow() {
  if (!win) return createWindow(true);
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function createWindow(show: boolean) {
  win = new BrowserWindow({
    width: 1040,
    height: 760,
    minWidth: 760,
    minHeight: 560,
    show: false,
    title: "Carcassonne · Impressão",
    backgroundColor: "#121111",
    autoHideMenuBar: true,
    icon: icon("icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // A fila precisa continuar rodando com a janela escondida na bandeja
      backgroundThrottling: false,
      spellcheck: false,
    },
  });
  win.loadFile(path.join(__dirname, "index.html"));
  win.once("ready-to-show", () => show && win?.show());

  // Fechar no X só esconde: o programa continua imprimindo na bandeja
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win?.hide();
    if (!hideNoticeShown) {
      hideNoticeShown = true;
      notify("Continua imprimindo", "O programa ficou aberto perto do relógio (bandeja). Para fechar de vez, clique com o botão direito no ícone.");
    }
  });
  win.on("closed", () => (win = null));

  // Links externos abrem no navegador; a janela nunca sai do programa
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
}

function notify(title: string, body: string) {
  if (!Notification.isSupported()) return;
  new Notification({ title, body, icon: icon("icon.png"), silent: false }).show();
}

async function confirmQuit() {
  const { response } = await dialog.showMessageBox({
    type: "warning",
    title: "Fechar o programa",
    message: "Fechar o programa de impressão?",
    detail: "Com ele fechado, as comandas do site não saem nas impressoras deste computador.",
    buttons: ["Continuar aberto", "Fechar mesmo assim"],
    defaultId: 0,
    cancelId: 0,
    noLink: true,
  });
  if (response === 1) {
    quitting = true;
    app.quit();
  }
}

function updateTray() {
  if (!tray) return;
  tray.setToolTip(`Carcassonne Impressão: ${trayState.status}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: trayState.status, enabled: false },
      { type: "separator" },
      { label: "Abrir", click: showWindow },
      { label: trayState.paused ? "Retomar a impressão" : "Pausar a impressão", click: () => win?.webContents.send(IPC.togglePause) },
      { type: "separator" },
      { label: "Fechar o programa", click: () => void confirmQuit() },
    ]),
  );
}

function createTray() {
  tray = new Tray(nativeImage.createFromPath(icon("tray.png")).resize({ width: 16, height: 16 }));
  tray.on("click", showWindow);
  tray.on("double-click", showWindow);
  updateTray();
}

/** Linhas da comanda vindas da tela: confere o formato antes de imprimir. */
function cleanLines(raw: unknown): TicketLine[] {
  if (!Array.isArray(raw) || raw.length > 500) throw new Error("Comanda inválida.");
  return raw.map((l): TicketLine => {
    const o = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
    if (o.kind === "rule") return { kind: "rule" };
    if (o.kind === "feed") return { kind: "feed", lines: typeof o.lines === "number" ? o.lines : 1 };
    return {
      kind: "text",
      text: typeof o.text === "string" ? o.text.slice(0, 200) : "",
      align: o.align === "center" ? "center" : "left",
      bold: o.bold === true,
      big: o.big === true,
    };
  });
}

function registerIpc() {
  ipcMain.handle(IPC.info, () => ({ version: __APP_VERSION__, computer: os.hostname(), packaged: app.isPackaged }));
  ipcMain.handle(IPC.getSettings, () => store().load());
  ipcMain.handle(IPC.saveSettings, (_e, raw: unknown) => store().save(raw));

  ipcMain.handle(IPC.listPrinters, async (): Promise<WindowsPrinter[]> => {
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p) => ({ name: p.name, displayName: p.displayName || p.name, isDefault: !!p.isDefault }));
  });

  ipcMain.handle(IPC.testNetwork, async (_e, ip: unknown, port: unknown) => {
    if (typeof ip !== "string" || !isIp(ip) || typeof port !== "number" || !isPort(port)) throw new Error("IP ou porta inválidos.");
    await sendTcp(ip, port, null);
    return "Conectou";
  });

  ipcMain.handle(IPC.print, async (_e, req: PrintRequest) => {
    const printer = store()
      .load()
      .printers.find((p) => p.id === req?.printerId);
    if (!printer) throw new Error("Impressora não encontrada na configuração.");
    const bytes = encodeTicket(cleanLines(req.lines), { cols: colsFor(printer.width), cut: printer.cut });
    const docName = typeof req.docName === "string" ? req.docName.slice(0, 60) : "Comanda";
    if (printer.kind === "rede") await sendTcp(printer.ip, printer.port, bytes);
    else await printWindowsRaw(printer.windowsName, bytes, docName);
    return { printer: printer.name, target: printerTarget(printer) };
  });

  ipcMain.handle(IPC.getAutoStart, () => app.isPackaged && app.getLoginItemSettings({ path: exePath(), args: [HIDDEN_ARG] }).openAtLogin);
  ipcMain.handle(IPC.setAutoStart, (_e, on: unknown) => {
    // Rodando pelo "npm start" não registra (abriria o Electron vazio)
    if (!app.isPackaged) return false;
    app.setLoginItemSettings({ openAtLogin: on === true, path: exePath(), args: [HIDDEN_ARG] });
    return app.getLoginItemSettings({ path: exePath(), args: [HIDDEN_ARG] }).openAtLogin;
  });

  ipcMain.on(IPC.notify, (_e, title: unknown, body: unknown) => {
    if (typeof title === "string" && typeof body === "string") notify(title.slice(0, 80), body.slice(0, 240));
  });
  ipcMain.on(IPC.trayState, (_e, state: { paused?: unknown; status?: unknown }) => {
    trayState = { paused: state?.paused === true, status: typeof state?.status === "string" ? state.status.slice(0, 60) : "" };
    updateTray();
  });
}

if (!app.requestSingleInstanceLock()) {
  // Já está aberto: o outro mostra a janela (evento second-instance) e este fecha
  app.quit();
} else {
  app.setAppUserModelId(APP_ID);
  app.on("second-instance", showWindow);
  app.on("before-quit", () => (quitting = true));
  // Fechar a janela não fecha o programa (fica na bandeja)
  app.on("window-all-closed", () => undefined);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    registerIpc();
    createTray();
    createWindow(!process.argv.includes(HIDDEN_ARG));
    // Não deixa o Windows suspender o programa enquanto está aberto
    powerSaveBlocker.start("prevent-app-suspension");
  });
}
