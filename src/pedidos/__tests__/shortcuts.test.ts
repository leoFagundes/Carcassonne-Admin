import { describe, expect, it } from "vitest";
import {
  bindingProblem,
  comboFromEvent,
  comboLabel,
  comboProblem,
  conflictWith,
  FIXED_SHORTCUTS,
  MAX_PRESETS,
  presetInUse,
  presetNameProblem,
  sameBindings,
  sanitizePresets,
  reassign,
  resolveBindings,
  sanitizeBindings,
  sanitizeShortcutsDoc,
  SHORTCUTS,
  shouldFire,
  unassigned,
} from "../shortcuts";

const ev = (over: Partial<{ key: string; code: string; altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }>) => ({
  key: "",
  code: "",
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  ...over,
});

describe("tecla apertada → atalho", () => {
  it("letras e números pela posição da tecla (qualquer teclado)", () => {
    expect(comboFromEvent(ev({ key: "å", code: "KeyA", altKey: true }))).toBe("Alt+A");
    expect(comboFromEvent(ev({ key: "1", code: "Digit1", ctrlKey: true, shiftKey: true }))).toBe("Ctrl+Shift+1");
    expect(comboFromEvent(ev({ key: "Enter", code: "NumpadEnter", metaKey: true }))).toBe("Ctrl+Enter");
  });
  it("símbolo vale pelo que escreve (o Shift já está nele)", () => {
    expect(comboFromEvent(ev({ key: "?", code: "IntlRo", shiftKey: true }))).toBe("?");
    expect(comboFromEvent(ev({ key: "/", code: "Slash" }))).toBe("/");
  });
  it("só o modificador não é atalho", () => {
    for (const key of ["Alt", "Control", "Shift", "Meta", "AltGraph"]) expect(comboFromEvent(ev({ key, altKey: key === "Alt" }))).toBeNull();
  });
  it("nome para mostrar", () => {
    expect(comboLabel("Alt+ArrowLeft")).toBe("Alt+←");
    expect(comboLabel("Ctrl+Space")).toBe("Ctrl+Espaço");
    expect(comboLabel("Ctrl+Enter")).toBe("Ctrl+Enter");
  });
});

describe("atalhos guardados no computador", () => {
  it("só fica o que é atalho conhecido e válido", () => {
    expect(sanitizeBindings({ "lancar.avulso": "Alt+Q", inventado: "Alt+Z", "lancar.obs": 3, "lancar.enviar": "Ctrl+W" })).toEqual({ "lancar.avulso": "Alt+Q" });
    expect(sanitizeBindings("lixo")).toEqual({});
  });
  it("o que não foi trocado usa o padrão", () => {
    const b = resolveBindings({ "lancar.avulso": "Alt+Q" });
    expect(b["lancar.avulso"]).toBe("Alt+Q");
    expect(b["lancar.obs"]).toBe("Alt+B");
    expect(Object.keys(b).length).toBe(SHORTCUTS.length);
  });
  it("Fechar conta: Alt+1 a Alt+9 escolhem a conta (mesa separada), sem brigar com os atalhos", () => {
    expect(FIXED_SHORTCUTS.some((x) => x.area === "fechar" && x.keys === "Alt+1 … Alt+9")).toBe(true);
    const b = resolveBindings({});
    for (const s of SHORTCUTS.filter((x) => x.area === "fechar" || x.area === "aovivo")) expect(b[s.id], s.id).not.toMatch(/^Alt\+[1-9]$/);
  });
  it("Lançar: Alt+M troca Comanda | Mesa", () => {
    expect(resolveBindings({})["lancar.modoMesa"]).toBe("Alt+M");
  });
  it("os padrões não brigam entre si", () => {
    const b = resolveBindings({});
    for (const s of SHORTCUTS) expect(bindingProblem(s.id, b[s.id], b), s.id).toBeNull();
  });
});

