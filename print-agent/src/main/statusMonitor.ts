/**
 * Confere as impressoras sem parar (versão 0.4.0):
 * - Windows: um PowerShell só, aberto o tempo todo, lê a cada 5 s a situação
 *   das impressoras e da fila do Windows (abrir um por vez custaria ~0,5 s).
 *   Ele se fecha sozinho se o programa fechar.
 * - Rede: teste de conexão a cada 10 s (pulando a impressora que está
 *   imprimindo); só cai depois de 2 falhas seguidas.
 * Avisa (onChange) só quando alguma coisa muda.
 */
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { PrinterConfig } from "../shared/settings";
import { NETWORK_CHECK_MS, nextNetHealth, parseSpoolerSnapshot, windowsHealth, WINDOWS_CHECK_MS, type LiveHealth, type SpoolerSnapshot } from "../shared/status";
import { sendTcp } from "./printers";

const STATUS_SCRIPT = String.raw`
param([int]$ParentPid, [int]$Seconds)
$ErrorActionPreference = "SilentlyContinue"
while ($true) {
  if (-not (Get-Process -Id $ParentPid)) { exit }
  $p = @(Get-CimInstance -ClassName Win32_Printer | Select-Object Name, WorkOffline, PrinterStatus, ExtendedPrinterStatus, DetectedErrorState, PrinterState)
  $j = @(Get-CimInstance -ClassName Win32_PrintJob | Select-Object @{n='Printer';e={$_.Name -replace ',\s*\d+$',''}}, @{n='Age';e={[int]((Get-Date) - $_.TimeSubmitted).TotalSeconds}})
  [Console]::Out.WriteLine((ConvertTo-Json -Compress -Depth 3 -InputObject @{ p = $p; j = $j }))
  [Console]::Out.Flush()
  Start-Sleep -Seconds $Seconds
}
`;

export type StatusMonitor = {
  /** Situação atual (por id da impressora na configuração). */
  current(): Record<string, LiveHealth>;
  /** Impressoras mudaram (cadastro, edição, remoção). */
  settingsChanged(): void;
  /** Imprimindo nesta impressora agora (o teste de rede espera). */
  setBusy(printerId: string, on: boolean): void;
  stop(): void;
};

export function createStatusMonitor(opts: {
  getPrinters: () => PrinterConfig[];
  onChange: (health: Record<string, LiveHealth>) => void;
  log: (msg: string) => void;
}): StatusMonitor {
  let ps: ChildProcess | null = null;
  let snap: SpoolerSnapshot | null = null;
  let buffer = "";
  let current: Record<string, LiveHealth> = {};
  let stopped = false;
  let restartTimer: NodeJS.Timeout | null = null;
  let probing = false;
  /** known: já deu para saber (respondeu, ou caiu de vez); 1 falha só ainda não diz nada. */
  const net: Record<string, { fails: number; down: boolean; known: boolean; error?: string }> = {};
  const busy = new Set<string>();

  const needWindows = () => opts.getPrinters().some((p) => p.kind === "windows");

  function recompute() {
    const next: Record<string, LiveHealth> = {};
    for (const p of opts.getPrinters()) {
      if (p.kind === "windows") {
        if (snap) next[p.id] = windowsHealth(p.windowsName, snap);
      } else {
        const n = net[p.id];
        if (n?.known) next[p.id] = n.down ? { ok: false, error: n.error || "Sem resposta na rede." } : { ok: true };
      }
    }
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    for (const p of opts.getPrinters()) {
      const a = current[p.id];
      const b = next[p.id];
      if (b && (!a || a.ok !== b.ok || a.error !== b.error)) opts.log(`Impressora ${p.name}: ${b.ok ? "ok" : b.error}`);
    }
    current = next;
    opts.onChange(next);
  }

  function startPowerShell() {
    if (stopped || ps || !needWindows()) return;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "carca-status-"));
    const script = path.join(dir, "status.ps1");
    fs.writeFileSync(script, STATUS_SCRIPT, "utf8");
    const child = spawn(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-ParentPid", String(process.pid), "-Seconds", String(WINDOWS_CHECK_MS / 1000)],
      { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    );
    ps = child;
    buffer = "";
    child.stdout?.setEncoding("utf8");
    child.stdout?.on("data", (chunk: string) => {
      buffer += chunk;
      let i: number;
      while ((i = buffer.indexOf("\n")) >= 0) {
        const parsed = parseSpoolerSnapshot(buffer.slice(0, i).trim());
        buffer = buffer.slice(i + 1);
        if (parsed) {
          snap = parsed;
          recompute();
        }
      }
      if (buffer.length > 1_000_000) buffer = "";
    });
    const finish = () => {
      if (ps !== child) return;
      ps = null;
      fs.rmSync(dir, { recursive: true, force: true });
      if (stopped || !needWindows()) return;
      opts.log("Leitura das impressoras do Windows parou; abrindo de novo em 15 s.");
      restartTimer = setTimeout(startPowerShell, 15_000);
    };
    child.on("exit", finish);
    child.on("error", (e) => {
      opts.log(`Não abriu a leitura das impressoras do Windows: ${e.message}`);
      finish();
    });
  }

  function stopPowerShell() {
    if (restartTimer) clearTimeout(restartTimer);
    restartTimer = null;
    const child = ps;
    ps = null;
    snap = null;
    child?.kill();
  }

  async function probeNetwork() {
    if (probing || stopped) return;
    probing = true;
    try {
      for (const p of opts.getPrinters()) {
        if (p.kind !== "rede" || busy.has(p.id)) continue;
        let error: string | undefined;
        try {
          await sendTcp(p.ip, p.port, null, 4000);
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
        }
        if (busy.has(p.id)) continue;
        const prev = net[p.id];
        const step = nextNetHealth(prev?.fails ?? 0, !error);
        net[p.id] = { ...step, known: (prev?.known ?? false) || !error || step.down, ...(error ? { error } : {}) };
      }
      recompute();
    } finally {
      probing = false;
    }
  }

  startPowerShell();
  const netTimer = setInterval(() => void probeNetwork(), NETWORK_CHECK_MS);
  void probeNetwork();

  return {
    current: () => current,
    settingsChanged() {
      const ids = new Set(opts.getPrinters().map((p) => p.id));
      for (const id of Object.keys(net)) if (!ids.has(id)) delete net[id];
      if (needWindows()) startPowerShell();
      else stopPowerShell();
      recompute();
      void probeNetwork();
    },
    setBusy(id, on) {
      if (on) busy.add(id);
      else busy.delete(id);
    },
    stop() {
      stopped = true;
      clearInterval(netTimer);
      stopPowerShell();
    },
  };
}
