/**
 * Processo principal: janela, ícone na bandeja, abrir com o Windows e a
 * conversa com as impressoras. A fila (Firebase) roda na tela (renderer),
 * que pede a impressão por aqui.
 */
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  Notification,
  powerSaveBlocker,
  shell,
  Tray,
} from "electron";
import os from "node:os";
import path from "node:path";
import { TEXT_SIZES, type TextSize, type TicketLine } from "../../../src/pedidos/printJobs";
import { IPC, type PrintRequest, type TrayState, type WindowsPrinter } from "../shared/ipc";
import { areaFor, isIp, isPort, printerProblem, printerTarget, sanitizePrinter, type PrinterConfig } from "../shared/settings";
import { encodeTicket } from "./escpos";
import { createLog, recentStore } from "./localFiles";
import { printWindowsRaw, sendTcp } from "./printers";
import { settingsStore } from "./settingsFile";
import { createStatusMonitor, type StatusMonitor } from "./statusMonitor";

const APP_ID = "br.com.carcassonne.impressao";
/** Aberto pelo Windows ao ligar: começa escondido na bandeja. */
const HIDDEN_ARG = "--bandeja";

let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let hideNoticeShown = false;
let trayState: TrayState = { paused: false, status: "Iniciando…", alert: false };
let trayAlertShown = false;
let monitor: StatusMonitor | null = null;
let logger: ReturnType<typeof createLog> | null = null;
const log = (msg: string) => logger?.write(msg);
let recentFiles: ReturnType<typeof recentStore> | null = null;
const recent = () => (recentFiles ??= recentStore(app.getPath("userData")));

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
    // Barra de título escura, da cor do programa (os botões do Windows continuam)
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#161514", symbolColor: "#e6c56b", height: 40 },
    icon: icon("icon.png"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // A fila precisa continuar rodando com a janela escondida na bandeja
      backgroundThrottling: false,
      spellcheck: false,
      // Som de aviso quando uma impressora cai com pedido esperando
      autoplayPolicy: "no-user-gesture-required",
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
      notify(
        "Continua imprimindo",
        "O programa continua em segundo plano e imprimindo. Para fechar de vez, clique com o botão direito no ícone e > fechar programa.",
      );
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
  new Notification({
    title,
    body,
    icon: icon("icon.png"),
    silent: false,
  }).show();
}

