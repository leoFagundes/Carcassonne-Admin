import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMetadata } from "@/services/server/pageMetadata";

// Sugestão de música: nome na aba do navegador e na prévia do link (a página roda no navegador).
export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("music", "/clientMusicRecommendation");
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
