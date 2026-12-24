import type { Metadata } from "next";
import { pageMetadata } from "@/services/server/pageMetadata";
import CollectionShowcase from "./collectionShowcase";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("collection", "/clientCollection");
}

/** Acervo de jogos para jogar no pub (com a "minha lista" e o sorteio). */
export default function ClientCollectionPage() {
  return <CollectionShowcase forSale={false} />;
}
