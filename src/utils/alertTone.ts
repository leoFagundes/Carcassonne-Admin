/**
 * Tipo do alerta pelo texto (o site tem centenas de `addAlert("...")` só com a
 * mensagem). Quem chama pode forçar o tipo com `addAlert(msg, { tone })`.
 */
export type AlertTone = "success" | "error" | "warning" | "info";

const ERROR = /\berro\b|não foi possível|não conseguimos|falh(ou|a ao)|inválid|expirou|bloqueou|não coincidem|errou|sem permissão|indisponível/i;

const WARNING =
  /^(preencha|selecione|escolha|informe|digite|por favor|confirme|salve |marque|para continuar|adicione|aguarde|atenção)|obrigatóri|precisa|não pode|deve ser|já está|já votou|já existe|o limite|limite é|antes:|antes —|aguardando|você precisa|nenhum[a]? .* selecionad/i;

const SUCCESS =
  /sucesso|\bsalv[oa]s?\b|criad[oa]s?|atualizad[oa]s?|adicionad[oa]s?|removid[oa]s?|exclu[íi]d[oa]s?|deletad[oa]s?|apagad[oa]s?|publicad[oa]s?|enviad[oa]s?|registrad[oa]s?|copiad[oa]s?|liberad[oa]s?|importad[oa]s?|definid[oa]s?|descartad[oa]s?|iniciad[oa]s?|encerrad[oa]s?|reiniciad[oa]s?|aberta!|recomendad[oa]|pronto|feito/i;

export function alertTone(message: string): AlertTone {
  const text = message.trim();
  if (ERROR.test(text)) return "error";
  if (WARNING.test(text)) return "warning";
  if (SUCCESS.test(text)) return "success";
  return "info";
}

/** Quanto tempo o alerta fica (ms): erro e textos longos ficam mais. */
export function alertDuration(tone: AlertTone, message: string): number {
  const base = tone === "error" ? 7000 : tone === "warning" ? 6000 : tone === "success" ? 4000 : 5000;
  const extra = Math.max(0, message.length - 70) * 35;
  return Math.min(12000, base + extra);
}
