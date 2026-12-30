"use client";

import type { OrderLine } from "@/pedidos/orders";

/** Item tirado pelo − da lista: de onde saiu, para o Desfazer pôr de volta no mesmo lugar. */
export type Removed = { line: OrderLine; at: number };

/** Põe a linha de volta onde estava (o que mudou depois continua). */
export const putBack = (lines: OrderLine[], r: Removed): OrderLine[] => (lines.some((l) => l.key === r.line.key) ? lines : [...lines.slice(0, r.at), r.line, ...lines.slice(r.at)]);

/** "Chopp saiu · Desfazer", no alto da lista. */
export default function RemovedNote({ name, onUndo }: { name: string; onUndo: () => void }) {
  return (
    <div role="status" className="flex items-center gap-2 rounded-xl bg-primary-gold/10 py-1 pl-3 pr-1 text-sm text-primary-gold/90">
      <span className="min-w-0 flex-1 truncate">{name} saiu da lista</span>
      <button type="button" onClick={onUndo} className="h-10 shrink-0 cursor-pointer rounded-lg px-3 text-sm font-semibold text-primary-gold underline-offset-2 hover:underline">
        Desfazer
      </button>
    </div>
  );
}
