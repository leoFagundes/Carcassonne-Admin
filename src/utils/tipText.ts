/**
 * Texto das dicas (o title dos botões) para o balão do site: separa o atalho,
 * que aparece como tecla, e reconhece a dica que só repete o que já está escrito.
 */

const MOD = "(?:Ctrl|Alt|Shift|Cmd)";
const NAMED = "F(?:1[0-2]|[1-9])|Enter|Esc|Tab|Espaço|Space|Backspace|Delete|Insert|Home|End|PageUp|PageDown";
// Sozinha, só tecla sem dúvida: "(3)" ou "(G)" podem ser quantidade ou tamanho
const COMBO = `(?:${MOD}\\+)+(?:${NAMED}|\\S)|${NAMED}|[+\\-/?*.,;=←→↑↓]`;
const IN_PARENS = new RegExp(`\\s*\\((${COMBO})\\)`);
const ONLY = new RegExp(`^(?:${COMBO})$`);

/** "Ctrl+Shift+Enter" → as teclas, uma a uma ("Alt++" é Alt e +). */
export function comboKeys(combo: string): string[] {
  const keys: string[] = [];
  let rest = combo;
  for (let m = /^(Ctrl|Alt|Shift|Cmd)\+(?=.)/.exec(rest); m; m = /^(Ctrl|Alt|Shift|Cmd)\+(?=.)/.exec(rest)) {
    keys.push(m[1]);
    rest = rest.slice(m[0].length);
  }
  return [...keys, rest];
}

/** "Imprimir (Alt+P)" → texto "Imprimir" e teclas Alt, P. Atalho desligado ("sem atalho") some. */
export function splitTip(raw: string): { text: string; keys: string[] } {
  const tip = raw.replace(/\s*\(sem atalho\)/g, "").trim();
  if (ONLY.test(tip)) return { text: "", keys: comboKeys(tip) };
  const m = IN_PARENS.exec(tip);
  if (!m) return { text: tip, keys: [] };
  return { text: (tip.slice(0, m.index) + tip.slice(m.index + m[0].length)).trim(), keys: comboKeys(m[1]) };
}

const plain = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\s\u00a0]+/g, " ")
    .replace(/^[\s.:…]+|[\s.:…]+$/g, "");

/** A dica já está inteira no texto que aparece no item. */
export function repeatsVisible(tip: string, visible: string): boolean {
  const t = plain(tip);
  if (!t) return false;
  return ` ${plain(visible).replace(/[^\p{L}\p{N}]+/gu, " ")} `.includes(` ${t.replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `);
}
