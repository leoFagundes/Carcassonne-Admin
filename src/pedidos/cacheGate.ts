/**
 * O aparelho guarda uma cópia do banco. Comanda aberta por uma transação (o
 * envio do Lançar) não atualiza essa cópia: no mesmo aparelho, a primeira
 * leitura pode dizer "não existe" quando ela já está aberta. Com internet,
 * espera a resposta do servidor (até CACHE_WAIT_MS) antes de entregar a da
 * cópia; sem internet, a cópia vale na hora. Depois do servidor responder uma
 * vez, tudo chega direto.
 */
export const CACHE_WAIT_MS = 4000;

export function createCacheGate<T>(deliver: (value: T) => void, opts: { online: () => boolean; waitMs?: number }) {
  let settled = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let waiting: { value: T } | null = null;

  const clear = () => {
    if (timer) clearTimeout(timer);
    timer = null;
    waiting = null;
  };

  return {
    /** Cada leitura, dizendo se veio só da cópia do aparelho. */
    push(value: T, fromCache: boolean) {
      if (settled || !fromCache || !opts.online()) {
        if (!fromCache) settled = true;
        clear();
        deliver(value);
        return;
      }
      waiting = { value };
      timer ??= setTimeout(() => {
        timer = null;
        const w = waiting;
        waiting = null;
        if (w) deliver(w.value);
      }, opts.waitMs ?? CACHE_WAIT_MS);
    },
    stop: clear,
  };
}
