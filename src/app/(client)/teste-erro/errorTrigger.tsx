"use client";

import { useState } from "react";

export default function ErrorTrigger() {
  const [broken, setBroken] = useState(false);
  // Erro durante o desenho da página, como num problema de verdade
  if (broken) throw new Error("Teste da tela de erro (de propósito)");

  return (
    <div className="flex min-h-[70vh] flex-col items-center justify-center gap-4 px-6 text-center text-primary-gold">
      <h1 className="text-xl font-semibold">Teste da tela de erro</h1>
      <p className="max-w-sm text-sm text-primary-gold/65">
        O botão abaixo simula um erro nesta página. Na tela de erro, &quot;Tentar de novo&quot; volta para cá.
      </p>
      <button
        type="button"
        onClick={() => setBroken(true)}
        className="rounded-xl border border-orange-300/40 bg-orange-400/10 px-6 py-2.5 text-sm font-semibold text-orange-200 transition hover:bg-orange-400/20 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-300"
      >
        Simular erro
      </button>
    </div>
  );
}
