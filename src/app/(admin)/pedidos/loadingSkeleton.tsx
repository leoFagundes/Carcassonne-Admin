/**
 * Esqueleto enquanto a lista carrega (Ao vivo, Contas, tela de preparo): o
 * formato do que vai aparecer, para a tela não pular quando os dados chegam.
 * "linhas": comanda/conta (número, mesa, texto, valor). "cartoes": cartões
 * (mesas do Ao vivo, pedidos do preparo).
 */
const bar = "rounded bg-primary-gold/[0.09]";

export default function LoadingSkeleton({ kind = "linhas", count = 4, label = "Carregando…" }: { kind?: "linhas" | "cartoes"; count?: number; label?: string }) {
  const items = Array.from({ length: count }, (_, i) => i);
  return (
    <div role="status" aria-live="polite" className="animate-pulse motion-reduce:animate-none">
      <span className="sr-only">{label}</span>
      {kind === "linhas" ? (
        <ul className="flex flex-col gap-2" aria-hidden>
          {items.map((i) => (
            <li key={i} className="flex items-center gap-3 rounded-xl border border-primary-gold/10 bg-secondary-black/40 px-3.5 py-3">
              <span className={`${bar} h-6 w-14 shrink-0`} />
              <span className="flex w-12 shrink-0 flex-col gap-1">
                <span className={`${bar} h-2 w-8`} />
                <span className={`${bar} h-4 w-6`} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                <span className={`${bar} h-3`} style={{ width: `${62 - (i % 3) * 12}%` }} />
                <span className={`${bar} h-2.5`} style={{ width: `${44 - (i % 2) * 10}%` }} />
              </span>
              <span className={`${bar} h-5 w-20 shrink-0`} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="grid items-start gap-3 [grid-template-columns:repeat(auto-fill,minmax(16rem,1fr))]" aria-hidden>
          {items.map((i) => (
            <li key={i} className="flex flex-col gap-3 rounded-2xl border border-primary-gold/10 bg-secondary-black/40 p-3">
              <span className="flex items-center justify-between gap-3">
                <span className={`${bar} h-7 w-16`} />
                <span className={`${bar} h-4 w-20`} />
              </span>
              {Array.from({ length: 2 + (i % 2) }, (_, j) => (
                <span key={j} className={`${bar} h-3`} style={{ width: `${80 - j * 15}%` }} />
              ))}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
