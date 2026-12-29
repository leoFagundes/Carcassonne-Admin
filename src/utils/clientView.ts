import type { GeneralConfigsType, SiteArea } from "@/types";

/**
 * Admin aberto pelo app instalado (tela inicial do celular)? Nele, abrir o site
 * numa aba nova tira a pessoa do app (no iPhone, vai para o Safari, sem o login
 * do admin): o site abre na mesma tela, e o botão "Admin" do site traz de volta.
 */
export function isInstalledApp(): boolean {
  try {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
    return (navigator as Navigator & { standalone?: boolean }).standalone === true;
  } catch {
    return false;
  }
}

/** A página do site está desligada para os clientes (Configurações → Geral)? */
export function siteAreaOff(
  configs: Pick<GeneralConfigsType, "disabledAreas" | "isMusicRecommendationEnable"> | null | undefined,
  page: { area?: SiteArea; music?: boolean },
): boolean {
  if (!configs) return false;
  if (page.music) return configs.isMusicRecommendationEnable === false;
  return !!(page.area && configs.disabledAreas?.[page.area]);
}

/** Endereço completo da página do site (para o QR e para copiar). */
export function clientPageUrl(href: string, origin: string): string {
  return new URL(href, origin).toString();
}
