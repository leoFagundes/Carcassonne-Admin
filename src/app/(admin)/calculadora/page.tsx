import { redirect } from "next/navigation";

/** A Calculadora virou "Dividir conta", dentro do Lançar: atalho ou favorito antigo cai lá. */
export default async function CalculadoraPage({ searchParams }: { searchParams: Promise<{ c?: string | string[] }> }) {
  const { c } = await searchParams;
  redirect(`/lancar?dividir=${encodeURIComponent(typeof c === "string" ? c.replace(/[^\d,]/g, "").slice(0, 60) : "")}`);
}
