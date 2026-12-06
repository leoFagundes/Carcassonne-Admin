import { ApiError, readJson, requireFullAccess, withApi } from "@/services/server/apiHelpers";
import { askHelpAssistant } from "@/services/server/helpAssistant";
import { cleanConversation } from "@/help/assistant";

// A resposta do Gemini pode levar alguns segundos
export const maxDuration = 60;

/** Master e acesso total: pergunta ao Taverneiro, o assistente da Ajuda. */
export const POST = withApi(async (req) => {
  await requireFullAccess(req);
  const body = await readJson<{ messages?: unknown }>(req);
  const messages = cleanConversation(body.messages);
  if (!messages) throw new ApiError(400, "invalid_body", "Pergunta inválida ou longa demais.");
  return askHelpAssistant(messages);
});
