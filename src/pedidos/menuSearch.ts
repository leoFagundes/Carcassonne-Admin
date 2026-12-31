import type { InfoIndex } from "./itemDetail";
import { fold, isCodeTerm, matchesCode, matchesSearch, matchesText, type LaunchCombo, type LaunchGroup, type LaunchMenu } from "./orders";

/** Com menos letras que isso, a descrição não entra na busca (acharia quase tudo). */
const MIN_TEXT_TERM = 3;
/** Texto antes do que bateu: mais que isso é cortado, para o trecho aparecer nas duas linhas do cartão. */
const LEAD = 40;

export type MenuFound = {
  /** Pelo código (em cima, se foi digitado um número) ou pelo nome. */
  groups: LaunchGroup[];
  combos: LaunchCombo[];
  /** Só pela descrição ou observação do cardápio, com o trecho que bateu. */
  groupsByText: { group: LaunchGroup; text: string }[];
  combosByText: { combo: LaunchCombo; text: string }[];
};

/** O trecho a partir de perto do que bateu ("…recheados com queijo e canela"). */
function excerpt(text: string, at: number): string {
  if (at <= LEAD) return text;
  const from = text.lastIndexOf(" ", at - LEAD / 2);
  return from <= 0 ? text : `…${text.slice(from + 1)}`;
}

/** O trecho da descrição ou da observação que bate com a busca (as palavras podem estar parte no nome). */
function textHit(name: string, texts: string[], term: string): string | null {
  if (!matchesText([name, ...texts].join(" "), term)) return null;
  const words = fold(term).split(/\s+/).filter((w) => !fold(name).includes(w));
  for (const raw of texts) {
    const text = raw.replace(/\s+/g, " ").trim();
    const at = words.map((w) => fold(text).indexOf(w)).filter((i) => i >= 0);
    if (at.length) return excerpt(text, Math.min(...at));
  }
  return texts[0] ?? null;
}

/** Busca do Lançar: nome, código e, depois, a descrição e a observação do item. */
export function searchMenu(menu: LaunchMenu, term: string, info?: InfoIndex): MenuFound {
  const t = term.trim();
  const byText = (name: string, key: string) => {
    const it = t.length >= MIN_TEXT_TERM ? info?.get(key) : undefined;
    return it ? textHit(name, [it.description, ...it.notes].filter(Boolean), t) : null;
  };
  const found: MenuFound = { groups: [], combos: [], groupsByText: [], combosByText: [] };
  for (const g of menu.categories.flatMap((c) => c.groups)) {
    const options = g.options.filter((o) => matchesSearch(`${g.name} ${o.name}`, o.code, t));
    if (options.length) {
      found.groups.push({ ...g, options });
      continue;
    }
    const text = g.options[0] ? byText(g.name, `i:${g.options[0].refId}`) : null;
    if (text) found.groupsByText.push({ group: g, text });
  }
  for (const c of menu.combos) {
    if (matchesSearch(c.name, c.code, t)) {
      found.combos.push(c);
      continue;
    }
    const text = byText(c.name, `c:${c.refId}`);
    if (text) found.combosByText.push({ combo: c, text });
  }
  if (isCodeTerm(t)) {
    const byCode = (g: LaunchGroup) => Number(g.options.some((o) => matchesCode(o.code, t)));
    found.groups.sort((a, b) => byCode(b) - byCode(a));
  }
  return found;
}
