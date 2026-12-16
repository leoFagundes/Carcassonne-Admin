/**
 * Atalhos de teclado do Pedidos e do Lançar: a lista, o padrão de cada um e as
 * regras para trocar (guardado por computador, no navegador). Sem tela aqui:
 * o gancho que escuta o teclado fica em app/(admin)/pedidos/shortcuts.tsx.
 *
 * Formato: modificadores na ordem Ctrl, Alt, Shift + a tecla ("Alt+A",
 * "Ctrl+Enter", "?"). Letras e números valem pela posição da tecla (qualquer
 * teclado); símbolos valem pelo que escrevem ("?" já inclui o Shift).
 */

export type ShortcutArea = "geral" | "lancar" | "aovivo" | "fechar" | "vendas" | "contas";

export const AREA_LABEL: Record<ShortcutArea, string> = {
  geral: "Em todas as telas",
  lancar: "Lançar pedidos",
  aovivo: "Ao vivo",
  fechar: "Fechar conta",
  vendas: "Cardápio de vendas",
  contas: "Contas",
};

export const SHORTCUTS = [
  { id: "geral.ajuda", area: "geral", label: "Ver os atalhos", default: "?" },
  { id: "geral.impressao", area: "geral", label: "Situação da impressão", default: "Alt+I" },
  { id: "lancar.enviar", area: "lancar", label: "Enviar o pedido", default: "Ctrl+Enter" },
  { id: "lancar.busca", area: "lancar", label: "Ir para a busca de itens", default: "/" },
  { id: "lancar.avulso", area: "lancar", label: "Item avulso (fora do cardápio)", default: "Alt+A" },
  { id: "lancar.obs", area: "lancar", label: "Observação na comanda", default: "Alt+B" },
  { id: "lancar.trocar", area: "lancar", label: "Trocar a comanda ou a mesa", default: "Alt+C" },
  { id: "lancar.consultar", area: "lancar", label: "Consultar a comanda", default: "Alt+K" },
  { id: "lancar.todas", area: "lancar", label: "Mesa: marcar ou desmarcar todas as comandas", default: "Alt+T" },
  { id: "lancar.modoMesa", area: "lancar", label: "Trocar o campo entre Comanda e Mesa", default: "Alt+M" },
  { id: "aovivo.busca", area: "aovivo", label: "Buscar comanda", default: "/" },
  { id: "aovivo.emFalta", area: "aovivo", label: "Em falta (acompanhamentos)", default: "Alt+E" },
  { id: "aovivo.fecharComanda", area: "aovivo", label: "Fechar a conta de uma comanda (digita o número; aceita 1001,1002 e m42)", default: "F9" },
  { id: "fechar.fechar", area: "fechar", label: "Fechar a conta", default: "Ctrl+Enter" },
  { id: "fechar.juntar", area: "fechar", label: "Juntar outra comanda", default: "Alt+J" },
  { id: "fechar.servico", area: "fechar", label: "Serviço: cobrar ou não", default: "Alt+S" },
  { id: "fechar.combos", area: "fechar", label: "Combos automáticos: ligar ou desligar", default: "Alt+C" },
  { id: "fechar.adicionar", area: "fechar", label: "Pôr na conta (item do cardápio ou avulso)", default: "Alt+A" },
  { id: "fechar.montar", area: "fechar", label: "Montar combo com itens da conta", default: "Alt+M" },
  { id: "fechar.consumo", area: "fechar", label: "Desconto por consumo: ligar ou desligar", default: "Alt+U" },
  { id: "fechar.desconto", area: "fechar", label: "Desconto na conta", default: "Alt+O" },
  { id: "fechar.valor", area: "fechar", label: "Valor do pagamento", default: "Alt+V" },
  { id: "fechar.imprimir", area: "fechar", label: "Imprimir a conta", default: "Alt+P" },
  { id: "vendas.salvar", area: "vendas", label: "Salvar tudo", default: "Ctrl+S" },
  { id: "vendas.busca", area: "vendas", label: "Buscar item", default: "/" },
  { id: "contas.busca", area: "contas", label: "Procurar conta (comanda, mesa ou quem fechou)", default: "/" },
] as const satisfies readonly { id: string; area: ShortcutArea; label: string; default: string }[];

