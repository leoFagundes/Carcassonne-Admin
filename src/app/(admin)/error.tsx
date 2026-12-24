"use client";

import ErrorScreen from "@/components/errorScreen";

// Erro numa tela do admin: o menu lateral continua, só o conteúdo vira a tela de erro.
export default function AdminError(props: { error: Error & { digest?: string }; reset: () => void }) {
  return <ErrorScreen {...props} variant="admin" />;
}
