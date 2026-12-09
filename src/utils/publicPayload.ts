/**
 * Pacote público (cardápio e acervo) vai do servidor ao navegador em JSON. As
 * datas do Firestore não sobrevivem ao JSON: no servidor viram { __ts: ms } e
 * no navegador voltam a ser Timestamp (a página usa .toMillis()).
 */

type PlainTs = { __ts: number };

const isFirestoreDate = (v: object): v is { toMillis: () => number } =>
  typeof (v as { toMillis?: unknown }).toMillis === "function";

export function toPlainPayload(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toPlainPayload);
  if (value && typeof value === "object") {
    if (isFirestoreDate(value)) return { __ts: value.toMillis() } satisfies PlainTs;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (v !== undefined) out[k] = toPlainPayload(v);
    }
    return out;
  }
  return value;
}

const isPlainTs = (v: object): v is PlainTs => {
  const keys = Object.keys(v);
  return keys.length === 1 && keys[0] === "__ts" && typeof (v as PlainTs).__ts === "number";
};

export function revivePayload<D>(value: unknown, makeDate: (ms: number) => D): unknown {
  if (Array.isArray(value)) return value.map((v) => revivePayload(v, makeDate));
  if (value && typeof value === "object") {
    if (isPlainTs(value)) return makeDate(value.__ts);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = revivePayload(v, makeDate);
    return out;
  }
  return value;
}
