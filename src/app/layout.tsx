import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { AlertProvider } from "@/contexts/alertProvider";
import { Analytics } from "@vercel/analytics/next";
import SiteThemeProvider from "@/components/siteTheme/SiteThemeProvider";
import { TooltipProvider } from "@/components/Tooltip";
import TitleTips from "@/components/titleTips";
import { SiteConfigProvider } from "@/contexts/siteConfigProvider";
import { loadShareMeta, shareImages } from "@/services/server/pageMetadata";
import { BRAND_NAME } from "@/utils/pageMeta";

// Fontes hospedadas no projeto (antes vinham de next/font/google): o build
// do Turbopack quebrava ao baixar a Saira do Google Fonts ("next/font/google
// queries have exactly one entry"), sem nenhuma mudança no código.
const cormorantGaramond = localFont({
  src: [
    { path: "./fonts/cormorant-garamond-latin-300-normal.woff2", weight: "300" },
    { path: "./fonts/cormorant-garamond-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/cormorant-garamond-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/cormorant-garamond-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/cormorant-garamond-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-pirata-one",
  adjustFontFallback: "Times New Roman",
});

const saira = localFont({
  src: [
    { path: "./fonts/saira-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/saira-latin-500-normal.woff2", weight: "500" },
    { path: "./fonts/saira-latin-600-normal.woff2", weight: "600" },
    { path: "./fonts/saira-latin-700-normal.woff2", weight: "700" },
  ],
  variable: "--font-saira",
});

const SITE_URL = (process.env.SITE_URL || "https://www.carcassonnepub.com.br").replace(/\/+$/, "");

export async function generateMetadata(): Promise<Metadata> {
  // Prévia ao compartilhar o link (Configurações → Geral)
  const share = await loadShareMeta();
  const { title, description } = share;
  const images = shareImages(share, title);
  return {
    metadataBase: new URL(SITE_URL),
    // Cada página pública põe o nome dela na frente: "Cardápio · Carcassonne Pub"
    title: { default: title, template: `%s · ${BRAND_NAME}` },
    description,
    openGraph: { title, description, type: "website", locale: "pt_BR", siteName: BRAND_NAME, images },
    twitter: { card: images ? "summary_large_image" : "summary", title, description, images },
  };
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body
        className={`${cormorantGaramond.variable} ${saira.variable} antialiased text-primary-white bg-primary-black`}
      >
        <Analytics />
        <div className="background-fixed" />
        <AlertProvider>
          {/* Tema sazonal (Configurações → Temas) em todas as páginas */}
          <SiteConfigProvider>
            <SiteThemeProvider>
              <TooltipProvider>{children}</TooltipProvider>
              {/* As dicas em title, no site todo, com o visual do balão */}
              <TitleTips />
            </SiteThemeProvider>
          </SiteConfigProvider>
        </AlertProvider>
      </body>
    </html>
  );
}
