import { describe, expect, it } from "vitest";
import { bindingProblem, comboFromEvent, comboLabel, FIXED_SHORTCUTS, resolveBindings, sanitizeBindings, SHORTCUTS, shouldFire } from "../shortcuts";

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
