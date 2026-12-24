import type { Metadata } from "next";
import { pageMetadata } from "@/services/server/pageMetadata";
import RentalShowcase from "./rentalShowcase";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("rental", "/aluguel");
}

/** Catálogo público de jogos para alugar. */
export default function AluguelPage() {
  return <RentalShowcase />;
}
