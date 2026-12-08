"use client";

import type { ReactNode } from "react";
import ConstructionGate from "@/components/constructionGate";
import { useSiteConfig } from "@/contexts/siteConfigProvider";
import { maintenancePage } from "@/utils/adminMenu";

/**
 * Configuração que também existe numa página do menu: com essa página em
 * manutenção, a aba em Configurações pede a mesma senha (e liberar num lugar
 * libera o outro, pela mesma chave da sessão).
 */
export default function MaintenanceMirror({ path, children }: { path: string; children: ReactNode }) {
  const page = maintenancePage(path, useSiteConfig()?.adminMenu);
  if (!page) return <>{children}</>;
  return (
    <ConstructionGate
      key={page.path}
      title={`${page.label} em manutenção`}
      description={`${page.label} está em manutenção. Para mexer nesta configuração mesmo assim, é preciso a senha de testes.`}
      storageKey={`maintenance:${page.path}`}
    >
      {children}
    </ConstructionGate>
  );
}
