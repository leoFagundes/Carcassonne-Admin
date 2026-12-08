// Ponte segura: a tela só enxerga estas funções, nunca o Node direto.
import { contextBridge, ipcRenderer } from "electron";
import { IPC, type AgentApi } from "./shared/ipc";

const api: AgentApi = {
  info: () => ipcRenderer.invoke(IPC.info),
  getSettings: () => ipcRenderer.invoke(IPC.getSettings),
  saveSettings: (settings) => ipcRenderer.invoke(IPC.saveSettings, settings),
  listPrinters: () => ipcRenderer.invoke(IPC.listPrinters),
  testNetwork: (ip, port) => ipcRenderer.invoke(IPC.testNetwork, ip, port),
  print: (req) => ipcRenderer.invoke(IPC.print, req),
  getAutoStart: () => ipcRenderer.invoke(IPC.getAutoStart),
  setAutoStart: (on) => ipcRenderer.invoke(IPC.setAutoStart, on),
  notify: (title, body) => ipcRenderer.send(IPC.notify, title, body),
  setTrayState: (state) => ipcRenderer.send(IPC.trayState, state),
  onTogglePause: (cb) => {
    ipcRenderer.on(IPC.togglePause, () => cb());
  },
  getLiveHealth: () => ipcRenderer.invoke(IPC.getLiveHealth),
  onLiveHealth: (cb) => {
    ipcRenderer.on(IPC.liveHealth, (_e, health) => cb(health));
  },
  recentPrints: () => ipcRenderer.invoke(IPC.recent),
  onRecentPrints: (cb) => {
    ipcRenderer.on(IPC.recentChanged, (_e, list) => cb(list));
  },
  reprintRecent: (id) => ipcRenderer.invoke(IPC.reprintRecent, id),
  log: (msg) => ipcRenderer.send(IPC.log, msg),
  openLogs: () => ipcRenderer.invoke(IPC.openLogs),
  quit: () => ipcRenderer.send(IPC.quit),
  onGoodbye: (cb) => {
    ipcRenderer.on(IPC.goodbye, () => {
      void cb()
        .catch(() => undefined)
        .finally(() => ipcRenderer.send(IPC.goodbyeDone));
    });
  },
  openExternal: (url) => ipcRenderer.send(IPC.openExternal, url),
};

contextBridge.exposeInMainWorld("agent", api);