describe("o que não pode virar atalho", () => {
  const b = resolveBindings({});
  it("atalho do navegador ou de editar texto", () => {
    expect(bindingProblem("lancar.avulso", "Ctrl+W", b)).toBe("Ctrl+W é do navegador ou do Windows.");
    expect(bindingProblem("lancar.avulso", "Ctrl+C", b)).toBe("Ctrl+C é de copiar, colar ou desfazer.");
    expect(bindingProblem("lancar.avulso", "Alt+ArrowLeft", b)).toBe("Alt+← é do navegador ou do Windows.");
  });
  it("letra ou número sozinho escreve: precisa de Alt ou Ctrl", () => {
    expect(bindingProblem("lancar.avulso", "A", b)).toBe("Letras e números precisam de Alt ou Ctrl junto.");
    expect(bindingProblem("lancar.avulso", "Shift+A", b)).toBe("Letras e números precisam de Alt ou Ctrl junto.");
    expect(bindingProblem("lancar.avulso", "Enter", b)).toBe("Essa tecla sozinha já tem uso na tela.");
    expect(bindingProblem("lancar.avulso", "F2", b)).toBeNull();
  });
  it("mesmo atalho em duas coisas da mesma tela", () => {
    expect(bindingProblem("lancar.avulso", "Alt+B", b)).toBe("Já é o atalho de “Observação na comanda”.");
    // Geral vale em todas as telas
    expect(bindingProblem("lancar.avulso", "Alt+I", b)).toBe("Já é o atalho de “Situação da impressão”.");
    // Telas diferentes podem repetir
    expect(bindingProblem("lancar.avulso", "Alt+J", b)).toBeNull();
  });
});

describe("quando o atalho dispara", () => {
  it("com Alt ou Ctrl, dispara até digitando num campo", () => {
    expect(shouldFire(ev({ key: "a", code: "KeyA", altKey: true }), "Alt+A", true)).toBe(true);
  });
  it("sem Alt nem Ctrl, só fora de campo de texto (senão a tecla escreve)", () => {
    expect(shouldFire(ev({ key: "/", code: "Slash" }), "/", true)).toBe(false);
    expect(shouldFire(ev({ key: "/", code: "Slash" }), "/", false)).toBe(true);
    expect(shouldFire(ev({ key: "F2", code: "F2" }), "F2", true)).toBe(true);
  });
  it("outra tecla não dispara", () => {
    expect(shouldFire(ev({ key: "b", code: "KeyB", altKey: true }), "Alt+A", false)).toBe(false);
  });
});

describe("atalhos novos", () => {
  const b = resolveBindings({});
  it("Fechar conta: Alt+G vai para a forma de pagamento", () => {
    expect(b["fechar.pagamento"]).toBe("Alt+G");
  });
  it("Pedidos: Alt+1 a Alt+6 trocam de aba, na ordem das abas", () => {
    expect(["abas.aovivo", "abas.contas", "abas.vendas", "abas.regras", "abas.setores", "abas.impressao"].map((id) => b[id as keyof typeof b])).toEqual([
      "Alt+1",
      "Alt+2",
      "Alt+3",
      "Alt+4",
      "Alt+5",
      "Alt+6",
    ]);
  });
  it("aba vale junto com Ao vivo, Contas e Cardápio (não pode repetir); o Lançar é outra tela", () => {
    expect(bindingProblem("aovivo.emFalta", "Alt+1", b)).toBe("Já é o atalho de “Ir para Ao vivo”.");
    expect(bindingProblem("contas.busca", "Alt+2", b)).toBe("Já é o atalho de “Ir para Contas”.");
    expect(bindingProblem("lancar.avulso", "Alt+1", b)).toBeNull();
  });
});

describe("atalhos do pub (guardados no site)", () => {
  it("lê o documento: só atalhos conhecidos e válidos, quem trocou e quando", () => {
    const doc = sanitizeShortcutsDoc({ bindings: { "lancar.avulso": "Alt+Q", inventado: "Alt+Z", "lancar.obs": "A" }, by: " Ana ", updatedAt: { toMillis: () => 1000 } });
    expect(doc).toEqual({ bindings: { "lancar.avulso": "Alt+Q" }, by: "Ana", updatedAt: 1000 });
  });
  it("sem documento: todos no padrão", () => {
    expect(sanitizeShortcutsDoc(undefined)).toEqual({ bindings: {}, by: "", updatedAt: null });
  });
});