export type ShortcutId = (typeof SHORTCUTS)[number]["id"];
export type Bindings = Record<ShortcutId, string>;

/** Teclas fixas (só aparecem na ajuda, não dá para trocar). */
export const FIXED_SHORTCUTS: { area: ShortcutArea; keys: string; label: string }[] = [
  { area: "geral", keys: "Esc", label: "Fecha a janela aberta" },
  { area: "lancar", keys: "Enter", label: "No campo da comanda: abre a comanda" },
  { area: "lancar", keys: "Shift+Enter", label: "No campo da comanda: só consulta" },
  { area: "lancar", keys: "Enter", label: "Na busca: lança o código digitado" },
  { area: "lancar", keys: "Esc", label: "Na busca: limpa; vazia, volta para a comanda" },
  { area: "aovivo", keys: "Enter", label: "Na busca: abre a comanda digitada" },
  { area: "aovivo", keys: "Ctrl+Enter", label: "Na busca: fecha a conta da comanda digitada, sem abrir a comanda" },
  { area: "aovivo", keys: "1001,1002 + Ctrl+Enter", label: "Na busca: fecha a conta das duas, já juntas (vírgula, espaço ou +)" },
  { area: "aovivo", keys: "m42 + Ctrl+Enter", label: "Na busca: abre as contas da mesa 42 (m1,2: mesas 1 e 2 juntas)" },
  { area: "aovivo", keys: "Esc", label: "Na busca: limpa" },
  { area: "fechar", keys: "Alt+1 … Alt+9", label: "Mesa separada em contas: escolhe a conta (pagamento, imprimir e fechar valem para ela)" },
  { area: "vendas", keys: "Enter", label: "Num item: salva o item" },
  { area: "vendas", keys: "Esc", label: "Num item: desfaz as mudanças do item" },
  { area: "contas", keys: "← →", label: "No seletor de dia: dia anterior ou seguinte" },
];

/** Fechar conta abre por cima do Ao vivo: os dois valem ao mesmo tempo. */
const OVERLAP: [ShortcutArea, ShortcutArea][] = [["aovivo", "fechar"]];
const overlaps = (a: ShortcutArea, b: ShortcutArea) =>
  a === b || a === "geral" || b === "geral" || OVERLAP.some(([x, y]) => (x === a && y === b) || (x === b && y === a));

type KeyLike = { key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean };

const MODIFIER_KEYS = new Set(["Alt", "Control", "Shift", "Meta", "AltGraph", "CapsLock", "OS", "Fn"]);

/** Tecla apertada → atalho ("Alt+A"). Null: só modificador ou tecla desconhecida. */
export function comboFromEvent(e: KeyLike): string | null {
  if (MODIFIER_KEYS.has(e.key)) return null;
  let main: string;
  let symbol = false;
  if (/^Key[A-Z]$/.test(e.code)) main = e.code.slice(3);
  else if (/^(Digit|Numpad)[0-9]$/.test(e.code)) main = e.code.slice(-1);
  else if (e.key === "Escape" || e.key === "Esc") main = "Esc";
  else if (e.key === " " || e.code === "Space") main = "Space";
  else if (e.key.length === 1) {
    main = e.key;
    symbol = true;
  } else main = e.key;
  if (!main || main === "Unidentified" || main === "Dead" || main === "Process") return null;
  const ctrl = e.ctrlKey || e.metaKey;
  return `${ctrl ? "Ctrl+" : ""}${e.altKey ? "Alt+" : ""}${e.shiftKey && !symbol ? "Shift+" : ""}${main}`;
}

function parse(combo: string): { ctrl: boolean; alt: boolean; shift: boolean; main: string } {
  const m = /^((?:Ctrl\+|Alt\+|Shift\+)*)(.+)$/.exec(combo);
  const mods = m?.[1] ?? "";
  return { ctrl: mods.includes("Ctrl+"), alt: mods.includes("Alt+"), shift: mods.includes("Shift+"), main: m?.[2] ?? "" };
}

const ARROWS: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Space: "Espaço" };

/** Para mostrar: setas viram ←, Space vira Espaço. */
export function comboLabel(combo: string): string {
  const p = parse(combo);
  return `${p.ctrl ? "Ctrl+" : ""}${p.alt ? "Alt+" : ""}${p.shift ? "Shift+" : ""}${ARROWS[p.main] ?? p.main}`;
}

