import type { Metadata } from "next";
import { pageMetadata } from "@/services/server/pageMetadata";
import SalaoView from "./salaoView";

export function generateMetadata(): Promise<Metadata> {
  return pageMetadata("salao", "/salao");
}

/** Mapa do pub para os clientes: conhecer o espaço e achar os jogos nos armários. */
export default function SalaoPage() {
  return <SalaoView />;
}
