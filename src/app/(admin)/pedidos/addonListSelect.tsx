"use client";

/** No extra de um item: qual lista de opções ele usa (ex.: Molhos). Sem nenhuma lista cadastrada, não aparece. */
import type { SaleAddon } from "@/pedidos/catalog";
import type { AddonList } from "@/pedidos/config";
import { inputClass } from "./saleInputs";

/** O extra com (ou sem) a lista: sem a chave quando não usa (o banco não aceita campo vazio). */
export function withAddonList(a: SaleAddon, listId: string): SaleAddon {
  const { listId: _drop, ...rest } = a;
  void _drop;
  return listId ? { ...rest, listId } : rest;
}

export default function AddonListSelect({ addon, lists, onChange }: { addon: SaleAddon; lists: AddonList[]; onChange: (next: SaleAddon) => void }) {
  if (!lists.length) return null;
  const known = !addon.listId || lists.some((l) => l.id === addon.listId);
  return (
    <select
      value={known ? (addon.listId ?? "") : ""}
      onChange={(e) => onChange(withAddonList(addon, e.target.value))}
      aria-label={`Opções do extra ${addon.label || "sem nome"}`}
      className={`${inputClass} min-w-0 flex-1 basis-32 text-xs`}
    >
      <option value="">sem opções</option>
      {lists.map((l) => (
        <option key={l.id} value={l.id}>
          escolher: {l.name}
        </option>
      ))}
    </select>
  );
}
