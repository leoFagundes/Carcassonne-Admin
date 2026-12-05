import { ImageResponse } from "next/og";
import { loadGeneralConfigs } from "@/services/generalConfigsServer";
import { mergeShareMeta } from "@/utils/generalSettings";

// Imagem de compartilhamento (WhatsApp, Instagram, Facebook): a imagem de
// Configurações → Geral → Prévia ao compartilhar num cartão escuro 1200×630.
// Logo com fundo transparente ficava sobre branco no WhatsApp.

export const revalidate = 300;

export async function GET() {
  const { image } = mergeShareMeta((await loadGeneralConfigs())?.shareMeta);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: "#121111",
          backgroundImage: "radial-gradient(circle at 50% 45%, rgba(230,197,107,0.16) 0%, rgba(18,17,17,0) 62%)",
        }}
      >
        {image ? (
          <img src={image} alt="" style={{ maxWidth: 1040, maxHeight: 520, objectFit: "contain" }} />
        ) : (
          <div style={{ display: "flex", color: "#e6c56b", fontSize: 84, fontWeight: 700 }}>Carcassonne Pub</div>
        )}
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: { "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400" },
    },
  );
}
