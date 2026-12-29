"use client";

import Link from "next/link";
import { LuCircleHelp } from "react-icons/lu";
import Tooltip from "@/components/Tooltip";
import { areaOf } from "@/help/areas";
import type { AreaId } from "@/help/types";

/** Botão "?" do topo das páginas do admin: abre a Ajuda já na área da página. 36px, como os outros botões do cabeçalho. */
export default function PageHelp({ area, size = 16 }: { area: AreaId; size?: number }) {
  const label = `Ajuda: ${areaOf(area).label}`;
  return (
    <Tooltip direction="bottom" content={label}>
      <Link
        href={`/ajuda?area=${area}`}
        aria-label={label}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary-gold/20 text-primary-gold/50 transition-all hover:border-primary-gold/50 hover:text-primary-gold"
      >
        <LuCircleHelp size={size} />
      </Link>
    </Tooltip>
  );
}
