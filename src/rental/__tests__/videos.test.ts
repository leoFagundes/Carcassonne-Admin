import { describe, expect, it } from "vitest";
import {
  formatBytes,
  isVideoPathOf,
  newVideoId,
  newVideoToken,
  titleFromFile,
  sameToken,
  videoAccess,
  videoFileProblem,
  videoPagePath,
  videoPath,
} from "../videos";

describe("vídeo de como jogar: quem assiste", () => {
  it("da reserva confirmada até a devolução", () => {
    expect(videoAccess({ status: "reserved" })).toBe("active");
    expect(videoAccess({ status: "picked_up" })).toBe("active");
    expect(videoAccess({ status: "awaiting_payment" })).toBe("not_yet");
    expect(videoAccess({ status: "returned" })).toBe("ended");
    expect(videoAccess({ status: "canceled" })).toBe("ended");
  });

  it("código do link: longo, diferente a cada vez e comparado por inteiro", () => {
    const a = newVideoToken();
    const b = newVideoToken();
    expect(a).toHaveLength(32);
    expect(a).not.toBe(b);
    expect(sameToken(a, a)).toBe(true);
    expect(sameToken(a, b)).toBe(false);
    expect(sameToken(a, a.slice(0, 31))).toBe(false);
    expect(sameToken(undefined, a)).toBe(false);
    expect(sameToken("", "")).toBe(false);
  });

  it("link da página do aluguel", () => {
    expect(videoPagePath("r1", "abc")).toBe("/aluguel/video/r1?t=abc");
  });
});

describe("vídeo de como jogar: arquivo", () => {
  it("aceita MP4/WebM/MOV até 500 MB", () => {
    expect(videoFileProblem({ type: "video/mp4", size: 10_000_000, name: "a.mp4" })).toBeNull();
    expect(videoFileProblem({ type: "", size: 10_000_000, name: "a.MOV" })).toBeNull();
    expect(videoFileProblem({ type: "video/x-msvideo", size: 10, name: "a.avi" })).toMatch(/MP4/);
    expect(videoFileProblem({ type: "video/mp4", size: 600 * 1024 * 1024, name: "a.mp4" })).toMatch(/500 MB/);
    expect(videoFileProblem({ type: "video/mp4", size: 0, name: "a.mp4" })).toMatch(/vazio/);
  });

  it("caminho no Storage: uma pasta por vídeo, sem sair dela", () => {
    expect(videoPath("v1", "Como jogar.MP4")).toBe("rental-videos/v1/video.mp4");
    expect(isVideoPathOf("v1", "rental-videos/v1/video.mp4")).toBe(true);
    expect(isVideoPathOf("v1", "rental-videos/v2/video.mp4")).toBe(false);
    expect(isVideoPathOf("v1", "rental-videos/v1/../v2/video.mp4")).toBe(false);
    expect(isVideoPathOf("v1", "rental-games/foto.jpg")).toBe(false);
  });

  it("id novo e título a partir do arquivo", () => {
    expect(newVideoId()).toMatch(/^v[a-z0-9]+$/);
    expect(newVideoId()).not.toBe(newVideoId());
    expect(titleFromFile("como-jogar_Azul.mp4")).toBe("como jogar Azul");
  });

  it("tamanho legível", () => {
    expect(formatBytes(12.5 * 1024 * 1024)).toBe("12,5 MB");
    expect(formatBytes(1.2 * 1024 ** 3)).toBe("1,2 GB");
  });
});
