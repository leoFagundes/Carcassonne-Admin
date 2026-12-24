import type { Metadata } from "next";
import ErrorTrigger from "./errorTrigger";

export const metadata: Metadata = { title: "Teste da tela de erro", robots: { index: false, follow: false } };

/** Mostra a tela de erro do site de propósito, para conferir como ela fica. */
export default function ErrorTestPage() {
  return <ErrorTrigger />;
}
