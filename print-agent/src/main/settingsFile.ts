/** Lê e grava o config.json na pasta do programa no Windows (AppData). */
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { sanitizeSettings, type AgentSettings } from "../shared/settings";

export function settingsStore(dir: string) {
  const file = path.join(dir, "config.json");
  let cache: AgentSettings | null = null;

  const save = (raw: unknown): AgentSettings => {
    const clean = sanitizeSettings(raw, () => cache?.agentId ?? randomUUID());
    // Grava num temporário e troca: desligar no meio não corrompe o arquivo
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(clean, null, 2), "utf8");
    fs.renameSync(`${file}.tmp`, file);
    cache = clean;
    return clean;
  };

  const load = (): AgentSettings => {
    if (cache) return cache;
    let raw: unknown = {};
    try {
      raw = JSON.parse(fs.readFileSync(file, "utf8"));
    } catch {
      // Primeira vez (ou arquivo estragado): começa do zero
    }
    const clean = sanitizeSettings(raw, () => randomUUID());
    return save(clean);
  };

  return { load, save };
}
