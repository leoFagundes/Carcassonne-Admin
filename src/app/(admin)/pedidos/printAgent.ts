import { getDownloadURL, getMetadata, ref, uploadBytesResumable } from "firebase/storage";
import { PRINT_AGENT_FILE } from "@/pedidos/printJobs";
import { storage } from "@/services/firebaseConfig";

/**
 * Programa de impressão das comandas (o .exe do computador do pub): um arquivo
 * só no Storage, trocado a cada versão. Fica na regra geral do storage.rules
 * (qualquer um com o link baixa; só admin envia). O programa não guarda segredo.
 */
const AGENT_PATH = PRINT_AGENT_FILE;
export const MAX_AGENT_BYTES = 300 * 1024 * 1024;

export type AgentFile = { url: string; size: number; updated: string; version: string | null; fileName: string };

/** Número da versão no nome do arquivo ("Carcassonne Impressão 0.0.1.exe" → "0.0.1"). */
export const versionFromName = (name: string): string | null => /(\d+\.\d+\.\d+)/.exec(name)?.[1] ?? null;

/** O que está publicado agora (null: nenhuma versão enviada ainda). */
export async function loadAgentFile(): Promise<AgentFile | null> {
  const fileRef = ref(storage, AGENT_PATH);
  try {
    const [meta, url] = await Promise.all([getMetadata(fileRef), getDownloadURL(fileRef)]);
    return {
      url,
      size: meta.size,
      updated: meta.updated,
      version: meta.customMetadata?.version || null,
      fileName: meta.customMetadata?.fileName || "Carcassonne-Impressao.exe",
    };
  } catch (error) {
    // Arquivo que ainda não existe: a regra geral do storage.rules olha o nome
    // dele (resource.name) e, sem arquivo, responde "sem permissão" em vez de "não achei"
    const code = (error as { code?: string }).code;
    if (code === "storage/object-not-found" || code === "storage/unauthorized") return null;
    throw error;
  }
}

let latest: Promise<string | null> | null = null;

/**
 * Versão publicada agora (para o aviso de programa desatualizado no selo de
 * Impressão). Lê uma vez por sessão; erro conta como "sem versão" e tenta de novo depois.
 */
export function latestAgentVersion(): Promise<string | null> {
  latest ??= loadAgentFile()
    .then((f) => f?.version ?? null)
    .catch(() => {
      latest = null;
      return null;
    });
  return latest;
}

/** Problema do arquivo escolhido para enviar (null: pode enviar). */
export function agentFileProblem(file: File): string | null {
  if (!/\.exe$/i.test(file.name)) return "Escolha o arquivo .exe do programa.";
  if (file.size > MAX_AGENT_BYTES) return "Arquivo grande demais (máximo de 300 MB).";
  return null;
}

/** Envia uma nova versão (substitui a anterior). */
export function uploadAgentFile(file: File, onProgress: (percent: number) => void): Promise<void> {
  const version = versionFromName(file.name);
  const fileName = `Carcassonne-Impressao${version ? `-${version}` : ""}.exe`;
  const task = uploadBytesResumable(ref(storage, AGENT_PATH), file, {
    contentType: "application/octet-stream",
    // Baixa com um nome limpo, sem acento
    contentDisposition: `attachment; filename="${fileName}"`,
    customMetadata: { fileName, ...(version ? { version } : {}) },
  });
  return new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => onProgress(Math.round((snap.bytesTransferred / snap.totalBytes) * 100)),
      reject,
      () => {
        latest = null;
        resolve();
      },
    );
  });
}
