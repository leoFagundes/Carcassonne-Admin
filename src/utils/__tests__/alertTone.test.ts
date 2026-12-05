import { describe, expect, it } from "vitest";
import { alertDuration, alertTone } from "../alertTone";

describe("tipo do alerta pelo texto", () => {
  it.each([
    ["Erro ao excluir anotação.", "error"],
    ["Não foi possível atualizar Azul. Tente novamente.", "error"],
    ["Usuário ou senha inválidos.", "error"],
    ["Sua sessão expirou.", "error"],
    ["As senhas não coincidem!", "error"],
    ["Tente novamente, você errou!", "error"],
    ["Preencha todos os campos.", "warning"],
    ["Selecione uma data.", "warning"],
    ["O nome é obrigatório.", "warning"],
    ["Você já votou!", "warning"],
    ["O limite é de 10 itens!", "warning"],
    ["Salve as alterações antes: o teste usa a versão salva.", "warning"],
    ["Para continuar, marque que leu e aceita as regras do aluguel.", "warning"],
    ["A senha precisa ter pelo menos 6 caracteres.", "warning"],
    ["Configurações salvas!", "success"],
    ["Reserva cancelada com sucesso.", "success"],
    ["Popup criado com sucesso!", "success"],
    ["Planta salva.", "success"],
    ["Pergunta removida.", "success"],
    ["Copiado para área de transferência", "success"],
    ["Votação encerrada!", "success"],
    ["Sua música foi recomendada! 🎶", "success"],
    ["Sua sessão está ativa.", "info"],
    ["Recarregue a página e tente novamente.", "info"],
  ] as const)("%s → %s", (message, tone) => {
    expect(alertTone(message)).toBe(tone);
  });

  it("erro e texto longo ficam mais tempo; nunca passa de 12 s", () => {
    expect(alertDuration("error", "curto")).toBeGreaterThan(alertDuration("success", "curto"));
    expect(alertDuration("info", "x".repeat(200))).toBeGreaterThan(alertDuration("info", "curto"));
    expect(alertDuration("error", "x".repeat(2000))).toBe(12000);
  });
});
