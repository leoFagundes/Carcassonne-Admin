import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createChangeNotifier } from "./publicChange";

describe("createChangeNotifier", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("junta vários salvamentos seguidos num aviso só por área", () => {
    const send = vi.fn();
    const notify = createChangeNotifier(send, 800);
    notify("menu");
    notify("menu");
    vi.advanceTimersByTime(500);
    notify("acervo");
    expect(send).not.toHaveBeenCalled();
    vi.advanceTimersByTime(800);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0].sort()).toEqual(["acervo", "menu"]);
  });

  it("depois de avisar, um salvamento novo gera outro aviso", () => {
    const send = vi.fn();
    const notify = createChangeNotifier(send, 800);
    notify("menu");
    vi.advanceTimersByTime(800);
    notify("menu");
    vi.advanceTimersByTime(800);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1][0]).toEqual(["menu"]);
  });
});
