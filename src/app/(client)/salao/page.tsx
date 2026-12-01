import type { Metadata } from "next";
import SalaoView from "./salaoView";

export const metadata: Metadata = { title: "Nosso salão · Carcassonne Pub" };

/** Mapa do pub para os clientes: conhecer o espaço e achar os jogos nos armários. */
export default function SalaoPage() {
  return <SalaoView />;
}
