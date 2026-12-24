"use client";

import ErrorScreen from "@/components/errorScreen";

// Erro numa página do site: o aviso e o tema continuam, só o conteúdo vira a tela de erro.
export default function ClientError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} variant="site" />;
}