const isFKey = (main: string) => /^F([1-9]|1[0-2])$/.test(main);

const BROWSER = new Set([
  "Ctrl+W", "Ctrl+T", "Ctrl+N", "Ctrl+Shift+N", "Ctrl+Shift+T", "Ctrl+Shift+W", "Ctrl+Tab", "Ctrl+Shift+Tab", "Ctrl+R", "Ctrl+Shift+R",
  "Ctrl+L", "Ctrl+P", "Ctrl+F", "Ctrl+H", "Ctrl+J", "Ctrl+D", "Ctrl+Shift+I", "Ctrl+Shift+J", "Ctrl+Shift+C", "Ctrl+Shift+Delete",
  "Ctrl++", "Ctrl+-", "Ctrl+=", "Ctrl+0", "Ctrl+F5", "Alt+D", "Alt+F", "Alt+F4", "Alt+Tab", "Alt+Home", "Alt+ArrowLeft", "Alt+ArrowRight",
  "F5", "F11", "F12", "Ctrl+1", "Ctrl+2", "Ctrl+3", "Ctrl+4", "Ctrl+5", "Ctrl+6", "Ctrl+7", "Ctrl+8", "Ctrl+9",
]);
const EDITING = new Set(["Ctrl+C", "Ctrl+V", "Ctrl+X", "Ctrl+A", "Ctrl+Z", "Ctrl+Y", "Ctrl+Shift+Z", "Ctrl+Backspace", "Ctrl+Delete", "Ctrl+ArrowLeft", "Ctrl+ArrowRight"]);
const SCREEN_KEYS = new Set(["Enter", "Esc", "Tab", "Space", "Backspace", "Delete", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "PageUp", "PageDown"]);

/** O atalho em si não serve (independe dos outros). */
function shapeProblem(combo: string): string | null {
  const p = parse(combo);
  if (!p.main) return "Atalho inválido.";
  if (BROWSER.has(combo)) return `${comboLabel(combo)} é do navegador ou do Windows.`;
  if (EDITING.has(combo)) return `${comboLabel(combo)} é de copiar, colar ou desfazer.`;
  if (!p.ctrl && !p.alt) {
    if (/^[A-Z0-9]$/.test(p.main)) return "Letras e números precisam de Alt ou Ctrl junto.";
    if (SCREEN_KEYS.has(p.main)) return "Essa tecla sozinha já tem uso na tela.";
  }
  return null;
}

const KNOWN = new Map<string, (typeof SHORTCUTS)[number]>(SHORTCUTS.map((s) => [s.id, s]));

/** Os atalhos trocados neste computador (lidos do navegador): só os conhecidos e válidos. */
export function sanitizeBindings(raw: unknown): Partial<Bindings> {
  const out: Partial<Bindings> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [id, combo] of Object.entries(raw as Record<string, unknown>)) {
    if (!KNOWN.has(id) || typeof combo !== "string" || combo.length > 30 || shapeProblem(combo)) continue;
    out[id as ShortcutId] = combo;
  }
  return out;
}

export function resolveBindings(overrides: Partial<Bindings>): Bindings {
  return Object.fromEntries(SHORTCUTS.map((s) => [s.id, overrides[s.id] ?? s.default])) as Bindings;
}

/** Por que `combo` não pode ser o atalho de `id` (null = pode). */
export function bindingProblem(id: ShortcutId, combo: string, bindings: Bindings): string | null {
  const shape = shapeProblem(combo);
  if (shape) return shape;
  const me = KNOWN.get(id);
  if (!me) return "Atalho desconhecido.";
  const other = SHORTCUTS.find((s) => s.id !== id && bindings[s.id] === combo && overlaps(s.area, me.area));
  return other ? `Já é o atalho de “${other.label}”.` : null;
}

/**
 * A tecla apertada é este atalho e pode disparar agora? Sem Alt nem Ctrl (ex.:
 * "/", "?"), só fora de campo de texto: lá a tecla escreve. Teclas F disparam sempre.
 */
export function shouldFire(e: KeyLike, combo: string, typing: boolean): boolean {
  if (comboFromEvent(e) !== combo) return false;
  const p = parse(combo);
  return p.ctrl || p.alt || isFKey(p.main) || !typing;
}