describe("trocar mesmo com conflito: o outro fica sem atalho", () => {
  const b = resolveBindings({});
  it("acha com quem briga (só na mesma tela)", () => {
    expect(conflictWith("lancar.avulso", "Alt+B", b)).toBe("lancar.obs");
    expect(conflictWith("lancar.avulso", "Alt+I", b)).toBe("geral.impressao");
    expect(conflictWith("lancar.avulso", "Alt+J", b)).toBeNull();
  });
  it("o formato continua sendo conferido antes (navegador, letra sozinha)", () => {
    expect(comboProblem("Ctrl+W")).toBe("Ctrl+W é do navegador ou do Windows.");
    expect(comboProblem("Alt+B")).toBeNull();
  });
  it("troca e deixa o outro sem atalho", () => {
    expect(reassign({}, "lancar.avulso", "Alt+B", b)).toEqual({ "lancar.avulso": "Alt+B", "lancar.obs": "" });
  });
  it("voltar ao padrão tirando de quem pegou: o padrão sai da lista de trocados", () => {
    const now = { "lancar.avulso": "Alt+B", "lancar.obs": "" };
    expect(reassign(now, "lancar.obs", "Alt+B", resolveBindings(now))).toEqual({ "lancar.avulso": "" });
  });
  it("sem atalho: guardado, mostrado e nunca dispara", () => {
    expect(sanitizeBindings({ "lancar.obs": "" })).toEqual({ "lancar.obs": "" });
    const nb = resolveBindings({ "lancar.obs": "" });
    expect(nb["lancar.obs"]).toBe("");
    expect(unassigned(nb)).toEqual(["lancar.obs"]);
    expect(comboLabel("")).toBe("sem atalho");
    expect(shouldFire(ev({ key: "b", code: "KeyB", altKey: true }), "", false)).toBe(false);
    // Ninguém briga com quem está sem atalho
    expect(conflictWith("lancar.avulso", "", nb)).toBeNull();
  });
});

describe("configurações salvas (com nome)", () => {
  const ts = (ms: number) => ({ toMillis: () => ms });

  it("lê as salvas do site, em ordem de nome, e descarta as quebradas", () => {
    const list = sanitizePresets({
      presets: {
        b1: { name: "  Sábado  ", bindings: { "lancar.avulso": "Alt+B", inventado: "Alt+Z" }, by: "Ana", savedAt: ts(5) },
        a1: { name: "Festa", bindings: {}, by: "Bia", savedAt: 7 },
        x1: { name: "", bindings: {} },
        x2: "lixo",
      },
    });
    expect(list.map((p) => p.name)).toEqual(["Festa", "Sábado"]);
    expect(list[1]).toEqual({ id: "b1", name: "Sábado", bindings: { "lancar.avulso": "Alt+B" }, by: "Ana", savedAt: 5 });
    expect(sanitizePresets(undefined)).toEqual([]);
  });

  it("mesmos atalhos = mesma configuração, mesmo escrita de outro jeito", () => {
    const def = SHORTCUTS.find((s) => s.id === "lancar.avulso")!.default;
    expect(sameBindings({}, { "lancar.avulso": def })).toBe(true);
    expect(sameBindings({}, { "lancar.avulso": "Alt+Q" })).toBe(false);
    expect(sameBindings({ "lancar.avulso": "" }, {})).toBe(false);
  });

  it("diz qual salva está em uso agora (null: nenhuma)", () => {
    const presets = sanitizePresets({ presets: { a: { name: "A", bindings: { "lancar.avulso": "Alt+Q" } }, b: { name: "B", bindings: {} } } });
    expect(presetInUse({ "lancar.avulso": "Alt+Q" }, presets)).toBe("a");
    expect(presetInUse({}, presets)).toBe("b");
    expect(presetInUse({ "lancar.avulso": "Alt+W" }, presets)).toBeNull();
  });

  it("nome: obrigatório, curto e sem repetir (sem ligar para maiúsculas)", () => {
    const presets = sanitizePresets({ presets: { a: { name: "Sábado", bindings: {} } } });
    expect(presetNameProblem("   ", presets)).toMatch(/nome/i);
    expect(presetNameProblem("x".repeat(41), presets)).toMatch(/40/);
    expect(presetNameProblem(" sábado ", presets)).toMatch(/Salvar por cima/);
    expect(presetNameProblem("Domingo", presets)).toBeNull();
  });

  it("tem limite de quantas salvas", () => {
    const many = sanitizePresets({ presets: Object.fromEntries(Array.from({ length: MAX_PRESETS }, (_, i) => [`p${i}`, { name: `P${i}`, bindings: {} }])) });
    expect(presetNameProblem("Nova", many)).toMatch(String(MAX_PRESETS));
  });
});
