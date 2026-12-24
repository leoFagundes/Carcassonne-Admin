"use client";

import "./globals.css";
import ErrorScreen from "@/components/errorScreen";

// Último recurso: erro no próprio layout do site. Substitui a página inteira.
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body className="antialiased bg-primary-black text-primary-white">
        <ErrorScreen {...props} variant="site" hardReload />
      </body>
    </html>
  );
}
