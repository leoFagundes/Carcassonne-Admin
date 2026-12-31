/**
 * Lançar sem comanda (OK com o campo vazio): o garçom só olha o cardápio, para
 * mostrar ao cliente. Ao tocar num item, a tela pergunta a comanda ou a mesa e o
 * item espera aqui; respondido, ele entra sozinho.
 */
import { halfName } from "./halfPizza";
import type { LaunchCombo, LaunchItem } from "./orders";

export type HeldLaunch =
  | { kind: "item"; entry: LaunchItem; qty: number }
  | { kind: "combo"; entry: LaunchCombo; qty: number }
  /** "½": a outra metade é escolhida depois. */
  | { kind: "half"; entry: LaunchItem }
  /** "43/47" na busca: as duas metades já escolhidas. */
  | { kind: "pair"; entry: LaunchItem; partner: LaunchItem; qty: number };

/** O nome para "Para quem é…?" ("2x Chopp Pilsen"). */
export function heldName(h: HeldLaunch): string {
  if (h.kind === "half") return `${h.entry.name}, meio a meio`;
  const name = h.kind === "pair" ? halfName(h.entry, h.partner) : h.entry.name;
  return h.qty > 1 ? `${h.qty}x ${name}` : name;
}
