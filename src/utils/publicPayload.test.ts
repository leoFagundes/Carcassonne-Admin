import { describe, expect, it } from "vitest";
import { revivePayload, toPlainPayload } from "./publicPayload";

const ts = (ms: number) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000), nanoseconds: 0 });

describe("toPlainPayload", () => {
  it("troca datas do Firestore (em qualquer nível) por { __ts: ms }", () => {
    const plain = toPlainPayload([{ id: "p1", createdAt: ts(1500), schedules: [{ at: ts(2000) }], src: "x.jpg", n: 3, ok: true, none: null }]);
    expect(plain).toEqual([{ id: "p1", createdAt: { __ts: 1500 }, schedules: [{ at: { __ts: 2000 } }], src: "x.jpg", n: 3, ok: true, none: null }]);
    // Sobrevive ao JSON (vai pela rede)
    expect(JSON.parse(JSON.stringify(plain))).toEqual(plain);
  });

  it("tira campos undefined (o JSON também tiraria)", () => {
    expect(toPlainPayload({ a: 1, b: undefined })).toEqual({ a: 1 });
  });
});

describe("revivePayload", () => {
  it("devolve as datas no formato que a página usa", () => {
    const out = revivePayload({ createdAt: { __ts: 1500 }, list: [{ __ts: 9 }], name: "Pizza" }, (ms) => `T${ms}`);
    expect(out).toEqual({ createdAt: "T1500", list: ["T9"], name: "Pizza" });
  });

  it("um objeto que só parece data (com mais campos) fica como está", () => {
    const out = revivePayload({ x: { __ts: 1, other: 2 } }, (ms) => `T${ms}`);
    expect(out).toEqual({ x: { __ts: 1, other: 2 } });
  });
});
