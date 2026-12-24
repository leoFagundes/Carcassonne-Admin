import type { Metadata } from "next";
import { pageMetadata } from "@/services/server/pageMetadata";
import CollectionShowcase from "../collectionShowcase";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("forSale", "/clientCollection/forSale");
}

/** Jogos à venda no pub. */
export default function ForSalePage() {
  return <CollectionShowcase forSale />;
}
