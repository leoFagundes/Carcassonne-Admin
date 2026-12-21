import { describe, expect, it, vi } from "vitest";
import { orNullAfter } from "../orNullAfter";

describe("orNullAfter", () => {
  it("devolve o valor quando chega a tempo", async () => {
    await expect(orNullAfter(Promise.resolve(5), 100)).resolves.toBe(5);
  });

  it("null quando a promessa falha", async () => {
    await expect(orNullAfter(Promise.reject(new Error("x")), 100)).resolves.toBeNull();
  });

  it("null quando passa do tempo (promessa que nunca termina)", async () => {
    vi.useFakeTimers();
    const p = orNullAfter(new Promise<number>(() => {}), 8000);
    vi.advanceTimersByTime(8000);
    await expect(p).resolves.toBeNull();
    vi.useRealTimers();
  });
});
