import type { ContactReserve, PublicReserve } from "@/reserves/publicReserve";
import type { DeviceReserveView, EditableReserve } from "@/reserves/clientEdit";

export type ReserveChanges = { people?: number; time?: string; name?: string; observation?: string };

/** Chamadas do site (sem login) para as reservas: tudo passa pelo servidor. */

export type ReserveApiResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string; reserve?: PublicReserve };

async function call<T>(path: string, body?: unknown): Promise<ReserveApiResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, body === undefined ? { method: "GET" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch (error) {
    console.error("Erro de rede ao chamar a API de reservas:", error);
    return { ok: false, code: "network", message: "Sem conexão. Tente novamente." };
  }
  try {
    const json = await response.json();
    if (json && typeof json === "object" && typeof json.ok === "boolean") return json as ReserveApiResult<T>;
  } catch {
    /* resposta não-JSON */
  }
  return { ok: false, code: "internal", message: "Erro inesperado. Tente novamente." };
}

export const reserveApi = {
  occupancy: () => call<{ days: Record<string, number> }>("/api/reserves/occupancy"),
  create: (reserve: unknown) => call<{ id: string; code: string }>("/api/reserves/create", reserve),
  newCode: () => call<{ code: string }>("/api/reserves/code", {}),
  lookup: (code: string) => call<{ reserve: PublicReserve | null }>("/api/reserves/lookup", { code }),
  /** Pelo código, já com o que dá para alterar (Consultar / Editar). */
  lookupToEdit: (code: string) => call<{ reserve: EditableReserve | null }>("/api/reserves/lookup", { code, edit: true }),
  cancel: (code: string, reason: string) => call<{ reserve: PublicReserve }>("/api/reserves/cancel", { code, reason }),
  mine: (ids: string[]) => call<{ reserves: DeviceReserveView[] }>("/api/reserves/mine", { ids }),
  find: (email: string, phone: string) => call<{ reserves: ContactReserve[] }>("/api/reserves/find", { email, phone }),
  update: (code: string, changes: ReserveChanges) => call<{ reserve: EditableReserve }>("/api/reserves/update", { code, ...changes }),
};
