/** Marca da linha fora do cardápio: "avulso" (digitado na hora) ou "OBS" (observação, fora da conta). */
import type { LineTag } from "@/pedidos/orders";

export default function LineTagChip({ tag }: { tag?: LineTag }) {
  if (!tag) return null;
  return tag === "obs" ? (
    <span className="mr-1.5 inline-block rounded bg-sky-400/15 px-1.5 py-px align-[1px] text-[10px] font-bold uppercase tracking-widest text-sky-300">obs</span>
  ) : (
    <span className="ml-1.5 inline-block rounded border border-orange-300/40 px-1.5 py-px align-[1px] text-[10px] font-semibold uppercase tracking-wider text-orange-200/90">avulso</span>
  );
}
