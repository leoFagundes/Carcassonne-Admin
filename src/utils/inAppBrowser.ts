/**
 * Navegador embutido em app (Instagram, Facebook, TikTok, WebView do Android):
 * é onde o cache do banco gravado no aparelho e a conexão em tempo real mais
 * travam. Quem abre o linktree pelo Instagram cai aqui.
 */
const IN_APP = /Instagram|FBAN|FBAV|FB_IAB|musical_ly|BytedanceWebview|Snapchat|LinkedInApp|; wv\)/i;

export function isInAppBrowser(userAgent: string | null | undefined): boolean {
  return !!userAgent && IN_APP.test(userAgent);
}
