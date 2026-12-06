/**
 * Entrega os bytes ESC/POS para a impressora:
 * - Windows (USB ou instalada): direto no spooler, em modo RAW (sem o desenho
 *   do driver), por um script do PowerShell. Sem módulo nativo para compilar.
 * - Rede: conexão TCP na porta da impressora (normalmente 9100).
 */
import { execFile } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const RAW_PRINT_SCRIPT = String.raw`
param([string]$Printer, [string]$Data, [string]$DocName)
$ErrorActionPreference = "Stop"
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class CarcaRawPrint {
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern bool OpenPrinter(string name, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", CharSet = CharSet.Unicode, SetLastError = true)]
  static extern int StartDocPrinter(IntPtr h, int level, DOCINFO di);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError = true)] static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static void Send(string printer, string doc, byte[] bytes) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("Impressora nao encontrada no Windows (erro " + Marshal.GetLastWin32Error() + ")");
    try {
      var di = new DOCINFO { pDocName = doc, pDataType = "RAW" };
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("O Windows nao aceitou a impressao (erro " + Marshal.GetLastWin32Error() + ")");
      StartPagePrinter(h);
      int written;
      if (!WritePrinter(h, bytes, bytes.Length, out written)) throw new Exception("Falhou ao enviar para a impressora (erro " + Marshal.GetLastWin32Error() + ")");
      EndPagePrinter(h);
      EndDocPrinter(h);
    } finally { ClosePrinter(h); }
  }
}
"@
[CarcaRawPrint]::Send($Printer, $DocName, [System.IO.File]::ReadAllBytes($Data))
"ok"
`;

/** Manda bytes crus para uma impressora instalada no Windows. */
export function printWindowsRaw(printerName: string, bytes: Buffer, docName: string): Promise<void> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "carca-print-"));
  const script = path.join(dir, "rawprint.ps1");
  const data = path.join(dir, "comanda.bin");
  fs.writeFileSync(script, RAW_PRINT_SCRIPT, "utf8");
  fs.writeFileSync(data, bytes);
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script, "-Printer", printerName, "-Data", data, "-DocName", docName],
      { windowsHide: true, timeout: 30_000 },
      (error, _stdout, stderr) => {
        fs.rmSync(dir, { recursive: true, force: true });
        if (!error) return resolve();
        const lines = String(stderr || error.message)
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
        // A primeira linha do PowerShell costuma ser a mensagem da exceção
        const msg = lines.find((l) => /impressora|windows|falhou/i.test(l)) ?? lines[0] ?? "Falhou";
        reject(new Error(msg.replace(/^.*?Exception[^:]*:\s*/, "").replace(/^"|"$/g, "")));
      },
    );
  });
}

/**
 * Abre conexão TCP com a impressora de rede e manda os bytes. Sem bytes, só
 * testa se conecta.
 */
export function sendTcp(ip: string, port: number, bytes: Buffer | null, timeoutMs = 5000): Promise<void> {
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (err?: Error) => {
      if (done) return;
      done = true;
      socket.destroy();
      if (err) reject(err);
      else resolve();
    };
    const socket = net.createConnection({ host: ip.trim(), port });
    socket.setTimeout(timeoutMs);
    socket.on("connect", () => {
      if (!bytes) return finish();
      socket.write(bytes, (err) => (err ? finish(err) : socket.end(() => finish())));
    });
    socket.on("timeout", () => finish(new Error("A impressora não respondeu. Confira o IP e se ela está ligada na rede.")));
    socket.on("error", (e: NodeJS.ErrnoException) =>
      finish(new Error(e.code === "ECONNREFUSED" ? "A impressora recusou a conexão nessa porta." : e.code === "EHOSTUNREACH" ? "Impressora fora da rede." : e.message)),
    );
  });
}
