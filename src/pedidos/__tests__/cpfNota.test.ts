import { describe, expect, it } from "vitest";
import { cpfProblem, maskCpf } from "../cpfNota";

describe("CPF na nota", () => {
  it("máscara enquanto digita (só números, até 11)", () => {
    expect(maskCpf("")).toBe("");
    expect(maskCpf("529")).toBe("529");
    expect(maskCpf("5299")).toBe("529.9");
    expect(maskCpf("5299822")).toBe("529.982.2");
    expect(maskCpf("529982247251234")).toBe("529.982.247-25");
    expect(maskCpf("529.982.247-25")).toBe("529.982.247-25");
  });
  it("problema: vazio pode; incompleto ou dígito errado não", () => {
    expect(cpfProblem("")).toBeNull();
    expect(cpfProblem("529.982.247-25")).toBeNull();
    expect(cpfProblem("529.982")).toBe("CPF incompleto");
    expect(cpfProblem("529.982.247-24")).toBe("CPF inválido (confira os números)");
  });
});
