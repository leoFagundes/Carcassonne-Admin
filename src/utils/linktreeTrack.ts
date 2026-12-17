import { LINKTREE_TRACK_URL, type LinktreeEvent } from "./linktree";

/**
 * Manda um acesso ou clique do /linktree para o servidor contar.
 * sendBeacon entrega mesmo se a página fechar ou trocar de app logo depois
 * (navegador do Instagram, link que abre o WhatsApp). Sem ele, fetch com
 * keepalive, que também sobrevive à saída da página. Nunca dá erro na tela.
 */
export function sendLinktreeEvent(event: LinktreeEvent): void {
  if (typeof window === "undefined") return;
  const body = JSON.stringify(event);
  try {
    if (navigator.sendBeacon?.(LINKTREE_TRACK_URL, new Blob([body], { type: "text/plain" }))) return;
  } catch {
    // segue para o fetch
  }
  void fetch(LINKTREE_TRACK_URL, {
    method: "POST",
    body,
    keepalive: true,
    headers: { "Content-Type": "text/plain" },
  }).catch(() => {});
}