async function confirmQuit() {
  const { response } = await dialog.showMessageBox({
    type: "warning",
    title: "Fechar o programa",
    message: "Fechar o programa de impressão?",
    detail:
      "Enquanto estiver fechado, nada é impresso neste computador: as comandas do site ficam aguardando até ele abrir de novo.",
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
  if (trayState.alert !== trayAlertShown) {
    trayAlertShown = trayState.alert;
    tray.setImage(trayImage(trayState.alert));
  }
  tray.setToolTip(`Carcassonne Impressão: ${trayState.status}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: trayState.status, enabled: false },
      { type: "separator" },
      { label: "Abrir", click: showWindow },
      {
        label: trayState.paused ? "Retomar a impressão" : "Pausar a impressão",
        click: () => win?.webContents.send(IPC.togglePause),
      },
      { type: "separator" },
      { label: "Fechar o programa", click: () => void confirmQuit() },
    ]),
  );
}

const trayImage = (alert: boolean) => nativeImage.createFromPath(icon(alert ? "tray-alerta.png" : "tray.png")).resize({ width: 16, height: 16 });

function createTray() {
  tray = new Tray(trayImage(false));
  tray.on("click", showWindow);
  tray.on("double-click", showWindow);
  updateTray();
}

/** Linhas da comanda vindas da tela: confere o formato antes de imprimir. */
function cleanLines(raw: unknown): TicketLine[] {
  if (!Array.isArray(raw) || raw.length > 500)
    throw new Error("Comanda inválida.");
  return raw.map((l): TicketLine => {
    const o = (l && typeof l === "object" ? l : {}) as Record<string, unknown>;
    if (o.kind === "rule") return { kind: "rule" };
    if (o.kind === "feed")
      return { kind: "feed", lines: typeof o.lines === "number" ? o.lines : 1 };
    return {
      kind: "text",
      text: typeof o.text === "string" ? o.text.slice(0, 200) : "",
      align: o.align === "center" ? "center" : "left",
      bold: o.bold === true,
      big: o.big === true,
      ...(TEXT_SIZES.includes(o.size as TextSize) ? { size: o.size as TextSize } : {}),
    };
  });
}

/** Impressora da tela de edição (teste antes de salvar): precisa dizer onde imprimir. */
function draftPrinter(raw: unknown): PrinterConfig | null {
  const p = sanitizePrinter(raw);
  if (!p) return null;
  const problem = printerProblem({ ...p, name: p.name || "x", sectors: ["x"] });
  if (problem) throw new Error(problem);
  return p;
}

/** Manda para a impressora e escreve no registro (o teste de rede espera enquanto imprime). */
async function printOn(printer: PrinterConfig, lines: TicketLine[], docName: string) {
  const area = areaFor(printer);
  const bytes = encodeTicket(lines, { cols: area.width, left: area.left, cut: printer.cut });
  monitor?.setBusy(printer.id, true);
  try {
    if (printer.kind === "rede") await sendTcp(printer.ip, printer.port, bytes);
    else await printWindowsRaw(printer.windowsName, bytes, docName);
    log(`Impresso: ${docName} em ${printer.name}`);
  } catch (e) {
    log(`Falhou: ${docName} em ${printer.name}: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  } finally {
    monitor?.setBusy(printer.id, false);
  }
}

function registerIpc() {
  ipcMain.handle(IPC.info, () => ({
    version: __APP_VERSION__,
    computer: os.hostname(),
    packaged: app.isPackaged,
  }));
  ipcMain.handle(IPC.getSettings, () => store().load());
  ipcMain.handle(IPC.saveSettings, (_e, raw: unknown) => {
    const saved = store().save(raw);
    monitor?.settingsChanged();
    return saved;
  });

  ipcMain.handle(IPC.listPrinters, async (): Promise<WindowsPrinter[]> => {
    if (!win) return [];
    const list = await win.webContents.getPrintersAsync();
    return list.map((p) => ({
      name: p.name,
      displayName: p.displayName || p.name,
      isDefault: !!p.isDefault,
    }));
  });

  ipcMain.handle(IPC.testNetwork, async (_e, ip: unknown, port: unknown) => {
    if (
      typeof ip !== "string" ||
      !isIp(ip) ||
      typeof port !== "number" ||
      !isPort(port)
    )
      throw new Error("IP ou porta inválidos.");
    await sendTcp(ip, port, null);
    return "Conectou";
  });

  ipcMain.handle(IPC.print, async (_e, req: PrintRequest) => {
    const printer = req?.draft && !req.recordId ? draftPrinter(req.draft) : store().load().printers.find((p) => p.id === req?.printerId);
    if (!printer) throw new Error("Impressora não encontrada na configuração.");
    const lines = cleanLines(req.lines);
    const docName =
      typeof req.docName === "string" ? req.docName.slice(0, 60) : "Comanda";
    await printOn(printer, lines, docName);
    if (typeof req.recordId === "string" && req.recordId) {
      const list = recent().add({ id: req.recordId.slice(0, 80), at: Date.now(), docName, printerId: printer.id, printerName: printer.name, lines });
      win?.webContents.send(IPC.recentChanged, list);
    }
    return { printer: printer.name, target: printerTarget(printer) };
  });

  ipcMain.handle(IPC.getLiveHealth, () => monitor?.current() ?? {});
  ipcMain.handle(IPC.recent, () => recent().load());
  ipcMain.handle(IPC.reprintRecent, async (_e, id: unknown) => {
    const item = recent().load().find((r) => r.id === id);
    if (!item) throw new Error("Essa impressão não está mais na lista.");
    const printer = store().load().printers.find((p) => p.id === item.printerId);
    if (!printer) throw new Error(`A impressora ${item.printerName} não está mais cadastrada.`);
    await printOn(printer, item.lines, `${item.docName} (de novo)`);
    return printer.name;
  });
  ipcMain.on(IPC.log, (_e, msg: unknown) => {
    if (typeof msg === "string") log(msg);
  });
  ipcMain.handle(IPC.openLogs, async () => {
    if (logger) await shell.openPath(logger.dir);
  });
  ipcMain.on(IPC.quit, () => void confirmQuit());
  ipcMain.on(IPC.openExternal, (_e, url: unknown) => {
    if (typeof url === "string" && /^https:\/\//.test(url)) void shell.openExternal(url);
  });

  ipcMain.handle(
    IPC.getAutoStart,
    () =>
      app.isPackaged &&
      app.getLoginItemSettings({ path: exePath(), args: [HIDDEN_ARG] })
        .openAtLogin,
  );
  ipcMain.handle(IPC.setAutoStart, (_e, on: unknown) => {
    // Rodando pelo "npm start" não registra (abriria o Electron vazio)
    if (!app.isPackaged) return false;
    app.setLoginItemSettings({
      openAtLogin: on === true,
      path: exePath(),
      args: [HIDDEN_ARG],
    });
    return app.getLoginItemSettings({ path: exePath(), args: [HIDDEN_ARG] })
      .openAtLogin;
  });

  ipcMain.on(IPC.notify, (_e, title: unknown, body: unknown) => {
    if (typeof title === "string" && typeof body === "string")
      notify(title.slice(0, 80), body.slice(0, 240));
  });
  ipcMain.on(
    IPC.trayState,
    (_e, state: { paused?: unknown; status?: unknown; alert?: unknown }) => {
      trayState = {
        paused: state?.paused === true,
        status:
          typeof state?.status === "string" ? state.status.slice(0, 60) : "",
        alert: state?.alert === true,
      };
      updateTray();
    },
  );
}

if (!app.requestSingleInstanceLock()) {
  // Já está aberto: o outro mostra a janela (evento second-instance) e este fecha
  app.quit();
} else {
  app.setAppUserModelId(APP_ID);
  app.on("second-instance", showWindow);
  // Antes de fechar, o site fica sabendo que este computador desligou (até 2,5 s)
  let saidGoodbye = false;
  app.on("before-quit", (e) => {
    if (!saidGoodbye && win && !win.webContents.isDestroyed()) {
      e.preventDefault();
      quitting = true;
      const finish = () => {
        if (saidGoodbye) return;
        saidGoodbye = true;
        app.quit();
      };
      ipcMain.once(IPC.goodbyeDone, finish);
      setTimeout(finish, 2500);
      win.webContents.send(IPC.goodbye);
      return;
    }
    if (!quitting || monitor) log("Programa fechado.");
    quitting = true;
    monitor?.stop();
    monitor = null;
  });
  // Fechar a janela não fecha o programa (fica na bandeja)
  app.on("window-all-closed", () => undefined);

  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    logger = createLog(app.getPath("userData"));
    log(`Programa aberto (versão ${__APP_VERSION__}, ${os.hostname()}).`);
    monitor = createStatusMonitor({
      getPrinters: () => store().load().printers,
      onChange: (health) => win?.webContents.send(IPC.liveHealth, health),
      log,
    });
    registerIpc();
    createTray();
    createWindow(!process.argv.includes(HIDDEN_ARG));
    // Não deixa o Windows suspender o programa enquanto está aberto
    powerSaveBlocker.start("prevent-app-suspension");
  });
}
