import type { Metadata } from "next";
import type { ReactNode } from "react";
import { eventMetadata } from "@/services/server/pageMetadata";

// Link de um evento chega com o nome e a descrição dele (Quiz, Bolão, Votação).
export async function generateMetadata({ params }: { params: Promise<{ eventId: string }> }): Promise<Metadata> {
  const { eventId } = await params;
  return eventMetadata(eventId);
}

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
