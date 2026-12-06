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
};

contextBridge.exposeInMainWorld("agent", api);
