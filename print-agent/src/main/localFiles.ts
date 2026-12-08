/**
 * Arquivos do programa na pasta dele no Windows (AppData), além do config.json:
 * - logs/AAAA-MM-DD.log: o que aconteceu (impressões, falhas, impressora que
 *   caiu), 14 dias;
 * - recentes.json: as últimas 20 impressões, para imprimir de novo.
 */
import fs from "node:fs";
import path from "node:path";
import { logFileName, logsToDelete, pushRecent, sanitizeRecent, type RecentPrint } from "../shared/history";

export function createLog(dir: string) {
  const logs = path.join(dir, "logs");
  try {
    fs.mkdirSync(logs, { recursive: true });
    for (const name of logsToDelete(fs.readdirSync(logs), Date.now())) fs.rmSync(path.join(logs, name), { force: true });
  } catch (e) {
    console.warn("Pasta de registros:", e);
  }
  const write = (msg: string) => {
    const now = Date.now();
    const time = new Date(now).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour12: false });
    fs.appendFile(path.join(logs, logFileName(now)), `${time}  ${msg.replace(/\s+/g, " ").slice(0, 400)}\r\n`, "utf8", () => undefined);
  };
  return { dir: logs, write };
}

export function recentStore(dir: string) {
  const file = path.join(dir, "recentes.json");
  let cache: RecentPrint[] | null = null;
  const load = (): RecentPrint[] => {
    if (cache) return cache;
    try {
      cache = sanitizeRecent(JSON.parse(fs.readFileSync(file, "utf8")));
    } catch {
      cache = [];
    }
    return cache;
  };
  const add = (item: RecentPrint): RecentPrint[] => {
    cache = pushRecent(load(), item);
    try {
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(cache), "utf8");
      fs.renameSync(`${file}.tmp`, file);
    } catch (e) {
      console.warn("Não guardou a impressão recente:", e);
    }
    return cache;
  };
  return { load, add };
}
