"use client";

import ErrorScreen from "@/components/errorScreen";

// Demais páginas (Contato e regulamentos, login, cadastro).
export default function RootError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} variant="site" />;
}
