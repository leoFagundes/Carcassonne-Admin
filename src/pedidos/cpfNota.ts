/** CPF na nota (fechamento e aba Contas): máscara enquanto digita e o que está errado. */
import { isValidCpf, normalizeCpf } from "@/rental/cpf";

/** "52998224" → "529.982.24" (só números, até 11). */
export function maskCpf(input: string): string {
  const d = normalizeCpf(input).slice(0, 11);
  return [d.slice(0, 3), d.slice(3, 6), d.slice(6, 9)].filter(Boolean).join(".") + (d.length > 9 ? `-${d.slice(9)}` : "");
}

/** null = pode gravar (vazio ou válido). */
export function cpfProblem(input: string): string | null {
  const d = normalizeCpf(input);
  if (!d) return null;
  if (d.length < 11) return "CPF incompleto";
  return isValidCpf(d) ? null : "CPF inválido (confira os números)";
}
