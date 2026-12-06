import { describe, expect, it } from "vitest";
import {
  SHARE_DURATIONS,
  fileLinkExpiry,
  shareState,
  sharePagePath,
  timeLeftLabel,
  validShareMs,
  formatBytes,
  isVideoPathOf,
  newVideoId,
  newVideoToken,
  titleFromFile,
  sameToken,
  videoAccess,
  cleanCategory,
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

describe("link especial de vídeo", () => {
  const now = Date.UTC(2026, 11, 5, 12);
  it("prazo entre 5 minutos e 90 dias", () => {
    expect(validShareMs(SHARE_DURATIONS[0].ms)).toBe(true);
    expect(validShareMs(60_000)).toBe(false);
    expect(validShareMs(91 * 86_400_000)).toBe(false);
    expect(validShareMs("1h")).toBe(false);
  });

  it("ativo até vencer; revogado vale na hora", () => {
    expect(shareState({ expiresAt: now + 1000 }, now)).toBe("active");
    expect(shareState({ expiresAt: now }, now)).toBe("expired");
    expect(shareState({ expiresAt: now + 1000, revoked: true }, now)).toBe("revoked");
  });

  it("textos de tempo e caminho", () => {
    expect(timeLeftLabel(now + 30 * 60_000, now)).toBe("faltam 30 min");
    expect(timeLeftLabel(now + 5 * 3_600_000, now)).toBe("faltam 5 h");
    expect(timeLeftLabel(now + 3 * 86_400_000, now)).toBe("faltam 3 dias");
    expect(timeLeftLabel(now - 1, now)).toBe("expirado");
    expect(sharePagePath("abc")).toBe("/v/abc");
  });

  it("o link do arquivo nunca passa do fim do link especial", () => {
    expect(fileLinkExpiry(now, now + 10 * 60_000)).toBe(now + 10 * 60_000);
    expect(fileLinkExpiry(now, now + 86_400_000)).toBe(now + 60 * 60_000);
    expect(fileLinkExpiry(now)).toBe(now + 60 * 60_000);
  });
});

describe("cleanCategory", () => {
  it("limpa espaços e corta no limite", () => {
    expect(cleanCategory("  Explicação   do  sistema ")).toBe("Explicação do sistema");
    expect(cleanCategory("x".repeat(60))).toHaveLength(40);
  });
  it("vazio ou não texto = sem categoria", () => {
    expect(cleanCategory("   ")).toBeNull();
    expect(cleanCategory(null)).toBeNull();
    expect(cleanCategory(42)).toBeNull();
  });
});
