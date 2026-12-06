import "server-only";
import {
  ASSISTANT_RULES,
  FIRST_TURN_HINT,
  buildKnowledge,
  isFirstTurn,
  parseAnswer,
  withIntro,
  type ChatAnswer,
  type ChatMessage,
} from "@/help/assistant";
import { ApiError } from "./apiHelpers";
import { getAdminAccessToken } from "./firebaseAdmin";

/**
 * Assistente da Ajuda: pergunta ao Gemini pelo Vertex AI, com todo o conteúdo
 * da Ajuda junto. A cobrança vai para a conta de faturamento do Google Cloud do
 * projeto (a mesma do Firestore), no fim do mês.
 *
 * Usa a conta de serviço do Firebase Admin (FIREBASE_ADMIN_*). No Google Cloud:
 * - a "Vertex AI API" (hoje chamada "Agent Platform API", aiplatform.googleapis.com)
 *   precisa estar ativada no projeto;
 * - a conta de serviço precisa do papel "Usuário da Vertex AI" (roles/aiplatform.user).
 *
 * Opcionais (variáveis de ambiente do servidor):
 * - GEMINI_MODEL: modelo (padrão abaixo);
 * - VERTEX_LOCATION: região do Vertex (padrão "global").
 *
 * O texto da Ajuda vem sempre igual e no começo do pedido: o Gemini reaproveita
 * esse trecho entre perguntas (cache automático) e cobra menos por ele.
 */
const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 45_000;

let systemText: string | null = null;
const system = () => (systemText ??= `${ASSISTANT_RULES}\n\n${buildKnowledge()}`);

const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    answer: { type: "STRING" },
    guides: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["answer", "guides"],
};

type GeminiResponse = {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
};

/** Endereço do modelo no Vertex AI ("global" não tem a região no domínio). */
function vertexUrl(project: string, location: string, model: string): string {
  const host = location === "global" ? "aiplatform.googleapis.com" : `${location}-aiplatform.googleapis.com`;
  const path = `projects/${encodeURIComponent(project)}/locations/${encodeURIComponent(location)}/publishers/google/models/${encodeURIComponent(model)}`;
  return `https://${host}/v1/${path}:generateContent`;
}

export async function askHelpAssistant(messages: ChatMessage[]): Promise<ChatAnswer> {
  const project = process.env.FIREBASE_ADMIN_PROJECT_ID;
  if (!project) throw new ApiError(503, "assistant_off", "O Taverneiro ainda não foi configurado no servidor.");
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const location = process.env.VERTEX_LOCATION || "global";
  const first = isFirstTurn(messages);

  let response: Response;
  try {
    const token = await getAdminAccessToken();
    response = await fetch(vertexUrl(project, location, model), {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system() }] },
        // Na primeira pergunta, um lembrete da apresentação vai junto (no fim, para não
        // mudar o começo fixo do pedido, que o Gemini reaproveita)
        contents: messages.map((m, i) => ({
          role: m.role,
          parts: first && i === messages.length - 1 ? [{ text: m.text }, { text: FIRST_TURN_HINT }] : [{ text: m.text }],
        })),
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: 2048,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    console.error("Assistente da Ajuda: falha ao chamar o Vertex AI", error);
    throw new ApiError(502, "assistant_unreachable", "O Taverneiro não respondeu a tempo. Tente de novo.");
  }

  const json = (await response.json().catch(() => ({}))) as GeminiResponse;
  if (!response.ok) {
    console.error("Assistente da Ajuda: erro do Vertex AI", response.status, json.error?.status, json.error?.message);
    if (response.status === 429)
      throw new ApiError(429, "assistant_busy", "Muitas perguntas em pouco tempo. Espere um minuto e tente de novo.");
    // 400 (pedido/modelo), 401/403 (API desligada ou sem permissão), 404 (modelo não existe nessa região)
    if (response.status === 400 || response.status === 401 || response.status === 403 || response.status === 404)
      throw new ApiError(503, "assistant_config", "O Taverneiro está mal configurado no Google Cloud (Vertex AI). Avise quem cuida do site.");
    throw new ApiError(502, "assistant_error", "O Taverneiro está com problema agora. Tente de novo em instantes.");
  }

  const candidate = json.candidates?.[0];
  const text = (candidate?.content?.parts ?? [])
    .filter((p) => !p.thought && typeof p.text === "string")
    .map((p) => p.text)
    .join("");
  if (!text.trim()) {
    console.error("Assistente da Ajuda: resposta vazia", candidate?.finishReason, json.promptFeedback?.blockReason);
    throw new ApiError(502, "assistant_empty", "O Taverneiro não conseguiu responder essa. Tente perguntar de outro jeito.");
  }
  const answer = parseAnswer(text);
  return first ? withIntro(answer) : answer;
}
