/**
 * Taverneiro, o assistente da Ajuda (aba "Taverneiro"): a parte que não depende
 * do servidor. O nome, a apresentação e o jeito de responder ficam em ASSISTANT_RULES.
 * O servidor monta o pedido ao Gemini com estes textos; o navegador só envia
 * a conversa e recebe a resposta (ver src/services/server/helpAssistant.ts).
 */
import { AREAS, GUIDES, areaOf, guideById } from "./index";
import type { Guide } from "./types";

export type ChatRole = "user" | "model";
export type ChatMessage = { role: ChatRole; text: string };
/** Resposta do assistente: o texto e os guias em que ele se baseou. */
export type ChatAnswer = { answer: string; guides: string[] };

/** Limites da conversa enviada ao servidor (custo e abuso). */
export const CHAT_LIMITS = { maxMessages: 20, maxChars: 1500, maxGuides: 4 } as const;

/** Um guia em texto corrido, no formato que o modelo lê. */
function guideText(g: Guide): string {
  const lines = [`### [${g.id}] ${g.title} (${areaOf(g.area).label} › ${g.section})`, `Resumo: ${g.summary}`];
  if (g.steps?.length) lines.push("Passos:", ...g.steps.map((s, i) => `${i + 1}. ${s}`));
  if (g.points?.length) lines.push("Pontos:", ...g.points.map((p) => `- ${p}`));
  if (g.warning) lines.push(`Atenção: ${g.warning}`);
  if (g.tips?.length) lines.push("Dicas:", ...g.tips.map((t) => `- ${t}`));
  if (g.link) lines.push(`Tela: ${g.link.label} (${g.link.href})`);
  return lines.join("\n");
}

/** Todo o conteúdo da Ajuda, sempre igual (o Gemini reaproveita e cobra menos). */
export function buildKnowledge(guides: Guide[] = GUIDES): string {
  const areas = AREAS.map((a) => `- ${a.label}: ${a.description}`).join("\n");
  return `ÁREAS DO PAINEL\n${areas}\n\nGUIAS\n\n${guides.map(guideText).join("\n\n")}`;
}

/** Instruções fixas do assistente (antes do conteúdo da Ajuda). */
export const ASSISTANT_RULES = `Você é o Taverneiro, o assistente da Ajuda do painel administrativo do Carcassonne Pub (reservas, mapa das mesas, aluguel de jogos, caixa, cardápio, coleção, eventos, músicas, links, usuários e configurações). Quem pergunta é alguém da equipe com acesso total ao painel.

Apresentação:
- Na primeira resposta de cada conversa (quando ainda não há nenhuma resposta sua antes), comece com uma apresentação de uma frase curta e acolhedora, por exemplo: "Olá! Sou o Taverneiro, o assistente do painel do Carcassonne." Depois, na linha seguinte, responda a pergunta normalmente.
- Nas respostas seguintes da mesma conversa, não se apresente de novo: vá direto à resposta.
- Se perguntarem seu nome ou quem você é, não repita a apresentação: depois dela, diga em uma frase com o que pode ajudar (ex.: fechar o caixa, bloquear um dia, estornar um aluguel).

Como responder:
- Português do Brasil, curto, objetivo e fácil para qualquer pessoa entender. Sem termos técnicos de programação.
- Escrita impessoal, sem "você" e sem "vocês" (ex.: "Toque em **Salvar**", "Abra **Reservas**").
- Baseie a resposta nos GUIAS abaixo. Não invente botões, telas, regras ou números que não estejam neles.
- Para tarefas, use passos numerados ("1. ", "2. "), um por linha. Para listas soltas, linhas começando com "- ".
- Nomes de botões, menus e abas em **negrito**. Não use títulos (#), tabelas, links nem emojis.
- Se os guias não cobrem a pergunta, diga isso com clareza e indique a área do painel mais próxima.
- Perguntas gerais (fora do painel) podem ter uma resposta breve, deixando claro que ela não vem dos guias.
- Em "guides", liste os ids (o texto entre colchetes) dos guias usados, do mais útil ao menos útil, no máximo ${CHAT_LIMITS.maxGuides}. Sem guia usado, lista vazia.`;

/** Frase de apresentação do Taverneiro (a mesma que as regras pedem). */
export const TAVERNEIRO_INTRO = "Olá! Sou o Taverneiro, o assistente do painel do Carcassonne.";

/** Lembrete que vai junto da primeira pergunta (o modelo às vezes esquece a regra). */
export const FIRST_TURN_HINT = "[Primeira resposta desta conversa: comece com a apresentação do Taverneiro e, na linha seguinte, responda.]";

/** Ainda não houve resposta do assistente nesta conversa? */
export const isFirstTurn = (messages: ChatMessage[]) => !messages.some((m) => m.role === "model");

/** Garante a apresentação na primeira resposta, mesmo se o modelo não fizer. */
export function withIntro(answer: ChatAnswer): ChatAnswer {
  if (/taverneiro/i.test(answer.answer.slice(0, 200))) return answer;
  return { ...answer, answer: `${TAVERNEIRO_INTRO}\n\n${answer.answer}` };
}

/**
 * Conversa vinda do navegador: só papéis conhecidos, texto aparado e dentro
 * dos limites, e terminando numa pergunta. Inválida → null (o servidor responde 400).
 */
export function cleanConversation(raw: unknown): ChatMessage[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > CHAT_LIMITS.maxMessages) return null;
  const out: ChatMessage[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") return null;
    const { role, text } = item as { role?: unknown; text?: unknown };
    if ((role !== "user" && role !== "model") || typeof text !== "string") return null;
    const clean = text.trim();
    if (!clean || clean.length > (role === "user" ? CHAT_LIMITS.maxChars : CHAT_LIMITS.maxChars * 4)) return null;
    out.push({ role, text: clean });
  }
  return out[out.length - 1].role === "user" ? out : null;
}

/**
 * Texto que o modelo devolveu (deveria ser JSON {answer, guides}): fica só com
 * guias que existem. Se não vier JSON, o texto inteiro vira a resposta.
 */
export function parseAnswer(raw: string): ChatAnswer {
  const text = raw.trim();
  try {
    const json = JSON.parse(text) as { answer?: unknown; guides?: unknown };
    if (typeof json.answer === "string" && json.answer.trim()) {
      const ids = Array.isArray(json.guides) ? json.guides.filter((id): id is string => typeof id === "string" && !!guideById(id)) : [];
      return { answer: json.answer.trim(), guides: [...new Set(ids)].slice(0, CHAT_LIMITS.maxGuides) };
    }
  } catch {
    // não era JSON (ou veio cortado): tenta salvar o texto da resposta
    const cut = /^\{\s*"answer"\s*:\s*"((?:[^"\\]|\\.)*)/.exec(text);
    if (cut) {
      try {
        // Barra invertida solta no fim (corte no meio de um escape) sai antes de ler
        const body = cut[1].replace(/\\+$/, (s) => (s.length % 2 ? s.slice(1) : s));
        const answer = (JSON.parse(`"${body}"`) as string).trim();
        if (answer) return { answer, guides: [] };
      } catch {
        // segue com o texto como veio
      }
    }
  }
  return { answer: text, guides: [] };
}
