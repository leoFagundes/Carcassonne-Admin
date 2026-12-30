/**
 * Celular: com a comanda (ou a mesa) aberta, o número e o Voltar viram uma barra
 * presa no alto, de ponta a ponta. A folga da esquerda é do botão do menu do
 * admin, que fica fixo naquele canto (sidebar.tsx). No computador as classes
 * não valem nada e o cartão continua normal.
 */

/** A tela encosta nas bordas do celular: desconta a margem do AdminScroll (p-4 / sm:p-6). */
export const PHONE_FULL =
  "max-md:pt-0 max-md:[--borda:1rem] sm:max-md:[--borda:1.5rem] max-md:m-[calc(var(--borda)*-1)] max-md:h-[calc(100%+2*var(--borda))] max-md:w-[calc(100%+2*var(--borda))]";

/** Altura de 60px: a busca do cardápio (menuBrowser.tsx) gruda logo abaixo. */
export const PHONE_BAR =
  "max-md:sticky max-md:top-0 max-md:z-30 max-md:order-first max-md:-mx-3 max-md:w-auto max-md:h-[60px] max-md:shrink-0 max-md:border-b max-md:border-primary-gold/15 max-md:bg-secondary-black/95 max-md:pl-[60px] max-md:pr-3 max-md:backdrop-blur sm:max-md:-mx-6 sm:max-md:pr-6";
